"""TTS provider abstraction (text-to-speech engines).

Text-to-speech is a separate concern from LLM text generation. Providers expose
a single interface so additional cloud speech engines can be added without
touching the job/synthesis pipeline in `backend/services/tts_service.py`.

Providers must NEVER advertise voices they cannot actually synthesize.
"""

from abc import ABC, abstractmethod
from typing import Any, Dict, List, Optional, Tuple

import numpy as np


class TTSProvider(ABC):
    provider_id: str
    display_name: str

    @abstractmethod
    def is_available(self) -> Tuple[bool, str]:
        """Return (available, reason_if_not)."""

    @abstractmethod
    def list_voices(self) -> List[Dict[str, Any]]:
        """Return only voices this provider can genuinely synthesize right now."""

    @abstractmethod
    def capabilities(self) -> Dict[str, Any]:
        """Return provider/engine capability metadata for the frontend."""

    @abstractmethod
    def find_voice(self, voice_id: str, engine_id: Optional[str] = None) -> Dict[str, Any]:
        """Resolve a voice by id, optionally restricted to an engine."""

    @abstractmethod
    def synth_chunk(
        self,
        engine_id: Optional[str],
        text: str,
        voice_id: str,
        speed: float,
        language_code: str,
    ) -> Tuple[np.ndarray, int]:
        """Synthesize one text chunk and return (float32 samples, sample_rate)."""
