from typing import Optional, Dict, Any, List
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.config import settings
from backend.app.models.user import User
from backend.app.schemas.intelligence import GeneratedReplyResponse
from backend.app.schemas.draft import ReplyDraftCreate
from backend.app.repositories.email_repository import EmailRepository
from backend.app.repositories.draft_repository import DraftRepository
from backend.app.repositories.account_repository import AccountRepository
from backend.app.services.gemini_service import gemini_service
from backend.app.integrations.gmail_client import GmailClient
from backend.app.integrations.google_credentials import ensure_fresh_access_token, make_token_refresher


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

        reply_content = await gemini_service.generate_reply(
            subject=email_obj.subject,
            sender=email_obj.sender_name or email_obj.sender_email,
            recipient=user.full_name or user.email,
            email_body=email_obj.body_text,
            style=style,
            thread_context=thread_context,
            user_instructions=custom_instructions,
        )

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
            warning="Draft created. Review and click Send when ready.",
        )

    async def send_draft(self, draft_id: str, user: User, save_only: bool = False) -> Dict[str, Any]:
        """Sends a draft via Gmail API (or saves as Gmail draft when save_only=True)."""
        draft = await self.draft_repo.get_by_id(draft_id=draft_id, user_id=user.id)
        if not draft:
            raise HTTPException(status_code=404, detail="Draft not found.")
        if draft.is_sent and not save_only:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This draft has already been sent.")

        accounts = await self.account_repo.get_by_user_id(user.id)
        if not accounts:
            raise HTTPException(status_code=400, detail="No connected Google account found.")

        account = accounts[0]
        is_mock = (account.access_token or "").startswith("mock_")
        scopes = account.scopes or ""

        if not is_mock:
            required = settings.GMAIL_COMPOSE_SCOPE if save_only else settings.GMAIL_SEND_SCOPE
            if required not in scopes and settings.GMAIL_COMPOSE_SCOPE not in scopes and settings.GMAIL_MODIFY_SCOPE not in scopes:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Gmail send/compose permission missing. Please reconnect your Gmail account in Settings to grant send permissions.",
                )

        fresh_token = await ensure_fresh_access_token(account, self.db)
        client = GmailClient(
            access_token=fresh_token,
            refresh_token=account.refresh_token,
            on_refresh_token=make_token_refresher(account, self.db),
        )

        if save_only:
            resp = await client.create_draft(
                to=draft.recipient,
                subject=draft.subject,
                body=draft.content,
                thread_id=draft.gmail_thread_id,
            )
            draft.gmail_draft_id = resp.get("id")
            await self.db.flush()
            return {
                "status": "success",
                "mode": "gmail_draft",
                "message": "Draft synced to your Gmail Drafts folder.",
                "gmail_draft_id": draft.gmail_draft_id,
            }

        resp = await client.send_message(
            to=draft.recipient,
            subject=draft.subject,
            body=draft.content,
            thread_id=draft.gmail_thread_id,
        )
        draft.is_sent = True
        draft.gmail_draft_id = resp.get("id")
        await self.db.flush()

        return {
            "status": "success",
            "mode": "sent",
            "message": f"Email sent to {draft.recipient}!",
            "gmail_message_id": resp.get("id"),
        }

    async def send_new_email(
        self,
        user: User,
        to: str,
        subject: str,
        body: str,
        cc: Optional[List[str]] = None,
        bcc: Optional[List[str]] = None,
        thread_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Composes and sends a brand new email (or reply/forward) via Gmail API."""
        accounts = await self.account_repo.get_by_user_id(user.id)
        if not accounts:
            raise HTTPException(status_code=400, detail="No connected Google account found. Connect Gmail first.")

        account = accounts[0]
        fresh_token = await ensure_fresh_access_token(account, self.db)
        client = GmailClient(
            access_token=fresh_token,
            refresh_token=account.refresh_token,
            on_refresh_token=make_token_refresher(account, self.db),
        )
        resp = await client.send_message(
            to=to,
            subject=subject,
            body=body,
            thread_id=thread_id,
            cc=cc,
            bcc=bcc,
        )
        return {
            "status": "sent",
            "to": to,
            "subject": subject,
            "gmail_message_id": resp.get("id"),
            "message": f"Email sent to {to}",
        }

    @staticmethod
    def build_forward(email_obj, note: str = "") -> tuple[str, str]:
        """Subject and body of a forward. Used both for the confirmation preview and the real send,
        so the user approves exactly what will be sent."""
        subject = email_obj.subject or ""
        fwd_subject = subject if subject.lower().startswith("fwd:") else f"Fwd: {subject}"
        header_note = f"{note.strip()}\n\n" if note and note.strip() else ""
        received = email_obj.received_at.strftime('%Y-%m-%d %H:%M UTC') if email_obj.received_at else ""
        fwd_body = (
            f"{header_note}"
            "---------- Forwarded message ---------\n"
            f"From: {email_obj.sender_name or email_obj.sender_email} <{email_obj.sender_email}>\n"
            f"Date: {received}\n"
            f"Subject: {subject}\n\n"
            f"{email_obj.body_text or ''}"
        )
        return fwd_subject, fwd_body

    async def forward_email(
        self,
        user: User,
        email_id: str,
        to: str,
        note: str = "",
        cc: Optional[List[str]] = None,
        bcc: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """Forwards an existing email with optional context note via Gmail API."""
        email_obj = await self.email_repo.get_by_id(email_id=email_id, user_id=user.id)
        if not email_obj:
            raise HTTPException(status_code=404, detail="Source email not found.")

        fwd_subject, fwd_body = self.build_forward(email_obj, note)
        return await self.send_new_email(
            user=user,
            to=to,
            subject=fwd_subject,
            body=fwd_body,
            cc=cc,
            bcc=bcc,
        )
