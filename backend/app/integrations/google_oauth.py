import base64
import hashlib
import hmac
import json
import secrets
from typing import Dict, Any, Optional, Tuple
import httpx
from backend.app.core.config import settings
from backend.app.core.logging import logger

GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth"
GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo"
GOOGLE_REVOKE_URL = "https://oauth2.googleapis.com/revoke"


class GoogleOAuthManager:
    """Manages Google OAuth 2.0 flow, signed CSRF state, token exchange, refresh, and revocation."""

    def __init__(self):
        self.client_id = settings.GOOGLE_CLIENT_ID
        self.client_secret = settings.GOOGLE_CLIENT_SECRET
        self.redirect_uri = settings.GOOGLE_REDIRECT_URI

    def is_configured(self) -> bool:
        return bool(self.client_id and self.client_secret)

    def _sign_state(self, payload: Dict[str, Any]) -> str:
        raw = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode()).decode()
        sig = hmac.new(settings.SECRET_KEY.encode(), raw.encode(), hashlib.sha256).hexdigest()[:24]
        return f"{raw}.{sig}"

    def parse_state(self, state: Optional[str]) -> Dict[str, Any]:
        if not state or "." not in state:
            return {"redirect_origin": settings.FRONTEND_URL}
        try:
            raw, sig = state.rsplit(".", 1)
            expected = hmac.new(settings.SECRET_KEY.encode(), raw.encode(), hashlib.sha256).hexdigest()[:24]
            if not hmac.compare_digest(sig, expected):
                return {"redirect_origin": settings.FRONTEND_URL}
            data = json.loads(base64.urlsafe_b64decode(raw.encode()).decode())
            origin = data.get("redirect_origin", settings.FRONTEND_URL)
            if origin not in settings.CORS_ORIGINS:
                origin = settings.FRONTEND_URL
            data["redirect_origin"] = origin
            return data
        except Exception:
            return {"redirect_origin": settings.FRONTEND_URL}

    def get_authorization_url(
        self,
        state: Optional[str] = None,
        redirect_origin: Optional[str] = None,
        extra_scopes: Optional[list[str]] = None,
    ) -> Tuple[str, str]:
        """Generates Google OAuth authorization URL with signed state carrying origin."""
        origin = redirect_origin if (redirect_origin and redirect_origin in settings.CORS_ORIGINS) else settings.FRONTEND_URL
        nonce = state or secrets.token_urlsafe(16)
        signed_state = self._sign_state({"nonce": nonce, "redirect_origin": origin})

        scopes = list(dict.fromkeys(settings.GMAIL_SCOPES + (extra_scopes or [])))
        scopes_str = " ".join(scopes)
        params = {
            "client_id": self.client_id or "placeholder_client_id",
            "redirect_uri": self.redirect_uri,
            "response_type": "code",
            "scope": scopes_str,
            "access_type": "offline",
            "prompt": "consent select_account",
            "state": signed_state,
            "include_granted_scopes": "true",
        }

        req = httpx.Request("GET", GOOGLE_AUTH_URL, params=params)
        return str(req.url), signed_state

    async def exchange_code_for_tokens(self, code: str) -> Dict[str, Any]:
        """Exchanges authorization code for access and refresh tokens."""
        if not self.is_configured():
            logger.warning("Google OAuth not configured; returning mock token response for development.")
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
                },
            }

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
                logger.error(f"Google token exchange failed: {token_response.text}")
                raise ValueError(f"Failed to exchange Google OAuth code: {token_response.text}")

            tokens = token_response.json()
            access_token = tokens.get("access_token")

            userinfo_resp = await client.get(
                GOOGLE_USERINFO_URL,
                headers={"Authorization": f"Bearer {access_token}"},
            )
            user_info = userinfo_resp.json() if userinfo_resp.status_code == 200 else {}
            tokens["user_info"] = user_info
            return tokens

    async def refresh_access_token(self, refresh_token: str) -> Dict[str, Any]:
        """Refreshes an expired access token using the stored refresh token."""
        if not self.is_configured() or not refresh_token or refresh_token.startswith("mock_"):
            return {
                "access_token": f"mock_refreshed_access_{secrets.token_hex(16)}",
                "expires_in": 3600,
            }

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
                logger.error(f"Token refresh failed: {response.text}")
                raise ValueError("Failed to refresh Google access token. Please reconnect your Google account.")

            return response.json()

    async def revoke_token(self, token: str) -> bool:
        """Revokes an access or refresh token upon account disconnection."""
        if not self.is_configured() or not token or token.startswith("mock_"):
            return True

        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                GOOGLE_REVOKE_URL,
                params={"token": token},
                headers={"content-type": "application/x-www-form-urlencoded"},
            )
            return resp.status_code == 200


google_oauth = GoogleOAuthManager()
