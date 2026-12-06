/**
 * Neon Postgres persistence (HTTP driver — ideal for serverless functions).
 * Tests swap in an in-process Postgres via `setDb()`.
 */
import { randomBytes } from 'node:crypto';
import { neon } from '@neondatabase/serverless';
import { config } from './config.js';

export type Row = Record<string, any>;
export interface Db {
  query(text: string, params?: unknown[]): Promise<{ rows: Row[]; rowCount: number }>;
}

let db: Db | null = null;
let schemaReady: Promise<void> | null = null;

export function setDb(next: Db | null): void {
  db = next;
  schemaReady = null;
}

function getDb(): Db {
  if (db) return db;
  if (!config.databaseUrl) {
    throw new Error('DATABASE_URL is not set. Add your Neon connection string to the environment.');
  }
  const sql = neon(config.databaseUrl);
  db = {
    async query(text, params = []) {
      const result: any = await sql.query(text, params as any[], { fullResults: true });
      return { rows: result.rows, rowCount: result.rowCount ?? result.rows.length };
    },
  };
  return db;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY,
     full_name TEXT NOT NULL,
     email TEXT NOT NULL UNIQUE,
     password_hash TEXT NOT NULL DEFAULT '',
     created_at TEXT NOT NULL
   )`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS clerk_user_id TEXT`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_users_clerk_user_id ON users (clerk_user_id) WHERE clerk_user_id IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS generations (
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
   )`,
  `CREATE INDEX IF NOT EXISTS idx_generations_user ON generations (user_id, created_at)`,
  `ALTER TABLE generations ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'speech'`,
  `ALTER TABLE generations ADD COLUMN IF NOT EXISTS captions_json TEXT`,
  `ALTER TABLE generations ADD COLUMN IF NOT EXISTS reasoning_json TEXT`,
  `CREATE TABLE IF NOT EXISTS user_settings (
     user_id TEXT NOT NULL,
     key TEXT NOT NULL,
     value TEXT NOT NULL,
     PRIMARY KEY (user_id, key)
   )`,
  `CREATE TABLE IF NOT EXISTS voice_profiles (
     id TEXT PRIMARY KEY,
     user_id TEXT NOT NULL,
     name TEXT NOT NULL,
     provider_name TEXT NOT NULL DEFAULT 'inworld',
     language_label TEXT DEFAULT 'auto',
     sample_duration INTEGER,
     consent_confirmed INTEGER NOT NULL DEFAULT 1,
     created_at TEXT NOT NULL
   )`,
];

/** Create tables once per process (cold start). Every statement is idempotent. */
function ensureSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = (async () => {
      for (const statement of SCHEMA) await getDb().query(statement);
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

async function q(text: string, params: unknown[] = []) {
  await ensureSchema();
  return getDb().query(text, params);
}

const newId = (bytes = 16) => randomBytes(bytes).toString('hex');
const now = () => new Date().toISOString();

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  created_at: string;
}

const publicUser = (row: Row): PublicUser => ({
  id: row.id,
  name: row.full_name,
  email: row.email,
  created_at: row.created_at,
});

export async function createUser(fullName: string, email: string, clerkUserId: string | null = null): Promise<PublicUser> {
  const id = newId();
  const createdAt = now();
  await q(
    'INSERT INTO users (id, full_name, email, password_hash, clerk_user_id, created_at) VALUES ($1, $2, $3, $4, $5, $6)',
    [id, fullName, email, '', clerkUserId, createdAt],
  );
  return { id, name: fullName, email, created_at: createdAt };
}

export async function getUserByClerkId(clerkUserId: string): Promise<PublicUser | null> {
  const { rows } = await q('SELECT * FROM users WHERE clerk_user_id = $1', [clerkUserId]);
  return rows[0] ? publicUser(rows[0]) : null;
}

export async function getUserByEmail(email: string): Promise<PublicUser | null> {
  const { rows } = await q('SELECT * FROM users WHERE LOWER(email) = LOWER($1)', [email]);
  return rows[0] ? publicUser(rows[0]) : null;
}

export async function getUserById(id: string): Promise<PublicUser | null> {
  const { rows } = await q('SELECT * FROM users WHERE id = $1', [id]);
  return rows[0] ? publicUser(rows[0]) : null;
}

export async function linkUserToClerk(userId: string, clerkUserId: string, fullName?: string | null): Promise<void> {
  if (fullName) {
    await q('UPDATE users SET clerk_user_id = $1, full_name = $2 WHERE id = $3', [clerkUserId, fullName, userId]);
  } else {
    await q('UPDATE users SET clerk_user_id = $1 WHERE id = $2', [clerkUserId, userId]);
  }
}

// ---------------------------------------------------------------------------
// Generations (audio history) — always scoped to a user
// ---------------------------------------------------------------------------

export interface GenerationInput {
  id: string;
  user_id: string;
  title: string;
  original_text: string;
  enhanced_text: string | null;
  enhancement_mode: string;
  voice_id: string;
  voice_name: string;
  language: string;
  language_code: string;
  model: string;
  engine: string;
  audio_filename: string;
  audio_format: string;
  duration_seconds: number;
  speed: number;
  paragraph_pause: number;
  waveform: number[];
  /** speech | dialogue | singing */
  kind?: string;
  /** Word timings on the final audio's timeline. */
  captions?: Array<{ text: string; start: number; end: number }> | null;
  /** Steering instructions written by TTS-2 Reasoning. */
  reasoning?: string[] | null;
}

const parseJson = <T>(raw: unknown, fallback: T): T => {
  try {
    return raw ? (JSON.parse(String(raw)) as T) : fallback;
  } catch {
    return fallback;
  }
};

function toGeneration(row: Row) {
  // Captions can be large: list responses only say whether they exist (fetch via /captions).
  const { waveform_json, captions_json, reasoning_json, ...rest } = row;
  const waveform = parseJson<number[]>(waveform_json, []);
  return {
    ...rest,
    kind: rest.kind || 'speech',
    has_captions: Boolean(captions_json && captions_json !== '[]'),
    reasoning_instructions: parseJson<string[]>(reasoning_json, []),
    duration_seconds: Number(rest.duration_seconds),
    speed: Number(rest.speed),
    paragraph_pause: Number(rest.paragraph_pause),
    waveform,
    // Never expose storage locations; the API streams audio after an ownership check.
    audio_url: `/api/audio/${rest.audio_filename}`,
  };
}

export async function insertGeneration(g: GenerationInput) {
  await q(
    `INSERT INTO generations (
       id, user_id, title, original_text, enhanced_text, enhancement_mode,
       voice_id, voice_name, language, language_code, model, engine,
       audio_filename, audio_format, duration_seconds, speed, paragraph_pause,
       waveform_json, created_at, kind, captions_json, reasoning_json
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22)`,
    [
      g.id, g.user_id, g.title, g.original_text, g.enhanced_text, g.enhancement_mode,
      g.voice_id, g.voice_name, g.language, g.language_code, g.model, g.engine,
      g.audio_filename, g.audio_format, g.duration_seconds, g.speed, g.paragraph_pause,
      JSON.stringify(g.waveform), now(), g.kind || 'speech',
      g.captions?.length ? JSON.stringify(g.captions) : null,
      g.reasoning?.length ? JSON.stringify(g.reasoning) : null,
    ],
  );
  return getGeneration(g.id, g.user_id);
}

export async function listGenerations(userId: string, search = '', limit = 100) {
  const term = search.trim();
  const { rows } = term
    ? await q(
        `SELECT * FROM generations
         WHERE user_id = $1 AND (title ILIKE $2 OR original_text ILIKE $2 OR voice_name ILIKE $2 OR language ILIKE $2)
         ORDER BY created_at DESC LIMIT $3`,
        [userId, `%${term}%`, limit],
      )
    : await q('SELECT * FROM generations WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2', [userId, limit]);
  return rows.map(toGeneration);
}

export async function getGeneration(id: string, userId: string) {
  const { rows } = await q('SELECT * FROM generations WHERE id = $1 AND user_id = $2', [id, userId]);
  return rows[0] ? toGeneration(rows[0]) : null;
}

export async function getGenerationCaptions(id: string, userId: string) {
  const { rows } = await q('SELECT captions_json FROM generations WHERE id = $1 AND user_id = $2', [id, userId]);
  if (!rows.length) return null;
  return parseJson<Array<{ text: string; start: number; end: number }>>(rows[0].captions_json, []);
}

export async function getGenerationOwnerByFilename(filename: string): Promise<string | null> {
  const { rows } = await q('SELECT user_id FROM generations WHERE audio_filename = $1', [filename]);
  return rows[0]?.user_id ?? null;
}

export async function renameGeneration(id: string, userId: string, title: string) {
  const clean = title.trim().slice(0, 120);
  if (!clean) return null;
  const { rowCount } = await q('UPDATE generations SET title = $1 WHERE id = $2 AND user_id = $3', [clean, id, userId]);
  return rowCount ? getGeneration(id, userId) : null;
}

/** Delete a generation; returns its audio filename (to remove from storage) or null. */
export async function deleteGeneration(id: string, userId: string): Promise<string | null> {
  const { rows } = await q('DELETE FROM generations WHERE id = $1 AND user_id = $2 RETURNING audio_filename', [id, userId]);
  return rows[0]?.audio_filename ?? null;
}

export async function getDashboardStats(userId: string) {
  const DAYS = 14;
  const since = new Date(Date.now() - (DAYS - 1) * 86_400_000);
  since.setUTCHours(0, 0, 0, 0);
  const weekAgo = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const twoWeeksAgo = new Date(Date.now() - 14 * 86_400_000).toISOString();

  const [{ rows: agg }, { rows: recent }, { rows: daily }, { rows: kinds }, { rows: voices }, { rows: custom }] = await Promise.all([
    q(
      `SELECT COUNT(*)::int AS total_count,
              COALESCE(SUM(duration_seconds), 0)::float8 AS total_duration,
              COALESCE(SUM(LENGTH(original_text)), 0)::int AS total_chars,
              COUNT(*) FILTER (WHERE created_at >= $2)::int AS this_week,
              COUNT(*) FILTER (WHERE created_at >= $3 AND created_at < $2)::int AS last_week,
              COUNT(*) FILTER (WHERE captions_json IS NOT NULL)::int AS with_captions,
              COUNT(*) FILTER (WHERE reasoning_json IS NOT NULL)::int AS with_reasoning
       FROM generations WHERE user_id = $1`,
      [userId, weekAgo, twoWeeksAgo],
    ),
    q('SELECT * FROM generations WHERE user_id = $1 ORDER BY created_at DESC LIMIT 6', [userId]),
    q(
      `SELECT LEFT(created_at, 10) AS day, COUNT(*)::int AS count, COALESCE(SUM(duration_seconds), 0)::float8 AS seconds
       FROM generations WHERE user_id = $1 AND created_at >= $2
       GROUP BY LEFT(created_at, 10)`,
      [userId, since.toISOString()],
    ),
    q(
      `SELECT COALESCE(kind, 'speech') AS kind, COUNT(*)::int AS count, COALESCE(SUM(duration_seconds), 0)::float8 AS seconds
       FROM generations WHERE user_id = $1 GROUP BY COALESCE(kind, 'speech')`,
      [userId],
    ),
    q(
      `SELECT voice_id, voice_name, COUNT(*)::int AS count
       FROM generations WHERE user_id = $1 AND COALESCE(kind, 'speech') <> 'dialogue'
       GROUP BY voice_id, voice_name ORDER BY count DESC, voice_name LIMIT 3`,
      [userId],
    ),
    q(
      `SELECT provider_name, COUNT(*)::int AS count FROM voice_profiles WHERE user_id = $1 GROUP BY provider_name`,
      [userId],
    ),
  ]);

  // A continuous 14-day series (days without activity are zero, never missing).
  const byDay = new Map(daily.map((r) => [String(r.day), r]));
  const activity = Array.from({ length: DAYS }, (_, i) => {
    const day = new Date(since.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    const hit = byDay.get(day);
    return { day, count: hit ? Number(hit.count) : 0, seconds: hit ? Math.round(Number(hit.seconds)) : 0 };
  });
  const kindMap = Object.fromEntries(kinds.map((k) => [k.kind, { count: Number(k.count), seconds: Math.round(Number(k.seconds)) }]));
  const customMap = Object.fromEntries(custom.map((c) => [c.provider_name, Number(c.count)]));

  return {
    total_generations: Number(agg[0].total_count),
    total_duration_seconds: Math.round(Number(agg[0].total_duration) * 100) / 100,
    total_characters: Number(agg[0].total_chars),
    this_week: Number(agg[0].this_week),
    last_week: Number(agg[0].last_week),
    with_captions: Number(agg[0].with_captions),
    with_reasoning: Number(agg[0].with_reasoning),
    activity,
    by_kind: {
      speech: kindMap.speech ?? { count: 0, seconds: 0 },
      dialogue: kindMap.dialogue ?? { count: 0, seconds: 0 },
      singing: kindMap.singing ?? { count: 0, seconds: 0 },
    },
    top_voices: voices.map((v) => ({ id: v.voice_id, name: v.voice_name, count: Number(v.count) })),
    cloned_voices: customMap.inworld ?? 0,
    designed_voices: customMap['inworld-design'] ?? 0,
    recent_generations: recent.map(toGeneration),
  };
}

// ---------------------------------------------------------------------------
// Per-user settings
// ---------------------------------------------------------------------------

export const SETTINGS_KEYS = [
  'default_model',
  'default_format',
  'mp3_quality',
  'theme',
  'default_delivery_mode',
  'default_tts_reasoning',
  'default_llm_model',
  'default_reasoning_effort',
] as const;

export async function getSettings(userId: string): Promise<Record<string, string>> {
  const defaults: Record<string, string> = {
    default_model: config.inworldTtsModel,
    default_format: 'wav',
    mp3_quality: 'high',
    theme: 'light',
    default_delivery_mode: 'BALANCED',
    default_tts_reasoning: 'off',
    default_llm_model: config.inworldLlmModel,
    default_reasoning_effort: 'none',
  };
  const { rows } = await q('SELECT key, value FROM user_settings WHERE user_id = $1', [userId]);
  for (const row of rows) {
    if ((SETTINGS_KEYS as readonly string[]).includes(row.key)) defaults[row.key] = row.value;
  }
  return defaults;
}

export async function updateSettings(userId: string, updates: Record<string, unknown>) {
  for (const [key, value] of Object.entries(updates)) {
    if (!(SETTINGS_KEYS as readonly string[]).includes(key) || value === null || value === undefined) continue;
    await q(
      `INSERT INTO user_settings (user_id, key, value) VALUES ($1, $2, $3)
       ON CONFLICT (user_id, key) DO UPDATE SET value = EXCLUDED.value`,
      [userId, key, String(value)],
    );
  }
  return getSettings(userId);
}

// ---------------------------------------------------------------------------
// Cloned voices (ownership of Inworld custom voices)
// ---------------------------------------------------------------------------

export async function listVoiceProfiles(userId: string) {
  const { rows } = await q('SELECT * FROM voice_profiles WHERE user_id = $1 ORDER BY created_at DESC', [userId]);
  return rows;
}

/** `source`: 'inworld' for an instant clone, 'inworld-design' for a designed voice. */
export async function createVoiceProfile(
  userId: string,
  voiceId: string,
  name: string,
  languageLabel: string,
  source: 'inworld' | 'inworld-design' = 'inworld',
) {
  const createdAt = now();
  await q(
    `INSERT INTO voice_profiles (id, user_id, name, provider_name, language_label, consent_confirmed, created_at)
     VALUES ($1, $2, $3, $4, $5, 1, $6)`,
    [voiceId, userId, name, source, languageLabel, createdAt],
  );
  return {
    id: voiceId,
    user_id: userId,
    name,
    provider_name: source,
    language_label: languageLabel,
    consent_confirmed: 1,
    created_at: createdAt,
  };
}

export async function deleteVoiceProfile(userId: string, voiceId: string): Promise<boolean> {
  const { rowCount } = await q('DELETE FROM voice_profiles WHERE id = $1 AND user_id = $2', [voiceId, userId]);
  return rowCount > 0;
}
