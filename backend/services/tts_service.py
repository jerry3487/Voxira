import re
import shutil
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from backend.config import AUDIO_DIR, PREVIEW_DIR, TEMP_DIR
from backend.database import insert_generation
from backend.services.audio_processor import compute_waveform, merge_audio_chunks, save_audio_file
from backend.services.audio_storage import get_audio_storage
from backend.services.text_processor import (
    detect_language_code,
    split_into_paragraph_chunks,
    validate_text,
)
from backend.tts import get_local_provider

PREVIEW_SENTENCES = {
    "en-US": "Hello! I am an open-source local voice running directly on your machine.",
    "en-GB": "Hello! I am an open-source British voice running locally on your computer.",
    "es-ES": "¡Hola! Soy una voz de código abierto funcionando localmente en tu equipo.",
    "fr-FR": "Bonjour ! Je suis une voix open source qui fonctionne localement sur votre appareil.",
    "hi-IN": "नमस्ते! मैं आपके कंप्यूटर पर स्थानीय रूप से चलने वाली एक ओपन-सोर्स आवाज़ हूँ।",
    "it-IT": "Ciao! Sono una voce open source che funziona localmente sul tuo computer.",
    "ja-JP": "こんにちは！ローカル環境で動作するオープンソースの音声です。",
    "pt-BR": "Olá! Eu sou uma voz de código aberto rodando localmente no seu computador.",
    "ta-IN": "வணக்கம்! உங்கள் கணினியில் நேரடியாக இயங்கும் திறந்த மூலக் குரல் நான்.",
    "zh-CN": "你好！我是一个在你的设备上本地运行的开源语音。",
}


