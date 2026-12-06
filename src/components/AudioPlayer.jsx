import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  Pause,
  Play,
  Square,
  Volume2,
  VolumeX,
  AudioLines,
} from 'lucide-react';
import { formatDuration } from '../lib/textMetrics.js';
import { fetchCaptions } from '../lib/api.js';

const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2];

const MODEL_LABELS = { 'inworld-tts-2': 'VOXIRA Studio', 'inworld-tts-2-flash': 'VOXIRA Flash' };

/* ── Waveform bar visualizer ─────────────────────────────── */
function WaveformVisualizer({ waveformBars, progressRatio, isPlaying, onSeek }) {
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label="Audio playback timeline"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progressRatio * 100)}
      onClick={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const ratio = (e.clientX - rect.left) / rect.width;
        onSeek(ratio);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') onSeek(Math.min(1, progressRatio + 0.05));
        if (e.key === 'ArrowLeft')  onSeek(Math.max(0, progressRatio - 0.05));
      }}
      className="flex h-16 cursor-pointer items-end gap-[2px] rounded-xl px-3 py-3"
      style={{ background: 'var(--color-surface-2)', outline: 'none' }}
    >
      {waveformBars.map((amp, index) => {
        const barRatio = index / waveformBars.length;
        const isPlayed = barRatio <= progressRatio;
        const heightPct = Math.max(10, Math.min(100, Math.round(amp * 100)));
        return (
          <span
            key={index}
            style={{
              height: `${heightPct}%`,
              flex: 1,
              borderRadius: '2px',
              transition: 'background-color 0.1s ease',
              background: isPlayed
                ? 'var(--color-laser-mint)'
                : 'var(--color-border)',
              ...(isPlaying && isPlayed ? { boxShadow: '0 0 6px var(--color-laser-mint)' } : {}),
            }}
          />
        );
      })}
    </div>
  );
}

/* ── Live captions (word timings from the voice engine) ─────────── */
function LiveCaptions({ trackId, currentTime, onSeekTo }) {
  const [words, setWords] = useState([]);
  const activeRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setWords([]);
    fetchCaptions(trackId)
      .then((res) => !cancelled && setWords(res.words || []))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [trackId]);

  const activeIndex = words.findIndex((w) => currentTime >= w.start && currentTime < Math.max(w.end, w.start + 0.05));

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [activeIndex]);

  if (!words.length) return null;
  return (
    <div
      className="mt-3 max-h-28 overflow-y-auto rounded-xl px-3 py-2 text-sm leading-relaxed"
      style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}
      aria-label="Live captions"
    >
      {words.map((w, i) => (
        <span
          key={`${i}-${w.start}`}
          ref={i === activeIndex ? activeRef : null}
          onClick={() => onSeekTo(w.start)}
          className="cursor-pointer rounded px-0.5 transition-colors"
          style={
            i === activeIndex
              ? { background: 'var(--color-accent-glow)', color: 'var(--color-accent)' }
              : { color: currentTime > w.end ? 'var(--color-text-secondary)' : 'var(--color-text-muted)' }
          }
        >
          {w.text}{' '}
        </span>
      ))}
    </div>
  );
}

