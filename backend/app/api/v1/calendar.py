from datetime import datetime, timezone
from typing import List, Optional
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.models.user import User
from backend.app.repositories.account_repository import AccountRepository
from backend.app.services.auth_service import get_current_user
from backend.app.services.workspace_service import WorkspaceService

router = APIRouter(prefix="/calendar", tags=["Google Calendar"])


class CalendarEventCreate(BaseModel):
    title: str = Field(..., description="Event title or subject")
    start_time: str = Field(..., description="ISO datetime start string")
    end_time: str = Field(..., description="ISO datetime end string")
    description: Optional[str] = ""
    location: Optional[str] = ""
    attendees: Optional[List[str]] = Field(default_factory=list)


class CalendarEventUpdate(BaseModel):
    title: Optional[str] = None
    start_time: Optional[str] = None
    end_time: Optional[str] = None
    description: Optional[str] = None
    location: Optional[str] = None
    attendees: Optional[List[str]] = None


@router.get("/status", summary="Check Google Calendar connection status")
async def get_calendar_status(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    account_repo = AccountRepository(db)
    accounts = await account_repo.get_by_user_id(current_user.id)
    if not accounts:
        return {"connected": False, "email": None, "calendar_scope_active": False, "is_demo": False}

    account = accounts[0]
    is_demo = (account.access_token or "").startswith("mock_")
    has_cal = "calendar" in (account.scopes or "")
    return {
        "connected": not is_demo,
        "email": account.account_email,
        "calendar_scope_active": has_cal and not is_demo,
        "is_demo": is_demo,
    }


@router.get("/events", summary="Get upcoming calendar events (auto-refreshes from Google Calendar)")
async def list_calendar_events(
    days_ahead: int = Query(90, ge=1, le=365),
    sync: bool = Query(True),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws = WorkspaceService(db)
    events = await ws.list_calendar_events(current_user, days_ahead=days_ahead, refresh_from_google=sync)
    return {"events": events, "count": len(events), "synced_at": datetime.now(timezone.utc).isoformat()}


@router.post("/events", summary="Create a new calendar event")
async def create_calendar_event(
    payload: CalendarEventCreate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws = WorkspaceService(db)
    created = await ws.create_calendar_event(
        user=current_user,
        title=payload.title,
        start_time=payload.start_time,
        end_time=payload.end_time,
        description=payload.description or "",
        location=payload.location or "",
        attendees=payload.attendees,
    )
    return {"status": "created", "event": created}


@router.patch("/events/{event_id}", summary="Update an existing calendar event")
async def update_calendar_event(
    event_id: str,
    payload: CalendarEventUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws = WorkspaceService(db)
    updated = await ws.update_calendar_event(current_user, event_id, payload.model_dump(exclude_unset=True))
    return {"status": "updated", "event": updated}


@router.delete("/events/{event_id}", summary="Delete a calendar event")
async def delete_calendar_event(
    event_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws = WorkspaceService(db)
    return await ws.delete_calendar_event(current_user, event_id)


@router.post("/sync", summary="Trigger real-time Google Calendar refresh")
async def sync_calendar(
    days_ahead: int = Query(90, ge=1, le=365),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws = WorkspaceService(db)
    return await ws.sync_calendar_events(current_user, days_ahead=days_ahead)
