from typing import List, Optional
from pydantic import BaseModel, Field, field_validator
from fastapi import APIRouter, Depends, Query, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.api.deps import AI_LIMIT, SEND_LIMIT, SYNC_LIMIT
from backend.app.core.database import get_db
from backend.app.schemas.draft import MAX_BODY_LENGTH, MAX_SUBJECT_LENGTH
from backend.app.utils.email_security import (
    MAX_RECIPIENTS,
    InvalidEmailInput,
    has_line_break,
    parse_address_list,
)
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
from backend.app.services.reply_service import ReplyService
from backend.app.services.workspace_service import WorkspaceService
from backend.app.agents.email_intelligence_graph import email_intelligence_graph

router = APIRouter(prefix="/emails", tags=["Emails"])


class EmailUpdateRequest(BaseModel):
    is_unread: Optional[bool] = None
    is_starred: Optional[bool] = None
    is_archived: Optional[bool] = None
    category: Optional[str] = Field(None, max_length=50)
    priority: Optional[str] = Field(None, max_length=20)


class BulkEmailActionRequest(BaseModel):
    email_ids: List[str] = Field(..., max_length=500)
    action: str = Field(..., max_length=30, description="archive, unarchive, mark_read, mark_unread, star, unstar, delete, categorize, reprioritize")
    category: Optional[str] = Field(None, max_length=50)
    priority: Optional[str] = Field(None, max_length=20)


class ComposeEmailRequest(BaseModel):
    to: str = Field(..., max_length=4000)
    subject: str = Field(..., max_length=MAX_SUBJECT_LENGTH)
    body: str = Field(..., max_length=MAX_BODY_LENGTH)
    cc: Optional[List[str]] = Field(None, max_length=MAX_RECIPIENTS)
    thread_id: Optional[str] = Field(None, max_length=128)

    @field_validator("to")
    @classmethod
    def _validate_to(cls, v: str) -> str:
        try:
            addresses = parse_address_list(v, "recipient")
        except InvalidEmailInput as exc:
            raise ValueError(str(exc))
        if not addresses:
            raise ValueError("At least one valid recipient address is required.")
        return ", ".join(addresses)

    @field_validator("cc")
    @classmethod
    def _validate_cc(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if not v:
            return v
        try:
            return parse_address_list(v, "CC")
        except InvalidEmailInput as exc:
            raise ValueError(str(exc))

    @field_validator("subject")
    @classmethod
    def _validate_subject(cls, v: str) -> str:
        if has_line_break(v):
            raise ValueError("Subject must not contain line breaks or control characters.")
        return v


@router.get("", response_model=PaginatedEmailsResponse, summary="List emails with filtering & pagination")
async def list_emails(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    category: Optional[str] = Query(None, description="Category filter (Work, Finance, Meetings, etc.)"),
    priority: Optional[str] = Query(None, description="Priority filter (critical, high, medium, low)"),
    unread_only: bool = Query(False, description="Filter for unread messages"),
    starred_only: bool = Query(False, description="Filter for starred messages"),
    archived_only: bool = Query(False, description="Filter for archived messages"),
    include_archived: bool = Query(False, description="Include archived messages"),
    search: Optional[str] = Query(None, description="Search keyword in subject, sender, or body"),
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
        starred_only=starred_only,
        archived_only=archived_only,
        include_archived=include_archived,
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


@router.post("/compose", summary="Compose and send an email directly via Gmail", dependencies=[Depends(SEND_LIMIT)])
async def compose_and_send_email(
    payload: ComposeEmailRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    service = ReplyService(db)
    return await service.send_new_email(
        user=current_user,
        to=payload.to,
        subject=payload.subject,
        body=payload.body,
        cc=payload.cc,
        thread_id=payload.thread_id,
    )


@router.post("/bulk", summary="Perform bulk actions on multiple emails")
async def bulk_email_action(
    payload: BulkEmailActionRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws = WorkspaceService(db)
    return await ws.bulk_update_emails(
        user=current_user,
        email_ids=payload.email_ids,
        action=payload.action,
        category=payload.category,
        priority=payload.priority,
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


@router.patch("/{email_id}", response_model=EmailResponse, summary="Update email status, star, archive, category, or priority")
async def update_email(
    email_id: str,
    payload: EmailUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws = WorkspaceService(db)
    updated = await ws.update_email(
        user=current_user,
        email_id=email_id,
        is_unread=payload.is_unread,
        is_starred=payload.is_starred,
        is_archived=payload.is_archived,
        category=payload.category,
        priority=payload.priority,
    )
    return EmailResponse.model_validate(updated)


@router.delete("/{email_id}", summary="Trash or delete email")
async def delete_email(
    email_id: str,
    permanent: bool = Query(False),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    ws = WorkspaceService(db)
    return await ws.delete_email(user=current_user, email_id=email_id, permanent=permanent)


@router.post(
    "/{email_id}/reanalyze",
    response_model=EmailResponse,
    summary="Re-run AI intelligence analysis on email",
    dependencies=[Depends(AI_LIMIT)],
)
async def reanalyze_email(
    email_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = EmailRepository(db)
    email_obj = await repo.get_by_id(email_id=email_id, user_id=current_user.id)
    if not email_obj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Email not found.")

    res = await email_intelligence_graph.ainvoke({
        "email_id": email_obj.id,
        "sender": f"{email_obj.sender_name} <{email_obj.sender_email}>",
        "subject": email_obj.subject,
        "body_text": email_obj.body_text,
        "date_str": email_obj.received_at.isoformat(),
        "category": None, "priority": None, "priority_reason": None,
        "summary": None, "key_information": [], "tasks": [],
        "entities": {}, "requires_response": False, "metrics": {},
        "error": None, "is_validated": False,
    })
    await repo.update_ai_analysis(
        email_id=email_obj.id,
        category=res.get("category", "Other"),
        priority=res.get("priority", "medium"),
        priority_reason=res.get("priority_reason", ""),
        summary=res.get("summary", ""),
        key_info=res.get("key_information", []),
        entities=res.get("entities", {}),
    )
    refreshed = await repo.get_by_id(email_id=email_id, user_id=current_user.id)
    return EmailResponse.model_validate(refreshed)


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

    summary_dict = None
    if thread_obj.summary:
        summary_dict = {
            "main_topic": thread_obj.summary.main_topic,
            "overview": thread_obj.summary.overview,
            "decisions_made": thread_obj.summary.decisions_made,
            "unresolved_questions": thread_obj.summary.unresolved_questions,
            "pending_actions": thread_obj.summary.pending_actions,
            "who_needs_to_respond": thread_obj.summary.who_needs_to_respond,
            "latest_update": thread_obj.summary.latest_communication_summary,
        }

    return EmailThreadResponse(
        id=thread_obj.id,
        gmail_thread_id=thread_obj.gmail_thread_id,
        subject=thread_obj.subject,
        message_count=thread_obj.message_count,
        last_message_at=thread_obj.last_message_at,
        is_unread=thread_obj.is_unread,
        snippet=thread_obj.snippet,
        emails=[EmailResponse.model_validate(e) for e in thread_obj.emails],
        summary=summary_dict,
    )


@router.post(
    "/sync",
    response_model=EmailSyncResponse,
    summary="Trigger email synchronization",
    dependencies=[Depends(SYNC_LIMIT)],
)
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
