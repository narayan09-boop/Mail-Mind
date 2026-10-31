import pytest
from backend.app.agents.email_intelligence_graph import email_intelligence_graph


@pytest.mark.asyncio
async def test_langgraph_pipeline_execution():
    state_input = {
        "email_id": "test_graph_msg_01",
        "sender": "Sarah Connor <sarah.connor@northstar.co>",
        "subject": "Urgent: Q4 Marketing Campaign Sign-off Needed",
        "body_text": "Alex, we need your final sign-off on the Q4 budget ($145,000) by 2:00 PM today.",
        "date_str": "2026-10-15T09:30:00Z",
        "category": None,
        "priority": None,
        "priority_reason": None,
        "summary": None,
        "key_information": [],
        "tasks": [],
        "entities": {},
        "requires_response": False,
        "metrics": {},
        "error": None,
        "is_validated": False,
    }

    result = await email_intelligence_graph.ainvoke(state_input)

    assert result["is_validated"] is True
    assert result["category"] in ["Work", "Finance", "Promotions", "Other"]
    assert result["priority"] in ["critical", "high"]
    assert len(result["tasks"]) >= 1
    assert "sign-off" in result["tasks"][0]["title"].lower() or "approval" in result["tasks"][0]["title"].lower()
