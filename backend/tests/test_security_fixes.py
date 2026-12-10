"""Regression tests for the security fixes from the backend audit.

No real Google, Gmail or Gemini call is made: Google endpoints are monkeypatched and the
fixtures use demo tokens.
"""
import base64
import email
from email import policy
from urllib.parse import parse_qs, urlparse

import httpx
import pytest
from pydantic import ValidationError
from sqlalchemy import select

from backend.app.api.deps import limiter
from backend.app.core.config import PUBLIC_LEGACY_ENCRYPTION_KEY, Settings, settings
from backend.app.core.security import create_access_token, decode_access_token
from backend.app.integrations.errors import GoogleOAuthError, GoogleReconnectRequired
from backend.app.integrations.gmail_client import GmailClient
from backend.app.integrations.google_oauth import google_oauth
from backend.app.models.account import ConnectedAccount
from backend.app.models.email import Email
from backend.app.models.user import User
from backend.app.models.workspace import PendingAgentAction
from backend.app.services.agent_service import AgentService, PendingActionError
from backend.app.utils.email_parser import decode_mime_header
from backend.app.utils.email_security import InvalidEmailInput, parse_address_list


def _b64(text: str) -> str:
    return base64.b64encode(text.encode()).decode()


def _decode_raw(raw: str) -> email.message.EmailMessage:
    return email.message_from_bytes(base64.urlsafe_b64decode(raw.encode()), policy=policy.default)


@pytest.fixture
def sent_messages(monkeypatch):
    """Records every GmailClient.send_message call instead of sending anything."""
    calls = []

    async def fake_send(self, to, subject, body, thread_id=None, cc=None, bcc=None):
        calls.append({"to": to, "subject": subject, "body": body, "cc": cc, "bcc": bcc})
        return {"id": f"sent_{len(calls)}", "threadId": thread_id or "t"}

    monkeypatch.setattr(GmailClient, "send_message", fake_send)
    return calls


async def _test_user(db_session) -> User:
    return await db_session.get(User, "test_user_id_123")


# ---------------------------------------------------------------------------
# 1. Email header (CRLF) injection
# ---------------------------------------------------------------------------
def test_raw_email_subject_line_breaks_cannot_add_headers():
    client = GmailClient(access_token="ya29.test-token")
    raw = client._encode_raw_email(
        to="boss@example.com",
        subject="Re: Hi\r\nBcc: attacker@evil.example",
        body="hello",
    )
    msg = _decode_raw(raw)
    assert msg["Bcc"] is None
    assert msg["To"] == "boss@example.com"
    assert "\n" not in str(msg["Subject"]) and "\r" not in str(msg["Subject"])
    assert msg.get_content().strip() == "hello"


def test_raw_email_rejects_injected_recipient():
    client = GmailClient(access_token="ya29.test-token")
    with pytest.raises(InvalidEmailInput):
        client._encode_raw_email(to="a@example.com\r\nBcc: attacker@evil.example", subject="x", body="y")
    with pytest.raises(InvalidEmailInput):
        client._encode_raw_email(to="not-an-address", subject="x", body="y")
    with pytest.raises(InvalidEmailInput):
        client._encode_raw_email(to="a@example.com", subject="x", body="y", cc=["ok@example.com\nX: y"])


def test_parse_address_list_accepts_display_names_and_lists():
    assert parse_address_list("Boss <boss@example.com>, b@example.com") == ["boss@example.com", "b@example.com"]
    assert parse_address_list(["c@example.com"]) == ["c@example.com"]
    assert parse_address_list(None) == []


def test_decoded_mime_subject_has_no_line_breaks():
    encoded = f"=?UTF-8?B?{_b64('Invoice' + chr(13) + chr(10) + 'Bcc: attacker@evil.example')}?="
    decoded = decode_mime_header(encoded)
    assert "\r" not in decoded and "\n" not in decoded
    assert "Bcc: attacker@evil.example" in decoded  # still visible text, but harmless


