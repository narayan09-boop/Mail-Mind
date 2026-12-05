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
    "ok",
    "okay",
    "cool",
    "nice",
    "great",
}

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

    # Actions on drafts/tasks/rules often need email lookup context first
    if any(d in domains for d in ("email_write", "tasks")) and "email_read" not in domains:
        domains.insert(0, "email_read")

    if not domains:
        domains = ["email_read", "tasks", "analytics_briefing"]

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


def classify_query(message: str) -> SegregatedRoute:
    """
    Query Segregation Layer:
    Inspects user intent in <1ms and selects the minimum-latency execution tier:
    - instant_chat: zero DB queries, zero LLM calls
    - direct_fast_path: deterministic workspace query/action, zero LLM calls
    - scoped_fast_agent: Gemini with thinking_budget=0 + domain-filtered tools
    - deep_agentic: Full 37-tool executive Chief of Staff with capped thinking budget
    """
    msg_norm = _normalize(message)
    words = msg_norm.split()

    # Tier 0: Instant conversational greetings & help
    stripped_q = msg_norm.rstrip("?")
    if stripped_q in _GREETING_SET or (len(words) <= 3 and stripped_q.startswith(("hi ", "hello ", "hey ", "thanks "))):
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
    is_deep = (
        any(m in msg_norm for m in _DEEP_MARKERS)
        or len(domains) >= 3
        or len(words) >= 22
    )

    if is_deep:
        return SegregatedRoute(
            tier="deep_agentic",
            reason="Complex multi-domain workflow routed to full-tool Chief of Staff",
            domains=ALL_DOMAINS,
            thinking_budget=256,
            history_limit=8,
            max_turns=14,
        )

    return SegregatedRoute(
        tier="scoped_fast_agent",
        reason=f"Scoped Gemini agent ({', '.join(domains)}) with zero thinking overhead",
        domains=domains,
        thinking_budget=0,
        history_limit=4,
        max_turns=5,
    )
