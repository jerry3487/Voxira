"""VOXIRA backend configuration.

Loads environment variables from the project-root `.env` file (if present) and
exposes typed configuration used across the backend. Secrets are read from the
environment only and are never hardcoded.
"""

import os
from pathlib import Path
from typing import List

from dotenv import load_dotenv

# Project root (one level above this package)
BASE_DIR = Path(__file__).resolve().parent.parent

# Load .env from the project root before reading any variable.
load_dotenv(BASE_DIR / ".env")

# ---------------------------------------------------------------------------
# Data / paths
# ---------------------------------------------------------------------------
DATA_DIR = BASE_DIR / "data"
MODELS_DIR = DATA_DIR / "models"
KOKORO_DIR = MODELS_DIR / "kokoro"
PIPER_DIR = MODELS_DIR / "piper"
AUDIO_DIR = DATA_DIR / "audio_outputs"
PREVIEW_DIR = DATA_DIR / "previews"
TEMP_DIR = DATA_DIR / "temp"
DB_PATH = DATA_DIR / "tts_studio.db"

for directory in (DATA_DIR, MODELS_DIR, KOKORO_DIR, PIPER_DIR, AUDIO_DIR, PREVIEW_DIR, TEMP_DIR):
    directory.mkdir(parents=True, exist_ok=True)

MAX_TEXT_CHARS = 50_000
MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
CHUNK_MAX_CHARS = 380

# ---------------------------------------------------------------------------
# Local speech models (bundled catalogs)
# ---------------------------------------------------------------------------

# Kokoro-82M v1.0 ONNX (int8 quantized for fast CPU / low-RAM inference, Apache-2.0)
KOKORO_MODEL_FILENAME = "kokoro-v1.0.int8.onnx"
KOKORO_VOICES_FILENAME = "voices-v1.0.bin"
KOKORO_MODEL_URL = (
    "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.int8.onnx"
)
KOKORO_VOICES_URL = (
    "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin"
)

