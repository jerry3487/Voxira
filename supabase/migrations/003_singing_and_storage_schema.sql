-- ============================================================================
-- VOXIRA Singing Voice Studio & Private Storage Schema
-- Migration: 003_singing_and_storage_schema
-- Description: Adds tables for Seed-VC singing voice conversion, audio rights confirmations,
--              and configures private Supabase storage buckets with RLS.
-- ============================================================================

-- 1. Ensure provider_name defaults to open-source OpenVoice V2 instead of any paid service
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns 
        WHERE table_name = 'voice_profiles' AND column_name = 'provider_name'
    ) THEN
        ALTER TABLE voice_profiles ALTER COLUMN provider_name SET DEFAULT 'openvoice_v2';
    END IF;
END $$;

-- ============================================================================
-- 2. SINGING CONVERSION JOBS TABLE
-- Stores singing voice conversion requests using Seed-VC
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.singing_conversion_jobs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    source_audio_filename TEXT NOT NULL,
    source_storage_path TEXT,
    reference_audio_filename TEXT NOT NULL,
    reference_storage_path TEXT,
    converted_audio_url TEXT,
    converted_storage_path TEXT,
    model_name TEXT NOT NULL DEFAULT 'seed-vc',
    status TEXT NOT NULL DEFAULT 'pending',
    error_message TEXT,
    duration_seconds REAL,
    processing_time_seconds REAL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

    -- Constraints
    CONSTRAINT valid_singing_status CHECK (
        status IN ('pending', 'queued', 'processing', 'completed', 'failed', 'cancelled', 'quota_exhausted')
    )
);

CREATE INDEX IF NOT EXISTS idx_singing_jobs_user_id ON public.singing_conversion_jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_singing_jobs_status ON public.singing_conversion_jobs(status);
CREATE INDEX IF NOT EXISTS idx_singing_jobs_created_at ON public.singing_conversion_jobs(created_at DESC);

-- ============================================================================
-- 3. AUDIO RIGHTS CONFIRMATIONS TABLE
-- Legal consent and rights records for singing voice conversion
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.audio_rights_confirmations (
    id TEXT PRIMARY KEY,
    job_id TEXT NOT NULL REFERENCES public.singing_conversion_jobs(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    composition_rights BOOLEAN NOT NULL DEFAULT FALSE,
    lyrics_rights BOOLEAN NOT NULL DEFAULT FALSE,
    recording_rights BOOLEAN NOT NULL DEFAULT FALSE,
    target_voice_authorized BOOLEAN NOT NULL DEFAULT FALSE,
    confirmation_ip TEXT,
    user_agent TEXT,
    confirmed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),

    -- Enforce that all rights must be attested true for valid confirmation
    CONSTRAINT all_rights_attested CHECK (
        composition_rights = TRUE AND 
        lyrics_rights = TRUE AND 
        recording_rights = TRUE AND 
        target_voice_authorized = TRUE
    )
);

CREATE INDEX IF NOT EXISTS idx_audio_rights_job_id ON public.audio_rights_confirmations(job_id);
CREATE INDEX IF NOT EXISTS idx_audio_rights_user_id ON public.audio_rights_confirmations(user_id);

-- ============================================================================
-- 4. ROW LEVEL SECURITY (RLS) FOR SINGING TABLES
-- ============================================================================

ALTER TABLE public.singing_conversion_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audio_rights_confirmations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own singing jobs" ON public.singing_conversion_jobs;
CREATE POLICY "Users can view own singing jobs"
    ON public.singing_conversion_jobs
    FOR SELECT
    USING (user_id = current_setting('app.current_user_id', TRUE)::TEXT);

DROP POLICY IF EXISTS "Users can create own singing jobs" ON public.singing_conversion_jobs;
CREATE POLICY "Users can create own singing jobs"
    ON public.singing_conversion_jobs
    FOR INSERT
    WITH CHECK (user_id = current_setting('app.current_user_id', TRUE)::TEXT);

DROP POLICY IF EXISTS "Users can update own singing jobs" ON public.singing_conversion_jobs;
CREATE POLICY "Users can update own singing jobs"
    ON public.singing_conversion_jobs
    FOR UPDATE
    USING (user_id = current_setting('app.current_user_id', TRUE)::TEXT);

DROP POLICY IF EXISTS "Users can delete own singing jobs" ON public.singing_conversion_jobs;
CREATE POLICY "Users can delete own singing jobs"
    ON public.singing_conversion_jobs
    FOR DELETE
    USING (user_id = current_setting('app.current_user_id', TRUE)::TEXT);

-- Rights confirmations policies
DROP POLICY IF EXISTS "Users can view own rights confirmations" ON public.audio_rights_confirmations;
CREATE POLICY "Users can view own rights confirmations"
    ON public.audio_rights_confirmations
    FOR SELECT
    USING (user_id = current_setting('app.current_user_id', TRUE)::TEXT);

DROP POLICY IF EXISTS "Users can insert own rights confirmations" ON public.audio_rights_confirmations;
CREATE POLICY "Users can insert own rights confirmations"
    ON public.audio_rights_confirmations
    FOR INSERT
    WITH CHECK (user_id = current_setting('app.current_user_id', TRUE)::TEXT);

-- ============================================================================
-- 5. STORAGE BUCKETS CONFIGURATION (PRIVATE ACCESS)
-- Creates private buckets for voice samples, generated speech, singing source and output
-- ============================================================================

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'storage') THEN
        -- Insert private buckets if storage schema exists
        INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        VALUES 
            ('voice-samples', 'voice-samples', FALSE, 20971520, ARRAY['audio/wav', 'audio/mpeg', 'audio/flac', 'audio/ogg', 'audio/x-m4a']),
            ('generated-speech', 'generated-speech', FALSE, 52428800, ARRAY['audio/wav', 'audio/mpeg']),
            ('singing-source', 'singing-source', FALSE, 52428800, ARRAY['audio/wav', 'audio/mpeg', 'audio/flac', 'audio/ogg']),
            ('singing-output', 'singing-output', FALSE, 52428800, ARRAY['audio/wav', 'audio/mpeg'])
        ON CONFLICT (id) DO UPDATE SET
            public = FALSE,
            file_size_limit = EXCLUDED.file_size_limit,
            allowed_mime_types = EXCLUDED.allowed_mime_types;
    END IF;
END $$;
