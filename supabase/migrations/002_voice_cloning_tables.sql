-- ============================================================================
-- VOXIRA Voice Cloning Tables & Row Level Security (CLERK COMPATIBLE)
-- Migration: 002_voice_cloning_tables
-- Description: Creates tables for voice cloning feature with Clerk-compatible RLS
-- ============================================================================

-- ============================================================================
-- 1. VOICE PROFILES TABLE
-- Stores metadata about cloned voices
-- ============================================================================

CREATE TABLE IF NOT EXISTS voice_profiles (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    voice_name TEXT NOT NULL,
    provider_name TEXT NOT NULL DEFAULT 'elevenlabs',
    provider_voice_id TEXT,
    status TEXT NOT NULL DEFAULT 'draft',
    consent_status TEXT NOT NULL DEFAULT 'pending',
    source_category TEXT NOT NULL DEFAULT 'my_own_voice',
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    status_updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    
    -- Constraints
    CONSTRAINT valid_status CHECK (status IN ('draft', 'processing', 'ready', 'failed', 'deleted')),
    CONSTRAINT valid_consent_status CHECK (consent_status IN ('draft', 'pending', 'under_review', 'approved', 'revoked', 'rejected')),
    CONSTRAINT valid_source_category CHECK (source_category IN ('my_own_voice', 'authorized_person', 'licensed_voice'))
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_voice_profiles_user_id ON voice_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_voice_profiles_status ON voice_profiles(status);
CREATE INDEX IF NOT EXISTS idx_voice_profiles_consent_status ON voice_profiles(consent_status);
CREATE INDEX IF NOT EXISTS idx_voice_profiles_created_at ON voice_profiles(created_at DESC);

-- Updated timestamp trigger
CREATE OR REPLACE FUNCTION update_voice_profiles_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS voice_profiles_updated_at ON voice_profiles;
CREATE TRIGGER voice_profiles_updated_at
    BEFORE UPDATE ON voice_profiles
    FOR EACH ROW
    EXECUTE FUNCTION update_voice_profiles_updated_at();

-- ============================================================================
-- 2. VOICE RECORDINGS TABLE
-- Stores metadata about original audio recordings
-- ============================================================================

CREATE TABLE IF NOT EXISTS voice_recordings (
    id TEXT PRIMARY KEY,
    voice_profile_id TEXT NOT NULL REFERENCES voice_profiles(id) ON DELETE CASCADE,
    storage_path TEXT NOT NULL,
    file_size BIGINT NOT NULL,
    duration_seconds REAL NOT NULL,
    sample_rate INTEGER NOT NULL,
    format TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    
    -- Constraints
    CONSTRAINT valid_format CHECK (format IN ('wav', 'mp3', 'm4a', 'flac', 'ogg')),
    CONSTRAINT valid_duration CHECK (duration_seconds > 0 AND duration_seconds <= 600),
    CONSTRAINT valid_sample_rate CHECK (sample_rate >= 8000 AND sample_rate <= 96000)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_voice_recordings_profile_id ON voice_recordings(voice_profile_id);

-- ============================================================================
-- 3. CONSENT RECORDS TABLE
-- Stores authorization and consent information
-- ============================================================================

CREATE TABLE IF NOT EXISTS consent_records (
    id TEXT PRIMARY KEY,
    voice_profile_id TEXT NOT NULL REFERENCES voice_profiles(id) ON DELETE CASCADE,
    source_category TEXT NOT NULL,
    consent_text TEXT NOT NULL,
    evidence_storage_path TEXT,
    voice_owner_name TEXT NOT NULL,
    voice_owner_relationship TEXT,
    intended_usage TEXT,
    consent_given_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    verification_status TEXT NOT NULL DEFAULT 'pending',
    verification_notes TEXT,
    verified_by TEXT,
    verified_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    
    -- Constraints
    CONSTRAINT valid_source_category_consent CHECK (source_category IN ('my_own_voice', 'authorized_person', 'licensed_voice')),
    CONSTRAINT valid_verification_status CHECK (verification_status IN ('pending', 'verified', 'rejected', 'revoked'))
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_consent_records_profile_id ON consent_records(voice_profile_id);
CREATE INDEX IF NOT EXISTS idx_consent_records_verification_status ON consent_records(verification_status);

-- ============================================================================
-- 4. VOICE GENERATIONS TABLE
-- Stores TTS generation history using cloned voices
-- ============================================================================

CREATE TABLE IF NOT EXISTS voice_generations (
    id TEXT PRIMARY KEY,
    voice_profile_id TEXT NOT NULL REFERENCES voice_profiles(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    text_input TEXT NOT NULL,
    audio_storage_path TEXT NOT NULL,
    audio_format TEXT NOT NULL DEFAULT 'mp3',
    duration_seconds REAL NOT NULL,
    character_count INTEGER NOT NULL,
    stability REAL DEFAULT 0.5,
    similarity REAL DEFAULT 0.75,
    style REAL DEFAULT 0.0,
    use_speaker_boost BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    
    -- Constraints
    CONSTRAINT valid_audio_format_gen CHECK (audio_format IN ('mp3', 'wav', 'flac')),
    CONSTRAINT valid_stability CHECK (stability >= 0 AND stability <= 1),
    CONSTRAINT valid_similarity CHECK (similarity >= 0 AND similarity <= 1),
    CONSTRAINT valid_style CHECK (style >= 0 AND style <= 1)
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_voice_generations_profile_id ON voice_generations(voice_profile_id);
CREATE INDEX IF NOT EXISTS idx_voice_generations_user_id ON voice_generations(user_id);
CREATE INDEX IF NOT EXISTS idx_voice_generations_created_at ON voice_generations(created_at DESC);

-- ============================================================================
-- 5. AUDIT LOGS TABLE
-- Immutable audit trail for compliance
-- ============================================================================

CREATE TABLE IF NOT EXISTS voice_audit_logs (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    voice_profile_id TEXT REFERENCES voice_profiles(id) ON DELETE SET NULL,
    event_type TEXT NOT NULL,
    event_data JSONB NOT NULL,
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
    
    -- Constraints
    CONSTRAINT valid_event_type CHECK (event_type IN (
        'profile_created', 
        'profile_deleted', 
        'profile_renamed',
        'consent_updated', 
        'consent_revoked',
        'voice_generated',
        'evidence_uploaded',
        'status_changed',
        'authorization_verified',
        'authorization_rejected'
    ))
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_voice_audit_logs_user_id ON voice_audit_logs(user_id);
CREATE INDEX IF NOT EXISTS idx_voice_audit_logs_profile_id ON voice_audit_logs(voice_profile_id);
CREATE INDEX IF NOT EXISTS idx_voice_audit_logs_event_type ON voice_audit_logs(event_type);
CREATE INDEX IF NOT EXISTS idx_voice_audit_logs_created_at ON voice_audit_logs(created_at DESC);

-- Make audit logs immutable (no updates or deletes)
CREATE OR REPLACE FUNCTION prevent_audit_log_modification()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Audit logs are immutable and cannot be modified or deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS prevent_audit_log_update ON voice_audit_logs;
CREATE TRIGGER prevent_audit_log_update
    BEFORE UPDATE ON voice_audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION prevent_audit_log_modification();

DROP TRIGGER IF EXISTS prevent_audit_log_delete ON voice_audit_logs;
CREATE TRIGGER prevent_audit_log_delete
    BEFORE DELETE ON voice_audit_logs
    FOR EACH ROW
    EXECUTE FUNCTION prevent_audit_log_modification();

-- ============================================================================
-- 6. ROW LEVEL SECURITY POLICIES (CLERK COMPATIBLE)
-- Users can only access their own data
-- Backend sets app.current_user_id from Clerk JWT
-- ============================================================================

-- Enable RLS on all tables
ALTER TABLE voice_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE voice_recordings ENABLE ROW LEVEL SECURITY;
ALTER TABLE consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE voice_generations ENABLE ROW LEVEL SECURITY;
ALTER TABLE voice_audit_logs ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- Voice Profiles RLS Policies
-- ============================================================================

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can view own voice profiles" ON voice_profiles;
DROP POLICY IF EXISTS "Users can create own voice profiles" ON voice_profiles;
DROP POLICY IF EXISTS "Users can update own voice profiles" ON voice_profiles;
DROP POLICY IF EXISTS "Users can delete own voice profiles" ON voice_profiles;

-- Users can view only their own voice profiles
CREATE POLICY "Users can view own voice profiles"
    ON voice_profiles
    FOR SELECT
    USING (user_id = current_setting('app.current_user_id', TRUE)::TEXT);

-- Users can insert their own voice profiles
CREATE POLICY "Users can create own voice profiles"
    ON voice_profiles
    FOR INSERT
    WITH CHECK (user_id = current_setting('app.current_user_id', TRUE)::TEXT);

-- Users can update their own voice profiles
CREATE POLICY "Users can update own voice profiles"
    ON voice_profiles
    FOR UPDATE
    USING (user_id = current_setting('app.current_user_id', TRUE)::TEXT)
    WITH CHECK (user_id = current_setting('app.current_user_id', TRUE)::TEXT);

-- Users can delete their own voice profiles
CREATE POLICY "Users can delete own voice profiles"
    ON voice_profiles
    FOR DELETE
    USING (user_id = current_setting('app.current_user_id', TRUE)::TEXT);

-- ============================================================================
-- Voice Recordings RLS Policies
-- ============================================================================

DROP POLICY IF EXISTS "Users can view own voice recordings" ON voice_recordings;
DROP POLICY IF EXISTS "Users can create own voice recordings" ON voice_recordings;
DROP POLICY IF EXISTS "Users can delete own voice recordings" ON voice_recordings;

-- Users can view recordings for their voice profiles
CREATE POLICY "Users can view own voice recordings"
    ON voice_recordings
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM voice_profiles 
            WHERE voice_profiles.id = voice_recordings.voice_profile_id 
            AND voice_profiles.user_id = current_setting('app.current_user_id', TRUE)::TEXT
        )
    );

-- Users can insert recordings for their voice profiles
CREATE POLICY "Users can create own voice recordings"
    ON voice_recordings
    FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM voice_profiles 
            WHERE voice_profiles.id = voice_recordings.voice_profile_id 
            AND voice_profiles.user_id = current_setting('app.current_user_id', TRUE)::TEXT
        )
    );

-- Users can delete recordings for their voice profiles
CREATE POLICY "Users can delete own voice recordings"
    ON voice_recordings
    FOR DELETE
    USING (
        EXISTS (
            SELECT 1 FROM voice_profiles 
            WHERE voice_profiles.id = voice_recordings.voice_profile_id 
            AND voice_profiles.user_id = current_setting('app.current_user_id', TRUE)::TEXT
        )
    );

-- ============================================================================
-- Consent Records RLS Policies
-- ============================================================================

DROP POLICY IF EXISTS "Users can view own consent records" ON consent_records;
DROP POLICY IF EXISTS "Users can create own consent records" ON consent_records;
DROP POLICY IF EXISTS "Users can update own consent records" ON consent_records;

-- Users can view consent records for their voice profiles
CREATE POLICY "Users can view own consent records"
    ON consent_records
    FOR SELECT
    USING (
        EXISTS (
            SELECT 1 FROM voice_profiles 
            WHERE voice_profiles.id = consent_records.voice_profile_id 
            AND voice_profiles.user_id = current_setting('app.current_user_id', TRUE)::TEXT
        )
    );

-- Users can insert consent records for their voice profiles
CREATE POLICY "Users can create own consent records"
    ON consent_records
    FOR INSERT
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM voice_profiles 
            WHERE voice_profiles.id = consent_records.voice_profile_id 
            AND voice_profiles.user_id = current_setting('app.current_user_id', TRUE)::TEXT
        )
    );

