from dataclasses import dataclass, field
import re
from typing import Dict, List, Literal, Optional, Sequence
from google.genai import types

RouteTier = Literal["instant_chat", "direct_fast_path", "scoped_fast_agent", "deep_agentic"]

TOOL_DOMAIN_MAP: Dict[str, List[str]] = {
    "email_read": [
        "search_emails",
        "get_email_details",
        "summarize_email_thread",
        "find_emails_needing_reply",
        "search_live_gmail",
        "analyze_sender_relationship",
    ],
    "email_write": [
        "update_email",
        "bulk_manage_emails",
        "bulk_manage_by_filter",
        "delete_email",
        "generate_reply_draft",
        "bulk_draft_replies",
        "update_draft",
        "delete_draft",
        "list_drafts",
        "send_email",
        "forward_email",
        "list_gmail_labels",
        "create_gmail_label",
        "apply_gmail_labels",
    ],
    "tasks": [
        "list_tasks",
        "create_task",
        "update_task",
        "delete_task",
        "extract_tasks_from_email",
        "complete_all_tasks_for_email",
    ],
    "calendar": [
        "list_calendar_events",
        "create_calendar_event",
        "update_calendar_event",
        "delete_calendar_event",
        "sync_calendar",
    ],
    "rules_contacts": [
        "list_email_rules",
        "create_email_rule",
        "delete_email_rule",
        "run_email_rules",
        "list_contacts",
        "set_vip_contact",
    ],
    "analytics_briefing": [
        "get_analytics_and_stats",
        "get_or_refresh_briefing",
        "reanalyze_email",
        "batch_reanalyze_inbox",
        "sync_gmail",
    ],
    "settings": [
        "get_workspace_settings",
        "update_workspace_settings",
    ],
    "memory": [
        "save_user_memory",
        "recall_user_memories",
        "forget_user_memory",
    ],
}

ALL_DOMAINS: List[str] = list(TOOL_DOMAIN_MAP.keys())


@dataclass
class SegregatedRoute:
    tier: RouteTier
    reason: str
    fast_intent: Optional[str] = None
    domains: List[str] = field(default_factory=list)
    thinking_budget: int = 0
    history_limit: int = 4
    max_turns: int = 5


_GREETING_SET = {
    "hi",
    "hello",
    "hey",
    "hey there",
    "hi there",
    "good morning",
    "good afternoon",
    "good evening",
    "thanks",
    "thank you",
    "ty",
    "cool",
    "nice",
    "great",
}

_STANDALONE_ACK_SET = {"ok", "okay"}

_AFFIRMATIVE_FOLLOWUPS = {
    "yes", "yep", "yeah", "yea", "yup", "sure", "ok", "okay",
    "go ahead", "do it", "please do", "yes please", "sounds good",
    "confirm", "proceed", "yes do it", "go for it", "make it so",
}

_NEGATIVE_FOLLOWUPS = {
    "no", "nope", "nah", "cancel", "stop", "never mind", "nevermind",
    "don't", "do not", "skip", "leave it", "no thanks",
}

_ANAPHORA_MARKERS = (
    "first one", "second one", "third one", "last one", "that one",
    "this one", "these", "those", "him", "her", "them", "that email",
    "that thread", "that task", "that meeting", "what about", "how about",
    "and what", "anything else", "tell me more", "more details",
)

_MARK_ALL_READ_RE = re.compile(
    r"\bmark\s+(?:all|every)(?:\s+(?:the|of\s+the|my|unread|inbox|remaining))*\s*(?:e?mails?|mails?|messages?|threads?)?\s*(?:as\s+)?read\b"
)

_COMPLEX_VERBS = (
    "summarize",
    "summary",
    "explain",
    "why ",
    "draft",
    "reply",
    "respond",
    "write ",
    "compose",
    "forward",
    "send ",
    "create ",
    "make ",
    "add ",
    "edit ",
    "update ",
    "schedule",
    "book ",
    "reschedule",
    "delete",
    "trash",
    "remove",
    "triage",
    "briefing",
    "audit",
    "reanalyze",
    "extract",
    "needing reply",
    "waiting on",
    "about ",
    "from ",
    "search ",
    "filter ",
    "label",
    "vip ",
    "setting",
    "polish",
    "rewrite",
    "compare",
)

