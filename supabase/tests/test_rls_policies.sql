-- ============================================================================
-- RLS POLICY TESTING SCRIPT
-- Tests Row Level Security for Voice Cloning Feature
-- ============================================================================

-- ============================================================================
-- Setup: Create Test Users
-- ============================================================================

-- Clean up any existing test data
DELETE FROM voice_audit_logs WHERE user_id IN ('test_user_alice', 'test_user_bob', 'test_user_charlie');
DELETE FROM voice_generations WHERE user_id IN ('test_user_alice', 'test_user_bob', 'test_user_charlie');
DELETE FROM voice_profiles WHERE user_id IN ('test_user_alice', 'test_user_bob', 'test_user_charlie');
DELETE FROM users WHERE id IN ('test_user_alice', 'test_user_bob', 'test_user_charlie');

-- Insert test users
INSERT INTO users (id, email, full_name, created_at, updated_at)
VALUES 
    ('test_user_alice', 'alice@test.com', 'Alice Test', NOW(), NOW()),
    ('test_user_bob', 'bob@test.com', 'Bob Test', NOW(), NOW()),
    ('test_user_charlie', 'charlie@test.com', 'Charlie Test', NOW(), NOW());

\echo '\n=== Test Users Created ==='
SELECT id, email, full_name FROM users WHERE id LIKE 'test_user_%';

-- ============================================================================
-- Test 1: Voice Profiles RLS - User Isolation
-- ============================================================================

\echo '\n=========================================='
\echo '=== TEST 1: Voice Profiles User Isolation ==='
\echo '=========================================='

-- Set context as Alice
SET LOCAL app.current_user_id = 'test_user_alice';

-- Alice creates a voice profile
INSERT INTO voice_profiles (id, user_id, voice_name, provider_name, status, consent_status, source_category)
VALUES ('vp_alice_1', 'test_user_alice', 'Alice Voice 1', 'elevenlabs', 'ready', 'approved', 'my_own_voice');

\echo '\n--- Alice created profile vp_alice_1 ---'

-- Alice should see her own profile
\echo '\n--- Alice queries her profiles (should see 1) ---'
SELECT id, voice_name, user_id FROM voice_profiles;

-- Set context as Bob
RESET app.current_user_id;
SET LOCAL app.current_user_id = 'test_user_bob';

-- Bob creates his own voice profile
INSERT INTO voice_profiles (id, user_id, voice_name, provider_name, status, consent_status, source_category)
VALUES ('vp_bob_1', 'test_user_bob', 'Bob Voice 1', 'elevenlabs', 'processing', 'pending', 'my_own_voice');

\echo '\n--- Bob created profile vp_bob_1 ---'

