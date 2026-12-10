from typing import Optional
from urllib.parse import urlencode
from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession
from backend.app.api.deps import ip_rate_limit
from backend.app.core.config import settings
from backend.app.core.database import get_db
from backend.app.core.logging import logger
from backend.app.integrations.errors import GoogleOAuthError
from backend.app.integrations.google_oauth import google_oauth, STATE_TTL_SECONDS
from backend.app.repositories.account_repository import AccountRepository
from backend.app.schemas.auth import GoogleAuthUrlResponse, UserResponse
from backend.app.services.auth_service import AuthService, get_current_user, oauth2_scheme
from backend.app.models.user import User

router = APIRouter(prefix="/auth", tags=["Authentication"])

OAUTH_NONCE_COOKIE = "mailmind_oauth_nonce"
OAUTH_COOKIE_PATH = f"{settings.API_V1_STR}/auth"

# Error codes Google itself may send back that are safe to forward to the frontend.
_GOOGLE_ERROR_CODES = {"access_denied", "consent_required", "interaction_required", "login_required"}


class LoginCodeExchangeRequest(BaseModel):
    code: str = Field(..., min_length=10, max_length=128)


def _request_origin(request: Request, origin: Optional[str]) -> Optional[str]:
    req_origin = origin or request.headers.get("origin")
    if not req_origin and request.headers.get("referer"):
        parts = request.headers["referer"].split("/")
        if len(parts) >= 3:
            req_origin = f"{parts[0]}//{parts[2]}"
    return req_origin


def _is_https_request(request: Request) -> bool:
    proto = request.headers.get("x-forwarded-proto", "").split(",")[0].strip().lower()
    if proto:
        return proto == "https"
    return request.url.scheme == "https"


def _use_secure_cookie(request: Request) -> bool:
    if _is_https_request(request):
        return True
    if settings.is_development:
        return False
    return (request.url.hostname or "") not in {"localhost", "127.0.0.1", "test"}


def _frontend_redirect(base: str, **params: str) -> RedirectResponse:
    response = RedirectResponse(url=f"{base}/?{urlencode(params)}", status_code=302)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@router.get("/google/start", summary="Start Google sign-in (browser navigation)")
def start_google_login(
    request: Request,
    origin: Optional[str] = Query(None, max_length=200, description="Frontend origin to return to"),
):
    """The browser navigates here (not fetch). It stores a random nonce in an HttpOnly cookie
    and redirects to Google. The callback only accepts a state whose nonce matches that cookie,
    which stops an attacker from logging a victim into the attacker's account (login CSRF).
    """
    url, _state, nonce = google_oauth.get_authorization_url(redirect_origin=_request_origin(request, origin))
    response = RedirectResponse(url=url, status_code=302)
    secure_cookie = _use_secure_cookie(request)
    response.set_cookie(
        key=OAUTH_NONCE_COOKIE,
        value=nonce,
        max_age=STATE_TTL_SECONDS,
        httponly=True,
        secure=secure_cookie,
        samesite="lax",
        path=OAUTH_COOKIE_PATH,
    )
    response.headers["Cache-Control"] = "no-store"
    return response


@router.get("/google", response_model=GoogleAuthUrlResponse, summary="Get the sign-in start URL")
def get_google_auth_url(
    request: Request,
    origin: Optional[str] = Query(None, max_length=200, description="Frontend origin URL to redirect back to"),
):
    """Kept for older clients. Returns the /auth/google/start URL; the browser must navigate
    to it so the anti-CSRF cookie gets set."""
    req_origin = _request_origin(request, origin)
    start_url = str(request.url_for("start_google_login"))
    if _is_https_request(request) and start_url.startswith("http://"):
        start_url = "https://" + start_url[len("http://"):]
    if req_origin:
        start_url = f"{start_url}?{urlencode({'origin': req_origin})}"
    return GoogleAuthUrlResponse(auth_url=start_url, state="")


@router.get("/callback", summary="Google OAuth Redirect Callback")
async def google_callback(
    request: Request,
    code: Optional[str] = Query(None, max_length=2048, description="Authorization code from Google"),
    error: Optional[str] = Query(None, max_length=200, description="Error reported by Google"),
    state: Optional[str] = Query(None, max_length=2048, description="CSRF state parameter"),
    db: AsyncSession = Depends(get_db),
):
    frontend_base = google_oauth.redirect_origin_from_state(state)
    cookie_nonce = request.cookies.get(OAUTH_NONCE_COOKIE)

    secure_cookie = _use_secure_cookie(request)

    def finish(**params: str) -> RedirectResponse:
        response = _frontend_redirect(frontend_base, **params)
        response.delete_cookie(
            OAUTH_NONCE_COOKIE,
            path=OAUTH_COOKIE_PATH,
            secure=secure_cookie,
            httponly=True,
            samesite="lax",
        )
        return response

    if error:
        logger.warning(f"Google OAuth returned error query param: {error[:64]}")
        return finish(auth_error=error if error in _GOOGLE_ERROR_CODES else "login_failed")
    if not code:
        return finish(auth_error="missing_code")

    try:
        google_oauth.verify_state(state, cookie_nonce)
        result = await AuthService(db).handle_google_callback(code)
        await db.commit()
        return finish(login_code=result["login_code"])
    except GoogleOAuthError as exc:
        await db.rollback()
        logger.warning(f"Google sign-in rejected: {exc.code} ({exc.log_detail})")
        return finish(auth_error=exc.code)
    except Exception as exc:
        await db.rollback()
        logger.error(f"Google sign-in failed unexpectedly ({type(exc).__name__})", exc_info=True)
        return finish(auth_error="login_failed")


@router.post(
    "/exchange",
    summary="Exchange a single-use login code for a session token",
    dependencies=[Depends(ip_rate_limit("auth_exchange", limit=20, window_seconds=60))],
)
async def exchange_login_code(payload: LoginCodeExchangeRequest, db: AsyncSession = Depends(get_db)):
    return await AuthService(db).exchange_login_code(payload.code)


@router.get("/me", response_model=UserResponse, summary="Get Current Authenticated User")
async def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.get("/accounts", summary="Get Connected Google Accounts & Scopes")
async def list_connected_accounts(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    repo = AccountRepository(db)
    accounts = await repo.get_by_user_id(current_user.id)
    return [
        {
            "id": a.id,
            "account_email": a.account_email,
            "provider": a.provider,
            "scopes": (a.scopes or "").split(),
            "last_synced_at": a.last_synced_at.isoformat() if a.last_synced_at else None,
        }
        for a in accounts
    ]


@router.post("/logout", summary="Logout Current User")
async def logout(
    current_user: User = Depends(get_current_user),
    token: Optional[str] = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
):
    """Revokes this session token server-side, so it stops working immediately."""
    if token:
        await AuthService(db).revoke_session(token)
    return {"message": "Successfully logged out", "user_id": current_user.id}
