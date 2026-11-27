"""Audio storage abstraction.

Local filesystem storage is the default for development. For production, an
S3-compatible object storage backend can be enabled via AUDIO_STORAGE_PROVIDER=s3
so generated audio survives restarts and horizontal scaling.

The active storage backend is selected from configuration and used by the TTS
service (writes) and the API layer (reads/deletes).
"""

from pathlib import Path
from typing import Optional

import numpy as np

from backend import config
from backend.config import AUDIO_DIR
from backend.services.audio_processor import save_audio_file


class AudioStorage:
    """Interface for persisting generated audio files."""

    provider_id: str = "base"

    def path_for(self, filename: str) -> Path:
        raise NotImplementedError

    def save(
        self,
        filename: str,
        samples: np.ndarray,
        sample_rate: int,
        audio_format: str,
        mp3_quality: Optional[str] = None,
    ) -> float:
        raise NotImplementedError

    def delete(self, filename: str) -> None:
        raise NotImplementedError


class LocalAudioStorage(AudioStorage):
    """Stores audio files on the local filesystem under data/audio_outputs."""

    provider_id = "local"

    def path_for(self, filename: str) -> Path:
        return (AUDIO_DIR / Path(filename).name).resolve()

    def save(
        self,
        filename: str,
        samples: np.ndarray,
        sample_rate: int,
        audio_format: str,
        mp3_quality: Optional[str] = None,
    ) -> float:
        return save_audio_file(
            samples,
            sample_rate,
            self.path_for(filename),
            audio_format=audio_format,
            mp3_quality=mp3_quality,
        )

    def delete(self, filename: str) -> None:
        path = self.path_for(filename)
        if path.parent == AUDIO_DIR.resolve():
            path.unlink(missing_ok=True)


class S3AudioStorage(AudioStorage):
    """S3-compatible object storage backend.

    Requires `boto3` (see requirements.txt) and the AUDIO_STORAGE_* settings.
    Implemented as a deliberate extension point: it refuses to operate until a
    concrete bucket + credentials are configured, rather than silently losing
    audio or writing to the local disk in production.
    """

    provider_id = "s3"

    def _client(self):
        if not (config.AUDIO_STORAGE_BUCKET and config.AUDIO_STORAGE_ACCESS_KEY):
            raise RuntimeError(
                "S3 audio storage is selected but AUDIO_STORAGE_BUCKET / "
                "AUDIO_STORAGE_ACCESS_KEY are not configured."
            )
        try:
            import boto3  # type: ignore
        except ImportError as exc:
            raise RuntimeError(
                "S3 audio storage requires the `boto3` package. Add it to your "
                "environment (uncomment it in requirements.txt)."
            ) from exc
        return boto3.client(
            "s3",
            aws_access_key_id=config.AUDIO_STORAGE_ACCESS_KEY,
            aws_secret_access_key=config.AUDIO_STORAGE_SECRET_KEY,
            endpoint_url=config.AUDIO_STORAGE_ENDPOINT_URL or None,
        )

    def path_for(self, filename: str) -> Path:
        raise RuntimeError(
            "S3 audio storage does not expose local filesystem paths. Use a signed URL "
            "or streamed response instead."
        )

    def save(self, filename, samples, sample_rate, audio_format, mp3_quality=None) -> float:
        raise NotImplementedError(
            "S3 audio upload is not implemented yet. Implement `S3AudioStorage.save` for "
            "your bucket before enabling AUDIO_STORAGE_PROVIDER=s3 in production."
        )

    def delete(self, filename: str) -> None:
        raise NotImplementedError(
            "S3 audio deletion is not implemented yet for AUDIO_STORAGE_PROVIDER=s3."
        )


_local_storage = LocalAudioStorage()
_s3_storage = S3AudioStorage()


def get_audio_storage() -> AudioStorage:
    if config.AUDIO_STORAGE_PROVIDER == "s3":
        return _s3_storage
    return _local_storage
