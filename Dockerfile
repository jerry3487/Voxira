# =============================================================================
# VOXIRA — FULL-STACK DOCKER IMAGE (Vite React Frontend + FastAPI TTS Backend)
# -----------------------------------------------------------------------------
# Stage 1 builds the React/Vite UI into /frontend/dist.
# Stage 2 installs Python + TTS runtime deps and serves BOTH the built UI (/)
# and the FastAPI API (/api/*) on $PORT (8000 default).
# =============================================================================

# --- Stage 1: Frontend build --------------------------------------------------
FROM node:22-slim AS frontend-builder

WORKDIR /frontend

COPY package.json package-lock.json ./
RUN npm ci

COPY index.html vite.config.ts tsconfig.json ./
COPY src/ ./src/

ARG VITE_CLERK_PUBLISHABLE_KEY=""
ARG VITE_API_BASE_URL=""
ENV VITE_CLERK_PUBLISHABLE_KEY=$VITE_CLERK_PUBLISHABLE_KEY \
    VITE_API_BASE_URL=$VITE_API_BASE_URL

RUN npm run build


# --- Stage 2: Python FastAPI + TTS runtime -----------------------------------
FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    DEBIAN_FRONTEND=noninteractive \
    PORT=8000

# System packages required by the TTS engines and audio pipeline:
#   espeak-ng   -> phonemization used by Piper / Kokoro
#   ffmpeg      -> MP3 encoding of generated WAV output
#   libsndfile1 -> WAV read/write via SoundFile
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        espeak-ng \
        ffmpeg \
        libsndfile1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Install Python dependencies first for better layer caching.
COPY requirements.txt ./
RUN pip install --upgrade pip && pip install -r requirements.txt

# Application code (the FastAPI app + engines + services) + built frontend.
COPY backend/ ./backend/
COPY --from=frontend-builder /frontend/dist ./dist/

# Writable data layout. Models are downloaded at runtime (Settings -> Open-Source
# Speech Models) or can be baked in by copying data/models/ before this line.
RUN mkdir -p \
        data/models/kokoro \
        data/models/piper \
        data/audio_outputs \
        data/previews \
        data/temp

EXPOSE 8000

# Liveness probe against the FastAPI health endpoint.
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
    CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4).status == 200 else 1)"

# Honor the platform-provided $PORT (Render/Railway/Fly) and default to 8000.
CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
