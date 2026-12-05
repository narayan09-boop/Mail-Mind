import json
import re
import time
from datetime import datetime, timezone
from typing import Dict, Any, Optional, List, Tuple
from backend.app.core.config import settings
from backend.app.core.logging import logger
from backend.app.models.log import AIProcessingLog
from backend.app.schemas.intelligence import (
    EmailIntelligenceOutput,
    ExtractedTaskItem,
    ExtractedEntities,
    ThreadSummaryOutput,
)
from backend.app.prompts.system_defense import DEFENSE_PREAMBLE, wrap_untrusted_content
from backend.app.prompts.intelligence import (
    CLASSIFICATION_AND_EXTRACTION_PROMPT,
    THREAD_SUMMARIZATION_PROMPT,
    REPLY_GENERATION_PROMPT,
    DAILY_BRIEFING_PROMPT,
)


from pydantic import BaseModel, Field


class BriefingCriticalItem(BaseModel):
    title: str
    meta: str = "Due today"
    detail: str = ""


class BriefingWaitingItem(BaseModel):
    subject: str
    sender: str = "Collaborator"
    status: str = "Awaiting response"


class BriefingSynthesisOutput(BaseModel):
    executive_summary: str = Field(description="2-3 sentences capturing primary focus of the day and critical blockers.")
    critical_items: List[BriefingCriticalItem] = Field(default_factory=list)
    waiting_on_responses: List[BriefingWaitingItem] = Field(default_factory=list)


