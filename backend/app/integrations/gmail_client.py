import asyncio
import base64
import random
from typing import Dict, Any, List, Optional, Callable, Awaitable
import httpx
from backend.app.core.logging import logger

GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me"


class GmailClient:
    """Production-grade Gmail API client supporting full read/modify/send/trash,
    rate limiting, exponential backoff, and automatic token refresh on 401.
    """

    def __init__(
        self,
        access_token: str,
        refresh_token: Optional[str] = None,
        on_refresh_token: Optional[Callable[[], Awaitable[Optional[str]]]] = None,
    ):
        self.access_token = access_token
        self.refresh_token = refresh_token
        self.on_refresh_token = on_refresh_token

    def is_mock(self) -> bool:
        return not self.access_token or self.access_token.startswith("mock_")

    def _headers(self) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }

    async def _execute_with_retry(
        self,
        method: str,
        endpoint: str,
        params: Optional[Dict[str, Any]] = None,
        json_data: Optional[Dict[str, Any]] = None,
        max_retries: int = 3,
    ) -> httpx.Response:
        """Executes HTTP request with exponential backoff and automatic 401 refresh."""
        url = f"{GMAIL_API_BASE}/{endpoint.lstrip('/')}"
        delay = 1.0
        refreshed_once = False

        for attempt in range(max_retries + 1):
            try:
                async with httpx.AsyncClient(timeout=20.0) as client:
                    resp = await client.request(
                        method=method,
                        url=url,
                        headers=self._headers(),
                        params=params,
                        json=json_data,
                    )

                if resp.status_code == 401 and not refreshed_once and self.on_refresh_token:
                    refreshed_once = True
                    new_token = await self.on_refresh_token()
                    if new_token:
                        self.access_token = new_token
                        continue

                if resp.status_code in (429, 500, 503):
                    if attempt == max_retries:
                        resp.raise_for_status()
                    jitter = random.uniform(0.1, 0.5)
                    await asyncio.sleep(delay + jitter)
                    delay *= 2
                    continue

                return resp
            except (httpx.ConnectError, httpx.TimeoutException) as exc:
                if attempt == max_retries:
                    raise exc
                await asyncio.sleep(delay)
                delay *= 2

        raise RuntimeError("Max retries exceeded in Gmail API call")

    async def list_messages(
        self,
        max_results: int = 50,
        page_token: Optional[str] = None,
        query: Optional[str] = None,
    ) -> Dict[str, Any]:
        """Lists message IDs from Gmail mailbox."""
        if self.is_mock():
            return self._get_mock_messages_list()

        params: Dict[str, Any] = {"maxResults": min(max_results, 100)}
        if page_token:
            params["pageToken"] = page_token
        if query:
            params["q"] = query

        resp = await self._execute_with_retry("GET", "messages", params=params)
        if resp.status_code == 200:
            return resp.json()
        resp.raise_for_status()
        return {}

    async def get_message(self, message_id: str, format_type: str = "full") -> Dict[str, Any]:
        """Fetches full email message details by message ID."""
        if self.is_mock():
            return self._get_mock_message(message_id)

        params = {"format": format_type}
        resp = await self._execute_with_retry("GET", f"messages/{message_id}", params=params)
        if resp.status_code == 200:
            return resp.json()
        resp.raise_for_status()
        return {}

    async def list_history(
        self,
        start_history_id: str,
        max_results: int = 100,
        page_token: Optional[str] = None,
    ) -> Dict[str, Any]:
        if self.is_mock():
            return {"history": [], "historyId": start_history_id}

        params: Dict[str, Any] = {
            "startHistoryId": start_history_id,
            "maxResults": max_results,
        }
        if page_token:
            params["pageToken"] = page_token

        resp = await self._execute_with_retry("GET", "history", params=params)
        if resp.status_code == 200:
            return resp.json()
        elif resp.status_code == 404:
            logger.info("Gmail startHistoryId expired, full sync required.")
            return {"historyId_expired": True}
        resp.raise_for_status()
        return {}

    async def modify_message(
        self,
        message_id: str,
        add_labels: Optional[List[str]] = None,
        remove_labels: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """Modifies Gmail labels (UNREAD, STARRED, INBOX, TRASH, etc.)."""
        if self.is_mock():
            return {"id": message_id, "labelIds": add_labels or []}

        body: Dict[str, Any] = {
            "addLabelIds": add_labels or [],
            "removeLabelIds": remove_labels or [],
        }
        resp = await self._execute_with_retry("POST", f"messages/{message_id}/modify", json_data=body)
        if resp.status_code == 200:
            return resp.json()
        resp.raise_for_status()
        return {}

    async def trash_message(self, message_id: str) -> Dict[str, Any]:
        if self.is_mock():
            return {"id": message_id, "labelIds": ["TRASH"]}
        resp = await self._execute_with_retry("POST", f"messages/{message_id}/trash")
        if resp.status_code == 200:
            return resp.json()
        resp.raise_for_status()
        return {}

    async def delete_message(self, message_id: str) -> bool:
        if self.is_mock():
            return True
        resp = await self._execute_with_retry("DELETE", f"messages/{message_id}")
        if resp.status_code in (200, 204):
            return True
        resp.raise_for_status()
        return False

    def _encode_raw_email(
        self,
        to: str,
        subject: str,
        body: str,
        cc: Optional[List[str]] = None,
        bcc: Optional[List[str]] = None,
    ) -> str:
        lines = [f"To: {to}"]
        if cc:
            lines.append(f"Cc: {', '.join(cc)}")
        if bcc:
            lines.append(f"Bcc: {', '.join(bcc)}")
        lines.extend([
            f"Subject: {subject}",
            "MIME-Version: 1.0",
            "Content-Type: text/plain; charset=utf-8",
            "",
            body,
        ])
        raw_message = "\r\n".join(lines)
        return base64.urlsafe_b64encode(raw_message.encode("utf-8")).decode("utf-8")

    async def create_draft(
        self,
        to: str,
        subject: str,
        body: str,
        thread_id: Optional[str] = None,
        cc: Optional[List[str]] = None,
        bcc: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """Creates a draft in the user's Gmail mailbox."""
        if self.is_mock():
            return {"id": f"draft_mock_{random.randint(1000, 9999)}", "message": {"threadId": thread_id or "thread_mock"}}

        encoded_message = self._encode_raw_email(to=to, subject=subject, body=body, cc=cc, bcc=bcc)
        draft_body: Dict[str, Any] = {"message": {"raw": encoded_message}}
        if thread_id:
            draft_body["message"]["threadId"] = thread_id

        resp = await self._execute_with_retry("POST", "drafts", json_data=draft_body)
        if resp.status_code in (200, 201):
            return resp.json()
        resp.raise_for_status()
        return {}

    async def send_message(
        self,
        to: str,
        subject: str,
        body: str,
        thread_id: Optional[str] = None,
        cc: Optional[List[str]] = None,
        bcc: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """Sends an email directly through the user's Gmail mailbox."""
        if self.is_mock():
            return {"id": f"sent_mock_{random.randint(1000, 9999)}", "threadId": thread_id or "thread_mock"}

        encoded_message = self._encode_raw_email(to=to, subject=subject, body=body, cc=cc, bcc=bcc)
        msg_body: Dict[str, Any] = {"raw": encoded_message}
        if thread_id:
            msg_body["threadId"] = thread_id

        resp = await self._execute_with_retry("POST", "messages/send", json_data=msg_body)
        if resp.status_code in (200, 201):
            return resp.json()
        resp.raise_for_status()
        return {}

    async def list_labels(self) -> List[Dict[str, Any]]:
        if self.is_mock():
            return [{"id": "INBOX", "name": "INBOX"}, {"id": "STARRED", "name": "STARRED"}]
        resp = await self._execute_with_retry("GET", "labels")
        if resp.status_code == 200:
            return resp.json().get("labels", [])
        resp.raise_for_status()
        return []

    async def create_label(self, name: str) -> Dict[str, Any]:
        """Creates a user Gmail label/folder."""
        if self.is_mock():
            return {"id": f"Label_{name}", "name": name}
        payload = {
            "name": name,
            "labelListVisibility": "labelShow",
            "messageListVisibility": "show",
        }
        resp = await self._execute_with_retry("POST", "labels", json_data=payload)
        if resp.status_code in (200, 201):
            return resp.json()
        resp.raise_for_status()
        return {}

    # ----------------------------------------------------
    # Fixtures for explicit Development / Demo Account only
    # ----------------------------------------------------
    def _get_mock_messages_list(self) -> Dict[str, Any]:
        return {
            "messages": [
                {"id": "msg_001", "threadId": "th_001"},
                {"id": "msg_002", "threadId": "th_002"},
                {"id": "msg_003", "threadId": "th_003"},
                {"id": "msg_004", "threadId": "th_004"},
                {"id": "msg_005", "threadId": "th_005"},
                {"id": "msg_006", "threadId": "th_006"},
            ],
            "resultSizeEstimate": 6,
            "nextPageToken": None,
        }

    def _get_mock_message(self, message_id: str) -> Dict[str, Any]:
        mock_inbox = {
            "msg_001": {
                "id": "msg_001",
                "threadId": "th_001",
                "historyId": "1001",
                "internalDate": "1729000800000",
                "labelIds": ["INBOX", "UNREAD"],
                "snippet": "Alex, we need your final sign-off on the Q4 paid acquisition budget by 2:00 PM today.",
                "headers": {
                    "Subject": "Urgent: Q4 Marketing Campaign Sign-off Needed",
                    "From": "Sarah Connor <sarah.connor@northstar.co>",
                    "To": "alex@northstar.co",
                    "Date": "Tue, 15 Oct 2026 09:30:00 -0400",
                },
                "body": (
                    "Alex,\n\n"
                    "We need your final sign-off on the Q4 paid acquisition budget ($145,000) by 2:00 PM today. "
                    "If we do not submit by 2:00 PM, Northstar will lose our booked production slot for November.\n\n"
                    "The spreadsheet is linked in the master drive. Please confirm approval directly on this thread.\n\n"
                    "Best,\nSarah Connor\nVP Marketing"
                ),
            },
            "msg_002": {
                "id": "msg_002",
                "threadId": "th_002",
                "historyId": "1002",
                "internalDate": "1728986400000",
                "labelIds": ["INBOX", "UNREAD"],
                "snippet": "Can we sync tomorrow at 10 AM to walk through the contract revisions before signing?",
                "headers": {
                    "Subject": "Contract Revisions Review - Acme Corp Partnership",
                    "From": "Marcus Brody <m.brody@acmecorp.com>",
                    "To": "alex@northstar.co",
                    "Date": "Mon, 14 Oct 2026 16:45:00 -0400",
                },
                "body": (
                    "Hi Alex,\n\n"
                    "Our legal counsel completed the review of section 4.2 regarding indemnity terms. "
                    "Can we sync tomorrow at 10:00 AM EDT for 30 minutes to finalize before Thursday's board vote?\n\n"
                    "Let me know if this slot works or suggest an alternative.\n\n"
                    "Regards,\nMarcus Brody\nGeneral Counsel, Acme Corp"
                ),
            },
            "msg_003": {
                "id": "msg_003",
                "threadId": "th_003",
                "historyId": "1003",
                "internalDate": "1728972000000",
                "labelIds": ["INBOX"],
                "snippet": "Your monthly statement for period ending Oct 10 is ready. Total due: $2,840.00.",
                "headers": {
                    "Subject": "AWS Cloud Invoice - Payment Due October 24",
                    "From": "Amazon Web Services <billing@amazon.com>",
                    "To": "alex@northstar.co",
                    "Date": "Mon, 14 Oct 2026 12:00:00 -0000",
                },
                "body": (
                    "Dear Customer,\n\n"
                    "Your AWS invoice for September 2026 is now available.\n"
                    "Account ID: 9842-1204-5511\n"
                    "Total Amount: $2,840.00 USD\n"
                    "Payment Due Date: October 24, 2026\n\n"
                    "Auto-pay will process on the due date unless updated in Billing Console."
                ),
            },
            "msg_004": {
                "id": "msg_004",
                "threadId": "th_004",
                "historyId": "1004",
                "internalDate": "1728957600000",
                "labelIds": ["INBOX"],
                "snippet": "We have 4 candidates shortlisted for the Senior Backend Engineer role. Resumes attached.",
                "headers": {
                    "Subject": "Candidate Shortlist: Senior Backend Engineer",
                    "From": "Elena Rostova <elena@talentforge.io>",
                    "To": "alex@northstar.co",
                    "Date": "Mon, 14 Oct 2026 08:00:00 -0400",
                },
                "body": (
                    "Hi Alex,\n\n"
                    "We screened 22 applicants and selected the top 4 candidates for your engineering team. "
                    "Please review their profiles by Wednesday evening so we can schedule technical screen rounds for next week.\n\n"
                    "Thanks,\nElena"
                ),
            },
            "msg_005": {
                "id": "msg_005",
                "threadId": "th_005",
                "historyId": "1005",
                "internalDate": "1728943200000",
                "labelIds": ["INBOX"],
                "snippet": "Don't miss our autumn summit on scaling AI in production with leading practitioners.",
                "headers": {
                    "Subject": "Invitation: AI Infrastructure Summit 2026",
                    "From": "TechSummit Network <events@techsummit.io>",
                    "To": "alex@northstar.co",
                    "Date": "Sun, 13 Oct 2026 14:00:00 -0400",
                },
                "body": (
                    "Join 2,000 engineering leaders at the annual AI Infrastructure Summit in San Francisco "
                    "or online. Early bird registration ends this Friday."
                ),
            },
            "msg_006": {
                "id": "msg_006",
                "threadId": "th_006",
                "historyId": "1006",
                "internalDate": "1728928800000",
                "labelIds": ["INBOX"],
                "snippet": "Quick dinner catchup next weekend? Let me know if Saturday works for you.",
                "headers": {
                    "Subject": "Catch up next weekend?",
                    "From": "David Zhang <david.zhang@gmail.com>",
                    "To": "alex@northstar.co",
                    "Date": "Sun, 13 Oct 2026 10:15:00 -0400",
                },
                "body": (
                    "Hey Alex,\n\n"
                    "Long time no see! Hope work at Northstar is going well. "
                    "Are you free for dinner next Saturday around 7 PM? Let me know!"
                ),
            },
        }

        raw = mock_inbox.get(message_id, mock_inbox["msg_001"])
        payload_headers = [{"name": k, "value": v} for k, v in raw["headers"].items()]
        encoded_body = base64.urlsafe_b64encode(raw["body"].encode("utf-8")).decode("utf-8")

        return {
            "id": raw["id"],
            "threadId": raw["threadId"],
            "historyId": raw["historyId"],
            "internalDate": raw["internalDate"],
            "labelIds": raw["labelIds"],
            "snippet": raw["snippet"],
            "payload": {
                "headers": payload_headers,
                "mimeType": "text/plain",
                "body": {
                    "size": len(raw["body"]),
                    "data": encoded_body,
                },
            },
        }
