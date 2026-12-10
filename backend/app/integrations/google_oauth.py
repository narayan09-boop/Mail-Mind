import base64
import hashlib
import hmac
import json
import re
import secrets
import time
from typing import Dict, Any, Optional, Tuple
import httpx
from backend.app.core.config import settings
from backend.app.core.logging import logger
from backend.app.integrations.errors import GoogleOAuthError

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke"

# How long a user has to finish the Google consent screen.
STATE_TTL_SECONDS = 600


class GoogleOAuthManager:
    """Manages Google OAuth 2.0 flow, signed CSRF state, token exchange, refresh, and revocation."""

    def __init__(self):
        self.client_id = settings.GOOGLE_CLIENT_ID
        self.client_secret = settings.GOOGLE_CLIENT_SECRET
        self.redirect_uri = settings.GOOGLE_REDIRECT_URI

    def is_configured(self) -> bool:
        return bool(self.client_id and self.client_secret)

    # ------------------------------------------------------------------
    # State handling (login CSRF protection)
    # ------------------------------------------------------------------
    def _signature(self, raw: str) -> str:
        return hmac.new(settings.SECRET_KEY.encode(), raw.encode(), hashlib.sha256).hexdigest()

    def _sign_state(self, payload: Dict[str, Any]) -> str:
        raw = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode()
        return f"{raw}.{self._signature(raw)}"

    def _decode_signed_state(self, state: Optional[str]) -> Optional[Dict[str, Any]]:
        """Returns the state payload if the signature is valid, otherwise None."""
        if not state or "." not in state or len(state) > 2048:
            return None
        try:
            raw, sig = state.rsplit(".", 1)
            if not hmac.compare_digest(sig, self._signature(raw)):
                return None
            data = json.loads(base64.urlsafe_b64decode(raw.encode()).decode())
            return data if isinstance(data, dict) else None
        except Exception:
            return None

    @staticmethod
    def _safe_origin(origin: Optional[str]) -> str:
        cleaned = (origin or "").strip().rstrip("/")
        if cleaned:
            if cleaned in settings.CORS_ORIGINS:
                return cleaned
            if settings.CORS_ORIGIN_REGEX and re.match(settings.CORS_ORIGIN_REGEX, cleaned):
                return cleaned
        return settings.FRONTEND_URL

    def redirect_origin_from_state(self, state: Optional[str]) -> str:
        """Frontend origin to send the browser back to. Only trusted, allow-listed origins."""
        data = self._decode_signed_state(state) or {}
        return self._safe_origin(data.get("redirect_origin"))

    def verify_state(self, state: Optional[str], cookie_nonce: Optional[str]) -> Dict[str, Any]:
        """Verifies signature, expiry and that the state belongs to this browser (nonce cookie).

        Raises GoogleOAuthError("invalid_state") when any check fails.
        """
        data = self._decode_signed_state(state)
        if not data:
            raise GoogleOAuthError("invalid_state", "state missing or bad signature")
        try:
            expires_at = int(data.get("exp", 0))
        except (TypeError, ValueError):
            expires_at = 0
        if expires_at < int(time.time()):
            raise GoogleOAuthError("invalid_state", "state expired")
        nonce = str(data.get("nonce") or "")
        if not nonce or not cookie_nonce or not hmac.compare_digest(nonce, cookie_nonce):
            raise GoogleOAuthError("invalid_state", "state nonce does not match browser cookie")
        data["redirect_origin"] = self._safe_origin(data.get("redirect_origin"))
        return data

    def get_authorization_url(
        self,
        redirect_origin: Optional[str] = None,
        extra_scopes: Optional[list[str]] = None,
    ) -> Tuple[str, str, str]:
        """Generates the Google consent URL.

        Returns (auth_url, signed_state, nonce). The nonce is always generated on the server
        and must be stored in an HttpOnly cookie by the caller, so the callback can prove the
        login was started by the same browser.
        """
        nonce = secrets.token_urlsafe(24)
        signed_state = self._sign_state({
            "nonce": nonce,
            "redirect_origin": self._safe_origin(redirect_origin),
            "exp": int(time.time()) + STATE_TTL_SECONDS,
        })

        scopes = list(dict.fromkeys(settings.GMAIL_SCOPES + (extra_scopes or [])))
        params = {
            "client_id": self.client_id or "placeholder_client_id",
            "redirect_uri": self.redirect_uri,
            "response_type": "code",
            "scope": " ".join(scopes),
            "access_type": "offline",
            "prompt": "consent select_account",
            "state": signed_state,
            "include_granted_scopes": "true",
        }

        req = httpx.Request("GET", GOOGLE_AUTH_URL, params=params)
        return str(req.url), signed_state, nonce

    # ------------------------------------------------------------------
    # Token endpoints
    # ------------------------------------------------------------------
    async def exchange_code_for_tokens(self, code: str) -> Dict[str, Any]:
        """Exchanges authorization code for access and refresh tokens."""
        if not self.is_configured():
            if not settings.demo_mode_enabled:
                raise GoogleOAuthError("oauth_not_configured", "Google OAuth client credentials are not set")
            logger.warning("Google OAuth not configured; demo mode is enabled, returning a demo identity.")
            return {
                "access_token": f"mock_access_token_{secrets.token_hex(16)}",
                "refresh_token": f"mock_refresh_token_{secrets.token_hex(16)}",
                "expires_in": 3600,
                "scope": " ".join(settings.GMAIL_SCOPES),
                "token_type": "Bearer",
                "user_info": {
                    "email": "alex@northstar.co",
                    "name": "Alex Kim",
                    "picture": "",
                    "sub": "mock_google_sub_12345",
                    "email_verified": True,
                },
            }

        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                token_response = await client.post(
                    GOOGLE_TOKEN_URL,
                    data={
                        "code": code,
                        "client_id": self.client_id,
                        "client_secret": self.client_secret,
                        "redirect_uri": self.redirect_uri,
                        "grant_type": "authorization_code",
                    },
                )

                if token_response.status_code != 200:
                    # Log only the status code and safe OAuth error identifier; never log body/tokens.
                    err_code = ""
                    try:
                        err_code = str(token_response.json().get("error") or "")[:64]
                    except Exception:
                        pass
                    detail = f"Google token endpoint returned HTTP {token_response.status_code}"
                    if err_code:
                        detail = f"{detail} ({err_code})"
                    raise GoogleOAuthError("token_exchange_failed", detail)

                tokens = token_response.json()
                access_token = tokens.get("access_token")

                userinfo_resp = await client.get(
                    GOOGLE_USERINFO_URL,
                    headers={"Authorization": f"Bearer {access_token}"},
                )
                if userinfo_resp.status_code != 200:
                    raise GoogleOAuthError(
                        "userinfo_failed",
                        f"Google userinfo endpoint returned HTTP {userinfo_resp.status_code}",
                    )
                user_info = userinfo_resp.json()
                verified = user_info.get("email_verified")
                if verified is not True and str(verified).lower() != "true":
                    raise GoogleOAuthError("email_not_verified", "Google account email is not verified")
                tokens["user_info"] = user_info
                return tokens
        except GoogleOAuthError:
            raise
        except httpx.HTTPError as exc:
            raise GoogleOAuthError("token_exchange_failed", f"Google OAuth network error ({type(exc).__name__})") from None

    async def refresh_access_token(self, refresh_token: str) -> Dict[str, Any]:
        """Refreshes an expired access token using the stored refresh token."""
        if refresh_token and refresh_token.startswith("mock_"):
            if settings.demo_mode_enabled:
                return {
                    "access_token": f"mock_refreshed_access_{secrets.token_hex(16)}",
                    "expires_in": 3600,
                }
            raise GoogleOAuthError("reconnect_required", "demo refresh token used while demo mode is off")
        if not self.is_configured():
            raise GoogleOAuthError("oauth_not_configured", "Google OAuth client credentials are not set")
        if not refresh_token:
            raise GoogleOAuthError("reconnect_required", "no refresh token stored")

        async with httpx.AsyncClient(timeout=15.0) as client:
            response = await client.post(
                GOOGLE_TOKEN_URL,
                data={
                    "client_id": self.client_id,
                    "client_secret": self.client_secret,
                    "refresh_token": refresh_token,
                    "grant_type": "refresh_token",
                },
            )

            if response.status_code != 200:
                logger.warning(f"Google token refresh failed with HTTP {response.status_code}")
                raise GoogleOAuthError("reconnect_required", f"refresh returned HTTP {response.status_code}")

            return response.json()

    async def revoke_token(self, token: str) -> bool:
        """Revokes an access or refresh token at Google. Returns True only if Google confirmed it.

        Revoking a refresh token also invalidates every access token issued from it.
        """
        if not token:
            return False
        if token.startswith("mock_"):
            return True  # Demo tokens were never issued by Google.
        if not self.is_configured():
            return False

        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                resp = await client.post(
                    GOOGLE_REVOKE_URL,
                    data={"token": token},
                    headers={"content-type": "application/x-www-form-urlencoded"},
                )
        except httpx.HTTPError as exc:
            logger.warning(f"Google token revocation request failed ({type(exc).__name__})")
            return False
        if resp.status_code == 200:
            return True
        logger.warning(f"Google token revocation returned HTTP {resp.status_code}")
        return False


google_oauth = GoogleOAuthManager()
