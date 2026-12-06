from typing import Optional
from pydantic import BaseModel, Field
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.models.user import User
from backend.app.repositories.account_repository import AccountRepository
from backend.app.services.auth_service import get_current_user, AuthService
from backend.app.services.workspace_service import WorkspaceService

router = APIRouter(tags=["Settings & Integrations"])


class SettingsUpdate(BaseModel):
    sync_window_days: Optional[int] = Field(None, ge=1, le=365)
    max_batch_size: Optional[int] = Field(None, ge=1, le=200)
    ai_model: Optional[str] = Field(None, max_length=100)
    notifications_enabled: Optional[bool] = None
    auto_sync_enabled: Optional[bool] = None
    confirm_before_send: Optional[bool] = None
    include_source_links: Optional[bool] = None
    heuristic_fallback: Optional[bool] = None
    draft_mode_default: Optional[bool] = None
    theme: Optional[str] = Field(None, max_length=20)


@router.get("/settings", summary="Get user, connected integrations, and persistent workspace preferences")
async def get_settings(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    account_repo = AccountRepository(db)
    accounts = await account_repo.get_by_user_id(current_user.id)
    account = accounts[0] if accounts else None
    scopes = (account.scopes or "") if account else ""
    access_token = (account.access_token or "") if account else ""
    is_demo = bool(account and access_token.startswith("mock_") and settings.demo_mode_enabled)
    # An empty token means it is missing or could not be decrypted: the user must reconnect.
    gmail_connected = bool(account and access_token and not access_token.startswith("mock_"))

    ws = WorkspaceService(db)
    pref = await ws.get_preferences(current_user)

    return {
        "user": {
            "id": current_user.id,
            "email": current_user.email,
            "full_name": current_user.full_name,
            "avatar_url": current_user.avatar_url,
        },
        "integrations": {
            "gmail_connected": gmail_connected,
            "is_demo": is_demo,
            "connected_email": account.account_email if account else None,
            "last_synced_at": account.last_synced_at.isoformat() if (account and account.last_synced_at) else None,
            "read_only": settings.GMAIL_MODIFY_SCOPE not in scopes and not is_demo,
            "modify_enabled": settings.GMAIL_MODIFY_SCOPE in scopes or is_demo,
            "compose_enabled": settings.GMAIL_COMPOSE_SCOPE in scopes or is_demo,
            "send_enabled": settings.GMAIL_SEND_SCOPE in scopes or is_demo,
            "calendar_enabled": "calendar" in scopes and gmail_connected,
        },
        "preferences": {
            "sync_window_days": pref.sync_window_days,
            "max_batch_size": pref.max_batch_size,
            "ai_model": pref.ai_model,
            "notifications_enabled": pref.notifications_enabled,
            "auto_sync_enabled": pref.auto_sync_enabled,
            "confirm_before_send": pref.confirm_before_send,
            "include_source_links": pref.include_source_links,
            "heuristic_fallback": pref.heuristic_fallback,
            "draft_mode_default": pref.draft_mode_default,
            "theme": pref.theme,
        },
    }


@router.patch("/settings", summary="Update and persist workspace preferences")
async def update_settings(
    payload: SettingsUpdate,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws = WorkspaceService(db)
    pref = await ws.update_preferences(current_user, payload.model_dump(exclude_unset=True))
    return {
        "status": "updated",
        "preferences": {
            "sync_window_days": pref.sync_window_days,
            "max_batch_size": pref.max_batch_size,
            "ai_model": pref.ai_model,
            "notifications_enabled": pref.notifications_enabled,
            "auto_sync_enabled": pref.auto_sync_enabled,
            "confirm_before_send": pref.confirm_before_send,
            "include_source_links": pref.include_source_links,
            "heuristic_fallback": pref.heuristic_fallback,
            "draft_mode_default": pref.draft_mode_default,
            "theme": pref.theme,
        },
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
    all_revoked = True
    for account in accounts:
        result = await auth_service.disconnect_account(user_id=current_user.id, account_id=account.id)
        all_revoked = all_revoked and result["revoked"]

    if all_revoked:
        return {
            "status": "success",
            "revoked": True,
            "message": "Gmail account disconnected. Google confirmed that access was revoked.",
        }
    return {
        "status": "partial",
        "revoked": False,
        "message": (
            "Gmail account disconnected and its tokens were deleted from Mail-Mind, but Google did not "
            "confirm the revocation. To be sure, remove Mail-Mind at https://myaccount.google.com/permissions."
        ),
    }
