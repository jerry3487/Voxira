"""End-to-end API tests for the VOXIRA backend.

These exercise route protection, the Clerk-backed session (media cookie) flow,
user-scoped audio history and the LLM/TTS provider abstractions. They use
FastAPI's TestClient, which runs the real application (including startup
validation) in-process.

Clerk itself is an external identity provider, so these tests authenticate the
same way the backend does for media requests: with a locally signed media token
(see `backend.security.create_session_token`).
"""

import asyncio
import unittest
import uuid

from fastapi.testclient import TestClient

from backend import config
from backend.database import create_user, delete_generation, insert_generation
from backend.main import app
from backend.security import create_session_token
from backend.services.llm_provider import active_provider, enhancement_modes


def _unique_email() -> str:
    return f"test_{uuid.uuid4().hex[:12]}@example.com"


def _login(client: TestClient) -> dict:
    """Create a local user and authenticate the client via the media cookie."""
    email = _unique_email()
    user = create_user("Test User", email)
    client.cookies.set(config.SESSION_COOKIE_NAME, create_session_token(user["id"]))
    return {"email": email, "user": user}


class TestHealth(unittest.TestCase):
    def test_health_is_public(self):
        with TestClient(app) as client:
            resp = client.get("/api/health")
            self.assertEqual(resp.status_code, 200)
            body = resp.json()
            self.assertEqual(body["status"], "ok")
            self.assertIn("tts_provider", body)


class TestRouteProtection(unittest.TestCase):
    def test_protected_routes_require_auth(self):
        with TestClient(app) as client:
            for path in (
                "/api/dashboard",
                "/api/voices",
                "/api/history",
                "/api/settings",
                "/api/models/status",
                "/api/auth/me",
            ):
                resp = client.get(path)
                self.assertEqual(resp.status_code, 401, f"{path} should be protected")


class TestClerkSession(unittest.TestCase):
    def test_media_cookie_authenticates(self):
        with TestClient(app) as client:
            account = _login(client)
            me = client.get("/api/auth/me")
            self.assertEqual(me.status_code, 200)
            self.assertEqual(me.json()["user"]["email"], account["email"])

    def test_logout_clears_media_cookie(self):
        with TestClient(app) as client:
            _login(client)
            self.assertEqual(client.get("/api/auth/me").status_code, 200)
            resp = client.post("/api/auth/logout")
            self.assertEqual(resp.status_code, 200)
            # The server instructs the browser to drop the media cookie (Max-Age=0).
            cleared = resp.headers.get("set-cookie", "")
            self.assertIn(config.SESSION_COOKIE_NAME, cleared)
            self.assertIn("Max-Age=0", cleared)

    def test_invalid_bearer_token_rejected(self):
        with TestClient(app) as client:
            resp = client.get(
                "/api/auth/me", headers={"Authorization": "Bearer not-a-real-jwt"}
            )
            self.assertEqual(resp.status_code, 401)

    def test_sync_requires_valid_clerk_token(self):
        with TestClient(app) as client:
            resp = client.post(
                "/api/auth/sync", headers={"Authorization": "Bearer not-a-real-jwt"}
            )
            self.assertEqual(resp.status_code, 401)

    def test_sync_sets_media_cookie_for_valid_session(self):
        # The media cookie is the contract that lets <audio> stream protected files.
        with TestClient(app) as client:
            account = _login(client)
            resp = client.post("/api/auth/sync")
            self.assertEqual(resp.status_code, 200)
            self.assertEqual(resp.json()["user"]["email"], account["email"])
            self.assertIn(config.SESSION_COOKIE_NAME, resp.cookies)


class TestUserScopedHistory(unittest.TestCase):
    def test_history_is_isolated_per_user(self):
        generation_id = uuid.uuid4().hex
        filename = f"vox_{uuid.uuid4().hex[:12]}.wav"

        with TestClient(app) as owner_client, TestClient(app) as other_client:
            owner = _login(owner_client)
            other = _login(other_client)

            insert_generation(
                {
                    "id": generation_id,
                    "user_id": owner["user"]["id"],
                    "title": "Owner clip",
                    "original_text": "hello world",
                    "voice_id": "af_heart",
                    "voice_name": "Heart",
                    "language": "English (US)",
                    "language_code": "en-US",
                    "model": "kokoro-v1.0-int8",
                    "engine": "kokoro",
                    "audio_filename": filename,
                    "audio_format": "wav",
                    "duration_seconds": 1.0,
                    "speed": 1.0,
                    "paragraph_pause": 0.4,
                    "waveform": [],
                }
            )
            try:
                owner_items = owner_client.get("/api/history").json()["items"]
                self.assertIn(generation_id, [i["id"] for i in owner_items])

                other_items = other_client.get("/api/history").json()["items"]
                self.assertNotIn(generation_id, [i["id"] for i in other_items])

                # Accessing another user's audio must be forbidden, not leaked.
                forbidden = other_client.get(f"/api/audio/{filename}")
                self.assertEqual(forbidden.status_code, 403)

                # Renaming/deleting another user's item must not succeed.
                blocked = other_client.patch(
                    f"/api/history/{generation_id}", json={"title": "hijacked"}
                )
                self.assertEqual(blocked.status_code, 404)
            finally:
                delete_generation(generation_id, owner["user"]["id"])

    def test_audio_filename_traversal_blocked(self):
        with TestClient(app) as client:
            _login(client)
            resp = client.get("/api/audio/..%2F..%2Fetc%2Fpasswd")
            self.assertIn(resp.status_code, (400, 404))


class TestProviders(unittest.TestCase):
    def test_tts_voices_are_local_and_listed(self):
        with TestClient(app) as client:
            _login(client)
            resp = client.get("/api/voices")
            self.assertEqual(resp.status_code, 200)
            body = resp.json()
            self.assertEqual(body["provider"], "local")
            self.assertIsInstance(body["voices"], list)
            self.assertIn("capabilities", body)

    def test_llm_provider_abstraction(self):
        self.assertIn(active_provider(), ("local", "groq", "google"))
        modes = enhancement_modes()["modes"]
        self.assertIsInstance(modes, list)
        self.assertGreater(len(modes), 0)

    def test_cloud_llm_status_shapes(self):
        from backend.services.google_service import check_google_status
        from backend.services.groq_service import check_groq_status

        for coro in (check_groq_status(), check_google_status()):
            status = asyncio.run(coro)
            self.assertIsInstance(status["available"], bool)
            self.assertIsInstance(status["model"], str)

    def test_provider_status_reports_every_provider(self):
        with TestClient(app) as client:
            _login(client)
            body = client.get("/api/enhance/modes").json()
            self.assertIn("providers", body)
            for name in ("local", "groq", "google"):
                self.assertIn(name, body["providers"], f"{name} provider missing")
            self.assertIn(body["provider"], ("local", "groq", "google"))
            # Backwards-compatible alias consumed by the dashboard widgets.
            self.assertIn("ollama", body)

    def test_health_reports_separate_llm_and_tts_providers(self):
        with TestClient(app) as client:
            body = client.get("/api/health").json()
            self.assertIn("llm_provider", body)
            self.assertEqual(body["tts_provider"], "local")


if __name__ == "__main__":
    unittest.main()
