<div align="center">

  <a href="https://mail-mind-phi.vercel.app" title="Open the live MailMind workspace">
    <img src="./frontend/public/app-icon-dark.svg" alt="MailMind" width="60" height="60" />
  </a>

  <h1>MailMind</h1>
  <p><strong>Your calm, intelligent inbox companion for Gmail &amp; Google Calendar.</strong></p>

  <p>
    <a href="https://mail-mind-phi.vercel.app" title="Try the live MailMind web app">
      <img src="https://img.shields.io/badge/Try_Live_App-MailMind-1E6F4E?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Try Live App" />
    </a>
    <a href="#try-interactive-scenarios" title="Click scenarios below to see how MailMind cleans up real emails">
      <img src="https://img.shields.io/badge/Explore-Interactive_Demos-14202A?style=for-the-badge" alt="Interactive Demos" />
    </a>
    <a href="#quick-start" title="Run MailMind on your own computer in 2 minutes">
      <img src="https://img.shields.io/badge/Quick_Start-Local_Setup-2A6F9A?style=for-the-badge" alt="Quick Start" />
    </a>
  </p>

  <br />

  <a href="https://mail-mind-phi.vercel.app" title="Hover & click to open MailMind — Turns cluttered Gmail feeds into calm clarity">
    <img src="./frontend/public/readme-hero.svg" alt="MailMind Live Inbox Preview" width="100%" />
  </a>

</div>

---

## Why MailMind?

Opening your inbox shouldn't feel like sorting through a stack of mixed mail, receipts, and noise just to find two messages from real people.

**MailMind** sits gently on top of your Gmail and Google Calendar so you immediately see **what matters today**, **who is waiting on you**, and **what needs to happen next** — without ever sending an email behind your back.

> **Hover tip:** Hover over any pill or link above for quick hints, and **click any card below** to watch a live before-and-after walkthrough.

---

## How It Works in 3 Simple Steps

<p align="center">
  <img src="./frontend/public/readme-magic.svg" alt="3-step MailMind workflow: Connect Google, Sort Noise, You Approve" width="100%" />
</p>

---

## Try Interactive Scenarios

Click any scenario below to open a real example of what happens inside MailMind:

<details>
<summary><strong>Scenario 1 · Monday morning chaos: "I have 140 unread emails and don't know where to start"</strong> &nbsp;<em>(Click to reveal)</em></summary>

<br />

| Before MailMind | After MailMind (3 seconds later) |
| :--- | :--- |
| 140 mixed emails sitting in one long list | **2 Urgent Human Emails** pinned right at the top |
| Sales promos hiding a real invoice deadline | **42 Promotional emails** neatly separated so they stay out of your way |
| Guessing why something matters | Clear 1-line **Priority Reason** shown on every email |

**Your Morning Briefing Snapshot:**
- **Focus Today:** Design sign-off requested by Sarah before 4:00 PM
- **Deadlines Detected:** Cloud invoice due Oct 24 · Shortlist feedback by Wednesday
- **Waiting on Reply:** 3 people asked direct questions with no reply drafted yet

</details>

<details>
<summary><strong>Scenario 2 · Long conversation threads: "What did everyone decide in this 12-email chain?"</strong> &nbsp;<em>(Click to reveal)</em></summary>

<br />

Instead of scrolling through quoted text from three weeks ago, click **Summarize Thread** to get an instant card:

- **Main Topic:** Q4 Product Launch Timeline & Ownership
- **Decisions Made:** Launch moved to Nov 14; landing page stays with Design
- **Still Open:** Confirm budget cap for paid ads
- **Who Replies Next:** You — Alex asked for final approval yesterday

</details>

<details>
<summary><strong>Scenario 3 · Ask in plain English: "Just handle my inbox like a personal assistant"</strong> &nbsp;<em>(Click to reveal)</em></summary>

<br />

Type normally into the **MailMind Copilot** or right inside your **Calendar** bar:

- *"Archive all promotional emails and mark unread newsletters as read"* -> Cleans your inbox in one tap.
- *"Find emails waiting on my reply today and draft friendly answers"* -> Writes natural, human-sounding drafts waiting for your approval.
- *"Schedule a 30-minute coffee chat tomorrow at 3 PM"* -> Adds the event directly to your two-way **Google Calendar**.
- *"Mark Sarah as VIP"* -> Future messages from Sarah automatically get elevated priority.

</details>

<details>
<summary><strong>Scenario 4 · Safety check: "Will AI accidentally send an email or delete something important?"</strong> &nbsp;<em>(Click to reveal)</em></summary>

<br />

**Never.** MailMind is built around **human approval first**:

- Generated replies are saved as **Drafts** — never sent automatically.
- Whenever the Copilot prepares a **Send**, **Forward**, or **Delete** action, it pauses and shows a **Confirmation Card** so nothing happens until you click **Confirm**.
- Even if a spam email tries to hide tricky prompt instructions inside its message body, MailMind isolates untrusted email text so hidden commands cannot hijack your assistant.

</details>

---

## Everyday Inbox vs. MailMind

| Everyday Experience | With MailMind |
| :--- | :--- |
| Scrolling past newsletters to spot urgent asks | **Smart Priority** highlights real people & real deadlines |
| Copying dates from emails into a calendar manually | **Automatic Tasks & Two-Way Google Calendar** (drag-and-drop included) |
| Staring at a blank screen to write routine replies | **Tone-Matched Drafts** (Professional, Friendly, Concise, Follow-up) |
| Switching tabs between mail, to-dos, and schedule | **One Calm Workspace** with Light, Dark, and Pastel color themes |

---

## Quick Start

<details>
<summary><strong>Click to view folder structure, local run steps, and live endpoints</strong></summary>

<br />

### Clean Two-Folder Layout

```text
Mail Mind/
├── backend/       # FastAPI server, LangGraph + Gemini intelligence, Google OAuth & sync
├── frontend/      # React 19 + TypeScript + Vite workspace & landing page
├── render.yaml    # Render backend deployment blueprint
├── vercel.json    # Vercel frontend deployment config
└── start.bat      # One-click Windows launcher
```

### Run Locally in 2 Minutes

**1. Start the Backend**
```bash
python -m venv backend/.venv
# Windows: backend\.venv\Scripts\activate
# macOS/Linux: source backend/.venv/bin/activate

pip install -r backend/requirements.txt
cp .env.example .env
uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --reload
```

**2. Start the Frontend**
```bash
cd frontend
npm install
npm run dev
```

Or on Windows, double-click **`start.bat`** to start both at once (`http://localhost:8443`).

### Live Links & Verification
- **Live Web App:** [mail-mind-phi.vercel.app](https://mail-mind-phi.vercel.app)
- **API Health:** [mailmind-api-nwby.onrender.com/health](https://mailmind-api-nwby.onrender.com/health)
- **REST Contract:** [API_CONTRACT.md](./API_CONTRACT.md)
- **Backend Tests:** `backend\.venv\Scripts\python.exe -m pytest -v` (`48` passing tests)

</details>

---

<div align="center">
  <sub>Built with care for calmer mornings · <a href="https://mail-mind-phi.vercel.app" title="Launch MailMind">Launch MailMind</a> · <a href="https://mail-mind-phi.vercel.app/privacy" title="Read MailMind Privacy Policy">Privacy Policy</a> · <a href="https://mail-mind-phi.vercel.app/terms" title="Read MailMind Terms of Service">Terms</a></sub>
</div>
