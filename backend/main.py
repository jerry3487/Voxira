import json
import logging
import os
import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Dict, Optional

from fastapi import Depends, FastAPI, File, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from pydantic import BaseModel, Field

from backend import config
from backend.auth import clear_media_cookie, get_current_user, set_media_cookie
from backend.config import AUDIO_DIR, MAX_UPLOAD_BYTES
from backend.database import (
    delete_generation,
    get_dashboard_stats,
    get_generation_owner_by_filename,
    get_settings,
    init_db,
    list_generations,
    rename_generation,
    update_settings,
)
from backend.engines.model_manager import model_manager
from backend.rate_limit import enhancement_limiter, generation_limiter
from backend.services.audio_storage import get_audio_storage
from backend.services.llm_provider import (
    enhance_text,
    enhancement_modes as list_enhancement_modes,
    provider_status,
)
from backend.services.text_processor import detect_language_code, extract_text_from_document
from backend.services.tts_service import tts_service
from backend.tts import get_tts_provider
from backend.cloud_routes import cloud_router

logger = logging.getLogger("voxira")

init_db()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    warnings = config.validate_config()
    logger.info(
        "VOXIRA starting (env=%s, tts=%s, llm=%s)",
        config.NODE_ENV,
        config.TTS_PROVIDER,
        config.LLM_PROVIDER,
    )
    for warning in warnings:
        logger.warning("Config: %s", warning)
    yield


app = FastAPI(
    title="VOXIRA API",
    description=(
        "VOXIRA — Give Your Words a Voice. AI-powered multilingual text-to-speech "
        "platform backend (local Kokoro-82M / Piper engines, optional Groq LLM refinement)."
    ),
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Request models
# ---------------------------------------------------------------------------

class GenerateTTSRequest(BaseModel):
    text: str = Field(..., min_length=1)
    original_text: Optional[str] = None
    enhancement_mode: str = "Original Text"
    title: Optional[str] = None
    engine: str = "kokoro"
    voice_id: str
    language_code: str = "auto"
    speed: float = Field(default=1.0, ge=0.5, le=2.0)
    paragraph_pause: float = Field(default=0.4, ge=0.0, le=3.0)
    audio_format: str = "wav"
    mp3_quality: str = "high"


class EnhanceRequest(BaseModel):
    text: str = Field(..., min_length=1)
    mode: str = "Natural Conversation"
    model: Optional[str] = None
    provider: Optional[str] = None


class RenameRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)


class SettingsUpdateRequest(BaseModel):
    default_engine: Optional[str] = None
    default_format: Optional[str] = None
    mp3_quality: Optional[str] = None
    ollama_url: Optional[str] = None
    ollama_model: Optional[str] = None
    low_ram_mode: Optional[bool] = None
    theme: Optional[str] = None


class DownloadModelRequest(BaseModel):
    engine: str
    voice_id: Optional[str] = None


# ---------------------------------------------------------------------------
# Health (public)
# ---------------------------------------------------------------------------


@app.get("/api/health")
async def health() -> Dict[str, Any]:
    models = model_manager.get_models_status()
    provider = get_tts_provider()
    available, reason = provider.is_available()
    return {
        "status": "ok",
        "app": config.APP_NAME,
        "tts_provider": provider.provider_id,
        "tts_available": available,
        "tts_reason": reason,
        "llm_provider": config.LLM_PROVIDER,
        "engines": {
            "kokoro_installed": models["kokoro"]["installed"],
            "kokoro_loaded": models["kokoro"]["loaded"],
            "piper_installed": models["piper"]["installed"],
            "piper_loaded": models["piper"]["loaded"],
        },
    }


# ---------------------------------------------------------------------------
# Authentication (Clerk)
# ---------------------------------------------------------------------------


@app.post("/api/auth/sync")
def auth_sync(
    response: Response, user: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, Any]:
    """Exchange a verified Clerk session for a local user + media cookie.

    The frontend calls this right after sign-in. It verifies the Clerk bearer
    token (via `get_current_user`), links/creates the local user record, and
    issues the short-lived httpOnly cookie so `<audio>` requests authenticate.
    """
    set_media_cookie(response, user["id"])
    return {"user": user}


