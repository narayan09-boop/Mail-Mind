from datetime import datetime, timezone, timedelta
import random
from typing import Dict, Any, List, Optional, Callable, Awaitable
import httpx
from backend.app.core.config import settings
from backend.app.core.logging import logger
from backend.app.integrations.errors import GoogleReconnectRequired

CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3/calendars/primary/events"


class GoogleCalendarAPIError(Exception):
    """Structured error raised when Google Calendar REST API rejects a request."""

    def __init__(
        self,
        status_code: int,
        message: str,
        reason: str = "",
        activation_url: str = "",
    ):
        super().__init__(message)
        self.status_code = status_code
        self.message = message
        self.reason = reason
        self.activation_url = activation_url


def _parse_google_error(resp: httpx.Response) -> GoogleCalendarAPIError:
    status_code = resp.status_code
    message = f"Google Calendar API error ({status_code})"
    reason = ""
    activation_url = ""
    try:
        data = resp.json()
        err = data.get("error", {}) if isinstance(data, dict) else {}
        if err.get("message"):
            message = str(err["message"])
        for entry in err.get("errors", []) or []:
            if isinstance(entry, dict) and entry.get("reason") and not reason:
                reason = str(entry["reason"])
        for detail in err.get("details", []) or []:
            if isinstance(detail, dict):
                if detail.get("reason"):
                    reason = str(detail["reason"])
                meta = detail.get("metadata") or {}
                if meta.get("activationUrl"):
                    activation_url = str(meta["activationUrl"])
    except Exception:
        if resp.text:
            message = resp.text[:300]
    return GoogleCalendarAPIError(
        status_code=status_code,
        message=message,
        reason=reason,
        activation_url=activation_url,
    )