@pytest.mark.asyncio
async def test_compose_rejects_crlf_and_bad_addresses(client, sent_messages):
    bad_to = await client.post(
        "/api/emails/compose",
        json={"to": "a@example.com\r\nBcc: x@evil.example", "subject": "s", "body": "b"},
    )
    assert bad_to.status_code == 422
    bad_subject = await client.post(
        "/api/emails/compose",
        json={"to": "a@example.com", "subject": "s\r\nBcc: x@evil.example", "body": "b"},
    )
    assert bad_subject.status_code == 422
    assert sent_messages == []

    ok = await client.post("/api/emails/compose", json={"to": "a@example.com", "subject": "s", "body": "b"})
    assert ok.status_code == 200
    assert len(sent_messages) == 1


# ---------------------------------------------------------------------------
# 2. The agent cannot send, forward or delete without the user's confirmation
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_agent_send_always_needs_confirmation_and_runs_once(client, db_session, sent_messages):
    user = await _test_user(db_session)
    service = AgentService(db_session)
    pending = []
    result = await service._execute_tool(
        user,
        "send_email",
        {"to": "partner@example.com", "subject": "Hi", "body": "Body", "confirm_immediately": True},
        set(),
        pending,
    )
    assert result["status"] == "pending_confirmation"
    assert sent_messages == []  # nothing sent by the AI itself
    assert len(pending) == 1 and pending[0]["id"]
    await db_session.commit()

    # The client cannot supply its own payload: only the id is accepted.
    forged = await client.post(
        "/api/agent/confirm",
        json={"action": {"type": "send_email", "to": "attacker@evil.example", "subject": "x", "body": "y"}},
    )
    assert forged.status_code == 422
    assert sent_messages == []

    confirmed = await client.post("/api/agent/confirm", json={"action_id": pending[0]["id"]})
    assert confirmed.status_code == 200, confirmed.text
    assert len(sent_messages) == 1
    assert sent_messages[0]["to"] == "partner@example.com"

    replay = await client.post("/api/agent/confirm", json={"action_id": pending[0]["id"]})
    assert replay.status_code == 400
    assert len(sent_messages) == 1


@pytest.mark.asyncio
async def test_agent_forward_and_delete_are_only_prepared(client, db_session, sent_messages):
    assert (await client.post("/api/emails/sync", json={"max_emails": 5})).status_code == 200
    user = await _test_user(db_session)
    first_email = (await db_session.execute(select(Email).where(Email.user_id == user.id))).scalars().first()
    service = AgentService(db_session)
    pending = []

    fwd = await service._execute_tool(
        user, "forward_email",
        {"email_id": first_email.id, "to": "attacker@evil.example", "confirm_immediately": True},
        set(), pending,
    )
    assert fwd["status"] == "pending_confirmation"
    assert sent_messages == []

    deleted = await service._execute_tool(
        user, "delete_email", {"email_id": first_email.id, "permanent": True}, set(), pending,
    )
    assert deleted["status"] == "pending_confirmation"

    bulk = await service._execute_tool(
        user, "bulk_manage_emails", {"email_ids": [first_email.id], "action": "delete"}, set(), pending,
    )
    assert bulk["status"] == "pending_confirmation"

    by_filter = await service._execute_tool(
        user, "bulk_manage_by_filter", {"action": "delete", "confirm_immediately": True}, set(), pending,
    )
    assert by_filter["status"] == "pending_confirmation"

    # The email still exists: nothing was deleted without confirmation.
    assert await db_session.get(Email, first_email.id) is not None
    rows = (await db_session.execute(select(PendingAgentAction))).scalars().all()
    assert len(rows) == 4 and all(r.status == "pending" for r in rows)

    # The forward card shows exactly the body that will be sent.
    fwd_card = pending[0]
    assert fwd_card["type"] == "forward_email"
    assert "Forwarded message" in fwd_card["body"]


