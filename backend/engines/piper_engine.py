import threading
from typing import Any, Dict, List, Tuple

import numpy as np

from backend.config import PIPER_DIR, PIPER_VOICE_CATALOG
from backend.engines.base import TTSEngine


class PiperEngine(TTSEngine):
    engine_id = "piper"
    engine_name = "Piper TTS"
    license_name = "MIT"

    def __init__(self) -> None:
        self._loaded_voices: Dict[str, Any] = {}
        self._lock = threading.Lock()

    def _voice_paths(self, voice_id: str):
        return (PIPER_DIR / f"{voice_id}.onnx", PIPER_DIR / f"{voice_id}.onnx.json")

    def is_voice_installed(self, voice_id: str) -> bool:
        onnx_path, cfg_path = self._voice_paths(voice_id)
        return (
            onnx_path.exists()
            and onnx_path.stat().st_size > 1_000_000
            and cfg_path.exists()
            and cfg_path.stat().st_size > 100
        )

    def get_capabilities(self) -> Dict[str, Any]:
        return {
            "engine_id": self.engine_id,
            "engine_name": self.engine_name,
            "license": self.license_name,
            "supports_speed": True,
            "min_speed": 0.6,
            "max_speed": 1.8,
            "supports_style": False,
            "supports_paragraph_pause": True,
            "supported_formats": ["wav", "mp3"],
            "supports_mp3_quality": True,
        }

    def is_model_installed(self) -> bool:
        return any(self.is_voice_installed(vid) for vid in PIPER_VOICE_CATALOG)

    def is_loaded(self) -> bool:
        return len(self._loaded_voices) > 0

    def load(self) -> None:
        # Piper loads per-voice ONNX files lazily on demand to minimize RAM.
        if not self.is_model_installed():
            raise FileNotFoundError(
                "No Piper voice models are installed yet. Open Settings to install a Piper voice."
            )

    def unload(self) -> None:
        with self._lock:
            self._loaded_voices.clear()

    def _get_or_load_voice(self, voice_id: str):
        with self._lock:
            if voice_id in self._loaded_voices:
                return self._loaded_voices[voice_id]
            if not self.is_voice_installed(voice_id):
                raise FileNotFoundError(
                    f"Piper voice '{voice_id}' is not installed locally."
                )
            from piper import PiperVoice

            onnx_path, cfg_path = self._voice_paths(voice_id)
            # Keep at most 1 Piper voice cached at a time to protect low-RAM laptops
            self._loaded_voices.clear()
            voice = PiperVoice.load(str(onnx_path), config_path=str(cfg_path), use_cuda=False)
            self._loaded_voices[voice_id] = voice
            return voice

    def get_voices(self) -> List[Dict[str, Any]]:
        voices: List[Dict[str, Any]] = []
        for voice_id, meta in PIPER_VOICE_CATALOG.items():
            if not self.is_voice_installed(voice_id):
                continue
            voices.append(
                {
                    "id": voice_id,
                    "name": meta["name"],
                    "gender": meta["gender"],
                    "language": meta["language"],
                    "language_code": meta["language_code"],
                    "style": meta["style"],
                    "engine": self.engine_id,
                    "engine_name": self.engine_name,
                    "model": voice_id,
                    "installed": True,
                }
            )
        return voices

    def synthesize_chunk(
        self, text: str, voice_id: str, speed: float = 1.0, language_code: str = "en-US"
    ) -> Tuple[np.ndarray, int]:
        if voice_id not in PIPER_VOICE_CATALOG:
            raise ValueError(f"Unsupported Piper voice: {voice_id}")
        voice = self._get_or_load_voice(voice_id)
        # Piper uses length_scale (inverse of speed): 1.0 normal, <1.0 faster, >1.0 slower
        clamped_speed = max(0.6, min(1.8, float(speed)))
        length_scale = round(1.0 / clamped_speed, 3)

        chunks_int16: List[np.ndarray] = []
        sample_rate = getattr(getattr(voice, "config", None), "sample_rate", 22050)

        with self._lock:
            # Handle both piper-tts >=1.3 (synthesize yields AudioChunk) and 1.2 (synthesize_stream_raw yields bytes)
            if hasattr(voice, "synthesize_stream_raw"):
                try:
                    from piper.config import SynthesisConfig

                    syn_cfg = SynthesisConfig(length_scale=length_scale)
                    for audio_bytes in voice.synthesize_stream_raw(text, syn_config=syn_cfg):
                        chunks_int16.append(np.frombuffer(audio_bytes, dtype=np.int16))
                except TypeError:
                    for audio_bytes in voice.synthesize_stream_raw(text, length_scale=length_scale):
                        chunks_int16.append(np.frombuffer(audio_bytes, dtype=np.int16))
            else:
                from piper.config import SynthesisConfig

                syn_cfg = SynthesisConfig(length_scale=length_scale)
                for chunk in voice.synthesize(text, syn_config=syn_cfg):
                    sample_rate = getattr(chunk, "sample_rate", sample_rate)
                    if hasattr(chunk, "audio_int16_array"):
                        chunks_int16.append(chunk.audio_int16_array)
                    elif hasattr(chunk, "audio_int16_bytes"):
                        chunks_int16.append(np.frombuffer(chunk.audio_int16_bytes, dtype=np.int16))

        if not chunks_int16:
            raise RuntimeError("Piper produced no audio samples.")
        pcm = np.concatenate(chunks_int16).astype(np.float32) / 32768.0
        return pcm, int(sample_rate)
