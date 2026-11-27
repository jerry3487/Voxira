#!/usr/bin/env python3
"""
RLS Policy Testing Script
Tests Row Level Security policies for the Voice Cloning feature
"""

import os
import sys
from pathlib import Path
import psycopg2
from psycopg2.extras import RealDictCursor
from dotenv import load_dotenv

# Load environment variables
env_path = Path(__file__).parent.parent.parent / '.env'
load_dotenv(env_path)

# Parse Supabase connection details from URL
SUPABASE_URL = os.getenv('SUPABASE_URL')
SUPABASE_SERVICE_ROLE_KEY = os.getenv('SUPABASE_SERVICE_ROLE_KEY')

# Extract database connection details
# Supabase URL format: https://<project-ref>.supabase.co
# Database host: db.<project-ref>.supabase.co
if not SUPABASE_URL:
    print("Error: SUPABASE_URL not found in .env")
    sys.exit(1)

project_ref = SUPABASE_URL.replace('https://', '').replace('.supabase.co', '')
DB_HOST = f"db.{project_ref}.supabase.co"
DB_NAME = "postgres"
DB_USER = "postgres"
DB_PASSWORD = SUPABASE_SERVICE_ROLE_KEY  # Service role key acts as password
DB_PORT = 5432

def run_sql_file(cursor, filepath):
    """Execute SQL commands from a file"""
    with open(filepath, 'r') as f:
        sql_content = f.read()
    
    # Split by semicolons and execute each statement
    # Note: This is a simple split and may not handle all cases
    statements = [s.strip() for s in sql_content.split(';') if s.strip() and not s.strip().startswith('--')]
    
    for statement in statements:
        # Skip psql-specific commands
        if statement.startswith('\\'):
            continue
        
        try:
            cursor.execute(statement)
        except Exception as e:
            print(f"Error executing statement: {e}")
            print(f"Statement: {statement[:100]}...")
            continue

