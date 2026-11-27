import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  AudioLines,
  Bell,
  CheckCircle2,
  ChevronRight,
  Clock,
  FolderOpen,
  Headphones,
  Mic,
  Mic2,
  Moon,
  MoreHorizontal,
  Music,
  Music2,
  Play,
  Plus,
  Radio,
  Search,
  Sparkles,
  Sun,
  TrendingUp,
  Volume2,
  Zap,
} from 'lucide-react';
import { formatDuration, formatTotalDuration } from '../lib/textMetrics.js';

/* ── Central Holographic AI Audio Core ────────────────────── */
function HolographicAudioCore({ isGenerating = false, theme = 'dark' }) {
  const canvasRef = useRef(null);
  const animRef = useRef(null);
  const timeRef = useRef(0);

  const isLight = theme === 'light';
  const centerpieceSrc = isLight
    ? '/src/assets/images/voxira-light-centerpiece.jpg'
    : '/src/assets/images/voxira-audio-centerpiece.jpg';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const cx = W / 2;
    const cy = H / 2;

    function draw(t) {
      ctx.clearRect(0, 0, W, H);

      // Deep radial glow
      const bgGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 120);
      if (isLight) {
        bgGrad.addColorStop(0, 'rgba(0, 229, 195, 0.22)');
        bgGrad.addColorStop(0.5, 'rgba(232, 120, 54, 0.15)');
        bgGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
      } else {
        bgGrad.addColorStop(0, 'rgba(0, 229, 195, 0.28)');
        bgGrad.addColorStop(0.5, 'rgba(16, 54, 56, 0.35)');
        bgGrad.addColorStop(1, 'rgba(7, 23, 25, 0)');
      }
      ctx.fillStyle = bgGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, 120, 0, Math.PI * 2);
      ctx.fill();

      // Outer Orbital Rings (Cyan & Amber)
      for (let i = 0; i < 3; i++) {
        const radius = 68 + i * 16 + Math.sin(t * 1.5 + i) * 3;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(t * (i % 2 === 0 ? 0.35 : -0.4) + (i * Math.PI) / 3);

        const ringGrad = ctx.createLinearGradient(-radius, 0, radius, 0);
        if (i === 1) {
          ringGrad.addColorStop(0, 'rgba(255, 138, 61, 0)');
          ringGrad.addColorStop(0.5, 'rgba(255, 138, 61, 0.7)');
          ringGrad.addColorStop(1, 'rgba(255, 138, 61, 0)');
        } else {
          ringGrad.addColorStop(0, 'rgba(0, 229, 195, 0)');
          ringGrad.addColorStop(0.5, 'rgba(0, 229, 195, 0.8)');
          ringGrad.addColorStop(1, 'rgba(197, 243, 106, 0.1)');
        }

        ctx.strokeStyle = ringGrad;
        ctx.lineWidth = i === 1 ? 2.5 : 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 1.6);
        ctx.stroke();
        ctx.restore();
      }

      // 36 Circular Audio Spectrum Bars
      const numBars = 36;
      for (let i = 0; i < numBars; i++) {
        const angle = (i / numBars) * Math.PI * 2 - Math.PI / 2;
        const freqAmp = Math.abs(
          Math.sin(t * 2.8 + i * 0.45) * 0.6 + Math.cos(t * 1.2 + i * 0.8) * 0.4
        );
        const barLen = 6 + freqAmp * (isGenerating ? 28 : 18);
        const innerR = 44;
        const outerR = innerR + barLen;

        const x1 = cx + Math.cos(angle) * innerR;
        const y1 = cy + Math.sin(angle) * innerR;
        const x2 = cx + Math.cos(angle) * outerR;
        const y2 = cy + Math.sin(angle) * outerR;

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);

        // Color transition: Laser Mint -> Acid Lime -> Electric Amber
        if (i < 12) {
          ctx.strokeStyle = `rgba(0, 229, 195, ${0.4 + freqAmp * 0.6})`;
        } else if (i < 24) {
          ctx.strokeStyle = `rgba(197, 243, 106, ${0.4 + freqAmp * 0.6})`;
        } else {
          ctx.strokeStyle = `rgba(255, 138, 61, ${0.4 + freqAmp * 0.6})`;
        }

        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // Floating holographic particles
      for (let p = 0; p < 8; p++) {
        const pAngle = t * 0.6 + (p * Math.PI) / 4;
        const pDist = 85 + Math.sin(t * 2 + p) * 12;
        const px = cx + Math.cos(pAngle) * pDist;
        const py = cy + Math.sin(pAngle) * pDist;

        ctx.fillStyle = p % 2 === 0 ? 'rgba(0, 229, 195, 0.8)' : 'rgba(255, 138, 61, 0.7)';
        ctx.beginPath();
        ctx.arc(px, py, p % 3 === 0 ? 2 : 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function loop() {
      timeRef.current += 0.02;
      draw(timeRef.current);
      animRef.current = requestAnimationFrame(loop);
    }

    animRef.current = requestAnimationFrame(loop);
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [isGenerating, isLight]);

  return (
    <div className="relative flex items-center justify-center">
      {/* 3D Audio Centerpiece Graphic with Neon Glow */}
      <div
        className="relative overflow-hidden rounded-3xl"
        style={{
          width: '280px',
          height: '210px',
          border: isLight ? '1.5px solid rgba(8, 127, 120, 0.3)' : '1.5px solid rgba(0, 229, 195, 0.4)',
          boxShadow: isLight
            ? '0 8px 30px rgba(8, 127, 120, 0.15), inset 0 0 20px rgba(0, 229, 195, 0.1)'
            : '0 0 35px var(--color-accent-glow), inset 0 0 20px rgba(0, 229, 195, 0.2)',
        }}
      >
        <img
          key={centerpieceSrc}
          src={centerpieceSrc}
          alt="VOXIRA Holographic AI Audio Core"
          className="h-full w-full object-cover transition-transform duration-700 hover:scale-105"
        />
        {/* Ambient Overlay Glow */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: isLight
              ? 'radial-gradient(circle at center, transparent 50%, rgba(242, 247, 243, 0.4) 100%)'
              : 'radial-gradient(circle at center, transparent 40%, rgba(7, 23, 25, 0.6) 100%)',
          }}
        />
      </div>

      {/* Reactive Overlay Canvas for Dynamic Particles & Sound Rings */}
      <canvas
        ref={canvasRef}
        width={340}
        height={260}
        aria-hidden="true"
        className="pointer-events-none absolute"
        style={{ width: 320, height: 240 }}
      />
    </div>
  );
}

