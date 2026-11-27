"""Supabase (PostgREST) persistence adapter.

When ``SUPABASE_URL`` and ``SUPABASE_SERVICE_ROLE_KEY`` are configured, the
backend uses Supabase's PostgREST API instead of the local SQLite database.
The service-role key bypasses Row Level Security, so all user-scoped
filtering must still be enforced by the application (which it is).

This module exposes the same function signatures as ``backend.database`` so
the rest of the backend does not need to know which store is in use.
"""

import json
import logging
from typing import Any, Dict, List, Optional

import httpx

from backend import config

logger = logging.getLogger("voxira.supabase")

_BASE_URL = f"{config.SUPABASE_URL.rstrip('/')}/rest/v1"
_HEADERS = {
    "apikey": config.SUPABASE_SERVICE_ROLE_KEY,
    "Authorization": f"Bearer {config.SUPABASE_SERVICE_ROLE_KEY}",
    "Content-Type": "application/json",
    "Prefer": "return=representation",
}
_TIMEOUT = 15.0

_client_instance: Optional[httpx.Client] = None


def _client() -> httpx.Client:
    global _client_instance
    if _client_instance is None:
        _client_instance = httpx.Client(
            base_url=_BASE_URL,
            headers=_HEADERS,
            timeout=_TIMEOUT,
        )
    return _client_instance


def _raise_for_status(resp: httpx.Response, context: str) -> None:
    if resp.status_code >= 400:
        logger.error("Supabase %s failed: %s %s", context, resp.status_code, resp.text)
        raise RuntimeError(
            f"Supabase {context} failed ({resp.status_code}): {resp.text[:200]}"
        )


