from typing import Optional, List
from sqlalchemy import select
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.models.user import User
from backend.app.schemas.auth import UserCreate


class UserRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_by_id(self, user_id: str) -> Optional[User]:
        stmt = (
            select(User)
            .where(User.id == user_id)
            .options(selectinload(User.accounts))
        )
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def get_by_email(self, email: str) -> Optional[User]:
        stmt = (
            select(User)
            .where(User.email == email)
            .options(selectinload(User.accounts))
        )
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def create(self, user_in: UserCreate, hashed_password: Optional[str] = None) -> User:
        user = User(
            email=user_in.email,
            full_name=user_in.full_name,
            avatar_url=user_in.avatar_url,
            hashed_password=hashed_password,
        )
        self.db.add(user)
        await self.db.flush()
        await self.db.refresh(user)
        return user

    async def get_or_create(self, email: str, full_name: Optional[str] = None, avatar_url: Optional[str] = None) -> User:
        user = await self.get_by_email(email)
        if not user:
            user = User(
                email=email,
                full_name=full_name,
                avatar_url=avatar_url,
            )
            self.db.add(user)
            await self.db.flush()
            await self.db.refresh(user)
        return user
