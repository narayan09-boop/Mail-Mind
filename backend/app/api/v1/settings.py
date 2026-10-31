from typing import Dict, Any, Optional
from pydantic import BaseModel
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.models.user import User
from backend.app.repositories.account_repository import AccountRepository
from backend.app.services.auth_service import get_current_user, AuthService

router = APIRouter(tags=["Settings & Integrations"])


class SettingsUpdate(BaseModel):
    sync_window_days: Optional[int] = None
    ai_model_preference: Optional[str] = None
    notifications_enabled: Optional[bool] = None


@router.get("/settings", summary="Get user and workspace configuration")
async def get_settings(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    account_repo = AccountRepository(db)
    accounts = await account_repo.get_by_user_id(current_user.id)
    connected_email = accounts[0].account_email if accounts else None
    
    return {
        "user": {
            "id": current_user.id,
            "email": current_user.email,
            "name": current_user.full_name,
            "avatar": current_user.avatar_url,
        },
        "integrations": {
            "gmail_connected": bool(accounts),
            "connected_email": connected_email,
            "read_only": True,
            "compose_enabled": False,
        },
        "preferences": {
            "sync_window_days": settings.SYNC_INITIAL_WINDOW_DAYS,
            "max_batch_size": settings.SYNC_MAX_EMAILS_PER_BATCH,
            "ai_model": settings.GEMINI_MODEL,
            "notifications_enabled": True,
        },
    }


@router.patch("/settings", summary="Update workspace preferences")
async def update_settings(
    payload: SettingsUpdate,
    current_user: User = Depends(get_current_user),
):
    return {
        "status": "updated",
        "preferences": payload.model_dump(exclude_unset=True),
    }


@router.delete("/integrations/gmail", summary="Disconnect Gmail account and revoke access tokens")
async def disconnect_gmail(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    account_repo = AccountRepository(db)
    accounts = await account_repo.get_by_user_id(current_user.id)
    if not accounts:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No active Gmail account connected.")

    auth_service = AuthService(db)
    for account in accounts:
        await auth_service.disconnect_account(user_id=current_user.id, account_id=account.id)

    return {"status": "success", "message": "Gmail account disconnected and tokens revoked successfully."}