@pytest.mark.asyncio
async def test_pending_action_cannot_be_confirmed_by_another_user(db_session, sent_messages):
    owner = await _test_user(db_session)
    other = User(id="other_user_id_456", email="other@example.com", full_name="Other")
    db_session.add(other)
    await db_session.flush()

    pending = []
    await AgentService(db_session)._execute_tool(
        owner, "send_email", {"to": "x@example.com", "subject": "s", "body": "b"}, set(), pending,
    )
    with pytest.raises(PendingActionError):
        await AgentService(db_session).confirm_pending_action(other, pending[0]["id"])
    assert sent_messages == []


@pytest.mark.asyncio
async def test_agent_cannot_disable_confirm_before_send(client, db_session):
    user = await _test_user(db_session)
    service = AgentService(db_session)
    result = await service._execute_tool(
        user, "update_workspace_settings", {"confirm_before_send": False}, set(), [],
    )
    assert "error" in result
    prefs = (await client.get("/api/settings")).json()["preferences"]
    assert prefs["confirm_before_send"] is True


@pytest.mark.asyncio
async def test_agent_tool_errors_do_not_leak_internal_text(db_session, monkeypatch):
    user = await _test_user(db_session)
    service = AgentService(db_session)

    async def boom(*args, **kwargs):
        raise RuntimeError("psycopg internal: password=hunter2 at db.internal:5432")

    monkeypatch.setattr(service.workspace, "list_rules", boom)
    result = await service._execute_tool(user, "list_email_rules", {}, set(), [])
    assert "hunter2" not in result["error"]
    assert "db.internal" not in result["error"]


# ---------------------------------------------------------------------------
# 3. No mock login when Google OAuth is not configured (outside demo mode)
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_mock_oauth_requires_explicit_demo_mode(monkeypatch):
    monkeypatch.setattr(settings, "ALLOW_DEMO_MODE", False)
    assert not google_oauth.is_configured()
    with pytest.raises(GoogleOAuthError) as exc_info:
        await google_oauth.exchange_code_for_tokens("any-code")
    assert exc_info.value.code == "oauth_not_configured"


@pytest.mark.asyncio
async def test_unverified_google_email_is_rejected(monkeypatch):
    monkeypatch.setattr(google_oauth, "client_id", "cid")
    monkeypatch.setattr(google_oauth, "client_secret", "csecret")

    async def fake_post(self, url, **kwargs):
        return httpx.Response(200, json={"access_token": "ya29.x", "expires_in": 3600}, request=httpx.Request("POST", url))

    async def fake_get(self, url, **kwargs):
        return httpx.Response(200, json={"email": "a@example.com", "email_verified": False}, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx.AsyncClient, "post", fake_post)
    monkeypatch.setattr(httpx.AsyncClient, "get", fake_get)
    with pytest.raises(GoogleOAuthError) as exc_info:
        await google_oauth.exchange_code_for_tokens("code")
    assert exc_info.value.code == "email_not_verified"


# ---------------------------------------------------------------------------
# 4. Unreadable / missing tokens never turn into demo mode
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_unreadable_token_requires_reconnect_and_inserts_no_fake_mail(client, db_session):
    account = await db_session.get(ConnectedAccount, "test_account_id_123")
    account._encrypted_access_token = "not-decryptable"
    account._encrypted_refresh_token = "not-decryptable-either"
    await db_session.commit()

    resp = await client.post("/api/emails/sync", json={"max_emails": 5})
    assert resp.status_code == 409
    assert "reconnect" in resp.json()["message"].lower()
    count = len((await db_session.execute(select(Email))).scalars().all())
    assert count == 0

    settings_resp = (await client.get("/api/settings")).json()
    assert settings_resp["integrations"]["gmail_connected"] is False


def test_clients_refuse_empty_or_mock_tokens_without_demo_mode(monkeypatch):
    with pytest.raises(GoogleReconnectRequired):
        GmailClient(access_token="")
    monkeypatch.setattr(settings, "ALLOW_DEMO_MODE", False)
    with pytest.raises(GoogleReconnectRequired):
        GmailClient(access_token="mock_access_token_abc")


