import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Sequence, Tuple
from pydantic import BaseModel, Field
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.core.logging import logger
from backend.app.core.mongodb import get_mongo_db
from backend.app.models.memory import ConversationMemoryState, UserMemory
from backend.app.models.user import User
from backend.app.models.workspace import AgentMessage
from backend.app.services.gemini_service import gemini_service


HOT_CONVERSATION_WINDOW = 12
COMPACT_THRESHOLD = 16
MAX_PROMPT_MEMORIES = 10
MAX_CROSS_SESSION_EPISODES = 3
MAX_ACTIVE_MEMORIES_PER_USER = 150

_STOPWORDS = {
    "a", "an", "and", "are", "as", "at", "be", "been", "being", "but", "by",
    "can", "could", "did", "do", "does", "for", "from", "had", "has", "have",
    "he", "her", "here", "him", "his", "how", "i", "if", "in", "into", "is",
    "it", "its", "just", "keep", "know", "like", "me", "my", "no", "not",
    "of", "on", "or", "our", "out", "please", "she", "should", "so", "some",
    "tell", "that", "the", "their", "them", "then", "there", "these", "they",
    "this", "those", "to", "too", "up", "us", "user", "very", "want", "was",
    "we", "were", "what", "when", "where", "which", "who", "why", "will",
    "with", "would", "you", "your",
}

_MEMORY_EXTRACTION_TRIGGERS = (
    "remember", "don't forget", "dont forget", "keep in mind", "note that",
    "from now on", "always ", "never ", "prefer", "preference", "my name",
    "call me", "i work", "i am ", "i'm ", "my role", "my team", "my boss",
    "my manager", "tone", "signature", "schedule", "timezone", "important",
    "vip", "don't delete", "do not delete", "instead of", "stop doing",
)

_EXPLICIT_REMEMBER_PATTERNS = [
    re.compile(r"(?:please\s+)?remember(?:\s+that)?\s+(.+)", re.IGNORECASE),
    re.compile(r"(?:please\s+)?keep in mind(?:\s+that)?\s+(.+)", re.IGNORECASE),
    re.compile(r"(?:please\s+)?note(?:\s+that)?\s+(.+)", re.IGNORECASE),
    re.compile(r"from now on[,:]?\s+(.+)", re.IGNORECASE),
    re.compile(r"(?:my name is|call me)\s+([a-zA-Z][a-zA-Z0-9 .'-]{1,40})", re.IGNORECASE),
]

_EXPLICIT_FORGET_PATTERNS = [
    re.compile(r"(?:please\s+)?forget(?:\s+about|\s+that)?\s+(.+)", re.IGNORECASE),
    re.compile(r"remove(?:\s+the)?\s+memory(?:\s+about|\s+of)?\s+(.+)", re.IGNORECASE),
]

_OFFER_QUESTION_RE = re.compile(
    r"([^.!?\n]*(?:would you like me to|want me to|shall i|should i|do you want me to|like me to|ready for me to)[^?\n]*\?)",
    re.IGNORECASE,
)


class ExtractedMemoryCandidate(BaseModel):
    fact: str = Field(description="Concise durable standalone statement about the user or their standing instructions.")
    category: str = Field(default="preference", description="One of: preference, identity, relationship, workflow, project, constraint, fact")
    importance: float = Field(default=0.75, ge=0.1, le=1.0)


class MemoryExtractionOutput(BaseModel):
    memories: List[ExtractedMemoryCandidate] = Field(default_factory=list)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: Optional[datetime]) -> datetime:
    if dt is None:
        return _utcnow()
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _tokenize(text: str) -> List[str]:
    raw = re.findall(r"[a-z0-9@._-]+", (text or "").lower())
    seen: List[str] = []
    for tok in raw:
        tok = tok.strip("._-")
        if len(tok) < 2 or tok in _STOPWORDS:
            continue
        if tok not in seen:
            seen.append(tok)
    return seen[:32]


def _jaccard(a: Sequence[str], b: Sequence[str]) -> float:
    sa, sb = set(a), set(b)
    if not sa or not sb:
        return 0.0
    inter = len(sa & sb)
    union = len(sa | sb)
    return inter / max(1, union)


