"""
Audio Analyzer Service for Voice Cloning Feature

This service provides audio quality analysis for voice cloning recordings,
evaluating duration, sample rate, format, noise levels, and overall quality.
"""

import os
from pathlib import Path
from typing import Dict, Any, List

import numpy as np
from pydub import AudioSegment


class AudioAnalyzer:
    """Analyzes audio files for quality and suitability for voice cloning"""
    
    # Supported audio formats for voice cloning
    SUPPORTED_FORMATS = {".wav", ".mp3", ".m4a", ".flac", ".ogg"}
    
    # Quality thresholds
    MIN_DURATION = 10.0  # seconds
    MAX_DURATION = 300.0  # seconds
    MIN_SAMPLE_RATE = 16000  # Hz
    HIGH_NOISE_THRESHOLD = 0.15  # 0-1 scale
    
    @staticmethod
    def analyze_audio(file_path: str) -> Dict[str, Any]:
        """
        Analyze audio file and return comprehensive quality metrics.
        
        Args:
            file_path: Path to the audio file to analyze
            
        Returns:
            Dictionary containing:
            - duration_seconds: Audio duration in seconds
            - sample_rate: Sample rate in Hz
            - format: Audio format/codec
            - channels: Number of audio channels
            - file_size_bytes: File size in bytes
            - quality_score: Overall quality score (0-100)
            - warnings: List of quality warnings
            - noise_level: Estimated noise level (0-1)
            
        Raises:
            FileNotFoundError: If audio file doesn't exist
            Exception: If audio file cannot be loaded
        """
        if not os.path.exists(file_path):
            raise FileNotFoundError(f"Audio file not found: {file_path}")
        
        # Load audio file using pydub
        try:
            audio = AudioSegment.from_file(file_path)
        except Exception as e:
            raise Exception(f"Failed to load audio file: {str(e)}")
        
        # Extract basic audio properties
        duration = len(audio) / 1000.0  # milliseconds to seconds
        sample_rate = audio.frame_rate
        channels = audio.channels
        file_size = os.path.getsize(file_path)
        audio_format = Path(file_path).suffix.lower()
        
        # Initialize quality assessment
        warnings: List[str] = []
        quality_score = 100.0
        
        # Duration validation
        if duration < AudioAnalyzer.MIN_DURATION:
            warnings.append(
                f"Audio duration is {duration:.1f}s (less than {AudioAnalyzer.MIN_DURATION}s) - "
                "may produce suboptimal cloning results"
            )
            quality_score -= 20
        
        if duration > AudioAnalyzer.MAX_DURATION:
            warnings.append(
                f"Audio duration is {duration:.1f}s (exceeds {AudioAnalyzer.MAX_DURATION}s) - "
                "may be truncated during processing"
            )
            quality_score -= 10
        
        # Sample rate validation
        if sample_rate < AudioAnalyzer.MIN_SAMPLE_RATE:
            warnings.append(
                f"Sample rate {sample_rate}Hz is below recommended {AudioAnalyzer.MIN_SAMPLE_RATE}Hz minimum - "
                "may result in lower quality cloning"
            )
            quality_score -= 30
        
        # Estimate background noise by analyzing audio samples
        samples = np.array(audio.get_array_of_samples())
        noise_level = AudioAnalyzer._estimate_noise_level(samples, sample_rate)
        
        if noise_level > AudioAnalyzer.HIGH_NOISE_THRESHOLD:
            warnings.append(
                f"High background noise detected (level: {noise_level:.2f}) - "
                "consider re-recording in a quieter environment"
            )
            quality_score -= 25
        
        # Ensure quality score doesn't go below 0
        quality_score = max(0.0, quality_score)
        
        return {
            "duration_seconds": round(duration, 2),
            "sample_rate": sample_rate,
            "format": audio_format,
            "channels": channels,
            "file_size_bytes": file_size,
            "quality_score": round(quality_score, 1),
            "warnings": warnings,
            "noise_level": round(noise_level, 3)
        }
    
    @staticmethod
    def _estimate_noise_level(samples: np.ndarray, sample_rate: int) -> float:
        """
        Estimate background noise by analyzing amplitude in quiet sections.
        
        This function divides the audio into short windows and calculates the RMS
        energy for each window. The noise floor is estimated as the 10th percentile
        of these energy values, representing the quietest sections of the audio.
        
        Args:
            samples: Audio samples as numpy array
            sample_rate: Sample rate in Hz
            
        Returns:
            Noise level between 0 (silent) and 1 (very noisy)
        """
        if samples.size == 0:
            return 0.0
        
        # Normalize samples to float range [-1, 1]
        if samples.dtype == np.int16:
            samples = samples.astype(np.float32) / 32768.0
        elif samples.dtype == np.int32:
            samples = samples.astype(np.float32) / 2147483648.0
        else:
            samples = samples.astype(np.float32)
        
        # Calculate RMS energy in short windows (100ms)
        window_size = sample_rate // 10  # 100ms windows
        num_windows = len(samples) // window_size
        
        if num_windows == 0:
            # Audio too short, calculate overall RMS
            rms = np.sqrt(np.mean(samples ** 2))
            return min(1.0, float(rms / 0.1))
        
        energies = []
        for i in range(num_windows):
            window_start = i * window_size
            window_end = window_start + window_size
            window = samples[window_start:window_end]
            rms = np.sqrt(np.mean(window ** 2))
            energies.append(rms)
        
        # Estimate noise floor as 10th percentile of energy
        # (representing the quietest 10% of windows)
        energies_array = np.array(energies)
        noise_floor = float(np.percentile(energies_array, 10))
        
        # Normalize to 0-1 range (heuristic: 0.1 is considered very noisy)
        normalized_noise = noise_floor / 0.1
        
        return min(1.0, normalized_noise)
    
    @staticmethod
    def validate_audio_format(filename: str) -> bool:
        """
        Check if file extension is a supported audio format.
        
        Args:
            filename: Name of the audio file
            
        Returns:
            True if format is supported, False otherwise
        """
        ext = os.path.splitext(filename)[1].lower()
        return ext in AudioAnalyzer.SUPPORTED_FORMATS
    
    @staticmethod
    def get_format_error_message() -> str:
        """
        Get a user-friendly error message for unsupported formats.
        
        Returns:
            Error message string listing supported formats
        """
        formats = ", ".join(sorted(AudioAnalyzer.SUPPORTED_FORMATS))
        return f"Unsupported audio format. Please use one of: {formats}"


def analyze_audio(file_path: str) -> Dict[str, Any]:
    """
    Convenience function to analyze audio file.
    
    This is the main entry point for audio analysis.
    
    Args:
        file_path: Path to the audio file to analyze
        
    Returns:
        Dictionary with analysis results (see AudioAnalyzer.analyze_audio for details)
    """
    return AudioAnalyzer.analyze_audio(file_path)
