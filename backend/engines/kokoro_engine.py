import threading
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from backend.config import (
    KOKORO_DIR,
    KOKORO_MODEL_FILENAME,
    KOKORO_VOICE_CATALOG,
    KOKORO_VOICES_FILENAME,
)
from backend.engines.base import TTSEngine


class KokoroEngine(TTSEngine):
    engine_id = "kokoro"
    engine_name = "Kokoro-82M"
    license_name = "Apache-2.0"

    def __init__(self) -> None:
        self._model = None
        self._lock = threading.Lock()
        self._installed_voice_ids: Optional[List[str]] = None

    @property
    def model_path(self):
        return KOKORO_DIR / KOKORO_MODEL_FILENAME

    @property
    def voices_path(self):
        return KOKORO_DIR / KOKORO_VOICES_FILENAME

    def get_capabilities(self) -> Dict[str, Any]:
        return {
            "engine_id": self.engine_id,
            "engine_name": self.engine_name,
            "license": self.license_name,
            "supports_speed": True,
            "min_speed": 0.6,
            "max_speed": 1.8,
            "supports_style": False,  # Style is intrinsic to each Kokoro voice embedding
            "supports_paragraph_pause": True,
            "supported_formats": ["wav", "mp3"],
            "supports_mp3_quality": True,
        }

    def is_model_installed(self) -> bool:
        return (
            self.model_path.exists()
            and self.model_path.stat().st_size > 1_000_000
            and self.voices_path.exists()
            and self.voices_path.stat().st_size > 100_000
        )

    def is_loaded(self) -> bool:
        return self._model is not None

    def load(self) -> None:
        with self._lock:
            if self._model is not None:
                return
            if not self.is_model_installed():
                raise FileNotFoundError(
                    "Kokoro-82M model files are not downloaded yet. Open Settings to download them."
                )
            from kokoro_onnx import Kokoro

            self._model = Kokoro(str(self.model_path), str(self.voices_path))
            if hasattr(self._model, "get_voices"):
                self._installed_voice_ids = list(self._model.get_voices())

    def unload(self) -> None:
        with self._lock:
            self._model = None

    def _read_installed_voice_ids(self) -> List[str]:
        if self._installed_voice_ids is not None:
            return self._installed_voice_ids
        if not self.voices_path.exists():
            return []
        try:
            with np.load(self.voices_path, allow_pickle=False) as data:
                self._installed_voice_ids = sorted(list(data.files))
                return self._installed_voice_ids
        except Exception:
            return []

    def get_voices(self) -> List[Dict[str, Any]]:
        if not self.is_model_installed():
            return []
        available_ids = set(self._read_installed_voice_ids())
        voices: List[Dict[str, Any]] = []
        for voice_id, meta in KOKORO_VOICE_CATALOG.items():
            if available_ids and voice_id not in available_ids:
                continue
            voices.append(
                {
                    "id": voice_id,
                    "name": meta["name"],
                    "gender": meta["gender"],
                    "language": meta["language"],
                    "language_code": meta["language_code"],
                    "kokoro_lang": meta["kokoro_lang"],
                    "style": meta["style"],
                    "engine": self.engine_id,
                    "engine_name": self.engine_name,
                    "model": "kokoro-v1.0-int8",
                    "installed": True,
                }
            )
        return voices

    def synthesize_chunk(
        self, text: str, voice_id: str, speed: float = 1.0, language_code: str = "en-US"
    ) -> Tuple[np.ndarray, int]:
        if self._model is None:
            self.load()
        meta = KOKORO_VOICE_CATALOG.get(voice_id)
        if not meta:
            raise ValueError(f"Unsupported Kokoro voice: {voice_id}")

        kokoro_lang = meta["kokoro_lang"]
        clamped_speed = max(0.6, min(1.8, float(speed)))
        with self._lock:
            samples, sample_rate = self._model.create(
                text,
                voice=voice_id,
                speed=clamped_speed,
                lang=kokoro_lang,
            )
        return np.asarray(samples, dtype=np.float32), int(sample_rate)
