# Mentor–Student Coding Platform

A collaborative mentoring app with a Next.js/TypeScript frontend and FastAPI backend. Core features include role-based accounts, mentor discovery, availability booking, scheduled sessions, room-code invitations, Monaco live editing in JavaScript/Python, code execution, cursor updates, persistent session chat, WebRTC calls, camera/microphone controls, screen sharing, session goals/notes/resources/action items, whiteboard, reviews, direct messaging, and session export.

## Run locally

Backend (Python 3.11+):

```powershell
cd backend
Copy-Item .env.example .env
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -e ".[test]"
uvicorn app.main:app --reload --port 8000
```

Frontend (Node 20+):

```powershell
cd frontend
Copy-Item .env.local.example .env.local
npm ci
npm run dev
```

Open http://localhost:3000. API docs are at http://localhost:8000/docs. SQLite is the local default. For PostgreSQL, set `DATABASE_URL` and configure `CORS_ORIGINS` and a unique `JWT_SECRET` in the backend environment.

## Database (Supabase Postgres)

- **New Supabase project:** run [`supabase/full_schema.sql`](supabase/full_schema.sql) in the SQL Editor. It creates all 14 tables, indexes, the `updated_at` trigger, helper functions, RLS policies, and realtime publication entries.
- **Existing/older project:** run [`supabase/upgrade_existing.sql`](supabase/upgrade_existing.sql). It is additive and idempotent and upgrades the original 4-table schema (or a partially upgraded one) to the full model, including missing profile/scheduling columns, enum-to-varchar alignment, and RLS policies.
- `DATABASE_URL` may be the Supabase connection pooler URL with a raw password (for example containing `@`); `backend/app/database.py` normalizes and URL-encodes the credentials.
- `backend/tests/test_schema_sql.py` checks that every SQLAlchemy model column is provisioned by both SQL scripts, so schema drift is caught by `pytest`.

## Deployment

- **Frontend (Vercel):** set `NEXT_PUBLIC_API_URL` to the deployed Render API origin (for example `https://mentor-student-platform-api.onrender.com`) in Production, then redeploy.
- **Backend (Render):** the blueprint in `render.yaml` starts `uvicorn app.main:app` from `backend/` and health-checks `/api/health`. Set `DATABASE_URL` (Supabase Postgres URL), `JWT_SECRET`, and `CORS_ORIGINS` (comma-separated origins including the Vercel production domain and `http://localhost:3000`) in the Render service environment.

## Routes

- Auth/Profile: `POST /api/auth/register`, `POST /api/auth/login`, `GET/PUT /api/me`, `GET /api/me/profile`
- Discovery: `GET /api/mentors`, `GET /api/mentors/{id}`, `GET /api/mentors/{id}/availability`, `GET /api/mentors/{id}/reviews`, `GET /api/mentors/{id}/packages`
- Availability/Packages: `POST/DELETE /api/me/availability/{id}`, `POST /api/me/packages`, `DELETE /api/me/packages/{id}`
- Sessions: `POST /api/sessions/create`, `POST /api/sessions/join`, `POST /api/sessions/end`, `POST /api/sessions/{id}/cancel`, `PATCH /api/sessions/{id}`, `GET /api/sessions`, `GET /api/sessions/{id}`, `GET /api/sessions/{id}/export`
- Session workspace: messages, notes, goals, action-items, resources, snapshots, whiteboard, run, reviews
- Direct messages: `GET /api/conversations`, `GET /api/messages?partner_id=`, `POST /api/messages`
- Realtime: `WS /ws/session/{id}?token=...` (chat, code, cursor, language, whiteboard, SDP/ICE, snapshot)

## Checks

```powershell
cd backend
python -m pytest -q
cd ..\frontend
npm run build
```

WebRTC streams media directly between browsers. The included signaling and STUN setup supports development; production networks may require TURN. The in-memory WebSocket room manager is single-process; use shared Pub/Sub before horizontally scaling the API.