# Metadata catalog for Kokoro-82M voices (filtered dynamically against installed voices-v1.0.bin)
KOKORO_VOICE_CATALOG = {
    "af_heart": {"name": "Heart", "gender": "Female", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Warm & Expressive"},
    "af_bella": {"name": "Bella", "gender": "Female", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Clear & Natural"},
    "af_nicole": {"name": "Nicole", "gender": "Female", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Soft & Calm"},
    "af_sarah": {"name": "Sarah", "gender": "Female", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Conversational"},
    "af_sky": {"name": "Sky", "gender": "Female", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Bright & Crisp"},
    "af_alloy": {"name": "Alloy", "gender": "Female", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Balanced Studio"},
    "af_aoede": {"name": "Aoede", "gender": "Female", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Narrative"},
    "af_jessica": {"name": "Jessica", "gender": "Female", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Friendly"},
    "af_kore": {"name": "Kore", "gender": "Female", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Crisp & Direct"},
    "af_nova": {"name": "Nova", "gender": "Female", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Modern Editorial"},
    "af_river": {"name": "River", "gender": "Female", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Relaxed"},
    "am_adam": {"name": "Adam", "gender": "Male", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Deep Narration"},
    "am_michael": {"name": "Michael", "gender": "Male", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Broadcast"},
    "am_fenrir": {"name": "Fenrir", "gender": "Male", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Resonant"},
    "am_echo": {"name": "Echo", "gender": "Male", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Measured"},
    "am_eric": {"name": "Eric", "gender": "Male", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Conversational"},
    "am_liam": {"name": "Liam", "gender": "Male", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Clear & Steady"},
    "am_onyx": {"name": "Onyx", "gender": "Male", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Authoritative"},
    "am_puck": {"name": "Puck", "gender": "Male", "language": "English (US)", "language_code": "en-US", "kokoro_lang": "en-us", "style": "Lively"},
    "bf_emma": {"name": "Emma", "gender": "Female", "language": "English (UK)", "language_code": "en-GB", "kokoro_lang": "en-gb", "style": "British RP"},
    "bf_isabella": {"name": "Isabella", "gender": "Female", "language": "English (UK)", "language_code": "en-GB", "kokoro_lang": "en-gb", "style": "Refined"},
    "bf_alice": {"name": "Alice", "gender": "Female", "language": "English (UK)", "language_code": "en-GB", "kokoro_lang": "en-gb", "style": "Storytelling"},
    "bf_lily": {"name": "Lily", "gender": "Female", "language": "English (UK)", "language_code": "en-GB", "kokoro_lang": "en-gb", "style": "Gentle"},
    "bm_george": {"name": "George", "gender": "Male", "language": "English (UK)", "language_code": "en-GB", "kokoro_lang": "en-gb", "style": "Documentary"},
    "bm_lewis": {"name": "Lewis", "gender": "Male", "language": "English (UK)", "language_code": "en-GB", "kokoro_lang": "en-gb", "style": "Academic"},
    "bm_daniel": {"name": "Daniel", "gender": "Male", "language": "English (UK)", "language_code": "en-GB", "kokoro_lang": "en-gb", "style": "News Anchor"},
    "bm_fable": {"name": "Fable", "gender": "Male", "language": "English (UK)", "language_code": "en-GB", "kokoro_lang": "en-gb", "style": "Storyteller"},
    "ef_dora": {"name": "Dora", "gender": "Female", "language": "Spanish", "language_code": "es-ES", "kokoro_lang": "es", "style": "Natural"},
    "em_alex": {"name": "Alex (ES)", "gender": "Male", "language": "Spanish", "language_code": "es-ES", "kokoro_lang": "es", "style": "Clear"},
    "ff_siwis": {"name": "Siwis", "gender": "Female", "language": "French", "language_code": "fr-FR", "kokoro_lang": "fr-fr", "style": "Clear & Editorial"},
    "hf_alpha": {"name": "Alpha (HI)", "gender": "Female", "language": "Hindi", "language_code": "hi-IN", "kokoro_lang": "hi", "style": "Natural"},
    "hm_omega": {"name": "Omega (HI)", "gender": "Male", "language": "Hindi", "language_code": "hi-IN", "kokoro_lang": "hi", "style": "Broadcast"},
    "if_sara": {"name": "Sara", "gender": "Female", "language": "Italian", "language_code": "it-IT", "kokoro_lang": "it", "style": "Warm"},
    "im_nicola": {"name": "Nicola", "gender": "Male", "language": "Italian", "language_code": "it-IT", "kokoro_lang": "it", "style": "Narrative"},
    "jf_alpha": {"name": "Alpha (JA)", "gender": "Female", "language": "Japanese", "language_code": "ja-JP", "kokoro_lang": "ja", "style": "Natural"},
    "jm_kumo": {"name": "Kumo", "gender": "Male", "language": "Japanese", "language_code": "ja-JP", "kokoro_lang": "ja", "style": "Calm"},
    "pf_dora": {"name": "Dora (PT)", "gender": "Female", "language": "Portuguese (BR)", "language_code": "pt-BR", "kokoro_lang": "pt-br", "style": "Warm"},
    "pm_alex": {"name": "Alex (PT)", "gender": "Male", "language": "Portuguese (BR)", "language_code": "pt-BR", "kokoro_lang": "pt-br", "style": "Clear"},
    "zf_xiaobei": {"name": "Xiaobei", "gender": "Female", "language": "Mandarin Chinese", "language_code": "zh-CN", "kokoro_lang": "cmn", "style": "Conversational"},
    "zm_yunjian": {"name": "Yunjian", "gender": "Male", "language": "Mandarin Chinese", "language_code": "zh-CN", "kokoro_lang": "cmn", "style": "Broadcast"},
}

# Piper TTS voice registry (MIT license, rhasspy/piper-voices on HuggingFace)
PIPER_VOICE_CATALOG = {
    "en_US-lessac-medium": {
        "name": "Lessac",
        "gender": "Female",
        "language": "English (US)",
        "language_code": "en-US",
        "style": "Clear Studio (Low RAM)",
        "onnx_url": "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_US/lessac/medium/en_US-lessac-medium.onnx",
        "config_url": "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_US/lessac/medium/en_US-lessac-medium.onnx.json",
    },
    "en_US-ryan-medium": {
        "name": "Ryan",
        "gender": "Male",
        "language": "English (US)",
        "language_code": "en-US",
        "style": "Neutral Broadcast",
        "onnx_url": "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_US/ryan/medium/en_US-ryan-medium.onnx",
        "config_url": "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_US/ryan/medium/en_US-ryan-medium.onnx.json",
    },
    "en_GB-alba-medium": {
        "name": "Alba",
        "gender": "Female",
        "language": "English (UK)",
        "language_code": "en-GB",
        "style": "Scottish / UK Natural",
        "onnx_url": "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_GB/alba/medium/en_GB-alba-medium.onnx",
        "config_url": "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_GB/alba/medium/en_GB-alba-medium.onnx.json",
    },
    "es_ES-davefx-medium": {
        "name": "DaveFX (ES)",
        "gender": "Male",
        "language": "Spanish",
        "language_code": "es-ES",
        "style": "Clear Spanish",
        "onnx_url": "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/es/es_ES/davefx/medium/es_ES-davefx-medium.onnx",
        "config_url": "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/es/es_ES/davefx/medium/es_ES-davefx-medium.onnx.json",
    },
    "fr_FR-siwis-medium": {
        "name": "Siwis (Piper)",
        "gender": "Female",
        "language": "French",
        "language_code": "fr-FR",
        "style": "Neutral French",
        "onnx_url": "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx",
        "config_url": "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx.json",
    },
    "ta_IN-ValluvarNeural-medium": {
        "name": "Valluvar (Tamil)",
        "gender": "Male",
        "language": "Tamil",
        "language_code": "ta-IN",
        "style": "Expressive & Clear (Neural)",
        "onnx_url": "https://huggingface.co/Jeyaram-K/piper-tamil-voices/resolve/main/ta_IN-ValluvarNeural-medium/ta_IN-ValluvarNeural-medium.onnx",
        "config_url": "https://huggingface.co/Jeyaram-K/piper-tamil-voices/resolve/main/ta_IN-ValluvarNeural-medium/ta_IN-ValluvarNeural-medium.onnx.json",
    },
    "ta_IN-HemaLatha-medium": {
        "name": "Hemalatha (Tamil)",
        "gender": "Female",
        "language": "Tamil",
        "language_code": "ta-IN",
        "style": "Warm & Natural",
        "onnx_url": "https://huggingface.co/Jeyaram-K/piper-tamil-voices/resolve/main/ta_IN-HemaLatha-medium/ta_IN-HemaLatha-medium.onnx",
        "config_url": "https://huggingface.co/Jeyaram-K/piper-tamil-voices/resolve/main/ta_IN-HemaLatha-medium/ta_IN-HemaLatha-medium.onnx.json",
    },
    "ta_IN-roja-medium": {
        "name": "Roja (Tamil)",
        "gender": "Female",
        "language": "Tamil",
        "language_code": "ta-IN",
        "style": "Conversational (IndicTTS)",
        "onnx_url": "https://huggingface.co/eazhilkumaran/piper-tamil/resolve/main/ta_IN-roja-medium.onnx",
        "config_url": "https://huggingface.co/eazhilkumaran/piper-tamil/resolve/main/ta_IN-roja-medium.onnx.json",
    },
}


def _env(name: str, default: str = "") -> str:
    return (os.environ.get(name) or default).strip()


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def _env_int(name: str, default: int) -> int:
    raw = os.environ.get(name)
    if not raw:
        return default
    try:
        return int(raw)
    except ValueError:
        return default


# ---------------------------------------------------------------------------
# Application
# ---------------------------------------------------------------------------
APP_NAME = _env("APP_NAME", "VOXIRA")
NODE_ENV = _env("NODE_ENV", "development")
RENDER_EXTERNAL_URL = _env("RENDER_EXTERNAL_URL").rstrip("/")
IS_PRODUCTION = NODE_ENV.lower() == "production" or bool(RENDER_EXTERNAL_URL)
APP_URL = _env("APP_URL", RENDER_EXTERNAL_URL or "http://localhost:3000").rstrip("/")

_default_origins = "http://localhost:3000,http://127.0.0.1:3000"
CORS_ORIGINS: List[str] = list(
    dict.fromkeys(
        origin.strip().rstrip("/")
        for origin in (_env("CORS_ORIGINS", _default_origins).split(",") + [APP_URL, RENDER_EXTERNAL_URL])
        if origin.strip()
    )
)

# ---------------------------------------------------------------------------
# LLM provider
# ---------------------------------------------------------------------------
LLM_PROVIDER = _env("LLM_PROVIDER", "local").lower()  # local | groq | google

# Local LLM (Ollama)
DEFAULT_OLLAMA_URL = _env("LOCAL_LLM_BASE_URL", "http://127.0.0.1:11434")
DEFAULT_OLLAMA_MODEL = _env("LOCAL_LLM_MODEL", "llama3.2:3b")

# Groq Cloud (LLM inference only — Groq does NOT provide text-to-speech)
GROQ_API_KEY = _env("GROQ_API_KEY")
GROQ_MODEL = _env("GROQ_MODEL", "openai/gpt-oss-120b")
GROQ_BASE_URL = _env("GROQ_BASE_URL", "https://api.groq.com/openai/v1")

# Google Gemini (LLM inference only — used for optional text refinement)
GOOGLE_API_KEY = _env("GOOGLE_API_KEY")
GOOGLE_MODEL = _env("GOOGLE_MODEL", "gemini-flash-lite-latest")
GOOGLE_BASE_URL = _env("GOOGLE_BASE_URL", "https://generativelanguage.googleapis.com/v1beta")

# ---------------------------------------------------------------------------
# TTS provider
# ---------------------------------------------------------------------------
TTS_PROVIDER = _env("TTS_PROVIDER", "local").lower()  # local | cloud
LOCAL_TTS_ENGINE = _env("LOCAL_TTS_ENGINE", "kokoro")

CLOUD_TTS_PROVIDER = _env("CLOUD_TTS_PROVIDER")
CLOUD_TTS_API_KEY = _env("CLOUD_TTS_API_KEY")
CLOUD_TTS_BASE_URL = _env("CLOUD_TTS_BASE_URL")
CLOUD_TTS_MODEL = _env("CLOUD_TTS_MODEL")

# ---------------------------------------------------------------------------
# Database
# ---------------------------------------------------------------------------
DATABASE_URL = _env("DATABASE_URL")
IS_POSTGRES = DATABASE_URL.startswith(("postgres://", "postgresql://"))

# Supabase (Postgres-as-a-Service): when configured, the backend talks to
# Supabase's PostgREST API using the service_role key (bypasses RLS). This
# avoids needing the raw Postgres password and works on any host.
SUPABASE_URL = _env("SUPABASE_URL") or _env("NEXT_PUBLIC_SUPABASE_URL")
SUPABASE_SERVICE_ROLE_KEY = _env("SUPABASE_SERVICE_ROLE_KEY")
SUPABASE_ANON_KEY = _env("SUPABASE_ANON_KEY") or _env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")
IS_SUPABASE = bool(SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)

# ---------------------------------------------------------------------------
# Authentication
# ---------------------------------------------------------------------------
AUTH_SECRET = _env("AUTH_SECRET")
AUTH_URL = _env("AUTH_URL", APP_URL)
SESSION_TTL_HOURS = _env_int("SESSION_TTL_HOURS", 168)
SESSION_COOKIE_NAME = _env("SESSION_COOKIE_NAME", "voxira_session")
# Cookies are marked Secure automatically in production unless explicitly disabled.
COOKIE_SECURE = _env_bool("COOKIE_SECURE", IS_PRODUCTION)

# ---------------------------------------------------------------------------
# Authentication — Clerk (user identity provider)
# ---------------------------------------------------------------------------
# The publishable key is safe for the browser; the secret key is server-only.
CLERK_PUBLISHABLE_KEY = _env("VITE_CLERK_PUBLISHABLE_KEY") or _env("CLERK_PUBLISHABLE_KEY")
CLERK_SECRET_KEY = _env("CLERK_SECRET_KEY")
CLERK_ISSUER = _env("CLERK_ISSUER").rstrip("/")
CLERK_JWKS_URL = _env(
    "CLERK_JWKS_URL",
    f"{CLERK_ISSUER}/.well-known/jwks.json" if CLERK_ISSUER else "",
)
CLERK_API_BASE_URL = _env("CLERK_API_BASE_URL", "https://api.clerk.com/v1")
# Session JWT `azp` values we accept, to defend against token re-use from other origins.
CLERK_AUTHORIZED_PARTIES: List[str] = sorted(
    {origin.rstrip("/") for origin in ([APP_URL] + CORS_ORIGINS) if origin}
)
# Whether Clerk is configured (secret key present). When absent, the app falls back
# to the legacy cookie session so local tooling and tests keep working.
CLERK_ENABLED = bool(CLERK_SECRET_KEY and CLERK_ISSUER)

# ---------------------------------------------------------------------------
# Audio storage
# ---------------------------------------------------------------------------
AUDIO_STORAGE_PROVIDER = _env("AUDIO_STORAGE_PROVIDER", "local").lower()  # local | s3
AUDIO_STORAGE_BUCKET = _env("AUDIO_STORAGE_BUCKET")
AUDIO_STORAGE_ACCESS_KEY = _env("AUDIO_STORAGE_ACCESS_KEY")
AUDIO_STORAGE_SECRET_KEY = _env("AUDIO_STORAGE_SECRET_KEY")
AUDIO_STORAGE_ENDPOINT_URL = _env("AUDIO_STORAGE_ENDPOINT_URL")


def validate_config() -> List[str]:
    """Validate required configuration and return a list of warning strings.

    Raises RuntimeError for configuration that would be unsafe or broken in
    production. Non-fatal issues are returned as human-readable warnings.
    """

    warnings: List[str] = []

    if not AUTH_SECRET or len(AUTH_SECRET) < 16:
        raise RuntimeError(
            "AUTH_SECRET is missing or too short. Set a long random value in .env "
            '(python3 -c "import secrets;print(secrets.token_urlsafe(48))").'
        )

    if not CLERK_SECRET_KEY:
        warnings.append(
            "CLERK_SECRET_KEY is not set; Clerk sign-in will be unavailable and only "
            "the legacy cookie session can authenticate requests."
        )
    elif not CLERK_ISSUER:
        warnings.append(
            "CLERK_ISSUER is not set; Clerk session JWTs cannot be verified."
        )
    if not CLERK_PUBLISHABLE_KEY:
        warnings.append(
            "VITE_CLERK_PUBLISHABLE_KEY is not set; the browser bundle cannot initialise Clerk."
        )

    if LLM_PROVIDER == "groq" and not GROQ_API_KEY:
        warnings.append(
            "LLM_PROVIDER=groq but GROQ_API_KEY is not set; text enhancement will fail "
            "until a key is configured. Core TTS is unaffected."
        )
    if LLM_PROVIDER == "google" and not GOOGLE_API_KEY:
        warnings.append(
            "LLM_PROVIDER=google but GOOGLE_API_KEY is not set; text enhancement will fail "
            "until a key is configured. Core TTS is unaffected."
        )
    if LLM_PROVIDER not in ("local", "groq", "google"):
        warnings.append(f"Unknown LLM_PROVIDER '{LLM_PROVIDER}', falling back to 'local'.")

    if TTS_PROVIDER == "cloud":
        missing = [
            name
            for name, value in (
                ("CLOUD_TTS_BASE_URL", CLOUD_TTS_BASE_URL),
                ("CLOUD_TTS_API_KEY", CLOUD_TTS_API_KEY),
            )
            if not value
        ]
        if missing:
            warnings.append(
                "TTS_PROVIDER=cloud but "
                + ", ".join(missing)
                + " is not set; cloud speech generation is unavailable."
            )
    if TTS_PROVIDER not in ("local", "cloud"):
        warnings.append(f"Unknown TTS_PROVIDER '{TTS_PROVIDER}', falling back to 'local'.")

    if IS_PRODUCTION and not IS_POSTGRES:
        warnings.append(
            "Running in production with the bundled SQLite database. Configure DATABASE_URL "
            "(Postgres) so user accounts and history persist across restarts."
        )
    if AUDIO_STORAGE_PROVIDER not in ("local", "s3"):
        warnings.append(
            f"Unknown AUDIO_STORAGE_PROVIDER '{AUDIO_STORAGE_PROVIDER}', falling back to 'local'."
        )
    if IS_PRODUCTION and AUDIO_STORAGE_PROVIDER == "local":
        warnings.append(
            "Audio storage is set to local filesystem in production; generated audio may be "
            "lost on restart or when scaling horizontally. Configure object storage."
        )

    return warnings