class TTSService:
    def __init__(self) -> None:
        # Single worker prevents concurrent CPU/RAM spikes on 4-core / low-RAM machines
        self._executor = ThreadPoolExecutor(max_workers=1)
        self._jobs: Dict[str, Dict[str, Any]] = {}
        self._cancel_flags: Dict[str, threading.Event] = {}
        self._lock = threading.Lock()
        self._provider = get_local_provider()
        self._storage = get_audio_storage()
        self._cleanup_stale_temp_files()

    def _cleanup_stale_temp_files(self) -> None:
        for item in TEMP_DIR.glob("*"):
            try:
                if item.is_file():
                    item.unlink(missing_ok=True)
            except Exception:
                pass

    def _check_disk_space(self, min_mb: int = 50) -> None:
        usage = shutil.disk_usage(AUDIO_DIR)
        free_mb = usage.free / (1024 * 1024)
        if free_mb < min_mb:
            raise OSError("Insufficient disk space to write generated audio.")

    def _find_voice(self, voice_id: str, engine_id: Optional[str] = None) -> Dict[str, Any]:
        return self._provider.find_voice(voice_id, engine_id)

    def start_generation_job(self, payload: Dict[str, Any], user_id: str) -> Dict[str, Any]:
        self._check_disk_space()
        raw_text = payload.get("text", "")
        original_text = payload.get("original_text") or raw_text
        cleaned_text = validate_text(raw_text)

        engine_id = payload.get("engine")
        voice_id = payload.get("voice_id")
        if not voice_id:
            raise ValueError("Please select an available AI voice.")

        # Detect Tamil Unicode characters (U+0B80 to U+0BFF)
        has_tamil_script = bool(re.search(r"[\u0B80-\u0BFF]", cleaned_text))
        language_code = payload.get("language_code") or "auto"
        if language_code == "auto":
            language_code = "ta-IN" if has_tamil_script else detect_language_code(cleaned_text)
        elif has_tamil_script:
            language_code = "ta-IN"

        # Resolve voice metadata across engines
        try:
            voice_meta = self._find_voice(voice_id, engine_id)
        except ValueError:
            voice_meta = self._find_voice(voice_id, None)

        # If Tamil is detected or requested, route to an installed Tamil voice
        # if the selected voice/engine cannot synthesize Tamil
        if language_code == "ta-IN" and voice_meta.get("language_code") != "ta-IN":
            tamil_voices = [
                v
                for v in self._provider.list_voices()
                if v.get("language_code") == "ta-IN" and v.get("engine") in ("piper", "edge")
            ]
            if tamil_voices:
                voice_meta = next(
                    (v for v in tamil_voices if "Valluvar" in v["id"]), tamil_voices[0]
                )

        engine = self._provider.get_engine(voice_meta["engine"])
        if not engine.is_model_installed():
            raise FileNotFoundError(
                f"{engine.engine_name} model is not installed. Please download it in Settings."
            )

        audio_format = (payload.get("audio_format") or "wav").lower()
        if audio_format not in engine.get_capabilities()["supported_formats"]:
            raise ValueError(
                f"Format '{audio_format}' is not supported by {engine.engine_name}."
            )

        speed = float(payload.get("speed", 1.0))
        paragraph_pause = float(payload.get("paragraph_pause", 0.4))
        mp3_quality = payload.get("mp3_quality", "high")
        title = (payload.get("title") or "").strip()
        if not title:
            words = cleaned_text.split()[:6]
            title = " ".join(words) + ("..." if len(cleaned_text.split()) > 6 else "")

        chunks = split_into_paragraph_chunks(cleaned_text)
        if not chunks:
            raise ValueError("No speakable text chunks found.")

        job_id = uuid.uuid4().hex[:12]
        cancel_event = threading.Event()
        job_state = {
            "job_id": job_id,
            "status": "queued",
            "progress": 0,
            "current_chunk": 0,
            "total_chunks": len(chunks),
            "message": "Queued for local speech synthesis...",
            "error": None,
            "generation": None,
            "created_at": time.time(),
        }
        with self._lock:
            self._jobs[job_id] = job_state
            self._cancel_flags[job_id] = cancel_event

        self._executor.submit(
            self._run_job,
            job_id,
            cancel_event,
            user_id,
            chunks,
            original_text,
            cleaned_text if payload.get("enhancement_mode", "Original Text") != "Original Text" else None,
            payload.get("enhancement_mode", "Original Text"),
            title,
            voice_meta,
            language_code,
            speed,
            paragraph_pause,
            audio_format,
            mp3_quality,
        )
        return dict(job_state)

    def _update_job(self, job_id: str, **kwargs: Any) -> None:
        with self._lock:
            if job_id in self._jobs:
                self._jobs[job_id].update(kwargs)

    def _run_job(
        self,
        job_id: str,
        cancel_event: threading.Event,
        user_id: str,
        chunks: List[Tuple[str, bool]],
        original_text: str,
        enhanced_text: Optional[str],
        enhancement_mode: str,
        title: str,
        voice_meta: Dict[str, Any],
        language_code: str,
        speed: float,
        paragraph_pause: float,
        audio_format: str,
        mp3_quality: str,
    ) -> None:
        try:
            self._update_job(
                job_id,
                status="processing",
                progress=5,
                message=f"Initializing {voice_meta['engine_name']} on CPU...",
            )

            synthesized: List[Tuple[np.ndarray, int, bool]] = []
            total = len(chunks)
            for idx, (chunk_text, is_para_end) in enumerate(chunks):
                if cancel_event.is_set():
                    self._update_job(
                        job_id,
                        status="cancelled",
                        message="Generation cancelled by user.",
                    )
                    return

                self._update_job(
                    job_id,
                    status="processing",
                    current_chunk=idx + 1,
                    progress=min(85, 10 + int(((idx) / max(1, total)) * 75)),
                    message=f"Synthesizing segment {idx + 1} of {total}...",
                )
                samples, sr = self._provider.synth_chunk(
                    voice_meta["engine"],
                    chunk_text,
                    voice_id=voice_meta["id"],
                    speed=speed,
                    language_code=language_code,
                )
                synthesized.append((samples, sr, is_para_end))

            if cancel_event.is_set():
                self._update_job(
                    job_id, status="cancelled", message="Generation cancelled by user."
                )
                return

            self._update_job(
                job_id, status="merging", progress=90, message="Merging audio segments..."
            )
            merged, sample_rate = merge_audio_chunks(synthesized, paragraph_pause=paragraph_pause)
            waveform = compute_waveform(merged, bars=96)

            gen_id = uuid.uuid4().hex[:12]
            filename = f"vox_{gen_id}.{audio_format}"
            duration = self._storage.save(
                filename,
                merged,
                sample_rate,
                audio_format=audio_format,
                mp3_quality=mp3_quality,
            )

            record = insert_generation(
                {
                    "id": gen_id,
                    "user_id": user_id,
                    "title": title,
                    "original_text": original_text,
                    "enhanced_text": enhanced_text,
                    "enhancement_mode": enhancement_mode,
                    "voice_id": voice_meta["id"],
                    "voice_name": voice_meta["name"],
                    "language": voice_meta["language"],
                    "language_code": voice_meta["language_code"],
                    "model": voice_meta["model"],
                    "engine": voice_meta["engine"],
                    "audio_filename": filename,
                    "audio_format": audio_format,
                    "duration_seconds": duration,
                    "speed": speed,
                    "paragraph_pause": paragraph_pause,
                    "waveform": waveform,
                }
            )
            self._update_job(
                job_id,
                status="completed",
                progress=100,
                current_chunk=total,
                message="Audio ready.",
                generation=record,
            )
        except Exception as exc:
            self._update_job(
                job_id,
                status="error",
                error=str(exc),
                message=f"Generation failed: {exc}",
            )

    def get_job(self, job_id: str, user_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
        with self._lock:
            job = self._jobs.get(job_id)
            if not job:
                return None
            job = dict(job)
        generation = job.get("generation")
        if generation is not None and user_id is not None and generation.get("user_id") != user_id:
            # Do not leak another user's generation via job polling.
            job["generation"] = None
        return job

    def cancel_job(self, job_id: str) -> Dict[str, Any]:
        with self._lock:
            flag = self._cancel_flags.get(job_id)
            job = self._jobs.get(job_id)
            if not job:
                raise KeyError("Generation job not found.")
            if flag:
                flag.set()
            if job["status"] in ("queued", "processing", "merging"):
                job["status"] = "cancelled"
                job["message"] = "Cancelling generation..."
            return dict(job)

    def generate_voice_preview(self, voice_id: str) -> Path:
        voice_meta = self._find_voice(voice_id)
        safe_id = "".join(c for c in voice_id if c.isalnum() or c in ("-", "_"))
        preview_path = PREVIEW_DIR / f"preview_{safe_id}.wav"
        if preview_path.exists() and preview_path.stat().st_size > 1000:
            return preview_path

        language_code = voice_meta["language_code"]
        samples, sr = self._provider.synth_chunk(
            voice_meta["engine"],
            PREVIEW_SENTENCES.get(language_code, PREVIEW_SENTENCES["en-US"]),
            voice_id=voice_meta["id"],
            speed=1.0,
            language_code=language_code,
        )
        merged, sample_rate = merge_audio_chunks([(samples, sr, False)], paragraph_pause=0.0)
        save_audio_file(merged, sample_rate, preview_path, audio_format="wav")
        return preview_path


tts_service = TTSService()