_DEEP_MARKERS = (
    "triage",
    "briefing",
    "executive summary",
    "prepare my day",
    "morning routine",
    "handle my inbox",
    "everything",
    "all of my",
    "full audit",
    "end to end",
    "step by step",
)


def _normalize(text: str) -> str:
    cleaned = re.sub(r"[^\w\s?']", " ", text.lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def _detect_domains(msg_norm: str) -> List[str]:
    domains: List[str] = []

    if any(k in msg_norm for k in ("email", "inbox", "mail", "unread", "starred", "thread", "sender", "subject", "message", "gmail", "promo", "newsletter", "invoice")):
        domains.append("email_read")
    if any(k in msg_norm for k in ("reply", "draft", "send", "forward", "archive", "star", "unstar", "mark read", "mark unread", "delete email", "trash", "label", "bulk", "clean")):
        domains.append("email_write")
    if any(k in msg_norm for k in ("task", "todo", "to do", "deadline", "action item", "checklist")):
        domains.append("tasks")
    if any(k in msg_norm for k in ("calendar", "meeting", "event", "schedule", "appointment", "invite")):
        domains.append("calendar")
    if any(k in msg_norm for k in ("rule", "automation", "auto archive", "vip", "contact", "sender history")):
        domains.append("rules_contacts")
    if any(k in msg_norm for k in ("analytic", "stat", "breakdown", "briefing", "metric", "trend", "reanalyze", "sync", "count")):
        domains.append("analytics_briefing")
    if any(k in msg_norm for k in ("setting", "preference", "confirm before send", "theme", "sync window")):
        domains.append("settings")
    if any(k in msg_norm for k in ("remember", "forget", "prefer", "always", "never", "memory", "about me", "earlier", "last time", "previous", "before")):
        domains.append("memory")

    # Actions on drafts/tasks/rules often need email lookup context first
    if any(d in domains for d in ("email_write", "tasks")) and "email_read" not in domains:
        domains.insert(0, "email_read")

    if not domains:
        domains = ["email_read", "tasks", "analytics_briefing", "memory"]
    elif "memory" not in domains and len(msg_norm.split()) >= 6:
        domains.append("memory")

    return domains


def build_scoped_tools(
    all_declarations: Sequence[types.FunctionDeclaration],
    domains: List[str],
) -> types.Tool:
    """Filters the full tool registry down to only tools belonging to selected domains."""
    allowed_names = set()
    for d in domains:
        allowed_names.update(TOOL_DOMAIN_MAP.get(d, []))

    filtered = [fd for fd in all_declarations if fd.name in allowed_names]
    if not filtered:
        filtered = list(all_declarations)
    return types.Tool(function_declarations=filtered)


def classify_query(
    message: str,
    working_context: Optional[Dict[str, object]] = None,
) -> SegregatedRoute:
    """
    Context-Aware Query Segregation Layer:
    Inspects user intent + session working memory in <1ms and selects the optimal execution tier:
    - instant_chat: zero DB queries, zero LLM calls
    - direct_fast_path: deterministic workspace query/action, zero LLM calls
    - scoped_fast_agent: Gemini with domain-filtered tools + full working/long-term memory
    - deep_agentic: Full-tool Chief of Staff with reasoning budget + full multi-tier memory
    """
    msg_norm = _normalize(message)
    words = msg_norm.split()
    stripped_q = msg_norm.rstrip("?")

    ctx = working_context or {}
    has_history = bool(ctx.get("has_history"))
    pending_offer = str(ctx.get("pending_offer") or "").strip()
    pending_action = dict(ctx.get("pending_offer_action") or {}) if isinstance(ctx.get("pending_offer_action"), dict) else {}

    # Context-aware conversational follow-ups & confirmations BEFORE greeting fast-exit
    is_affirmative = stripped_q in _AFFIRMATIVE_FOLLOWUPS
    is_negative = stripped_q in _NEGATIVE_FOLLOWUPS
    is_anaphora = any(m in msg_norm for m in _ANAPHORA_MARKERS) or (len(words) <= 5 and has_history and any(w in words for w in ("it", "them", "that", "those", "this", "why", "more", "explain", "yes", "ok", "okay")))

    if is_affirmative and pending_offer:
        offer_type = str(pending_action.get("type") or "")
        if offer_type == "mark_all_read":
            return SegregatedRoute(
                tier="direct_fast_path",
                reason="Confirmed pending offer to mark all unread emails as read",
                fast_intent="mark_all_read",
                domains=["email_write"],
                thinking_budget=0,
                history_limit=12,
                max_turns=0,
            )
        offer_domain = str(pending_action.get("domain") or "email_read")
        follow_domains = list(dict.fromkeys([offer_domain, "email_read", "email_write", "tasks", "calendar", "memory"]))
        return SegregatedRoute(
            tier="scoped_fast_agent",
            reason=f"Conversational confirmation bound to pending offer ({offer_type or 'follow_up'})",
            domains=follow_domains,
            thinking_budget=64,
            history_limit=12,
            max_turns=6,
        )

    if (is_affirmative or is_negative or is_anaphora) and has_history:
        ctx_domains = _detect_domains(f"{msg_norm} {ctx.get('last_topic', '')}".strip())
        if pending_action.get("domain") and pending_action["domain"] not in ctx_domains:
            ctx_domains.insert(0, str(pending_action["domain"]))
        for d in ("email_read", "email_write", "memory"):
            if d not in ctx_domains:
                ctx_domains.append(d)
        return SegregatedRoute(
            tier="scoped_fast_agent",
            reason="Context-aware conversational follow-up using working memory",
            domains=ctx_domains,
            thinking_budget=64,
            history_limit=12,
            max_turns=6,
        )

    # Tier 0: Instant conversational greetings & help
    if stripped_q in _GREETING_SET or (not has_history and stripped_q in _STANDALONE_ACK_SET) or (len(words) <= 3 and stripped_q.startswith(("hi ", "hello ", "hey ", "thanks "))):
        return SegregatedRoute(
            tier="instant_chat",
            reason="Instant conversational response without LLM latency",
            fast_intent="greeting",
            domains=[],
            thinking_budget=0,
            history_limit=0,
            max_turns=0,
        )

    if stripped_q in {"help", "what can you do", "what can u do", "capabilities", "features", "commands"}:
        return SegregatedRoute(
            tier="instant_chat",
            reason="Instant capabilities overview without LLM latency",
            fast_intent="help",
            domains=[],
            thinking_budget=0,
            history_limit=0,
            max_turns=0,
        )

    # Disqualify Tier 1 if nuance, memory recall/save, sender filter, or multi-step clauses exist
    has_filter_qualifier = any(k in msg_norm for k in ("from ", "about ", "with ", "before ", "after ", "remember", "forget"))
    if _MARK_ALL_READ_RE.search(msg_norm) and not has_filter_qualifier:
        return SegregatedRoute(
            tier="direct_fast_path",
            reason="Direct bulk mark-all-read execution without LLM overhead",
            fast_intent="mark_all_read",
            domains=["email_write"],
            thinking_budget=0,
            history_limit=0,
            max_turns=0,
        )

    # Disqualify Tier 1 if nuanced reasoning, generative output, or multi-step clauses exist
    has_complex_verb = any(v in msg_norm for v in _COMPLEX_VERBS)
    is_multistep = (
        " and then " in msg_norm
        or " then " in msg_norm
        or ", and " in msg_norm
        or msg_norm.count(" and ") >= 2
        or len(words) > 10
    )

    if not has_complex_verb and not is_multistep:
        if any(k in msg_norm for k in ("archive promotions", "archive all promotions", "clean promotions", "clear promotions", "archive promo")):
            return SegregatedRoute(
                tier="direct_fast_path",
                reason="Direct bulk promotion archive without LLM overhead",
                fast_intent="archive_promotions",
                domains=["email_write"],
                thinking_budget=0,
                history_limit=0,
                max_turns=0,
            )

        if any(k in msg_norm for k in ("mark all read", "mark unread read", "mark all unread as read", "clear unread")):
            return SegregatedRoute(
                tier="direct_fast_path",
                reason="Direct bulk mark-read execution without LLM overhead",
                fast_intent="mark_all_read",
                domains=["email_write"],
                thinking_budget=0,
                history_limit=0,
                max_turns=0,
            )

        if any(k in msg_norm for k in ("run rules", "run email rules")):
            return SegregatedRoute(
                tier="direct_fast_path",
                reason="Direct automation rule execution without LLM overhead",
                fast_intent="run_rules",
                domains=["rules_contacts"],
                thinking_budget=0,
                history_limit=0,
                max_turns=0,
            )

        if stripped_q in {"sync", "sync gmail", "sync emails", "sync inbox", "refresh inbox", "check new emails"}:
            return SegregatedRoute(
                tier="direct_fast_path",
                reason="Direct Gmail sync without LLM overhead",
                fast_intent="sync_gmail",
                domains=["analytics_briefing"],
                thinking_budget=0,
                history_limit=0,
                max_turns=0,
            )

        if any(k in msg_norm for k in ("analytic", "inbox stats", "workspace stats", "email stats", "how many unread", "how many emails", "mailbox stats")):
            return SegregatedRoute(
                tier="direct_fast_path",
                reason="Direct analytics snapshot without LLM overhead",
                fast_intent="inbox_stats",
                domains=["analytics_briefing"],
                thinking_budget=0,
                history_limit=0,
                max_turns=0,
            )

        if any(k in msg_norm for k in ("critical email", "urgent email", "high priority email", "important email")):
            return SegregatedRoute(
                tier="direct_fast_path",
                reason="Direct priority inbox query without LLM overhead",
                fast_intent="list_urgent_emails",
                domains=["email_read"],
                thinking_budget=0,
                history_limit=0,
                max_turns=0,
            )

        if any(k in msg_norm for k in ("starred email", "starred message", "my starred")):
            return SegregatedRoute(
                tier="direct_fast_path",
                reason="Direct starred emails lookup without LLM overhead",
                fast_intent="list_starred_emails",
                domains=["email_read"],
                thinking_budget=0,
                history_limit=0,
                max_turns=0,
            )

        if any(k in msg_norm for k in ("unread", "show emails", "list emails", "my emails", "recent emails", "check inbox", "show inbox")):
            return SegregatedRoute(
                tier="direct_fast_path",
                reason="Direct inbox email query without LLM overhead",
                fast_intent="list_unread_emails" if "unread" in msg_norm else "list_recent_emails",
                domains=["email_read"],
                thinking_budget=0,
                history_limit=0,
                max_turns=0,
            )

        if any(k in msg_norm for k in ("task", "todo", "to do")):
            return SegregatedRoute(
                tier="direct_fast_path",
                reason="Direct task list lookup without LLM overhead",
                fast_intent="list_tasks",
                domains=["tasks"],
                thinking_budget=0,
                history_limit=0,
                max_turns=0,
            )

        if any(k in msg_norm for k in ("calendar", "meeting", "upcoming event", "my schedule", "events")):
            return SegregatedRoute(
                tier="direct_fast_path",
                reason="Direct calendar lookup without LLM overhead",
                fast_intent="list_calendar",
                domains=["calendar"],
                thinking_budget=0,
                history_limit=0,
                max_turns=0,
            )

        if "draft" in msg_norm:
            return SegregatedRoute(
                tier="direct_fast_path",
                reason="Direct drafts list lookup without LLM overhead",
                fast_intent="list_drafts",
                domains=["email_write"],
                thinking_budget=0,
                history_limit=0,
                max_turns=0,
            )

        if "rule" in msg_norm:
            return SegregatedRoute(
                tier="direct_fast_path",
                reason="Direct rules list lookup without LLM overhead",
                fast_intent="list_rules",
                domains=["rules_contacts"],
                thinking_budget=0,
                history_limit=0,
                max_turns=0,
            )

        if any(k in msg_norm for k in ("contact", "vip")):
            return SegregatedRoute(
                tier="direct_fast_path",
                reason="Direct contacts/VIPs lookup without LLM overhead",
                fast_intent="list_contacts",
                domains=["rules_contacts"],
                thinking_budget=0,
                history_limit=0,
                max_turns=0,
            )

    domains = _detect_domains(msg_norm)
    is_memory_query = any(k in msg_norm for k in ("remember", "forget", "memory", "about me", "earlier", "last time", "previous"))
    is_deep = (
        any(m in msg_norm for m in _DEEP_MARKERS)
        or len(domains) >= 3
        or len(words) >= 22
    )

    if is_deep:
        return SegregatedRoute(
            tier="deep_agentic",
            reason="Complex multi-domain workflow routed to full-tool Chief of Staff with full memory",
            domains=ALL_DOMAINS,
            thinking_budget=256,
            history_limit=16,
            max_turns=14,
        )

    return SegregatedRoute(
        tier="scoped_fast_agent",
        reason=f"Scoped Gemini agent ({', '.join(domains)}) with working & long-term memory",
        domains=domains,
        thinking_budget=64 if is_memory_query else 0,
        history_limit=12,
        max_turns=6,
    )
