/**
 * VOXIRA backend configuration. Everything is read from environment variables
 * at call time (Vercel injects them; locally `server.ts` loads `.env` first).
 */

const env = (name: string, fallback = ''): string => (process.env[name] ?? fallback).trim();

export const MAX_TEXT_CHARS = 50_000;
/** Inworld synthesize accepts up to 2,000 characters per request; stay safely below. */
export const CHUNK_MAX_CHARS = 1_800;
/** Vercel Functions reject request bodies above ~4.5 MB. */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
/** Parallel Inworld requests per generation (free plan allows 5 concurrent). */
export const SYNTH_CONCURRENCY = 4;

export const INWORLD_TTS_MODELS: Record<string, { name: string; description: string }> = {
  'inworld-tts-2': { name: 'VOXIRA Studio', description: 'Highest quality: reasoning, delivery direction and emotion tags' },
  'inworld-tts-2-flash': { name: 'VOXIRA Flash', description: 'Fastest and lowest cost (no delivery direction)' },
};

export const config = {
  get appName() {
    return env('APP_NAME', 'VOXIRA');
  },
  get isProduction() {
    return env('NODE_ENV') === 'production' || Boolean(process.env.VERCEL);
  },
  get isVercel() {
    return Boolean(process.env.VERCEL);
  },
  get appUrl() {
    const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '';
    return env('APP_URL', vercelUrl || 'http://localhost:3000').replace(/\/$/, '');
  },
  get corsOrigins(): string[] {
    const list = env('CORS_ORIGINS', 'http://localhost:3000')
      .split(',')
      .map((o) => o.trim().replace(/\/$/, ''))
      .filter(Boolean);
    return [...new Set([...list, this.appUrl])];
  },

  // --- Inworld AI: one key for speech, voice cloning and the LLM ---
  get inworldApiKey() {
    return env('INWORLD_API_KEY').replace(/^Basic\s+/i, '');
  },
  get inworldBaseUrl() {
    return env('INWORLD_BASE_URL', 'https://api.inworld.ai').replace(/\/$/, '');
  },
  get inworldTtsModel() {
    const model = env('INWORLD_TTS_MODEL', 'inworld-tts-2');
    return model in INWORLD_TTS_MODELS ? model : 'inworld-tts-2';
  },
  get inworldLlmModel() {
    return env('INWORLD_LLM_MODEL', 'auto');
  },

  // --- Neon Postgres ---
  get databaseUrl() {
    return env('DATABASE_URL').replace(/^"|"$/g, '');
  },

  // --- Auth ---
  get clerkSecretKey() {
    return env('CLERK_SECRET_KEY');
  },
  get authSecret() {
    return env('AUTH_SECRET');
  },
  get sessionTtlHours() {
    const n = Number(env('SESSION_TTL_HOURS', '168'));
    return Number.isFinite(n) && n > 0 ? n : 168;
  },
  get cookieName() {
    return env('SESSION_COOKIE_NAME', 'voxira_session');
  },

  // --- Audio storage: Vercel Blob in production, local folder in development ---
  get blobToken() {
    return env('BLOB_READ_WRITE_TOKEN');
  },
  /** Set by Vercel when a Blob store is connected with OIDC (keyless) auth. */
  get blobStoreId() {
    return env('BLOB_STORE_ID');
  },
  get blobAccess(): 'private' | 'public' {
    return env('BLOB_ACCESS', 'private') === 'public' ? 'public' : 'private';
  },
  get dataDir() {
    return env('VOXIRA_DATA_DIR', 'data');
  },
};
