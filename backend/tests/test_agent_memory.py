import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.app.models.email import Email
from backend.app.models.user import User
from backend.app.models.workspace import AgentMessage
from backend.app.services.agent_service import AgentService
from backend.app.services.memory_service import COMPACT_THRESHOLD, MemoryService
from backend.app.services.query_router import classify_query


@pytest.mark.asyncio
async def test_mark_all_mails_read_and_yes_continuation(client: AsyncClient, db_session: AsyncSession):
    # Direct natural command matches without falling back to unrelated turns
    r_direct = classify_query("mark all the mails as read")
    assert r_direct.tier == "direct_fast_path"
    assert r_direct.fast_intent == "mark_all_read"

    # Simulated pending offer from previous assistant turn (reproducing screenshot bug scenario)
    user = (await db_session.execute(select(User))).scalars().first()
    assert user is not None

    mem_svc = MemoryService(db_session)
    await mem_svc.update_working_state(
        user_id=user.id,
        session_id="sess_read_test",
        user_message="mark all the mails as read",
        reply_text="I see you currently have 60 unread emails across your inbox. Would you like me to go ahead and mark all of those unread emails as read?",
        executed_tools=[],
        pending_actions=[],
    )
    await db_session.flush()

    ctx = await mem_svc.get_router_working_context(user.id, "sess_read_test")
    assert "mark all of those unread emails as read" in ctx["pending_offer"].lower()
    assert ctx["pending_offer_action"].get("type") == "mark_all_read"

    # When user says "yes", router binds directly to the pending offer instead of jumping to unrelated topics
    r_yes = classify_query("yes", working_context=ctx)
    assert r_yes.tier == "direct_fast_path"
    assert r_yes.fast_intent == "mark_all_read"

    # And executing over /api/agent/chat actually marks unread DB rows as read
    unread_emails = (
        await db_session.execute(select(Email).where(Email.user_id == user.id, Email.is_unread == True))
    ).scalars().all()
    if unread_emails:
        resp = await client.post("/api/agent/chat", json={"message": "yes", "session_id": "sess_read_test"})
        assert resp.status_code == 200
        body = resp.json()
        assert "marked" in body["content"].lower() or "read" in body["content"].lower()
        remaining = (
            await db_session.execute(select(Email).where(Email.user_id == user.id, Email.is_unread == True))
        ).scalars().all()
        assert len(remaining) == 0


@pytest.mark.asyncio
async def test_memory_crud_dedup_recall_and_api(client: AsyncClient, db_session: AsyncSession):
    # 1. Manual creation via API
    create_resp = await client.post(
        "/api/agent/memories",
        json={"fact": "Always keep client replies under 4 sentences without corporate fluff", "category": "preference"},
    )
    assert create_resp.status_code == 200, create_resp.text
    mem_id = create_resp.json()["memory"]["id"]

    # 2. Duplicate / near-duplicate semantic merge rather than creating spam duplicates
    user = (await db_session.execute(select(User))).scalars().first()
    assert user is not None
    mem_svc = MemoryService(db_session)
    _, created_dup = await mem_svc.save_memory(
        user_id=user.id,
        fact="Always keep client replies under 4 sentences without corporate fluff",
        category="preference",
    )
    assert created_dup is False

    # 3. Explicit "remember that ..." extraction via chat
    chat_resp = await client.post(
        "/api/agent/chat",
        json={"message": "Please remember that my manager is Sarah Connor and her emails are top priority", "session_id": "mem_sess_1"},
    )
    assert chat_resp.status_code == 200

    list_resp = await client.get("/api/agent/memories?session_id=mem_sess_1")
    assert list_resp.status_code == 200
    facts = [m["fact"].lower() for m in list_resp.json()["memories"]]
    assert any("sarah connor" in f for f in facts)
    assert any("under 4 sentences" in f for f in facts)

    # 4. Hybrid relevance scoring ranks matching memory first
    recalled = await mem_svc.recall_relevant_memories(user.id, query="reply to Sarah Connor", limit=3, touch=False)
    assert len(recalled) >= 1
    assert "sarah connor" in recalled[0].fact.lower()

    # 5. Delete specific memory
    del_resp = await client.delete(f"/api/agent/memories/{mem_id}")
    assert del_resp.status_code == 200

    # 6. Explicit forget via chat removes matching memory
    await client.post(
        "/api/agent/chat",
        json={"message": "Please forget about Sarah Connor", "session_id": "mem_sess_1"},
    )
    after_resp = await client.get("/api/agent/memories?session_id=mem_sess_1")
    assert not any("sarah connor" in m["fact"].lower() for m in after_resp.json()["memories"])


@pytest.mark.asyncio
async def test_get_history_returns_latest_and_compaction_works(db_session: AsyncSession):
    user = (await db_session.execute(select(User))).scalars().first()
    assert user is not None
    sid = "long_session_test"

    total_msgs = COMPACT_THRESHOLD + 4
    from datetime import datetime, timedelta, timezone
    base_ts = datetime.now(timezone.utc) - timedelta(minutes=total_msgs)
    rows = []
    for i in range(total_msgs):
        m = AgentMessage(
            user_id=user.id,
            session_id=sid,
            role="user" if i % 2 == 0 else "assistant",
            content=f"Turn message index {i:02d}",
            created_at=base_ts + timedelta(seconds=i),
        )
        db_session.add(m)
        rows.append(m)
    await db_session.flush()

    svc = AgentService(db_session)
    latest = await svc.get_history(user, session_id=sid, limit=4)
    assert [r["content"] for r in latest] == [f"Turn message index {i:02d}" for i in range(total_msgs - 4, total_msgs)]

    state = await svc.memory.maybe_compact_session(user.id, sid, rows)
    assert state.rolling_summary
    assert state.summarized_up_to_count > 0

    episodes = await svc.memory.get_cross_session_episodes(user.id, current_session_id="brand_new_session")
    assert any(ep["session_id"] == sid for ep in episodes)
