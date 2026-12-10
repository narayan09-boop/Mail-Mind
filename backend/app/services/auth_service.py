import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any
from fastapi import HTTPException, status, Depends
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.security import create_access_token, decode_access_token
from backend.app.core.logging import logger
from backend.app.integrations.errors import GoogleOAuthError
from backend.app.integrations.google_oauth import google_oauth
from backend.app.models.auth_token import LoginCode, RevokedToken
from backend.app.models.user import User
from backend.app.repositories.user_repository import UserRepository
from backend.app.repositories.account_repository import AccountRepository

oauth2_scheme = OAuth2PasswordBearer(tokenUrl=f"{settings.API_V1_STR}/auth/token", auto_error=False)

LOGIN_CODE_TTL_SECONDS = 120


def _hash_code(code: str) -> str:
    return hashlib.sha256(code.encode()).hexdigest()


class AuthService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.user_repo = UserRepository(db)
        self.account_repo = AccountRepository(db)

    def get_google_auth_url(self, redirect_origin: Optional[str] = None) -> Dict[str, str]:
        url, signed_state, nonce = google_oauth.get_authorization_url(redirect_origin=redirect_origin)
        return {"auth_url": url, "state": signed_state, "nonce": nonce}

    async def handle_google_callback(self, code: str) -> Dict[str, Any]:
        """Exchanges the Google code, provisions the user, stores encrypted tokens.

        Returns a single-use login code. The session JWT is only handed out by
        exchange_login_code(), so it never travels in a URL.
        """
        token_data = await google_oauth.exchange_code_for_tokens(code)

        user_info = token_data.get("user_info", {})
        email = user_info.get("email")
        if not email:
            raise GoogleOAuthError("email_missing", "Google did not return an email address")
        if user_info.get("email_verified") is False:
            raise GoogleOAuthError("email_not_verified", "Google account email is not verified")

        email = str(email).strip().lower()
        full_name = (user_info.get("name") or email.split("@")[0].title())[:255]
        avatar_url = user_info.get("picture")
        if avatar_url and len(str(avatar_url)) > 1024:
            avatar_url = None

        user = await self.user_repo.get_or_create(
            email=email,
            full_name=full_name,
            avatar_url=avatar_url,
        )
        if not user.is_active:
            raise GoogleOAuthError("account_disabled", "user is inactive")

        expires_in = int(token_data.get("expires_in") or 3600)
        token_expires_at = datetime.now(timezone.utc) + timedelta(seconds=expires_in)

        await self.account_repo.save_or_update_account(
            user_id=user.id,
            account_email=email,
            access_token=token_data.get("access_token") or "",
            refresh_token=token_data.get("refresh_token"),
            token_expires_at=token_expires_at,
            scopes=token_data.get("scope") or " ".join(settings.GMAIL_SCOPES),
        )

        login_code = await self.create_login_code(user.id)
        return {"login_code": login_code, "user_id": user.id}

    async def create_login_code(self, user_id: str) -> str:
        now = datetime.now(timezone.utc)
        # Housekeeping: drop expired codes.
        await self.db.execute(delete(LoginCode).where(LoginCode.expires_at < now))
        code = secrets.token_urlsafe(32)
        self.db.add(LoginCode(
            code_hash=_hash_code(code),
            user_id=user_id,
            expires_at=now + timedelta(seconds=LOGIN_CODE_TTL_SECONDS),
            used=False,
        ))
        await self.db.flush()
        return code

    async def exchange_login_code(self, code: str) -> Dict[str, Any]:
        """Swaps a single-use login code for a session JWT. Raises 400 if invalid or reused."""
        invalid = HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This sign-in link is invalid or has expired. Please sign in again.",
        )
        if not code or len(code) > 128:
            raise invalid

        now = datetime.now(timezone.utc)
        code_hash = _hash_code(code)
        # Atomic "mark as used": only one request can win, even if two arrive together.
        result = await self.db.execute(
            update(LoginCode)
            .where(
                LoginCode.code_hash == code_hash,
                LoginCode.used == False,  # noqa: E712
                LoginCode.expires_at > now,
            )
            .values(used=True)
            .execution_options(synchronize_session=False)
        )
        if result.rowcount != 1:
            raise invalid

        row = (await self.db.execute(select(LoginCode).where(LoginCode.code_hash == code_hash))).scalar_one()
        user = await self.user_repo.get_by_id(row.user_id)
        if not user or not user.is_active:
            raise invalid

        accounts = await self.account_repo.get_by_user_id(user.id)
        extra_claims: Dict[str, Any] = {"email": user.email}
        if accounts:
            extra_claims["account_id"] = accounts[0].id

        jwt_token = create_access_token(subject=user.id, extra_claims=extra_claims)
        return {
            "access_token": jwt_token,
            "token_type": "bearer",
            "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        }

    async def revoke_session(self, token: str) -> None:
        """Adds the JWT's jti to the deny-list so it cannot be used again (logout)."""
        payload = decode_access_token(token)
        if not payload:
            return
        jti = str(payload.get("jti") or "")
        if not jti:
            return
        exists = await self.db.get(RevokedToken, jti)
        if exists:
            return
        expires_at = datetime.fromtimestamp(int(payload["exp"]), tz=timezone.utc)
        now = datetime.now(timezone.utc)
        await self.db.execute(delete(RevokedToken).where(RevokedToken.expires_at < now))
        self.db.add(RevokedToken(jti=jti, expires_at=expires_at))
        await self.db.flush()

    async def disconnect_account(self, user_id: str, account_id: str) -> Dict[str, bool]:
        """Revokes Google access and deletes the stored tokens.

        Revoking the refresh token invalidates every access token issued from it, so that is
        tried first; the access token is only a fallback. Tokens are wiped locally either way.
        Returns {"disconnected": True, "revoked": <did Google confirm it>}.
        """
        account = await self.account_repo.get_by_id(account_id)
        if not account or account.user_id != user_id:
            raise HTTPException(status_code=404, detail="Connected account not found.")

        revoked = False
        refresh_token = account.refresh_token
        access_token = account.access_token
        if refresh_token:
            revoked = await google_oauth.revoke_token(refresh_token)
        if not revoked and access_token:
            revoked = await google_oauth.revoke_token(access_token)
        if not revoked:
            logger.warning(f"Google did not confirm token revocation for account {account.id}")

        # Delete the credentials from our database regardless of Google's answer.
        account._encrypted_access_token = ""
        account._encrypted_refresh_token = None
        account.token_expires_at = None
        account.is_active = False
        await self.db.flush()
        return {"disconnected": True, "revoked": revoked}


async def get_current_user(
    token: Optional[str] = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """Dependency that strictly authenticates the user from a valid Bearer JWT token."""
    user_repo = UserRepository(db)

    if token:
        payload = decode_access_token(token)
        if payload and payload.get("sub") and payload.get("jti"):
            revoked = await db.get(RevokedToken, str(payload["jti"]))
            if not revoked:
                user = await user_repo.get_by_id(payload["sub"])
                if user and user.is_active:
                    return user

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Authentication required. Please sign in with Google.",
        headers={"WWW-Authenticate": "Bearer"},
    )
