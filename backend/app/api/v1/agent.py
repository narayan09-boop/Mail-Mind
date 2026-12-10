from typing import Any, Dict, Optional
from pydantic import BaseModel, Field, model_validator
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.api.deps import AI_LIMIT, SEND_LIMIT
from backend.app.core.database import get_db
from backend.app.core.logging import logger
from backend.app.integrations.errors import GoogleReconnectRequired
from backend.app.models.user import User
from backend.app.services.auth_service import get_current_user
from backend.app.services.agent_service import AGENT_TOOLS, AgentService, PendingActionError
from backend.app.services.gemini_service import gemini_service
from backend.app.services.memory_service import MemoryService
from backend.app.utils.email_security import InvalidEmailInput

router = APIRouter(prefix="/agent", tags=["AI Copilot Agent"])


class AgentChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)
    session_id: str = Field(default="default", max_length=100)


class CreateMemoryRequest(BaseModel):
    fact: str = Field(..., min_length=4, max_length=500)
    category: str = Field(default="preference", max_length=40)


class ConfirmActionRequest(BaseModel):
    """Only the id of a pending action created by the server is accepted.

    `action` is still allowed for older clients, but only its `id` field is read: the
    content that gets executed always comes from the server-side record.
    """

    action_id: Optional[str] = Field(None, max_length=64)
    action: Optional[Dict[str, Any]] = None

    @model_validator(mode="after")
    def _resolve_id(self):
        if not self.action_id and isinstance(self.action, dict):
            raw = self.action.get("id")
            self.action_id = str(raw)[:64] if raw else None
        if not self.action_id:
            raise ValueError("action_id is required.")
        return self


@router.get("/status", summary="Get live Gemini AI agent health, active model, and tool count")
async def get_agent_status(
    current_user: User = Depends(get_current_user),
):
    diag = gemini_service.get_diagnostics()
    decls = AGENT_TOOLS.function_declarations or []
    return {
        "gemini_connected": diag.get("gemini_connected"),
        "api_key_configured": diag.get("api_key_configured"),
        "model": diag.get("model"),
        # The raw provider error is shared process-wide and may contain details: only flag it.
        "degraded": bool(diag.get("last_error")),
        "tools_count": len(decls),
        "tools": [d.name for d in decls],
        "query_segregation": True,
        "tiers": ["instant_chat", "direct_fast_path", "scoped_fast_agent", "deep_agentic"],
    }


@router.post("/chat", summary="Chat with the full-access MailMind AI Copilot Agent", dependencies=[Depends(AI_LIMIT)])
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
    session_id: str = Query("default", max_length=100),
    limit: int = Query(50, ge=1, le=200),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    service = AgentService(db)
    messages = await service.get_history(user=current_user, session_id=session_id, limit=limit)
    return {"messages": messages, "session_id": session_id}


@router.delete("/history", summary="Clear AI Copilot conversation history")
async def clear_agent_history(
    session_id: str = Query("default", max_length=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    service = AgentService(db)
    await service.clear_history(user=current_user, session_id=session_id)
    return {"status": "cleared", "session_id": session_id}


@router.post(
    "/confirm",
    summary="Confirm and execute a pending AI action such as sending email",
    dependencies=[Depends(SEND_LIMIT)],
)
async def confirm_agent_action(
    payload: ConfirmActionRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    service = AgentService(db)
    try:
        return await service.confirm_pending_action(user=current_user, action_id=payload.action_id)
    except (HTTPException, GoogleReconnectRequired, InvalidEmailInput):
        raise  # already carry user-safe messages and the right status codes
    except PendingActionError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        logger.error(f"Confirming agent action failed ({type(exc).__name__})", exc_info=True)
        raise HTTPException(status_code=400, detail="The action could not be completed. Please try again.")


@router.get("/memories", summary="List Milo's saved long-term memories and active session working summary")
async def get_agent_memories(
    session_id: str = Query("default", max_length=100),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    mem_svc = MemoryService(db)
    memories = await mem_svc.list_memories(current_user.id, active_only=True)
    session_state = await mem_svc.get_session_state_readonly(current_user.id, session_id)
    return {
        "memories": [
            {
                "id": m.id,
                "category": m.category,
                "fact": m.fact,
                "importance": round(float(m.importance or 0.7), 2),
                "source": m.source,
                "access_count": int(m.access_count or 1),
                "updated_at": m.updated_at.isoformat() if m.updated_at else None,
            }
            for m in memories
        ],
        "session_state": {
            "session_id": session_id,
            "last_topic": (session_state.last_topic if session_state else "") or "",
            "rolling_summary": (session_state.rolling_summary if session_state else "") or "",
            "pending_offer": (session_state.pending_offer if session_state else "") or "",
        },
    }


@router.post("/memories", summary="Save an explicit preference or fact to Milo's long-term memory")
async def create_agent_memory(
    payload: CreateMemoryRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    mem_svc = MemoryService(db)
    try:
        row, created = await mem_svc.save_memory(
            user_id=current_user.id,
            fact=payload.fact,
            category=payload.category,
            importance=0.95,
            confidence=1.0,
            source="manual",
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {
        "status": "created" if created else "updated",
        "memory": {
            "id": row.id,
            "category": row.category,
            "fact": row.fact,
            "importance": round(float(row.importance or 0.95), 2),
            "source": row.source,
            "access_count": int(row.access_count or 1),
            "updated_at": row.updated_at.isoformat() if row.updated_at else None,
        },
    }


@router.delete("/memories/{memory_id}", summary="Forget a specific saved memory")
async def delete_agent_memory(
    memory_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    mem_svc = MemoryService(db)
    deleted = await mem_svc.delete_memory(current_user.id, memory_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Memory not found.")
    return {"status": "deleted", "id": memory_id}


@router.delete("/memories", summary="Clear all saved long-term memories for the current user")
async def clear_agent_memories(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    mem_svc = MemoryService(db)
    count = await mem_svc.clear_all_memories(current_user.id)
    return {"status": "cleared", "deleted_count": count}
