/**
 * VOXIRA Command Center — the home dashboard.
 * Layout: prompt-first hero (intent capture) → KPI strip → bento grid of
 * activity, creation mix, studios, recent creations, onboarding and tips.
 */
import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  AudioLines,
  Brain,
  Captions,
  CheckCircle2,
  ChevronRight,
  Circle,
  Clock,
  Command,
  Globe,
  Headphones,
  Lightbulb,
  Library,
  Loader2,
  MessagesSquare,
  Mic2,
  Music2,
  Palette,
  PhoneCall,
  Play,
  Sparkles,
  Subtitles,
  Type,
  Wand2,
  Zap,
} from 'lucide-react';
import { formatDuration, formatTotalDuration } from '../lib/textMetrics.js';

/* ── Constants ───────────────────────────────────────────── */

const KINDS = {
  speech: { label: 'Speech', color: 'var(--series-speech)', icon: AudioLines },
  dialogue: { label: 'Dialogue', color: 'var(--series-dialogue)', icon: MessagesSquare },
  singing: { label: 'Singing', color: 'var(--series-singing)', icon: Music2 },
};

const SUGGESTIONS = [
  'A warm 30-second welcome message for our new customers',
  'Explain how black holes form, for curious 10-year-olds',
  'A happy birthday song for my best friend',
  'A two-host podcast intro about healthy morning habits',
];

const STUDIOS = [
  { tab: 'dialogue', icon: MessagesSquare, title: 'Dialogue Studio', text: 'Podcasts and scenes with several voices.' },
  { tab: 'singing', icon: Music2, title: 'Singing Studio', text: 'Any voice sings your lyrics, plus a mixer.' },
  { tab: 'transcribe', icon: Subtitles, title: 'Speech to Text', text: 'Transcripts, subtitles and voice profiles.' },
  { tab: 'voice-chat', icon: PhoneCall, title: 'Live Voice Chat', text: 'Talk to an AI in real time.', badge: 'Live' },
  { tab: 'voice-cloning', icon: Mic2, title: 'Voice Cloning', text: 'Your voice from a 10-second sample.' },
  { tab: 'voice-design', icon: Palette, title: 'Voice Design', text: 'Describe a voice — VOXIRA creates it.' },
];

const TIPS = [
  { title: 'Let VOXIRA direct the read', text: 'Turn on Reasoning in Text to Speech and VOXIRA chooses how each paragraph should sound — then shows you the direction it picked.' },
  { title: 'Add real emotion', text: 'Type [whisper], [say excitedly] or your own direction like [speak as if holding back tears]. Sounds like [laugh] and [sigh] work too.' },
  { title: 'Subtitles for free', text: 'Switch on Captions before generating to get live word highlighting and .srt / .vtt downloads.' },
  { title: 'Any voice, any language', text: 'Every voice speaks 470+ languages. Pick the language in Text to Speech and keep the voice you love.' },
  { title: 'Fix a pronunciation', text: 'Write the word in IPA between slashes, like /kriːt/, and VOXIRA will say it exactly that way.' },
  { title: 'Jump anywhere', text: 'Press ⌘K (Ctrl+K on Windows) to open the command palette and reach any studio instantly.' },
];

/* ── Helpers ─────────────────────────────────────────────── */

const compact = (n) => new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 }).format(n || 0);

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Working late';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function timeAgo(iso) {
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)}d ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

const dayLabel = (day, opts = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, opts);

/* ── Building blocks ─────────────────────────────────────── */

function Tile({ className = '', children, as: As = 'div', ...rest }) {
  return (
    <As className={`vx-card relative overflow-hidden p-5 ${className}`} {...rest}>
      {children}
    </As>
  );
}

function TileTitle({ icon: Icon, children, right }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 font-display text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
        {Icon && <Icon className="h-4 w-4" style={{ color: 'var(--color-accent)' }} aria-hidden="true" />}
        {children}
      </h2>
      {right}
    </div>
  );
}