def _infer_category(text: str) -> str:
    low = text.lower()
    if any(k in low for k in ("name is", "call me", "i am ", "i'm ", "timezone", "role is")):
        return "identity"
    if any(k in low for k in ("never ", "do not ", "don't ", "only if", "require confirmation", "must not")):
        return "constraint"
    if any(k in low for k in ("manager", "boss", "client", "colleague", "partner", "vip", "wife", "husband", "teammate")):
        return "relationship"
    if any(k in low for k in ("every ", "always ", "archive ", "label ", "sync ", "briefing", "workflow", "morning")):
        return "workflow"
    if any(k in low for k in ("project", "deadline", "launch", "interview", "exam", "semester", "startup", "mailmind")):
        return "project"
    return "preference"


def _infer_offer_action(offer_text: str, executed_tools: Sequence[Dict[str, Any]], pending_actions: Sequence[Dict[str, Any]]) -> Dict[str, Any]:
    if pending_actions:
        return {
            "type": "ui_card_confirm",
            "domain": "email_write",
            "labels": [str(a.get("label") or a.get("type") or "") for a in pending_actions[:3]],
            "instruction": "User must click the Confirm button in the UI card for send/forward/delete actions.",
        }

    low = (offer_text or "").lower()
    if not low:
        return {}
    if any(k in low for k in ("mark ", "unread", "as read")):
        return {
            "type": "mark_all_read",
            "domain": "email_write",
            "tool_hint": "bulk_manage_by_filter(action='mark_read', unread_only=True)",
        }
    if "archive" in low:
        return {"type": "archive_emails", "domain": "email_write", "tool_hint": "bulk_manage_by_filter(action='archive', ...)"}
    if any(k in low for k in ("delete", "trash", "spam", "deletion card")):
        return {"type": "prepare_delete", "domain": "email_write", "tool_hint": "bulk_manage_by_filter(action='delete', ...)"}
    if any(k in low for k in ("draft", "reply", "respond")):
        return {"type": "draft_reply", "domain": "email_write", "tool_hint": "generate_reply_draft / bulk_draft_replies"}
    if "send" in low or "forward" in low:
        return {"type": "prepare_send", "domain": "email_write", "tool_hint": "send_email / forward_email"}
    if any(k in low for k in ("calendar", "schedule", "meeting", "event", "reschedule")):
        return {"type": "calendar_action", "domain": "calendar", "tool_hint": "create_calendar_event / update_calendar_event"}
    if any(k in low for k in ("task", "deadline", "todo")):
        return {"type": "task_action", "domain": "tasks", "tool_hint": "create_task / update_task"}
    if any(k in low for k in ("sync", "refresh")):
        return {"type": "sync_gmail", "domain": "analytics_briefing", "tool_hint": "sync_gmail"}
    if "rule" in low:
        return {"type": "create_rule", "domain": "rules_contacts", "tool_hint": "create_email_rule"}
    return {"type": "follow_up", "domain": "email_read"}


def _detect_pending_offer(
    reply_text: str,
    executed_tools: Sequence[Dict[str, Any]],
    pending_actions: Sequence[Dict[str, Any]],
) -> Tuple[str, Dict[str, Any]]:
    if pending_actions:
        labels = "; ".join(str(a.get("label") or a.get("type") or "pending action") for a in pending_actions[:2])
        offer = f"Waiting for confirmation on UI card: {labels}"
        return offer, _infer_offer_action(offer, executed_tools, pending_actions)

    matches = _OFFER_QUESTION_RE.findall(reply_text or "")
    if not matches:
        return "", {}
    # Take the final clear offer question Milo just asked the user
    offer = re.sub(r"\s+", " ", matches[-1]).strip()[:320]
    return offer, _infer_offer_action(offer, executed_tools, pending_actions)


