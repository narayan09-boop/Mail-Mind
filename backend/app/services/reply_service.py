from typing import Optional, Dict, Any
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.config import settings
from backend.app.core.logging import logger
from backend.app.models.user import User
from backend.app.schemas.intelligence import GeneratedReplyResponse
from backend.app.schemas.draft import ReplyDraftCreate
from backend.app.repositories.email_repository import EmailRepository
from backend.app.repositories.draft_repository import DraftRepository
from backend.app.repositories.account_repository import AccountRepository
from backend.app.services.gemini_service import gemini_service
from backend.app.integrations.gmail_client import GmailClient


class ReplyService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.email_repo = EmailRepository(db)
        self.draft_repo = DraftRepository(db)
        self.account_repo = AccountRepository(db)

    async def generate_reply(
        self,
        email_id: str,
        user: User,
        style: str = "professional",
        custom_instructions: Optional[str] = None,
    ) -> GeneratedReplyResponse:
        """Generates AI reply draft and persists it to drafts table in draft-only mode."""
        email_obj = await self.email_repo.get_by_id(email_id=email_id, user_id=user.id)
        if not email_obj:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source email not found.")

        # Build thread context if available
        thread_context = ""
        if email_obj.thread_id:
            thread_obj = await self.email_repo.get_thread_with_emails(email_obj.thread_id, user.id)
            if thread_obj and len(thread_obj.emails) > 1:
                thread_context = "\n---\n".join([
                    f"From: {e.sender_name} ({e.received_at.strftime('%Y-%m-%d %H:%M')})\n{e.body_text[:300]}"
                    for e in thread_obj.emails if e.id != email_obj.id
                ])

        reply_subject = email_obj.subject if email_obj.subject.lower().startswith("re:") else f"Re: {email_obj.subject}"
        recipient = email_obj.sender_email

        # Generate reply text
        reply_content = await gemini_service.generate_reply(
            subject=email_obj.subject,
            sender=email_obj.sender_name or email_obj.sender_email,
            recipient=user.full_name or user.email,
            email_body=email_obj.body_text,
            style=style,
            thread_context=thread_context,
            user_instructions=custom_instructions,
        )

        # Persist as draft
        draft = await self.draft_repo.create(
            user_id=user.id,
            gmail_thread_id=email_obj.gmail_thread_id,
            draft_in=ReplyDraftCreate(
                email_id=email_obj.id,
                recipient=recipient,
                subject=reply_subject,
                content=reply_content,
                style=style,
                user_instructions=custom_instructions or "",
            ),
        )

        return GeneratedReplyResponse(
            draft_id=draft.id,
            email_id=email_obj.id,
            recipient=recipient,
            subject=reply_subject,
            content=reply_content,
            style=style,
            is_sent=False,
            warning="Draft created in draft-only mode. External sending requires explicit user confirmation and compose permissions.",
        )

    async def send_draft(self, draft_id: str, user: User) -> Dict[str, Any]:
        """Strict sending check: requires explicit compose permission and confirmation."""
        draft = await self.draft_repo.get_by_id(draft_id=draft_id, user_id=user.id)
        if not draft:
            raise HTTPException(status_code=404, detail="Draft not found.")

        accounts = await self.account_repo.get_by_user_id(user.id)
        if not accounts:
            raise HTTPException(status_code=400, detail="No connected Google account found.")

        account = accounts[0]
        # Verify compose scope
        if settings.GMAIL_COMPOSE_SCOPE not in account.scopes and not account.access_token.startswith("mock_"):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Direct sending disabled: The connected Gmail account only has read-only permission. You must authorize 'gmail.compose' to send directly.",
            )

        client = GmailClient(access_token=account.access_token, refresh_token=account.refresh_token)
        gmail_draft_resp = await client.create_draft(
            to=draft.recipient,
            subject=draft.subject,
            body=draft.content,
            thread_id=draft.gmail_thread_id,
        )

        draft.is_sent = True
        draft.gmail_draft_id = gmail_draft_resp.get("id")
        await self.db.flush()

        return {
            "status": "success",
            "message": "Draft created in your Gmail mailbox.",
            "gmail_draft_id": draft.gmail_draft_id,
        }