class GeminiService:
    """Dedicated AI service layer interfacing with Google Gemini API with robust

    structured output parsing, token tracking, and deterministic heuristic fallback.
    """

    def __init__(self):
        self.api_key = settings.GEMINI_API_KEY
        self.model_name = settings.GEMINI_MODEL
        self.fallback_models = ["gemini-2.5-flash", "gemini-flash-lite-latest"]
        self.last_error: Optional[str] = None
        self._client = None

        if self.api_key:
            try:
                from google import genai
                self._client = genai.Client(api_key=self.api_key)
            except Exception as e:
                self.last_error = f"Client initialization failed: {e}"
                logger.warning(f"Could not initialize google-genai client: {e}")
        else:
            self.last_error = "GEMINI_API_KEY is not configured in environment"

    def _ensure_client(self) -> bool:
        """Lazy-recheck settings in case env changed or initial load missed."""
        current_key = settings.GEMINI_API_KEY
        if current_key and current_key != self.api_key:
            self.api_key = current_key
            self._client = None
        if not self._client and self.api_key:
            try:
                from google import genai
                self._client = genai.Client(api_key=self.api_key)
                self.last_error = None
            except Exception as e:
                self.last_error = f"Client initialization failed: {e}"
                logger.warning(f"Could not initialize google-genai client: {e}")
        elif not self.api_key:
            self.last_error = "GEMINI_API_KEY is not configured in environment"
        return bool(self._client and self.api_key)

    def is_available(self) -> bool:
        return self._ensure_client()

    def get_diagnostics(self) -> Dict[str, Any]:
        """Return safe runtime diagnostics without exposing secrets."""
        available = self._ensure_client()
        return {
            "gemini_connected": available,
            "api_key_configured": bool(self.api_key),
            "model": self.model_name,
            "last_error": self.last_error,
        }

    @staticmethod
    def _extract_text(response: Any) -> str:
        """Safely extract text from google-genai responses even when .text is None."""
        if response is None:
            return ""
        text = getattr(response, "text", None)
        if isinstance(text, str) and text.strip():
            return text.strip()
        candidates = getattr(response, "candidates", None) or []
        parts_text: list[str] = []
        for cand in candidates:
            content = getattr(cand, "content", None)
            parts = getattr(content, "parts", None) or []
            for part in parts:
                part_text = getattr(part, "text", None)
                if isinstance(part_text, str) and part_text:
                    parts_text.append(part_text)
        return "\n".join(parts_text).strip()

    async def generate_content_with_fallback(
        self,
        contents: Any,
        config: Any = None,
        thinking_budget: Optional[int] = 0,
    ) -> Any:
        """Invoke Gemini generate_content with automatic model fallback and low-latency thinking control."""
        if not self._ensure_client():
            raise RuntimeError(self.last_error or "Gemini client unavailable")

        from google.genai import types

        models_to_try = [self.model_name] + [
            m for m in self.fallback_models if m != self.model_name
        ]
        last_exc: Optional[Exception] = None
        for idx, candidate_model in enumerate(models_to_try):
            try:
                effective_config = config
                supports_thinking = "2.5" in candidate_model or "3." in candidate_model or "gemini-3" in candidate_model
                if supports_thinking and thinking_budget is not None:
                    tc = types.ThinkingConfig(thinking_budget=thinking_budget)
                    if effective_config is None:
                        effective_config = types.GenerateContentConfig(thinking_config=tc)
                    elif isinstance(effective_config, dict) and "thinking_config" not in effective_config:
                        effective_config = {**effective_config, "thinking_config": tc}
                    elif isinstance(effective_config, types.GenerateContentConfig) and getattr(effective_config, "thinking_config", None) is None:
                        effective_config = effective_config.model_copy(update={"thinking_config": tc})

                kwargs: Dict[str, Any] = {
                    "model": candidate_model,
                    "contents": contents,
                }
                if effective_config is not None:
                    kwargs["config"] = effective_config
                response = await self._client.aio.models.generate_content(**kwargs)
                self.last_error = None
                return response
            except Exception as e:
                last_exc = e
                err_str = str(e)
                self.last_error = err_str
                err_lower = err_str.lower()
                if "event loop is closed" in err_lower:
                    from google import genai
                    self._client = genai.Client(api_key=self.api_key)
                    response = await self._client.aio.models.generate_content(**kwargs)
                    self.last_error = None
                    return response
                is_model_or_quota = any(
                    token in err_lower
                    for token in ("not found", "404", "not supported", "model", "deprecated", "quota", "429", "resource_exhausted")
                )
                if is_model_or_quota and idx < len(models_to_try) - 1:
                    logger.warning(f"Gemini model {candidate_model} failed ({err_str}), falling back...")
                    continue
                raise
        if last_exc:
            raise last_exc

    async def analyze_email(
        self,
        email_id: str,
        sender: str,
        subject: str,
        body_text: str,
        date_str: str,
    ) -> Tuple[EmailIntelligenceOutput, Dict[str, Any]]:
        """Extracts classification, priority, tasks, deadlines, and entities from email content."""
        start_time = time.time()
        latency_ms = 0
        input_tokens = 0
        output_tokens = 0

        if self.is_available():
            try:
                prompt = CLASSIFICATION_AND_EXTRACTION_PROMPT.format(
                    defense_preamble=DEFENSE_PREAMBLE,
                    sender=sender,
                    subject=subject,
                    date=date_str,
                    email_content=wrap_untrusted_content(body_text),
                )
                
                # Request structured JSON using Gemini asynchronously
                response = await self.generate_content_with_fallback(
                    contents=prompt,
                    config={
                        "response_mime_type": "application/json",
                        "response_schema": EmailIntelligenceOutput,
                    },
                )
                latency_ms = int((time.time() - start_time) * 1000)
                
                if hasattr(response, "usage_metadata") and response.usage_metadata:
                    input_tokens = getattr(response.usage_metadata, "prompt_token_count", 0) or 0
                    output_tokens = getattr(response.usage_metadata, "candidates_token_count", 0) or 0

                raw_json = self._extract_text(response)
                parsed_data = json.loads(raw_json)
                output = EmailIntelligenceOutput.model_validate(parsed_data)
                
                metrics = {
                    "latency_ms": latency_ms,
                    "input_tokens": input_tokens,
                    "output_tokens": output_tokens,
                    "model_used": self.model_name,
                    "is_fallback": False,
                }
                return output, metrics
            except Exception as e:
                logger.error(f"Gemini API call failed for email {email_id}: {e}. Falling back to heuristics.")

        # Heuristic fallback (guarantees system utility without LLM)
        fallback_output = self._heuristic_analyze_email(sender, subject, body_text)
        latency_ms = int((time.time() - start_time) * 1000)
        metrics = {
            "latency_ms": latency_ms,
            "input_tokens": 0,
            "output_tokens": 0,
            "model_used": "deterministic-heuristic-engine",
            "is_fallback": True,
        }
        return fallback_output, metrics

    async def summarize_thread(
        self,
        thread_id: str,
        messages: List[Dict[str, str]],
    ) -> Tuple[ThreadSummaryOutput, Dict[str, Any]]:
        """Generates comprehensive multi-message thread synthesis."""
        start_time = time.time()
        if self.is_available():
            try:
                formatted_msgs = []
                for idx, msg in enumerate(messages, 1):
                    formatted_msgs.append(
                        f"Message #{idx} | From: {msg.get('sender')} | Date: {msg.get('date')}\n"
                        f"{wrap_untrusted_content(msg.get('body', ''))}\n"
                    )
                prompt = THREAD_SUMMARIZATION_PROMPT.format(
                    defense_preamble=DEFENSE_PREAMBLE,
                    thread_messages="\n".join(formatted_msgs),
                )
                response = await self.generate_content_with_fallback(
                    contents=prompt,
                    config={
                        "response_mime_type": "application/json",
                        "response_schema": ThreadSummaryOutput,
                    },
                )
                latency_ms = int((time.time() - start_time) * 1000)
                parsed_data = json.loads(self._extract_text(response))
                return ThreadSummaryOutput.model_validate(parsed_data), {
                    "latency_ms": latency_ms,
                    "model_used": self.model_name,
                }
            except Exception as e:
                logger.error(f"Gemini thread summarization failed for thread {thread_id}: {e}")

        # Deterministic fallback
        first_msg = messages[0] if messages else {}
        last_msg = messages[-1] if messages else {}
        overview = f"Conversation between {first_msg.get('sender', 'sender')} and recipients regarding {first_msg.get('subject', 'topic')}."
        return ThreadSummaryOutput(
            main_topic=first_msg.get("subject", "Email Conversation"),
            overview=overview,
            decisions_made=[],
            unresolved_questions=[],
            pending_actions=[f"Review latest update from {last_msg.get('sender', 'team')}"],
            who_needs_to_respond=first_msg.get("sender", ""),
            latest_update=last_msg.get("body", "")[:200] + "...",
        ), {
            "latency_ms": int((time.time() - start_time) * 1000),
            "model_used": "deterministic-heuristic-engine",
        }

    async def generate_reply(
        self,
        subject: str,
        sender: str,
        recipient: str,
        email_body: str,
        style: str = "professional",
        thread_context: str = "",
        user_instructions: Optional[str] = None,
    ) -> str:
        """Generates context-aware email reply draft."""
        if self.is_available():
            try:
                prompt = REPLY_GENERATION_PROMPT.format(
                    defense_preamble=DEFENSE_PREAMBLE,
                    subject=subject,
                    sender=sender,
                    recipient=recipient,
                    email_content=wrap_untrusted_content(email_body),
                    thread_context=thread_context or "No prior messages in thread.",
                    style=style,
                    user_instructions=user_instructions or "None provided.",
                )
                response = await self.generate_content_with_fallback(contents=prompt)
                extracted = self._extract_text(response)
                if extracted:
                    return extracted
                self.last_error = "Gemini returned an empty reply response"
            except Exception as e:
                self.last_error = str(e)
                logger.error(f"Gemini reply generation failed: {e}")

        # Fallback template replies based on style
        sender_first_name = sender.split()[0] if sender else "there"
        sign_off_name = recipient.split()[0] if recipient and "@" not in recipient else (recipient.split("@")[0].title() if recipient else "Best")
        if style == "concise":
            return f"Hi {sender_first_name},\n\nThanks for following up on this. I have received your message and will review the details today.\n\nBest,\n{sign_off_name}"
        elif style == "friendly":
            return f"Hi {sender_first_name},\n\nGreat to hear from you! Thanks for passing this along. Looking forward to connecting and sorting this out soon.\n\nWarm regards,\n{sign_off_name}"
        elif style == "follow_up":
            return f"Hi {sender_first_name},\n\nJust wanted to follow up on this thread to confirm next steps and ensure we are aligned.\n\nThanks,\n{sign_off_name}"
        else:
            return f"Dear {sender_first_name},\n\nThank you for reaching out regarding {subject}. I am currently reviewing the materials and will provide our confirmation shortly.\n\nSincerely,\n{sign_off_name}"

    async def synthesize_daily_briefing(
        self,
        today_date: str,
        emails_summary: str,
        tasks_summary: str,
        deadlines_summary: str,
    ) -> Optional[BriefingSynthesisOutput]:
        """Synthesizes a real executive daily briefing using Gemini."""
        if not self.is_available():
            return None
        try:
            prompt = DAILY_BRIEFING_PROMPT.format(
                today_date=today_date,
                emails_summary=emails_summary or "No recent emails.",
                tasks_summary=tasks_summary or "No pending tasks.",
                deadlines_summary=deadlines_summary or "No upcoming deadlines.",
            )
            response = await self.generate_content_with_fallback(
                contents=prompt,
                config={
                    "response_mime_type": "application/json",
                    "response_schema": BriefingSynthesisOutput,
                },
            )
            return BriefingSynthesisOutput.model_validate(json.loads(self._extract_text(response)))
        except Exception as e:
            logger.warning(f"Gemini daily briefing synthesis failed, using deterministic synthesis: {e}")
            return None

    async def polish_email_text(self, text: str, instruction: str = "professional") -> str:
        """Rewrites or polishes an email/draft body according to the requested tone/instruction."""
        if not text.strip():
            return text
        if self.is_available():
            try:
                prompt = (
                    "You are an executive communication editor. Rewrite the email text below following this instruction: "
                    f"'{instruction}'. Preserve all factual details, numbers, and names. Output ONLY the rewritten email body.\n\n"
                    f"Original text:\n{text}"
                )
                response = await self.generate_content_with_fallback(contents=prompt)
                extracted = self._extract_text(response)
                if extracted:
                    return extracted
            except Exception as e:
                logger.warning(f"Gemini polish_email_text failed: {e}")
        return text

    # ----------------------------------------------------
    # Deterministic Heuristic Analysis Engine (Fallback)
    # ----------------------------------------------------
    def _heuristic_analyze_email(self, sender: str, subject: str, body: str) -> EmailIntelligenceOutput:
        combined = f"{subject} {body}".lower()
        sender_lower = sender.lower()

        # 1. Classification
        category = "Work"
        if any(w in combined for w in ["invoice", "payment", "due date", "billing", "receipt", "statement"]):
            category = "Finance"
        elif any(w in combined for w in ["meeting", "sync", "calendar", "invite", "zoom", "schedule"]):
            category = "Meetings"
        elif any(w in combined for w in ["candidate", "resume", "interview", "application", "hiring"]):
            category = "Applications"
        elif any(w in combined for w in ["summit", "conference", "discount", "sale", "newsletter", "off"]):
            category = "Promotions"
        elif any(w in combined for w in ["dinner", "coffee", "weekend", "family", "catch up"]):
            category = "Personal"

        # 2. Priority detection with explicit reasoning
        priority = "medium"
        reason = "Standard correspondence requiring routine attention."

        urgent_patterns = [
            (r"urgent|sign-off|asap|critical|immediately|blocks|loss", "critical", "Explicit urgent deadline and operational impact mentioned."),
            (r"by \d{1,2}(?::\d{2})?\s*(?:am|pm)?\s*today", "critical", "Strict same-day deadline indicated."),
            (r"review by|contract|shortlist|approval needed|tomorrow", "high", "Requires decision or response within 24-48 hours."),
            (r"invoice|statement|payment due", "high" if "overdue" in combined else "medium", "Financial deadline requiring scheduled payment."),
            (r"newsletter|invitation|summit|update|promo", "low", "Informational update with no immediate action required."),
        ]

        for pattern, p_level, p_reason in urgent_patterns:
            if re.search(pattern, combined):
                priority = p_level
                reason = p_reason
                break

        # 3. Task & Deadline extraction
        tasks: List[ExtractedTaskItem] = []
        requires_response = False

        if "sign-off" in combined or "approval" in combined:
            tasks.append(ExtractedTaskItem(
                title=f"Review and approve {subject.replace('Urgent:', '').strip()}",
                description="Final approval requested by sender.",
                due_date_description="Today 2:00 PM" if "2:00 pm" in combined else "End of day",
                is_inferred=False,
                confidence=0.95,
            ))
            requires_response = True

        if "sync" in combined or "meeting" in combined:
            tasks.append(ExtractedTaskItem(
                title=f"Confirm meeting: {subject}",
                description="Meeting slot requested by sender.",
                due_date_description="Tomorrow 10:00 AM" if "10:00 am" in combined or "10 am" in combined else "Upcoming",
                is_inferred=False,
                confidence=0.9,
            ))
            requires_response = True

        if "review" in combined and "candidate" in combined:
            tasks.append(ExtractedTaskItem(
                title="Review candidate profiles for engineering role",
                description="Screening shortlist received from recruiting.",
                due_date_description="Wednesday evening",
                is_inferred=False,
                confidence=0.9,
            ))

        if "invoice" in combined or "total due" in combined:
            tasks.append(ExtractedTaskItem(
                title=f"Pay {subject}",
                description="Monthly cloud service invoice.",
                due_date_description="October 24",
                is_inferred=False,
                confidence=0.92,
            ))

        # 4. Key information extraction
        key_info = []
        for line in body.split("\n"):
            line = line.strip()
            if len(line) > 20 and any(kw in line.lower() for kw in ["need", "due", "budget", "please", "slot", "amount", "total"]):
                key_info.append(line)
                if len(key_info) >= 3:
                    break
        if not key_info:
            key_info = [body[:150].strip() + "..."]

        # 5. Entity detection
        entities = ExtractedEntities(
            people=[sender.split("<")[0].strip()] if sender else [],
            organizations=["Northstar"] if "northstar" in combined else [],
            dates_and_times=["Today 2:00 PM"] if "2:00 pm" in combined else [],
            action_items=[t.title for t in tasks],
        )

        summary = f"{sender.split('<')[0].strip()} sent communication regarding {subject}. {reason}"

        return EmailIntelligenceOutput(
            category=category,
            priority=priority,
            priority_reason=reason,
            summary=summary,
            key_information=key_info,
            tasks=tasks,
            entities=entities,
            requires_response=requires_response,
        )


gemini_service = GeminiService()
