from datetime import datetime, timedelta, timezone
from uuid import uuid4

from fastapi.testclient import TestClient

from app.main import app


def account(client: TestClient, role: str):
    email = f"{role}-{uuid4().hex}@example.com"
    response = client.post(
        "/api/auth/register",
        json={"email": email, "password": "safe-password-123", "role": role},
    )
    assert response.status_code == 201, response.text
    return response.json()["user"]["id"], response.json()["access_token"]


def auth(token: str):
    return {"Authorization": f"Bearer {token}"}


def test_mentor_discovery_availability_booking_and_review():
    with TestClient(app) as client:
        mentor_id, mentor = account(client, "mentor")
        student_id, student = account(client, "student")

        profile = client.put(
            "/api/me/profile",
            headers=auth(mentor),
            json={
                "full_name": "Ada Mentor",
                "headline": "Senior Python Engineer",
                "bio": "Helping developers grow.",
                "skills": "Python, FastAPI, React",
                "hourly_rate": 40,
                "timezone": "UTC",
            },
        )
        assert profile.status_code == 200
        assert profile.json()["skills"] == "Python, FastAPI, React"

        found = client.get("/api/mentors?skill=python&q=ada", headers=auth(student))
        assert found.status_code == 200
        assert any(item["id"] == mentor_id for item in found.json())

        start = datetime.now(timezone.utc) + timedelta(hours=3)
        end = start + timedelta(minutes=45)
        slot = client.post(
            "/api/me/availability",
            headers=auth(mentor),
            json={"starts_at": start.isoformat(), "ends_at": end.isoformat()},
        )
        assert slot.status_code == 201, slot.text
        slot_id = slot.json()["id"]

        available = client.get(f"/api/mentors/{mentor_id}/availability", headers=auth(student))
        assert any(item["id"] == slot_id for item in available.json())

        booked = client.post(
            "/api/sessions/create",
            headers=auth(student),
            json={"mentor_id": mentor_id, "slot_id": slot_id},
        )
        assert booked.status_code == 201, booked.text
        session_id = booked.json()["id"]
        assert booked.json()["duration_minutes"] == 45

        assert client.post(
            "/api/sessions/create",
            headers=auth(student),
            json={"mentor_id": mentor_id, "slot_id": slot_id},
        ).status_code == 409

        assert client.post(
            f"/api/sessions/end?session_id={session_id}", headers=auth(mentor)
        ).status_code == 200

        review = client.post(
            f"/api/sessions/{session_id}/reviews",
            headers=auth(student),
            json={"rating": 5, "comment": "Excellent session"},
        )
        assert review.status_code == 201, review.text

        detail = client.get(f"/api/mentors/{mentor_id}", headers=auth(student)).json()
        assert detail["rating"] == 5
        assert detail["review_count"] == 1


def test_goals_notes_resources_whiteboard_and_code_run():
    with TestClient(app) as client:
        _, mentor = account(client, "mentor")
        student_id, student = account(client, "student")
        session_id = client.post(
            "/api/sessions/create", headers=auth(mentor), json={"student_id": student_id}
        ).json()["id"]
        assert client.post(
            f"/api/sessions/join?session_id={session_id}", headers=auth(student)
        ).status_code == 200

        goal = client.post(
            f"/api/sessions/{session_id}/goals",
            headers=auth(mentor),
            json={"title": "Understand SQL joins"},
        )
        assert goal.status_code == 201
        goal_id = goal.json()["id"]
        assert client.patch(
            f"/api/sessions/{session_id}/goals/{goal_id}",
            headers=auth(student),
            json={"status": "done"},
        ).json()["status"] == "done"

        assert client.post(
            f"/api/sessions/{session_id}/notes",
            headers=auth(mentor),
            json={"content": "Review LEFT JOIN next time"},
        ).status_code == 201
        assert client.post(
            f"/api/sessions/{session_id}/resources",
            headers=auth(student),
            json={"title": "SQL joins", "url": "https://example.com/sql"},
        ).status_code == 201

        result = client.post(
            f"/api/sessions/{session_id}/run",
            headers=auth(mentor),
            json={"language": "python", "code": "print('mentor-space')"},
        )
        assert result.status_code == 200, result.text
        assert "mentor-space" in result.json()["stdout"]

        with client.websocket_connect(
            f"/ws/session/{session_id}?token={mentor}"
        ) as websocket:
            assert websocket.receive_json()["type"] == "init"
            websocket.send_json(
                {"type": "whiteboard", "event_type": "stroke", "payload": {"points": [[0, 0], [1, 1]]}}
            )
        board = client.get(f"/api/sessions/{session_id}/whiteboard", headers=auth(mentor)).json()
        assert board and board[0]["event_type"] == "stroke"


def test_async_messaging_between_mentor_and_student():
    with TestClient(app) as client:
        mentor_id, mentor = account(client, "mentor")
        student_id, student = account(client, "student")

        sent = client.post(
            "/api/messages",
            headers=auth(student),
            json={"recipient_id": mentor_id, "message": "Can we review closures?"},
        )
        assert sent.status_code == 201
        inbox = client.get(f"/api/messages?partner_id={student_id}", headers=auth(mentor)).json()
        assert inbox[-1]["message"] == "Can we review closures?"
        conversations = client.get("/api/conversations", headers=auth(mentor)).json()
        assert any(item["user"]["id"] == student_id for item in conversations)
