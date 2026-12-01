from typing import Optional
from urllib.parse import quote
from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.integrations.google_oauth import google_oauth
from backend.app.repositories.account_repository import AccountRepository
from backend.app.schemas.auth import GoogleAuthUrlResponse, UserResponse
from backend.app.services.auth_service import AuthService, get_current_user
from backend.app.models.user import User

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.get("/google", response_model=GoogleAuthUrlResponse, summary="Get Google OAuth Authorization URL")
def get_google_auth_url(
    request: Request,
    state: str = Query(None, description="Optional CSRF state parameter"),
    origin: Optional[str] = Query(None, description="Frontend origin URL to redirect back to"),
    db: AsyncSession = Depends(get_db),
):
    req_origin = origin or request.headers.get("origin")
    if not req_origin and request.headers.get("referer"):
        parts = request.headers["referer"].split("/")
        if len(parts) >= 3:
            req_origin = f"{parts[0]}//{parts[2]}"
    auth_service = AuthService(db)
    result = auth_service.get_google_auth_url(state=state, redirect_origin=req_origin)
    return GoogleAuthUrlResponse(auth_url=result["auth_url"], state=result["state"])


@router.get("/callback", summary="Google OAuth Redirect Callback")
async def google_callback(
    code: Optional[str] = Query(None, description="Authorization code from Google"),
    error: Optional[str] = Query(None, description="Error reported by Google"),
    state: Optional[str] = Query(None, description="CSRF state parameter"),
    db: AsyncSession = Depends(get_db),
):
    parsed_state = google_oauth.parse_state(state)
    frontend_base = parsed_state.get("redirect_origin") or settings.FRONTEND_URL

    if error:
        return RedirectResponse(url=f"{frontend_base}/?auth_error={quote(error)}")

    if not code:
        return RedirectResponse(url=f"{frontend_base}/?auth_error=missing_code")

    try:
        auth_service = AuthService(db)
        result = await auth_service.handle_google_callback(code, state)
        token = result["access_token"]
        return RedirectResponse(url=f"{frontend_base}/?token={quote(token)}")
    except Exception as exc:
        return RedirectResponse(url=f"{frontend_base}/?auth_error={quote(str(exc))}")


@router.get("/me", response_model=UserResponse, summary="Get Current Authenticated User")
async def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.get("/accounts", summary="Get Connected Google Accounts & Scopes")
async def list_connected_accounts(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = AccountRepository(db)
    accounts = await repo.get_by_user_id(current_user.id)
    return [
        {
            "id": a.id,
            "account_email": a.account_email,
            "provider": a.provider,
            "scopes": (a.scopes or "").split(),
            "last_synced_at": a.last_synced_at.isoformat() if a.last_synced_at else None,
        }
        for a in accounts
    ]


@router.post("/logout", summary="Logout Current User")
async def logout(current_user: User = Depends(get_current_user)):
    return {"message": "Successfully logged out", "user_id": current_user.id}
