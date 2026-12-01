import asyncio
from typing import Dict, Any, List
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.core.logging import logger
from backend.app.integrations.gmail_client import GmailClient
from backend.app.integrations.google_credentials import ensure_fresh_access_token, make_token_refresher
from backend.app.utils.email_parser import parse_gmail_message
from backend.app.repositories.account_repository import AccountRepository
from backend.app.repositories.email_repository import EmailRepository
from backend.app.repositories.task_repository import TaskRepository
from backend.app.agents.email_intelligence_graph import email_intelligence_graph
from backend.app.models.log import AIProcessingLog
from backend.app.models.user import User
from backend.app.models.workspace import EmailRule
from backend.app.schemas.task import TaskCreate
from backend.app.services.workspace_service import WorkspaceService
from sqlalchemy import select


class EmailSyncService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.account_repo = AccountRepository(db)
        self.email_repo = EmailRepository(db)
        self.task_repo = TaskRepository(db)

    async def sync_emails_for_account(
        self,
        account_id: str,
        user_id: str,
        max_emails: int = 50,
        full_sync: bool = False,
        query: str | None = None,
    ) -> Dict[str, Any]:
        """Synchronizes recent emails from Gmail account, runs concurrent AI pipeline, and persists tasks."""
        account = await self.account_repo.get_by_id(account_id)
        if not account or account.user_id != user_id:
            raise ValueError("Connected account not found or access unauthorized.")

        fresh_token = await ensure_fresh_access_token(account, self.db)
        client = GmailClient(
            access_token=fresh_token,
            refresh_token=account.refresh_token,
            on_refresh_token=make_token_refresher(account, self.db),
        )

        synced_count = 0
        new_count = 0
        new_history_id = account.last_history_id

        # 1. Fetch message list from Gmail
        try:
            msg_list_resp = await client.list_messages(max_results=max_emails, query=query)
            messages = msg_list_resp.get("messages", [])
        except Exception as e:
            logger.error(f"Failed to fetch Gmail message list for account {account_id}: {e}")
            await self.account_repo.update_sync_state(
                account_id=account_id,
                status="failed",
                error_message=str(e),
            )
            raise e

        # 2. Filter messages needing download & fetch concurrently
        to_fetch: List[str] = []
        for item in messages:
            msg_id = item.get("id")
            if not msg_id:
                continue
            existing = await self.email_repo.get_by_gmail_id(msg_id, user_id=user_id)
            if existing and not full_sync and existing.ai_processed:
                continue
            to_fetch.append(msg_id)

        fetch_sem = asyncio.Semaphore(8)

        async def _fetch_msg(mid: str):
            async with fetch_sem:
                try:
                    raw_message = await client.get_message(mid)
                    return mid, raw_message, None
                except Exception as exc:
                    return mid, None, exc

        fetched_results = await asyncio.gather(*[_fetch_msg(mid) for mid in to_fetch])

        # 3. Persist emails sequentially in DB session, collect those needing AI analysis
        to_analyze: List[tuple] = []
        for mid, raw_message, fetch_err in fetched_results:
            if fetch_err or not raw_message:
                logger.error(f"Error fetching email message {mid}: {fetch_err}")
                continue
            try:
                parsed = parse_gmail_message(raw_message)
                new_history_id = raw_message.get("historyId", new_history_id)

                thread = await self.email_repo.get_or_create_thread(
                    user_id=user_id,
                    gmail_thread_id=parsed["gmail_thread_id"],
                    subject=parsed["subject"],
                    snippet=parsed["snippet"],
                    last_message_at=parsed["received_at"],
                    is_unread=parsed["is_unread"],
                )

                email_obj, is_new = await self.email_repo.save_email(
                    user_id=user_id,
                    thread_id=thread.id,
                    parsed_data=parsed,
                )

                synced_count += 1
                if is_new:
                    new_count += 1

                if not email_obj.ai_processed or full_sync:
                    to_analyze.append((email_obj, {
                        "email_id": email_obj.id,
                        "sender": f"{email_obj.sender_name} <{email_obj.sender_email}>",
                        "subject": email_obj.subject,
                        "body_text": email_obj.body_text,
                        "date_str": email_obj.received_at.isoformat(),
                        "category": None,
                        "priority": None,
                        "priority_reason": None,
                        "summary": None,
                        "key_information": [],
                        "tasks": [],
                        "entities": {},
                        "requires_response": False,
                        "metrics": {},
                        "error": None,
                        "is_validated": False,
                    }))
            except Exception as item_err:
                logger.error(f"Error persisting email message {mid}: {item_err}")

        # 4. Run AI intelligence graph with bounded concurrency
        ai_sem = asyncio.Semaphore(5)

        async def _run_ai(email_obj, state_input):
            async with ai_sem:
                try:
                    res = await email_intelligence_graph.ainvoke(state_input)
                    return email_obj, res, None
                except Exception as exc:
                    return email_obj, None, exc

        ai_results = await asyncio.gather(*[_run_ai(eo, st) for eo, st in to_analyze])

        for email_obj, graph_result, ai_err in ai_results:
            if ai_err or not graph_result:
                logger.error(f"Error analyzing email {email_obj.id}: {ai_err}")
                continue
            await self.email_repo.update_ai_analysis(
                email_id=email_obj.id,
                category=graph_result.get("category", "Other"),
                priority=graph_result.get("priority", "medium"),
                priority_reason=graph_result.get("priority_reason", ""),
                summary=graph_result.get("summary", ""),
                key_info=graph_result.get("key_information", []),
                entities=graph_result.get("entities", {}),
            )

            for task_dict in graph_result.get("tasks", []):
                task_create = TaskCreate(
                    source_email_id=email_obj.id,
                    source_thread_id=email_obj.gmail_thread_id,
                    source_label=f"From {email_obj.sender_name or email_obj.sender_email}",
                    title=task_dict["title"],
                    description=task_dict.get("description", ""),
                    due_date_str=task_dict.get("due_date_description", ""),
                    priority=graph_result.get("priority", "medium"),
                    is_inferred_due=task_dict.get("is_inferred", False),
                    confidence_score=task_dict.get("confidence", 0.9),
                )
                await self.task_repo.create(user_id=user_id, task_in=task_create)

            metrics = graph_result.get("metrics", {})
            log_entry = AIProcessingLog(
                email_id=email_obj.id,
                stage="pipeline",
                model_used=metrics.get("model_used", "gemini-2.5-flash"),
                latency_ms=metrics.get("latency_ms", 0),
                input_tokens=metrics.get("input_tokens", 0),
                output_tokens=metrics.get("output_tokens", 0),
                is_success=graph_result.get("error") is None,
                error_message=graph_result.get("error"),
            )
            self.db.add(log_entry)

        # 4b. Apply active user EmailRules & VIP Contact elevation
        user_obj = await self.db.get(User, user_id)
        if user_obj and to_analyze:
            ws = WorkspaceService(self.db)
            rules = list((await self.db.execute(select(EmailRule).where(EmailRule.user_id == user_id, EmailRule.is_active == True))).scalars().all())
            for email_obj, _, _ in ai_results:
                await ws.apply_rules_to_email(user_obj, email_obj, rules=rules)

        # 5. Record sync state completion
        await self.account_repo.update_sync_state(
            account_id=account_id,
            last_history_id=new_history_id,
            synced_count=synced_count,
            status="completed",
        )

        return {
            "status": "success",
            "synced_count": synced_count,
            "new_emails_count": new_count,
            "last_history_id": new_history_id,
            "message": f"Successfully synced {synced_count} emails ({new_count} new).",
        }
