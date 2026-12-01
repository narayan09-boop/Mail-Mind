from datetime import datetime
from typing import Optional, List, Tuple, Dict, Any
from sqlalchemy import select, func, or_, desc
from sqlalchemy.orm import selectinload
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.models.email import Email, EmailThread


class EmailRepository:
    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_by_id(self, email_id: str, user_id: str) -> Optional[Email]:
        stmt = (
            select(Email)
            .where(Email.id == email_id, Email.user_id == user_id)
            .options(selectinload(Email.tasks), selectinload(Email.deadlines))
        )
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def get_by_gmail_id(self, gmail_message_id: str, user_id: Optional[str] = None) -> Optional[Email]:
        stmt = select(Email).where(Email.gmail_message_id == gmail_message_id)
        if user_id:
            stmt = stmt.where(Email.user_id == user_id)
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def get_thread_by_gmail_id(self, gmail_thread_id: str, user_id: str) -> Optional[EmailThread]:
        stmt = select(EmailThread).where(
            EmailThread.gmail_thread_id == gmail_thread_id,
            EmailThread.user_id == user_id,
        )
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def get_or_create_thread(
        self,
        user_id: str,
        gmail_thread_id: str,
        subject: str,
        snippet: str,
        last_message_at: datetime,
        is_unread: bool,
    ) -> EmailThread:
        thread = await self.get_thread_by_gmail_id(gmail_thread_id, user_id)
        if not thread:
            thread = EmailThread(
                user_id=user_id,
                gmail_thread_id=gmail_thread_id,
                subject=subject,
                snippet=snippet,
                last_message_at=last_message_at,
                is_unread=is_unread,
                message_count=1,
            )
            self.db.add(thread)
        else:
            thread.message_count += 1
            if last_message_at > (thread.last_message_at or datetime.min):
                thread.last_message_at = last_message_at
                thread.snippet = snippet
            if is_unread:
                thread.is_unread = True

        await self.db.flush()
        await self.db.refresh(thread)
        return thread

    async def save_email(
        self,
        user_id: str,
        thread_id: str,
        parsed_data: Dict[str, Any],
    ) -> Tuple[Email, bool]:
        """Saves or updates email, returning (email_record, is_new)."""
        existing = await self.get_by_gmail_id(parsed_data["gmail_message_id"])
        if existing:
            if existing.user_id == user_id:
                existing.is_unread = parsed_data.get("is_unread", existing.is_unread)
                existing.is_starred = parsed_data.get("is_starred", existing.is_starred)
                await self.db.flush()
                return existing, False
            # Make gmail_message_id user-scoped if same message synced across accounts
            parsed_data["gmail_message_id"] = f"{user_id[:8]}_{parsed_data['gmail_message_id']}"

        new_email = Email(
            user_id=user_id,
            thread_id=thread_id,
            gmail_message_id=parsed_data["gmail_message_id"],
            gmail_thread_id=parsed_data["gmail_thread_id"],
            subject=parsed_data["subject"],
            sender_name=parsed_data["sender_name"],
            sender_email=parsed_data["sender_email"],
            recipient_emails=parsed_data.get("recipient_emails", []),
            cc_emails=parsed_data.get("cc_emails", []),
            snippet=parsed_data.get("snippet", ""),
            body_text=parsed_data.get("body_text", ""),
            body_html=parsed_data.get("body_html", ""),
            received_at=parsed_data["received_at"],
            is_unread=parsed_data.get("is_unread", True),
            is_starred=parsed_data.get("is_starred", False),
        )
        self.db.add(new_email)
        await self.db.flush()
        await self.db.refresh(new_email)
        return new_email, True

    async def list_emails(
        self,
        user_id: str,
        page: int = 1,
        page_size: int = 20,
        category: Optional[str] = None,
        priority: Optional[str] = None,
        unread_only: bool = False,
        starred_only: bool = False,
        include_archived: bool = False,
        archived_only: bool = False,
        search_query: Optional[str] = None,
    ) -> Tuple[List[Email], int]:
        stmt = select(Email).where(Email.user_id == user_id)
        if archived_only:
            stmt = stmt.where(Email.is_archived == True)
        elif not include_archived:
            stmt = stmt.where(Email.is_archived == False)

        if category and category.lower() not in ("all", "all mail"):
            stmt = stmt.where(Email.category.ilike(category))
        if priority:
            stmt = stmt.where(Email.priority == priority.lower())
        if unread_only:
            stmt = stmt.where(Email.is_unread == True)
        if starred_only:
            stmt = stmt.where(Email.is_starred == True)
        if search_query:
            term = f"%{search_query}%"
            stmt = stmt.where(
                or_(
                    Email.subject.ilike(term),
                    Email.sender_name.ilike(term),
                    Email.sender_email.ilike(term),
                    Email.snippet.ilike(term),
                    Email.body_text.ilike(term),
                    Email.ai_summary.ilike(term),
                )
            )

        count_stmt = select(func.count()).select_from(stmt.subquery())
        total_res = await self.db.execute(count_stmt)
        total = total_res.scalar_one()

        stmt = stmt.order_by(desc(Email.received_at)).offset((page - 1) * page_size).limit(page_size)
        res = await self.db.execute(stmt)
        items = list(res.scalars().all())
        return items, total

    async def update_email_fields(
        self,
        email_obj: Email,
        is_unread: Optional[bool] = None,
        is_starred: Optional[bool] = None,
        is_archived: Optional[bool] = None,
        category: Optional[str] = None,
        priority: Optional[str] = None,
        priority_reason: Optional[str] = None,
    ) -> Email:
        if is_unread is not None:
            email_obj.is_unread = is_unread
        if is_starred is not None:
            email_obj.is_starred = is_starred
        if is_archived is not None:
            email_obj.is_archived = is_archived
        if category is not None:
            email_obj.category = category
        if priority is not None:
            email_obj.priority = priority
        if priority_reason is not None:
            email_obj.priority_reason = priority_reason
        await self.db.flush()
        await self.db.refresh(email_obj)
        return email_obj

    async def delete_email(self, email_obj: Email) -> None:
        await self.db.delete(email_obj)
        await self.db.flush()

    async def get_thread_with_emails(self, thread_id: str, user_id: str) -> Optional[EmailThread]:
        stmt = (
            select(EmailThread)
            .where(EmailThread.id == thread_id, EmailThread.user_id == user_id)
            .options(
                selectinload(EmailThread.emails),
                selectinload(EmailThread.summary),
            )
        )
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def update_ai_analysis(
        self,
        email_id: str,
        category: str,
        priority: str,
        priority_reason: str,
        summary: str,
        key_info: List[str],
        entities: Dict[str, Any],
    ) -> None:
        email_obj = await self.db.get(Email, email_id)
        if email_obj:
            email_obj.category = category
            email_obj.priority = priority
            email_obj.priority_reason = priority_reason
            email_obj.ai_summary = summary
            email_obj.key_information = key_info
            email_obj.entities = entities
            email_obj.ai_processed = True
            email_obj.ai_processed_at = datetime.now()
            await self.db.flush()
