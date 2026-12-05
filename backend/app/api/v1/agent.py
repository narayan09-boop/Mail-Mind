from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.models.user import User
from backend.app.services.auth_service import get_current_user
from backend.app.services.agent_service import AGENT_TOOLS, AgentService
from backend.app.services.gemini_service import gemini_service

router = APIRouter(prefix="/agent", tags=["AI Copilot Agent"])


class AgentChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    session_id: str = Field(default="default")


class ConfirmActionRequest(BaseModel):
    action: Dict[str, Any]


@router.get("/status", summary="Get live Gemini AI agent health, active model, and tool count")
async def get_agent_status(
    current_user: User = Depends(get_current_user),
):
    diag = gemini_service.get_diagnostics()
    decls = AGENT_TOOLS.function_declarations or []
    return {
        **diag,
        "tools_count": len(decls),
        "tools": [d.name for d in decls],
        "query_segregation": True,
        "tiers": ["instant_chat", "direct_fast_path", "scoped_fast_agent", "deep_agentic"],
    }


@router.post("/chat", summary="Chat with the full-access MailMind AI Copilot Agent")
async def chat_with_agent(
    payload: AgentChatRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    service = AgentService(db)
    return await service.chat(
        user=current_user,
        message=payload.message,
        session_id=payload.session_id,
    )


@router.get("/sessions", summary="List AI Copilot conversation sessions")
async def list_agent_sessions(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    service = AgentService(db)
    return {"sessions": await service.list_sessions(current_user)}


@router.get("/history", summary="Retrieve persistent AI Copilot conversation history")
async def get_agent_history(
    session_id: str = Query("default"),
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    service = AgentService(db)
    messages = await service.get_history(user=current_user, session_id=session_id, limit=limit)
    return {"messages": messages, "session_id": session_id}


@router.delete("/history", summary="Clear AI Copilot conversation history")
async def clear_agent_history(
    session_id: str = Query("default"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    service = AgentService(db)
    await service.clear_history(user=current_user, session_id=session_id)
    return {"status": "cleared", "session_id": session_id}


@router.post("/confirm", summary="Confirm and execute a pending AI action such as sending email")
async def confirm_agent_action(
    payload: ConfirmActionRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    service = AgentService(db)
    try:
        return await service.confirm_pending_action(user=current_user, action_payload=payload.action)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))
