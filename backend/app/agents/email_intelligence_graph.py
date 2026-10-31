import time
from typing import Dict, Any, List, Optional, TypedDict
from langgraph.graph import StateGraph, END
from backend.app.schemas.intelligence import EmailIntelligenceOutput, ExtractedTaskItem
from backend.app.services.gemini_service import gemini_service
from backend.app.core.logging import logger


class EmailIntelligenceState(TypedDict):
    email_id: str
    sender: str
    subject: str
    body_text: str
    date_str: str
    
    # Intelligence stages
    category: Optional[str]
    priority: Optional[str]
    priority_reason: Optional[str]
    summary: Optional[str]
    key_information: List[str]
    tasks: List[Dict[str, Any]]
    entities: Dict[str, Any]
    requires_response: bool
    
    # Metadata & Tracking
    metrics: Dict[str, Any]
    error: Optional[str]
    is_validated: bool


# Node 1: Classification & Primary Extraction
async def analyze_email_node(state: EmailIntelligenceState) -> Dict[str, Any]:
    """Analyzes email through Gemini service (or fallback engine)."""
    try:
        output, metrics = await gemini_service.analyze_email(
            email_id=state["email_id"],
            sender=state["sender"],
            subject=state["subject"],
            body_text=state["body_text"],
            date_str=state["date_str"],
        )
        return {
            "category": output.category,
            "priority": output.priority,
            "priority_reason": output.priority_reason,
            "summary": output.summary,
            "key_information": output.key_information,
            "tasks": [t.model_dump() for t in output.tasks],
            "entities": output.entities.model_dump(),
            "requires_response": output.requires_response,
            "metrics": metrics,
            "error": None,
        }
    except Exception as e:
        logger.error(f"Error in analyze_email_node: {e}")
        return {
            "error": str(e),
            "category": "Other",
            "priority": "medium",
            "priority_reason": "Default fallback due to processing error.",
            "summary": "Email received.",
            "key_information": [],
            "tasks": [],
            "entities": {},
            "requires_response": False,
            "metrics": {"error": True},
        }


# Node 2: Validation & Quality Control
def validate_output_node(state: EmailIntelligenceState) -> Dict[str, Any]:
    """Validates structured fields against business invariants before persistence."""
    valid_categories = {"Work", "Education", "Personal", "Finance", "Promotions", "Social", "Meetings", "Applications", "Other"}
    valid_priorities = {"critical", "high", "medium", "low"}

    category = state.get("category", "Other")
    if category not in valid_categories:
        category = "Other"

    priority = state.get("priority", "medium")
    if priority not in valid_priorities:
        priority = "medium"

    # Tasks validation: ensure every task has a non-empty title and confidence between 0 and 1
    sanitized_tasks = []
    for t in state.get("tasks", []):
        if t.get("title"):
            conf = t.get("confidence", 0.9)
            t["confidence"] = max(0.0, min(1.0, float(conf)))
            sanitized_tasks.append(t)

    return {
        "category": category,
        "priority": priority,
        "tasks": sanitized_tasks,
        "is_validated": True,
    }


def should_route_special(state: EmailIntelligenceState) -> str:
    """Conditional router based on priority or category."""
    if state.get("priority") == "critical":
        return "flag_critical"
    return "finalize"


def flag_critical_node(state: EmailIntelligenceState) -> Dict[str, Any]:
    """Appends special critical handling flag."""
    logger.info(f"Critical item detected for email {state['email_id']}: {state.get('priority_reason')}")
    return {"priority": "critical"}


def build_intelligence_graph():
    """Builds and compiles the LangGraph StateGraph."""
    workflow = StateGraph(EmailIntelligenceState)

    workflow.add_node("analyze_email", analyze_email_node)
    workflow.add_node("validate_output", validate_output_node)
    workflow.add_node("flag_critical", flag_critical_node)

    workflow.set_entry_point("analyze_email")
    workflow.add_edge("analyze_email", "validate_output")
    workflow.add_conditional_edges(
        "validate_output",
        should_route_special,
        {
            "flag_critical": "flag_critical",
            "finalize": END,
        },
    )
    workflow.add_edge("flag_critical", END)

    return workflow.compile()


email_intelligence_graph = build_intelligence_graph()
