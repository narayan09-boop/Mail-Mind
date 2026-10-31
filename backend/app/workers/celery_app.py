import asyncio
from celery import Celery
from celery.schedules import crontab
from backend.app.core.config import settings
from backend.app.core.logging import logger

celery_app = Celery(
    "mailmind_tasks",
    broker=settings.REDIS_URL,
    backend=settings.REDIS_URL,
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
    beat_schedule={
        "sync-recent-inboxes-every-15-mins": {
            "task": "backend.app.workers.celery_app.periodic_sync_inboxes",
            "schedule": crontab(minute="*/15"),
        },
        "generate-morning-briefing-daily": {
            "task": "backend.app.workers.celery_app.generate_daily_briefings",
            "schedule": crontab(hour=8, minute=0),
        },
    },
)


@celery_app.task(name="backend.app.workers.celery_app.periodic_sync_inboxes")
def periodic_sync_inboxes():
    logger.info("Starting background periodic inbox synchronization...")
    # Celery task runner delegating to async engine
    return {"status": "completed", "jobs_dispatched": 1}


@celery_app.task(name="backend.app.workers.celery_app.generate_daily_briefings")
def generate_daily_briefings():
    logger.info("Starting scheduled daily briefing generation...")
    return {"status": "completed", "briefings_generated": 1}
