import React, { useMemo, useState } from 'react';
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
} from 'lucide-react';

/* ── 3D-Inspired Holographic Voice Card ──────────────────── */
function Voice3DCard({ voice, isActive, onSelect }) {
  const engineColors = {
    kokoro: '#00E5C3', // Laser Mint
    piper: '#FF8A3D',  // Electric Amber
  };
  const color = engineColors[voice.engine] || '#00E5C3';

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
              {voice.language}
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
            {voice.engine === 'kokoro' ? 'Kokoro-82M' : voice.engine === 'piper' ? 'Piper TTS' : voice.engine}
          </span>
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
  const [filterEngine, setFilterEngine] = useState('all');
  const [filterLang, setFilterLang] = useState('all');

  const engines = useMemo(() => [...new Set(voices.map((v) => v.engine))], [voices]);
  const languages = useMemo(() => {
    const map = new Map();
    for (const v of voices) {
      if (!map.has(v.language_code)) map.set(v.language_code, v.language);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [voices]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return voices.filter((v) => {
      if (filterEngine !== 'all' && v.engine !== filterEngine) return false;
      if (filterLang !== 'all' && v.language_code !== filterLang) return false;
      if (q && !v.name.toLowerCase().includes(q) && !v.language.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [voices, search, filterEngine, filterLang]);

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
            value={filterEngine}
            onChange={(e) => setFilterEngine(e.target.value)}
            className="vx-select text-xs font-semibold"
            style={{ height: '38px', borderRadius: '12px' }}
          >
            <option value="all">All Engines</option>
            {engines.map((eng) => (
              <option key={eng} value={eng}>
                {eng === 'kokoro' ? 'Kokoro-82M' : eng === 'piper' ? 'Piper TTS' : eng}
              </option>
            ))}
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

      {/* ── 3D VOICE COLLECTION GRID ───────────────────────── */}
      {filtered.length === 0 ? (
        <div className="vx-card p-12 text-center space-y-3">
          <Radio className="h-10 w-10 mx-auto text-[#568582]" />
          <div className="font-display text-base font-bold" style={{ color: 'var(--color-text-primary)' }}>
            No matching voices found
          </div>
          <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
            Try resetting your search query or engine filters.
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
            />
          ))}
        </div>
      )}
    </div>
  );
}
