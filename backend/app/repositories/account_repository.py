from datetime import datetime, timezone
from typing import Optional, List
from sqlalchemy import select, update, func
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.models.account import ConnectedAccount, SyncState


class AccountRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_by_id(self, account_id: str) -> Optional[ConnectedAccount]:
        stmt = select(ConnectedAccount).where(ConnectedAccount.id == account_id)
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def get_by_user_id(self, user_id: str) -> List[ConnectedAccount]:
        stmt = select(ConnectedAccount).where(
            ConnectedAccount.user_id == user_id,
            ConnectedAccount.is_active == True,
        )
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def get_by_email(self, account_email: str) -> Optional[ConnectedAccount]:
        clean_email = (account_email or "").strip().lower()
        stmt = (
            select(ConnectedAccount)
            .where(func.lower(ConnectedAccount.account_email) == clean_email)
            .order_by(ConnectedAccount.is_active.desc(), ConnectedAccount.updated_at.desc())
        )
        res = await self.db.execute(stmt)
        return res.scalars().first()

    async def save_or_update_account(
        self,
        user_id: str,
        account_email: str,
        access_token: str,
        refresh_token: Optional[str] = None,
        token_expires_at: Optional[datetime] = None,
        scopes: str = "",
    ) -> ConnectedAccount:
        account = await self.get_by_email(account_email)
        if not account:
            account = ConnectedAccount(
                user_id=user_id,
                account_email=account_email,
                provider="google",
                scopes=scopes,
                token_expires_at=token_expires_at,
                is_active=True,
            )
            account.access_token = access_token
            if refresh_token:
                account.refresh_token = refresh_token
            self.db.add(account)
        else:
            account.user_id = user_id
            account.access_token = access_token
            if refresh_token:
                account.refresh_token = refresh_token
            account.token_expires_at = token_expires_at
            account.scopes = scopes
            account.is_active = True

        await self.db.flush()
        await self.db.refresh(account)
        return account

    async def update_sync_state(
        self,
        account_id: str,
        last_history_id: Optional[str] = None,
        synced_count: int = 0,
        status: str = "completed",
        error_message: Optional[str] = None,
    ) -> None:
        stmt = (
            update(ConnectedAccount)
            .where(ConnectedAccount.id == account_id)
            .values(
                last_history_id=last_history_id,
                last_synced_at=datetime.now(timezone.utc),
            )
        )
        await self.db.execute(stmt)

        # Record state entry
        sync_state = SyncState(
            account_id=account_id,
            status=status,
            last_history_id=last_history_id,
            emails_synced_count=synced_count,
            error_message=error_message,
        )
        self.db.add(sync_state)
        await self.db.flush()

    async def deactivate_account(self, account_id: str) -> bool:
        account = await self.get_by_id(account_id)
        if account:
            account.is_active = False
            await self.db.flush()
            return True
        return False