-- Bob should only see his own profile (not Alice's)
\echo '\n--- Bob queries his profiles (should see only vp_bob_1, NOT vp_alice_1) ---'
SELECT id, voice_name, user_id FROM voice_profiles;

-- Bob tries to access Alice's profile directly (should fail)
\echo '\n--- Bob attempts to access Alice''s profile by ID (should return 0 rows) ---'
SELECT id, voice_name, user_id FROM voice_profiles WHERE id = 'vp_alice_1';

-- Bob tries to update Alice's profile (should fail silently - no rows affected)
\echo '\n--- Bob attempts to update Alice''s profile (should affect 0 rows) ---'
UPDATE voice_profiles SET voice_name = 'Hacked by Bob' WHERE id = 'vp_alice_1';
\echo 'Rows updated (should be 0):'
SELECT COUNT(*) as rows_updated FROM voice_profiles WHERE id = 'vp_alice_1' AND voice_name = 'Hacked by Bob';

-- Bob tries to delete Alice's profile (should fail silently)
\echo '\n--- Bob attempts to delete Alice''s profile (should affect 0 rows) ---'
DELETE FROM voice_profiles WHERE id = 'vp_alice_1';
\echo 'Profile still exists (should be true):'
RESET app.current_user_id;
SELECT EXISTS(SELECT 1 FROM voice_profiles WHERE id = 'vp_alice_1') as profile_exists;

-- Verify Alice's profile is unchanged
SET LOCAL app.current_user_id = 'test_user_alice';
\echo '\n--- Verify Alice''s profile is unchanged ---'
SELECT id, voice_name, user_id FROM voice_profiles WHERE id = 'vp_alice_1';

-- ============================================================================
-- Test 2: Voice Recordings RLS - Through Voice Profiles Relationship
-- ============================================================================

\echo '\n=========================================='
\echo '=== TEST 2: Voice Recordings User Isolation ==='
\echo '=========================================='

-- Alice adds a recording to her voice profile
RESET app.current_user_id;
SET LOCAL app.current_user_id = 'test_user_alice';

INSERT INTO voice_recordings (id, voice_profile_id, storage_path, file_size, duration_seconds, sample_rate, format)
VALUES ('vr_alice_1', 'vp_alice_1', '/audio/alice_recording.wav', 1024000, 15.5, 48000, 'wav');

\echo '\n--- Alice created recording vr_alice_1 for her profile ---'

-- Alice can see her recordings
\echo '\n--- Alice queries her recordings (should see 1) ---'
SELECT id, voice_profile_id FROM voice_recordings;

-- Switch to Bob's context
RESET app.current_user_id;
SET LOCAL app.current_user_id = 'test_user_bob';

-- Bob tries to access Alice's recording (should fail)
\echo '\n--- Bob attempts to access Alice''s recording (should return 0 rows) ---'
SELECT id, voice_profile_id FROM voice_recordings WHERE id = 'vr_alice_1';

-- Bob tries to insert a recording for Alice's profile (should fail)
\echo '\n--- Bob attempts to insert recording for Alice''s profile (should FAIL) ---'
DO $$
BEGIN
    INSERT INTO voice_recordings (id, voice_profile_id, storage_path, file_size, duration_seconds, sample_rate, format)
    VALUES ('vr_bob_hack', 'vp_alice_1', '/audio/bob_hack.wav', 1024000, 15.5, 48000, 'wav');
    RAISE NOTICE 'ERROR: Bob was able to insert recording for Alice''s profile!';
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'SUCCESS: Bob correctly blocked from inserting recording for Alice''s profile';
END $$;

-- Bob creates recording for his own profile
INSERT INTO voice_recordings (id, voice_profile_id, storage_path, file_size, duration_seconds, sample_rate, format)
VALUES ('vr_bob_1', 'vp_bob_1', '/audio/bob_recording.wav', 2048000, 20.0, 44100, 'mp3');

\echo '\n--- Bob created recording vr_bob_1 for his profile ---'

-- Bob should only see his recording
\echo '\n--- Bob queries his recordings (should see only vr_bob_1) ---'
SELECT id, voice_profile_id FROM voice_recordings;

-- ============================================================================
-- Test 3: Consent Records RLS - Through Voice Profiles Relationship
-- ============================================================================

\echo '\n=========================================='
\echo '=== TEST 3: Consent Records User Isolation ==='
\echo '=========================================='

-- Alice creates consent record
RESET app.current_user_id;
SET LOCAL app.current_user_id = 'test_user_alice';

INSERT INTO consent_records (id, voice_profile_id, source_category, consent_text, voice_owner_name, verification_status)
VALUES ('cr_alice_1', 'vp_alice_1', 'my_own_voice', 'I consent to clone my voice', 'Alice Test', 'verified');

\echo '\n--- Alice created consent record cr_alice_1 ---'

-- Alice can see her consent records
\echo '\n--- Alice queries her consent records (should see 1) ---'
SELECT id, voice_profile_id, voice_owner_name FROM consent_records;

-- Switch to Bob
RESET app.current_user_id;
SET LOCAL app.current_user_id = 'test_user_bob';

-- Bob tries to access Alice's consent record (should fail)
\echo '\n--- Bob attempts to access Alice''s consent record (should return 0 rows) ---'
SELECT id, voice_profile_id, voice_owner_name FROM consent_records WHERE id = 'cr_alice_1';

-- Bob tries to update Alice's consent record (should fail)
\echo '\n--- Bob attempts to update Alice''s consent record (should affect 0 rows) ---'
UPDATE consent_records SET verification_status = 'revoked' WHERE id = 'cr_alice_1';
SELECT COUNT(*) as rows_affected FROM consent_records WHERE id = 'cr_alice_1' AND verification_status = 'revoked';

-- Bob creates his own consent record
INSERT INTO consent_records (id, voice_profile_id, source_category, consent_text, voice_owner_name, verification_status)
VALUES ('cr_bob_1', 'vp_bob_1', 'my_own_voice', 'I consent to clone my voice', 'Bob Test', 'pending');

\echo '\n--- Bob created consent record cr_bob_1 ---'

-- Bob should only see his consent record
\echo '\n--- Bob queries his consent records (should see only cr_bob_1) ---'
SELECT id, voice_profile_id, voice_owner_name FROM consent_records;

-- ============================================================================
-- Test 4: Voice Generations RLS - Direct User Isolation
-- ============================================================================

\echo '\n=========================================='
\echo '=== TEST 4: Voice Generations User Isolation ==='
\echo '=========================================='

-- Alice generates audio with her voice
RESET app.current_user_id;
SET LOCAL app.current_user_id = 'test_user_alice';

INSERT INTO voice_generations (id, voice_profile_id, user_id, text_input, audio_storage_path, audio_format, duration_seconds, character_count)
VALUES ('vg_alice_1', 'vp_alice_1', 'test_user_alice', 'Hello world', '/audio/gen_alice_1.mp3', 'mp3', 2.5, 11);

\echo '\n--- Alice created generation vg_alice_1 ---'

-- Alice can see her generations
\echo '\n--- Alice queries her generations (should see 1) ---'
SELECT id, voice_profile_id, user_id, text_input FROM voice_generations;

-- Switch to Bob
RESET app.current_user_id;
SET LOCAL app.current_user_id = 'test_user_bob';

-- Bob tries to access Alice's generation (should fail)
\echo '\n--- Bob attempts to access Alice''s generation (should return 0 rows) ---'
SELECT id, voice_profile_id, user_id, text_input FROM voice_generations WHERE id = 'vg_alice_1';

-- Bob tries to delete Alice's generation (should fail)
\echo '\n--- Bob attempts to delete Alice''s generation (should affect 0 rows) ---'
DELETE FROM voice_generations WHERE id = 'vg_alice_1';
RESET app.current_user_id;
SELECT EXISTS(SELECT 1 FROM voice_generations WHERE id = 'vg_alice_1') as generation_exists;

-- Bob creates his own generation
SET LOCAL app.current_user_id = 'test_user_bob';
INSERT INTO voice_generations (id, voice_profile_id, user_id, text_input, audio_storage_path, audio_format, duration_seconds, character_count)
VALUES ('vg_bob_1', 'vp_bob_1', 'test_user_bob', 'Test message', '/audio/gen_bob_1.mp3', 'mp3', 3.0, 12);

\echo '\n--- Bob created generation vg_bob_1 ---'

-- Bob should only see his generation
\echo '\n--- Bob queries his generations (should see only vg_bob_1) ---'
SELECT id, voice_profile_id, user_id, text_input FROM voice_generations;

-- ============================================================================
-- Test 5: Audit Logs RLS - User Isolation
-- ============================================================================

\echo '\n=========================================='
\echo '=== TEST 5: Audit Logs User Isolation ==='
\echo '=========================================='

-- Create audit logs for both users (using service role permissions)
RESET app.current_user_id;

INSERT INTO voice_audit_logs (id, user_id, voice_profile_id, event_type, event_data)
VALUES 
    ('al_alice_1', 'test_user_alice', 'vp_alice_1', 'profile_created', '{"voice_name": "Alice Voice 1"}'::jsonb),
    ('al_bob_1', 'test_user_bob', 'vp_bob_1', 'profile_created', '{"voice_name": "Bob Voice 1"}'::jsonb);

\echo '\n--- Audit logs created for both users ---'

-- Alice checks her audit logs
SET LOCAL app.current_user_id = 'test_user_alice';
\echo '\n--- Alice queries her audit logs (should see only al_alice_1) ---'
SELECT id, user_id, event_type FROM voice_audit_logs;

-- Bob checks his audit logs
RESET app.current_user_id;
SET LOCAL app.current_user_id = 'test_user_bob';
\echo '\n--- Bob queries his audit logs (should see only al_bob_1) ---'
SELECT id, user_id, event_type FROM voice_audit_logs;

-- Test audit log immutability
\echo '\n--- Test audit log immutability (should FAIL with error) ---'
DO $$
BEGIN
    UPDATE voice_audit_logs SET event_type = 'profile_deleted' WHERE id = 'al_bob_1';
    RAISE NOTICE 'ERROR: Audit log was modified!';
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'SUCCESS: Audit log modification correctly blocked: %', SQLERRM;
END $$;

\echo '\n--- Test audit log deletion (should FAIL with error) ---'
DO $$
BEGIN
    DELETE FROM voice_audit_logs WHERE id = 'al_bob_1';
    RAISE NOTICE 'ERROR: Audit log was deleted!';
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'SUCCESS: Audit log deletion correctly blocked: %', SQLERRM;
END $$;

-- ============================================================================
-- Test 6: CASCADE DELETE Behavior
-- ============================================================================

\echo '\n=========================================='
\echo '=== TEST 6: CASCADE DELETE Behavior ==='
\echo '=========================================='

-- Create third user with complete data
RESET app.current_user_id;
SET LOCAL app.current_user_id = 'test_user_charlie';

-- Charlie creates a voice profile
INSERT INTO voice_profiles (id, user_id, voice_name, provider_name, status, consent_status, source_category)
VALUES ('vp_charlie_1', 'test_user_charlie', 'Charlie Voice 1', 'elevenlabs', 'ready', 'approved', 'my_own_voice');

-- Charlie adds recording
INSERT INTO voice_recordings (id, voice_profile_id, storage_path, file_size, duration_seconds, sample_rate, format)
VALUES ('vr_charlie_1', 'vp_charlie_1', '/audio/charlie_recording.wav', 1024000, 15.5, 48000, 'wav');

-- Charlie adds consent record
INSERT INTO consent_records (id, voice_profile_id, source_category, consent_text, voice_owner_name, verification_status)
VALUES ('cr_charlie_1', 'vp_charlie_1', 'my_own_voice', 'I consent', 'Charlie Test', 'verified');

-- Charlie creates generation
INSERT INTO voice_generations (id, voice_profile_id, user_id, text_input, audio_storage_path, audio_format, duration_seconds, character_count)
VALUES ('vg_charlie_1', 'vp_charlie_1', 'test_user_charlie', 'Test audio', '/audio/gen_charlie_1.mp3', 'mp3', 2.5, 10);

\echo '\n--- Charlie created profile with recording, consent, and generation ---'

-- Verify all records exist
\echo '\n--- Before deletion: Charlie''s related records ---'
SELECT 'voice_profiles' as table_name, COUNT(*) as count FROM voice_profiles WHERE id = 'vp_charlie_1'
UNION ALL
SELECT 'voice_recordings', COUNT(*) FROM voice_recordings WHERE voice_profile_id = 'vp_charlie_1'
UNION ALL
SELECT 'consent_records', COUNT(*) FROM consent_records WHERE voice_profile_id = 'vp_charlie_1'
UNION ALL
SELECT 'voice_generations', COUNT(*) FROM voice_generations WHERE voice_profile_id = 'vp_charlie_1';

-- Charlie deletes his voice profile
\echo '\n--- Charlie deletes his voice profile ---'
DELETE FROM voice_profiles WHERE id = 'vp_charlie_1';

-- Verify CASCADE DELETE removed related records
\echo '\n--- After deletion: Charlie''s related records (should all be 0) ---'
RESET app.current_user_id;
SELECT 'voice_profiles' as table_name, COUNT(*) as count FROM voice_profiles WHERE id = 'vp_charlie_1'
UNION ALL
SELECT 'voice_recordings', COUNT(*) FROM voice_recordings WHERE voice_profile_id = 'vp_charlie_1'
UNION ALL
SELECT 'consent_records', COUNT(*) FROM consent_records WHERE voice_profile_id = 'vp_charlie_1'
UNION ALL
SELECT 'voice_generations', COUNT(*) FROM voice_generations WHERE voice_profile_id = 'vp_charlie_1';

-- ============================================================================
-- Test 7: Cross-User Data Access Attempts
-- ============================================================================

\echo '\n=========================================='
\echo '=== TEST 7: Cross-User Data Access Prevention ==='
\echo '=========================================='

-- Bob tries to access Alice's data through joins
RESET app.current_user_id;
SET LOCAL app.current_user_id = 'test_user_bob';

\echo '\n--- Bob attempts to join voice_profiles with voice_recordings to access Alice''s data ---'
SELECT vp.id as profile_id, vr.id as recording_id, vp.user_id
FROM voice_profiles vp
LEFT JOIN voice_recordings vr ON vp.id = vr.voice_profile_id
WHERE vp.user_id = 'test_user_alice';
\echo '(Should return 0 rows due to RLS on voice_profiles)'

\echo '\n--- Bob attempts to query voice_recordings directly for Alice''s profile ---'
SELECT id, voice_profile_id FROM voice_recordings WHERE voice_profile_id = 'vp_alice_1';
\echo '(Should return 0 rows due to RLS policy checking profile ownership)'

\echo '\n--- Bob attempts to query consent_records for Alice''s profile ---'
SELECT id, voice_profile_id FROM consent_records WHERE voice_profile_id = 'vp_alice_1';
\echo '(Should return 0 rows due to RLS policy checking profile ownership)'

-- ============================================================================
-- Test Summary
-- ============================================================================

\echo '\n=========================================='
\echo '=== TEST SUMMARY ==='
\echo '=========================================='

RESET app.current_user_id;

\echo '\n--- Final Data Count Per User ---'
SELECT 
    u.id as user_id,
    u.full_name,
    COUNT(DISTINCT vp.id) as voice_profiles,
    COUNT(DISTINCT vr.id) as voice_recordings,
    COUNT(DISTINCT cr.id) as consent_records,
    COUNT(DISTINCT vg.id) as voice_generations,
    COUNT(DISTINCT al.id) as audit_logs
FROM users u
LEFT JOIN voice_profiles vp ON u.id = vp.user_id
LEFT JOIN voice_recordings vr ON vp.id = vr.voice_profile_id
LEFT JOIN consent_records cr ON vp.id = cr.voice_profile_id
LEFT JOIN voice_generations vg ON u.id = vg.user_id
LEFT JOIN voice_audit_logs al ON u.id = al.user_id
WHERE u.id LIKE 'test_user_%'
GROUP BY u.id, u.full_name
ORDER BY u.id;

\echo '\n=========================================='
\echo '=== ALL TESTS COMPLETED ==='
\echo '=========================================='
\echo '\nExpected Results:'
\echo '- Alice should have: 1 profile, 1 recording, 1 consent, 1 generation, 1 audit log'
\echo '- Bob should have: 1 profile, 1 recording, 1 consent, 1 generation, 1 audit log'
\echo '- Charlie should have: 0 of everything (CASCADE DELETE removed all)'
\echo '\nAll cross-user access attempts should have been blocked by RLS policies.'

-- ============================================================================
-- Cleanup (Optional - comment out to keep test data)
-- ============================================================================

-- \echo '\n--- Cleaning up test data ---'
-- DELETE FROM voice_audit_logs WHERE user_id LIKE 'test_user_%';
-- DELETE FROM voice_generations WHERE user_id LIKE 'test_user_%';
-- DELETE FROM voice_profiles WHERE user_id LIKE 'test_user_%';
-- DELETE FROM users WHERE id LIKE 'test_user_%';
-- \echo 'Test data cleaned up'
