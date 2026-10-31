from typing import Optional
from fastapi import APIRouter, Depends, Query, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.database import get_db
from backend.app.models.user import User
from backend.app.schemas.email import (
    EmailResponse,
    EmailThreadResponse,
    PaginatedEmailsResponse,
    EmailSyncRequest,
    EmailSyncResponse,
)
from backend.app.repositories.email_repository import EmailRepository
from backend.app.repositories.account_repository import AccountRepository
from backend.app.services.auth_service import get_current_user
from backend.app.services.email_sync_service import EmailSyncService

router = APIRouter(prefix="/emails", tags=["Emails"])


@router.get("", response_model=PaginatedEmailsResponse, summary="List emails with filtering & pagination")
async def list_emails(
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    category: Optional[str] = Query(None, description="Category filter (Work, Finance, Meetings, etc.)"),
    priority: Optional[str] = Query(None, description="Priority filter (critical, high, medium, low)"),
    unread_only: bool = Query(False, description="Filter for unread messages"),
    search: Optional[str] = Query(None, description="Search keyword in subject or body"),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = EmailRepository(db)
    items, total = await repo.list_emails(
        user_id=current_user.id,
        page=page,
        page_size=page_size,
        category=category,
        priority=priority,
        unread_only=unread_only,
        search_query=search,
    )
    total_pages = (total + page_size - 1) // page_size if total > 0 else 1
    return PaginatedEmailsResponse(
        items=[EmailResponse.model_validate(e) for e in items],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
        has_more=page < total_pages,
    )


@router.get("/{email_id}", response_model=EmailResponse, summary="Get email details by ID")
async def get_email(
    email_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = EmailRepository(db)
    email_obj = await repo.get_by_id(email_id=email_id, user_id=current_user.id)
    if not email_obj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Email not found.")
    return EmailResponse.model_validate(email_obj)


@router.get("/{email_id}/thread", response_model=EmailThreadResponse, summary="Get full conversation thread")
async def get_email_thread(
    email_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = EmailRepository(db)
    email_obj = await repo.get_by_id(email_id=email_id, user_id=current_user.id)
    if not email_obj or not email_obj.thread_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Thread not found for email.")
    
    thread_obj = await repo.get_thread_with_emails(thread_id=email_obj.thread_id, user_id=current_user.id)
    if not thread_obj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Thread not found.")
    
    return EmailThreadResponse(
        id=thread_obj.id,
        gmail_thread_id=thread_obj.gmail_thread_id,
        subject=thread_obj.subject,
        message_count=thread_obj.message_count,
        last_message_at=thread_obj.last_message_at,
        is_unread=thread_obj.is_unread,
        snippet=thread_obj.snippet,
        emails=[EmailResponse.model_validate(e) for e in thread_obj.emails],
        summary=thread_obj.summary.__dict__ if thread_obj.summary else None,
    )


@router.post("/sync", response_model=EmailSyncResponse, summary="Trigger email synchronization")
async def sync_emails(
    payload: EmailSyncRequest = EmailSyncRequest(),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    account_repo = AccountRepository(db)
    accounts = await account_repo.get_by_user_id(current_user.id)
    if not accounts:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No connected email account found. Please connect your Gmail account first.",
        )
    
    target_account = accounts[0]
    if payload.account_id:
        matched = [a for a in accounts if a.id == payload.account_id]
        if matched:
            target_account = matched[0]

    sync_service = EmailSyncService(db)
    res = await sync_service.sync_emails_for_account(
        account_id=target_account.id,
        user_id=current_user.id,
        max_emails=payload.max_emails,
        full_sync=payload.full_sync,
    )
    return EmailSyncResponse(**res)
