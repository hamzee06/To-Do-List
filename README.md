# TaskFlow

A simple, fast, TickTick-inspired personal productivity app: tasks, smart lists, custom lists, calendar, habits, Pomodoro focus timer, reminders and recurring tasks. Original branding; the name is configurable (`VITE_APP_NAME`).

**Stack:** React + TypeScript + Vite + Tailwind CSS (shadcn-style components on Radix) + Lucide · Django + Django REST Framework + JWT · PostgreSQL.

```
backend/    Django project (config/) and the single app (core/): models, API, services, tests
frontend/   Vite React app (src/pages, components, context, lib, test)
docker-compose.yml   Local PostgreSQL
```

## Quick start (Windows PowerShell)

Prerequisites: Python 3.11+, Node 20+, and PostgreSQL 14+ (either Docker Desktop **or** a native install).

### 1. Database
Option A – Docker:
```powershell
docker compose up -d db
```
Option B – native PostgreSQL (e.g. with pgAdmin): run this in the Query Tool, then set `DATABASE_URL` in `backend\.env` (check your server's port; the installer may use 5433 if 5432 was taken):
```sql
CREATE USER taskflow WITH PASSWORD 'choose-a-password' CREATEDB;  -- CREATEDB lets the test runner make a temp database
CREATE DATABASE taskflow OWNER taskflow;
```
```
DATABASE_URL=postgres://taskflow:choose-a-password@localhost:5433/taskflow
```

### 2. Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env        # then edit values
python manage.py migrate
python manage.py runserver         # http://localhost:8000
```

### 3. Frontend (new terminal)
```powershell
cd frontend
npm install
npm run dev                        # http://localhost:5173  (proxies /api to :8000)
```
Open http://localhost:5173, sign up, and start adding tasks.

### 4. Reminder worker (new terminal)
Email reminders are sent by a separate process so they work with the browser closed:
```powershell
cd backend; .\.venv\Scripts\Activate.ps1
python manage.py send_reminders --loop        # or run once per minute via Task Scheduler without --loop
```

## Tests
```powershell
cd backend; python -m pytest -q          # 17 tests: auth, permissions, tasks, recurrence, habits, focus, reminders
cd frontend; npm test                    # 13 tests: date/timezone helpers, forms, task creation & completion
```
Backend tests use whatever `DATABASE_URL` is set; for a throwaway run without Postgres: `$env:DATABASE_URL="sqlite:///test.sqlite3"`.

## Environment variables (`backend/.env`)
See [backend/.env.example](backend/.env.example). Key ones: `SECRET_KEY` (required when `DEBUG=false`), `DATABASE_URL`, `ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`, `FRONTEND_URL` (used in reset-password emails), `EMAIL_*` (default prints emails to the server console). Frontend: `VITE_API_URL`, `VITE_APP_NAME`.

## How the main pieces work
- **Smart lists:** Inbox = incomplete tasks with no list; Today = due today; Upcoming = due after today; All = incomplete. "Today" uses the timezone in Settings. Due dates are stored as plain dates (no UTC shifting).
- **Recurring tasks:** completing a recurring task creates the next occurrence. A database unique constraint on `(recurrence_source, due_date)` plus a row lock make duplicates impossible, even with double-clicks or concurrent requests.
- **Reminders:** stored as UTC instants. Open tabs poll `/api/reminders/due/` and show a browser notification (claimed atomically so two tabs don't both fire). The `send_reminders` worker emails users (claimed atomically; safe to run several). **Limitation:** true browser push while the site is fully closed needs Web Push (service worker + VAPID keys), which is not implemented; email is the closed-browser channel. Browsers require you to grant notification permission; Settings explains how if blocked.
- **Pomodoro:** timestamp-based (`endAt`), persisted in localStorage, lives in an app-level provider, so it stays accurate across page changes and throttled tabs. Completed focus sessions are saved to the database.
- **Habits:** daily or "N times per week"; streaks are computed server-side (an unfinished today never breaks a daily streak).

## API overview
All under `/api/`, JSON, `Authorization: Bearer <access>` except auth endpoints.

| Area | Endpoints |
|---|---|
| Auth | `POST auth/register/`, `auth/login/`, `auth/refresh/` (rotating), `auth/logout/`, `auth/forgot-password/`, `auth/reset-password/`, `auth/change-password/` |
| Profile | `GET/PATCH me/` (name, timezone, theme, notification prefs) |
| Tasks | `/tasks/` CRUD; filters `view=inbox\|today\|upcoming\|all\|completed\|overdue`, `list`, `tag`, `priority`, `status`, `q`, `due_from`, `due_to`; `GET tasks/counts/` |
| Subtasks / Lists / Tags | `/subtasks/`, `/lists/` (+ `POST lists/reorder/`), `/tags/` |
| Reminders | `GET reminders/due/`, `POST reminders/{id}/ack/`, `POST reminders/{id}/snooze/` |
| Habits | `/habits/`, `POST habits/{id}/toggle/ {date?}` |
| Focus | `/focus/` (list/create/delete), `GET focus/stats/` |
| Dashboard | `GET dashboard/` |

Every queryset is filtered by the authenticated owner, so another user's IDs return 404; foreign keys (list, tags, task) are ownership-validated on write.

## Security notes
- Passwords hashed by Django; password validators enforced; JWT access 30 min, refresh 7 days with rotation + blacklist-on-rotation; auth endpoints rate limited.
- Tokens are kept in `localStorage` (simple SPA approach). This is exposed to XSS; React escapes output and no raw HTML is rendered. For higher assurance, move the refresh token to an HttpOnly cookie.
- Forgot-password never reveals whether an email exists. No secrets are committed; `.env` is git-ignored.

## Deployment
1. Provision PostgreSQL; set `DEBUG=false`, a strong `SECRET_KEY`, `ALLOWED_HOSTS`, `DATABASE_URL`, `CORS_ALLOWED_ORIGINS`, `FRONTEND_URL`, and real SMTP `EMAIL_*`.
2. Backend: `pip install -r requirements.txt && python manage.py migrate && python manage.py collectstatic --noinput`, run with `gunicorn config.wsgi` behind HTTPS (nginx/Caddy). Run `python manage.py send_reminders --loop` as a second managed process.
3. Frontend: `npm run build`, serve `frontend/dist` as static files with an SPA fallback to `index.html`; either reverse-proxy `/api` to the backend (no config needed) or set `VITE_API_URL` at build time.

## Not included (per scope)
AI features, collaboration/sharing, attachments, Web Push for fully-closed browsers.