/* ── Status Dial Pod ─────────────────────────────────────── */
function StatusGaugePod({ label, status, color, icon: Icon }) {
  return (
    <div className="flex flex-col items-center gap-1.5 text-center">
      <div
        className="relative flex h-12 w-12 items-center justify-center rounded-full transition-transform duration-200 hover:scale-105"
        style={{
          background: 'var(--color-surface-2)',
          border: `1.5px solid ${color}`,
          boxShadow: `0 0 14px ${color}33`,
        }}
      >
        <Icon className="h-5 w-5" style={{ color }} aria-hidden="true" />
        <span
          className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full"
          style={{ background: color, boxShadow: `0 0 6px ${color}` }}
        />
      </div>
      <span className="text-[11px] font-semibold tracking-tight" style={{ color: 'var(--color-text-primary)' }}>
        {label}
      </span>
      <span className="text-[10px] font-medium" style={{ color: 'var(--color-text-muted)' }}>
        {status}
      </span>
    </div>
  );
}

/* ── Live Waveform Animation Bars ────────────────────────── */
function MiniLiveWaveform({ color = '#00E5C3' }) {
  const bars = [24, 45, 80, 55, 30, 90, 65, 40, 75, 50, 85, 35];
  return (
    <div className="flex items-center gap-[2px] h-6">
      {bars.map((h, i) => (
        <span
          key={i}
          className="w-1 rounded-full transition-all duration-300"
          style={{
            height: `${h}%`,
            background: color,
            boxShadow: `0 0 4px ${color}66`,
            animation: `vx-waveform-wave 1.4s ease-in-out infinite ${i * 0.1}s`,
          }}
        />
      ))}
    </div>
  );
}

