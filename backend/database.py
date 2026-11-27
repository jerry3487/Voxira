"""VOXIRA persistence layer.

Supports the bundled SQLite database (local development, zero setup) and
PostgreSQL (production) selected via DATABASE_URL. All SQL is written with `?`
placeholders and transparently adapted to `%s` for Postgres, and rows are always
returned as plain dicts.
"""

import json
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from typing import Any, Dict, Iterator, List, Optional

from backend.config import (
    DATABASE_URL,
    DB_PATH,
    DEFAULT_OLLAMA_MODEL,
    DEFAULT_OLLAMA_URL,
    IS_POSTGRES,
    IS_SUPABASE,
)

# ---------------------------------------------------------------------------
# Connection handling
# ---------------------------------------------------------------------------


def _adapt(sql: str) -> str:
    """Translate sqlite-style `?` placeholders to psycopg-style `%s`."""
    return sql.replace("?", "%s") if IS_POSTGRES else sql


@contextmanager
def get_connection() -> Iterator[Any]:
    if IS_POSTGRES:
        import psycopg  # imported lazily; only required when using Postgres
        from psycopg.rows import dict_row

        conn = psycopg.connect(DATABASE_URL, row_factory=dict_row)
        try:
            yield conn
            conn.commit()
        finally:
            conn.close()
    else:
        conn = sqlite3.connect(DB_PATH, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        finally:
            conn.close()


def _execute(conn: Any, sql: str, params: tuple = ()):
    return conn.execute(_adapt(sql), params)


def _as_dict(row: Any) -> Optional[Dict[str, Any]]:
    if row is None:
        return None
    return dict(row)


# ---------------------------------------------------------------------------
# Schema
# ---------------------------------------------------------------------------


def init_db() -> None:
    with get_connection() as conn:
        _execute(
            conn,
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                full_name TEXT NOT NULL,
                email TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """,
        )
        _execute(
            conn,
            """
            CREATE TABLE IF NOT EXISTS generations (
                id TEXT PRIMARY KEY,
                user_id TEXT,
                title TEXT NOT NULL,
                original_text TEXT NOT NULL,
                enhanced_text TEXT,
                enhancement_mode TEXT DEFAULT 'Original Text',
                voice_id TEXT NOT NULL,
                voice_name TEXT NOT NULL,
                language TEXT NOT NULL,
                language_code TEXT NOT NULL,
                model TEXT NOT NULL,
                engine TEXT NOT NULL,
                audio_filename TEXT NOT NULL,
                audio_format TEXT NOT NULL,
                duration_seconds REAL NOT NULL,
                speed REAL NOT NULL,
                paragraph_pause REAL NOT NULL,
                waveform_json TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """,
        )
        # Upgrade databases created before authentication existed.
        _ensure_column(conn, "generations", "user_id", "TEXT")
        # Link local user records to their Clerk identity (identity provider).
        _ensure_column(conn, "users", "clerk_user_id", "TEXT")
        _execute(
            conn,
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_clerk_user_id "
            "ON users (clerk_user_id) WHERE clerk_user_id IS NOT NULL",
        )

        _execute(
            conn,
            """
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
            """,
        )
        _execute(
            conn,
            """
            CREATE TABLE IF NOT EXISTS voice_profiles (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                name TEXT NOT NULL,
                provider_name TEXT NOT NULL DEFAULT 'openvoice_v2',
                language_label TEXT DEFAULT 'Multi-language',
                sample_duration INTEGER,
                consent_confirmed INTEGER NOT NULL DEFAULT 1,
                created_at TEXT NOT NULL
            )
            """,
        )
        _execute(
            conn,
            """
            CREATE TABLE IF NOT EXISTS singing_conversion_jobs (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                source_filename TEXT NOT NULL,
                reference_filename TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                error_message TEXT,
                audio_url TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
        )
        defaults = {
            "default_engine": "kokoro",
            "default_format": "wav",
            "mp3_quality": "high",
            "ollama_url": DEFAULT_OLLAMA_URL,
            "ollama_model": DEFAULT_OLLAMA_MODEL,
            "low_ram_mode": "true",
            "theme": "light",
        }
        for key, val in defaults.items():
            _execute(
                conn,
                "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO NOTHING",
                (key, val),
            )


def _ensure_column(conn: Any, table: str, column: str, column_type: str) -> None:
    """Add a column if it does not already exist (portable, best-effort)."""
    try:
        _execute(conn, f"ALTER TABLE {table} ADD COLUMN {column} {column_type}")
        try:
            conn.commit()
        except Exception:
            pass
    except Exception:
        # Column already exists, or the backend does not support IF-NOT-EXISTS style
        # upgrades for this table. Safe to ignore.
        try:
            conn.rollback()
        except Exception:
            pass


# ---------------------------------------------------------------------------
# Settings (application / machine level)
# ---------------------------------------------------------------------------


def get_settings() -> Dict[str, Any]:
    with get_connection() as conn:
        rows = _execute(conn, "SELECT key, value FROM settings").fetchall()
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
    with get_connection() as conn:
        for key, val in updates.items():
            if key in allowed and val is not None:
                stored = "true" if val is True else ("false" if val is False else str(val))
                _execute(
                    conn,
                    "INSERT INTO settings (key, value) VALUES (?, ?) "
                    "ON CONFLICT (key) DO UPDATE SET value = excluded.value",
                    (key, stored),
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


def create_user(full_name: str, email: str, password_hash: str = "", clerk_user_id: Optional[str] = None) -> Dict[str, Any]:
    user_id = uuid.uuid4().hex
    created_at = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        _execute(
            conn,
            "INSERT INTO users (id, full_name, email, password_hash, clerk_user_id, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?)",
            (user_id, full_name, email, password_hash, clerk_user_id, created_at),
        )
    return {
        "id": user_id,
        "name": full_name,
        "email": email,
        "created_at": created_at,
    }


def get_user_by_clerk_id(clerk_user_id: str) -> Optional[Dict[str, Any]]:
    """Return the local user linked to a Clerk identity, or None."""
    with get_connection() as conn:
        row = _execute(
            conn, "SELECT * FROM users WHERE clerk_user_id = ?", (clerk_user_id,)
        ).fetchone()
    return _as_dict(row)


def link_user_to_clerk(user_id: str, clerk_user_id: str, full_name: Optional[str] = None) -> None:
    """Attach a Clerk identity to an existing local user (link-by-email migration)."""
    with get_connection() as conn:
        if full_name:
            _execute(
                conn,
                "UPDATE users SET clerk_user_id = ?, full_name = ? WHERE id = ?",
                (clerk_user_id, full_name, user_id),
            )
        else:
            _execute(
                conn,
                "UPDATE users SET clerk_user_id = ? WHERE id = ?",
                (clerk_user_id, user_id),
            )


def get_user_by_email(email: str) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        row = _execute(
            conn,
            "SELECT * FROM users WHERE LOWER(email) = LOWER(?)",
            (email,),
        ).fetchone()
    return _as_dict(row)


def get_user_by_id(user_id: str) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        row = _execute(conn, "SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
    user = _as_dict(row)
    return _public_user(user) if user else None


# ---------------------------------------------------------------------------
# Generations (audio history) — always scoped to a user
# ---------------------------------------------------------------------------


def _row_to_dict(row: Any) -> Dict[str, Any]:
    data = dict(row)
    try:
        data["waveform"] = json.loads(data.pop("waveform_json", "[]"))
    except json.JSONDecodeError:
        data["waveform"] = []
    # Never expose internal filesystem paths; expose only a safe API URL
    data["audio_url"] = f"/api/audio/{data['audio_filename']}"
    return data


def insert_generation(record: Dict[str, Any]) -> Dict[str, Any]:
    created_at = record.get("created_at") or datetime.now(timezone.utc).isoformat()
    waveform_json = json.dumps(record.get("waveform", []))
    with get_connection() as conn:
        _execute(
            conn,
            """
            INSERT INTO generations (
                id, user_id, title, original_text, enhanced_text, enhancement_mode,
                voice_id, voice_name, language, language_code, model, engine,
                audio_filename, audio_format, duration_seconds, speed,
                paragraph_pause, waveform_json, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                record["id"],
                record.get("user_id"),
                record["title"],
                record["original_text"],
                record.get("enhanced_text"),
                record.get("enhancement_mode", "Original Text"),
                record["voice_id"],
                record["voice_name"],
                record["language"],
                record["language_code"],
                record["model"],
                record["engine"],
                record["audio_filename"],
                record["audio_format"],
                float(record["duration_seconds"]),
                float(record["speed"]),
                float(record["paragraph_pause"]),
                waveform_json,
                created_at,
            ),
        )
    return get_generation(record["id"], record.get("user_id"))


def list_generations(user_id: str, search: str = "", limit: int = 100) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        if search.strip():
            pattern = f"%{search.strip()}%"
            rows = _execute(
                conn,
                """
                SELECT * FROM generations
                WHERE user_id = ? AND (
                    title LIKE ? OR original_text LIKE ? OR voice_name LIKE ? OR language LIKE ?
                )
                ORDER BY created_at DESC LIMIT ?
                """,
                (user_id, pattern, pattern, pattern, pattern, limit),
            ).fetchall()
        else:
            rows = _execute(
                conn,
                "SELECT * FROM generations WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
                (user_id, limit),
            ).fetchall()
    return [_row_to_dict(r) for r in rows]


def get_generation(generation_id: str, user_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        if user_id is None:
            row = _execute(
                conn, "SELECT * FROM generations WHERE id = ?", (generation_id,)
            ).fetchone()
        else:
            row = _execute(
                conn,
                "SELECT * FROM generations WHERE id = ? AND user_id = ?",
                (generation_id, user_id),
            ).fetchone()
    return _row_to_dict(row) if row else None


def get_generation_owner_by_filename(audio_filename: str) -> Optional[str]:
    """Return the user_id that owns the given audio filename, or None."""
    with get_connection() as conn:
        row = _execute(
            conn,
            "SELECT user_id FROM generations WHERE audio_filename = ?",
            (audio_filename,),
        ).fetchone()
        if row:
            return dict(row).get("user_id")

        # Check singing_conversion_jobs
        singing_row = _execute(
            conn,
            "SELECT user_id FROM singing_conversion_jobs WHERE audio_url LIKE ?",
            (f"%{audio_filename}%",),
        ).fetchone()
        if singing_row:
            return dict(singing_row).get("user_id")

    return None


def rename_generation(generation_id: str, user_id: str, new_title: str) -> Optional[Dict[str, Any]]:
    clean_title = new_title.strip()[:120]
    if not clean_title:
        return None
    with get_connection() as conn:
        cursor = _execute(
            conn,
            "UPDATE generations SET title = ? WHERE id = ? AND user_id = ?",
            (clean_title, generation_id, user_id),
        )
        if cursor.rowcount == 0:
            return None
    return get_generation(generation_id, user_id)


def delete_generation(generation_id: str, user_id: str) -> Optional[str]:
    with get_connection() as conn:
        row = _execute(
            conn,
            "SELECT audio_filename FROM generations WHERE id = ? AND user_id = ?",
            (generation_id, user_id),
        ).fetchone()
        if not row:
            return None
        filename = dict(row)["audio_filename"]
        _execute(
            conn,
            "DELETE FROM generations WHERE id = ? AND user_id = ?",
            (generation_id, user_id),
        )
    return filename


def get_dashboard_stats(user_id: str) -> Dict[str, Any]:
    with get_connection() as conn:
        agg = _execute(
            conn,
            "SELECT COUNT(*) AS total_count, COALESCE(SUM(duration_seconds), 0) AS total_duration "
            "FROM generations WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        char_row = _execute(
            conn,
            "SELECT COALESCE(SUM(LENGTH(original_text)), 0) AS total_chars "
            "FROM generations WHERE user_id = ?",
            (user_id,),
        ).fetchone()
        recent_rows = _execute(
            conn,
            "SELECT * FROM generations WHERE user_id = ? ORDER BY created_at DESC LIMIT 5",
            (user_id,),
        ).fetchall()
    return {
        "total_generations": int(agg["total_count"]),
        "total_duration_seconds": round(float(agg["total_duration"]), 2),
        "total_characters": int(char_row["total_chars"]),
        "recent_generations": [_row_to_dict(r) for r in recent_rows],
    }


def list_voice_profiles(user_id: str) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        rows = _execute(
            conn,
            "SELECT * FROM voice_profiles WHERE user_id = ? ORDER BY created_at DESC",
            (user_id,),
        ).fetchall()
    return [dict(r) for r in rows]


def create_voice_profile(
    user_id: str,
    profile_id: str,
    name: str,
    language_label: str = "Multi-language",
    sample_duration: Optional[int] = None,
) -> Dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        _execute(
            conn,
            """
            INSERT INTO voice_profiles (id, user_id, name, provider_name, language_label, sample_duration, consent_confirmed, created_at)
            VALUES (?, ?, ?, 'openvoice_v2', ?, ?, 1, ?)
            """,
            (profile_id, user_id, name, language_label, sample_duration, now),
        )
    return {
        "id": profile_id,
        "user_id": user_id,
        "name": name,
        "provider_name": "openvoice_v2",
        "language_label": language_label,
        "sample_duration": sample_duration,
        "consent_confirmed": 1,
        "created_at": now,
    }


def delete_voice_profile(user_id: str, profile_id: str) -> bool:
    with get_connection() as conn:
        cursor = _execute(
            conn,
            "DELETE FROM voice_profiles WHERE id = ? AND user_id = ?",
            (profile_id, user_id),
        )
        return cursor.rowcount > 0


def list_singing_jobs(user_id: str) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        rows = _execute(
            conn,
            "SELECT * FROM singing_conversion_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
            (user_id,),
        ).fetchall()
    return [dict(r) for r in rows]


def create_singing_job(
    user_id: str,
    job_id: str,
    source_filename: str,
    reference_filename: str,
) -> Dict[str, Any]:
    now = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        _execute(
            conn,
            """
            INSERT INTO singing_conversion_jobs (id, user_id, source_filename, reference_filename, status, created_at, updated_at)
            VALUES (?, ?, ?, ?, 'pending', ?, ?)
            """,
            (job_id, user_id, source_filename, reference_filename, now, now),
        )
    return {
        "id": job_id,
        "user_id": user_id,
        "source_filename": source_filename,
        "reference_filename": reference_filename,
        "status": "pending",
        "audio_url": None,
        "error_message": None,
        "created_at": now,
    }


def update_singing_job(
    job_id: str,
    status: str,
    audio_url: Optional[str] = None,
    error: Optional[str] = None,
) -> None:
    now = datetime.now(timezone.utc).isoformat()
    with get_connection() as conn:
        _execute(
            conn,
            """
            UPDATE singing_conversion_jobs 
            SET status = ?, audio_url = ?, error_message = ?, updated_at = ?
            WHERE id = ?
            """,
            (status, audio_url, error, now, job_id),
        )



# ---------------------------------------------------------------------------
# Store selection: Supabase (PostgREST) takes precedence over local SQLite
# when SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are configured.
# ---------------------------------------------------------------------------

if IS_SUPABASE:  # noqa: F821  (imported via backend.config below)
    from backend import supabase_db

    init_db = supabase_db.init_db
    get_settings = supabase_db.get_settings
    update_settings = supabase_db.update_settings
    create_user = supabase_db.create_user
    get_user_by_clerk_id = supabase_db.get_user_by_clerk_id
    link_user_to_clerk = supabase_db.link_user_to_clerk
    get_user_by_email = supabase_db.get_user_by_email
    get_user_by_id = supabase_db.get_user_by_id
    insert_generation = supabase_db.insert_generation
    list_generations = supabase_db.list_generations
    get_generation = supabase_db.get_generation
    get_generation_owner_by_filename = supabase_db.get_generation_owner_by_filename
    rename_generation = supabase_db.rename_generation
    delete_generation = supabase_db.delete_generation
    get_dashboard_stats = supabase_db.get_dashboard_stats
    list_voice_profiles = supabase_db.list_voice_profiles
    create_voice_profile = supabase_db.create_voice_profile
    delete_voice_profile = supabase_db.delete_voice_profile
    list_singing_jobs = supabase_db.list_singing_jobs
    create_singing_job = supabase_db.create_singing_job
    update_singing_job = supabase_db.update_singing_job

