"""Cloud TTS provider adapter (multi-provider ready).

This adapter is intentionally a thin, honest shell: it is wired to configuration
(CLOUD_TTS_*) so a real cloud speech API can be plugged in without changing the
synthesis pipeline. It does NOT fabricate voices or pretend to synthesize audio.

To integrate a real cloud TTS engine, implement `_synthesize_via_api` (and
`list_voices`) for that provider's HTTP contract, then set:

    TTS_PROVIDER=cloud
    CLOUD_TTS_PROVIDER=<name>
    CLOUD_TTS_BASE_URL=<api base url>
    CLOUD_TTS_API_KEY=<key>          # server-side only
    CLOUD_TTS_MODEL=<model>

NOTE: Groq is an LLM provider and is NOT a supported value here.
"""

from typing import Any, Dict, List, Optional, Tuple

import numpy as np

from backend import config
from backend.tts.base import TTSProvider


class CloudTTSProvider(TTSProvider):
    provider_id = "cloud"
    display_name = "Cloud TTS Provider"

    def _configured(self) -> bool:
        return bool(config.CLOUD_TTS_PROVIDER and config.CLOUD_TTS_BASE_URL)

    def is_available(self) -> Tuple[bool, str]:
        if not self._configured():
            return False, (
                "Cloud TTS is not configured. Set CLOUD_TTS_PROVIDER and CLOUD_TTS_BASE_URL "
                "(and CLOUD_TTS_API_KEY) to enable a cloud speech engine."
            )
        return True, config.CLOUD_TTS_PROVIDER

    def list_voices(self) -> List[Dict[str, Any]]:
        # No voices are advertised until a concrete provider adapter is implemented,
        # to avoid showing options that cannot actually be synthesized.
        return []

    def capabilities(self) -> Dict[str, Any]:
        return {
            "cloud": {
                "provider": config.CLOUD_TTS_PROVIDER or None,
                "model": config.CLOUD_TTS_MODEL or None,
                "supported_formats": ["wav"],
                "supports_speed": True,
                "supports_pitch": False,
                "supports_volume": False,
                "configured": self._configured(),
            }
        }

    def find_voice(self, voice_id: str, engine_id: Optional[str] = None) -> Dict[str, Any]:
        voices = self.list_voices()
        for voice in voices:
            if voice["id"] == voice_id:
                return voice
        raise ValueError(
            "Cloud TTS voice resolution is not implemented for the configured provider."
        )

    def synth_chunk(
        self,
        engine_id: Optional[str],
        text: str,
        voice_id: str,
        speed: float,
        language_code: str,
    ) -> Tuple[np.ndarray, int]:
        available, reason = self.is_available()
        if not available:
            raise RuntimeError(reason)
        raise NotImplementedError(
            "Cloud TTS synthesis is not implemented yet. Implement the adapter for "
            f"CLOUD_TTS_PROVIDER='{config.CLOUD_TTS_PROVIDER}' to enable it."
        )