-- Users can update consent records for their voice profiles
CREATE POLICY "Users can update own consent records"
    ON consent_records
    FOR UPDATE
    USING (
        EXISTS (
            SELECT 1 FROM voice_profiles 
            WHERE voice_profiles.id = consent_records.voice_profile_id 
            AND voice_profiles.user_id = current_setting('app.current_user_id', TRUE)::TEXT
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM voice_profiles 
            WHERE voice_profiles.id = consent_records.voice_profile_id 
            AND voice_profiles.user_id = current_setting('app.current_user_id', TRUE)::TEXT
        )
    );

-- ============================================================================
-- Voice Generations RLS Policies
-- ============================================================================

DROP POLICY IF EXISTS "Users can view own voice generations" ON voice_generations;
DROP POLICY IF EXISTS "Users can create own voice generations" ON voice_generations;
DROP POLICY IF EXISTS "Users can delete own voice generations" ON voice_generations;

-- Users can view only their own generations
CREATE POLICY "Users can view own voice generations"
    ON voice_generations
    FOR SELECT
    USING (user_id = current_setting('app.current_user_id', TRUE)::TEXT);

-- Users can insert their own generations
CREATE POLICY "Users can create own voice generations"
    ON voice_generations
    FOR INSERT
    WITH CHECK (user_id = current_setting('app.current_user_id', TRUE)::TEXT);