class GoogleCalendarClient:
    """Google Calendar REST API client with OAuth authentication, auto-refresh, and full CRUD."""

    def __init__(
        self,
        access_token: str,
        refresh_token: Optional[str] = None,
        on_refresh_token: Optional[Callable[[], Awaitable[Optional[str]]]] = None,
    ):
        # An empty or unreadable token must never silently turn into demo mode.
        if not access_token:
            raise GoogleReconnectRequired()
        if access_token.startswith("mock_") and not settings.demo_mode_enabled:
            raise GoogleReconnectRequired()
        self.access_token = access_token
        self.refresh_token = refresh_token
        self.on_refresh_token = on_refresh_token

    def is_mock(self) -> bool:
        """True only for explicit demo accounts, and only when demo mode is enabled."""
        return settings.demo_mode_enabled and self.access_token.startswith("mock_")

    def _headers(self) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {self.access_token}",
            "Content-Type": "application/json",
        }

    async def _request(
        self,
        method: str,
        url: str,
        params: Optional[Dict[str, Any]] = None,
        json_data: Optional[Dict[str, Any]] = None,
    ) -> httpx.Response:
        refreshed_once = False
        for _ in range(2):
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.request(method, url, headers=self._headers(), params=params, json=json_data)
            if resp.status_code == 401 and not refreshed_once and self.on_refresh_token:
                refreshed_once = True
                new_tok = await self.on_refresh_token()
                if new_tok:
                    self.access_token = new_tok
                    continue
            return resp
        return resp  # pragma: no cover

    async def list_events(
        self,
        time_min: Optional[datetime] = None,
        time_max: Optional[datetime] = None,
        max_results: int = 250,
    ) -> List[Dict[str, Any]]:
        """Retrieves calendar events from Google Calendar API across the full time window."""
        if self.is_mock():
            return []

        params: Dict[str, Any] = {
            "maxResults": min(max_results, 250),
            "singleEvents": "true",
            "orderBy": "startTime",
        }
        params["timeMin"] = (time_min or (datetime.now(timezone.utc) - timedelta(days=7))).isoformat()
        if time_max:
            params["timeMax"] = time_max.isoformat()

        formatted: List[Dict[str, Any]] = []
        page_token: Optional[str] = None
        for _ in range(4):
            req_params = {**params, **({"pageToken": page_token} if page_token else {})}
            resp = await self._request("GET", CALENDAR_API_BASE, params=req_params)
            if resp.status_code != 200:
                logger.warning(f"Google Calendar API responded with {resp.status_code}: {resp.text}")
                raise _parse_google_error(resp)
            data = resp.json()
            for item in data.get("items", []):
                formatted.append(self._format_event(item))
            page_token = data.get("nextPageToken")
            if not page_token:
                break
        return formatted

    async def get_event(self, event_id: str) -> Optional[Dict[str, Any]]:
        """Fetches a single Google Calendar event by ID (returns None if deleted/missing)."""
        if self.is_mock():
            return None
        resp = await self._request("GET", f"{CALENDAR_API_BASE}/{event_id}")
        if resp.status_code == 200:
            return self._format_event(resp.json())
        if resp.status_code in (404, 410):
            return None
        raise _parse_google_error(resp)

    @staticmethod
    def _event_time_obj(value: str) -> Dict[str, str]:
        """Support both YYYY-MM-DD all-day dates and ISO dateTime strings."""
        val = (value or "").strip()
        if len(val) == 10 and val[4] == "-" and val[7] == "-":
            return {"date": val}
        return {"dateTime": val}

    async def create_event(
        self,
        summary: str,
        start_time: str,
        end_time: str,
        description: str = "",
        location: str = "",
        attendees: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """Creates a new Google Calendar event."""
        if self.is_mock():
            return {
                "id": f"cal_evt_{random.randint(1000, 9999)}",
                "title": summary,
                "description": description,
                "start": start_time,
                "end": end_time,
                "location": location,
                "attendees": attendees or [],
                "status": "confirmed",
                "htmlLink": "",
            }

        payload: Dict[str, Any] = {
            "summary": summary,
            "description": description,
            "start": self._event_time_obj(start_time),
            "end": self._event_time_obj(end_time),
        }
        if location:
            payload["location"] = location
        if attendees:
            payload["attendees"] = [{"email": a} for a in attendees]

        resp = await self._request("POST", CALENDAR_API_BASE, json_data=payload)
        if resp.status_code in (200, 201):
            return self._format_event(resp.json())
        logger.error(f"Failed to create Google Calendar event: {resp.status_code} {resp.text}")
        raise _parse_google_error(resp)

    async def update_event(
        self,
        event_id: str,
        summary: Optional[str] = None,
        start_time: Optional[str] = None,
        end_time: Optional[str] = None,
        description: Optional[str] = None,
        location: Optional[str] = None,
        attendees: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """Updates an existing Google Calendar event."""
        if self.is_mock():
            return {"id": event_id, "title": summary, "start": start_time, "end": end_time, "attendees": attendees or []}

        payload: Dict[str, Any] = {}
        if summary is not None:
            payload["summary"] = summary
        if description is not None:
            payload["description"] = description
        if location is not None:
            payload["location"] = location
        if start_time is not None:
            payload["start"] = self._event_time_obj(start_time)
        if end_time is not None:
            payload["end"] = self._event_time_obj(end_time)
        if attendees is not None:
            payload["attendees"] = [{"email": a} for a in attendees]

        resp = await self._request("PATCH", f"{CALENDAR_API_BASE}/{event_id}", json_data=payload)
        if resp.status_code == 200:
            return self._format_event(resp.json())
        raise _parse_google_error(resp)

    async def delete_event(self, event_id: str) -> bool:
        """Deletes a Google Calendar event."""
        if self.is_mock():
            return True
        resp = await self._request("DELETE", f"{CALENDAR_API_BASE}/{event_id}")
        if resp.status_code in (200, 204, 404, 410):
            return True
        raise _parse_google_error(resp)

    def _format_event(self, item: Dict[str, Any]) -> Dict[str, Any]:
        start = item.get("start", {})
        end = item.get("end", {})
        start_dt = start.get("dateTime") or start.get("date") or ""
        end_dt = end.get("dateTime") or end.get("date") or ""
        entry_points = item.get("conferenceData", {}).get("entryPoints", [{}])
        hangout = item.get("hangoutLink") or (entry_points[0].get("uri", "") if entry_points else "")
        return {
            "id": item.get("id", ""),
            "title": item.get("summary", "Untitled Meeting"),
            "description": item.get("description", ""),
            "start": start_dt,
            "end": end_dt,
            "location": item.get("location", ""),
            "hangoutLink": hangout,
            "attendees": [a.get("email") for a in item.get("attendees", []) if a.get("email")],
            "status": item.get("status", "confirmed"),
            "htmlLink": item.get("htmlLink", ""),
        }
