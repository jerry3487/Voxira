/** Small shared UI pieces for the VOXIRA studios. */
import React, { useState } from 'react';
import { Brain, ChevronDown } from 'lucide-react';
import VoicePicker from './VoicePicker.jsx';

const languageNames = (() => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' });
  } catch {
    return null;
  }
})();

export function languageLabel(code) {
  if (!code || code === 'auto') return 'Auto-detect';
  try {
    return languageNames?.of(code) || code;
  } catch {
    return code;
  }
}

// VOXIRA Studio speaks 470+ languages with any voice; these are the best-supported ones.
export const TTS_LANGUAGES = [
  'en-US', 'en-GB', 'en-IN', 'hi-IN', 'ta-IN', 'te-IN', 'ml-IN', 'kn-IN', 'bn-IN', 'mr-IN', 'gu-IN',
  'es-ES', 'es-MX', 'fr-FR', 'de-DE', 'it-IT', 'pt-BR', 'nl-NL', 'pl-PL', 'ru-RU', 'ar-SA', 'he-IL',
  'tr-TR', 'ja-JP', 'ko-KR', 'zh-CN', 'id-ID', 'vi-VN', 'th-TH',
];

export function PageHeader({ eyebrow = 'AI Studios', title, accent, subtitle, right }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <div className="vx-section-label mb-1">{eyebrow}</div>
        <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>
          {title} {accent && <span className="vx-gradient-text">{accent}</span>}
        </h1>
        {subtitle && (
          <p className="mt-1 text-sm" style={{ color: 'var(--color-text-secondary)' }}>
            {subtitle}
          </p>
        )}
      </div>
      {right}
    </div>
  );
}

export function ErrorBanner({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm"
      style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', color: 'var(--color-danger)' }}
    >
      <span>{message}</span>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="shrink-0 text-xs underline opacity-70 hover:opacity-100">
          Dismiss
        </button>
      )}
    </div>
  );
}

const chipStyle = (active) =>
  active
    ? { background: 'var(--color-accent-glow)', color: 'var(--color-accent)', border: '1px solid var(--glass-border)' }
    : { background: 'var(--color-surface-2)', color: 'var(--color-text-secondary)', border: '1px solid var(--color-border)' };

/** options: [{ value, label, title? }] */
export function Segmented({ value, onChange, options, disabled = false, ariaLabel }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={disabled}
          title={o.title}
          onClick={() => onChange(o.value)}
          className="rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-150 disabled:opacity-50"
          style={chipStyle(value === o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label, description, disabled = false }) {
  return (
    <label className={`flex items-start gap-3 ${disabled ? 'opacity-50' : 'cursor-pointer'}`}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors"
        style={{ background: checked ? 'var(--color-accent)' : 'var(--color-border)' }}
      >
        <span
          className="absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all"
          style={{ left: checked ? '1.15rem' : '0.125rem' }}
        />
      </button>
      <span className="min-w-0">
        <span className="block text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>
          {label}
        </span>
        {description && (
          <span className="block text-xs" style={{ color: 'var(--color-text-muted)' }}>
            {description}
          </span>
        )}
      </span>
    </label>
  );
}

export function Field({ label, hint, children }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <label className="vx-section-label">{label}</label>
        {hint && (
          <span className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
            {hint}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

/** Searchable voice picker: search, filters, previews (see VoicePicker.jsx). */
export function VoiceSelect(props) {
  return <VoicePicker {...props} />;
}

export function LanguageSelect({ value, onChange, codes = TTS_LANGUAGES, autoLabel = 'Auto-detect', ariaLabel = 'Select language' }) {
  const options = [...new Set(codes)].map((code) => ({ code, label: languageLabel(code) })).sort((a, b) => a.label.localeCompare(b.label));
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="vx-select w-full text-sm" aria-label={ariaLabel}>
      <option value="auto">{autoLabel}</option>
      {options.map(({ code, label }) => (
        <option key={code} value={code}>
          {label}
        </option>
      ))}
    </select>
  );
}

export const DELIVERY_OPTIONS = [
  { value: 'STABLE', label: 'Stable', title: 'Most consistent, predictable reading' },
  { value: 'BALANCED', label: 'Balanced', title: 'Default balance of stability and expression' },
  { value: 'CREATIVE', label: 'Creative', title: 'Widest emotional range and variation' },
];

export const REASONING_EFFORT_OPTIONS = [
  ['none', 'Off'],
  ['minimal', 'Minimal'],
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
  ['xhigh', 'Extra high'],
  ['max', 'Max'],
];

/** LLM picker + reasoning effort, shared by AI writing and text refinement. */
export function LlmControls({ models = [], model, onChangeModel, effort, onChangeEffort, compact = false }) {
  const selected = models.find((m) => m.id === model);
  const groups = models.reduce((acc, m) => {
    (acc[m.provider || 'Other'] ||= []).push(m);
    return acc;
  }, {});
  return (
    <div className={`grid gap-2 ${compact ? 'grid-cols-2' : 'sm:grid-cols-2'}`}>
      <select value={model} onChange={(e) => onChangeModel(e.target.value)} className="vx-select text-xs" aria-label="Language model">
        <option value="auto">Auto (VOXIRA picks the best model)</option>
        {Object.entries(groups).map(([provider, list]) => (
          <optgroup key={provider} label={provider}>
            {list.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.reasoning ? ' · reasoning' : ''}
                {m.price_out != null ? ` · $${m.price_out}/1M out` : ''}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <select
        value={effort}
        onChange={(e) => onChangeEffort(e.target.value)}
        className="vx-select text-xs"
        aria-label="Reasoning effort"
        disabled={selected && !selected.reasoning}
        title={selected && !selected.reasoning ? 'This model does not reason' : 'How much the model thinks before answering'}
      >
        {REASONING_EFFORT_OPTIONS.map(([v, l]) => (
          <option key={v} value={v}>
            Reasoning: {l}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Collapsible "how the model thought about it" panel. */
export function ReasoningPanel({ reasoning, title = 'Model reasoning', usage }) {
  const [open, setOpen] = useState(false);
  if (!reasoning) return null;
  return (
    <div className="rounded-xl text-xs" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between gap-2 px-3 py-2">
        <span className="flex items-center gap-2 font-medium" style={{ color: 'var(--color-text-secondary)' }}>
          <Brain className="h-3.5 w-3.5" aria-hidden="true" />
          {title}
          {usage?.reasoning_tokens ? <span style={{ color: 'var(--color-text-muted)' }}>· {usage.reasoning_tokens} tokens</span> : null}
        </span>
        <ChevronDown className="h-3.5 w-3.5 transition-transform" style={{ transform: open ? 'rotate(180deg)' : '' }} aria-hidden="true" />
      </button>
      {open && (
        <div className="max-h-56 overflow-y-auto whitespace-pre-wrap px-3 pb-3" style={{ color: 'var(--color-text-muted)' }}>
          {reasoning}
        </div>
      )}
    </div>
  );
}

/** Chip button style (active / inactive). */
export function chip(active) {
  return chipStyle(active);
}
