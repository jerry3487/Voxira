import React, { useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, ClipboardPaste, Loader2, Plus, Square, Trash2, Users, Wand2, Zap } from 'lucide-react';
import { generateDialogue, writeScript } from '../lib/api.js';
import AudioPlayer from './AudioPlayer.jsx';
import { DELIVERY_OPTIONS, ErrorBanner, Field, LanguageSelect, LlmControls, PageHeader, ReasoningPanel, Segmented, Toggle, VoiceSelect } from './ui.jsx';

let uid = 0;
const nextId = () => `l${(uid += 1)}`;

const SAMPLE = [
  ['Host', 'Welcome back to the show! [laugh] Today we have a very special guest.'],
  ['Guest', 'Thanks for having me. I have been looking forward to this all week.'],
  ['Host', '[say curiously] So tell us — how did it all begin?'],
];

export default function DialogueView({ voices, llmAvailable, llmModels = [], llmOptions, onChangeLlmOptions, onGenerated }) {
  const [speakers, setSpeakers] = useState(() => [
    { name: 'Host', voice_id: voices[0]?.id || '' },
    { name: 'Guest', voice_id: voices[1]?.id || voices[0]?.id || '' },
  ]);
  const [lines, setLines] = useState(() => SAMPLE.map(([speaker, text]) => ({ id: nextId(), speaker, text })));
  const [language, setLanguage] = useState('auto');
  const [delivery, setDelivery] = useState('BALANCED');
  const [linePause, setLinePause] = useState(0.25);
  const [format, setFormat] = useState('mp3');
  const [captions, setCaptions] = useState(true);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [track, setTrack] = useState(null);
  const [brief, setBrief] = useState('');
  const [writing, setWriting] = useState(false);
  const [aiReasoning, setAiReasoning] = useState(null);
  const abortRef = useRef(null);

  const totalChars = useMemo(() => lines.reduce((n, l) => n + l.text.length, 0), [lines]);

  const ensureSpeakers = (names) => {
    setSpeakers((prev) => {
      const next = [...prev];
      for (const name of names) {
        if (!next.some((s) => s.name.toLowerCase() === name.toLowerCase())) {
          next.push({ name, voice_id: voices[next.length % Math.max(1, voices.length)]?.id || '' });
        }
      }
      return next;
    });
  };

  const parseScript = (raw) => {
    const parsed = raw
      .split(/\n+/)
      .map((row) => /^\s*([^:\n]{1,40}):\s*(.+)$/.exec(row))
      .filter(Boolean)
      .map((m) => ({ id: nextId(), speaker: m[1].replace(/[*_#]/g, '').trim(), text: m[2].trim() }));
    if (!parsed.length) throw new Error('Use one line per turn, formatted as "Name: what they say".');
    ensureSpeakers([...new Set(parsed.map((l) => l.speaker))]);
    setLines(parsed);
  };

  const paste = async () => {
    setError(null);
    try {
      parseScript(await navigator.clipboard.readText());
    } catch (err) {
      setError(err?.message || 'Could not read the clipboard.');
    }
  };

  const write = async () => {
    setWriting(true);
    setError(null);
    setAiReasoning(null);
    try {
      const names = speakers.map((s) => s.name).join(' and ');
      const res = await writeScript({
        brief: `${brief}\nSpeakers: ${names}.`,
        format: 'dialogue',
        length_words: 250,
        language,
        expressive: true,
        model: llmOptions.model,
        reasoning_effort: llmOptions.reasoningEffort,
      });
      parseScript(res.script || '');
      setAiReasoning(res.reasoning ? { text: res.reasoning, usage: res.usage } : null);
    } catch (err) {
      setError(err?.message || 'AI writing failed.');
    } finally {
      setWriting(false);
    }
  };

  const updateLine = (id, patch) => setLines((ls) => ls.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  const move = (idx, dir) =>
    setLines((ls) => {
      const next = [...ls];
      const j = idx + dir;
      if (j < 0 || j >= next.length) return ls;
      [next[idx], next[j]] = [next[j], next[idx]];
      return next;
    });

  const generate = async () => {
    setError(null);
    const voiceFor = Object.fromEntries(speakers.map((s) => [s.name, s.voice_id]));
    const payload = {
      lines: lines.filter((l) => l.text.trim()).map((l) => ({ speaker: l.speaker, voice_id: voiceFor[l.speaker], text: l.text })),
      language_code: language,
      delivery_mode: delivery,
      line_pause: linePause,
      audio_format: format,
      captions,
      title,
    };
    if (!payload.lines.length) return setError('Add at least one line.');
    if (payload.lines.some((l) => !l.voice_id)) return setError('Pick a voice for every speaker.');
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    try {
      const res = await generateDialogue(payload, controller.signal);
      setTrack(res.generation);
      onGenerated?.(res.generation);
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err?.message || 'Dialogue generation failed.');
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  return (
    <div className="space-y-6 vx-animate-appear">
      <PageHeader
        title="Dialogue"
        accent="Studio"
        subtitle="Podcasts, interviews and scenes with several voices — VOXIRA hears earlier lines so replies sound natural"
      />
      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <div className="space-y-5 xl:col-span-3">
          <div className="vx-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold">
                <Users className="mr-1.5 inline h-4 w-4" aria-hidden="true" />
                Speakers
              </h2>
              <button
                type="button"
                className="vx-btn-ghost text-xs"
                onClick={() => setSpeakers((s) => [...s, { name: `Speaker ${s.length + 1}`, voice_id: voices[s.length % Math.max(1, voices.length)]?.id || '' }])}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add speaker
              </button>
            </div>
            {speakers.map((sp, i) => (
              <div key={i} className="flex gap-2">
                <input
                  value={sp.name}
                  onChange={(e) => {
                    const name = e.target.value.slice(0, 40);
                    const old = sp.name;
                    setSpeakers((s) => s.map((x, j) => (j === i ? { ...x, name } : x)));
                    setLines((ls) => ls.map((l) => (l.speaker === old ? { ...l, speaker: name } : l)));
                  }}
                  className="vx-input w-36 text-sm"
                  aria-label="Speaker name"
                />
                <div className="flex-1">
                  <VoiceSelect voices={voices} value={sp.voice_id} onChange={(voice_id) => setSpeakers((s) => s.map((x, j) => (j === i ? { ...x, voice_id } : x)))} />
                </div>
                {speakers.length > 1 && (
                  <button type="button" aria-label="Remove speaker" className="vx-btn-ghost p-2" onClick={() => setSpeakers((s) => s.filter((_, j) => j !== i))}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="vx-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold">Script</h2>
              <div className="flex gap-2">
                <button type="button" onClick={paste} className="vx-btn-ghost text-xs">
                  <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" /> Paste “Name: line” script
                </button>
              </div>
            </div>
            {llmAvailable && (
              <div className="space-y-2 rounded-xl p-3" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}>
                <div className="flex gap-2">
                  <input
                    value={brief}
                    onChange={(e) => setBrief(e.target.value.slice(0, 1000))}
                    placeholder="Let AI write it: e.g. a funny argument about pineapple on pizza"
                    className="vx-input flex-1 text-sm"
                  />
                  <button type="button" onClick={write} disabled={writing || !brief.trim()} className="vx-btn-secondary text-xs">
                    {writing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    Write
                  </button>
                </div>
                <LlmControls
                  models={llmModels}
                  model={llmOptions.model}
                  onChangeModel={(model) => onChangeLlmOptions({ ...llmOptions, model })}
                  effort={llmOptions.reasoningEffort}
                  onChangeEffort={(reasoningEffort) => onChangeLlmOptions({ ...llmOptions, reasoningEffort })}
                />
                <ReasoningPanel reasoning={aiReasoning?.text} usage={aiReasoning?.usage} />
              </div>
            )}
            {lines.map((l, idx) => (
              <div key={l.id} className="flex gap-2">
                <select
                  value={l.speaker}
                  onChange={(e) => updateLine(l.id, { speaker: e.target.value })}
                  className="vx-select w-32 shrink-0 text-xs"
                  aria-label="Speaker"
                >
                  {speakers.map((s) => (
                    <option key={s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                  {!speakers.some((s) => s.name === l.speaker) && <option value={l.speaker}>{l.speaker}</option>}
                </select>
                <textarea
                  value={l.text}
                  onChange={(e) => updateLine(l.id, { text: e.target.value })}
                  rows={1}
                  className="vx-textarea flex-1 text-sm"
                  style={{ minHeight: 40 }}
                  aria-label="Line text"
                />
                <div className="flex shrink-0 flex-col">
                  <button type="button" aria-label="Move up" className="vx-btn-ghost p-1" onClick={() => move(idx, -1)}>
                    <ArrowUp className="h-3 w-3" aria-hidden="true" />
                  </button>
                  <button type="button" aria-label="Move down" className="vx-btn-ghost p-1" onClick={() => move(idx, 1)}>
                    <ArrowDown className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
                <button type="button" aria-label="Delete line" className="vx-btn-ghost p-2" onClick={() => setLines((ls) => ls.filter((x) => x.id !== l.id))}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
            <div className="flex items-center justify-between">
              <button
                type="button"
                className="vx-btn-ghost text-xs"
                onClick={() =>
                  setLines((ls) => {
                    const lastSpeaker = ls[ls.length - 1]?.speaker;
                    const nextSpeaker = speakers.find((s) => s.name !== lastSpeaker)?.name || speakers[0]?.name || 'Speaker';
                    return [...ls, { id: nextId(), speaker: nextSpeaker, text: '' }];
                  })
                }
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add line
              </button>
              <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                {lines.length} lines · {totalChars.toLocaleString()} / 20,000 chars
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-5 xl:col-span-2">
          <div className="vx-card p-5 space-y-4">
            <Field label="Title (optional)">
              <input value={title} onChange={(e) => setTitle(e.target.value.slice(0, 120))} className="vx-input w-full text-sm" />
            </Field>
            <Field label="Language">
              <LanguageSelect value={language} onChange={setLanguage} />
            </Field>
            <Field label="Delivery">
              <Segmented value={delivery} onChange={setDelivery} options={DELIVERY_OPTIONS} ariaLabel="Delivery mode" />
            </Field>
            <Field label={`Pause between lines — ${linePause.toFixed(2)}s`}>
              <input type="range" min={0} max={1.5} step={0.05} value={linePause} onChange={(e) => setLinePause(Number(e.target.value))} className="studio-range h-1 w-full" />
            </Field>
            <Field label="Format">
              <Segmented value={format} onChange={setFormat} options={[{ value: 'mp3', label: 'MP3' }, { value: 'wav', label: 'WAV' }]} ariaLabel="Audio format" />
            </Field>
            <Toggle checked={captions} onChange={setCaptions} label="Captions" description="Word timings + SRT / VTT downloads" />
            {!busy ? (
              <button type="button" onClick={generate} disabled={!voices.length} className="vx-btn-primary w-full justify-center">
                <Zap className="h-4 w-4" aria-hidden="true" /> Generate dialogue
              </button>
            ) : (
              <button type="button" onClick={() => abortRef.current?.abort()} className="vx-btn-secondary w-full justify-center" style={{ color: 'var(--color-danger)' }}>
                <Square className="h-4 w-4" aria-hidden="true" /> Cancel
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              </button>
            )}
            <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
              Uses VOXIRA Studio multi-voice synthesis. Add [tags] like [laugh] or [whisper] inside any line.
            </p>
          </div>
          <AudioPlayer track={track} />
        </div>
      </div>
    </div>
  );
}
