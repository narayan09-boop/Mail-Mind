from datetime import datetime, timedelta, timezone
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.logging import logger
from backend.app.integrations.google_oauth import google_oauth
from backend.app.models.account import ConnectedAccount


async def ensure_fresh_access_token(account: ConnectedAccount, db: AsyncSession, force: bool = False) -> str:
    """Returns a valid access token for the ConnectedAccount, refreshing and persisting if expired."""
    token = account.access_token or ""
    if not token or token.startswith("mock_"):
        return token

    now = datetime.now(timezone.utc)
    expires_at = account.token_expires_at
    if expires_at and expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)

    needs_refresh = force or (expires_at is not None and expires_at <= now + timedelta(seconds=90))
    if needs_refresh and account.refresh_token:
        try:
            refreshed = await google_oauth.refresh_access_token(account.refresh_token)
            new_access = refreshed.get("access_token")
            if new_access:
                account.access_token = new_access
                expires_in = int(refreshed.get("expires_in", 3600))
                account.token_expires_at = now + timedelta(seconds=expires_in)
                await db.flush()
                logger.info(f"Refreshed Google OAuth access token for {account.account_email}")
                return new_access
        except Exception as e:
            logger.error(f"Failed refreshing token for {account.account_email}: {e}")
            if force:
                raise
    return token


def make_token_refresher(account: ConnectedAccount, db: AsyncSession):
    """Builds an async callback clients can invoke on 401 responses."""
    async def _refresh() -> Optional[str]:
        return await ensure_fresh_access_token(account, db, force=True)
    return _refresh
