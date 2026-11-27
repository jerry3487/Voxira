from abc import ABC, abstractmethod
from typing import Any, Dict, List, Tuple

import numpy as np


class TTSEngine(ABC):
    """Modular abstract interface for local open-source TTS engines."""

    engine_id: str
    engine_name: str
    license_name: str

    @abstractmethod
    def get_capabilities(self) -> Dict[str, Any]:
        """Return capabilities exposed to frontend (speed, formats, quality, etc.)."""

    @abstractmethod
    def is_model_installed(self) -> bool:
        """Check whether required local model weights exist on disk."""

    @abstractmethod
    def is_loaded(self) -> bool:
        """Check whether model is currently loaded in RAM."""

    @abstractmethod
    def load(self) -> None:
        """Lazy-load model weights into memory."""

    @abstractmethod
    def unload(self) -> None:
        """Release model weights from memory."""

    @abstractmethod
    def get_voices(self) -> List[Dict[str, Any]]:
        """Return ONLY voices genuinely supported by installed local model files."""

    @abstractmethod
    def synthesize_chunk(
        self, text: str, voice_id: str, speed: float = 1.0, language_code: str = "en-US"
    ) -> Tuple[np.ndarray, int]:
        """Generate float32 audio samples and sample rate for a single text chunk."""
