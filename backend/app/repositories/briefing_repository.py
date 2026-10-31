from datetime import date
from typing import Optional, List
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.models.briefing import DailyBriefing


class BriefingRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_by_date(self, user_id: str, briefing_date: date) -> Optional[DailyBriefing]:
        stmt = select(DailyBriefing).where(
            DailyBriefing.user_id == user_id,
            DailyBriefing.briefing_date == briefing_date,
        )
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def get_latest(self, user_id: str) -> Optional[DailyBriefing]:
        stmt = (
            select(DailyBriefing)
            .where(DailyBriefing.user_id == user_id)
            .order_by(desc(DailyBriefing.briefing_date), desc(DailyBriefing.created_at))
        )
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def save_or_update(
        self,
        user_id: str,
        briefing_date: date,
        title: str,
        executive_summary: str,
        critical_items: list,
        action_items: list,
        upcoming_deadlines: list,
        waiting_on_responses: list,
        key_metrics: dict,
    ) -> DailyBriefing:
        briefing = await self.get_by_date(user_id=user_id, briefing_date=briefing_date)
        if not briefing:
            briefing = DailyBriefing(
                user_id=user_id,
                briefing_date=briefing_date,
                title=title,
                executive_summary=executive_summary,
                critical_items=critical_items,
                action_items=action_items,
                upcoming_deadlines=upcoming_deadlines,
                waiting_on_responses=waiting_on_responses,
                key_metrics=key_metrics,
            )
            self.db.add(briefing)
        else:
            briefing.title = title
            briefing.executive_summary = executive_summary
            briefing.critical_items = critical_items
            briefing.action_items = action_items
            briefing.upcoming_deadlines = upcoming_deadlines
            briefing.waiting_on_responses = waiting_on_responses
            briefing.key_metrics = key_metrics

        await self.db.flush()
        await self.db.refresh(briefing)
        return briefing
