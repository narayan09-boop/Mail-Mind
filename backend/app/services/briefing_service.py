from collections import Counter
from datetime import date, datetime, timedelta, timezone
from typing import Dict, Any, List
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.models.user import User
from backend.app.models.email import Email
from backend.app.models.task import Task
from backend.app.models.log import AIProcessingLog
from backend.app.models.workspace import CalendarEventRecord
from backend.app.models.briefing import DailyBriefing
from backend.app.repositories.briefing_repository import BriefingRepository
from backend.app.schemas.briefing import (
    DailyBriefingResponse,
    BriefingMetric,
    DashboardOverviewResponse,
    AnalyticsResponse,
)
from backend.app.services.gemini_service import gemini_service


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

        email_stmt = (
            select(Email)
            .where(Email.user_id == user.id, Email.is_archived == False)
            .order_by(Email.received_at.desc())
            .limit(25)
        )
        email_res = await self.db.execute(email_stmt)
        recent_emails = list(email_res.scalars().all())

        task_stmt = (
            select(Task)
            .where(Task.user_id == user.id, Task.status != "dismissed")
            .order_by(Task.due_date.nulls_last())
        )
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

        # Build concise context for Gemini daily briefing synthesis
        emails_ctx = "\n".join([
            f"- [{e.priority.upper()}] {e.sender_name or e.sender_email}: {e.subject} | Unread: {e.is_unread} | Summary: {e.ai_summary or e.snippet[:140]}"
            for e in recent_emails[:15]
        ])
        tasks_ctx = "\n".join([
            f"- [{t.priority.upper()}] {t.title} (Due: {t.due_date_str or 'No due date'})"
            for t in pending_tasks[:15]
        ])
        deadlines_ctx = "\n".join([
            f"- {d['title']} -> {d['due']}" for d in deadlines_list[:10]
        ])

        ai_synthesis = None
        if recent_emails or pending_tasks:
            ai_synthesis = await gemini_service.synthesize_daily_briefing(
                today_date=today.isoformat(),
                emails_summary=emails_ctx,
                tasks_summary=tasks_ctx,
                deadlines_summary=deadlines_ctx,
            )

        if ai_synthesis:
            summary = ai_synthesis.executive_summary
            critical_items_out = [
                {"title": c.title, "meta": c.meta, "detail": c.detail, "priority": "critical"}
                for c in ai_synthesis.critical_items
            ]
            waiting_on = [
                {"subject": w.subject, "from": w.sender, "status": w.status}
                for w in ai_synthesis.waiting_on_responses
            ]
        else:
            waiting_on = []
            for e in recent_emails:
                subj_l = (e.subject or "").lower()
                if e.is_unread and any(kw in subj_l for kw in ("sign-off", "approval", "sync", "review", "confirm", "urgent", "?")):
                    waiting_on.append({
                        "subject": e.subject,
                        "from": e.sender_name or e.sender_email,
                        "status": "Awaiting response",
                    })

            critical_items_raw = critical_tasks or critical_emails
            critical_items_out = [
                {
                    "title": getattr(c, "title", None) or getattr(c, "subject", ""),
                    "meta": getattr(c, "due_date_str", None) or "Urgent",
                    "detail": getattr(c, "priority_reason", "") or getattr(c, "description", ""),
                    "priority": "critical",
                }
                for c in critical_items_raw
            ]

            if not recent_emails and not pending_tasks:
                summary = "Your workspace is ready. Connect or sync your Gmail account to generate live AI briefings from your inbox."
            elif critical_items_out:
                summary = (
                    f"{critical_items_out[0]['title']} is the primary critical item requiring your attention today. "
                    f"You have {len(pending_tasks)} pending tasks and {len(important_unread)} important unread messages."
                )
            else:
                summary = (
                    f"Your inbox is steady today across {len(recent_emails)} recent messages. "
                    f"You have {len(pending_tasks)} pending tasks and {len(important_unread)} important unread messages."
                )

        action_items = [
            {"title": t.title, "priority": t.priority, "due": t.due_date_str or "Pending", "id": t.id}
            for t in pending_tasks[:6]
        ]

        metrics = {
            "critical_count": len(critical_items_out),
            "important_unread": len(important_unread),
            "pending_tasks": len(pending_tasks),
            "upcoming_deadlines": len(deadlines_list),
        }

        saved = await self.briefing_repo.save_or_update(
            user_id=user.id,
            briefing_date=today,
            title="Your day, distilled.",
            executive_summary=summary,
            critical_items=critical_items_out,
            action_items=action_items,
            upcoming_deadlines=deadlines_list[:6],
            waiting_on_responses=waiting_on[:6],
            key_metrics=metrics,
        )
        return self._to_schema(saved)

    async def get_dashboard_overview(self, user: User) -> DashboardOverviewResponse:
        briefing = await self.get_or_generate_briefing(user)

        task_stmt = (
            select(Task)
            .where(Task.user_id == user.id, Task.completed == False, Task.status != "dismissed")
            .limit(4)
        )
        task_res = await self.db.execute(task_stmt)
        tasks = list(task_res.scalars().all())

        email_stmt = (
            select(Email)
            .where(Email.user_id == user.id, Email.is_archived == False)
            .order_by(Email.received_at.desc())
            .limit(4)
        )
        email_res = await self.db.execute(email_stmt)
        emails = list(email_res.scalars().all())

        now = datetime.now()
        date_str = now.strftime("%A, %B %d")

        crit_val = int(briefing.metrics[0].value) if briefing.metrics else 0
        unread_val = int(briefing.metrics[1].value) if len(briefing.metrics) > 1 else 0

        return DashboardOverviewResponse(
            greeting_name=user.full_name.split()[0] if user.full_name else "there",
            date_display=date_str,
            critical_count=crit_val,
            unread_important_count=unread_val,
            pending_tasks_count=len(tasks),
            deadlines_count=len(briefing.upcoming_deadlines),
            top_priorities=[
                {
                    "id": t.id,
                    "title": t.title,
                    "source": t.source_label,
                    "sourceId": t.source_email_id or "",
                    "due": t.due_date_str or "Pending",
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

    async def get_analytics(self, user: User, days: int = 14) -> AnalyticsResponse:
        email_stmt = select(Email).where(Email.user_id == user.id)
        all_emails = list((await self.db.execute(email_stmt)).scalars().all())

        cat_counts: Dict[str, int] = {}
        pri_counts: Dict[str, int] = {}
        sender_counter: Counter = Counter()
        sender_unread: Counter = Counter()
        day_counter: Counter = Counter()

        unread_count = 0
        starred_count = 0
        archived_count = 0
        cutoff = datetime.now(timezone.utc) - timedelta(days=days)

        for e in all_emails:
            cat = e.category or "Other"
            pri = e.priority or "medium"
            cat_counts[cat] = cat_counts.get(cat, 0) + 1
            pri_counts[pri] = pri_counts.get(pri, 0) + 1
            if e.is_unread:
                unread_count += 1
            if e.is_starred:
                starred_count += 1
            if e.is_archived:
                archived_count += 1

            sender_label = f"{e.sender_name} <{e.sender_email}>" if e.sender_name else e.sender_email
            sender_counter[sender_label] += 1
            if e.is_unread:
                sender_unread[sender_label] += 1

            rec = e.received_at
            if rec:
                if rec.tzinfo is None:
                    rec = rec.replace(tzinfo=timezone.utc)
                if rec >= cutoff:
                    day_counter[rec.strftime("%Y-%m-%d")] += 1

        top_senders = [
            {
                "sender": s,
                "count": c,
                "unread": sender_unread.get(s, 0),
            }
            for s, c in sender_counter.most_common(8)
        ]

        emails_over_time = [
            {"date": d, "count": day_counter[d]}
            for d in sorted(day_counter.keys())
        ]

        # Tasks
        task_stmt = select(Task).where(Task.user_id == user.id, Task.status != "dismissed")
        all_tasks = list((await self.db.execute(task_stmt)).scalars().all())
        total_tasks = len(all_tasks)
        completed_tasks = sum(1 for t in all_tasks if t.completed)
        tasks_by_priority: Dict[str, int] = {}
        for t in all_tasks:
            p = t.priority or "medium"
            tasks_by_priority[p] = tasks_by_priority.get(p, 0) + 1
        completion_rate = (completed_tasks / total_tasks * 100.0) if total_tasks > 0 else 0.0

        # AI processing logs (real latency, models, tokens)
        log_stmt = (
            select(AIProcessingLog)
            .join(Email, AIProcessingLog.email_id == Email.id)
            .where(Email.user_id == user.id)
        )
        logs = list((await self.db.execute(log_stmt)).scalars().all())
        avg_latency = round(sum(l.latency_ms for l in logs) / len(logs), 1) if logs else 0.0
        total_tokens = sum((l.input_tokens or 0) + (l.output_tokens or 0) for l in logs)
        model_breakdown: Dict[str, int] = {}
        for l in logs:
            m = l.model_used or "unknown"
            model_breakdown[m] = model_breakdown.get(m, 0) + 1

        # Calendar count
        cal_count_stmt = select(func.count(CalendarEventRecord.id)).where(CalendarEventRecord.user_id == user.id)
        upcoming_events_count = (await self.db.execute(cal_count_stmt)).scalar_one() or 0

        total_emails = len(all_emails)
        return AnalyticsResponse(
            total_emails_processed=total_emails,
            unread_count=unread_count,
            starred_count=starred_count,
            archived_count=archived_count,
            emails_by_category=cat_counts,
            emails_by_priority=pri_counts,
            emails_over_time=emails_over_time,
            top_senders=top_senders,
            tasks_completion_rate=round(completion_rate, 1),
            total_tasks_created=total_tasks,
            total_tasks_completed=completed_tasks,
            tasks_by_priority=tasks_by_priority,
            upcoming_events_count=upcoming_events_count,
            avg_ai_latency_ms=avg_latency,
            total_tokens_used=total_tokens,
            model_breakdown=model_breakdown,
            estimated_time_saved_minutes=total_emails * 4,
        )

    def _to_schema(self, b: DailyBriefing) -> DailyBriefingResponse:
        metrics_dict = b.key_metrics or {}
        metrics = [
            BriefingMetric(label="Critical emails", value=str(metrics_dict.get("critical_count", 0)), note="Needs attention", tone="critical"),
            BriefingMetric(label="Important unread", value=str(metrics_dict.get("important_unread", 0)), note="Since yesterday", tone="high"),
            BriefingMetric(label="Pending tasks", value=str(metrics_dict.get("pending_tasks", 0)), note="Due soon", tone="medium"),
            BriefingMetric(label="Upcoming deadlines", value=str(metrics_dict.get("upcoming_deadlines", 0)), note="Next 7 days", tone="low"),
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
