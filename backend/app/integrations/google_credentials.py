from datetime import datetime, timedelta, timezone
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.config import settings
from backend.app.core.logging import logger
from backend.app.integrations.errors import GoogleReconnectRequired
from backend.app.integrations.google_oauth import google_oauth
from backend.app.models.account import ConnectedAccount


async def _refresh(account: ConnectedAccount, db: AsyncSession, now: datetime) -> str:
    """Refreshes the access token or raises GoogleReconnectRequired. Never returns an empty token."""
    try:
        refreshed = await google_oauth.refresh_access_token(account.refresh_token or "")
    except Exception as exc:
        # Do not log the exception text: it can echo Google's response.
        logger.warning(
            f"Google token refresh failed for account {account.id} ({type(exc).__name__}); reconnect required."
        )
        raise GoogleReconnectRequired() from None

    new_access = refreshed.get("access_token")
    if not new_access:
        raise GoogleReconnectRequired()
    account.access_token = new_access
    expires_in = int(refreshed.get("expires_in", 3600))
    account.token_expires_at = now + timedelta(seconds=expires_in)
    await db.flush()
    logger.info(f"Refreshed Google OAuth access token for account {account.id}")
    return new_access


async def ensure_fresh_access_token(account: ConnectedAccount, db: AsyncSession, force: bool = False) -> str:
    """Returns a valid access token for the ConnectedAccount, refreshing and persisting if expired.

    Raises GoogleReconnectRequired when the stored credentials are missing, unreadable,
    revoked or expired. It never falls back to demo data for a real account.
    """
    token = account.access_token or ""

    if token.startswith("mock_"):
        if settings.demo_mode_enabled:
            return token
        raise GoogleReconnectRequired()

    now = datetime.now(timezone.utc)
    has_refresh = bool(account.refresh_token) and not account.refresh_token.startswith("mock_")

    if not token:
        # Missing or undecryptable access token: one refresh attempt, otherwise reconnect.
        if has_refresh:
            return await _refresh(account, db, now)
        raise GoogleReconnectRequired()

    expires_at = account.token_expires_at
    if expires_at and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)

    needs_refresh = force or (expires_at is not None and expires_at <= now + timedelta(seconds=90))
    if not needs_refresh:
        return token

    if has_refresh:
        try:
            return await _refresh(account, db, now)
        except GoogleReconnectRequired:
            # A token that is still valid for a little while can be used; an expired one cannot.
            if force or (expires_at is not None and expires_at <= now):
                raise
            return token

    if force or (expires_at is not None and expires_at <= now):
        raise GoogleReconnectRequired()
    return token


def make_token_refresher(account: ConnectedAccount, db: AsyncSession):
    """Builds an async callback clients can invoke on 401 responses."""
    async def _refresh_cb() -> Optional[str]:
        return await ensure_fresh_access_token(account, db, force=True)
    return _refresh_cb
