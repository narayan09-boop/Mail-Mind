import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_email_crud_and_bulk_actions(client: AsyncClient):
    sync_resp = await client.post("/api/emails/sync", json={"max_emails": 10})
    assert sync_resp.status_code == 200

    list_resp = await client.get("/api/emails")
    assert list_resp.status_code == 200
    items = list_resp.json()["items"]
    assert len(items) >= 2

    target_id = items[0]["id"]
    second_id = items[1]["id"]

    # Star, mark read, update category
    patch_resp = await client.patch(
        f"/api/emails/{target_id}",
        json={"is_starred": True, "is_unread": False, "category": "Finance", "priority": "high"},
    )
    assert patch_resp.status_code == 200
    patched = patch_resp.json()
    assert patched["is_starred"] is True
    assert patched["is_unread"] is False
    assert patched["category"] == "Finance"
    assert patched["priority"] == "high"

    # Bulk archive
    bulk_resp = await client.post(
        "/api/emails/bulk",
        json={"email_ids": [second_id], "action": "archive"},
    )
    assert bulk_resp.status_code == 200
    assert bulk_resp.json()["affected_count"] == 1

    # Delete email
    del_resp = await client.delete(f"/api/emails/{target_id}")
    assert del_resp.status_code == 200
    assert del_resp.json()["status"] == "deleted"


@pytest.mark.asyncio
async def test_drafts_crud_and_send(client: AsyncClient):
    await client.post("/api/emails/sync", json={"max_emails": 5})
    emails = (await client.get("/api/emails")).json()["items"]
    eid = emails[0]["id"]

    # Create draft
    create_resp = await client.post(
        "/api/drafts",
        json={
            "email_id": eid,
            "recipient": "test@example.com",
            "subject": "Re: Test",
            "content": "Hello world",
            "style": "concise",
        },
    )
    assert create_resp.status_code == 201
    draft_id = create_resp.json()["id"]

    # Update draft
    patch_resp = await client.patch(f"/api/drafts/{draft_id}", json={"content": "Updated reply"})
    assert patch_resp.status_code == 200
    assert patch_resp.json()["content"] == "Updated reply"

    # Send draft (mock mode)
    send_resp = await client.post(f"/api/drafts/{draft_id}/send", json={"save_only": False})
    assert send_resp.status_code == 200
    assert send_resp.json()["mode"] == "sent"

    # Delete draft
    del_resp = await client.delete(f"/api/drafts/{draft_id}")
    assert del_resp.status_code == 200


@pytest.mark.asyncio
async def test_calendar_crud_and_settings_persistence(client: AsyncClient):
    # Create calendar event
    create_evt = await client.post(
        "/api/calendar/events",
        json={
            "title": "Architecture Sync",
            "start_time": "2026-12-05T10:00:00Z",
            "end_time": "2026-12-05T11:00:00Z",
            "description": "Review system",
            "location": "Meet",
        },
    )
    assert create_evt.status_code == 200
    evt_id = create_evt.json()["event"]["id"]

    # Update event
    upd_evt = await client.patch(f"/api/calendar/events/{evt_id}", json={"title": "Updated Sync"})
    assert upd_evt.status_code == 200
    assert upd_evt.json()["event"]["title"] == "Updated Sync"

    # Delete event
    del_evt = await client.delete(f"/api/calendar/events/{evt_id}")
    assert del_evt.status_code == 200

    # Settings persistence
    upd_set = await client.patch(
        "/api/settings",
        json={"confirm_before_send": False, "sync_window_days": 30, "theme": "dark"},
    )
    assert upd_set.status_code == 200
    assert upd_set.json()["preferences"]["sync_window_days"] == 30

    get_set = await client.get("/api/settings")
    assert get_set.status_code == 200
    assert get_set.json()["preferences"]["confirm_before_send"] is False
    assert get_set.json()["preferences"]["theme"] == "dark"


