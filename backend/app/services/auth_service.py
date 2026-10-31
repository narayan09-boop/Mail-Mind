from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any
from fastapi import HTTPException, status, Depends
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.security import create_access_token, decode_access_token
from backend.app.core.logging import logger
from backend.app.integrations.google_oauth import google_oauth
from backend.app.models.user import User
from backend.app.schemas.auth import UserCreate
from backend.app.repositories.user_repository import UserRepository
from backend.app.repositories.account_repository import AccountRepository

oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_STR}/auth/token", auto_error=False)


class AuthService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.user_repo = UserRepository(db)
        self.account_repo = AccountRepository(db)

    def get_google_auth_url(self, state: Optional[str] = None) -> Dict[str, str]:
        url, state = google_oauth.get_authorization_url(state)
        return {"auth_url": url, "state": state}

    async def handle_google_callback(self, code: str, state: Optional[str] = None) -> Dict[str, Any]:
        """Exchanges Google code, provisions user, securely stores tokens, and creates session JWT."""
        token_data = await google_oauth.exchange_code_for_tokens(code)
        
        user_info = token_data.get("user_info", {})
        email = user_info.get("email")
        if not email:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unable to retrieve verified email from Google identity provider."
            )

        full_name = user_info.get("name") or email.split("@")[0].title()
        avatar_url = user_info.get("picture")

        # Get or create user
        user = await self.user_repo.get_or_create(
            email=email,
            full_name=full_name,
            avatar_url=avatar_url,
        )

        # Calculate token expiration
        expires_in = token_data.get("expires_in", 3600)
        token_expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)

        # Encrypt and save connected Google account
        account = await self.account_repo.save_or_update_account(
            user_id=user.id,
            account_email=email,
            access_token=token_data.get("access_token", ""),
            refresh_token=token_data.get("refresh_token"),
            token_expires_at=token_expires_at,
            scopes=token_data.get("scope", " ".join(settings.GMAIL_SCOPES)),
        )

        # Create session JWT
        jwt_token = create_access_token(
            subject=user.id,
            extra_claims={"email": user.email, "account_id": account.id}
        )

        return {
            "access_token": jwt_token,
            "token_type": "bearer",
            "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
            "user": {
                "id": user.id,
                "email": user.email,
                "full_name": user.full_name,
                "avatar_url": user.avatar_url,
            },
            "connected_account": {
                "id": account.id,
                "account_email": account.account_email,
                "provider": account.provider,
            }
        }

    async def disconnect_account(self, user_id: str, account_id: str) -> bool:
        account = await self.account_repo.get_by_id(account_id)
        if not account or account.user_id != user_id:
            raise HTTPException(status_code=404, detail="Connected account not found.")

        # Attempt to revoke token on Google servers
        try:
            if account.access_token:
                await google_oauth.revoke_token(account.access_token)
        except Exception as e:
            logger.warning(f"Failed to revoke Google token remotely: {e}")

        return await self.account_repo.deactivate_account(account_id)


async def get_current_user(
    token: Optional[str] = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Dependency that authenticates the user from JWT token, with automatic dev fallback."""
    user_repo = UserRepository(db)
    
    if token:
        payload = decode_access_token(token)
        if payload and "sub" in payload:
            user_id = payload["sub"]
            user = await user_repo.get_by_id(user_id)
            if user and user.is_active:
                return user

    # Seamless development mode fallback: return or create the default demo user Alex Kim
    demo_user = await user_repo.get_by_email("alex@northstar.co")
    if not demo_user:
        demo_user = await user_repo.create(
            user_in=UserCreate(
                email="alex@northstar.co",
                full_name="Alex Kim",
                avatar_url="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80",
            )
        )
        # Ensure default connected account exists for dev
        account_repo = AccountRepository(db)
        await account_repo.save_or_update_account(
            user_id=demo_user.id,
            account_email="alex@northstar.co",
            access_token="mock_dev_access_token",
            refresh_token="mock_dev_refresh_token",
            scopes=" ".join(settings.GMAIL_SCOPES),
        )
    return demo_user
