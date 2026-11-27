"""Local TTS provider.

Wraps the existing local CPU engines (Kokoro-82M, Piper TTS) managed by
`model_manager`. This preserves the original, working speech-generation
implementation — it is only re-exposed through the provider interface.
"""

from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from backend.engines.model_manager import model_manager
from backend.tts.base import TTSProvider


class LocalTTSProvider(TTSProvider):
    provider_id = "local"
    display_name = "Local CPU Engines (Kokoro-82M / Piper)"

    def is_available(self) -> Tuple[bool, str]:
        installed = [
            engine.engine_name
            for engine in model_manager.engines.values()
            if engine.is_model_installed()
        ]
        if installed:
            return True, ", ".join(installed)
        return False, "No local TTS model is installed yet. Download one in Settings."

    def list_voices(self) -> List[Dict[str, Any]]:
        return model_manager.get_all_voices()

    def capabilities(self) -> Dict[str, Any]:
        return model_manager.get_capabilities_map()

    def find_voice(self, voice_id: str, engine_id: Optional[str] = None) -> Dict[str, Any]:
        for voice in self.list_voices():
            if voice["id"] == voice_id and (engine_id is None or voice["engine"] == engine_id):
                return voice
        raise ValueError(
            f"Voice '{voice_id}' is not installed or not supported by the selected engine."
        )

    def get_engine(self, engine_id: str):
        return model_manager.get_engine(engine_id)

    def ensure_engine_ready(self, engine_id: str):
        return model_manager.ensure_engine_ready(engine_id)

    def models_status(self) -> Dict[str, Any]:
        return model_manager.get_models_status()

    def synth_chunk(
        self,
        engine_id: Optional[str],
        text: str,
        voice_id: str,
        speed: float,
        language_code: str,
    ) -> Tuple[np.ndarray, int]:
        engine = model_manager.ensure_engine_ready(engine_id or "kokoro")
        return engine.synthesize_chunk(
            text, voice_id=voice_id, speed=speed, language_code=language_code
        )
