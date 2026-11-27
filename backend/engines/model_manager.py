import threading
from pathlib import Path
from typing import Any, Dict, List

import httpx

from backend.config import (
    KOKORO_DIR,
    KOKORO_MODEL_FILENAME,
    KOKORO_MODEL_URL,
    KOKORO_VOICES_FILENAME,
    KOKORO_VOICES_URL,
    PIPER_DIR,
    PIPER_VOICE_CATALOG,
)
from backend.database import get_settings
from backend.engines.base import TTSEngine
from backend.engines.edge_engine import EdgeEngine
from backend.engines.kokoro_engine import KokoroEngine
from backend.engines.piper_engine import PiperEngine


class ModelManager:
    """Manages local TTS engine instances, lazy loading, low-RAM unloading, and model downloads."""

    def __init__(self) -> None:
        self.engines: Dict[str, TTSEngine] = {
            "kokoro": KokoroEngine(),
            "piper": PiperEngine(),
            "edge": EdgeEngine(),
        }
        self._download_lock = threading.Lock()
        self._download_state: Dict[str, Dict[str, Any]] = {}

    def get_engine(self, engine_id: str) -> TTSEngine:
        engine = self.engines.get(engine_id)
        if not engine:
            raise ValueError(f"Unknown TTS engine: {engine_id}")
        return engine

    def ensure_engine_ready(self, engine_id: str) -> TTSEngine:
        engine = self.get_engine(engine_id)
        settings = get_settings()
        if settings.get("low_ram_mode", True):
            for other_id, other_engine in self.engines.items():
                if other_id != engine_id and other_engine.is_loaded():
                    other_engine.unload()
        if not engine.is_loaded():
            engine.load()
        return engine

    def get_all_voices(self) -> List[Dict[str, Any]]:
        voices: List[Dict[str, Any]] = []
        for engine in self.engines.values():
            voices.extend(engine.get_voices())
        return voices

    def get_capabilities_map(self) -> Dict[str, Any]:
        return {eid: eng.get_capabilities() for eid, eng in self.engines.items()}

    def get_models_status(self) -> Dict[str, Any]:
        kokoro = self.engines["kokoro"]
        piper: PiperEngine = self.engines["piper"]  # type: ignore

        kokoro_size_mb = 0.0
        if kokoro.is_model_installed():
            kokoro_size_mb = round(
                (
                    (KOKORO_DIR / KOKORO_MODEL_FILENAME).stat().st_size
                    + (KOKORO_DIR / KOKORO_VOICES_FILENAME).stat().st_size
                )
                / (1024 * 1024),
                1,
            )

        piper_voices_status = []
        for vid, meta in PIPER_VOICE_CATALOG.items():
            installed = piper.is_voice_installed(vid)
            size_mb = 0.0
            if installed:
                size_mb = round(
                    (PIPER_DIR / f"{vid}.onnx").stat().st_size / (1024 * 1024), 1
                )
            piper_voices_status.append(
                {
                    "id": vid,
                    "name": meta["name"],
                    "language": meta["language"],
                    "gender": meta["gender"],
                    "installed": installed,
                    "size_mb": size_mb,
                    "download": self._download_state.get(f"piper:{vid}"),
                }
            )

        return {
            "kokoro": {
                "installed": kokoro.is_model_installed(),
                "loaded": kokoro.is_loaded(),
                "model_name": "Kokoro-82M (v1.0 int8 ONNX)",
                "license": "Apache-2.0",
                "size_mb": kokoro_size_mb,
                "voice_count": len(kokoro.get_voices()),
                "download": self._download_state.get("kokoro"),
            },
            "piper": {
                "installed": piper.is_model_installed(),
                "loaded": piper.is_loaded(),
                "model_name": "Piper TTS (ONNX)",
                "license": "MIT",
                "voice_count": len(piper.get_voices()),
                "voices": piper_voices_status,
            },
        }

    def _download_file(self, url: str, dest: Path, key: str, label: str) -> None:
        tmp_dest = dest.with_suffix(dest.suffix + ".part")
        with httpx.stream("GET", url, follow_redirects=True, timeout=180.0) as resp:
            resp.raise_for_status()
            total = int(resp.headers.get("content-length", 0))
            downloaded = 0
            with open(tmp_dest, "wb") as f:
                for chunk in resp.iter_bytes(chunk_size=65536):
                    f.write(chunk)
                    downloaded += len(chunk)
                    pct = int((downloaded / total) * 100) if total > 0 else 0
                    self._download_state[key] = {
                        "status": "downloading",
                        "label": label,
                        "progress": pct,
                    }
        tmp_dest.replace(dest)

    def download_kokoro(self) -> Dict[str, Any]:
        key = "kokoro"
        with self._download_lock:
            self._download_state[key] = {
                "status": "downloading",
                "label": "Downloading Kokoro-82M int8 ONNX",
                "progress": 0,
            }
            try:
                self._download_file(
                    KOKORO_MODEL_URL,
                    KOKORO_DIR / KOKORO_MODEL_FILENAME,
                    key,
                    "Downloading Kokoro-82M model weights (~88 MB)",
                )
                self._download_file(
                    KOKORO_VOICES_URL,
                    KOKORO_DIR / KOKORO_VOICES_FILENAME,
                    key,
                    "Downloading Kokoro-82M voice embeddings (~27 MB)",
                )
                # Reset cached voice list
                self.engines["kokoro"]._installed_voice_ids = None  # type: ignore
                self._download_state[key] = {
                    "status": "completed",
                    "label": "Kokoro-82M installed",
                    "progress": 100,
                }
            except Exception as exc:
                self._download_state[key] = {
                    "status": "error",
                    "label": f"Download failed: {exc}",
                    "progress": 0,
                }
                raise
        return self.get_models_status()

    def download_piper_voice(self, voice_id: str) -> Dict[str, Any]:
        if voice_id not in PIPER_VOICE_CATALOG:
            raise ValueError(f"Unknown Piper voice: {voice_id}")
        meta = PIPER_VOICE_CATALOG[voice_id]
        key = f"piper:{voice_id}"
        with self._download_lock:
            self._download_state[key] = {
                "status": "downloading",
                "label": f"Downloading {meta['name']}",
                "progress": 0,
            }
            try:
                self._download_file(
                    meta["onnx_url"],
                    PIPER_DIR / f"{voice_id}.onnx",
                    key,
                    f"Downloading {meta['name']} ONNX",
                )
                self._download_file(
                    meta["config_url"],
                    PIPER_DIR / f"{voice_id}.onnx.json",
                    key,
                    f"Downloading {meta['name']} config",
                )
                self._download_state[key] = {
                    "status": "completed",
                    "label": f"{meta['name']} installed",
                    "progress": 100,
                }
            except Exception as exc:
                self._download_state[key] = {
                    "status": "error",
                    "label": f"Download failed: {exc}",
                    "progress": 0,
                }
                raise
        return self.get_models_status()


model_manager = ModelManager()
