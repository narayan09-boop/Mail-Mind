import pytest
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.services.email_sync_service import EmailSyncService
from backend.app.repositories.email_repository import EmailRepository
from backend.app.repositories.task_repository import TaskRepository


@pytest.mark.asyncio
async def test_email_ingestion_and_deduplication(db_session: AsyncSession):
    sync_service = EmailSyncService(db_session)
    email_repo = EmailRepository(db_session)
    task_repo = TaskRepository(db_session)

    user_id = "test_user_id_123"
    account_id = "test_account_id_123"

    # First sync: ingest mock emails
    res1 = await sync_service.sync_emails_for_account(
        account_id=account_id,
        user_id=user_id,
        max_emails=6,
    )
    assert res1["status"] == "success"
    assert res1["synced_count"] >= 1
    assert res1["new_emails_count"] >= 1

    # Verify emails were persisted
    emails, total = await email_repo.list_emails(user_id=user_id, page=1, page_size=20)
    assert total >= 1
    assert any(e.subject for e in emails)

    # Verify tasks were extracted
    tasks = await task_repo.list_tasks(user_id=user_id)
    assert len(tasks) >= 1
    # Check traceability back to source email
    assert tasks[0].source_email_id is not None

    # Second sync without full_sync: deduplication should prevent duplicate ingestion
    res2 = await sync_service.sync_emails_for_account(
        account_id=account_id,
        user_id=user_id,
        max_emails=6,
        full_sync=False,
    )
    assert res2["new_emails_count"] == 0