-- Users can delete their own generations
CREATE POLICY "Users can delete own voice generations"
    ON voice_generations
    FOR DELETE
    USING (user_id = current_setting('app.current_user_id', TRUE)::TEXT);

-- ============================================================================
-- Audit Logs RLS Policies
-- ============================================================================

DROP POLICY IF EXISTS "Users can view own audit logs" ON voice_audit_logs;
DROP POLICY IF EXISTS "Service role can insert audit logs" ON voice_audit_logs;

-- Users can view only their own audit logs
CREATE POLICY "Users can view own audit logs"
    ON voice_audit_logs
    FOR SELECT
    USING (user_id = current_setting('app.current_user_id', TRUE)::TEXT);

-- System can insert audit logs (service role bypasses RLS)
CREATE POLICY "Service role can insert audit logs"
    ON voice_audit_logs
    FOR INSERT
    WITH CHECK (true);

-- ============================================================================
-- 7. HELPER FUNCTIONS
-- ============================================================================

-- Function to get voice profile statistics
CREATE OR REPLACE FUNCTION get_user_voice_stats(p_user_id TEXT)
RETURNS TABLE (
    total_profiles BIGINT,
    ready_profiles BIGINT,
    processing_profiles BIGINT,
    total_generations BIGINT,
    total_characters BIGINT
) AS $$
BEGIN
    RETURN QUERY
    SELECT 
        COUNT(DISTINCT vp.id)::BIGINT as total_profiles,
        COUNT(DISTINCT CASE WHEN vp.status = 'ready' THEN vp.id END)::BIGINT as ready_profiles,
        COUNT(DISTINCT CASE WHEN vp.status = 'processing' THEN vp.id END)::BIGINT as processing_profiles,
        COUNT(vg.id)::BIGINT as total_generations,
        COALESCE(SUM(vg.character_count), 0)::BIGINT as total_characters
    FROM voice_profiles vp
    LEFT JOIN voice_generations vg ON vp.id = vg.voice_profile_id
    WHERE vp.user_id = p_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================================
-- 8. COMMENTS FOR DOCUMENTATION
-- ============================================================================

COMMENT ON TABLE voice_profiles IS 'Stores metadata about user-created cloned voices';
COMMENT ON TABLE voice_recordings IS 'Stores metadata about original audio recordings used for voice cloning';
COMMENT ON TABLE consent_records IS 'Stores consent and authorization information for voice cloning';
COMMENT ON TABLE voice_generations IS 'Stores TTS generation history using cloned voices';
COMMENT ON TABLE voice_audit_logs IS 'Immutable audit trail for voice cloning operations';

COMMENT ON COLUMN voice_profiles.status IS 'Current processing status: draft, processing, ready, failed, deleted';
COMMENT ON COLUMN voice_profiles.consent_status IS 'Authorization status: draft, pending, under_review, approved, revoked, rejected';
COMMENT ON COLUMN voice_profiles.source_category IS 'Voice source type: my_own_voice, authorized_person, licensed_voice';

-- ============================================================================
-- Migration Complete
-- ============================================================================
