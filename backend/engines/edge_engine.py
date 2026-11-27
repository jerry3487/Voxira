import asyncio
import io
import threading
from typing import Any, Dict, List, Tuple

import numpy as np
import soundfile as sf

from backend.engines.base import TTSEngine

EDGE_VOICE_CATALOG: Dict[str, Dict[str, str]] = {
    "en-US-AriaNeural": {
        "name": "Aria",
        "gender": "Female",
        "language": "English (US)",
        "language_code": "en-US",
        "style": "Natural & Expressive",
    },
    "en-US-GuyNeural": {
        "name": "Guy",
        "gender": "Male",
        "language": "English (US)",
        "language_code": "en-US",
        "style": "Broadcast & Deep",
    },
    "en-US-JennyNeural": {
        "name": "Jenny",
        "gender": "Female",
        "language": "English (US)",
        "language_code": "en-US",
        "style": "Conversational",
    },
    "en-US-AndrewNeural": {
        "name": "Andrew",
        "gender": "Male",
        "language": "English (US)",
        "language_code": "en-US",
        "style": "Warm Narration",
    },
    "en-GB-SoniaNeural": {
        "name": "Sonia",
        "gender": "Female",
        "language": "English (UK)",
        "language_code": "en-GB",
        "style": "British RP",
    },
    "en-GB-RyanNeural": {
        "name": "Ryan",
        "gender": "Male",
        "language": "English (UK)",
        "language_code": "en-GB",
        "style": "Clear & Steady",
    },
    "ta-IN-ValluvarNeural": {
        "name": "Valluvar (Tamil)",
        "gender": "Male",
        "language": "Tamil",
        "language_code": "ta-IN",
        "style": "Expressive Tamil",
    },
    "ta-IN-PallaviNeural": {
        "name": "Pallavi (Tamil)",
        "gender": "Female",
        "language": "Tamil",
        "language_code": "ta-IN",
        "style": "Natural Tamil",
    },
    "hi-IN-SwaraNeural": {
        "name": "Swara (HI)",
        "gender": "Female",
        "language": "Hindi",
        "language_code": "hi-IN",
        "style": "Natural Hindi",
    },
    "hi-IN-MadhurNeural": {
        "name": "Madhur (HI)",
        "gender": "Male",
        "language": "Hindi",
        "language_code": "hi-IN",
        "style": "Broadcast Hindi",
    },
    "es-ES-ElviraNeural": {
        "name": "Elvira (ES)",
        "gender": "Female",
        "language": "Spanish",
        "language_code": "es-ES",
        "style": "Natural Spanish",
    },
    "es-ES-AlvaroNeural": {
        "name": "Alvaro (ES)",
        "gender": "Male",
        "language": "Spanish",
        "language_code": "es-ES",
        "style": "Clear Spanish",
    },
    "fr-FR-DeniseNeural": {
        "name": "Denise (FR)",
        "gender": "Female",
        "language": "French",
        "language_code": "fr-FR",
        "style": "Editorial French",
    },
    "fr-FR-HenriNeural": {
        "name": "Henri (FR)",
        "gender": "Male",
        "language": "French",
        "language_code": "fr-FR",
        "style": "Broadcast French",
    },
    "ja-JP-NanamiNeural": {
        "name": "Nanami (JA)",
        "gender": "Female",
        "language": "Japanese",
        "language_code": "ja-JP",
        "style": "Natural Japanese",
    },
    "ja-JP-KeitaNeural": {
        "name": "Keita (JA)",
        "gender": "Male",
        "language": "Japanese",
        "language_code": "ja-JP",
        "style": "Calm Japanese",
    },
    "zh-CN-XiaoxiaoNeural": {
        "name": "Xiaoxiao (ZH)",
        "gender": "Female",
        "language": "Mandarin Chinese",
        "language_code": "zh-CN",
        "style": "Conversational Mandarin",
    },
    "zh-CN-YunxiNeural": {
        "name": "Yunxi (ZH)",
        "gender": "Male",
        "language": "Mandarin Chinese",
        "language_code": "zh-CN",
        "style": "Narrative Mandarin",
    },
    "ko-KR-SunHiNeural": {
        "name": "SunHi (KO)",
        "gender": "Female",
        "language": "Korean",
        "language_code": "ko-KR",
        "style": "Natural Korean",
    },
    "ko-KR-InJoonNeural": {
        "name": "InJoon (KO)",
        "gender": "Male",
        "language": "Korean",
        "language_code": "ko-KR",
        "style": "Clear Korean",
    },
    "it-IT-ElsaNeural": {
        "name": "Elsa (IT)",
        "gender": "Female",
        "language": "Italian",
        "language_code": "it-IT",
        "style": "Warm Italian",
    },
    "it-IT-DiegoNeural": {
        "name": "Diego (IT)",
        "gender": "Male",
        "language": "Italian",
        "language_code": "it-IT",
        "style": "Narrative Italian",
    },
    "pt-BR-FranciscaNeural": {
        "name": "Francisca (PT)",
        "gender": "Female",
        "language": "Portuguese (BR)",
        "language_code": "pt-BR",
        "style": "Warm Portuguese",
    },
    "pt-BR-AntonioNeural": {
        "name": "Antonio (PT)",
        "gender": "Male",
        "language": "Portuguese (BR)",
        "language_code": "pt-BR",
        "style": "Clear Portuguese",
    },
}


class EdgeEngine(TTSEngine):
    """Lightweight built-in Neural Edge TTS engine (zero local weights/RAM required)."""

    engine_id = "edge"
    engine_name = "Neural Edge"
    license_name = "Built-in Free"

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
        return True

    def is_loaded(self) -> bool:
        return True

    def load(self) -> None:
        return None

    def unload(self) -> None:
        return None

    def get_voices(self) -> List[Dict[str, Any]]:
        voices: List[Dict[str, Any]] = []
        for voice_id, meta in EDGE_VOICE_CATALOG.items():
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
                    "model": "neural-edge-v1",
                    "installed": True,
                }
            )
        return voices

    def synthesize_chunk(
        self, text: str, voice_id: str, speed: float = 1.0, language_code: str = "en-US"
    ) -> Tuple[np.ndarray, int]:
        if voice_id not in EDGE_VOICE_CATALOG:
            raise ValueError(f"Unsupported Neural Edge voice: {voice_id}")

        import edge_tts

        clamped_speed = max(0.6, min(1.8, float(speed)))
        pct = int(round((clamped_speed - 1.0) * 100))
        rate = f"{pct:+d}%"

        async def _synth() -> bytes:
            communicate = edge_tts.Communicate(text, voice_id, rate=rate)
            buf = io.BytesIO()
            async for chunk in communicate.stream():
                if chunk.get("type") == "audio":
                    buf.write(chunk["data"])
            return buf.getvalue()

        audio_bytes = _run_async(_synth)
        if not audio_bytes:
            return np.zeros(0, dtype=np.float32), 24000

        samples, sr = sf.read(io.BytesIO(audio_bytes), dtype="float32")
        if samples.ndim > 1:
            samples = samples.mean(axis=1)
        return np.asarray(samples, dtype=np.float32).flatten(), int(sr)


def _run_async(coro_fn) -> bytes:
    """Run an async coroutine safely whether or not an event loop is already active."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro_fn())

    result: List[bytes] = []
    errors: List[BaseException] = []

    def _runner() -> None:
        try:
            result.append(asyncio.run(coro_fn()))
        except BaseException as exc:
            errors.append(exc)

    t = threading.Thread(target=_runner)
    t.start()
    t.join()
    if errors:
        raise errors[0]
    return result[0] if result else b""
