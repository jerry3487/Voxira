import React, { useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  CheckCircle2,
  ChevronRight,
  Compass,
  Filter,
  Library,
  Mic,
  Mic2,
  Radio,
  Search,
  Sparkles,
  Volume2,
  Zap,
  Loader2,
} from 'lucide-react';
import { previewVoiceUrl } from '../lib/api.js';

const languageNames = (() => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' });
  } catch {
    return null;
  }
})();

function languageLabel(code) {
  if (!code || code === 'auto') return 'Multilingual';
  try {
    return languageNames?.of(code) || code;
  } catch {
    return code;
  }
}

/* ── 3D-Inspired Holographic Voice Card ──────────────────── */
function Voice3DCard({ voice, isActive, onSelect, onPreview, previewState }) {
  // Laser Mint for VOXIRA voices, Electric Amber for the user's own clones.
  const color = voice.is_custom ? '#FF8A3D' : '#00E5C3';

  return (
    <div
      onClick={onSelect}
      className="vx-card p-5 cursor-pointer transition-all duration-300 hover:scale-[1.02] flex flex-col justify-between"
      style={{
        background: isActive
          ? 'linear-gradient(145deg, var(--color-surface-2) 0%, #071719 100%)'
          : 'var(--color-surface)',
        borderColor: isActive ? color : 'var(--color-border)',
        boxShadow: isActive ? `0 0 24px ${color}33` : 'var(--shadow-card)',
      }}
    >
      {/* Top Header: Avatar + Status */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl font-display text-lg font-bold transition-transform group-hover:scale-105"
            style={{
              background: `linear-gradient(135deg, ${color}26 0%, rgba(16, 54, 56, 0.8) 100%)`,
              border: `1.5px solid ${color}`,
              color: color,
              boxShadow: `0 0 16px ${color}22`,
            }}
          >
            {voice.name.charAt(0).toUpperCase()}
          </div>
          <div>
            <div className="font-display text-base font-bold tracking-tight" style={{ color: 'var(--color-text-primary)' }}>
              {voice.name}
            </div>
            <div className="text-xs font-medium" style={{ color: 'var(--color-text-muted)' }}>
              {languageLabel(voice.language_code)}
            </div>
          </div>
        </div>

        {isActive ? (
          <span
            className="flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider"
            style={{ background: `${color}22`, color, border: `1px solid ${color}44` }}
          >
            <CheckCircle2 className="h-3 w-3" />
            Active
          </span>
        ) : (
          <span
            className="rounded-full px-2 py-0.5 text-[10px] font-mono uppercase font-bold"
            style={{ background: 'var(--color-surface-2)', color: 'var(--color-text-muted)', border: '1px solid var(--color-border)' }}
          >
            {voice.gender || 'Neural'}
          </span>
        )}
      </div>

      {/* Simulated 3D Voice Spectral Ribbon */}
      <div
        className="my-4 h-12 rounded-xl flex items-center justify-between px-3 gap-1 overflow-hidden"
        style={{
          background: 'linear-gradient(90deg, #071719 0%, #103638 100%)',
          border: '1px solid var(--color-border)',
        }}
      >
        {Array.from({ length: 28 }).map((_, i) => {
          const h = 20 + Math.abs(Math.sin((i * 0.4) + voice.name.length) * 75);
          return (
            <span
              key={i}
              className="w-1 rounded-full"
              style={{
                height: `${h}%`,
                background: isActive ? color : '#1C5458',
                opacity: isActive ? 0.9 : 0.5,
              }}
            />
          );
        })}
      </div>

      {/* Card Footer: Metadata & Action Pill */}
      <div className="flex items-center justify-between pt-2" style={{ borderTop: '1px solid var(--color-border)' }}>
        <div className="flex items-center gap-2">
          <span
            className="rounded-md px-2 py-0.5 text-[10px] font-mono font-bold uppercase"
            style={{ background: `${color}1A`, color }}
          >
            {voice.is_custom ? 'My Voice' : 'VOXIRA'}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onPreview();
            }}
            className="flex h-6 w-6 items-center justify-center rounded-full"
            style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)', color }}
            aria-label={`Preview ${voice.name}`}
            title="Play a short preview"
          >
            {previewState === 'loading' ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Volume2 className="h-3 w-3" />
            )}
          </button>
        </div>

        <span
          className="text-xs font-bold flex items-center gap-1"
          style={{ color: isActive ? color : 'var(--color-text-secondary)' }}
        >
          <span>{isActive ? 'Selected' : 'Use Voice'}</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </span>
      </div>
    </div>
  );
}

