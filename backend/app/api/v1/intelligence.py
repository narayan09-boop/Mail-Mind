from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.api.deps import AI_LIMIT
from backend.app.core.database import get_db
from backend.app.models.user import User
from backend.app.models.summary import Summary
from backend.app.schemas.intelligence import (
    GenerateReplyRequest,
    GeneratedReplyResponse,
    ThreadSummaryOutput,
)
from backend.app.repositories.email_repository import EmailRepository
from backend.app.services.auth_service import get_current_user
from backend.app.services.gemini_service import gemini_service
from backend.app.services.reply_service import ReplyService

router = APIRouter(prefix="/emails", tags=["Intelligence"])


@router.post(
    "/{email_id}/summarize",
    response_model=ThreadSummaryOutput,
    summary="Generate conversation thread summary",
    dependencies=[Depends(AI_LIMIT)],
)
async def summarize_email_thread(
    email_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    email_repo = EmailRepository(db)
    email_obj = await email_repo.get_by_id(email_id=email_id, user_id=current_user.id)
    if not email_obj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Email not found.")

    if not email_obj.thread_id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Email does not belong to a valid thread.")

    thread = await email_repo.get_thread_with_emails(thread_id=email_obj.thread_id, user_id=current_user.id)
    if not thread:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Thread not found.")

    messages_data = [
        {
            "sender": e.sender_name or e.sender_email,
            "date": e.received_at.strftime("%Y-%m-%d %H:%M"),
            "subject": e.subject,
            "body": e.body_text,
        }
        for e in thread.emails
    ]

    summary_output, metrics = await gemini_service.summarize_thread(
        thread_id=thread.id,
        messages=messages_data,
    )

    # Persist or update Summary model in DB
    if not thread.summary:
        summary_record = Summary(
            thread_id=thread.id,
            main_topic=summary_output.main_topic,
            overview=summary_output.overview,
            decisions_made=summary_output.decisions_made,
            unresolved_questions=summary_output.unresolved_questions,
            pending_actions=summary_output.pending_actions,
            who_needs_to_respond=summary_output.who_needs_to_respond or "",
            latest_communication_summary=summary_output.latest_update,
        )
        db.add(summary_record)
    else:
        thread.summary.main_topic = summary_output.main_topic
        thread.summary.overview = summary_output.overview
        thread.summary.decisions_made = summary_output.decisions_made
        thread.summary.unresolved_questions = summary_output.unresolved_questions
        thread.summary.pending_actions = summary_output.pending_actions
        thread.summary.who_needs_to_respond = summary_output.who_needs_to_respond or ""
        thread.summary.latest_communication_summary = summary_output.latest_update

    await db.flush()
    return summary_output


@router.post(
    "/{email_id}/generate-reply",
    response_model=GeneratedReplyResponse,
    summary="Generate context-aware AI reply draft",
    dependencies=[Depends(AI_LIMIT)],
)
async def generate_reply(
    email_id: str,
    payload: GenerateReplyRequest = GenerateReplyRequest(),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    reply_service = ReplyService(db)
    return await reply_service.generate_reply(
        email_id=email_id,
        user=current_user,
        style=payload.style,
        custom_instructions=payload.custom_instructions,
    )
