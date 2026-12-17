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
