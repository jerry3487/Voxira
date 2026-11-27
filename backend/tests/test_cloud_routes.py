"""Tests for VOXIRA Voice Cloning & Singing Studio Cloud Routes."""

import uuid
import pytest
from fastapi.testclient import TestClient

from backend import config
from backend.main import app
from backend.database import create_user
from backend.security import create_session_token

client = TestClient(app)


@pytest.fixture
def auth_headers():
    user = create_user("Test User", f"test_{uuid.uuid4().hex[:10]}@example.com")
    token = create_session_token(user["id"])
    return {"Cookie": f"{config.SESSION_COOKIE_NAME}={token}"}



def test_voice_cloning_profiles_crud(auth_headers):
    # 1. List profiles (starts empty or with existing)
    resp = client.get("/api/voice-cloning/profiles", headers=auth_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert "profiles" in data

    # 2. Create a new voice profile
    create_resp = client.post(
        "/api/voice-cloning/profiles",
        json={"name": "Test Cloned Voice", "language_label": "English"},
        headers=auth_headers,
    )
    assert create_resp.status_code == 200
    created = create_resp.json()["profile"]
    assert created["name"] == "Test Cloned Voice"
    profile_id = created["id"]

    # 3. List profiles and verify it is present
    list_resp = client.get("/api/voice-cloning/profiles", headers=auth_headers)
    assert any(p["id"] == profile_id for p in list_resp.json()["profiles"])

    # 4. Delete the profile
    del_resp = client.delete(
        f"/api/voice-cloning/profiles/{profile_id}", headers=auth_headers
    )
    assert del_resp.status_code == 200
    assert del_resp.json()["success"] is True


def test_voice_cloning_generate_starts_job(auth_headers):
    resp = client.post(
        "/api/voice-cloning/generate",
        data={
            "profile_id": "prof-1",
            "profile_name": "Test",
            "text": "Hello world",
            "language": "en",
        },
        headers=auth_headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "job_id" in data
    assert data["status"] == "pending"


def test_singing_convert_starts_job(auth_headers):
    resp = client.post(
        "/api/singing/convert",
        files={
            "source_audio": ("source.wav", b"RIFF....WAVEfmt ....data....", "audio/wav"),
            "reference_audio": ("ref.wav", b"RIFF....WAVEfmt ....data....", "audio/wav"),
        },
        headers=auth_headers,
    )
    assert resp.status_code == 200
    data = resp.json()
    assert "job_id" in data
    assert data["status"] == "pending"


def test_singing_jobs_list(auth_headers):
    resp = client.get("/api/singing/jobs", headers=auth_headers)
    assert resp.status_code == 200
    assert "jobs" in resp.json()
