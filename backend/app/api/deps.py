"""Shared request dependencies: simple in-memory rate limiting.

The limiter is per process (fine for the single Render instance). If the API is ever
scaled out to several instances, move the counters to Redis.
"""
import time
from collections import defaultdict, deque
from threading import Lock
from typing import Deque, Dict

from fastapi import Depends, HTTPException, Request, status

from backend.app.core.config import settings
from backend.app.models.user import User
from backend.app.services.auth_service import get_current_user


class RateLimiter:
    def __init__(self) -> None:
        self._hits: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def check(self, key: str, limit: int, window_seconds: int) -> None:
        if not settings.RATE_LIMIT_ENABLED:
            return
        now = time.monotonic()
        with self._lock:
            hits = self._hits[key]
            while hits and hits[0] <= now - window_seconds:
                hits.popleft()
            if len(hits) >= limit:
                retry_after = max(1, int(window_seconds - (now - hits[0])))
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail="Too many requests. Please wait a moment and try again.",
                    headers={"Retry-After": str(retry_after)},
                )
            hits.append(now)
            # Keep memory bounded if many distinct keys appear.
            if len(self._hits) > 50_000:
                for stale in [k for k, v in self._hits.items() if not v][:10_000]:
                    self._hits.pop(stale, None)

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


limiter = RateLimiter()


def user_rate_limit(name: str, limit: int, window_seconds: int = 60):
    """Dependency: at most `limit` calls per `window_seconds` for each signed-in user."""

    async def _dependency(current_user: User = Depends(get_current_user)) -> User:
        limiter.check(f"{name}:user:{current_user.id}", limit, window_seconds)
        return current_user

    return _dependency


def client_ip(request: Request) -> str:
    # Render and Vercel put the real client first in X-Forwarded-For.
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    return request.client.host if request.client else "unknown"


def ip_rate_limit(name: str, limit: int, window_seconds: int = 60):
    """Dependency: at most `limit` calls per `window_seconds` for each client IP (no login needed)."""

    async def _dependency(request: Request) -> None:
        limiter.check(f"{name}:ip:{client_ip(request)}", limit, window_seconds)

    return _dependency


# Budgets for the expensive endpoints (AI calls, Gmail sync, sending mail).
AI_LIMIT = user_rate_limit("ai", limit=20, window_seconds=60)
SYNC_LIMIT = user_rate_limit("sync", limit=6, window_seconds=60)
SEND_LIMIT = user_rate_limit("send", limit=10, window_seconds=60)
