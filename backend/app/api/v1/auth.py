from typing import Any, Dict
from fastapi import APIRouter, Depends, Query, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.schemas.auth import GoogleAuthUrlResponse, UserResponse
from backend.app.services.auth_service import AuthService, get_current_user
from backend.app.models.user import User

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.get("/google", response_model=GoogleAuthUrlResponse, summary="Get Google OAuth Authorization URL")
def get_google_auth_url(state: str = Query(None, description="Optional CSRF state parameter"), db: AsyncSession = Depends(get_db)):
    auth_service = AuthService(db)
    result = auth_service.get_google_auth_url(state)
    return GoogleAuthUrlResponse(auth_url=result["auth_url"], state=result["state"])


@router.get("/callback", summary="Google OAuth Redirect Callback")
async def google_callback(
    code: str = Query(..., description="Authorization code from Google"),
    state: str = Query(None, description="CSRF state parameter"),
    db: AsyncSession = Depends(get_db),
):
    auth_service = AuthService(db)
    return await auth_service.handle_google_callback(code, state)


@router.get("/me", response_model=UserResponse, summary="Get Current Authenticated User")
async def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.post("/logout", summary="Logout Current User")
async def logout(current_user: User = Depends(get_current_user)):
    return {"message": "Successfully logged out", "user_id": current_user.id}
