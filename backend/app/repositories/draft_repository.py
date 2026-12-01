from typing import Optional, List
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.models.draft import ReplyDraft
from backend.app.schemas.draft import ReplyDraftCreate, ReplyDraftUpdate


class DraftRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_by_id(self, draft_id: str, user_id: str) -> Optional[ReplyDraft]:
        stmt = select(ReplyDraft).where(ReplyDraft.id == draft_id, ReplyDraft.user_id == user_id)
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def create(self, user_id: str, gmail_thread_id: str, draft_in: ReplyDraftCreate) -> ReplyDraft:
        draft = ReplyDraft(
            user_id=user_id,
            email_id=draft_in.email_id,
            gmail_thread_id=gmail_thread_id,
            style=draft_in.style,
            recipient=draft_in.recipient,
            subject=draft_in.subject,
            content=draft_in.content,
            user_instructions=draft_in.user_instructions or "",
            is_sent=False,
        )
        self.db.add(draft)
        await self.db.flush()
        await self.db.refresh(draft)
        return draft

    async def update(self, draft: ReplyDraft, draft_in: ReplyDraftUpdate) -> ReplyDraft:
        data = draft_in.model_dump(exclude_unset=True)
        for k, v in data.items():
            setattr(draft, k, v)
        await self.db.flush()
        await self.db.refresh(draft)
        return draft

    async def delete(self, draft: ReplyDraft) -> None:
        await self.db.delete(draft)
        await self.db.flush()

    async def list_drafts(self, user_id: str) -> List[ReplyDraft]:
        stmt = select(ReplyDraft).where(ReplyDraft.user_id == user_id).order_by(desc(ReplyDraft.created_at))
        res = await self.db.execute(stmt)
        return list(res.scalars().all())