@pytest.mark.asyncio
async def test_ai_agent_chat_and_analytics(client: AsyncClient):
    await client.post("/api/emails/sync", json={"max_emails": 5})

    chat_resp = await client.post(
        "/api/agent/chat",
        json={"message": "Create a high priority task titled 'Verify production analytics' due tomorrow, then tell me how many emails I have."},
    )
    assert chat_resp.status_code == 200
    data = chat_resp.json()
    assert data["role"] == "assistant"
    assert data["content"]

    hist_resp = await client.get("/api/agent/history")
    assert hist_resp.status_code == 200
    assert len(hist_resp.json()["messages"]) >= 2

    analytics_resp = await client.get("/api/analytics")
    assert analytics_resp.status_code == 200
    a = analytics_resp.json()
    assert a["total_emails_processed"] >= 1
    assert "top_senders" in a
    assert "emails_over_time" in a


@pytest.mark.asyncio
async def test_rules_vip_contacts_sessions_and_polish(client: AsyncClient):
    await client.post("/api/emails/sync", json={"max_emails": 6})

    # 1. Create rule matching Amazon / Promotions
    rule_resp = await client.post(
        "/api/rules",
        json={
            "name": "Archive Summit Promo",
            "match_field": "sender",
            "match_value": "techsummit",
            "action_category": "Promotions",
            "action_priority": "low",
            "action_archive": True,
            "action_mark_read": True,
        },
    )
    assert rule_resp.status_code == 200
    rule_id = rule_resp.json()["id"]

    # Run rules retroactively
    run_resp = await client.post("/api/rules/run")
    assert run_resp.status_code == 200
    assert run_resp.json()["rules_evaluated"] >= 1

    # Delete rule
    del_rule = await client.delete(f"/api/rules/{rule_id}")
    assert del_rule.status_code == 200

    # 2. VIP Contacts & Directory
    vip_resp = await client.post(
        "/api/contacts/vip",
        json={"email": "sarah.connor@northstar.co", "name": "Sarah Connor", "auto_priority": "critical"},
    )
    assert vip_resp.status_code == 200
    assert vip_resp.json()["is_vip"] is True

    contacts_resp = await client.get("/api/contacts")
    assert contacts_resp.status_code == 200
    assert any(c["email"] == "sarah.connor@northstar.co" and c["is_vip"] for c in contacts_resp.json())

    # 3. Agent sessions
    await client.post("/api/agent/chat", json={"message": "How many tasks do I have?", "session_id": "exec_session_1"})
    sess_resp = await client.get("/api/agent/sessions")
    assert sess_resp.status_code == 200
    assert any(s["session_id"] == "exec_session_1" for s in sess_resp.json()["sessions"])

    # 4. Polish endpoint
    polish_resp = await client.post("/api/drafts/polish", json={"text": "hey send me the file asap", "instruction": "professional"})
    assert polish_resp.status_code == 200
    assert polish_resp.json()["content"]


@pytest.mark.asyncio
async def test_agent_status_and_full_access_tools(client: AsyncClient):
    status_resp = await client.get("/api/agent/status")
    assert status_resp.status_code == 200
    st = status_resp.json()
    assert st["tools_count"] >= 35
    for required_tool in (
        "forward_email",
        "search_live_gmail",
        "bulk_manage_by_filter",
        "list_gmail_labels",
        "create_gmail_label",
        "apply_gmail_labels",
        "find_emails_needing_reply",
        "bulk_draft_replies",
        "extract_tasks_from_email",
        "complete_all_tasks_for_email",
        "batch_reanalyze_inbox",
        "analyze_sender_relationship",
    ):
        assert required_tool in st["tools"]

    await client.post("/api/emails/sync", json={"max_emails": 6})
    unread_chat = await client.post(
        "/api/agent/chat",
        json={"message": "Show my unread emails and summarize what needs attention", "session_id": "status_check"},
    )
    assert unread_chat.status_code == 200
    assert unread_chat.json()["content"]


