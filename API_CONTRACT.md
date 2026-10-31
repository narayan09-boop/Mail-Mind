# MailMind API Integration Contract

Version: `1.0.0`  
Base URL: `/api` (or `http://localhost:8000/api`)

All endpoints use standard JSON payloads, ISO 8601 UTC timestamps (`YYYY-MM-DDTHH:MM:SSZ`), and HTTP status codes.

---

## 1. Authentication & Identity

### `GET /api/auth/google`
Returns the OAuth 2.0 authorization URL to initiate secure Google sign-in.
- **Query Parameters**:
  - `state` (string, optional): CSRF token
- **Response** `200 OK`:
```json
{
  "auth_url": "https://accounts.google.com/o/oauth2/v2/auth?client_id=...",
  "state": "random_secure_state_string"
}
```

### `GET /api/auth/callback`
Exchanges the Google authorization code, provisions the user, securely encrypts tokens at rest, and issues a session JWT.
- **Query Parameters**:
  - `code` (string, required): Authorization code
  - `state` (string, optional): CSRF verification
- **Response** `200 OK`:
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsIn...",
  "token_type": "bearer",
  "expires_in": 604800,
  "user": {
    "id": "usr_94b81c22",
    "email": "alex@northstar.co",
    "full_name": "Alex Kim",
    "avatar_url": "https://images.unsplash.com/photo-1534528741775-53994a69daeb"
  },
  "connected_account": {
    "id": "acc_01",
    "account_email": "alex@northstar.co",
    "provider": "google"
  }
}
```

### `GET /api/auth/me`
Retrieves currently authenticated user profile.
- **Headers**: `Authorization: Bearer <token>`
- **Response** `200 OK`:
```json
{
  "id": "usr_94b81c22",
  "email": "alex@northstar.co",
  "full_name": "Alex Kim",
  "avatar_url": "https://images.unsplash.com/...",
  "is_active": true,
  "is_superuser": false,
  "created_at": "2026-10-15T08:00:00Z"
}
```

---

## 2. Emails & Threads

### `GET /api/emails`
Paginated listing of ingested emails with AI categories and priority scores.
- **Query Parameters**:
  - `page` (int, default 1)
  - `page_size` (int, default 20)
  - `category` (string, optional: `Work`, `Finance`, `Meetings`, `Personal`, etc.)
  - `priority` (string, optional: `critical`, `high`, `medium`, `low`)
  - `unread_only` (bool, default false)
  - `search` (string, optional): Full-text search keyword
- **Response** `200 OK`:
```json
{
  "items": [
    {
      "id": "em_001",
      "user_id": "usr_94b81c22",
      "gmail_message_id": "msg_001",
      "gmail_thread_id": "th_001",
      "subject": "Urgent: Q4 Marketing Campaign Sign-off Needed",
      "sender_name": "Sarah Connor",
      "sender_email": "sarah.connor@northstar.co",
      "recipient_emails": ["alex@northstar.co"],
      "snippet": "Alex, we need your final sign-off on the Q4 budget...",
      "body_text": "Alex,\n\nWe need your final sign-off...",
      "received_at": "2026-10-15T09:30:00Z",
      "is_unread": true,
      "category": "Work",
      "priority": "critical",
      "priority_reason": "Strict 2:00 PM same-day deadline blocking November production slot.",
      "ai_summary": "Sarah Connor requests final sign-off on $145k Q4 budget by 2:00 PM today.",
      "key_information": [
        "Budget amount: $145,000",
        "Deadline: Today at 2:00 PM",
        "Blocks: November production slot"
      ],
      "ai_processed": true
    }
  ],
  "total": 6,
  "page": 1,
  "page_size": 20,
  "total_pages": 1,
  "has_more": false
}
```

### `GET /api/emails/{email_id}`
Returns details for a single email message including extracted tasks and deadlines.

### `GET /api/emails/{email_id}/thread`
Returns the full conversation thread with message history and synthesis.

### `POST /api/emails/sync`
Triggers incremental synchronization against Gmail mailbox.
- **Request Body**:
```json
{
  "max_emails": 50,
  "full_sync": false
}
```
- **Response** `200 OK`:
```json
{
  "status": "success",
  "synced_count": 6,
  "new_emails_count": 1,
  "last_history_id": "1006",
  "message": "Successfully synced 6 emails (1 new)."
}
```

---

## 3. Tasks & Deadlines

### `GET /api/tasks`
List extracted and manual tasks.
- **Query Parameters**:
  - `status`: `pending`, `in_progress`, `completed`, `dismissed`
  - `priority`: `critical`, `high`, `medium`, `low`
  - `include_dismissed`: bool
- **Response** `200 OK`:
```json
[
  {
    "id": "tsk_01",
    "title": "Review and approve Q4 Marketing Campaign Sign-off",
    "description": "Sign-off on $145,000 budget before November slot expires.",
    "source_email_id": "em_001",
    "source_label": "From Sarah Connor",
    "due_date_str": "Today 2:00 PM",
    "priority": "critical",
    "status": "pending",
    "completed": false,
    "confidence_score": 0.95
  }
]
```

### `PATCH /api/tasks/{task_id}`
Update task description, due date, status, or completion.
- **Request Body**:
```json
{
  "completed": true,
  "due_date_str": "Tomorrow 10:00 AM"
}
```

---

## 4. AI Intelligence & Actions

### `POST /api/emails/{email_id}/generate-reply`
Generates a context-aware AI reply draft.
- **Request Body**:
```json
{
  "style": "concise",
  "custom_instructions": "Confirm approval and ask for final invoice copy."
}
```
- **Response** `200 OK`:
```json
{
  "draft_id": "drf_123",
  "email_id": "em_001",
  "recipient": "sarah.connor@northstar.co",
  "subject": "Re: Urgent: Q4 Marketing Campaign Sign-off Needed",
  "content": "Hi Sarah,\n\nApproved. Please proceed with the $145,000 allocation.\n\nBest,\nAlex",
  "style": "concise",
  "is_sent": false
}
```

---

## 5. Dashboard & Daily Briefing

### `GET /api/dashboard/overview`
Provides all stats, ranked top priorities, and briefing card summary.

### `GET /api/dashboard/briefing`
Returns today's executive daily briefing generated from real stored emails.

### `POST /api/dashboard/briefing/refresh`
Forces an on-demand re-synthesis of the daily briefing.

### `GET /api/analytics`
Returns category breakdowns, priority distribution, task completion rates, and average AI processing latency.