def _get(path: str, params: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
    resp = _client().get(path, params=params or {})
    _raise_for_status(resp, f"GET {path}")
    data = resp.json()
    return data if isinstance(data, list) else [data]


def _post(path: str, body: Dict[str, Any], prefer: Optional[str] = None) -> List[Dict[str, Any]]:
    headers = dict(_HEADERS)
    if prefer:
        headers["Prefer"] = prefer
    resp = _client().post(path, json=body, headers=headers)
    _raise_for_status(resp, f"POST {path}")
    
    # Handle empty response body (e.g., 201 Created with return=minimal)
    if not resp.content or len(resp.content.strip()) == 0:
        return []
    
    try:
        data = resp.json()
        return data if isinstance(data, list) else [data]
    except json.JSONDecodeError:
        logger.warning("POST %s returned non-JSON response: %s", path, resp.text[:100])
        return []


def _patch(path: str, body: Dict[str, Any], params: Optional[Dict[str, Any]] = None) -> List[Dict[str, Any]]:
    resp = _client().patch(path, json=body, params=params or {})
    _raise_for_status(resp, f"PATCH {path}")
    data = resp.json()
    return data if isinstance(data, list) else [data]


def _delete(path: str, params: Optional[Dict[str, Any]] = None) -> None:
    resp = _client().delete(path, params=params or {})
    _raise_for_status(resp, f"DELETE {path}")


# ---------------------------------------------------------------------------
# Schema
# ---------------------------------------------------------------------------


def init_db() -> None:
    """Tables are managed via Supabase migrations; nothing to create here."""
    # Ensure the default settings rows exist (idempotent upsert).
    defaults = {
        "default_engine": "kokoro",
        "default_format": "wav",
        "mp3_quality": "high",
        "ollama_url": config.DEFAULT_OLLAMA_URL,
        "ollama_model": config.DEFAULT_OLLAMA_MODEL,
        "low_ram_mode": "true",
        "theme": "light",
    }
    for key, value in defaults.items():
        try:
            _post(
                "/settings",
                {"key": key, "value": value},
                prefer="resolution=merge-duplicates,return=minimal",
            )
        except Exception as e:
            logger.warning("Could not initialize setting '%s': %s", key, e)


# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------


def get_settings() -> Dict[str, Any]:
    rows = _get("/settings", {"select": "key,value"})
    result = {row["key"]: row["value"] for row in rows}
    result["low_ram_mode"] = result.get("low_ram_mode", "true") == "true"
    return result


def update_settings(updates: Dict[str, Any]) -> Dict[str, Any]:
    allowed = {
        "default_engine",
        "default_format",
        "mp3_quality",
        "ollama_url",
        "ollama_model",
        "low_ram_mode",
        "theme",
    }
    for key, val in updates.items():
        if key in allowed and val is not None:
            stored = "true" if val is True else ("false" if val is False else str(val))
            _post(
                "/settings",
                {"key": key, "value": stored},
                prefer="resolution=merge-duplicates,return=minimal",
            )
    return get_settings()


# ---------------------------------------------------------------------------
# Users
# ---------------------------------------------------------------------------


def _public_user(row: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["full_name"],
        "email": row["email"],
        "created_at": row["created_at"],
    }


def create_user(
    full_name: str,
    email: str,
    password_hash: str = "",
    clerk_user_id: Optional[str] = None,
) -> Dict[str, Any]:
    import uuid
    from datetime import datetime, timezone

    user_id = uuid.uuid4().hex
    created_at = datetime.now(timezone.utc).isoformat()
    rows = _post(
        "/users",
        {
            "id": user_id,
            "full_name": full_name,
            "email": email,
            "password_hash": password_hash,
            "clerk_user_id": clerk_user_id,
            "created_at": created_at,
        },
    )
    created = rows[0] if rows else {
        "id": user_id, "full_name": full_name, "email": email, "created_at": created_at,
    }
    return {
        "id": created["id"],
        "name": created["full_name"],
        "email": created["email"],
        "created_at": created["created_at"],
    }


def get_user_by_clerk_id(clerk_user_id: str) -> Optional[Dict[str, Any]]:
    rows = _get("/users", {"clerk_user_id": f"eq.{clerk_user_id}"})
    return rows[0] if rows else None


def link_user_to_clerk(
    user_id: str, clerk_user_id: str, full_name: Optional[str] = None
) -> None:
    body: Dict[str, Any] = {"clerk_user_id": clerk_user_id}
    if full_name:
        body["full_name"] = full_name
    _patch("/users", body, {"id": f"eq.{user_id}"})


def get_user_by_email(email: str) -> Optional[Dict[str, Any]]:
    rows = _get("/users", {"email": f"ilike.{email}"})
    return rows[0] if rows else None


def get_user_by_id(user_id: str) -> Optional[Dict[str, Any]]:
    rows = _get("/users", {"id": f"eq.{user_id}"})
    if not rows:
        return None
    return _public_user(rows[0])


# ---------------------------------------------------------------------------
# Generations
# ---------------------------------------------------------------------------


def _row_to_dict(row: Dict[str, Any]) -> Dict[str, Any]:
    data = dict(row)
    try:
        data["waveform"] = json.loads(data.pop("waveform_json", "[]"))
    except json.JSONDecodeError:
        data["waveform"] = []
    data["audio_url"] = f"/api/audio/{data['audio_filename']}"
    return data


def insert_generation(record: Dict[str, Any]) -> Dict[str, Any]:
    from datetime import datetime, timezone

    created_at = record.get("created_at") or datetime.now(timezone.utc).isoformat()
    waveform_json = json.dumps(record.get("waveform", []))
    body = {
        "id": record["id"],
        "user_id": record.get("user_id"),
        "title": record["title"],
        "original_text": record["original_text"],
        "enhanced_text": record.get("enhanced_text"),
        "enhancement_mode": record.get("enhancement_mode", "Original Text"),
        "voice_id": record["voice_id"],
        "voice_name": record["voice_name"],
        "language": record["language"],
        "language_code": record["language_code"],
        "model": record["model"],
        "engine": record["engine"],
        "audio_filename": record["audio_filename"],
        "audio_format": record["audio_format"],
        "duration_seconds": float(record["duration_seconds"]),
        "speed": float(record["speed"]),
        "paragraph_pause": float(record["paragraph_pause"]),
        "waveform_json": waveform_json,
        "created_at": created_at,
    }
    _post("/generations", body, prefer="return=minimal")
    return get_generation(record["id"], record.get("user_id"))


def list_generations(user_id: str, search: str = "", limit: int = 100) -> List[Dict[str, Any]]:
    params: Dict[str, Any] = {
        "user_id": f"eq.{user_id}",
        "order": "created_at.desc",
        "limit": limit,
    }
    if search.strip():
        pattern = f"%{search.strip()}%"
        params["or"] = (
            f"(title.ilike.{pattern},"
            f"original_text.ilike.{pattern},"
            f"voice_name.ilike.{pattern},"
            f"language.ilike.{pattern})"
        )
    rows = _get("/generations", params)
    return [_row_to_dict(r) for r in rows]


def get_generation(
    generation_id: str, user_id: Optional[str] = None
) -> Optional[Dict[str, Any]]:
    params: Dict[str, Any] = {"id": f"eq.{generation_id}"}
    if user_id is not None:
        params["user_id"] = f"eq.{user_id}"
    rows = _get("/generations", params)
    return _row_to_dict(rows[0]) if rows else None


def get_generation_owner_by_filename(audio_filename: str) -> Optional[str]:
    rows = _get(
        "/generations",
        {"audio_filename": f"eq.{audio_filename}", "select": "user_id"},
    )
    if rows:
        return rows[0].get("user_id")

    # Check singing_conversion_jobs
    singing_rows = _get(
        "/singing_conversion_jobs",
        {"audio_url": f"like.*{audio_filename}*", "select": "user_id"},
    )
    if singing_rows:
        return singing_rows[0].get("user_id")

    return None


def rename_generation(
    generation_id: str, user_id: str, new_title: str
) -> Optional[Dict[str, Any]]:
    clean_title = new_title.strip()[:120]
    if not clean_title:
        return None
    _patch(
        "/generations",
        {"title": clean_title},
        {"id": f"eq.{generation_id}", "user_id": f"eq.{user_id}"},
    )
    return get_generation(generation_id, user_id)


def delete_generation(generation_id: str, user_id: str) -> Optional[str]:
    rows = _get(
        "/generations",
        {
            "id": f"eq.{generation_id}",
            "user_id": f"eq.{user_id}",
            "select": "audio_filename",
        },
    )
    if not rows:
        return None
    filename = rows[0]["audio_filename"]
    _delete("/generations", {"id": f"eq.{generation_id}", "user_id": f"eq.{user_id}"})
    return filename


def get_dashboard_stats(user_id: str) -> Dict[str, Any]:
    rows = _get(
        "/generations",
        {"user_id": f"eq.{user_id}", "order": "created_at.desc"},
    )
    total_count = len(rows)
    total_duration = sum(float(r.get("duration_seconds") or 0) for r in rows)
    total_chars = sum(len(r.get("original_text") or "") for r in rows)
    recent = [_row_to_dict(r) for r in rows[:5]]
    return {
        "total_generations": total_count,
        "total_duration_seconds": round(total_duration, 2),
        "total_characters": total_chars,
        "recent_generations": recent,
    }


def list_voice_profiles(user_id: str) -> List[Dict[str, Any]]:
    try:
        rows = _get("/voice_profiles", {"user_id": f"eq.{user_id}", "order": "created_at.desc"})
        return [
            {
                "id": r["id"],
                "name": r.get("voice_name", "Untitled"),
                "language_label": "Multi-language",
                "sample_duration": None,
                "created_at": r.get("created_at"),
            }
            for r in rows
        ]
    except Exception as exc:
        logger.warning("Could not fetch voice_profiles from Supabase: %s", exc)
        return []


def create_voice_profile(
    user_id: str,
    profile_id: str,
    name: str,
    language_label: str = "Multi-language",
    sample_duration: Optional[int] = None,
) -> Dict[str, Any]:
    record = {
        "id": profile_id,
        "user_id": user_id,
        "voice_name": name,
        "provider_name": "openvoice_v2",
        "status": "ready",
        "consent_status": "approved",
        "source_category": "my_own_voice",
    }
    try:
        rows = _post("/voice_profiles", record)
        res = rows[0] if rows else record
        return {
            "id": res.get("id", profile_id),
            "name": res.get("voice_name", name),
            "language_label": language_label,
            "sample_duration": sample_duration,
            "created_at": res.get("created_at"),
        }
    except Exception as exc:
        logger.warning("Could not create voice profile in Supabase: %s", exc)
        return {
            "id": profile_id,
            "name": name,
            "language_label": language_label,
            "sample_duration": sample_duration,
            "created_at": None,
        }


def delete_voice_profile(user_id: str, profile_id: str) -> bool:
    try:
        _delete("/voice_profiles", {"id": f"eq.{profile_id}", "user_id": f"eq.{user_id}"})
        return True
    except Exception as exc:
        logger.warning("Could not delete voice profile from Supabase: %s", exc)
        return False


def list_singing_jobs(user_id: str) -> List[Dict[str, Any]]:
    try:
        rows = _get("/singing_conversion_jobs", {"user_id": f"eq.{user_id}", "order": "created_at.desc", "limit": "50"})
        return rows
    except Exception as exc:
        logger.warning("Could not fetch singing_conversion_jobs from Supabase: %s", exc)
        return []


def create_singing_job(
    user_id: str,
    job_id: str,
    source_filename: str,
    reference_filename: str,
) -> Dict[str, Any]:
    record = {
        "id": job_id,
        "user_id": user_id,
        "source_audio_filename": source_filename,
        "reference_audio_filename": reference_filename,
        "status": "pending",
        "model_name": "seed-vc",
    }
    try:
        rows = _post("/singing_conversion_jobs", record)
        return rows[0] if rows else record
    except Exception as exc:
        logger.warning("Could not create singing job in Supabase: %s", exc)
        return record


def update_singing_job(
    job_id: str,
    status: str,
    audio_url: Optional[str] = None,
    error: Optional[str] = None,
) -> None:
    updates: Dict[str, Any] = {"status": status}
    if audio_url:
        updates["converted_audio_url"] = audio_url
    if error:
        updates["error_message"] = error
    try:
        _patch("/singing_conversion_jobs", updates, {"id": f"eq.{job_id}"})
    except Exception as exc:
        logger.warning("Could not update singing job in Supabase: %s", exc)