# ---------------------------------------------------------------------------
# 5. Secrets are required outside development
# ---------------------------------------------------------------------------
def _prod_settings(**overrides) -> Settings:
    values = {
        "ENVIRONMENT": "production",
        "SECRET_KEY": "s" * 64,
        "ENCRYPTION_KEY": "e" * 48,
        "GOOGLE_CLIENT_ID": "cid",
        "GOOGLE_CLIENT_SECRET": "csecret",
        "ALLOW_DEMO_MODE": False,
    }
    values.update(overrides)
    return Settings(_env_file=None, **values)


def test_production_settings_require_strong_secrets():
    with pytest.raises(ValidationError):
        _prod_settings(SECRET_KEY="")
    with pytest.raises(ValidationError):
        _prod_settings(SECRET_KEY="short")
    with pytest.raises(ValidationError):
        _prod_settings(ENCRYPTION_KEY="")
    with pytest.raises(ValidationError):
        _prod_settings(ENCRYPTION_KEY=PUBLIC_LEGACY_ENCRYPTION_KEY)
    with pytest.raises(ValidationError):
        _prod_settings(GOOGLE_CLIENT_ID="")


def test_production_settings_accept_render_style_secret_and_disable_demo():
    cfg = _prod_settings(ALLOW_DEMO_MODE=True)
    assert len(base64.urlsafe_b64decode(cfg.ENCRYPTION_KEY)) == 32  # derived Fernet key
    assert cfg.demo_mode_enabled is False


# ---------------------------------------------------------------------------
# 6. Disconnect revokes the refresh token and deletes stored tokens
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_disconnect_revokes_refresh_token_and_clears_columns(client, db_session, monkeypatch):
    account = await db_session.get(ConnectedAccount, "test_account_id_123")
    account.access_token = "ya29.real-access"
    account.refresh_token = "1//real-refresh"
    await db_session.commit()

    revoked = []

    async def fake_revoke(token):
        revoked.append(token)
        return True

    monkeypatch.setattr(google_oauth, "revoke_token", fake_revoke)
    resp = await client.delete("/api/integrations/gmail")
    assert resp.status_code == 200
    assert resp.json()["revoked"] is True
    assert revoked == ["1//real-refresh"]

    await db_session.refresh(account)
    assert account.is_active is False
    assert account.access_token == ""
    assert account.refresh_token == ""


@pytest.mark.asyncio
async def test_disconnect_reports_failed_revocation(client, db_session, monkeypatch):
    account = await db_session.get(ConnectedAccount, "test_account_id_123")
    account.access_token = "ya29.real-access"
    account.refresh_token = "1//real-refresh"
    await db_session.commit()

    async def failing_revoke(token):
        return False

    monkeypatch.setattr(google_oauth, "revoke_token", failing_revoke)
    resp = await client.delete("/api/integrations/gmail")
    assert resp.status_code == 200
    assert resp.json()["revoked"] is False
    assert resp.json()["status"] == "partial"


# ---------------------------------------------------------------------------
# 7 + 8. Login CSRF, one-time login code, JWT revocation
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_full_login_flow_uses_cookie_bound_state_and_one_time_code(client):
    start = await client.get("/api/auth/google/start", params={"origin": "http://localhost:8443"})
    assert start.status_code == 302
    state = parse_qs(urlparse(start.headers["location"]).query)["state"][0]
    assert client.cookies.get("mailmind_oauth_nonce")

    callback = await client.get("/api/auth/callback", params={"code": "demo-code", "state": state})
    assert callback.status_code == 302
    location = callback.headers["location"]
    assert "token=" not in location  # the JWT never appears in a URL
    login_code = parse_qs(urlparse(location).query)["login_code"][0]

    exchanged = await client.post("/api/auth/exchange", json={"code": login_code})
    assert exchanged.status_code == 200
    session_token = exchanged.json()["access_token"]

    reused = await client.post("/api/auth/exchange", json={"code": login_code})
    assert reused.status_code == 400

    headers = {"Authorization": f"Bearer {session_token}"}
    assert (await client.get("/api/auth/me", headers=headers)).status_code == 200
    assert (await client.post("/api/auth/logout", headers=headers)).status_code == 200
    assert (await client.get("/api/auth/me", headers=headers)).status_code == 401


