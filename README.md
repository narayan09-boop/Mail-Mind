# MailMind — AI-Powered Email Intelligence & Productivity Assistant

MailMind transforms unstructured email communication into structured, actionable intelligence. It automatically classifies incoming emails, determines priority with clear rationale, extracts tasks and deadlines with explicit source traceability, synthesizes email conversation threads, drafts context-aware replies, and generates daily executive briefings.

---

## Key Features

- **Google OAuth 2.0 & Gmail API**: Secure read-only access by default, incremental synchronization using Gmail history IDs, pagination, rate limiting with exponential backoff, and AES-Fernet token encryption at rest.
- **Google Gemini & LangGraph Intelligence**: Multi-stage state graph analyzing classification, priority scoring, task/deadline extraction, and entities.
- **Guaranteed Offline / Fallback Utility**: When Gemini API is unavailable or offline, MailMind seamlessly uses a deterministic heuristic engine without breaking.
- **Defensive Prompt Injection Protection**: Untrusted email contents are wrapped in strict boundary delimiters to neutralize prompt injection, jailbreaks, or unauthorized tool execution.
- **Traceable Task & Deadline Management**: Every extracted action item is directly linked to its source email ID and thread ID, distinguishing between explicit and inferred deadlines.
- **AI Reply Assistant**: Generates contextual draft replies in professional, concise, friendly, follow-up, or custom tones. Default is strictly draft-only; external sending requires explicit user confirmation.
- **Daily Executive Briefing**: Synthesizes real stored emails, pending tasks, deadlines, and waiting responses into a concise morning briefing.
- **Evaluation Framework**: Built-in benchmark measuring classification accuracy, task precision/recall/F1, schema validity, and processing latency.

---

## Architecture Overview

```
project/
├── backend/
│   ├── app/
│   │   ├── api/v1/          # REST API endpoints (auth, emails, tasks, drafts, dashboard, settings)
│   │   ├── core/            # Config, SQLAlchemy 2 database, AES encryption, logging
│   │   ├── models/          # 12 Normalized SQLAlchemy models (User, Email, Task, Draft, Briefing, etc.)
│   │   ├── schemas/         # Pydantic v2 schemas and structured outputs
│   │   ├── services/        # Business logic (Gemini, Gmail sync, Auth, Reply, Briefing)
│   │   ├── repositories/    # Data access layer
│   │   ├── agents/          # LangGraph state graph workflow
│   │   ├── integrations/    # Google OAuth & Gmail API client
│   │   ├── workers/         # Celery background workers & beat scheduler
│   │   ├── prompts/         # Externalized prompt templates with injection defenses
│   │   ├── utils/           # MIME & RFC email parsers
│   │   └── main.py          # FastAPI application factory
│   ├── alembic/             # Database migrations
│   ├── tests/               # Pytest test suite (11 unit & integration tests)
│   ├── eval/                # Evaluation benchmark & ground truth dataset
│   ├── Dockerfile
│   └── requirements.txt
├── src/                     # React + Vite frontend
├── API_CONTRACT.md          # Full frontend integration contract
├── docker-compose.yml       # Production stack (Postgres, Redis, FastAPI, Celery)
└── .env.example
```

---

## Quickstart

### 1. Local Development (Zero-setup SQLite mode)

```bash
# 1. Create and activate virtual environment
python -m venv backend/.venv
# Windows:
backend\.venv\Scripts\activate
# Linux/macOS:
source backend/.venv/bin/activate

# 2. Install dependencies
pip install -r backend/requirements.txt

# 3. Initialize database tables
python -c "import asyncio; from backend.app.core.database import init_db; asyncio.run(init_db())"

# 4. Start the FastAPI backend
uvicorn backend.app.main:app --reload --port 8000
```

The interactive OpenAPI Swagger UI will be available at:  
👉 **http://localhost:8000/api/docs**

### 2. Frontend Development Server

```bash
pnpm install
pnpm dev
```
Preview running on **http://localhost:5173** (or port 8443 in Figma Make).

---

## Running with Docker Compose (PostgreSQL + Redis + Celery)

```bash
cp .env.example .env
docker-compose up --build
```

This starts:
- **`mailmind-postgres`**: PostgreSQL 16 database on port `5432`
- **`mailmind-redis`**: Redis 7 cache and Celery broker on port `6379`
- **`mailmind-backend`**: FastAPI application on port `8000`
- **`mailmind-celery-worker`**: Celery worker executing periodic inbox sync and scheduled daily briefings

---

## Running Tests

MailMind includes an automated test suite covering authentication, token encryption, Gmail ingestion & deduplication, prompt injection security, LangGraph workflow, and API routes.

```bash
backend\.venv\Scripts\pytest -v
```

Output:
```
backend/tests/test_agent_graph.py::test_langgraph_pipeline_execution PASSED
backend/tests/test_api.py::test_health_check PASSED
backend/tests/test_api.py::test_auth_me PASSED
backend/tests/test_api.py::test_email_sync_and_list_endpoints PASSED
backend/tests/test_api.py::test_tasks_crud_endpoints PASSED
backend/tests/test_api.py::test_dashboard_and_briefing_endpoints PASSED
backend/tests/test_email_sync.py::test_email_ingestion_and_deduplication PASSED
backend/tests/test_prompt_injection.py::test_prompt_injection_defense PASSED
backend/tests/test_security.py::test_token_encryption_at_rest PASSED
backend/tests/test_security.py::test_empty_token_encryption PASSED
backend/tests/test_security.py::test_jwt_token_creation_and_decoding PASSED
============================= 11 passed in 1.92s ==============================
```

---

## Running the Evaluation Benchmark

Run the built-in evaluation framework comparing predictions against ground-truth annotations:

```bash
backend\.venv\Scripts\python backend/eval/evaluate.py
```

Output:
```
=======================================================
 MAILMIND AI INTELLIGENCE EVALUATION BENCHMARK
 Samples: 6 | Model: gemini-1.5-flash
=======================================================
 Structured Output Validity Rate : 100.0%
 Classification Accuracy         : 66.7%
 Priority Scoring Accuracy       : 83.3%
 Task Extraction Precision       : 100.0%
 Task Extraction Recall          : 100.0%
 Task Extraction F1 Score        : 100.0%
 Average Processing Latency      : 0.2ms
 API Failure Rate                : 0.0%
=======================================================
```

---

## API Contract

Refer to [`API_CONTRACT.md`](./API_CONTRACT.md) for complete endpoint signatures, query parameters, and JSON payloads.
