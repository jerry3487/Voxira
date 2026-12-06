import React, { useMemo, useState } from 'react';
import {
  AudioLines,
  Calendar,
  Clock,
  Download,
  Filter,
  Headphones,
  History,
  Pencil,
  Play,
  Search,
  Trash2,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { formatDuration } from '../lib/textMetrics.js';
import { captionsDownloadUrl } from '../lib/api.js';

const KIND_LABELS = { dialogue: 'Dialogue', singing: 'Singing' };

/* ── Media-Wall Audio Card ───────────────────────────────── */
function MediaWallCard({ item, isActive, onPlay, onRename, onDelete }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(item.title);
  const [showDelete, setShowDelete] = useState(false);

  const saveRename = () => {
    if (title.trim() && title.trim() !== item.title) {
      onRename(item.id, title.trim());
    }
    setEditing(false);
  };

  const waveformBars =
    Array.isArray(item.waveform) && item.waveform.length > 0
      ? item.waveform
      : Array(32).fill(0).map((_, i) => 0.2 + 0.6 * Math.abs(Math.sin(i * 0.5)));

  return (
    <div
      className="vx-card p-4 flex flex-col justify-between transition-all duration-300 hover:scale-[1.01]"
      style={{
        background: isActive
          ? 'linear-gradient(145deg, var(--color-surface-2) 0%, #071719 100%)'
          : 'var(--color-surface)',
        borderColor: isActive ? 'var(--color-laser-mint)' : 'var(--color-border)',
        boxShadow: isActive ? '0 0 24px var(--color-accent-glow)' : 'var(--shadow-card)',
      }}
    >
      <div>
        {/* Card Header */}
        <div className="flex items-start justify-between gap-3 mb-3">
          <div className="min-w-0 flex-1">
            {editing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveRename();
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="vx-input text-xs py-1 px-2"
                  autoFocus
                  onBlur={saveRename}
                />
              </form>
            ) : (
              <div
                className="font-display text-sm font-bold truncate cursor-pointer hover:underline"
                style={{ color: 'var(--color-text-primary)' }}
                onClick={() => setEditing(true)}
              >
                {item.title}
              </div>
            )}
            <div className="flex items-center gap-2 text-[10px] mt-0.5" style={{ color: 'var(--color-text-muted)' }}>
              {KIND_LABELS[item.kind] && (
                <span className="vx-badge vx-badge-amber" style={{ padding: '0 0.4rem', fontSize: '10px' }}>
                  {KIND_LABELS[item.kind]}
                </span>
              )}
              <span className="truncate">{item.voice_name}</span>
              <span>•</span>
              <span>{item.language}</span>
              <span>•</span>
              <span className="uppercase font-mono">{item.audio_format || 'WAV'}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onPlay(item)}
            aria-label={`Play ${item.title}`}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-all hover:scale-105"
            style={{
              background: isActive ? 'var(--color-laser-mint)' : 'var(--color-surface-2)',
              color: isActive ? '#071719' : 'var(--color-laser-mint)',
              border: '1px solid var(--color-border)',
              boxShadow: isActive ? '0 0 14px var(--color-accent-glow)' : '',
            }}
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" />
          </button>
        </div>

        {/* Waveform Media Bar */}
        <div
          className="h-14 rounded-xl flex items-center justify-between px-3 gap-[2px] overflow-hidden my-3"
          style={{
            background: 'linear-gradient(90deg, #071719 0%, #103638 100%)',
            border: '1px solid var(--color-border)',
          }}
        >
          {waveformBars.slice(0, 36).map((amp, idx) => {
            const h = Math.max(15, Math.min(100, Math.round(amp * 100)));
            return (
              <span
                key={idx}
                className="flex-1 rounded-full transition-all duration-200"
                style={{
                  height: `${h}%`,
                  background: isActive ? '#00E5C3' : '#1C5458',
                  boxShadow: isActive ? '0 0 4px #00E5C3' : 'none',
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Footer Info & Actions */}
      <div className="flex items-center justify-between pt-2" style={{ borderTop: '1px solid var(--color-border)' }}>
        <div className="flex items-center gap-2 font-mono text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
          <Clock className="h-3 w-3" />
          <span>{formatDuration(item.duration_seconds)}</span>
        </div>

        <div className="flex items-center gap-1">
          {item.audio_url && (
            <a
              href={`${item.audio_url}?download=true`}
              download={item.audio_filename}
              aria-label="Download audio"
              className="vx-btn-ghost p-1 text-[#00E5C3]"
            >
              <Download className="h-3.5 w-3.5" />
            </a>
          )}
          {item.has_captions && (
            <a
              href={captionsDownloadUrl(item.id, 'srt')}
              aria-label="Download subtitles (SRT)"
              title="Download subtitles (SRT)"
              className="vx-btn-ghost px-1.5 py-1 font-mono text-[10px] text-[#00E5C3]"
            >
              SRT
            </a>
          )}
          <button
            type="button"
            onClick={() => setEditing(true)}
            aria-label="Rename clip"
            className="vx-btn-ghost p-1"
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>

          {!showDelete ? (
            <button
              type="button"
              onClick={() => setShowDelete(true)}
              aria-label="Delete clip"
              className="vx-btn-ghost p-1 text-[#FF5A5F]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => onDelete(item.id)}
                className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#FF5A5F] text-white"
              >
                Del
              </button>
              <button
                type="button"
                onClick={() => setShowDelete(false)}
                className="vx-btn-ghost p-0.5"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function HistoryView({
  items,
  loading,
  search,
  onSearchChange,
  activeTrack,
  onPlayTrack,
  onRenameItem,
  onDeleteItem,
  onOpenWorkspace,
}) {
  const [filterFormat, setFilterFormat] = useState('all');

  const filtered = useMemo(() => {
    return items.filter((it) => {
      if (filterFormat !== 'all' && it.audio_format?.toLowerCase() !== filterFormat) {
        return false;
      }
      return true;
    });
  }, [items, filterFormat]);

  return (
    <div className="space-y-6">
      {/* ── HEADER ─────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="vx-badge vx-badge-mint">Media-Wall Asset Library</span>
            <span className="vx-badge vx-badge-lime">{items.length} Audio Clips</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1" style={{ color: 'var(--color-text-primary)' }}>
            Audio <span className="vx-gradient-text">Library</span>
          </h1>
        </div>

        {/* Search & Format Filter */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-56">
            <Search
              className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: 'var(--color-text-muted)' }}
            />
            <input
              type="search"
              placeholder="Search library..."
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              className="vx-input pl-10 text-xs font-medium"
              style={{ height: '38px', borderRadius: '12px' }}
            />
          </div>

          <select
            value={filterFormat}
            onChange={(e) => setFilterFormat(e.target.value)}
            className="vx-select text-xs font-semibold"
            style={{ height: '38px', borderRadius: '12px' }}
          >
            <option value="all">All Formats</option>
            <option value="wav">WAV Audio</option>
            <option value="mp3">MP3 Audio</option>
          </select>
        </div>
      </div>

      {/* ── MEDIA-WALL GRID ─────────────────────────────────── */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="vx-skeleton h-44 rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="vx-card p-12 text-center space-y-3">
          <Headphones className="h-10 w-10 mx-auto text-[#568582]" />
          <div className="font-display text-base font-bold" style={{ color: 'var(--color-text-primary)' }}>
            No audio tracks in library
          </div>
          <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
            {search ? 'Try clearing your search term.' : 'Generate speech in TTS Studio to start building your library.'}
          </p>
          {!search && (
            <button
              type="button"
              onClick={onOpenWorkspace}
              className="vx-btn-primary text-xs mt-3"
            >
              Open TTS Studio
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((item) => (
            <MediaWallCard
              key={item.id}
              item={item}
              isActive={activeTrack?.id === item.id}
              onPlay={onPlayTrack}
              onRename={onRenameItem}
              onDelete={onDeleteItem}
            />
          ))}
        </div>
      )}
    </div>
  );
}