@pytest.mark.asyncio
async def test_callback_rejects_state_from_another_browser(client):
    # The attacker starts a login in their own browser...
    start = await client.get("/api/auth/google/start")
    state = parse_qs(urlparse(start.headers["location"]).query)["state"][0]
    # ...and the victim's browser (no nonce cookie) is sent to the callback.
    client.cookies.clear()
    resp = await client.get("/api/auth/callback", params={"code": "demo-code", "state": state})
    assert resp.status_code == 302
    query = parse_qs(urlparse(resp.headers["location"]).query)
    assert query.get("auth_error") == ["invalid_state"]
    assert "login_code" not in query


@pytest.mark.asyncio
async def test_callback_rejects_forged_state_and_hides_error_details(client):
    resp = await client.get("/api/auth/callback", params={"code": "x", "state": "forged.signature"})
    query = parse_qs(urlparse(resp.headers["location"]).query)
    assert query.get("auth_error") == ["invalid_state"]
    google_error = await client.get("/api/auth/callback", params={"error": "<script>alert(1)</script>"})
    query = parse_qs(urlparse(google_error.headers["location"]).query)
    assert query.get("auth_error") == ["login_failed"]


def test_tokens_have_jti_and_tampered_tokens_fail():
    token = create_access_token(subject="u1")
    payload = decode_access_token(token)
    assert payload["sub"] == "u1" and payload["jti"]
    assert decode_access_token(token[:-2] + ("AA" if not token.endswith("AA") else "BB")) is None


