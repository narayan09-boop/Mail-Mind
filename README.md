<div align="center">
  <img src="./frontend/public/app-icon-dark.svg" alt="MailMind" width="64" height="64" />
  <h1>MailMind</h1>
  <p><strong>AI Email Intelligence, Priority Triage, and Workspace Copilot</strong></p>
  <p>
    <a href="https://mail-mind-phi.vercel.app">Live App</a>
    &nbsp;·&nbsp;
    <a href="https://mailmind-api-nwby.onrender.com/health">API Health</a>
    &nbsp;·&nbsp;
    <a href="./API_CONTRACT.md">API Contract</a>
  </p>
</div>

---

MailMind transforms raw Gmail and Google Calendar feeds into structured intelligence: priority classification with explicit reasoning, source-linked tasks and deadlines, tone-calibrated drafts, executive briefings, and a 25-tool AI workspace copilot.

## System Pipeline

```text
Google OAuth 2.0 (Gmail + Calendar)
        │
        ▼
FastAPI Ingestion & Sync Engine  (incremental history sync, automatic token refresh)
        │
        ▼
LangGraph + Google Gemini        (structured Pydantic outputs + deterministic heuristic fallback)
        │
        ▼
PostgreSQL / SQLite + Redis      (AES-Fernet token encryption at rest, optional MongoDB store)
        │
        ▼
React 19 + TypeScript UI         (Smart Inbox, AI Copilot, Tasks, Calendar, Analytics, Rules)
```

## Technical Highlights

- **OAuth 2.0 & Token Security**: Multi-scope Google OAuth (`gmail.modify`, `gmail.compose`, `gmail.send`, `calendar.readonly`, `calendar.events`) with signed CSRF state, automatic refresh handling, and AES-Fernet encryption at rest.
- **25-Tool AI Copilot Agent**: Conversational workspace assistant capable of live inbox search, sender/category analytics, rule automation, VIP tagging, task CRUD, draft synthesis, calendar scheduling, and guarded email dispatch.
- **Human-in-the-Loop Controls**: Generated replies remain un-dispatched drafts and agent external send/delete mutations gate behind explicit confirmation unless disabled by user preference.
- **Prompt Injection Boundary**: Untrusted inbound message payloads are delimited before LLM evaluation to block instruction hijacking.
- **Deterministic Fallback**: If the Gemini API is unavailable or rate-limited, extraction degrades to a rule-based heuristic engine without blocking triage.
- **Source Provenance**: Every extracted task, deadline (`explicit` vs `inferred`), and briefing item traces back to its originating email ID and Gmail thread ID.

## Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript 5.7, Vite 8, Tailwind CSS v4, Framer Motion, Lucide |
| Backend | Python 3.11, FastAPI, SQLAlchemy 2 (`asyncpg` / `aiosqlite`), Pydantic v2, HTTPX |
| AI Orchestration | LangGraph, Google GenAI (`gemini-2.5-flash`), structured schema validation |
| Async & Storage | PostgreSQL / SQLite, Redis, Celery, optional MongoDB (`motor`), AES-Fernet (`cryptography`) |
| Deployment | Vercel (`vercel.json`) + Render Blueprint (`render.yaml`) + Docker Compose (`docker-compose.yml`) |

## Repository Layout

```text
Mail Mind/
├── backend/
│   ├── app/
│   │   ├── api/v1/          # Routers: agent, auth, calendar, dashboard, drafts, emails, intelligence, rules, settings, tasks
│   │   ├── agents/          # LangGraph state graph triage workflow
│   │   ├── core/            # Settings normalization, SQLAlchemy async engine, AES-Fernet, MongoDB, logging
│   │   ├── integrations/    # Google OAuth, Gmail & Calendar REST clients, token refresh
│   │   ├── models/          # SQLAlchemy ORM models (User, ConnectedAccount, Email, Task, Draft, Workspace, ...)
│   │   ├── repositories/    # Data access layer
│   │   ├── schemas/         # Pydantic v2 request/response contracts
│   │   ├── services/        # Agent copilot, Gmail sync, Gemini, reply synthesis, briefings, workspace CRUD
│   │   ├── workers/         # Celery background tasks & beat schedules
│   │   └── main.py          # FastAPI entrypoint & CORS middleware
│   ├── eval/                # Ground-truth evaluation dataset (6 samples) & benchmark runner
│   ├── tests/               # Pytest suite (auth, sync, security, CRUD, agent, prompt injection)
│   └── requirements.txt
├── frontend/
│   ├── public/              # SVG favicons, app icons, manifest.webmanifest
│   ├── src/
│   │   ├── components/      # BrandSystem, LandingPage, AgentCopilot, AnalyticsView, InteractiveCalendar, CorbelWorkspace
│   │   ├── services/api.ts  # Typed REST client with JWT bearer handling
│   │   ├── App.tsx          # Application workspace shell
│   │   └── index.css        # Swiss-editorial + Corbel token system
│   ├── index.html
│   ├── package.json
│   ├── tsconfig.json
│   └── vite.config.ts
├── API_CONTRACT.md          # Complete REST contract
├── docker-compose.yml       # Local Postgres + Redis + FastAPI + Celery stack
├── render.yaml              # Render web service + managed Postgres Blueprint
├── vercel.json              # Vercel Vite build (`frontend/`), SPA rewrites & security headers
└── start.bat                # Windows quick-start launcher (backend + frontend)
```

## Local Development

### Backend (FastAPI)

```bash
python -m venv backend/.venv
# Windows
backend\.venv\Scripts\activate
# Linux / macOS
source backend/.venv/bin/activate

pip install -r backend/requirements.txt
cp .env.example .env

uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```

Interactive OpenAPI docs: `http://127.0.0.1:8000/api/docs`

### Frontend (Vite)

```bash
cd frontend
npm install
npm run dev
```

App dev server runs on `http://localhost:8443` (or run `start.bat` on Windows to launch both servers).

### Docker Compose (Full Stack)

```bash
cp .env.example .env
docker-compose up --build
```

Services: `mailmind-postgres` (`5432`), `mailmind-redis` (`6379`), `mailmind-backend` (`8000`), `mailmind-celery-worker`.

## Verification & Benchmarks

```bash
# Backend test suite (16 tests: auth, AES-Fernet encryption, sync, CRUD, agent, prompt injection)
backend\.venv\Scripts\python.exe -m pytest -v

# Frontend typecheck & production build
cd frontend
npx tsc --noEmit
npm run build

# AI evaluation benchmark (6-sample ground-truth dataset)
backend\.venv\Scripts\python.exe backend/eval/evaluate.py
```

Latest 6-sample benchmark metrics (`backend/eval/dataset.json`):

| Metric | Score |
|---|---|
| Structured Output Validity | `100%` |
| Task Extraction Precision / Recall / F1 | `100%` / `100%` / `100%` |
| Priority Scoring Accuracy | `83.3%` |
| Classification Accuracy | `66.7%` |

## Deployment (Render + Vercel)

- **Backend**: [`render.yaml`](./render.yaml) provisions the Python web service (`mailmind-api`) and managed PostgreSQL (`mailmind-db`), normalizing `postgres://` connections to `postgresql+asyncpg://` automatically. Live: `https://mailmind-api-nwby.onrender.com`
- **Frontend**: [`vercel.json`](./vercel.json) builds the Vite app (`frontend/dist/`) with SPA fallback routes. Set `VITE_API_URL=https://mailmind-api-nwby.onrender.com/api` in Vercel Environment Variables. Live: `https://mail-mind-phi.vercel.app`