export default function AudioPlayer({ track }) {
  const audioRef = useRef(null);
  const [isPlaying, setIsPlaying]       = useState(false);
  const [currentTime, setCurrentTime]   = useState(0);
  const [duration, setDuration]         = useState(track?.duration_seconds || 0);
  const [volume, setVolume]             = useState(1);
  const [isMuted, setIsMuted]           = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [audioError, setAudioError]     = useState(null);

  useEffect(() => {
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(track?.duration_seconds || 0);
    setAudioError(null);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current.playbackRate = playbackRate;
    }
  }, [track?.id, track?.audio_url]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = isMuted ? 0 : volume;
  }, [volume, isMuted]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = playbackRate;
  }, [playbackRate]);

  if (!track) {
    return (
      <div
        className="vx-card flex flex-col items-center justify-center gap-3 p-8 text-center"
        style={{ minHeight: 160 }}
      >
        <div
          className="flex h-12 w-12 items-center justify-center rounded-xl"
          style={{ background: 'var(--color-surface-2)' }}
        >
          <AudioLines className="h-6 w-6" style={{ color: 'var(--color-text-muted)' }} aria-hidden="true" />
        </div>
        <div>
          <p className="text-sm font-medium" style={{ color: 'var(--color-text-secondary)' }}>
            Audio Player
          </p>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
            Generate speech or select a track from history
          </p>
        </div>
      </div>
    );
  }

  const waveformBars =
    Array.isArray(track.waveform) && track.waveform.length > 0
      ? track.waveform
      : Array(80).fill(0).map((_, i) => 0.2 + 0.6 * Math.abs(Math.sin(i * 0.4)));

  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  const togglePlayPause = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    setAudioError(null);
    if (isPlaying) {
      audio.pause();
      setIsPlaying(false);
    } else {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setAudioError('Unable to start browser audio playback.');
      }
    }
  };

  const handleStop = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.pause();
    audio.currentTime = 0;
    setCurrentTime(0);
    setIsPlaying(false);
  };

  const handleSeek = (ratio) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const clamped = Math.max(0, Math.min(1, ratio));
    const target = clamped * duration;
    audio.currentTime = target;
    setCurrentTime(target);
  };

  const downloadHref = `${track.audio_url}?download=true`;

  return (
    <section aria-label="Audio Player" className="vx-card p-5">
      <audio
        ref={audioRef}
        src={track.audio_url}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onEnded={() => setIsPlaying(false)}
        onError={() => { setIsPlaying(false); setAudioError('Audio file could not be loaded.'); }}
      />

      {/* Track info + download */}
      <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
        <div className="min-w-0 flex-1">
          <h3
            className="truncate font-display text-sm font-semibold"
            style={{ color: 'var(--color-text-primary)' }}
          >
            {track.title}
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>
            <span>{track.voice_name}</span>
            <span aria-hidden="true">·</span>
            <span>{track.language}</span>
            <span aria-hidden="true">·</span>
            <span>{MODEL_LABELS[track.model] || 'VOXIRA'}</span>
            <span aria-hidden="true">·</span>
            <span className="uppercase">{track.audio_format}</span>
          </div>
        </div>
        <a
          href={downloadHref}
          download={track.audio_filename}
          className="vx-btn-secondary shrink-0 text-xs"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Download {track.audio_format?.toUpperCase()}</span>
        </a>
      </div>

      {/* Waveform */}
      <WaveformVisualizer
        waveformBars={waveformBars}
        progressRatio={progressRatio}
        isPlaying={isPlaying}
        onSeek={handleSeek}
      />

      {track.has_captions && (
        <LiveCaptions
          trackId={track.id}
          currentTime={currentTime}
          onSeekTo={(t) => duration > 0 && handleSeek(Math.min(1, t / duration))}
        />
      )}

      {/* Seek bar */}
      <div className="mt-2 flex items-center gap-3">
        <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
          {formatDuration(currentTime)}
        </span>
        <input
          type="range"
          aria-label="Seek timeline"
          min={0}
          max={duration || 1}
          step={0.05}
          value={Math.min(currentTime, duration || 1)}
          onChange={(e) => {
            const val = Number(e.target.value);
            if (audioRef.current) audioRef.current.currentTime = val;
            setCurrentTime(val);
          }}
          className="studio-range h-1 flex-1"
        />
        <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--color-text-muted)' }}>
          {formatDuration(duration)}
        </span>
      </div>

      {/* Transport controls */}
      <div
        className="mt-4 flex flex-wrap items-center justify-between gap-4 pt-3.5"
        style={{ borderTop: '1px solid var(--color-border)' }}
      >
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={togglePlayPause}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="vx-btn-primary"
            style={{ padding: '0.4rem 1rem' }}
          >
            {isPlaying ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{currentTime > 0 ? 'Resume' : 'Play'}</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleStop}
            aria-label="Stop audio"
            className="vx-btn-secondary"
            style={{ padding: '0.4rem 0.75rem' }}
          >
            <Square className="h-3 w-3" aria-hidden="true" />
            <span>Stop</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          {/* Playback speed */}
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="playback-rate-select"
              className="text-xs"
              style={{ color: 'var(--color-text-muted)' }}
            >
              Speed
            </label>
            <select
              id="playback-rate-select"
              value={playbackRate}
              onChange={(e) => setPlaybackRate(Number(e.target.value))}
              className="vx-select font-mono text-xs"
              style={{ padding: '0.25rem 1.75rem 0.25rem 0.5rem', fontSize: '0.75rem' }}
            >
              {PLAYBACK_RATES.map((r) => (
                <option key={r} value={r}>{r}x</option>
              ))}
            </select>
          </div>

          {/* Volume */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsMuted((m) => !m)}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="vx-btn-ghost p-1.5"
            >
              {isMuted || volume === 0 ? (
                <VolumeX className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Volume2 className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <input
              type="range"
              aria-label="Volume"
              min={0}
              max={1}
              step={0.05}
              value={isMuted ? 0 : volume}
              onChange={(e) => { setIsMuted(false); setVolume(Number(e.target.value)); }}
              className="studio-range h-1 w-20"
            />
          </div>
        </div>
      </div>

      {audioError && (
        <p role="alert" className="mt-3 text-xs" style={{ color: 'var(--color-danger)' }}>
          {audioError}
        </p>
      )}
    </section>
  );
}
