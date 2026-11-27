# =============================================================================
# VOXIRA — TTS BACKEND IMAGE (Python FastAPI + Kokoro-82M / Piper TTS)
# -----------------------------------------------------------------------------
# This image is the LOCAL text-to-speech BACKEND ONLY (the FastAPI service that
# runs the CPU/ONNX speech engines). It is NOT the VOXIRA web frontend.
# Deploy the React/Vite frontend separately (e.g. Vercel) and point it at this
# service with VITE_API_BASE_URL=<this-service-url>.
#
# Build:  docker build -t voxira-tts .
# Run:    docker run -p 8000:8000 -v voxira_data:/app/data voxira-tts
# =============================================================================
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

# Application code (the FastAPI app + engines + services).
COPY backend/ ./backend/

# Writable data layout. Models are downloaded at runtime (Settings -> Open-Source
# Speech Models) or can be baked in by copying data/models/ before this line.
# Kokoro-82M + Piper voices need several hundred MB of disk; mount a volume at
# /app/data in production so models and audio persist across restarts.
RUN mkdir -p \
        data/models/kokoro \
        data/models/piper \
        data/audio_outputs \
        data/previews \
        data/temp

EXPOSE 8000

# Liveness probe against the FastAPI health endpoint.
# Uses the stdlib (the slim base image has no curl/wget).
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 \
    CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4).status == 200 else 1)"

# Honor the platform-provided $PORT (Render/Railway/Fly) and default to 8000.
CMD ["sh", "-c", "uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8000}"]
