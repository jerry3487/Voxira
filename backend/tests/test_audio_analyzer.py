"""
Unit tests for Audio Analyzer Service
"""

import os
import shutil
import tempfile
from pathlib import Path

import numpy as np
import pytest
from pydub import AudioSegment
from pydub.generators import Sine

from backend.services.audio_analyzer import AudioAnalyzer, analyze_audio


class TestAudioAnalyzer:
    """Test suite for AudioAnalyzer class"""
    
    @pytest.fixture
    def temp_audio_dir(self):
        """Create a temporary directory for test audio files"""
        with tempfile.TemporaryDirectory() as tmpdir:
            yield Path(tmpdir)
    
    def create_test_audio(
        self,
        output_path: Path,
        duration_ms: int = 15000,
        sample_rate: int = 44100,
        frequency: int = 440,
        format: str = "wav"
    ) -> Path:
        """
        Create a test audio file with specified parameters.
        
        Args:
            output_path: Directory to save the audio file
            duration_ms: Duration in milliseconds
            sample_rate: Sample rate in Hz
            frequency: Tone frequency in Hz
            format: Audio format (wav, mp3, etc.)
            
        Returns:
            Path to the created audio file
        """
        # Generate a sine wave tone with quiet pauses (like speech)
        tone = Sine(frequency).to_audio_segment(duration=duration_ms // 2, volume=-10.0)
        silence = AudioSegment.silent(duration=duration_ms // 4)
        audio = (tone + silence + tone)[:duration_ms]
        audio = audio.set_frame_rate(sample_rate)
        
        # Save to file
        file_path = output_path / f"test_audio.{format}"
        audio.export(str(file_path), format=format)
        
        return file_path
    
    def create_noisy_audio(
        self,
        output_path: Path,
        duration_ms: int = 15000,
        sample_rate: int = 44100,
        noise_level: float = 0.3
    ) -> Path:
        """
        Create an audio file with added noise.
        
        Args:
            output_path: Directory to save the audio file
            duration_ms: Duration in milliseconds
            sample_rate: Sample rate in Hz
            noise_level: Amount of noise to add (0-1)
            
        Returns:
            Path to the created audio file
        """
        # Generate base tone
        audio = Sine(440).to_audio_segment(duration=duration_ms)
        audio = audio.set_frame_rate(sample_rate)
        
        # Add random noise
        samples = np.array(audio.get_array_of_samples())
        noise = np.random.randn(len(samples)) * noise_level * 32768
        noisy_samples = samples + noise.astype(samples.dtype)
        
        # Create new audio segment with noisy samples
        noisy_audio = audio._spawn(noisy_samples.tobytes())
        
        # Save to file
        file_path = output_path / "noisy_audio.wav"
        noisy_audio.export(str(file_path), format="wav")
        
        return file_path
    
    def test_analyze_valid_audio(self, temp_audio_dir):
        """Test analysis of a valid audio file with good quality"""
        # Create a 15-second audio file with good sample rate
        audio_file = self.create_test_audio(
            temp_audio_dir,
            duration_ms=15000,
            sample_rate=44100
        )
        
        # Analyze the audio
        result = AudioAnalyzer.analyze_audio(str(audio_file))
        
        # Verify basic properties
        assert result["duration_seconds"] == pytest.approx(15.0, abs=0.1)
        assert result["sample_rate"] == 44100
        assert result["format"] == ".wav"
        assert result["channels"] in [1, 2]
        assert result["file_size_bytes"] > 0
        
        # Quality should be good (above threshold)
        assert result["quality_score"] >= 70
        assert isinstance(result["warnings"], list)
        assert len(result["warnings"]) == 0
        
        # Noise level should be low for generated tone
        assert result["noise_level"] >= 0.0
        assert result["noise_level"] <= 1.0
    
    def test_analyze_short_audio(self, temp_audio_dir):
        """Test analysis of audio shorter than minimum duration"""
        # Create a 5-second audio file (below 10s minimum)
        audio_file = self.create_test_audio(
            temp_audio_dir,
            duration_ms=5000,
            sample_rate=44100
        )
        
        # Analyze the audio
        result = AudioAnalyzer.analyze_audio(str(audio_file))
        
        # Verify duration warning is present
        assert result["duration_seconds"] == pytest.approx(5.0, abs=0.1)
        assert len(result["warnings"]) > 0
        assert any("duration" in w.lower() for w in result["warnings"])
        
        # Quality score should be reduced
        assert result["quality_score"] < 100
    
    def test_analyze_long_audio(self, temp_audio_dir):
        """Test analysis of audio longer than maximum duration"""
        # Create a 310-second audio file (above 300s maximum)
        audio_file = self.create_test_audio(
            temp_audio_dir,
            duration_ms=310000,
            sample_rate=44100
        )
        
        # Analyze the audio
        result = AudioAnalyzer.analyze_audio(str(audio_file))
        
        # Verify duration warning is present
        assert result["duration_seconds"] == pytest.approx(310.0, abs=0.5)
        assert len(result["warnings"]) > 0
        assert any("exceed" in w.lower() or "long" in w.lower() for w in result["warnings"])
        
        # Quality score should be reduced
        assert result["quality_score"] < 100
    
    def test_analyze_low_sample_rate(self, temp_audio_dir):
        """Test analysis of audio with low sample rate"""
        # Create audio with 8kHz sample rate (below 16kHz minimum)
        audio_file = self.create_test_audio(
            temp_audio_dir,
            duration_ms=15000,
            sample_rate=8000
        )
        
        # Analyze the audio
        result = AudioAnalyzer.analyze_audio(str(audio_file))
        
        # Verify sample rate warning is present
        assert result["sample_rate"] == 8000
        assert len(result["warnings"]) > 0
        assert any("sample rate" in w.lower() for w in result["warnings"])
        
        # Quality score should be significantly reduced
        assert result["quality_score"] < 80
    
    def test_analyze_noisy_audio(self, temp_audio_dir):
        """Test analysis of audio with high background noise"""
        # Create audio with high noise level
        audio_file = self.create_noisy_audio(
            temp_audio_dir,
            duration_ms=15000,
            sample_rate=44100,
            noise_level=0.5
        )
        
        # Analyze the audio
        result = AudioAnalyzer.analyze_audio(str(audio_file))
        
        # Noise level should be detected as high
        assert result["noise_level"] > 0.1
        
        # Warning should be present if noise exceeds threshold
        if result["noise_level"] > AudioAnalyzer.HIGH_NOISE_THRESHOLD:
            assert any("noise" in w.lower() for w in result["warnings"])
            assert result["quality_score"] < 100
    
    def test_analyze_multiple_issues(self, temp_audio_dir):
        """Test analysis of audio with multiple quality issues"""
        # Create audio with short duration, low sample rate
        audio_file = self.create_test_audio(
            temp_audio_dir,
            duration_ms=5000,  # Too short
            sample_rate=8000   # Too low
        )
        
        # Analyze the audio
        result = AudioAnalyzer.analyze_audio(str(audio_file))
        
        # Multiple warnings should be present
        assert len(result["warnings"]) >= 2
        assert any("duration" in w.lower() for w in result["warnings"])
        assert any("sample rate" in w.lower() for w in result["warnings"])
        
        # Quality score should be significantly reduced
        assert result["quality_score"] < 70
    
    def test_analyze_different_formats(self, temp_audio_dir):
        """Test analysis of different audio formats"""
        has_ffmpeg = shutil.which("ffmpeg") is not None
        formats = ["wav"] if not has_ffmpeg else ["wav", "mp3", "flac", "ogg"]
        
        for fmt in formats:
            audio_file = self.create_test_audio(
                temp_audio_dir,
                duration_ms=15000,
                sample_rate=44100,
                format=fmt
            )
            
            # Analyze the audio
            result = AudioAnalyzer.analyze_audio(str(audio_file))
            
            # Should successfully analyze all supported formats
            assert result["format"] == f".{fmt}"
            assert result["duration_seconds"] > 0
            assert result["sample_rate"] > 0
    
    def test_analyze_nonexistent_file(self):
        """Test analysis of non-existent file"""
        with pytest.raises(FileNotFoundError):
            AudioAnalyzer.analyze_audio("/path/to/nonexistent/file.wav")
    
    def test_validate_audio_format_valid(self):
        """Test format validation for valid formats"""
        valid_files = [
            "audio.wav",
            "recording.mp3",
            "voice.m4a",
            "sample.flac",
            "clip.ogg",
            "AUDIO.WAV",  # Test case-insensitivity
        ]
        
        for filename in valid_files:
            assert AudioAnalyzer.validate_audio_format(filename) is True
    
    def test_validate_audio_format_invalid(self):
        """Test format validation for invalid formats"""
        invalid_files = [
            "document.pdf",
            "video.mp4",
            "image.png",
            "audio.aac",
            "audio",  # No extension
        ]
        
        for filename in invalid_files:
            assert AudioAnalyzer.validate_audio_format(filename) is False
    
    def test_get_format_error_message(self):
        """Test format error message generation"""
        message = AudioAnalyzer.get_format_error_message()
        
        # Should contain all supported formats
        assert ".wav" in message.lower()
        assert ".mp3" in message.lower()
        assert ".m4a" in message.lower()
        assert ".flac" in message.lower()
        assert ".ogg" in message.lower()
        
        # Should be user-friendly
        assert "unsupported" in message.lower()
    
    def test_convenience_function(self, temp_audio_dir):
        """Test the convenience analyze_audio function"""
        audio_file = self.create_test_audio(
            temp_audio_dir,
            duration_ms=15000,
            sample_rate=44100
        )
        
        # Use convenience function
        result = analyze_audio(str(audio_file))
        
        # Should return same structure as class method
        assert "duration_seconds" in result
        assert "sample_rate" in result
        assert "quality_score" in result
        assert "warnings" in result
        assert "noise_level" in result
    
    def test_noise_estimation_empty_samples(self):
        """Test noise estimation with empty sample array"""
        samples = np.array([])
        noise = AudioAnalyzer._estimate_noise_level(samples, 44100)
        
        # Should return 0 for empty samples
        assert noise == 0.0
    
    def test_noise_estimation_very_short_audio(self):
        """Test noise estimation with very short audio"""
        # Create very short sample array (less than 100ms)
        samples = np.random.randn(1000).astype(np.float32)
        noise = AudioAnalyzer._estimate_noise_level(samples, 44100)
        
        # Should still return a valid noise level
        assert 0.0 <= noise <= 1.0
    
    def test_quality_score_boundaries(self, temp_audio_dir):
        """Test that quality score stays within 0-100 range"""
        # Create audio with all possible issues
        audio_file = self.create_noisy_audio(
            temp_audio_dir,
            duration_ms=3000,  # Too short
            sample_rate=8000,  # Too low
            noise_level=0.8    # Very noisy
        )
        
        # Analyze the audio
        result = AudioAnalyzer.analyze_audio(str(audio_file))
        
        # Quality score should never go below 0
        assert result["quality_score"] >= 0.0
        assert result["quality_score"] <= 100.0


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