class MemoryService:
    """Production multi-tier AI memory layer (Long-Term Semantic, Session Working State, Compaction & Cross-Session Episodes)."""

    def __init__(self, db: AsyncSession):
        self.db = db

    # ------------------------------------------------------------------
    # Long-Term User Memory CRUD & Hybrid Retrieval
    # ------------------------------------------------------------------
    async def list_memories(self, user_id: str, active_only: bool = True) -> List[UserMemory]:
        stmt = select(UserMemory).where(UserMemory.user_id == user_id)
        if active_only:
            stmt = stmt.where(UserMemory.is_active == True)  # noqa: E712
        stmt = stmt.order_by(UserMemory.importance.desc(), UserMemory.updated_at.desc())
        return list((await self.db.execute(stmt)).scalars().all())

    async def save_memory(
        self,
        user_id: str,
        fact: str,
        category: str = "preference",
        importance: float = 0.75,
        confidence: float = 0.9,
        source: str = "auto",
        session_id: Optional[str] = None,
    ) -> Tuple[UserMemory, bool]:
        """Creates or deduplicates/merges a long-term memory item. Returns (row, created_new)."""
        clean_fact = re.sub(r"\s+", " ", (fact or "")).strip().rstrip(".")
        if len(clean_fact) < 4:
            raise ValueError("Memory fact is too short.")
        clean_fact = clean_fact[:500]
        if not clean_fact.endswith("."):
            clean_fact += "."

        valid_categories = {"preference", "identity", "relationship", "workflow", "project", "constraint", "fact"}
        norm_cat = category.lower().strip() if category else _infer_category(clean_fact)
        if norm_cat not in valid_categories:
            norm_cat = _infer_category(clean_fact)

        tokens = _tokenize(clean_fact)
        existing = await self.list_memories(user_id, active_only=True)

        now = _utcnow()
        best_match: Optional[UserMemory] = None
        best_sim = 0.0
        low_new = clean_fact.lower()

        for mem in existing:
            low_old = (mem.fact or "").lower()
            if low_new == low_old or (len(low_new) > 12 and (low_new[:-1] in low_old or low_old[:-1] in low_new)):
                best_match = mem
                best_sim = 1.0
                break
            sim = _jaccard(tokens, mem.keywords or _tokenize(mem.fact))
            if sim > best_sim:
                best_sim = sim
                best_match = mem

        if best_match and best_sim >= 0.55:
            best_match.fact = clean_fact
            best_match.category = norm_cat
            best_match.keywords = tokens
            best_match.importance = max(float(best_match.importance or 0.5), float(importance))
            best_match.confidence = max(float(best_match.confidence or 0.8), float(confidence))
            best_match.access_count = int(best_match.access_count or 1) + 1
            best_match.last_accessed_at = now
            if source == "explicit" or source == "manual":
                best_match.source = source
            await self.db.flush()
            await self._mirror_memory_mongo(best_match)
            return best_match, False

        row = UserMemory(
            user_id=user_id,
            category=norm_cat,
            fact=clean_fact,
            keywords=tokens,
            importance=min(max(float(importance), 0.2), 1.0),
            confidence=min(max(float(confidence), 0.3), 1.0),
            access_count=1,
            source=source,
            source_session_id=session_id,
            is_active=True,
            last_accessed_at=now,
        )
        self.db.add(row)
        await self.db.flush()

        # Trim oldest low-importance auto memories if exceeding cap
        if len(existing) + 1 > MAX_ACTIVE_MEMORIES_PER_USER:
            candidates = sorted(
                [m for m in existing if m.source == "auto"],
                key=lambda m: (float(m.importance or 0.5), _as_utc(m.last_accessed_at)),
            )
            for stale in candidates[: max(0, len(existing) + 1 - MAX_ACTIVE_MEMORIES_PER_USER)]:
                await self.db.delete(stale)
            await self.db.flush()

        await self._mirror_memory_mongo(row)
        return row, True

    async def delete_memory(self, user_id: str, memory_id: str) -> bool:
        stmt = delete(UserMemory).where(UserMemory.user_id == user_id, UserMemory.id == memory_id)
        res = await self.db.execute(stmt)
        await self.db.flush()
        await self._delete_memory_mongo(user_id, memory_id)
        return (res.rowcount or 0) > 0

    async def clear_all_memories(self, user_id: str) -> int:
        stmt = delete(UserMemory).where(UserMemory.user_id == user_id)
        res = await self.db.execute(stmt)
        await self.db.flush()
        mongo = get_mongo_db()
        if mongo is not None:
            try:
                await mongo.user_memories.delete_many({"user_id": user_id})
            except Exception:
                pass
        return int(res.rowcount or 0)

    async def forget_matching(self, user_id: str, query: str) -> List[str]:
        q_tokens = _tokenize(query)
        q_low = (query or "").strip().lower()
        if not q_tokens and not q_low:
            return []
        memories = await self.list_memories(user_id, active_only=True)
        removed: List[str] = []
        for mem in memories:
            fact_low = (mem.fact or "").lower()
            sim = _jaccard(q_tokens, mem.keywords or _tokenize(mem.fact))
            if (q_low and len(q_low) >= 4 and q_low in fact_low) or sim >= 0.35:
                removed.append(mem.fact)
                await self.delete_memory(user_id, mem.id)
        return removed

    async def recall_relevant_memories(
        self,
        user_id: str,
        query: str,
        limit: int = MAX_PROMPT_MEMORIES,
        touch: bool = True,
    ) -> List[UserMemory]:
        memories = await self.list_memories(user_id, active_only=True)
        if not memories:
            return []

        q_tokens = _tokenize(query)
        now = _utcnow()
        scored: List[Tuple[float, UserMemory]] = []

        for mem in memories:
            m_tokens = mem.keywords or _tokenize(mem.fact)
            overlap = _jaccard(q_tokens, m_tokens)
            direct_hit = 0.35 if any(tok in (mem.fact or "").lower() for tok in q_tokens) else 0.0
            cat_boost = 0.28 if mem.category in ("constraint", "identity", "preference") else 0.12
            age_days = max(0.0, (now - _as_utc(mem.last_accessed_at or mem.updated_at)).total_seconds() / 86400.0)
            recency = 1.0 / (1.0 + age_days * 0.07)
            reinforcement = min(0.2, int(mem.access_count or 1) * 0.025)
            score = (
                overlap * 1.6
                + direct_hit
                + float(mem.importance or 0.7) * 0.75
                + cat_boost
                + recency * 0.3
                + reinforcement
            )
            scored.append((score, mem))

        scored.sort(key=lambda pair: pair[0], reverse=True)
        selected = [m for _, m in scored[:limit]]

        if touch and selected:
            for mem in selected:
                mem.access_count = int(mem.access_count or 1) + 1
                mem.last_accessed_at = now
            await self.db.flush()

        return selected

    async def _mirror_memory_mongo(self, mem: UserMemory) -> None:
        mongo = get_mongo_db()
        if mongo is None:
            return
        try:
            await mongo.user_memories.update_one(
                {"id": mem.id},
                {
                    "$set": {
                        "id": mem.id,
                        "user_id": mem.user_id,
                        "category": mem.category,
                        "fact": mem.fact,
                        "keywords": mem.keywords or [],
                        "importance": mem.importance,
                        "confidence": mem.confidence,
                        "source": mem.source,
                        "is_active": mem.is_active,
                        "updated_at": _utcnow().isoformat(),
                    }
                },
                upsert=True,
            )
        except Exception:
            pass

    async def _delete_memory_mongo(self, user_id: str, memory_id: str) -> None:
        mongo = get_mongo_db()
        if mongo is None:
            return
        try:
            await mongo.user_memories.delete_one({"id": memory_id, "user_id": user_id})
        except Exception:
            pass

    # ------------------------------------------------------------------
    # Session Working Memory, Entity Refs & Rolling Compaction
    # ------------------------------------------------------------------
    async def get_or_create_session_state(self, user_id: str, session_id: str = "default") -> ConversationMemoryState:
        stmt = select(ConversationMemoryState).where(
            ConversationMemoryState.user_id == user_id,
            ConversationMemoryState.session_id == session_id,
        )
        state = (await self.db.execute(stmt)).scalar_one_or_none()
        if state:
            return state
        state = ConversationMemoryState(
            user_id=user_id,
            session_id=session_id,
            title="New Conversation",
            rolling_summary="",
            summarized_up_to_count=0,
            last_topic="",
            pending_offer="",
            pending_offer_action={},
            active_entities={},
        )
        self.db.add(state)
        await self.db.flush()
        return state

    async def get_session_state_readonly(self, user_id: str, session_id: str = "default") -> Optional[ConversationMemoryState]:
        stmt = select(ConversationMemoryState).where(
            ConversationMemoryState.user_id == user_id,
            ConversationMemoryState.session_id == session_id,
        )
        return (await self.db.execute(stmt)).scalar_one_or_none()

    async def clear_session_state(self, user_id: str, session_id: str = "default") -> None:
        stmt = delete(ConversationMemoryState).where(
            ConversationMemoryState.user_id == user_id,
            ConversationMemoryState.session_id == session_id,
        )
        await self.db.execute(stmt)
        await self.db.flush()

    async def get_router_working_context(self, user_id: str, session_id: str = "default") -> Dict[str, Any]:
        """Lightweight read of active offer, last turn, and entity hints for context-aware routing."""
        state = await self.get_session_state_readonly(user_id, session_id)
        stmt = (
            select(AgentMessage)
            .where(AgentMessage.user_id == user_id, AgentMessage.session_id == session_id)
            .order_by(AgentMessage.created_at.desc())
            .limit(4)
        )
        recent_desc = list((await self.db.execute(stmt)).scalars().all())
        last_assistant = next((m for m in recent_desc if m.role == "assistant"), None)

        pending_offer = (state.pending_offer if state else "") or ""
        pending_offer_action = dict(state.pending_offer_action or {}) if state else {}

        # Fallback: derive pending offer from latest assistant message if state hasn't persisted one yet
        if not pending_offer and last_assistant:
            inferred_offer, inferred_action = _detect_pending_offer(
                last_assistant.content,
                last_assistant.tool_calls or [],
                last_assistant.pending_actions or [],
            )
            pending_offer = inferred_offer
            pending_offer_action = inferred_action

        return {
            "has_history": bool(recent_desc),
            "pending_offer": pending_offer,
            "pending_offer_action": pending_offer_action,
            "last_topic": (state.last_topic if state else "") or "",
            "active_entities": dict(state.active_entities or {}) if state else {},
            "last_assistant_preview": (last_assistant.content[:280] if last_assistant else ""),
        }

    async def maybe_compact_session(
        self,
        user_id: str,
        session_id: str,
        all_rows: Sequence[AgentMessage],
    ) -> ConversationMemoryState:
        """Compacts older conversation messages beyond HOT_CONVERSATION_WINDOW into a rolling summary."""
        state = await self.get_or_create_session_state(user_id, session_id)
        total = len(all_rows)
        if total <= COMPACT_THRESHOLD:
            return state

        compact_end = total - HOT_CONVERSATION_WINDOW
        if compact_end <= int(state.summarized_up_to_count or 0) + 3:
            return state

        slice_to_compact = all_rows[int(state.summarized_up_to_count or 0) : compact_end]
        if not slice_to_compact:
            return state

        transcript_lines: List[str] = []
        for m in slice_to_compact:
            speaker = "User" if m.role == "user" else "Milo"
            txt = re.sub(r"\s+", " ", (m.content or "")).strip()
            tool_names = [t.get("name") for t in (m.tool_calls or []) if t.get("name")]
            tool_note = f" [Tools: {', '.join(tool_names[:4])}]" if tool_names else ""
            transcript_lines.append(f"- {speaker}: {txt[:260]}{tool_note}")

        transcript = "\n".join(transcript_lines)
        new_summary = ""
        if gemini_service.is_available():
            try:
                prompt = (
                    "Update the rolling conversation memory summary so an AI executive email assistant keeps full continuity.\n"
                    "Keep it concise (max 180 words), factual, bulleted: capture user requests, concrete decisions/actions completed, "
                    "key email subjects/senders/tasks/dates discussed, and any unresolved follow-ups.\n\n"
                    f"Existing summary:\n{state.rolling_summary or '(none)'}\n\n"
                    f"Newer turns to fold in:\n{transcript}\n\n"
                    "Return only the updated concise summary:"
                )
                resp = await gemini_service.generate_content_with_fallback(contents=prompt, thinking_budget=0)
                new_summary = gemini_service._extract_text(resp).strip()
            except Exception as exc:
                logger.debug(f"Rolling compaction LLM skipped ({type(exc).__name__}); using deterministic compactor.")

        if not new_summary:
            prev = (state.rolling_summary + "\n") if state.rolling_summary else ""
            new_summary = (prev + "\n".join(transcript_lines[-8:])).strip()[-1800:]

        state.rolling_summary = new_summary[:2400]
        state.summarized_up_to_count = compact_end
        await self.db.flush()
        return state

    async def get_cross_session_episodes(
        self,
        user_id: str,
        current_session_id: str,
        limit: int = MAX_CROSS_SESSION_EPISODES,
    ) -> List[Dict[str, str]]:
        """Retrieves compact summaries from other recent chat sessions for cross-session continuity."""
        cutoff = _utcnow() - timedelta(days=14)
        stmt = (
            select(ConversationMemoryState)
            .where(
                ConversationMemoryState.user_id == user_id,
                ConversationMemoryState.session_id != current_session_id,
                ConversationMemoryState.updated_at >= cutoff,
            )
            .order_by(ConversationMemoryState.updated_at.desc())
            .limit(limit + 2)
        )
        states = list((await self.db.execute(stmt)).scalars().all())
        episodes: List[Dict[str, str]] = []

        for st in states:
            digest = (st.rolling_summary or "").strip()
            if not digest:
                # Pull last 2 exchanges from that session if not compacted yet
                msg_stmt = (
                    select(AgentMessage)
                    .where(AgentMessage.user_id == user_id, AgentMessage.session_id == st.session_id)
                    .order_by(AgentMessage.created_at.desc())
                    .limit(4)
                )
                msgs = list(reversed((await self.db.execute(msg_stmt)).scalars().all()))
                if not msgs:
                    continue
                parts: List[str] = []
                for m in msgs:
                    speaker = "User" if m.role == "user" else "Milo"
                    snippet = re.sub(r"\s+", " ", m.content or "").strip()[:110]
                    parts.append(f"{speaker}: {snippet}")
                digest = " | ".join(parts)
            if digest:
                episodes.append({
                    "session_id": st.session_id,
                    "title": st.title or st.last_topic or st.session_id,
                    "summary": digest[:420],
                    "when": _as_utc(st.updated_at).strftime("%b %d %H:%M UTC"),
                })
            if len(episodes) >= limit:
                break
        return episodes

    async def build_prompt_memory_block(
        self,
        user: User,
        session_id: str,
        current_message: str,
    ) -> Tuple[str, ConversationMemoryState, List[str]]:
        """Builds the structured multi-tier memory block injected into Milo's system instruction.

        Returns (formatted_block, session_state, recalled_memory_facts).
        """
        state = await self.get_or_create_session_state(user.id, session_id)
        search_query = f"{current_message} {state.last_topic or ''} {state.pending_offer or ''}".strip()
        recalled = await self.recall_relevant_memories(user.id, query=search_query, limit=MAX_PROMPT_MEMORIES, touch=True)
        episodes = await self.get_cross_session_episodes(user.id, current_session_id=session_id)

        sections: List[str] = []

        if recalled:
            mem_lines = [f"- [{m.category.upper()}] {m.fact}" for m in recalled]
            sections.append(
                "[LONG-TERM USER MEMORY (persistent across all chats — apply naturally without redundantly announcing it)]\n"
                + "\n".join(mem_lines)
            )

        working_lines: List[str] = []
        if state.pending_offer:
            offer_hint = ""
            if state.pending_offer_action and state.pending_offer_action.get("tool_hint"):
                offer_hint = f" (Likely next step if user confirms: {state.pending_offer_action['tool_hint']})"
            working_lines.append(
                f"- **PENDING OFFER FROM LAST TURN**: \"{state.pending_offer}\"{offer_hint}. "
                "If the user just replied 'yes', 'ok', 'sure', 'do it', or 'go ahead', fulfill THIS exact pending offer (do NOT switch back to older unrelated topics)!"
            )
        if state.last_topic:
            working_lines.append(f"- Current session topic: {state.last_topic}")

        ent = dict(state.active_entities or {})
        if ent.get("emails"):
            e_lines = [
                f"  #{i+1} id={e.get('id')} | {e.get('subject')} ({e.get('sender')}, {'unread' if e.get('is_unread') else 'read'})"
                for i, e in enumerate(ent["emails"][:8])
            ]
            working_lines.append("- Recently discussed emails (use exact IDs when user says 'the first one', 'that email', 'reply to him'):\n" + "\n".join(e_lines))
        if ent.get("tasks"):
            t_lines = [f"  #{i+1} id={t.get('id')} | {t.get('title')}" for i, t in enumerate(ent["tasks"][:6])]
            working_lines.append("- Recently discussed tasks:\n" + "\n".join(t_lines))
        if ent.get("events"):
            ev_lines = [f"  #{i+1} id={ev.get('id')} | {ev.get('title')} ({ev.get('start')})" for i, ev in enumerate(ent["events"][:6])]
            working_lines.append("- Recently discussed calendar events:\n" + "\n".join(ev_lines))
        if ent.get("drafts"):
            d_lines = [f"  #{i+1} id={d.get('id')} | {d.get('subject')} -> {d.get('to')}" for i, d in enumerate(ent["drafts"][:6])]
            working_lines.append("- Recently discussed drafts:\n" + "\n".join(d_lines))

        if working_lines:
            sections.append("[SESSION WORKING MEMORY]\n" + "\n".join(working_lines))

        if state.rolling_summary:
            sections.append("[EARLIER IN THIS CONVERSATION (compacted memory)]\n" + state.rolling_summary)

        if episodes:
            ep_lines = [f"- ({ep['when']} · {ep['title']}): {ep['summary']}" for ep in episodes]
            sections.append("[RECENT CROSS-SESSION MEMORY (for continuity if user references earlier chats)]\n" + "\n".join(ep_lines))

        if not sections:
            return "", state, []

        block = "\n\n=== MILO MEMORY CONTEXT ===\n" + "\n\n".join(sections) + "\n=== END MEMORY CONTEXT ==="
        return block, state, [m.fact for m in recalled]

    @staticmethod
    def format_assistant_history_turn(row: Dict[str, Any]) -> str:
        """Formats a prior assistant message with compact tool/action trace so the LLM retains grounded turn state."""
        text = row.get("content") or ""
        tools = row.get("tool_calls") or []
        pending = row.get("pending_actions") or []
        notes: List[str] = []
        if tools:
            summary = ", ".join(f"{t.get('name')}({t.get('status', 'ok')})" for t in tools[:5])
            notes.append(f"Tools used: {summary}")
        if pending:
            labels = ", ".join(str(p.get("label") or p.get("type")) for p in pending[:3])
            notes.append(f"UI confirmation cards queued: {labels}")
        if not notes:
            return text
        return f"{text}\n\n[Turn execution trace: {' | '.join(notes)}]"

    # ------------------------------------------------------------------
    # Post-Turn Consolidation (Working State + Auto Memory Extraction)
    # ------------------------------------------------------------------
    async def update_working_state(
        self,
        user_id: str,
        session_id: str,
        user_message: str,
        reply_text: str,
        executed_tools: Sequence[Dict[str, Any]],
        pending_actions: Sequence[Dict[str, Any]],
        tool_artifacts: Optional[Dict[str, Any]] = None,
    ) -> ConversationMemoryState:
        state = await self.get_or_create_session_state(user_id, session_id)
        ent = dict(state.active_entities or {})
        artifacts = tool_artifacts or {}

        for key in ("emails", "tasks", "events", "drafts"):
            if artifacts.get(key):
                ent[key] = artifacts[key][:10]

        if executed_tools:
            ent["last_tools"] = [
                {"name": t.get("name"), "status": t.get("status", "ok")}
                for t in executed_tools[:6]
            ]

        offer, offer_action = _detect_pending_offer(reply_text, executed_tools, pending_actions)
        state.pending_offer = offer
        state.pending_offer_action = offer_action
        state.active_entities = ent

        # Set readable session title / topic on first substantive turn
        clean_msg = re.sub(r"\s+", " ", (user_message or "")).strip()
        confirm_words = {"yes", "yep", "yeah", "sure", "ok", "okay", "do it", "go ahead", "confirm", "no", "cancel"}
        if clean_msg.lower().rstrip("!.?") not in confirm_words and len(clean_msg) > 3:
            if not state.title or state.title == "New Conversation":
                state.title = clean_msg[:72]
            state.last_topic = clean_msg[:140]

        await self.db.flush()
        return state

    async def consolidate_turn_memory(
        self,
        user_id: str,
        session_id: str,
        user_message: str,
        reply_text: str,
    ) -> List[str]:
        """Extracts durable user preferences/facts/forget-requests after a turn cleanly and safely."""
        saved_facts: List[str] = []
        msg = (user_message or "").strip()
        if not msg:
            return saved_facts

        # 1. Explicit forget intent
        for pat in _EXPLICIT_FORGET_PATTERNS:
            m = pat.search(msg)
            if m:
                target = m.group(1).strip()
                removed = await self.forget_matching(user_id, target)
                if removed:
                    logger.info(f"Forgot {len(removed)} memories for user {user_id} matching '{target[:40]}'")
                return saved_facts

        # 2. Explicit remember rules (deterministic fallback guarantees capture even without LLM tool call)
        for pat in _EXPLICIT_REMEMBER_PATTERNS:
            m = pat.search(msg)
            if m:
                raw_fact = m.group(1).strip()
                if len(raw_fact) >= 4 and len(raw_fact.split()) >= 2:
                    if pat.pattern.startswith("(?:my name"):
                        raw_fact = f"User prefers to be called {raw_fact}"
                    row, created = await self.save_memory(
                        user_id=user_id,
                        fact=raw_fact,
                        category=_infer_category(raw_fact),
                        importance=0.92,
                        confidence=0.95,
                        source="explicit",
                        session_id=session_id,
                    )
                    if created:
                        saved_facts.append(row.fact)
                    return saved_facts

        # 3. Selective Gemini semantic memory extraction on preference/personal/workflow cues
        low = msg.lower()
        words = low.split()
        should_extract = (
            len(words) >= 5
            and len(msg) <= 900
            and any(trig in low for trig in _MEMORY_EXTRACTION_TRIGGERS)
        )
        if not should_extract or not gemini_service.is_available():
            return saved_facts

        try:
            prompt = (
                "Extract ONLY durable, long-term personal facts, preferences, VIP contacts, communication style rules, "
                "or standing constraints that will still be useful weeks from now.\n"
                "NEVER save ephemeral requests (like 'check unread', 'mark all as read', 'sync inbox', counts, OTPs, spam senders).\n"
                "Return an empty list `memories: []` for ordinary commands.\n\n"
                f"User message: {msg}\n"
                f"Assistant reply: {reply_text[:400]}"
            )
            resp = await gemini_service.generate_content_with_fallback(
                contents=prompt,
                config={
                    "response_mime_type": "application/json",
                    "response_schema": MemoryExtractionOutput,
                },
                thinking_budget=0,
            )
            raw_json = gemini_service._extract_text(resp)
            if not raw_json:
                return saved_facts
            parsed = MemoryExtractionOutput.model_validate_json(raw_json)
            for cand in parsed.memories[:3]:
                if cand.fact and len(cand.fact.strip()) >= 6:
                    row, created = await self.save_memory(
                        user_id=user_id,
                        fact=cand.fact,
                        category=cand.category,
                        importance=cand.importance,
                        confidence=0.85,
                        source="auto",
                        session_id=session_id,
                    )
                    if created:
                        saved_facts.append(row.fact)
        except Exception as exc:
            logger.debug(f"Auto memory extraction skipped ({type(exc).__name__})")

        return saved_facts