/** Animated voice orb for the hero. Pure SVG + CSS (respects reduced motion). */
function VoiceOrb({ active }) {
  const bars = 15;
  return (
    <div className="relative mx-auto flex h-44 w-44 items-center justify-center" aria-hidden="true">
      <div
        className="absolute inset-0 rounded-full"
        style={{
          background: 'radial-gradient(circle at 35% 30%, var(--color-accent-glow), transparent 65%)',
          border: '1px solid var(--color-border)',
        }}
      />
      <div className="absolute inset-4 rounded-full" style={{ border: '1px dashed var(--color-border)' }} />
      <div
        className="absolute inset-8 rounded-full"
        style={{ background: 'var(--color-surface-2)', boxShadow: active ? '0 0 40px var(--color-accent-glow)' : 'none' }}
      />
      <div className="relative flex h-16 items-center gap-[3px]">
        {Array.from({ length: bars }, (_, i) => {
          const center = 1 - Math.abs(i - (bars - 1) / 2) / ((bars - 1) / 2);
          return (
            <span
              key={i}
              className="vx-orb-bar w-[3px] rounded-full"
              style={{
                height: `${18 + center * 46}px`,
                background: i % 4 === 0 ? 'var(--color-electric-amber)' : 'var(--color-laser-mint)',
                animationDelay: `${(i * 0.11) % 1.6}s`,
                animationDuration: active ? '0.8s' : '1.6s',
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

function Kpi({ icon: Icon, label, value, sub, subTone }) {
  return (
    <Tile className="vx-tile">
      <div className="flex items-start justify-between gap-2">
        <span className="vx-section-label">{label}</span>
        <span className="flex h-7 w-7 items-center justify-center rounded-lg" style={{ background: 'var(--color-accent-glow)', color: 'var(--color-accent)' }}>
          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </div>
      <div className="mt-2 font-display text-3xl font-bold tracking-tight" style={{ color: 'var(--color-text-primary)' }}>
        {value}
      </div>
      {sub && (
        <div className="mt-1 text-xs" style={{ color: subTone === 'up' ? 'var(--color-success)' : 'var(--color-text-muted)' }}>
          {sub}
        </div>
      )}
    </Tile>
  );
}

/** Single-series bar chart: creations per day for the last 14 days. */
function ActivityChart({ activity = [] }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...activity.map((d) => d.count));
  const total = activity.reduce((n, d) => n + d.count, 0);
  const seconds = activity.reduce((n, d) => n + d.seconds, 0);
  const H = 132;
  return (
    <div>
      <div className="mb-3 flex items-baseline gap-3">
        <span className="font-display text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>
          {total}
        </span>
        <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
          creations · {formatTotalDuration(seconds)} of audio
        </span>
      </div>
      <div className="relative" style={{ height: H + 22 }} onMouseLeave={() => setHover(null)}>
        {/* recessive gridlines */}
        {[0.5, 1].map((f) => (
          <div key={f} className="absolute left-0 right-0" style={{ top: H - H * f, borderTop: '1px dashed var(--color-border)', opacity: 0.6 }} />
        ))}
        <div className="absolute left-0 right-0" style={{ top: H, borderTop: '1px solid var(--color-border)' }} />
        <div className="absolute inset-x-0 top-0 flex items-end gap-[2px]" style={{ height: H }}>
          {activity.map((d, i) => {
            const h = d.count ? Math.max(4, (d.count / max) * (H - 8)) : 0;
            return (
              <div
                key={d.day}
                className="relative flex h-full flex-1 cursor-default items-end justify-center"
                onMouseEnter={() => setHover(i)}
                onFocus={() => setHover(i)}
                tabIndex={0}
                aria-label={`${dayLabel(d.day)}: ${d.count} creations`}
              >
                <div
                  className="w-full max-w-[22px] rounded-t transition-opacity"
                  style={{
                    height: h,
                    background: 'var(--series-speech)',
                    opacity: hover === null || hover === i ? 1 : 0.45,
                  }}
                />
              </div>
            );
          })}
        </div>
        {/* x-axis labels: first, middle, last */}
        <div className="absolute inset-x-0 flex justify-between text-[10px]" style={{ top: H + 6, color: 'var(--color-text-muted)' }}>
          <span>{activity[0] && dayLabel(activity[0].day, { day: 'numeric', month: 'short' })}</span>
          <span>{activity[7] && dayLabel(activity[7].day, { day: 'numeric', month: 'short' })}</span>
          <span>Today</span>
        </div>
        {hover !== null && activity[hover] && (
          <div
            className="pointer-events-none absolute z-10 -translate-x-1/2 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-xs shadow-lg"
            style={{
              left: `${((hover + 0.5) / activity.length) * 100}%`,
              top: Math.max(0, H - Math.max(4, (activity[hover].count / max) * (H - 8)) - 46),
              background: 'var(--color-surface-3)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-text-primary)',
            }}
          >
            <div className="font-semibold">{dayLabel(activity[hover].day)}</div>
            <div style={{ color: 'var(--color-text-secondary)' }}>
              {activity[hover].count} creation{activity[hover].count === 1 ? '' : 's'}
              {activity[hover].seconds ? ` · ${formatDuration(activity[hover].seconds)}` : ''}
            </div>
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>Creations per day, last 14 days</caption>
        <tbody>
          {activity.map((d) => (
            <tr key={d.day}>
              <th scope="row">{d.day}</th>
              <td>{d.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Part-to-whole: speech vs dialogue vs singing (stacked bar + labelled legend). */
function CreationMix({ byKind }) {
  const [hover, setHover] = useState(null);
  const entries = Object.entries(KINDS).map(([key, meta]) => ({ key, ...meta, count: byKind?.[key]?.count || 0, seconds: byKind?.[key]?.seconds || 0 }));
  const total = entries.reduce((n, e) => n + e.count, 0);
  if (!total) {
    return (
      <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>
        Your mix of speech, dialogue and singing will appear here after your first creation.
      </p>
    );
  }
  return (
    <div>
      <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label={entries.map((e) => `${e.label} ${e.count}`).join(', ')}>
        {entries
          .filter((e) => e.count)
          .map((e) => (
            <div
              key={e.key}
              onMouseEnter={() => setHover(e.key)}
              onMouseLeave={() => setHover(null)}
              title={`${e.label}: ${e.count} (${Math.round((e.count / total) * 100)}%)`}
              style={{ width: `${(e.count / total) * 100}%`, background: e.color, opacity: hover && hover !== e.key ? 0.45 : 1 }}
            />
          ))}
      </div>
      <ul className="mt-4 space-y-2.5">
        {entries.map((e) => {
          const Icon = e.icon;
          return (
            <li
              key={e.key}
              className="flex items-center gap-3 text-sm"
              onMouseEnter={() => setHover(e.key)}
              onMouseLeave={() => setHover(null)}
              style={{ opacity: hover && hover !== e.key ? 0.6 : 1 }}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: e.color }} />
              <Icon className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--color-text-muted)' }} aria-hidden="true" />
              <span className="flex-1" style={{ color: 'var(--color-text-primary)' }}>
                {e.label}
              </span>
              <span className="font-mono text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                {e.count} · {Math.round((e.count / total) * 100)}%
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function MiniWave({ bars = [], color }) {
  const data = bars.length ? bars.filter((_, i) => i % Math.max(1, Math.floor(bars.length / 28)) === 0).slice(0, 28) : Array(28).fill(0.15);
  return (
    <div className="hidden h-7 w-28 items-center gap-[2px] sm:flex" aria-hidden="true">
      {data.map((a, i) => (
        <span key={i} className="flex-1 rounded-full" style={{ height: `${Math.max(12, Math.min(100, a * 100))}%`, background: color, opacity: 0.75 }} />
      ))}
    </div>
  );
}

/* ── Dashboard ───────────────────────────────────────────── */

export default function DashboardView({
  dashboard,
  loading,
  onNavigate,
  onPlayTrack,
  user,
  voices = [],
  activeJob,
  providerStatus,
  llmModelsCount = 0,
  onQuickAction,
  onOpenCommand,
  onUseVoice,
}) {
  const [prompt, setPrompt] = useState('');
  const [tip, setTip] = useState(() => Math.floor(Math.random() * TIPS.length));

  const firstName = (user?.name || '').split(' ')[0] || 'there';
  const generating = activeJob?.status === 'processing' || activeJob?.status === 'queued';
  const online = !!providerStatus?.available;
  const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
  const d = dashboard || {};
  const myVoices = (d.cloned_voices || 0) + (d.designed_voices || 0);
  const weekDelta = (d.this_week || 0) - (d.last_week || 0);

  const checklist = useMemo(
    () => [
      { done: (d.by_kind?.speech?.count || 0) > 0, label: 'Generate your first speech', tab: 'workspace' },
      { done: myVoices > 0, label: 'Clone or design your own voice', tab: 'voice-design' },
      { done: (d.by_kind?.dialogue?.count || 0) > 0, label: 'Create a multi-voice dialogue', tab: 'dialogue' },
      { done: (d.by_kind?.singing?.count || 0) > 0, label: 'Make a voice sing', tab: 'singing' },
      { done: (d.with_captions || 0) > 0, label: 'Export subtitles with captions', tab: 'workspace' },
    ],
    [d.by_kind, d.with_captions, myVoices],
  );
  const doneCount = checklist.filter((c) => c.done).length;

  const act = (action) => onQuickAction?.(action, prompt.trim());

  if (loading && !dashboard) {
    return (
      <div className="space-y-6">
        <div className="vx-skeleton h-64 rounded-2xl" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="vx-skeleton h-28 rounded-2xl" />
          ))}
        </div>
        <div className="vx-skeleton h-72 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6 vx-animate-appear">
      {/* ── Hero: prompt-first command center ── */}
      <section
        className="vx-card relative overflow-hidden p-6 sm:p-8"
        style={{ background: 'linear-gradient(135deg, var(--color-surface) 0%, var(--color-surface-2) 100%)' }}
      >
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full opacity-40 blur-3xl vx-aurora" style={{ background: 'var(--color-accent-glow)' }} />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 left-1/3 h-72 w-72 rounded-full opacity-25 blur-3xl vx-aurora" style={{ background: 'var(--color-electric-amber)', animationDelay: '-8s' }} />

        <div className="relative grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-3">
              <span className="vx-section-label">
                {greeting()}, {firstName}
              </span>
              <span className={`vx-badge ${online ? 'vx-badge-mint' : 'vx-badge-amber'}`}>
                <span className={`vx-dot mr-1 ${online ? 'vx-dot-mint' : 'vx-dot-amber'}`} />
                {online ? 'AI engine online' : providerStatus?.configured ? 'AI engine unreachable' : 'AI engine not configured'}
              </span>
            </div>
            <h1 className="mt-3 font-display text-3xl font-bold leading-tight tracking-tight sm:text-4xl" style={{ color: 'var(--color-text-primary)' }}>
              What will you <span className="vx-gradient-text">voice</span> today?
            </h1>

            {/* Prompt composer */}
            <div className="mt-5 rounded-2xl p-2" style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', boxShadow: '0 10px 40px -20px var(--color-accent-glow)' }}>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value.slice(0, 4000))}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) act('speak');
                }}
                rows={2}
                placeholder="Paste a script to speak, or describe what you want — VOXIRA can write it for you…"
                className="w-full resize-none bg-transparent px-3 py-2 text-sm outline-none"
                style={{ color: 'var(--color-text-primary)' }}
                aria-label="What do you want to create?"
              />
              <div className="flex flex-wrap items-center gap-2 px-1 pb-1">
                <button type="button" onClick={() => act('speak')} className="vx-btn-primary text-xs">
                  <Zap className="h-3.5 w-3.5" aria-hidden="true" /> Speak it
                </button>
                <button type="button" onClick={() => act('write')} className="vx-btn-secondary text-xs">
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" /> Write with AI
                </button>
                <button type="button" onClick={() => act('sing')} className="vx-btn-secondary text-xs">
                  <Music2 className="h-3.5 w-3.5" aria-hidden="true" /> Sing it
                </button>
                <button type="button" onClick={() => act('dialogue')} className="vx-btn-secondary text-xs">
                  <MessagesSquare className="h-3.5 w-3.5" aria-hidden="true" /> Dialogue
                </button>
                <span className="ml-auto hidden text-[11px] sm:inline" style={{ color: 'var(--color-text-muted)' }}>
                  <span className="vx-kbd">{isMac ? '⌘' : 'Ctrl'}</span> <span className="vx-kbd">Enter</span> to speak
                </span>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-2">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setPrompt(s)}
                  className="rounded-full px-3 py-1 text-[11px] transition-colors"
                  style={{ background: 'var(--color-surface)', border: '1px solid var(--color-border)', color: 'var(--color-text-secondary)' }}
                >
                  <Sparkles className="mr-1 inline h-3 w-3" aria-hidden="true" />
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="hidden flex-col items-center gap-3 lg:flex">
            <VoiceOrb active={generating} />
            <div className="text-center text-xs" style={{ color: 'var(--color-text-muted)' }}>
              {generating ? (
                <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--color-accent)' }}>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Generating your audio…
                </span>
              ) : (
                <>
                  {voices.length} voices · 470+ languages{llmModelsCount ? ` · ${llmModelsCount} AI models` : ''}
                </>
              )}
            </div>
            <button type="button" onClick={onOpenCommand} className="vx-btn-ghost text-xs">
              <Command className="h-3.5 w-3.5" aria-hidden="true" /> Jump anywhere <span className="vx-kbd">{isMac ? '⌘K' : 'Ctrl K'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* ── KPI strip ── */}
      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4" aria-label="Your studio at a glance">
        <Kpi
          icon={AudioLines}
          label="Creations"
          value={compact(d.total_generations)}
          sub={weekDelta > 0 ? `+${weekDelta} vs last week` : `${d.this_week || 0} this week`}
          subTone={weekDelta > 0 ? 'up' : undefined}
        />
        <Kpi icon={Clock} label="Audio produced" value={formatTotalDuration(d.total_duration_seconds || 0)} sub="across all studios" />
        <Kpi icon={Type} label="Characters voiced" value={compact(d.total_characters)} sub={`${d.with_reasoning || 0} with AI reasoning`} />
        <Kpi icon={Library} label="Voice library" value={compact(voices.length)} sub={`${d.cloned_voices || 0} cloned · ${d.designed_voices || 0} designed`} />
      </section>

      {/* ── Activity + mix ── */}
      <section className="grid gap-4 lg:grid-cols-12">
        <Tile className="lg:col-span-8">
          <TileTitle icon={Sparkles}>Activity · last 14 days</TileTitle>
          <ActivityChart activity={d.activity || []} />
        </Tile>
        <Tile className="lg:col-span-4">
          <TileTitle icon={Headphones}>Creation mix</TileTitle>
          <CreationMix byKind={d.by_kind} />
        </Tile>
      </section>

      {/* ── Studios bento ── */}
      <section aria-label="Studios">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
            Studios
          </h2>
          <button type="button" onClick={() => onNavigate('help')} className="vx-btn-ghost text-xs">
            How each studio works <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {/* Flagship tile */}
          <button
            type="button"
            onClick={() => onNavigate('workspace')}
            className="vx-card vx-tile relative overflow-hidden p-6 text-left sm:col-span-2 xl:row-span-2"
            style={{ background: 'linear-gradient(160deg, var(--color-surface-2) 0%, var(--color-surface) 70%)' }}
          >
            <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full opacity-50 blur-3xl" style={{ background: 'var(--color-accent-glow)' }} />
            <span className="flex h-11 w-11 items-center justify-center rounded-xl" style={{ background: 'var(--color-accent)', color: 'var(--color-bg)' }}>
              <AudioLines className="h-5 w-5" aria-hidden="true" />
            </span>
            <h3 className="mt-4 font-display text-xl font-bold" style={{ color: 'var(--color-text-primary)' }}>
              Text to Speech
            </h3>
            <p className="mt-1 max-w-md text-sm" style={{ color: 'var(--color-text-secondary)' }}>
              Studio-quality narration with AI reasoning that directs the delivery, emotion tags, and word-perfect captions.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {[
                [Brain, 'AI reasoning'],
                [Sparkles, 'Emotion tags'],
                [Captions, 'Live captions'],
                [Globe, '470+ languages'],
              ].map(([Icon, label]) => (
                <span key={label} className="vx-badge vx-badge-muted">
                  <Icon className="mr-1 h-3 w-3" aria-hidden="true" />
                  {label}
                </span>
              ))}
            </div>
            <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-semibold" style={{ color: 'var(--color-accent)' }}>
              Open studio <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </span>
          </button>

          {STUDIOS.map(({ tab, icon: Icon, title, text, badge }) => (
            <button key={tab} type="button" onClick={() => onNavigate(tab)} className="vx-card vx-tile p-4 text-left">
              <div className="flex items-start justify-between">
                <span className="flex h-9 w-9 items-center justify-center rounded-xl" style={{ background: 'var(--color-accent-glow)', color: 'var(--color-accent)' }}>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                {badge && (
                  <span className="vx-badge vx-badge-lime">
                    <span className="vx-dot vx-dot-lime mr-1" />
                    {badge}
                  </span>
                )}
              </div>
              <h3 className="mt-3 text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                {title}
              </h3>
              <p className="mt-0.5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
                {text}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* ── Recent + side column ── */}
      <section className="grid gap-4 lg:grid-cols-12">
        <Tile className="lg:col-span-8">
          <TileTitle
            icon={Headphones}
            right={
              <button type="button" onClick={() => onNavigate('history')} className="vx-btn-ghost text-xs">
                Audio library <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            }
          >
            Recent creations
          </TileTitle>
          {d.recent_generations?.length ? (
            <ul className="space-y-1">
              {d.recent_generations.map((g) => {
                const kind = KINDS[g.kind] || KINDS.speech;
                const KindIcon = kind.icon;
                return (
                  <li key={g.id}>
                    <button
                      type="button"
                      onClick={() => onPlayTrack(g)}
                      className="group flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left transition-colors hover:bg-[var(--color-surface-2)]"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--color-surface-2)', color: kind.color }}>
                        <KindIcon className="h-4 w-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>
                          {g.title}
                        </span>
                        <span className="block truncate text-xs" style={{ color: 'var(--color-text-muted)' }}>
                          {kind.label} · {g.voice_name} · {timeAgo(g.created_at)}
                        </span>
                      </span>
                      <MiniWave bars={g.waveform} color={kind.color} />
                      <span className="w-12 text-right font-mono text-xs" style={{ color: 'var(--color-text-secondary)' }}>
                        {formatDuration(g.duration_seconds)}
                      </span>
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-transform group-hover:scale-110"
                        style={{ background: 'var(--color-accent)', color: 'var(--color-bg)' }}
                      >
                        <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <AudioLines className="h-8 w-8" style={{ color: 'var(--color-text-muted)' }} aria-hidden="true" />
              <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>
                Nothing here yet — type something above and press <strong>Speak it</strong>.
              </p>
            </div>
          )}
        </Tile>

        <div className="space-y-4 lg:col-span-4">
          {doneCount < checklist.length ? (
            <Tile>
              <TileTitle icon={CheckCircle2} right={<span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>{doneCount}/{checklist.length}</span>}>
                Get the most out of VOXIRA
              </TileTitle>
              <div className="mb-3 h-1.5 overflow-hidden rounded-full" style={{ background: 'var(--color-border)' }}>
                <div className="h-full rounded-full transition-all" style={{ width: `${(doneCount / checklist.length) * 100}%`, background: 'var(--color-accent)' }} />
              </div>
              <ul className="space-y-1">
                {checklist.map((c) => (
                  <li key={c.label}>
                    <button type="button" onClick={() => onNavigate(c.tab)} className="flex w-full items-center gap-2.5 rounded-lg px-1.5 py-1.5 text-left text-sm hover:bg-[var(--color-surface-2)]">
                      {c.done ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: 'var(--color-success)' }} aria-label="Done" />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0" style={{ color: 'var(--color-text-muted)' }} aria-label="To do" />
                      )}
                      <span style={{ color: c.done ? 'var(--color-text-muted)' : 'var(--color-text-primary)', textDecoration: c.done ? 'line-through' : 'none' }}>{c.label}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Tile>
          ) : null}

          <Tile>
            <TileTitle icon={Mic2}>Your favourite voices</TileTitle>
            {d.top_voices?.length ? (
              <ul className="space-y-2">
                {d.top_voices.map((v, i) => (
                  <li key={v.id} className="flex items-center gap-3">
                    <span
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-display text-xs font-bold"
                      style={{ background: 'var(--color-surface-2)', color: 'var(--color-accent)' }}
                    >
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>
                        {v.name}
                      </span>
                      <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                        used {v.count} time{v.count === 1 ? '' : 's'}
                      </span>
                    </span>
                    <button type="button" onClick={() => onUseVoice?.(v.id)} className="vx-btn-secondary text-xs" style={{ padding: '0.25rem 0.6rem' }}>
                      Use
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>
                Voices you use most will show up here.{' '}
                <button type="button" onClick={() => onNavigate('voices')} className="underline" style={{ color: 'var(--color-accent)' }}>
                  Browse the library
                </button>
              </p>
            )}
          </Tile>

          <Tile>
            <TileTitle
              icon={Lightbulb}
              right={
                <button type="button" onClick={() => setTip((t) => (t + 1) % TIPS.length)} className="vx-btn-ghost text-xs" aria-label="Next tip">
                  Next <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              }
            >
              Pro tip
            </TileTitle>
            <div className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
              {TIPS[tip].title}
            </div>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
              {TIPS[tip].text}
            </p>
          </Tile>
        </div>
      </section>
    </div>
  );
}