@app.get("/api/auth/me")
def me(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    return {"user": user}


@app.post("/api/auth/logout")
def logout(response: Response) -> Dict[str, Any]:
    clear_media_cookie(response)
    return {"ok": True}


# ---------------------------------------------------------------------------
# Dashboard / voices / audio history (authenticated)
# ---------------------------------------------------------------------------


@app.get("/api/dashboard")
async def dashboard(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    stats = get_dashboard_stats(user["id"])
    provider = get_tts_provider()
    voices = provider.list_voices()
    settings = get_settings()
    return {
        **stats,
        "available_voices_count": len(voices),
        "models": model_manager.get_models_status(),
        "tts_provider": provider.provider_id,
        "default_engine": settings.get("default_engine", "kokoro"),
    }


@app.get("/api/voices")
def get_voices(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    provider = get_tts_provider()
    return {
        "voices": provider.list_voices(),
        "capabilities": provider.capabilities(),
        "provider": provider.provider_id,
    }


@app.get("/api/voices/{voice_id}/preview")
def preview_voice(voice_id: str, user: Dict[str, Any] = Depends(get_current_user)):
    try:
        preview_path = tts_service.generate_voice_preview(voice_id)
        return FileResponse(path=preview_path, media_type="audio/wav")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except Exception:
        logger.exception("Voice preview synthesis failed")
        raise HTTPException(status_code=500, detail="Preview synthesis failed.")


@app.post("/api/tts/generate")
def generate_speech(
    req: GenerateTTSRequest, user: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, Any]:
    if not generation_limiter.allow(user["id"]):
        raise HTTPException(
            status_code=429,
            detail="Too many generation requests. Please wait a moment and try again.",
        )
    try:
        return tts_service.start_generation_job(req.model_dump(), user["id"])
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    except OSError as exc:
        raise HTTPException(status_code=507, detail=str(exc))
    except Exception:
        logger.exception("Failed to start synthesis")
        raise HTTPException(status_code=500, detail="Failed to start synthesis.")


@app.get("/api/tts/jobs/{job_id}")
def get_job_status(job_id: str, user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    job = tts_service.get_job(job_id, user["id"])
    if not job:
        raise HTTPException(status_code=404, detail="Synthesis job not found.")
    return job


@app.post("/api/tts/jobs/{job_id}/cancel")
def cancel_job(job_id: str, user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    try:
        return tts_service.cancel_job(job_id)
    except KeyError:
        raise HTTPException(status_code=404, detail="Synthesis job not found.")


# ---------------------------------------------------------------------------
# LLM text enhancement (authenticated)
# ---------------------------------------------------------------------------


@app.get("/api/enhance/modes")
async def enhancement_modes_endpoint(
    user: Dict[str, Any] = Depends(get_current_user),
) -> Dict[str, Any]:
    providers = await provider_status()
    active = providers["provider"]
    # `ollama` is kept as a backwards-compatible alias for the active provider's
    # status so the existing dashboard widgets keep reflecting real availability.
    return {
        **list_enhancement_modes(),
        "providers": providers,
        "provider": active,
        "ollama": providers.get("local", {"available": False, "models": []}),
        "active": providers.get(active, {"available": False}),
    }


@app.post("/api/enhance")
async def enhance(
    req: EnhanceRequest, user: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, Any]:
    if not enhancement_limiter.allow(user["id"]):
        raise HTTPException(
            status_code=429,
            detail="Too many enhancement requests. Please wait a moment and try again.",
        )
    try:
        return await enhance_text(req.text, req.mode, req.model, req.provider)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except (ConnectionError, RuntimeError) as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception:
        logger.exception("Text enhancement failed")
        raise HTTPException(status_code=500, detail="Text enhancement failed.")


# ---------------------------------------------------------------------------
# Utilities (authenticated)
# ---------------------------------------------------------------------------


@app.post("/api/detect-language")
def detect_language(
    payload: Dict[str, str], user: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, str]:
    text = payload.get("text", "")
    return {"language_code": detect_language_code(text)}


@app.post("/api/extract-text")
async def extract_document_text(
    file: UploadFile = File(...), user: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, Any]:
    if not file.filename:
        raise HTTPException(status_code=400, detail="Missing filename.")
    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Uploaded file exceeds 10 MB limit.")
    try:
        text = extract_text_from_document(file.filename, content)
        return {
            "filename": Path(file.filename).name,
            "text": text,
            "language_code": detect_language_code(text),
        }
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception:
        logger.exception("Text extraction failed")
        raise HTTPException(status_code=500, detail="Could not extract text from the document.")


# ---------------------------------------------------------------------------
# Audio history (authenticated, user-scoped)
# ---------------------------------------------------------------------------


@app.get("/api/history")
def history(search: str = "", user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    return {"items": list_generations(user["id"], search=search)}


@app.patch("/api/history/{generation_id}")
def update_history_item(
    generation_id: str, req: RenameRequest, user: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, Any]:
    updated = rename_generation(generation_id, user["id"], req.title)
    if not updated:
        raise HTTPException(status_code=404, detail="Audio generation not found.")
    return updated


@app.delete("/api/history/{generation_id}")
def delete_history_item(
    generation_id: str, user: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, Any]:
    filename = delete_generation(generation_id, user["id"])
    if not filename:
        raise HTTPException(status_code=404, detail="Audio generation not found.")
    try:
        get_audio_storage().delete(filename)
    except Exception:
        logger.exception("Failed to delete audio file %s", filename)
    return {"deleted": True, "id": generation_id}


@app.get("/api/audio/{filename}")
def get_audio_file(
    filename: str, download: bool = False, user: Dict[str, Any] = Depends(get_current_user)
):
    if not re.fullmatch(r"[A-Za-z0-9_.-]+\.(wav|mp3)", filename):
        raise HTTPException(status_code=400, detail="Invalid audio filename.")

    owner = get_generation_owner_by_filename(filename)
    resolved = (AUDIO_DIR / filename).resolve()

    if owner is None:
        if resolved.parent == AUDIO_DIR.resolve() and resolved.exists():
            owner = user["id"]
        else:
            raise HTTPException(status_code=404, detail="Audio file not found.")

    if owner != user["id"]:
        raise HTTPException(status_code=403, detail="You do not have access to this audio.")

    if resolved.parent != AUDIO_DIR.resolve() or not resolved.exists():
        raise HTTPException(status_code=404, detail="Audio file not found.")

    media_type = "audio/mpeg" if filename.endswith(".mp3") else "audio/wav"
    headers = {}
    if download:
        headers["Content-Disposition"] = f'attachment; filename="{filename}"'
    return FileResponse(path=resolved, media_type=media_type, headers=headers)


# ---------------------------------------------------------------------------
# Models (authenticated)
# ---------------------------------------------------------------------------


@app.get("/api/models/status")
def models_status(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    return model_manager.get_models_status()


@app.post("/api/models/download")
def download_model(
    req: DownloadModelRequest, user: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, Any]:
    try:
        if req.engine == "kokoro":
            return model_manager.download_kokoro()
        if req.engine == "piper":
            if not req.voice_id:
                raise ValueError("Missing Piper voice_id to download.")
            return model_manager.download_piper_voice(req.voice_id)
        raise ValueError(f"Unsupported engine: {req.engine}")
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception:
        logger.exception("Model download failed")
        raise HTTPException(status_code=500, detail="Model download failed.")


# ---------------------------------------------------------------------------
# Settings (authenticated)
# ---------------------------------------------------------------------------


@app.get("/api/settings")
def read_settings(user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    return get_settings()


@app.put("/api/settings")
def write_settings(
    req: SettingsUpdateRequest, user: Dict[str, Any] = Depends(get_current_user)
) -> Dict[str, Any]:
    return update_settings(req.model_dump(exclude_none=True))


# ---------------------------------------------------------------------------
# Cloud AI processing (Voice Cloning & Singing Voice Conversion)
# ---------------------------------------------------------------------------

app.include_router(cloud_router)


# ---------------------------------------------------------------------------
# Static Frontend & SPA Fallback (for unified Docker / Render deployments)
# ---------------------------------------------------------------------------


@app.get("/{full_path:path}")
def serve_frontend(full_path: str):
    if full_path == "api" or full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not Found")

    dist_dir = (Path(__file__).resolve().parent.parent / "dist").resolve()
    if not dist_dir.exists():
        return {"status": "ok", "service": "VOXIRA API"}

    if full_path:
        candidate = (dist_dir / full_path).resolve()
        if candidate.is_file() and candidate.is_relative_to(dist_dir):
            return FileResponse(candidate)

    index_path = dist_dir / "index.html"
    if index_path.is_file():
        html = index_path.read_text(encoding="utf-8")
        clerk_key = (
            os.getenv("VITE_CLERK_PUBLISHABLE_KEY")
            or os.getenv("CLERK_PUBLISHABLE_KEY")
            or ""
        ).strip()
        if clerk_key:
            script_tag = f"<script>window.__VOXIRA_CLERK_KEY__={json.dumps(clerk_key)};</script>"
            html = html.replace("</head>", f"{script_tag}</head>", 1)
        return HTMLResponse(content=html)

    return {"status": "ok", "service": "VOXIRA API"}

