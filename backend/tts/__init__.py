"""TTS provider registry.

Selects the active provider from configuration (TTS_PROVIDER=local|cloud),
falling back to the local provider. Add new providers here.
"""

from backend import config
from backend.tts.base import TTSProvider
from backend.tts.cloud import CloudTTSProvider
from backend.tts.local import LocalTTSProvider

_local_provider = LocalTTSProvider()
_cloud_provider = CloudTTSProvider()


def get_local_provider() -> LocalTTSProvider:
    return _local_provider


def get_tts_provider() -> TTSProvider:
    if config.TTS_PROVIDER == "cloud":
        return _cloud_provider
    return _local_provider


def provider_summary() -> dict:
    provider = get_tts_provider()
    available, reason = provider.is_available()
    return {
        "provider": provider.provider_id,
        "display_name": provider.display_name,
        "available": available,
        "reason": reason,
    }


__all__ = [
    "TTSProvider",
    "LocalTTSProvider",
    "CloudTTSProvider",
    "get_tts_provider",
    "get_local_provider",
    "provider_summary",
]