/* ── Multi-Bar Equalizer Graphic ─────────────────────────── */
function EqualizerVisualizer({ color = '#00E5C3' }) {
  const heights = [20, 45, 75, 90, 60, 35, 80, 100, 65, 40, 85, 50, 70, 95, 40, 30, 60, 85, 45, 25];
  return (
    <div className="flex items-end gap-[3px] h-7 w-full overflow-hidden">
      {heights.map((h, i) => (
        <span
          key={i}
          className="flex-1 rounded-t-sm transition-all duration-300"
          style={{
            height: `${h}%`,
            background: color,
            boxShadow: `0 0 5px ${color}55`,
            animation: `vx-waveform-wave 1.2s ease-in-out infinite ${i * 0.08}s`,
          }}
        />
      ))}
    </div>
  );
}

/* ── Main Command Deck ───────────────────────────────────── */
export default function DashboardView({
  dashboard,
  loading,
  onNavigate,
  onPlayTrack,
  theme = 'dark',
  onToggleTheme,
  user,
  voices = [],
  historyItems = [],
  activeJob = null,
}) {
  if (loading && !dashboard) {
    return (
      <div className="space-y-6">
        <div className="vx-skeleton h-14 w-full rounded-2xl" />
        <div className="vx-skeleton h-72 w-full rounded-2xl" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="vx-skeleton h-28 rounded-2xl" />
          ))}
        </div>
      </div>
    );
  }

  const isLight = theme === 'light';
  const userName = user?.name ? user.name.split(' ')[0] : 'Creator';
  const totalClips = dashboard?.total_generations ?? historyItems.length;
  const voicesCount = voices.length || dashboard?.available_voices_count || 44;
  const totalSecs = dashboard?.total_duration_seconds || historyItems.reduce((acc, it) => acc + (Number(it.duration_seconds) || 0), 0);
  const formattedDuration = totalSecs > 60 ? `${(totalSecs / 60).toFixed(1)}m` : `${Math.round(totalSecs)}s`;
  const totalChars = dashboard?.total_characters || historyItems.reduce((acc, it) => acc + (it.original_text?.length || 0), 0);
  const formattedChars = totalChars > 1000 ? `${(totalChars / 1000).toFixed(1)}K` : `${totalChars}`;
  const recentList = (historyItems.length > 0 ? historyItems : (dashboard?.recent_generations || [])).slice(0, 3);

  return (
    <div className="space-y-6">
      {/* ── TOP HUD STATUS BAR (No Search Bar) ──────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        {/* Dynamic Telemetry Status Chip */}
        <div className="flex items-center gap-3">
          <div
            className="flex items-center gap-2.5 px-4 py-2 rounded-xl"
            style={{
              background: 'var(--color-surface-2)',
              border: '1px solid var(--color-border)',
            }}
          >
            <span className="vx-dot vx-dot-mint animate-pulse" />
            <span className="font-mono text-xs font-bold tracking-wide" style={{ color: 'var(--color-laser-mint)' }}>
              CORE TELEMETRY: ACTIVE
            </span>
            <span className="text-xs font-mono hidden sm:inline" style={{ color: 'var(--color-text-muted)' }}>
              • {voicesCount} NEURAL VOICES ONLINE
            </span>
          </div>
        </div>

        {/* Right Status Badges */}
        <div className="flex items-center gap-3">
          {/* Free Quota Pill */}
          {/* <div
            className="flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold"
            style={{
              background: 'var(--color-surface-2)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-acid-lime)',
              boxShadow: '0 0 12px var(--color-lime-glow)',
            }}
          >
            <span className="vx-dot vx-dot-lime" />
            <span>Free Quota • 5 min/day</span>
          </div> */}

          {/* Theme Switcher Button */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle dark/light theme"
            className="flex h-10 w-10 items-center justify-center rounded-xl transition-transform hover:scale-105"
            style={{
              background: 'var(--color-surface-2)',
              border: '1px solid var(--color-border)',
              color: theme === 'dark' ? 'var(--color-laser-mint)' : 'var(--color-electric-amber)',
            }}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>

          {/* User Profile Avatar (3D Cyber Style) */}
          <button
            type="button"
            onClick={() => onNavigate('account')}
            aria-label="User Account"
            className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-full transition-transform hover:scale-105"
            style={{
              border: '1.5px solid var(--color-laser-mint)',
              boxShadow: '0 0 12px var(--color-accent-glow)',
            }}
          >
            <img
              src="/src/assets/images/voxira-3d-avatar.jpg"
              alt={user?.name || "VOXIRA User"}
              className="h-full w-full object-cover"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
            <div
              className="flex h-full w-full items-center justify-center font-bold text-xs"
              style={{
                background: 'linear-gradient(135deg, var(--color-laser-mint) 0%, var(--color-electric-amber) 100%)',
                color: '#071719',
              }}
            >
              {userName.charAt(0).toUpperCase()}
            </div>
          </button>
        </div>
      </div>

      {/* ── ASYMMETRIC HERO COMMAND DECK ────────────────────── */}
      <div
        className="vx-card overflow-hidden p-6 lg:p-8"
        style={{
          background: isLight
            ? 'linear-gradient(135deg, #FFFFFF 0%, #F2F7F3 60%, #E8F2EC 100%)'
            : 'linear-gradient(135deg, #071719 0%, #0B2224 50%, #103638 100%)',
          borderColor: 'var(--color-border)',
        }}
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Left: Dynamic Greeting & Action */}
          <div className="lg:col-span-5 space-y-4">
            <h1
              className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight"
              style={{ color: 'var(--color-text-primary)' }}
            >
              Welcome back, <span className="vx-gradient-text">{userName}!</span>
            </h1>
            <p
              className="text-sm leading-relaxed"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              {isLight
                ? 'Create. Clone. Sing. All with VOXIRA.'
                : 'Unleash the next generation of AI audio creation.'}
            </p>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => onNavigate('workspace')}
                className="vx-btn-primary text-sm font-bold shadow-lg"
                style={{ padding: '0.65rem 1.6rem', borderRadius: '14px' }}
              >
                <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                <span>Start Creating</span>
                <ArrowRight className="h-4 w-4 ml-1" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Center: Central Holographic Audio Core */}
          <div className="lg:col-span-4 flex justify-center">
            <HolographicAudioCore isGenerating={Boolean(activeJob)} theme={theme} />
          </div>

          {/* Right: AI System Status Cluster */}
          <div
            className="lg:col-span-3 rounded-2xl p-5"
            style={{
              background: 'var(--color-surface)',
              border: '1px solid var(--color-border)',
              boxShadow: 'var(--shadow-card)',
            }}
          >
            <div className="flex items-center justify-between mb-4 pb-3" style={{ borderBottom: '1px solid var(--color-border)' }}>
              <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-primary)' }}>
                AI System Status
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: 'var(--color-acid-lime)' }}>
                <span className="vx-dot vx-dot-lime" />
                <span>All Systems Operational</span>
              </div>
            </div>

            {/* 4 Pods Grid */}
            <div className="grid grid-cols-2 gap-3 pt-1">
              <StatusGaugePod
                label="TTS"
                status={activeJob ? 'Active' : 'Ready'}
                color="#00E5C3"
                icon={AudioLines}
              />
              <StatusGaugePod
                label="Cloning"
                status="Ready"
                color="#C5F36A"
                icon={Mic2}
              />
              <StatusGaugePod
                label="Singing"
                status="Ready"
                color="#FF8A3D"
                icon={Music2}
              />
              <StatusGaugePod
                label="Voices"
                status={`${voicesCount} Online`}
                color="#00E5C3"
                icon={Radio}
              />
            </div>
          </div>
        </div>
      </div>

      {/* ── 5-METRIC DYNAMIC TELEMETRY ROW ───────────────────── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {/* Card 1: Total Generated (Dynamic) */}
        <div
          className="vx-card p-4 space-y-2"
          style={{
            background: isLight ? 'linear-gradient(145deg, #FFFFFF 0%, #E8F2EC 100%)' : undefined,
          }}
        >
          <div className="flex items-center justify-between">
            <span className="vx-section-label">Total Generated</span>
            <span className="text-[10px] font-bold" style={{ color: 'var(--color-acid-lime)' }}>
              Live
            </span>
          </div>
          <div className="flex items-baseline justify-between">
            <div className="font-display text-2xl font-bold tabular-nums" style={{ color: 'var(--color-text-primary)' }}>
              {totalClips}
            </div>
            <MiniLiveWaveform color="#00E5C3" />
          </div>
          <div className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
            Clips in your library
          </div>
        </div>

        {/* Card 2: Voice Models (Dynamic) */}
        <div
          className="vx-card p-4 space-y-2"
          style={{
            background: isLight ? 'linear-gradient(145deg, #FFFFFF 0%, #E8F2EC 100%)' : undefined,
          }}
        >
          <div className="flex items-center justify-between">
            <span className="vx-section-label">Voice Models</span>
            <span className="text-[10px] font-bold" style={{ color: 'var(--color-acid-lime)' }}>
              Ready
            </span>
          </div>
          <div className="flex items-center justify-between">
            <div className="font-display text-2xl font-bold tabular-nums" style={{ color: 'var(--color-text-primary)' }}>
              {voicesCount}
            </div>
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl"
              style={{
                background: 'rgba(0, 229, 195, 0.15)',
                color: '#00E5C3',
                border: '1px solid rgba(0, 229, 195, 0.3)',
              }}
            >
              <Mic className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          <div className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
            Active AI Voice Models
          </div>
        </div>

        {/* Card 3: Audio Render Time (Dynamic) */}
        <div
          className="vx-card p-4 space-y-2"
          style={{
            background: isLight ? 'linear-gradient(145deg, #FFFFFF 0%, #FFF4EC 100%)' : undefined,
          }}
        >
          <div className="flex items-center justify-between">
            <span className="vx-section-label">Rendered Audio</span>
            <span className="text-[10px] font-bold" style={{ color: 'var(--color-acid-lime)' }}>
              {totalSecs > 0 ? 'Synthesized' : 'Standby'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <div className="font-display text-2xl font-bold tabular-nums" style={{ color: 'var(--color-text-primary)' }}>
              {formattedDuration}
            </div>
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl"
              style={{
                background: 'rgba(255, 138, 61, 0.15)',
                color: '#FF8A3D',
                border: '1px solid rgba(255, 138, 61, 0.3)',
              }}
            >
              <Play className="h-4 w-4 fill-current" aria-hidden="true" />
            </div>
          </div>
          <div className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
            Total Audio Time
          </div>
        </div>

        {/* Card 4: Characters Processed (Dynamic) */}
        <div
          className="vx-card p-4 space-y-2"
          style={{
            background: isLight ? 'linear-gradient(145deg, #FFFFFF 0%, #FFF4EC 100%)' : undefined,
          }}
        >
          <div className="flex items-center justify-between">
            <span className="vx-section-label">Characters</span>
            <span className="text-[10px] font-bold" style={{ color: 'var(--color-acid-lime)' }}>
              Processed
            </span>
          </div>
          <div className="flex items-center justify-between">
            <div className="font-display text-2xl font-bold tabular-nums" style={{ color: 'var(--color-text-primary)' }}>
              {formattedChars}
            </div>
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl"
              style={{
                background: 'rgba(255, 138, 61, 0.15)',
                color: '#FF8A3D',
                border: '1px solid rgba(255, 138, 61, 0.3)',
              }}
            >
              <AudioLines className="h-4 w-4" aria-hidden="true" />
            </div>
          </div>
          <div className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
            Text Chars Synthesized
          </div>
        </div>

        {/* Card 5: Processing Queue (Dynamic) */}
        <div
          className="vx-card p-4 space-y-2"
          style={{
            background: isLight ? 'linear-gradient(145deg, #FFFFFF 0%, #E8F2EC 100%)' : undefined,
          }}
        >
          <div className="flex items-center justify-between">
            <span className="vx-section-label">Processing Queue</span>
            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className="text-[10px] font-bold hover:underline"
              style={{ color: 'var(--color-laser-mint)' }}
            >
              View Studio →
            </button>
          </div>
          <div className="flex items-baseline justify-between">
            <div className="font-display text-sm font-bold" style={{ color: 'var(--color-text-primary)' }}>
              {activeJob ? '1 Job in Progress' : '0 Jobs in Queue'}
            </div>
          </div>
          <EqualizerVisualizer color={activeJob ? '#FF8A3D' : '#00E5C3'} />
        </div>
      </div>

      {/* ── LOWER SECTION: QUICK ACTIONS, RECENT ACTIVITY, FEATURE CARD ─ */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Quick Actions (4 Columns) */}
        <div className="lg:col-span-5 vx-card p-5 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-primary)' }}>
            Quick Actions
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {/* Create Voice Clone */}
            <button
              type="button"
              onClick={() => onNavigate('voice-cloning')}
              className="vx-card-2 flex flex-col items-center justify-center gap-2 p-3 text-center transition-all hover:scale-105"
              style={{ border: '1px solid var(--color-border)' }}
            >
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl"
                style={{ background: 'rgba(0, 229, 195, 0.18)', color: '#00E5C3' }}
              >
                <Mic2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="text-[11px] font-semibold leading-tight" style={{ color: 'var(--color-text-primary)' }}>
                Create Voice Clone
              </span>
            </button>

            {/* Start Singing Conversion */}
            <button
              type="button"
              onClick={() => onNavigate('singing-studio')}
              className="vx-card-2 flex flex-col items-center justify-center gap-2 p-3 text-center transition-all hover:scale-105"
              style={{ border: '1px solid var(--color-border)' }}
            >
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl"
                style={{ background: 'rgba(255, 138, 61, 0.18)', color: '#FF8A3D' }}
              >
                <Music2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="text-[11px] font-semibold leading-tight" style={{ color: 'var(--color-text-primary)' }}>
                Start Singing Conversion
              </span>
            </button>

            {/* Generate Speech */}
            <button
              type="button"
              onClick={() => onNavigate('workspace')}
              className="vx-card-2 flex flex-col items-center justify-center gap-2 p-3 text-center transition-all hover:scale-105"
              style={{ border: '1px solid var(--color-border)' }}
            >
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl"
                style={{ background: 'rgba(0, 229, 195, 0.18)', color: '#00E5C3' }}
              >
                <AudioLines className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="text-[11px] font-semibold leading-tight" style={{ color: 'var(--color-text-primary)' }}>
                Generate Speech
              </span>
            </button>

            {/* Browse Library */}
            <button
              type="button"
              onClick={() => onNavigate('voices')}
              className="vx-card-2 flex flex-col items-center justify-center gap-2 p-3 text-center transition-all hover:scale-105"
              style={{ border: '1px solid var(--color-border)' }}
            >
              <div
                className="flex h-10 w-10 items-center justify-center rounded-xl"
                style={{ background: 'var(--color-surface-3)', color: 'var(--color-text-primary)' }}
              >
                <FolderOpen className="h-5 w-5" aria-hidden="true" />
              </div>
              <span className="text-[11px] font-semibold leading-tight" style={{ color: 'var(--color-text-primary)' }}>
                Browse Library
              </span>
            </button>
          </div>
        </div>

        {/* Recent Activity (100% Dynamic from real generations) */}
        <div className="lg:col-span-4 vx-card p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-primary)' }}>
              Recent Activity
            </div>
            <button
              type="button"
              onClick={() => onNavigate('history')}
              className="text-xs font-semibold hover:underline"
              style={{ color: 'var(--color-laser-mint)' }}
            >
              View History →
            </button>
          </div>

          <div className="space-y-2">
            {recentList.length === 0 ? (
              <div
                className="flex flex-col items-center justify-center p-6 text-center rounded-xl"
                style={{ background: 'var(--color-surface-2)', border: '1px dashed var(--color-border)' }}
              >
                <AudioLines className="h-6 w-6 mb-2 opacity-50 text-[#00E5C3]" />
                <div className="text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
                  No audio tracks generated yet.
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('workspace')}
                  className="mt-2 text-xs font-bold hover:underline"
                  style={{ color: 'var(--color-laser-mint)' }}
                >
                  Create your first track →
                </button>
              </div>
            ) : (
              recentList.map((item, idx) => {
                const colors = ['#00E5C3', '#FF8A3D', '#C5F36A'];
                const color = colors[idx % colors.length];
                return (
                  <div
                    key={item.id || idx}
                    className="flex items-center justify-between gap-3 rounded-xl p-2.5 transition-colors"
                    style={{ background: 'var(--color-surface-2)' }}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <div
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full"
                        style={{
                          background: `${color}22`,
                          color: color,
                          border: `1px solid ${color}44`,
                        }}
                      >
                        <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                          {item.title || item.original_text || 'Generated Audio Take'}
                        </div>
                        <div className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
                          {item.voice_name ? `${item.voice_name} • ` : ''}
                          {item.duration_seconds ? `${Math.round(item.duration_seconds)}s • ` : ''}
                          {item.created_at ? new Date(item.created_at).toLocaleDateString() : 'Recent'}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <MiniLiveWaveform color={color} />
                      {onPlayTrack && (
                        <button
                          type="button"
                          onClick={() => onPlayTrack(item)}
                          aria-label="Play track"
                          className="flex h-7 w-7 items-center justify-center rounded-lg transition-transform hover:scale-105"
                          style={{
                            background: 'var(--color-surface)',
                            border: '1px solid var(--color-border)',
                            color: color,
                          }}
                        >
                          <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Feature Discovery Banner Card */}
        <div
          className="lg:col-span-3 vx-card overflow-hidden flex flex-col justify-between relative group"
          style={{
            background: isLight
              ? 'linear-gradient(145deg, #FFFFFF 0%, #E8F2EC 100%)'
              : 'linear-gradient(145deg, #071719 0%, #103638 100%)',
            border: '1.5px solid var(--color-border)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          {/* Cyber Visual Banner (Adapts to Light / Dark Mode) */}
          <div className="relative h-28 w-full overflow-hidden">
            <img
              key={isLight ? 'mic' : 'vocalist'}
              src={isLight ? '/src/assets/images/voxira-light-mic.jpg' : '/src/assets/images/voxira-cyber-vocalist.jpg'}
              alt="VOXIRA Future of AI Audio"
              className="h-full w-full object-cover object-center transition-transform duration-500 group-hover:scale-105"
            />
            <div
              className="absolute inset-0"
              style={{
                background: isLight
                  ? 'linear-gradient(to top, rgba(255, 255, 255, 0.9) 10%, rgba(255, 255, 255, 0.3) 60%, transparent 100%)'
                  : 'linear-gradient(to top, #071719 10%, rgba(7, 23, 25, 0.4) 60%, transparent 100%)',
              }}
            />
            <div className="absolute top-3 left-3">
              <span
                className="vx-badge vx-badge-amber text-[10px]"
                style={{ padding: '2px 8px' }}
              >
                Next-Gen Audio
              </span>
            </div>
          </div>

          <div className="p-4 pt-1 space-y-2 relative z-10 flex-1 flex flex-col justify-between">
            <div>
              <div className="font-display text-sm font-bold" style={{ color: 'var(--color-text-primary)' }}>
                {isLight ? 'Bring Your Ideas to Life with VOXIRA' : 'Explore the Future of VOXIRA'}
              </div>
              <p className="text-[11px] leading-relaxed mt-1" style={{ color: 'var(--color-text-secondary)' }}>
                {isLight
                  ? 'Singing voice conversion and instant voice cloning with 100% free, unlimited local neural processing.'
                  : 'Next-Gen AI Audio Studio with 100% free, unlimited local neural voice engine.'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('singing-studio')}
              className="vx-btn-secondary w-full justify-center text-xs font-bold mt-2"
              style={{ borderRadius: '12px', padding: '0.45rem' }}
            >
              <span>{isLight ? 'Explore Features' : 'Learn More'}</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