@pytest.mark.asyncio
async def test_query_segregation_layer_routing_and_latency(client: AsyncClient):
    from backend.app.services.query_router import classify_query

    # Pure unit checks across all 4 tiers
    r0 = classify_query("hello")
    assert r0.tier == "instant_chat"
    assert r0.thinking_budget == 0

    r1 = classify_query("show pending tasks")
    assert r1.tier == "direct_fast_path"
    assert r1.fast_intent == "list_tasks"

    r2 = classify_query("summarize unread emails from northstar")
    assert r2.tier == "scoped_fast_agent"
    assert "email_read" in r2.domains
    assert r2.thinking_budget == 0

    r3 = classify_query("triage my inbox: summarize urgent emails, draft replies, extract tasks, and check my calendar")
    assert r3.tier == "deep_agentic"
    assert r3.thinking_budget == 256

    # Live API check verifying zero-LLM instant and direct fast paths return routing metadata
    await client.post("/api/emails/sync", json={"max_emails": 5})

    instant_resp = await client.post("/api/agent/chat", json={"message": "hi", "session_id": "seg_test"})
    assert instant_resp.status_code == 200
    inst_data = instant_resp.json()
    assert inst_data["routing"]["tier"] == "instant_chat"
    assert inst_data["routing"]["tools_loaded"] == 0

    fast_resp = await client.post("/api/agent/chat", json={"message": "show unread emails", "session_id": "seg_test"})
    assert fast_resp.status_code == 200
    fast_data = fast_resp.json()
    assert fast_data["routing"]["tier"] == "direct_fast_path"
    assert fast_data["routing"]["tools_loaded"] == 0
    assert fast_data["tool_calls"][0]["name"] == "search_emails"


@pytest.mark.asyncio
async def test_calendar_google_remote_edits_and_deletions_sync(client: AsyncClient, monkeypatch):
    from backend.app.services.workspace_service import WorkspaceService

    state = {
        "events": {
            "gcal_1": {
                "id": "gcal_1",
                "title": "Initial Design Sync",
                "description": "Original note",
                "start": "2026-12-10T10:00:00Z",
                "end": "2026-12-10T11:00:00Z",
                "location": "Room A",
                "hangoutLink": "",
                "attendees": [],
                "status": "confirmed",
                "htmlLink": "",
            }
        }
    }

    class FakeGoogleCal:
        def is_mock(self):
            return False

        async def create_event(self, summary, start_time, end_time, description="", location="", attendees=None):
            eid = "gcal_1" if "Initial" in summary else "gcal_2"
            ev = {
                "id": eid,
                "title": summary,
                "description": description,
                "start": start_time,
                "end": end_time,
                "location": location,
                "hangoutLink": "",
                "attendees": attendees or [],
                "status": "confirmed",
                "htmlLink": "",
            }
            state["events"][eid] = ev
            return ev

        async def list_events(self, time_min=None, time_max=None, max_results=250):
            return [v for v in state["events"].values() if v.get("id") != "gcal_far_moved"]

        async def get_event(self, event_id: str):
            return state["events"].get(event_id)

    async def fake_get_client(self, user):
        return FakeGoogleCal()

    monkeypatch.setattr(WorkspaceService, "_get_calendar_client", fake_get_client)

    # 1. Create two events from MailMind
    c1 = await client.post("/api/calendar/events", json={
        "title": "Initial Design Sync",
        "start_time": "2026-12-10T10:00:00Z",
        "end_time": "2026-12-10T11:00:00Z",
    })
    assert c1.status_code == 200
    assert c1.json()["event"]["google_event_id"] == "gcal_1"

    c2 = await client.post("/api/calendar/events", json={
        "title": "Deleted Later In Google",
        "start_time": "2026-12-11T12:00:00Z",
        "end_time": "2026-12-11T13:00:00Z",
    })
    assert c2.status_code == 200
    assert c2.json()["event"]["google_event_id"] == "gcal_2"

    # 2. Simulate editing event 1 directly inside Google Calendar and deleting event 2
    state["events"]["gcal_1"] = {
        **state["events"]["gcal_1"],
        "title": "Rescheduled Executive Sync",
        "start": "2027-02-15",
        "end": "2027-02-16",
        "location": "Google Meet",
    }
    del state["events"]["gcal_2"]

    # 3. Fetching /api/calendar/events automatically reconciles remote edits & deletions
    WorkspaceService._calendar_last_sync.clear()
    listed = await client.get("/api/calendar/events")
    assert listed.status_code == 200
    evts = listed.json()["events"]
    titles = [e["title"] for e in evts]
    assert "Rescheduled Executive Sync" in titles
    assert "Deleted Later In Google" not in titles
    edited = next(e for e in evts if e["google_event_id"] == "gcal_1")
    assert edited["start"] == "2027-02-15"
    assert edited["location"] == "Google Meet"
