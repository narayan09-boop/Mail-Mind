from datetime import date, datetime, timezone
from typing import Dict, Any, List
from sqlalchemy import select, func, and_
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.models.user import User
from backend.app.models.email import Email
from backend.app.models.task import Task
from backend.app.models.briefing import DailyBriefing
from backend.app.repositories.briefing_repository import BriefingRepository
from backend.app.schemas.briefing import DailyBriefingResponse, BriefingMetric, DashboardOverviewResponse, AnalyticsResponse


class BriefingService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.briefing_repo = BriefingRepository(db)

    async def get_or_generate_briefing(self, user: User, force_refresh: bool = False) -> DailyBriefingResponse:
        today = date.today()
        if not force_refresh:
            existing = await self.briefing_repo.get_by_date(user_id=user.id, briefing_date=today)
            if existing:
                return self._to_schema(existing)

        # 1. Fetch real stored email data
        email_stmt = select(Email).where(Email.user_id == user.id).order_by(Email.received_at.desc()).limit(15)
        email_res = await self.db.execute(email_stmt)
        recent_emails = list(email_res.scalars().all())

        # 2. Fetch real stored task data
        task_stmt = select(Task).where(Task.user_id == user.id, Task.status != "dismissed").order_by(Task.due_date.nulls_last())
        task_res = await self.db.execute(task_stmt)
        all_tasks = list(task_res.scalars().all())

        pending_tasks = [t for t in all_tasks if not t.completed]
        critical_tasks = [t for t in pending_tasks if t.priority == "critical"]
        deadlines_list = [
            {"title": t.title, "due": t.due_date_str or "Pending", "source": t.source_label}
            for t in pending_tasks if t.due_date_str
        ]

        critical_emails = [e for e in recent_emails if e.priority == "critical"]
        important_unread = [e for e in recent_emails if e.is_unread and e.priority in ("critical", "high")]

        # Waiting on responses
        waiting_on = []
        for e in recent_emails:
            if "sign-off" in e.subject.lower() or "approval" in e.subject.lower() or "sync" in e.subject.lower():
                waiting_on.append({
                    "subject": e.subject,
                    "from": e.sender_name or e.sender_email,
                    "status": "Awaiting response",
                })

        # Synthesize real executive summary
        if critical_items := (critical_tasks or critical_emails):
            top_crit = critical_items[0]
            top_title = getattr(top_crit, "title", None) or getattr(top_crit, "subject", "")
            summary = (
                f"{top_title} is the primary critical item requiring your attention today. "
                f"You have {len(pending_tasks)} pending tasks and {len(important_unread)} important unread messages."
            )
        else:
            summary = f"Your inbox is steady today. You have {len(pending_tasks)} pending tasks and {len(important_unread)} important messages."

        action_items = [
            {"title": t.title, "priority": t.priority, "due": t.due_date_str, "id": t.id}
            for t in pending_tasks[:5]
        ]

        metrics = {
            "critical_count": len(critical_items),
            "important_unread": len(important_unread),
            "pending_tasks": len(pending_tasks),
            "upcoming_deadlines": len(deadlines_list),
        }

        saved = await self.briefing_repo.save_or_update(
            user_id=user.id,
            briefing_date=today,
            title="Your day, distilled.",
            executive_summary=summary,
            critical_items=[{"title": getattr(c, "title", None) or getattr(c, "subject", ""), "priority": "critical"} for c in critical_items],
            action_items=action_items,
            upcoming_deadlines=deadlines_list[:4],
            waiting_on_responses=waiting_on[:4],
            key_metrics=metrics,
        )

        return self._to_schema(saved)

    async def get_dashboard_overview(self, user: User) -> DashboardOverviewResponse:
        briefing = await self.get_or_generate_briefing(user)

        # Top priorities ranked
        task_stmt = select(Task).where(Task.user_id == user.id, Task.completed == False, Task.status != "dismissed").limit(4)
        task_res = await self.db.execute(task_stmt)
        tasks = list(task_res.scalars().all())

        # Recent emails
        email_stmt = select(Email).where(Email.user_id == user.id).order_by(Email.received_at.desc()).limit(4)
        email_res = await self.db.execute(email_stmt)
        emails = list(email_res.scalars().all())

        now = datetime.now()
        date_str = now.strftime("%A, %B %d")

        return DashboardOverviewResponse(
            greeting_name=user.full_name.split()[0] if user.full_name else "there",
            date_display=date_str,
            critical_count=briefing.metrics[0].value if briefing.metrics else "1",
            unread_important_count=briefing.metrics[1].value if len(briefing.metrics) > 1 else "2",
            pending_tasks_count=len(tasks),
            deadlines_count=len(briefing.upcoming_deadlines),
            top_priorities=[
                {
                    "id": t.id,
                    "title": t.title,
                    "source": t.source_label,
                    "sourceId": t.source_email_id or "",
                    "due": t.due_date_str or "Today",
                    "priority": t.priority,
                    "completed": t.completed,
                }
                for t in tasks
            ],
            briefing_snippet={
                "title": briefing.title,
                "summary": briefing.executive_summary,
                "waiting_responses_count": len(briefing.waiting_on_responses),
                "deadlines_count": len(briefing.upcoming_deadlines),
            },
            recent_emails=[
                {
                    "id": e.id,
                    "sender": e.sender_name or e.sender_email,
                    "senderEmail": e.sender_email,
                    "initials": "".join([part[0].upper() for part in (e.sender_name or e.sender_email).split()[:2]]),
                    "subject": e.subject,
                    "category": e.category,
                    "priority": e.priority,
                    "time": e.received_at.strftime("%I:%M %p"),
                }
                for e in emails
            ],
        )

    async def get_analytics(self, user: User) -> AnalyticsResponse:
        # Category counts
        cat_stmt = select(Email.category, func.count(Email.id)).where(Email.user_id == user.id).group_by(Email.category)
        cat_res = await self.db.execute(cat_stmt)
        cat_counts = {cat or "Other": count for cat, count in cat_res.all()}

        # Priority counts
        pri_stmt = select(Email.priority, func.count(Email.id)).where(Email.user_id == user.id).group_by(Email.priority)
        pri_res = await self.db.execute(pri_stmt)
        pri_counts = {pri or "medium": count for pri, count in pri_res.all()}

        # Total tasks
        total_tasks_stmt = select(func.count(Task.id)).where(Task.user_id == user.id)
        total_tasks = (await self.db.execute(total_tasks_stmt)).scalar_one() or 0

        completed_tasks_stmt = select(func.count(Task.id)).where(Task.user_id == user.id, Task.completed == True)
        completed_tasks = (await self.db.execute(completed_tasks_stmt)).scalar_one() or 0

        total_emails_stmt = select(func.count(Email.id)).where(Email.user_id == user.id)
        total_emails = (await self.db.execute(total_emails_stmt)).scalar_one() or 0

        completion_rate = (completed_tasks / total_tasks * 100.0) if total_tasks > 0 else 0.0

        return AnalyticsResponse(
            total_emails_processed=total_emails,
            emails_by_category=cat_counts,
            emails_by_priority=pri_counts,
            tasks_completion_rate=round(completion_rate, 1),
            total_tasks_created=total_tasks,
            total_tasks_completed=completed_tasks,
            avg_ai_latency_ms=420.0,
            estimated_time_saved_minutes=total_emails * 4,
        )

    def _to_schema(self, b: DailyBriefing) -> DailyBriefingResponse:
        metrics_dict = b.key_metrics or {}
        metrics = [
            BriefingMetric(label="Critical emails", value=str(metrics_dict.get("critical_count", 1)), note="Needs attention", tone="critical"),
            BriefingMetric(label="Important unread", value=str(metrics_dict.get("important_unread", 2)), note="Since yesterday", tone="high"),
            BriefingMetric(label="Pending tasks", value=str(metrics_dict.get("pending_tasks", 4)), note="Due soon", tone="medium"),
            BriefingMetric(label="Upcoming deadlines", value=str(metrics_dict.get("upcoming_deadlines", 3)), note="Next 7 days", tone="low"),
        ]

        return DailyBriefingResponse(
            id=b.id,
            date=b.briefing_date,
            title=b.title,
            executive_summary=b.executive_summary,
            critical_items=b.critical_items or [],
            action_items=b.action_items or [],
            upcoming_deadlines=b.upcoming_deadlines or [],
            waiting_on_responses=b.waiting_on_responses or [],
            metrics=metrics,
            created_at=b.created_at,
        )
