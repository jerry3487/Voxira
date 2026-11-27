-- VOXIRA — initial Supabase schema
-- Creates the tables the FastAPI backend expects, mirroring the bundled
-- SQLite schema so the existing database.py functions keep working.

-- Users (identity is owned by Clerk; we keep a local row for audio history).
CREATE TABLE IF NOT EXISTS public.users (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL DEFAULT '',
    clerk_user_id TEXT,
    created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_clerk_user_id
    ON public.users (clerk_user_id)
    WHERE clerk_user_id IS NOT NULL;

-- Audio generation history (always scoped to a user).
CREATE TABLE IF NOT EXISTS public.generations (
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
);

CREATE INDEX IF NOT EXISTS idx_generations_user_id
    ON public.generations (user_id);

CREATE INDEX IF NOT EXISTS idx_generations_audio_filename
    ON public.generations (audio_filename);

-- Application / machine-level settings.
CREATE TABLE IF NOT EXISTS public.settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

INSERT INTO public.settings (key, value) VALUES
    ('default_engine', 'kokoro'),
    ('default_format', 'wav'),
    ('mp3_quality', 'high'),
    ('ollama_url', 'http://127.0.0.1:11434'),
    ('ollama_model', 'llama3.2:3b'),
    ('low_ram_mode', 'true'),
    ('theme', 'light')
ON CONFLICT (key) DO NOTHING;