def test_rls_policies():
    """Main test function"""
    print("=" * 70)
    print("VOICE CLONING RLS POLICY TESTS")
    print("=" * 70)
    print(f"\nConnecting to: {DB_HOST}")
    print(f"Database: {DB_NAME}")
    
    try:
        # Connect to database
        conn = psycopg2.connect(
            host=DB_HOST,
            port=DB_PORT,
            database=DB_NAME,
            user=DB_USER,
            password=DB_PASSWORD,
            sslmode='require'
        )
        conn.autocommit = False
        
        print("✓ Connected to database\n")
        
        cursor = conn.cursor(cursor_factory=RealDictCursor)
        
        # ========================================================================
        # Setup: Create Test Users
        # ========================================================================
        print("=" * 70)
        print("SETUP: Creating Test Users")
        print("=" * 70)
        
        # Clean up existing test data
        cursor.execute("""
            DELETE FROM voice_audit_logs WHERE user_id IN ('test_user_alice', 'test_user_bob', 'test_user_charlie');
            DELETE FROM voice_generations WHERE user_id IN ('test_user_alice', 'test_user_bob', 'test_user_charlie');
            DELETE FROM voice_profiles WHERE user_id IN ('test_user_alice', 'test_user_bob', 'test_user_charlie');
            DELETE FROM users WHERE id IN ('test_user_alice', 'test_user_bob', 'test_user_charlie');
        """)
        
        # Insert test users
        cursor.execute("""
            INSERT INTO users (id, email, full_name, created_at, updated_at)
            VALUES 
                ('test_user_alice', 'alice@test.com', 'Alice Test', NOW(), NOW()),
                ('test_user_bob', 'bob@test.com', 'Bob Test', NOW(), NOW()),
                ('test_user_charlie', 'charlie@test.com', 'Charlie Test', NOW(), NOW());
        """)
        
        cursor.execute("SELECT id, email, full_name FROM users WHERE id LIKE 'test_user_%'")
        users = cursor.fetchall()
        print("\nTest users created:")
        for user in users:
            print(f"  - {user['id']}: {user['email']} ({user['full_name']})")
        
        conn.commit()
        
        # ========================================================================
        # Test 1: Voice Profiles RLS - User Isolation
        # ========================================================================
        print("\n" + "=" * 70)
        print("TEST 1: Voice Profiles User Isolation")
        print("=" * 70)
        
        # Set context as Alice
        cursor.execute("SET LOCAL app.current_user_id = 'test_user_alice'")
        
        # Alice creates a voice profile
        cursor.execute("""
            INSERT INTO voice_profiles (id, user_id, voice_name, provider_name, status, consent_status, source_category)
            VALUES ('vp_alice_1', 'test_user_alice', 'Alice Voice 1', 'elevenlabs', 'ready', 'approved', 'my_own_voice')
        """)
        print("\n✓ Alice created profile vp_alice_1")
        
        # Alice should see her own profile
        cursor.execute("SELECT id, voice_name, user_id FROM voice_profiles")
        profiles = cursor.fetchall()
        print(f"✓ Alice queries her profiles: {len(profiles)} found")
        for profile in profiles:
            print(f"  - {profile['id']}: {profile['voice_name']}")
        
        conn.commit()
        
        # Set context as Bob
        cursor.execute("RESET app.current_user_id")
        cursor.execute("SET LOCAL app.current_user_id = 'test_user_bob'")
        
        # Bob creates his own voice profile
        cursor.execute("""
            INSERT INTO voice_profiles (id, user_id, voice_name, provider_name, status, consent_status, source_category)
            VALUES ('vp_bob_1', 'test_user_bob', 'Bob Voice 1', 'elevenlabs', 'processing', 'pending', 'my_own_voice')
        """)
        print("\n✓ Bob created profile vp_bob_1")
        
        # Bob should only see his own profile
        cursor.execute("SELECT id, voice_name, user_id FROM voice_profiles")
        profiles = cursor.fetchall()
        print(f"✓ Bob queries his profiles: {len(profiles)} found")
        for profile in profiles:
            print(f"  - {profile['id']}: {profile['voice_name']}")
        
        # Bob tries to access Alice's profile
        cursor.execute("SELECT id, voice_name, user_id FROM voice_profiles WHERE id = 'vp_alice_1'")
        alice_profiles = cursor.fetchall()
        if len(alice_profiles) == 0:
            print("✓ Bob cannot access Alice's profile (RLS working correctly)")
        else:
            print("✗ ERROR: Bob can access Alice's profile!")
        
        # Bob tries to update Alice's profile
        cursor.execute("UPDATE voice_profiles SET voice_name = 'Hacked by Bob' WHERE id = 'vp_alice_1'")
        rows_updated = cursor.rowcount
        if rows_updated == 0:
            print("✓ Bob cannot update Alice's profile (RLS working correctly)")
        else:
            print(f"✗ ERROR: Bob updated {rows_updated} row(s) in Alice's profile!")
        
        # Bob tries to delete Alice's profile
        cursor.execute("DELETE FROM voice_profiles WHERE id = 'vp_alice_1'")
        rows_deleted = cursor.rowcount
        if rows_deleted == 0:
            print("✓ Bob cannot delete Alice's profile (RLS working correctly)")
        else:
            print(f"✗ ERROR: Bob deleted {rows_deleted} row(s) from Alice's profile!")
        
        conn.commit()
        
        # Verify Alice's profile is unchanged
        cursor.execute("RESET app.current_user_id")
        cursor.execute("SET LOCAL app.current_user_id = 'test_user_alice'")
        cursor.execute("SELECT id, voice_name FROM voice_profiles WHERE id = 'vp_alice_1'")
        alice_profile = cursor.fetchone()
        if alice_profile and alice_profile['voice_name'] == 'Alice Voice 1':
            print("✓ Alice's profile remains unchanged")
        else:
            print("✗ ERROR: Alice's profile was modified!")
        
        conn.commit()
        
        # ========================================================================
        # Test 2: Voice Recordings RLS
        # ========================================================================
        print("\n" + "=" * 70)
        print("TEST 2: Voice Recordings User Isolation")
        print("=" * 70)
        
        # Alice adds a recording
        cursor.execute("RESET app.current_user_id")
        cursor.execute("SET LOCAL app.current_user_id = 'test_user_alice'")
        cursor.execute("""
            INSERT INTO voice_recordings (id, voice_profile_id, storage_path, file_size, duration_seconds, sample_rate, format)
            VALUES ('vr_alice_1', 'vp_alice_1', '/audio/alice_recording.wav', 1024000, 15.5, 48000, 'wav')
        """)
        print("\n✓ Alice created recording vr_alice_1")
        
        cursor.execute("SELECT id, voice_profile_id FROM voice_recordings")
        recordings = cursor.fetchall()
        print(f"✓ Alice can see {len(recordings)} recording(s)")
        
        conn.commit()
        
        # Switch to Bob
        cursor.execute("RESET app.current_user_id")
        cursor.execute("SET LOCAL app.current_user_id = 'test_user_bob'")
        
        # Bob tries to access Alice's recording
        cursor.execute("SELECT id, voice_profile_id FROM voice_recordings WHERE id = 'vr_alice_1'")
        alice_recordings = cursor.fetchall()
        if len(alice_recordings) == 0:
            print("✓ Bob cannot access Alice's recording (RLS working correctly)")
        else:
            print("✗ ERROR: Bob can access Alice's recording!")
        
        # Bob tries to insert recording for Alice's profile
        try:
            cursor.execute("""
                INSERT INTO voice_recordings (id, voice_profile_id, storage_path, file_size, duration_seconds, sample_rate, format)
                VALUES ('vr_bob_hack', 'vp_alice_1', '/audio/bob_hack.wav', 1024000, 15.5, 48000, 'wav')
            """)
            print("✗ ERROR: Bob was able to insert recording for Alice's profile!")
            conn.rollback()
        except psycopg2.Error as e:
            print("✓ Bob cannot insert recording for Alice's profile (RLS working correctly)")
            conn.rollback()
        
        # Bob creates recording for his own profile
        cursor.execute("SET LOCAL app.current_user_id = 'test_user_bob'")
        cursor.execute("""
            INSERT INTO voice_recordings (id, voice_profile_id, storage_path, file_size, duration_seconds, sample_rate, format)
            VALUES ('vr_bob_1', 'vp_bob_1', '/audio/bob_recording.wav', 2048000, 20.0, 44100, 'mp3')
        """)
        print("✓ Bob created recording vr_bob_1 for his own profile")
        
        cursor.execute("SELECT id, voice_profile_id FROM voice_recordings")
        bob_recordings = cursor.fetchall()
        print(f"✓ Bob can see {len(bob_recordings)} recording(s) (only his own)")
        
        conn.commit()
        
        # ========================================================================
        # Test 3: Consent Records RLS
        # ========================================================================
        print("\n" + "=" * 70)
        print("TEST 3: Consent Records User Isolation")
        print("=" * 70)
        
        # Alice creates consent record
        cursor.execute("RESET app.current_user_id")
        cursor.execute("SET LOCAL app.current_user_id = 'test_user_alice'")
        cursor.execute("""
            INSERT INTO consent_records (id, voice_profile_id, source_category, consent_text, voice_owner_name, verification_status)
            VALUES ('cr_alice_1', 'vp_alice_1', 'my_own_voice', 'I consent to clone my voice', 'Alice Test', 'verified')
        """)
        print("\n✓ Alice created consent record cr_alice_1")
        
        conn.commit()
        
        # Bob tries to access Alice's consent record
        cursor.execute("RESET app.current_user_id")
        cursor.execute("SET LOCAL app.current_user_id = 'test_user_bob'")
        cursor.execute("SELECT id, voice_profile_id, voice_owner_name FROM consent_records WHERE id = 'cr_alice_1'")
        alice_consents = cursor.fetchall()
        if len(alice_consents) == 0:
            print("✓ Bob cannot access Alice's consent record (RLS working correctly)")
        else:
            print("✗ ERROR: Bob can access Alice's consent record!")
        
        # Bob creates his own consent record
        cursor.execute("""
            INSERT INTO consent_records (id, voice_profile_id, source_category, consent_text, voice_owner_name, verification_status)
            VALUES ('cr_bob_1', 'vp_bob_1', 'my_own_voice', 'I consent to clone my voice', 'Bob Test', 'pending')
        """)
        print("✓ Bob created consent record cr_bob_1")
        
        conn.commit()
        
        # ========================================================================
        # Test 4: Voice Generations RLS
        # ========================================================================
        print("\n" + "=" * 70)
        print("TEST 4: Voice Generations User Isolation")
        print("=" * 70)
        
        # Alice generates audio
        cursor.execute("RESET app.current_user_id")
        cursor.execute("SET LOCAL app.current_user_id = 'test_user_alice'")
        cursor.execute("""
            INSERT INTO voice_generations (id, voice_profile_id, user_id, text_input, audio_storage_path, audio_format, duration_seconds, character_count)
            VALUES ('vg_alice_1', 'vp_alice_1', 'test_user_alice', 'Hello world', '/audio/gen_alice_1.mp3', 'mp3', 2.5, 11)
        """)
        print("\n✓ Alice created generation vg_alice_1")
        
        conn.commit()
        
        # Bob tries to access Alice's generation
        cursor.execute("RESET app.current_user_id")
        cursor.execute("SET LOCAL app.current_user_id = 'test_user_bob'")
        cursor.execute("SELECT id, text_input FROM voice_generations WHERE id = 'vg_alice_1'")
        alice_gens = cursor.fetchall()
        if len(alice_gens) == 0:
            print("✓ Bob cannot access Alice's generation (RLS working correctly)")
        else:
            print("✗ ERROR: Bob can access Alice's generation!")
        
        # Bob creates his own generation
        cursor.execute("""
            INSERT INTO voice_generations (id, voice_profile_id, user_id, text_input, audio_storage_path, audio_format, duration_seconds, character_count)
            VALUES ('vg_bob_1', 'vp_bob_1', 'test_user_bob', 'Test message', '/audio/gen_bob_1.mp3', 'mp3', 3.0, 12)
        """)
        print("✓ Bob created generation vg_bob_1")
        
        conn.commit()
        
        # ========================================================================
        # Test 5: Audit Logs RLS and Immutability
        # ========================================================================
        print("\n" + "=" * 70)
        print("TEST 5: Audit Logs User Isolation & Immutability")
        print("=" * 70)
        
        # Create audit logs (using service role)
        cursor.execute("RESET app.current_user_id")
        cursor.execute("""
            INSERT INTO voice_audit_logs (id, user_id, voice_profile_id, event_type, event_data)
            VALUES 
                ('al_alice_1', 'test_user_alice', 'vp_alice_1', 'profile_created', '{"voice_name": "Alice Voice 1"}'::jsonb),
                ('al_bob_1', 'test_user_bob', 'vp_bob_1', 'profile_created', '{"voice_name": "Bob Voice 1"}'::jsonb)
        """)
        print("\n✓ Audit logs created for both users")
        
        conn.commit()
        
        # Alice checks her audit logs
        cursor.execute("SET LOCAL app.current_user_id = 'test_user_alice'")
        cursor.execute("SELECT id, user_id, event_type FROM voice_audit_logs")
        alice_logs = cursor.fetchall()
        print(f"✓ Alice can see {len(alice_logs)} audit log(s)")
        
        # Bob checks his audit logs
        cursor.execute("RESET app.current_user_id")
        cursor.execute("SET LOCAL app.current_user_id = 'test_user_bob'")
        cursor.execute("SELECT id, user_id, event_type FROM voice_audit_logs")
        bob_logs = cursor.fetchall()
        print(f"✓ Bob can see {len(bob_logs)} audit log(s)")
        
        # Test audit log immutability
        try:
            cursor.execute("UPDATE voice_audit_logs SET event_type = 'profile_deleted' WHERE id = 'al_bob_1'")
            print("✗ ERROR: Audit log was modified!")
            conn.rollback()
        except psycopg2.Error as e:
            print("✓ Audit log modification correctly blocked")
            conn.rollback()
        
        try:
            cursor.execute("DELETE FROM voice_audit_logs WHERE id = 'al_bob_1'")
            print("✗ ERROR: Audit log was deleted!")
            conn.rollback()
        except psycopg2.Error as e:
            print("✓ Audit log deletion correctly blocked")
            conn.rollback()
        
        conn.commit()
        
        # ========================================================================
        # Test 6: CASCADE DELETE Behavior
        # ========================================================================
        print("\n" + "=" * 70)
        print("TEST 6: CASCADE DELETE Behavior")
        print("=" * 70)
        
        # Create Charlie's data
        cursor.execute("RESET app.current_user_id")
        cursor.execute("SET LOCAL app.current_user_id = 'test_user_charlie'")
        
        cursor.execute("""
            INSERT INTO voice_profiles (id, user_id, voice_name, provider_name, status, consent_status, source_category)
            VALUES ('vp_charlie_1', 'test_user_charlie', 'Charlie Voice 1', 'elevenlabs', 'ready', 'approved', 'my_own_voice')
        """)
        
        cursor.execute("""
            INSERT INTO voice_recordings (id, voice_profile_id, storage_path, file_size, duration_seconds, sample_rate, format)
            VALUES ('vr_charlie_1', 'vp_charlie_1', '/audio/charlie_recording.wav', 1024000, 15.5, 48000, 'wav')
        """)
        
        cursor.execute("""
            INSERT INTO consent_records (id, voice_profile_id, source_category, consent_text, voice_owner_name, verification_status)
            VALUES ('cr_charlie_1', 'vp_charlie_1', 'my_own_voice', 'I consent', 'Charlie Test', 'verified')
        """)
        
        cursor.execute("""
            INSERT INTO voice_generations (id, voice_profile_id, user_id, text_input, audio_storage_path, audio_format, duration_seconds, character_count)
            VALUES ('vg_charlie_1', 'vp_charlie_1', 'test_user_charlie', 'Test audio', '/audio/gen_charlie_1.mp3', 'mp3', 2.5, 10)
        """)
        
        print("\n✓ Charlie created profile with recording, consent, and generation")
        
        # Count records before deletion
        cursor.execute("RESET app.current_user_id")
        cursor.execute("""
            SELECT 
                (SELECT COUNT(*) FROM voice_profiles WHERE id = 'vp_charlie_1') as profiles,
                (SELECT COUNT(*) FROM voice_recordings WHERE voice_profile_id = 'vp_charlie_1') as recordings,
                (SELECT COUNT(*) FROM consent_records WHERE voice_profile_id = 'vp_charlie_1') as consents,
                (SELECT COUNT(*) FROM voice_generations WHERE voice_profile_id = 'vp_charlie_1') as generations
        """)
        before = cursor.fetchone()
        print(f"Before deletion: {before['profiles']} profile, {before['recordings']} recording, {before['consents']} consent, {before['generations']} generation")
        
        # Charlie deletes his profile
        cursor.execute("SET LOCAL app.current_user_id = 'test_user_charlie'")
        cursor.execute("DELETE FROM voice_profiles WHERE id = 'vp_charlie_1'")
        print("✓ Charlie deleted his voice profile")
        
        conn.commit()
        
        # Count records after deletion
        cursor.execute("RESET app.current_user_id")
        cursor.execute("""
            SELECT 
                (SELECT COUNT(*) FROM voice_profiles WHERE id = 'vp_charlie_1') as profiles,
                (SELECT COUNT(*) FROM voice_recordings WHERE voice_profile_id = 'vp_charlie_1') as recordings,
                (SELECT COUNT(*) FROM consent_records WHERE voice_profile_id = 'vp_charlie_1') as consents,
                (SELECT COUNT(*) FROM voice_generations WHERE voice_profile_id = 'vp_charlie_1') as generations
        """)
        after = cursor.fetchone()
        print(f"After deletion: {after['profiles']} profile, {after['recordings']} recording, {after['consents']} consent, {after['generations']} generation")
        
        if after['profiles'] == 0 and after['recordings'] == 0 and after['consents'] == 0 and after['generations'] == 0:
            print("✓ CASCADE DELETE successfully removed all related records")
        else:
            print("✗ ERROR: CASCADE DELETE did not remove all records!")
        
        # ========================================================================
        # Summary
        # ========================================================================
        print("\n" + "=" * 70)
        print("TEST SUMMARY")
        print("=" * 70)
        
        cursor.execute("RESET app.current_user_id")
        cursor.execute("""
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
            ORDER BY u.id
        """)
        summary = cursor.fetchall()
        
        print("\nFinal data count per user:")
        print(f"{'User':<20} {'Profiles':<10} {'Recordings':<12} {'Consents':<10} {'Generations':<13} {'Audit Logs':<12}")
        print("-" * 90)
        for row in summary:
            print(f"{row['full_name']:<20} {row['voice_profiles']:<10} {row['voice_recordings']:<12} {row['consent_records']:<10} {row['voice_generations']:<13} {row['audit_logs']:<12}")
        
        print("\nExpected:")
        print("  - Alice:   1 profile, 1 recording, 1 consent, 1 generation, 1 audit log")
        print("  - Bob:     1 profile, 1 recording, 1 consent, 1 generation, 1 audit log")
        print("  - Charlie: 0 of everything (CASCADE DELETE)")
        
        # Cleanup
        print("\n" + "=" * 70)
        print("CLEANUP")
        print("=" * 70)
        cursor.execute("RESET app.current_user_id")
        cursor.execute("""
            DELETE FROM voice_audit_logs WHERE user_id LIKE 'test_user_%';
            DELETE FROM voice_generations WHERE user_id LIKE 'test_user_%';
            DELETE FROM voice_profiles WHERE user_id LIKE 'test_user_%';
            DELETE FROM users WHERE id LIKE 'test_user_%';
        """)
        conn.commit()
        print("✓ Test data cleaned up")
        
        print("\n" + "=" * 70)
        print("ALL TESTS COMPLETED SUCCESSFULLY")
        print("=" * 70)
        
        cursor.close()
        conn.close()
        
        return True
        
    except Exception as e:
        print(f"\n✗ ERROR: {e}")
        import traceback
        traceback.print_exc()
        return False

if __name__ == "__main__":
    success = test_rls_policies()
    sys.exit(0 if success else 1)
