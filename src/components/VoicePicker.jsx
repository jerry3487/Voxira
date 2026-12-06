/**
 * Searchable voice picker (combobox) used everywhere a voice is chosen.
 * Type to filter by name, language, accent or style; narrow with quick
 * filters; preview a voice before picking it. Keyboard: ↑ ↓ Enter Esc.
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Loader2, Play, Search, Square, Star, X } from 'lucide-react';
import { previewVoiceUrl } from '../lib/api.js';
import { languageLabel } from './ui.jsx';

const QUICK_FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'custom', label: 'My voices' },
  { id: 'female', label: 'Female' },
  { id: 'male', label: 'Male' },
];

const baseLang = (code) => (code || '').split('-')[0];

function haystack(v) {
  return [v.name, v.id, languageLabel(v.language_code), v.language_code, v.gender, v.description, v.style, ...(v.tags || [])]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function Avatar({ voice }) {
  const hue = [...(voice.id || voice.name || '')].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
  return (
    <span
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold"
      style={{ background: `hsl(${hue} 55% 42% / 0.22)`, color: `hsl(${hue} 70% 62%)`, border: `1px solid hsl(${hue} 55% 50% / 0.35)` }}
    >
      {(voice.name || '?').charAt(0).toUpperCase()}
    </span>
  );
}

export default function VoicePicker({
  voices = [],
  value,
  onChange,
  preferLanguage = 'auto',
  ariaLabel = 'Select voice',
  emptyLabel = 'No voices available',
  className = '',
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [quick, setQuick] = useState('all');
  const [lang, setLang] = useState('all');
  const [active, setActive] = useState(0);
  const [preview, setPreview] = useState({ id: null, state: null });
  const rootRef = useRef(null);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const audioRef = useRef(null);
  const listId = useId();

  const selected = voices.find((v) => v.id === value);

  const languages = useMemo(() => {
    const codes = new Set(voices.map((v) => baseLang(v.language_code)).filter((c) => c && c !== 'auto'));
    return [...codes].map((c) => [c, languageLabel(c)]).sort((a, b) => a[1].localeCompare(b[1]));
  }, [voices]);

  const hasCustom = voices.some((v) => v.is_custom);
  const hasGender = voices.some((v) => v.gender);

  // Filter, then order: my voices → voices native to the chosen language → the rest.
  const filtered = useMemo(() => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const pref = preferLanguage && preferLanguage !== 'auto' ? baseLang(preferLanguage) : '';
    const rank = (v) => (v.is_custom ? 0 : pref && baseLang(v.language_code) === pref ? 1 : 2);
    return voices
      .filter((v) => {
        if (quick === 'custom' && !v.is_custom) return false;
        if ((quick === 'female' || quick === 'male') && (v.gender || '').toLowerCase() !== quick) return false;
        if (lang !== 'all' && baseLang(v.language_code) !== lang) return false;
        if (!terms.length) return true;
        const h = haystack(v);
        return terms.every((t) => h.includes(t));
      })
      .map((v, i) => ({ v, i, r: rank(v) }))
      .sort((a, b) => a.r - b.r || a.i - b.i)
      .map(({ v, r }) => ({ ...v, _group: r === 0 ? 'My voices' : r === 1 ? `${languageLabel(pref)} voices` : pref ? 'Other voices' : 'VOXIRA voices' }));
  }, [voices, query, quick, lang, preferLanguage]);

  // Open: focus the search box and highlight the current voice.
  useEffect(() => {
    if (!open) return;
    const idx = filtered.findIndex((v) => v.id === value);
    setActive(idx >= 0 ? idx : 0);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
      listRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    setActive(0);
  }, [query, quick, lang]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // Stop any preview when the picker unmounts.
  useEffect(() => () => audioRef.current?.pause(), []);

  const stopPreview = () => {
    audioRef.current?.pause();
    audioRef.current = null;
    setPreview({ id: null, state: null });
  };

  const togglePreview = (voice) => {
    if (preview.id === voice.id) return stopPreview();
    audioRef.current?.pause();
    const audio = new Audio(previewVoiceUrl(voice.id));
    audioRef.current = audio;
    setPreview({ id: voice.id, state: 'loading' });
    audio.oncanplay = () => setPreview((p) => (p.id === voice.id ? { ...p, state: 'playing' } : p));
    audio.onended = () => setPreview((p) => (p.id === voice.id ? { id: null, state: null } : p));
    audio.onerror = () => setPreview((p) => (p.id === voice.id ? { id: null, state: 'error' } : p));
    audio.play().catch(() => {});
  };

  const pick = (voice) => {
    onChange(voice.id);
    setOpen(false);
    setQuery('');
  };

  const scrollTo = (i) => listRef.current?.querySelector(`[data-index="${i}"]`)?.scrollIntoView({ block: 'nearest' });

  const onKeyDown = (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const i = Math.min(filtered.length - 1, active + 1);
      setActive(i);
      scrollTo(i);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const i = Math.max(0, active - 1);
      setActive(i);
      scrollTo(i);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (filtered[active]) pick(filtered[active]);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    }
  };

  const resetFilters = () => {
    setQuery('');
    setQuick('all');
    setLang('all');
  };
  const filtersActive = query || quick !== 'all' || lang !== 'all';

  return (
    <div ref={rootRef} className={`relative ${className}`} data-vx-open={open ? "true" : undefined}>
      <button
        type="button"
        onClick={() => voices.length && setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={selected ? `${ariaLabel}: ${selected.name}` : ariaLabel}
        className="vx-select flex w-full items-center gap-2.5 text-left text-sm"
        style={{ backgroundImage: 'none', paddingRight: '0.75rem' }}
        disabled={!voices.length}
      >
        {selected ? (
          <>
            <Avatar voice={selected} />
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1 truncate font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                {selected.is_custom && <Star className="h-3 w-3 shrink-0" style={{ color: 'var(--color-acid-lime)' }} aria-hidden="true" />}
                <span className="truncate">{selected.name}</span>
              </span>
              <span className="block truncate text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                {languageLabel(selected.language_code)}
                {selected.gender ? ` · ${selected.gender}` : ''}
              </span>
            </span>
          </>
        ) : (
          <span className="flex-1 truncate" style={{ color: 'var(--color-text-muted)' }}>
            {voices.length ? 'Choose a voice…' : emptyLabel}
          </span>
        )}
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} style={{ color: 'var(--color-text-muted)' }} aria-hidden="true" />
      </button>

      {open && (
        <div
          className="absolute left-0 right-0 z-40 mt-2 min-w-[18rem] overflow-hidden rounded-2xl shadow-2xl"
          style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', boxShadow: '0 24px 48px -12px rgba(0,0,0,0.45)' }}
          onKeyDown={onKeyDown}
        >
          {/* Search */}
          <div className="flex items-center gap-2 px-3 py-2.5" style={{ borderBottom: '1px solid var(--color-border)' }}>
            <Search className="h-4 w-4 shrink-0" style={{ color: 'var(--color-text-muted)' }} aria-hidden="true" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, accent, style…"
              className="w-full bg-transparent text-sm outline-none"
              style={{ color: 'var(--color-text-primary)' }}
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={filtered[active] ? `${listId}-${active}` : undefined}
              aria-label="Search voices"
            />
            {query && (
              <button type="button" onClick={() => setQuery('')} className="vx-btn-ghost p-1" aria-label="Clear search">
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-1.5 px-3 py-2" style={{ borderBottom: '1px solid var(--color-border)' }}>
            {QUICK_FILTERS.filter((f) => (f.id === 'custom' ? hasCustom : f.id === 'female' || f.id === 'male' ? hasGender : true)).map((f) => {
              const on = quick === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setQuick(f.id)}
                  aria-pressed={on}
                  className="rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors"
                  style={
                    on
                      ? { background: 'var(--color-accent-glow, rgba(0,229,195,0.15))', color: 'var(--color-laser-mint)', border: '1px solid var(--color-laser-mint)' }
                      : { background: 'var(--color-surface-2)', color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)' }
                  }
                >
                  {f.label}
                </button>
              );
            })}
            {languages.length > 1 && (
              <select
                value={lang}
                onChange={(e) => setLang(e.target.value)}
                aria-label="Filter by language"
                className="ml-auto rounded-full px-2.5 py-1 text-[11px] font-semibold outline-none"
                style={{ background: 'var(--color-surface-2)', color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)' }}
              >
                <option value="all">All languages</option>
                {languages.map(([code, label]) => (
                  <option key={code} value={code}>
                    {label}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Results */}
          <ul ref={listRef} id={listId} role="listbox" aria-label="Voices" className="max-h-72 overflow-y-auto py-1">
            {filtered.length === 0 && (
              <li className="px-4 py-8 text-center text-xs" style={{ color: 'var(--color-text-muted)' }}>
                No voices match.{' '}
                <button type="button" onClick={resetFilters} className="font-semibold underline" style={{ color: 'var(--color-laser-mint)' }}>
                  Clear filters
                </button>
              </li>
            )}
            {filtered.map((v, i) => {
              const isSel = v.id === value;
              const isActive = i === active;
              const showHeader = i === 0 || filtered[i - 1]._group !== v._group;
              const pv = preview.id === v.id ? preview.state : null;
              return (
                <React.Fragment key={v.id}>
                  {showHeader && (
                    <li role="presentation" className="px-4 pb-1 pt-2.5 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-muted)' }}>
                      {v._group}
                    </li>
                  )}
                  <li
                    id={`${listId}-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={isSel}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => pick(v)}
                    className="mx-1.5 flex cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2"
                    style={{ background: isActive ? 'var(--color-surface-2)' : 'transparent' }}
                  >
                    <Avatar voice={v} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1 text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                        {v.is_custom && <Star className="h-3 w-3 shrink-0" style={{ color: 'var(--color-acid-lime)' }} aria-label="Your voice" />}
                        <span className="truncate">{v.name}</span>
                      </span>
                      <span className="block truncate text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                        {languageLabel(v.language_code)}
                        {v.gender ? ` · ${v.gender}` : ''}
                        {v.description ? ` · ${v.description}` : ''}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        togglePreview(v);
                      }}
                      className="vx-btn-ghost shrink-0 rounded-lg p-1.5"
                      aria-label={pv ? `Stop preview of ${v.name}` : `Preview ${v.name}`}
                      title={pv ? 'Stop' : 'Play a short preview'}
                    >
                      {pv === 'loading' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : pv === 'playing' ? (
                        <Square className="h-3.5 w-3.5" style={{ color: 'var(--color-laser-mint)' }} aria-hidden="true" />
                      ) : (
                        <Play className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                    <Check className="h-4 w-4 shrink-0" style={{ color: 'var(--color-laser-mint)', visibility: isSel ? 'visible' : 'hidden' }} aria-hidden="true" />
                  </li>
                </React.Fragment>
              );
            })}
          </ul>

          {/* Footer */}
          <div className="flex items-center justify-between px-4 py-2 text-[10px]" style={{ borderTop: '1px solid var(--color-border)', color: 'var(--color-text-muted)' }}>
            <span>
              {filtered.length} of {voices.length} voices
              {preview.state === 'error' && <span style={{ color: 'var(--color-electric-amber)' }}> · preview unavailable</span>}
            </span>
            {filtersActive ? (
              <button type="button" onClick={resetFilters} className="font-semibold" style={{ color: 'var(--color-laser-mint)' }}>
                Reset filters
              </button>
            ) : (
              <span>
                <kbd className="vx-kbd">↑</kbd> <kbd className="vx-kbd">↓</kbd> to move · <kbd className="vx-kbd">Enter</kbd> to pick
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
