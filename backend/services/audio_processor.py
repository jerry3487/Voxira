import subprocess
import uuid
from pathlib import Path
from typing import List, Tuple

import numpy as np
import soundfile as sf

from backend.config import TEMP_DIR


def trim_edge_silence(
    samples: np.ndarray, sample_rate: int, threshold: float = 0.004, pad_ms: int = 35
) -> np.ndarray:
    """Trim excessive leading/trailing silence between chunks to avoid unnatural gaps."""
    if samples.size == 0:
        return samples
    abs_audio = np.abs(samples)
    active = np.where(abs_audio > threshold)[0]
    if active.size == 0:
        return samples[: min(len(samples), int(sample_rate * 0.1))]
    pad = int(sample_rate * (pad_ms / 1000.0))
    start = max(0, int(active[0]) - pad)
    end = min(len(samples), int(active[-1]) + pad)
    return samples[start:end]


def merge_audio_chunks(
    chunks_with_flags: List[Tuple[np.ndarray, int, bool]],
    paragraph_pause: float = 0.4,
) -> Tuple[np.ndarray, int]:
    """Concatenate float32 audio chunks smoothly with configurable paragraph pauses."""
    if not chunks_with_flags:
        raise ValueError("No audio chunks were produced.")

    target_sr = chunks_with_flags[0][1]
    segments: List[np.ndarray] = []
    sentence_gap = np.zeros(int(target_sr * 0.08), dtype=np.float32)
    para_gap = (
        np.zeros(int(target_sr * max(0.0, min(3.0, paragraph_pause))), dtype=np.float32)
        if paragraph_pause > 0
        else np.zeros(0, dtype=np.float32)
    )

    total_chunks = len(chunks_with_flags)
    for idx, (audio, sr, is_para_end) in enumerate(chunks_with_flags):
        arr = np.asarray(audio, dtype=np.float32).flatten()
        if sr != target_sr and arr.size > 0:
            # Simple linear resampling if sample rates differ across chunks
            duration = len(arr) / float(sr)
            new_len = max(1, int(round(duration * target_sr)))
            arr = np.interp(
                np.linspace(0, len(arr) - 1, new_len),
                np.arange(len(arr)),
                arr,
            ).astype(np.float32)

        trimmed = trim_edge_silence(arr, target_sr)
        if trimmed.size > 0:
            segments.append(trimmed)
        if idx < total_chunks - 1:
            segments.append(para_gap if is_para_end else sentence_gap)

    if not segments:
        raise ValueError("Generated audio was empty.")

    merged = np.concatenate(segments).astype(np.float32)
    peak = float(np.max(np.abs(merged))) if merged.size > 0 else 0.0
    if peak > 0.98:
        merged = (merged / peak) * 0.95
    return merged, target_sr


def compute_waveform(samples: np.ndarray, bars: int = 96) -> List[float]:
    """Compute normalized RMS/peak envelope bars for responsive frontend waveform rendering."""
    if samples.size == 0:
        return [0.05] * bars
    step = max(1, len(samples) // bars)
    peaks: List[float] = []
    for i in range(bars):
        start = i * step
        end = min(len(samples), start + step)
        if start >= len(samples):
            peaks.append(0.05)
            continue
        segment = np.abs(samples[start:end])
        val = float(np.percentile(segment, 90)) if segment.size > 0 else 0.0
        peaks.append(round(min(1.0, max(0.04, val)), 3))
    max_bar = max(peaks) if peaks else 1.0
    if max_bar > 0:
        peaks = [round(max(0.06, p / max_bar), 3) for p in peaks]
    return peaks


def save_audio_file(
    samples: np.ndarray,
    sample_rate: int,
    output_path: Path,
    audio_format: str = "wav",
    mp3_quality: str = "high",
) -> float:
    """Write WAV directly or transcode to MP3 using ffmpeg, cleaning temp files."""
    duration = round(len(samples) / float(sample_rate), 2)
    fmt = audio_format.lower()

    if fmt == "wav":
        sf.write(str(output_path), samples, sample_rate, subtype="PCM_16")
        return duration

    if fmt == "mp3":
        temp_wav = TEMP_DIR / f"{uuid.uuid4().hex}.wav"
        try:
            sf.write(str(temp_wav), samples, sample_rate, subtype="PCM_16")
            bitrate = "192k" if mp3_quality == "high" else "128k"
            proc = subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-i",
                    str(temp_wav),
                    "-vn",
                    "-ar",
                    str(sample_rate),
                    "-ac",
                    "1",
                    "-b:a",
                    bitrate,
                    str(output_path),
                ],
                capture_output=True,
                text=True,
                timeout=60,
            )
            if proc.returncode != 0 or not output_path.exists():
                raise RuntimeError(f"MP3 encoding failed: {proc.stderr[:200]}")
            return duration
        finally:
            if temp_wav.exists():
                temp_wav.unlink(missing_ok=True)

    raise ValueError(f"Unsupported audio format: {audio_format}")
