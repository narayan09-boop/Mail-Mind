import pytest
from httpx import AsyncClient


@pytest.mark.asyncio
async def test_health_check(client: AsyncClient):
    resp = await client.get("/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "healthy"
    assert data["app"] == "MailMind"


@pytest.mark.asyncio
async def test_auth_me(client: AsyncClient):
    resp = await client.get("/api/auth/me")
    assert resp.status_code == 200
    data = resp.json()
    assert data["email"] == "alex@northstar.co"
    assert data["full_name"] == "Alex Kim"


@pytest.mark.asyncio
async def test_email_sync_and_list_endpoints(client: AsyncClient):
    # 1. Trigger email sync
    sync_resp = await client.post("/api/emails/sync", json={"max_emails": 10})
    assert sync_resp.status_code == 200
    sync_data = sync_resp.json()
    assert sync_data["status"] == "success"

    # 2. List emails
    emails_resp = await client.get("/api/emails")
    assert emails_resp.status_code == 200
    emails_data = emails_resp.json()
    assert emails_data["total"] >= 1
    assert len(emails_data["items"]) >= 1

    first_email = emails_data["items"][0]
    email_id = first_email["id"]

    # 3. Get single email
    single_resp = await client.get(f"/api/emails/{email_id}")
    assert single_resp.status_code == 200
    assert single_resp.json()["id"] == email_id

    # 4. Generate AI reply draft
    reply_resp = await client.post(
        f"/api/emails/{email_id}/generate-reply",
        json={"style": "concise"}
    )
    assert reply_resp.status_code == 200
    reply_data = reply_resp.json()
    assert reply_data["content"]
    assert reply_data["is_sent"] is False  # Safe default draft-only


@pytest.mark.asyncio
async def test_tasks_crud_endpoints(client: AsyncClient):
    # 1. Create manual task
    create_resp = await client.post(
        "/api/tasks",
        json={
            "title": "Prepare Q4 board presentation",
            "priority": "high",
            "due_date_str": "Friday 3:00 PM",
            "status": "pending",
        }
    )
    assert create_resp.status_code == 201
    task = create_resp.json()
    task_id = task["id"]
    assert task["title"] == "Prepare Q4 board presentation"

    # 2. Update task (mark complete)
    update_resp = await client.patch(
        f"/api/tasks/{task_id}",
        json={"completed": True}
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["completed"] is True
    assert update_resp.json()["status"] == "completed"

    # 3. List tasks
    list_resp = await client.get("/api/tasks")
    assert list_resp.status_code == 200
    assert len(list_resp.json()) >= 1

    # 4. Delete task
    del_resp = await client.delete(f"/api/tasks/{task_id}")
    assert del_resp.status_code == 200


@pytest.mark.asyncio
async def test_dashboard_and_briefing_endpoints(client: AsyncClient):
    # Overview
    overview_resp = await client.get("/api/dashboard/overview")
    assert overview_resp.status_code == 200
    overview = overview_resp.json()
    assert "greeting_name" in overview
    assert "top_priorities" in overview

    # Briefing
    briefing_resp = await client.get("/api/dashboard/briefing")
    assert briefing_resp.status_code == 200
    briefing = briefing_resp.json()
    assert briefing["title"] == "Your day, distilled."
    assert "executive_summary" in briefing

    # Analytics
    analytics_resp = await client.get("/api/analytics")
    assert analytics_resp.status_code == 200
    analytics = analytics_resp.json()
    assert "total_emails_processed" in analytics
    assert "emails_by_category" in analytics
