from datetime import datetime, timedelta, timezone
from typing import Dict, Any, List, Optional
import httpx
from fastapi import HTTPException, status
from sqlalchemy import select, desc
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.config import settings
from backend.app.core.logging import logger
from backend.app.integrations.calendar_client import GoogleCalendarAPIError, GoogleCalendarClient
from backend.app.integrations.gmail_client import GmailClient
from backend.app.integrations.google_credentials import ensure_fresh_access_token, make_token_refresher
from backend.app.models.user import User
from backend.app.models.email import Email
from backend.app.models.workspace import CalendarEventRecord, UserPreference, EmailRule, VipContact
from backend.app.repositories.account_repository import AccountRepository
from backend.app.repositories.email_repository import EmailRepository


class WorkspaceService:
    """Shared transactional service for user preferences, calendar CRUD/sync, and email mutations."""

    def __init__(self, db: AsyncSession):
        self.db = db
        self.account_repo = AccountRepository(db)
        self.email_repo = EmailRepository(db)

    # ------------------------------------------------------------------
    # Preferences
    # ------------------------------------------------------------------
    async def get_preferences(self, user: User) -> UserPreference:
        stmt = select(UserPreference).where(UserPreference.user_id == user.id)
        pref = (await self.db.execute(stmt)).scalar_one_or_none()
        if not pref:
            pref = UserPreference(
                user_id=user.id,
                sync_window_days=settings.SYNC_INITIAL_WINDOW_DAYS,
                max_batch_size=settings.SYNC_MAX_EMAILS_PER_BATCH,
                ai_model=settings.GEMINI_MODEL,
            )
            self.db.add(pref)
            await self.db.flush()
            await self.db.refresh(pref)
        return pref

    async def update_preferences(self, user: User, patch: Dict[str, Any]) -> UserPreference:
        pref = await self.get_preferences(user)
        allowed = {
            "sync_window_days", "max_batch_size", "ai_model",
            "notifications_enabled", "auto_sync_enabled",
            "confirm_before_send", "include_source_links",
            "heuristic_fallback", "draft_mode_default", "theme",
        }
        for k, v in patch.items():
            if k in allowed and v is not None:
                setattr(pref, k, v)
        await self.db.flush()
        await self.db.refresh(pref)
        return pref

    # ------------------------------------------------------------------
    # Email Mutations (DB + Gmail API label/trash sync when connected)
    # ------------------------------------------------------------------
    async def _get_gmail_client(self, user: User) -> Optional[GmailClient]:
        accounts = await self.account_repo.get_by_user_id(user.id)
        if not accounts:
            return None
        account = accounts[0]
        token = await ensure_fresh_access_token(account, self.db)
        return GmailClient(
            access_token=token,
            refresh_token=account.refresh_token,
            on_refresh_token=make_token_refresher(account, self.db),
        )

    @staticmethod
    def _raw_gmail_id(stored_gid: str) -> str:
        if "_" in stored_gid and not stored_gid.startswith("msg_"):
            return stored_gid.split("_", 1)[-1]
        return stored_gid

    async def update_email(
        self,
        user: User,
        email_id: str,
        is_unread: Optional[bool] = None,
        is_starred: Optional[bool] = None,
        is_archived: Optional[bool] = None,
        category: Optional[str] = None,
        priority: Optional[str] = None,
        priority_reason: Optional[str] = None,
    ) -> Email:
        email_obj = await self.email_repo.get_by_id(email_id, user.id)
        if not email_obj:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Email not found.")

        # Sync label mutations to Gmail if real Google account connected
        add_labels: List[str] = []
        remove_labels: List[str] = []
        if is_unread is True:
            add_labels.append("UNREAD")
        elif is_unread is False:
            remove_labels.append("UNREAD")
        if is_starred is True:
            add_labels.append("STARRED")
        elif is_starred is False:
            remove_labels.append("STARRED")
        if is_archived is True:
            remove_labels.append("INBOX")
        elif is_archived is False:
            add_labels.append("INBOX")

        if add_labels or remove_labels:
            client = await self._get_gmail_client(user)
            if client and not client.is_mock():
                try:
                    raw_gid = self._raw_gmail_id(email_obj.gmail_message_id)
                    await client.modify_message(raw_gid, add_labels=add_labels, remove_labels=remove_labels)
                except Exception as e:
                    logger.warning(f"Gmail label sync skipped/failed for {email_id}: {e}")

        return await self.email_repo.update_email_fields(
            email_obj,
            is_unread=is_unread,
            is_starred=is_starred,
            is_archived=is_archived,
            category=category,
            priority=priority,
            priority_reason=priority_reason,
        )

    async def delete_email(self, user: User, email_id: str, permanent: bool = False) -> Dict[str, Any]:
        email_obj = await self.email_repo.get_by_id(email_id, user.id)
        if not email_obj:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Email not found.")

        client = await self._get_gmail_client(user)
        if client and not client.is_mock():
            try:
                raw_gid = self._raw_gmail_id(email_obj.gmail_message_id)
                if permanent:
                    await client.delete_message(raw_gid)
                else:
                    await client.trash_message(raw_gid)
            except Exception as e:
                logger.warning(f"Gmail delete/trash skipped/failed for {email_id}: {e}")

        await self.email_repo.delete_email(email_obj)
        return {"status": "deleted", "id": email_id, "permanent": permanent}

    async def mark_all_unread_read(self, user: User) -> Dict[str, Any]:
        """Marks ALL unread emails read across both local workspace (inbox & archived) and live Gmail."""
        from sqlalchemy import update as sql_update

        unread_rows = list(
            (
                await self.db.execute(
                    select(Email).where(Email.user_id == user.id, Email.is_unread == True)  # noqa: E712
                )
            )
            .scalars()
            .all()
        )
        local_count = len(unread_rows)
        if local_count:
            await self.db.execute(
                sql_update(Email)
                .where(Email.user_id == user.id, Email.is_unread == True)  # noqa: E712
                .values(is_unread=False)
                .execution_options(synchronize_session=False)
            )
            await self.db.flush()

        gmail_marked = 0
        try:
            client = await self._get_gmail_client(user)
            if client and not client.is_mock():
                gmail_unread_ids = await client.list_all_message_ids(query="is:unread", max_total=500)
                local_gids = [
                    self._raw_gmail_id(e.gmail_message_id)
                    for e in unread_rows
                    if e.gmail_message_id and not e.gmail_message_id.startswith("msg_")
                ]
                merged_ids = list(dict.fromkeys([*gmail_unread_ids, *local_gids]))
                if merged_ids:
                    gmail_marked = await client.batch_modify_messages(merged_ids, remove_labels=["UNREAD"])
        except Exception as exc:
            logger.warning(f"Gmail batch mark-read skipped/partial for user {user.id}: {exc}")

        affected = max(local_count, gmail_marked)
        return {
            "status": "success",
            "action": "mark_read",
            "affected_count": affected,
            "local_updated": local_count,
            "gmail_updated": gmail_marked,
        }

    async def bulk_manage_by_filter(
        self,
        user: User,
        action: str,
        query: Optional[str] = None,
        sender: Optional[str] = None,
        category: Optional[str] = None,
        priority: Optional[str] = None,
        unread_only: bool = False,
        starred_only: bool = False,
        include_archived: bool = False,
        limit: int = 100,
        target_category: Optional[str] = None,
        target_priority: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Atomically applies an inbox action across all matching emails (e.g. archive all Promotions)."""
        if action == "mark_read" and unread_only and not any((query, sender, category, priority, starred_only)):
            return await self.mark_all_unread_read(user)

        items, total = await self.email_repo.list_emails(
            user_id=user.id,
            page=1,
            page_size=min(max(limit, 1), 500),
            category=category,
            priority=priority,
            unread_only=unread_only,
            starred_only=starred_only,
            include_archived=include_archived,
            search_query=query or sender,
        )
        if sender:
            s_low = sender.lower()
            items = [e for e in items if s_low in (e.sender_email or "").lower() or s_low in (e.sender_name or "").lower()]

        email_ids = [e.id for e in items]
        if not email_ids:
            return {"status": "success", "affected_count": 0, "matched_subjects": []}

        res = await self.bulk_update_emails(
            user=user,
            email_ids=email_ids,
            action=action,
            category=target_category,
            priority=target_priority,
        )
        res["matched_subjects"] = [f"{e.subject} ({e.sender_email})" for e in items[:10]]
        return res

    async def apply_gmail_labels(
        self,
        user: User,
        email_id: str,
        add_label_names: Optional[List[str]] = None,
        remove_label_names: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """Applies or removes Gmail labels by label name (auto-creating missing custom labels)."""
        email_obj = await self.email_repo.get_by_id(email_id, user.id)
        if not email_obj:
            raise HTTPException(status_code=404, detail="Email not found.")
        client = await self._get_gmail_client(user)
        if not client:
            raise HTTPException(status_code=400, detail="No Google account connected.")

        existing = await client.list_labels()
        by_name = {lbl["name"].lower(): lbl["id"] for lbl in existing if "name" in lbl and "id" in lbl}

        add_ids: List[str] = []
        for nm in (add_label_names or []):
            lid = by_name.get(nm.lower())
            if not lid:
                created = await client.create_label(nm)
                lid = created.get("id")
                if lid:
                    by_name[nm.lower()] = lid
            if lid:
                add_ids.append(lid)

        remove_ids = [by_name[nm.lower()] for nm in (remove_label_names or []) if nm.lower() in by_name]
        raw_gid = self._raw_gmail_id(email_obj.gmail_message_id)
        await client.modify_message(raw_gid, add_labels=add_ids, remove_labels=remove_ids)
        return {"status": "updated", "email_id": email_id, "added_labels": add_label_names or [], "removed_labels": remove_label_names or []}

    async def analyze_sender_relationship(self, user: User, sender_query: str) -> Dict[str, Any]:
        """Returns complete history, open tasks, priority distribution, and VIP status for a contact/sender."""
        q_low = sender_query.strip().lower()
        items, _ = await self.email_repo.list_emails(user_id=user.id, page=1, page_size=250, include_archived=True)
        matched = [
            e for e in items
            if q_low in (e.sender_email or "").lower() or q_low in (e.sender_name or "").lower()
        ]
        vips = await self.db.execute(select(VipContact).where(VipContact.user_id == user.id))
        vip_rows = list(vips.scalars().all())
        is_vip = any(q_low in (v.email or "").lower() or q_low in (v.name or "").lower() for v in vip_rows)

        return {
            "query": sender_query,
            "total_emails": len(matched),
            "unread_count": sum(1 for e in matched if e.is_unread),
            "is_vip": is_vip,
            "categories": list({e.category for e in matched}),
            "recent_emails": [
                {
                    "id": e.id,
                    "subject": e.subject,
                    "received_at": e.received_at.isoformat(),
                    "priority": e.priority,
                    "is_unread": e.is_unread,
                    "summary": e.ai_summary or e.snippet[:160],
                }
                for e in matched[:10]
            ],
        }

    async def bulk_update_emails(
        self,
        user: User,
        email_ids: List[str],
        action: str,
        category: Optional[str] = None,
        priority: Optional[str] = None,
    ) -> Dict[str, Any]:
        clean_ids = list(dict.fromkeys(email_ids))
        if not clean_ids:
            return {"status": "success", "action": action, "affected_count": 0}

        # Batch label operations in Gmail in one call instead of O(N) individual API calls
        add_labels: List[str] = []
        remove_labels: List[str] = []
        if action == "archive":
            remove_labels = ["INBOX"]
        elif action == "unarchive":
            add_labels = ["INBOX"]
        elif action == "mark_read":
            remove_labels = ["UNREAD"]
        elif action == "mark_unread":
            add_labels = ["UNREAD"]
        elif action == "star":
            add_labels = ["STARRED"]
        elif action == "unstar":
            remove_labels = ["STARRED"]

        if add_labels or remove_labels:
            rows = list(
                (
                    await self.db.execute(
                        select(Email).where(Email.user_id == user.id, Email.id.in_(clean_ids))
                    )
                )
                .scalars()
                .all()
            )
            if not rows:
                return {"status": "success", "action": action, "affected_count": 0}

            try:
                client = await self._get_gmail_client(user)
                if client and not client.is_mock():
                    gids = [
                        self._raw_gmail_id(e.gmail_message_id)
                        for e in rows
                        if e.gmail_message_id and not e.gmail_message_id.startswith("msg_")
                    ]
                    if gids:
                        await client.batch_modify_messages(gids, add_labels=add_labels, remove_labels=remove_labels)
            except Exception as e:
                logger.warning(f"Gmail batch label sync skipped/failed ({action}): {e}")

            for e in rows:
                if action == "archive":
                    e.is_archived = True
                elif action == "unarchive":
                    e.is_archived = False
                elif action == "mark_read":
                    e.is_unread = False
                elif action == "mark_unread":
                    e.is_unread = True
                elif action == "star":
                    e.is_starred = True
                elif action == "unstar":
                    e.is_starred = False
            await self.db.flush()
            return {"status": "success", "action": action, "affected_count": len(rows)}

        updated = 0
        for eid in clean_ids:
            try:
                if action == "delete":
                    await self.delete_email(user, eid, permanent=False)
                elif action == "categorize" and category:
                    await self.update_email(user, eid, category=category)
                elif action == "reprioritize" and priority:
                    await self.update_email(user, eid, priority=priority)
                else:
                    continue
                updated += 1
            except HTTPException:
                continue
        return {"status": "success", "action": action, "affected_count": updated}

    # ------------------------------------------------------------------
    # Calendar (Persistent DB + Two-way Google Calendar API Sync)
    # ------------------------------------------------------------------
    async def _get_calendar_client(self, user: User) -> Optional[GoogleCalendarClient]:
        accounts = await self.account_repo.get_by_user_id(user.id)
        if not accounts:
            return None
        account = accounts[0]
        token = await ensure_fresh_access_token(account, self.db)
        return GoogleCalendarClient(
            access_token=token,
            refresh_token=account.refresh_token,
            on_refresh_token=make_token_refresher(account, self.db),
        )

    _calendar_last_sync: Dict[str, float] = {}

    def _serialize_event(self, rec: CalendarEventRecord) -> Dict[str, Any]:
        return {
            "id": rec.id,
            "google_event_id": rec.google_event_id,
            "title": rec.title,
            "description": rec.description,
            "start": rec.start_time,
            "end": rec.end_time,
            "location": rec.location,
            "hangoutLink": rec.hangout_link,
            "attendees": rec.attendees or [],
            "status": rec.status,
            "htmlLink": rec.html_link,
            "source": rec.source,
        }

    def _apply_remote_event(self, rec: CalendarEventRecord, item: Dict[str, Any]) -> None:
        rec.title = item.get("title") or rec.title or "Untitled Meeting"
        rec.description = item.get("description") or ""
        rec.start_time = item.get("start") or rec.start_time
        rec.end_time = item.get("end") or rec.end_time
        rec.location = item.get("location") or ""
        rec.hangout_link = item.get("hangoutLink") or ""
        rec.attendees = item.get("attendees") or []
        rec.status = item.get("status") or "confirmed"
        rec.html_link = item.get("htmlLink") or ""
        rec.source = "google"

    async def list_calendar_events(
        self,
        user: User,
        days_ahead: int = 90,
        refresh_from_google: bool = False,
    ) -> List[Dict[str, Any]]:
        if refresh_from_google:
            import time
            last = self._calendar_last_sync.get(user.id, 0.0)
            if time.monotonic() - last >= 8.0:
                try:
                    await self.sync_calendar_events(user, days_ahead=days_ahead)
                except Exception as exc:
                    logger.debug(f"Auto calendar refresh skipped for {user.id}: {exc}")

        stmt = (
            select(CalendarEventRecord)
            .where(CalendarEventRecord.user_id == user.id)
            .order_by(CalendarEventRecord.start_time.asc())
        )
        records = list((await self.db.execute(stmt)).scalars().all())
        return [self._serialize_event(r) for r in records]

    async def sync_calendar_events(self, user: User, days_ahead: int = 90) -> Dict[str, Any]:
        import time
        client = await self._get_calendar_client(user)
        if not client:
            raise HTTPException(status_code=400, detail="No Google account connected. Connect Gmail/Calendar first.")

        if client.is_mock():
            events = await self.list_calendar_events(user, days_ahead, refresh_from_google=False)
            self._calendar_last_sync[user.id] = time.monotonic()
            return {"status": "success", "synced_count": len(events), "events": events}

        effective_days = max(days_ahead, 120)
        now = datetime.now(timezone.utc)
        time_min = now - timedelta(days=45)
        time_max = now + timedelta(days=effective_days)
        try:
            remote_events = await client.list_events(
                time_min=time_min,
                time_max=time_max,
                max_results=250,
            )
        except GoogleCalendarAPIError as exc:
            if exc.reason == "SERVICE_DISABLED" or "has not been used in project" in exc.message:
                hint = (
                    f"Google Calendar API is not enabled in your Google Cloud project. "
                    f"Enable it here and retry: {exc.activation_url}"
                    if exc.activation_url
                    else "Google Calendar API is disabled in your Google Cloud project. Enable calendar-json.googleapis.com in Google Cloud Console."
                )
                raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=hint)
            if exc.status_code in (401, 403):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Google Calendar permission not granted or expired. Reconnect your Google account with Calendar access.",
                )
            logger.warning(f"Google Calendar API error {exc.status_code} ({exc.reason}) for user {user.id}")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Google Calendar returned an error. Please try again later.",
            )
        except httpx.HTTPError as exc:
            logger.warning(f"Could not reach Google Calendar API ({type(exc).__name__})")
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail="Failed to reach Google Calendar. Please try again later.",
            )

        # Load all existing user calendar records once for safe dedup + reconciliation
        all_local_stmt = select(CalendarEventRecord).where(CalendarEventRecord.user_id == user.id)
        local_records = list((await self.db.execute(all_local_stmt)).scalars().all())
        by_gid: Dict[str, CalendarEventRecord] = {}
        for rec in local_records:
            if rec.google_event_id:
                if rec.google_event_id in by_gid:
                    await self.db.delete(rec)
                else:
                    by_gid[rec.google_event_id] = rec

        seen_gids: set[str] = set()
        for item in remote_events:
            gid = item.get("id")
            if not gid:
                continue
            seen_gids.add(gid)
            existing = by_gid.get(gid)
            if existing:
                self._apply_remote_event(existing, item)
            else:
                rec = CalendarEventRecord(
                    user_id=user.id,
                    google_event_id=gid,
                    title=item.get("title", "Untitled Meeting"),
                    description=item.get("description", ""),
                    start_time=item.get("start", ""),
                    end_time=item.get("end", ""),
                    location=item.get("location", ""),
                    hangout_link=item.get("hangoutLink", ""),
                    attendees=item.get("attendees", []),
                    status=item.get("status", "confirmed"),
                    html_link=item.get("htmlLink", ""),
                    source="google",
                )
                self.db.add(rec)
                by_gid[gid] = rec

        # Reconcile previously synced Google events missing from the window (edited far into future/past OR deleted in Google Calendar)
        for gid, rec in list(by_gid.items()):
            if gid in seen_gids or rec.source != "google":
                continue
            try:
                single = await client.get_event(gid)
                if single is None or single.get("status") == "cancelled":
                    await self.db.delete(rec)
                else:
                    self._apply_remote_event(rec, single)
            except Exception as exc:
                logger.debug(f"Could not reconcile calendar event {gid}: {exc}")

        await self.db.flush()
        self._calendar_last_sync[user.id] = time.monotonic()
        events = await self.list_calendar_events(user, effective_days, refresh_from_google=False)
        return {"status": "success", "synced_count": len(events), "events": events}

    async def create_calendar_event(
        self,
        user: User,
        title: str,
        start_time: str,
        end_time: str,
        description: str = "",
        location: str = "",
        attendees: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        client = await self._get_calendar_client(user)
        google_event_id = None
        hangout_link = ""
        html_link = ""
        source = "local"

        sync_warning: Optional[str] = None
        if client and not client.is_mock():
            try:
                created = await client.create_event(
                    summary=title,
                    start_time=start_time,
                    end_time=end_time,
                    description=description,
                    location=location,
                    attendees=attendees,
                )
                google_event_id = created.get("id")
                hangout_link = created.get("hangoutLink", "")
                html_link = created.get("htmlLink", "")
                source = "google"
            except (GoogleCalendarAPIError, httpx.HTTPError) as exc:
                logger.warning(f"Google Calendar create failed, saving locally: {exc}")
                sync_warning = str(exc)

        rec = CalendarEventRecord(
            user_id=user.id,
            google_event_id=google_event_id,
            title=title,
            description=description,
            start_time=start_time,
            end_time=end_time,
            location=location,
            hangout_link=hangout_link,
            attendees=attendees or [],
            status="confirmed",
            html_link=html_link,
            source=source,
        )
        self.db.add(rec)
        await self.db.flush()
        await self.db.refresh(rec)
        self._calendar_last_sync.pop(user.id, None)
        serialized = self._serialize_event(rec)
        if sync_warning:
            serialized["sync_warning"] = sync_warning
        return serialized

    async def update_calendar_event(
        self,
        user: User,
        event_id: str,
        patch: Dict[str, Any],
    ) -> Dict[str, Any]:
        stmt = select(CalendarEventRecord).where(
            CalendarEventRecord.id == event_id,
            CalendarEventRecord.user_id == user.id,
        )
        rec = (await self.db.execute(stmt)).scalar_one_or_none()
        if not rec:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Calendar event not found.")

        if rec.google_event_id and rec.source == "google":
            client = await self._get_calendar_client(user)
            if client and not client.is_mock():
                try:
                    await client.update_event(
                        event_id=rec.google_event_id,
                        summary=patch.get("title"),
                        start_time=patch.get("start_time"),
                        end_time=patch.get("end_time"),
                        description=patch.get("description"),
                        location=patch.get("location"),
                        attendees=patch.get("attendees"),
                    )
                except (GoogleCalendarAPIError, httpx.HTTPError) as exc:
                    logger.warning(f"Remote calendar update warning: {exc}")

        if patch.get("title") is not None:
            rec.title = patch["title"]
        if patch.get("description") is not None:
            rec.description = patch["description"]
        if patch.get("start_time") is not None:
            rec.start_time = patch["start_time"]
        if patch.get("end_time") is not None:
            rec.end_time = patch["end_time"]
        if patch.get("location") is not None:
            rec.location = patch["location"]
        if patch.get("attendees") is not None:
            rec.attendees = patch["attendees"]

        await self.db.flush()
        await self.db.refresh(rec)
        self._calendar_last_sync.pop(user.id, None)
        return self._serialize_event(rec)

    async def delete_calendar_event(self, user: User, event_id: str) -> Dict[str, Any]:
        stmt = select(CalendarEventRecord).where(
            CalendarEventRecord.id == event_id,
            CalendarEventRecord.user_id == user.id,
        )
        rec = (await self.db.execute(stmt)).scalar_one_or_none()
        if not rec:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Calendar event not found.")

        if rec.google_event_id and rec.source == "google":
            client = await self._get_calendar_client(user)
            if client and not client.is_mock():
                try:
                    await client.delete_event(rec.google_event_id)
                except Exception as e:
                    logger.warning(f"Remote calendar delete warning: {e}")

        await self.db.delete(rec)
        await self.db.flush()
        self._calendar_last_sync.pop(user.id, None)
        return {"status": "deleted", "id": event_id}

    # ------------------------------------------------------------------
    # Automation Rules & VIP Contacts
    # ------------------------------------------------------------------
    def _serialize_rule(self, r: EmailRule) -> Dict[str, Any]:
        return {
            "id": r.id,
            "name": r.name,
            "match_field": r.match_field,
            "match_value": r.match_value,
            "action_category": r.action_category,
            "action_priority": r.action_priority,
            "action_archive": r.action_archive,
            "action_star": r.action_star,
            "action_mark_read": r.action_mark_read,
            "is_active": r.is_active,
            "matches_count": r.matches_count,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }

    async def list_rules(self, user: User) -> List[Dict[str, Any]]:
        stmt = select(EmailRule).where(EmailRule.user_id == user.id).order_by(desc(EmailRule.created_at))
        rows = list((await self.db.execute(stmt)).scalars().all())
        return [self._serialize_rule(r) for r in rows]

    async def create_rule(self, user: User, data: Dict[str, Any]) -> Dict[str, Any]:
        rule = EmailRule(
            user_id=user.id,
            name=data["name"],
            match_field=data.get("match_field", "sender"),
            match_value=data["match_value"].strip(),
            action_category=data.get("action_category") or None,
            action_priority=data.get("action_priority") or None,
            action_archive=bool(data.get("action_archive", False)),
            action_star=bool(data.get("action_star", False)),
            action_mark_read=bool(data.get("action_mark_read", False)),
            is_active=bool(data.get("is_active", True)),
        )
        self.db.add(rule)
        await self.db.flush()
        await self.db.refresh(rule)
        return self._serialize_rule(rule)

    async def update_rule(self, user: User, rule_id: str, patch: Dict[str, Any]) -> Dict[str, Any]:
        stmt = select(EmailRule).where(EmailRule.id == rule_id, EmailRule.user_id == user.id)
        rule = (await self.db.execute(stmt)).scalar_one_or_none()
        if not rule:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found.")
        for k in ("name", "match_field", "match_value", "action_category", "action_priority", "action_archive", "action_star", "action_mark_read", "is_active"):
            if k in patch:
                setattr(rule, k, patch[k])
        await self.db.flush()
        await self.db.refresh(rule)
        return self._serialize_rule(rule)

    async def delete_rule(self, user: User, rule_id: str) -> Dict[str, Any]:
        stmt = select(EmailRule).where(EmailRule.id == rule_id, EmailRule.user_id == user.id)
        rule = (await self.db.execute(stmt)).scalar_one_or_none()
        if not rule:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rule not found.")
        await self.db.delete(rule)
        await self.db.flush()
        return {"status": "deleted", "id": rule_id}

    def _rule_matches_email(self, rule: EmailRule, email_obj: Email) -> bool:
        val = (rule.match_value or "").lower().strip()
        if not val:
            return False
        field = (rule.match_field or "sender").lower()
        if field == "sender":
            hay = f"{email_obj.sender_name or ''} {email_obj.sender_email or ''}".lower()
        elif field == "domain":
            domain = (email_obj.sender_email or "").split("@")[-1].lower()
            hay = domain
        elif field == "subject":
            hay = (email_obj.subject or "").lower()
        else:
            hay = f"{email_obj.subject or ''} {email_obj.body_text or ''}".lower()
        return val in hay

    async def apply_rules_to_email(self, user: User, email_obj: Email, rules: Optional[List[EmailRule]] = None) -> bool:
        if rules is None:
            stmt = select(EmailRule).where(EmailRule.user_id == user.id, EmailRule.is_active == True)
            rules = list((await self.db.execute(stmt)).scalars().all())

        # Check VIP contact priority elevation
        vip_stmt = select(VipContact).where(
            VipContact.user_id == user.id,
            VipContact.email == (email_obj.sender_email or "").lower(),
        )
        vip = (await self.db.execute(vip_stmt)).scalar_one_or_none()
        matched_any = False

        if vip:
            email_obj.priority = vip.auto_priority or "high"
            email_obj.priority_reason = f"VIP Sender ({vip.name or vip.email}): {email_obj.priority_reason}".strip()
            matched_any = True

        for r in rules:
            if not r.is_active:
                continue
            if self._rule_matches_email(r, email_obj):
                r.matches_count = (r.matches_count or 0) + 1
                patch: Dict[str, Any] = {}
                if r.action_category:
                    patch["category"] = r.action_category
                if r.action_priority:
                    patch["priority"] = r.action_priority
                    patch["priority_reason"] = f"Matched rule '{r.name}'"
                if r.action_archive:
                    patch["is_archived"] = True
                if r.action_star:
                    patch["is_starred"] = True
                if r.action_mark_read:
                    patch["is_unread"] = False
                if patch:
                    await self.update_email(user, email_obj.id, **patch)
                matched_any = True

        await self.db.flush()
        return matched_any

    async def run_all_rules(self, user: User) -> Dict[str, Any]:
        rule_stmt = select(EmailRule).where(EmailRule.user_id == user.id, EmailRule.is_active == True)
        rules = list((await self.db.execute(rule_stmt)).scalars().all())
        email_stmt = select(Email).where(Email.user_id == user.id)
        emails = list((await self.db.execute(email_stmt)).scalars().all())
        affected = 0
        for e in emails:
            if await self.apply_rules_to_email(user, e, rules=rules):
                affected += 1
        return {"status": "completed", "rules_evaluated": len(rules), "emails_matched": affected}

    async def list_contacts_directory(self, user: User) -> List[Dict[str, Any]]:
        email_stmt = select(Email).where(Email.user_id == user.id).order_by(desc(Email.received_at))
        emails = list((await self.db.execute(email_stmt)).scalars().all())

        vip_stmt = select(VipContact).where(VipContact.user_id == user.id)
        vips = {v.email.lower(): v for v in (await self.db.execute(vip_stmt)).scalars().all()}

        directory: Dict[str, Dict[str, Any]] = {}
        for e in emails:
            addr = (e.sender_email or "").lower().strip()
            if not addr:
                continue
            if addr not in directory:
                vip = vips.get(addr)
                directory[addr] = {
                    "email": addr,
                    "name": e.sender_name or addr.split("@")[0],
                    "email_count": 0,
                    "unread_count": 0,
                    "critical_count": 0,
                    "last_received_at": e.received_at.isoformat() if e.received_at else None,
                    "is_vip": bool(vip),
                    "vip_priority": vip.auto_priority if vip else "high",
                    "notes": vip.notes if vip else "",
                }
            entry = directory[addr]
            entry["email_count"] += 1
            if e.is_unread:
                entry["unread_count"] += 1
            if e.priority in ("critical", "high"):
                entry["critical_count"] += 1

        # Include VIP contacts that may not have emails currently in DB
        for addr, vip in vips.items():
            if addr not in directory:
                directory[addr] = {
                    "email": addr,
                    "name": vip.name or addr.split("@")[0],
                    "email_count": 0,
                    "unread_count": 0,
                    "critical_count": 0,
                    "last_received_at": None,
                    "is_vip": True,
                    "vip_priority": vip.auto_priority,
                    "notes": vip.notes,
                }

        return sorted(directory.values(), key=lambda x: (not x["is_vip"], -x["email_count"]))

    async def upsert_vip_contact(
        self,
        user: User,
        email: str,
        name: str = "",
        notes: str = "",
        auto_priority: str = "high",
    ) -> Dict[str, Any]:
        addr = email.lower().strip()
        stmt = select(VipContact).where(VipContact.user_id == user.id, VipContact.email == addr)
        vip = (await self.db.execute(stmt)).scalar_one_or_none()
        if vip:
            vip.name = name or vip.name
            vip.notes = notes
            vip.auto_priority = auto_priority
        else:
            vip = VipContact(user_id=user.id, email=addr, name=name, notes=notes, auto_priority=auto_priority)
            self.db.add(vip)
        await self.db.flush()
        return {"status": "saved", "email": addr, "is_vip": True, "auto_priority": auto_priority}

    async def remove_vip_contact(self, user: User, email: str) -> Dict[str, Any]:
        addr = email.lower().strip()
        stmt = select(VipContact).where(VipContact.user_id == user.id, VipContact.email == addr)
        vip = (await self.db.execute(stmt)).scalar_one_or_none()
        if vip:
            await self.db.delete(vip)
            await self.db.flush()
        return {"status": "removed", "email": addr, "is_vip": False}