export default function VoiceLibraryView({ voices, selectedVoiceId, onSelectVoice }) {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterLang, setFilterLang] = useState('all');
  const [preview, setPreview] = useState({ id: null, state: null, error: null });
  const audioRef = useRef(null);

  const handlePreview = (voice) => {
    if (audioRef.current) audioRef.current.pause();
    const audio = new Audio(previewVoiceUrl(voice.id));
    audioRef.current = audio;
    setPreview({ id: voice.id, state: 'loading', error: null });
    audio.oncanplay = () => setPreview((p) => (p.id === voice.id ? { ...p, state: 'playing' } : p));
    audio.onended = () => setPreview((p) => (p.id === voice.id ? { id: null, state: null, error: null } : p));
    audio.onerror = () =>
      setPreview({ id: null, state: null, error: `Could not load a preview for ${voice.name}.` });
    audio.play().catch(() => {});
  };

  const languages = useMemo(() => {
    const codes = new Set(voices.map((v) => v.language_code).filter((c) => c && c !== 'auto'));
    return Array.from(codes)
      .map((code) => [code, languageLabel(code)])
      .sort((a, b) => a[1].localeCompare(b[1]));
  }, [voices]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return voices.filter((v) => {
      if (filterType === 'inworld' && v.is_custom) return false;
      if (filterType === 'custom' && !v.is_custom) return false;
      if (filterLang !== 'all' && v.language_code !== filterLang) return false;
      const haystack = `${v.name} ${languageLabel(v.language_code)} ${v.style || ''}`.toLowerCase();
      if (q && !haystack.includes(q)) return false;
      return true;
    });
  }, [voices, search, filterType, filterLang]);

  return (
    <div className="space-y-6">
      {/* ── HEADER ─────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="vx-badge vx-badge-mint">Neural Voice Collection</span>
            <span className="vx-badge vx-badge-lime">{voices.length} Voices Online</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1" style={{ color: 'var(--color-text-primary)' }}>
            Voice <span className="vx-gradient-text">Library</span>
          </h1>
        </div>

        {/* Search & Filter Bar */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-56">
            <Search
              className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--color-text-muted)' }}
            />
            <input
              type="search"
              placeholder="Filter voices..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="vx-input pl-10 text-xs font-medium"
              style={{ height: '38px', borderRadius: '12px' }}
            />
          </div>

          <select
            value={filterType}
            onChange={(e) => setFilterType(e.target.value)}
            className="vx-select text-xs font-semibold"
            style={{ height: '38px', borderRadius: '12px' }}
          >
            <option value="all">All Voices</option>
            <option value="inworld">VOXIRA Voices</option>
            <option value="custom">My Cloned Voices</option>
          </select>

          <select
            value={filterLang}
            onChange={(e) => setFilterLang(e.target.value)}
            className="vx-select text-xs font-semibold"
            style={{ height: '38px', borderRadius: '12px' }}
          >
            <option value="all">All Languages</option>
            {languages.map(([code, label]) => (
              <option key={code} value={code}>{label}</option>
            ))}
          </select>
        </div>
      </div>

      {preview.error && (
        <div role="alert" className="rounded-xl px-4 py-2 text-xs" style={{ color: 'var(--color-danger)', border: '1px solid rgba(239,68,68,0.3)' }}>
          {preview.error}
        </div>
      )}

      {/* ── 3D VOICE COLLECTION GRID ───────────────────────── */}
      {filtered.length === 0 ? (
        <div className="vx-card p-12 text-center space-y-3">
          <Radio className="h-10 w-10 mx-auto text-[#568582]" />
          <div className="font-display text-base font-bold" style={{ color: 'var(--color-text-primary)' }}>
            No matching voices found
          </div>
          <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
            {voices.length === 0
              ? 'No voices loaded. The VOXIRA AI engine is not configured yet.'
              : 'Try resetting your search query or filters.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filtered.map((voice) => (
            <Voice3DCard
              key={voice.id}
              voice={voice}
              isActive={voice.id === selectedVoiceId}
              onSelect={() => onSelectVoice(voice)}
              onPreview={() => handlePreview(voice)}
              previewState={preview.id === voice.id ? preview.state : null}
            />
          ))}
        </div>
      )}
    </div>
  );
}