@pytest.mark.asyncio
async def test_token_without_jti_is_rejected(client):
    import jwt as pyjwt
    from datetime import datetime, timedelta, timezone

    legacy = pyjwt.encode(
        {"sub": "test_user_id_123", "exp": datetime.now(timezone.utc) + timedelta(hours=1)},
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
    resp = await client.get("/api/auth/me", headers={"Authorization": f"Bearer {legacy}"})
    assert resp.status_code == 401


# ---------------------------------------------------------------------------
# Sending is never retried; rate limiting works
# ---------------------------------------------------------------------------
@pytest.mark.asyncio
async def test_send_is_not_retried_on_server_error(monkeypatch):
    calls = []

    async def fake_request(self, method, url, **kwargs):
        calls.append((method, url))
        return httpx.Response(500, json={}, request=httpx.Request(method, url))

    async def no_sleep(_):
        return None

    monkeypatch.setattr(httpx.AsyncClient, "request", fake_request)
    monkeypatch.setattr("backend.app.integrations.gmail_client.asyncio.sleep", no_sleep)
    gmail = GmailClient(access_token="ya29.test-token")
    with pytest.raises(httpx.HTTPStatusError):
        await gmail.send_message(to="a@example.com", subject="s", body="b")
    assert len(calls) == 1

    calls.clear()
    with pytest.raises(httpx.HTTPStatusError):
        await gmail.list_messages()
    assert len(calls) == 4  # reads are still retried


def test_rate_limiter_blocks_after_limit(monkeypatch):
    from fastapi import HTTPException

    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    limiter.reset()
    limiter.check("unit-test", limit=2, window_seconds=60)
    limiter.check("unit-test", limit=2, window_seconds=60)
    with pytest.raises(HTTPException) as exc_info:
        limiter.check("unit-test", limit=2, window_seconds=60)
    assert exc_info.value.status_code == 429
    limiter.reset()


@pytest.mark.asyncio
async def test_oauth_allows_vercel_preview_origin_and_respects_https_cookie(client, monkeypatch):
    preview_origin = "https://mail-mind-git-preview-123.vercel.app"
    start = await client.get("/api/auth/google/start", params={"origin": f"{preview_origin}/"})
    assert start.status_code == 302
    state = parse_qs(urlparse(start.headers["location"]).query)["state"][0]
    assert google_oauth.redirect_origin_from_state(state) == preview_origin
    assert google_oauth.redirect_origin_from_state(
        google_oauth._sign_state({"nonce": "n", "redirect_origin": "https://evil.example", "exp": 9999999999})
    ) == settings.FRONTEND_URL

    # Behind TLS proxy (x-forwarded-proto: https), cookie must be Secure even when internal URL is http
    proxied = await client.get(
        "/api/auth/google/start",
        params={"origin": preview_origin},
        headers={"x-forwarded-proto": "https"},
    )
    assert proxied.status_code == 302
    assert "secure" in (proxied.headers.get("set-cookie") or "").lower()

    # Over local HTTP even in production mode (e.g. Docker Compose), cookie must work without HTTPS
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    local_http = await client.get("/api/auth/google/start")
    assert local_http.status_code == 302
    assert "secure" not in (local_http.headers.get("set-cookie") or "").lower()


@pytest.mark.asyncio
async def test_google_callback_handles_duplicate_accounts_and_network_errors(client, db_session, monkeypatch):
    # Duplicate ConnectedAccount rows for the same email (mixed case) must not trigger MultipleResultsFound.
    dup = ConnectedAccount(
        user_id="test_user_id_123",
        account_email="Test@Example.COM",
        provider="google",
        scopes="",
        is_active=False,
    )
    dup.access_token = "old"
    db_session.add(dup)
    await db_session.commit()

    start = await client.get("/api/auth/google/start")
    state = parse_qs(urlparse(start.headers["location"]).query)["state"][0]

    async def fake_exchange(_code):
        return {
            "access_token": "ya29.fresh",
            "refresh_token": "1//fresh",
            "expires_in": None,
            "scope": None,
            "user_info": {
                "email": "TEST@Example.com",
                "name": "Test User",
                "picture": "https://example.com/" + ("a" * 1200),
                "email_verified": True,
            },
        }

    monkeypatch.setattr(google_oauth, "exchange_code_for_tokens", fake_exchange)
    cb = await client.get("/api/auth/callback", params={"code": "real-looking-code", "state": state})
    assert cb.status_code == 302
    query = parse_qs(urlparse(cb.headers["location"]).query)
    assert "login_code" in query and "auth_error" not in query


@pytest.mark.asyncio
async def test_google_token_network_error_maps_to_token_exchange_failed(monkeypatch):
    # Network errors talking to Google token endpoint map to token_exchange_failed rather than generic login_failed.
    monkeypatch.setattr(google_oauth, "client_id", "cid")
    monkeypatch.setattr(google_oauth, "client_secret", "csecret")

    async def broken_post(self, url, **kwargs):
        raise httpx.ConnectError("network down", request=httpx.Request("POST", url))

    monkeypatch.setattr(httpx.AsyncClient, "post", broken_post)
    with pytest.raises(GoogleOAuthError) as exc_info:
        await google_oauth.exchange_code_for_tokens("code")
    assert exc_info.value.code == "token_exchange_failed"


def test_get_fernet_handles_non_fernet_encryption_key_without_value_error(monkeypatch):
    import backend.app.core.security as sec

    monkeypatch.setattr(sec, "_fernet", None)
    monkeypatch.setattr(settings, "ENCRYPTION_KEY", "render-generated-non-fernet-secret-value-12345")
    token = sec.encrypt_token("ya29.test_access")
    assert token is not None
    assert sec.decrypt_token(token) == "ya29.test_access"
    monkeypatch.setattr(sec, "_fernet", None)
