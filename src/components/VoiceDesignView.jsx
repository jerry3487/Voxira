import React, { useState } from 'react';
import { CheckCircle2, Loader2, Palette, Save, Wand2 } from 'lucide-react';
import { designVoicePreview, publishDesignedVoice } from '../lib/api.js';
import { chip, ErrorBanner, Field, LanguageSelect, PageHeader, Segmented } from './ui.jsx';

const PRESETS = [
  ['Narrator', 'A middle-aged male narrator with a deep, rich, resonant voice, calm steady pace and a warm, trustworthy tone.'],
  ['Companion', 'A friendly young woman in her mid-20s with a bright, smiling, conversational voice, natural pacing and gentle warmth.'],
  ['Support agent', 'A clear, patient, professional female voice in her 30s with neutral American accent, steady pace and reassuring tone.'],
  ['Storyteller', 'An elderly grandfather with a soft, slightly raspy voice, slow deliberate pacing and a kind, playful twinkle.'],
  ['Trailer', 'A powerful, gravelly male movie-trailer voice, low pitch, dramatic slow delivery and intense presence.'],
  ['Indian English', 'A warm female voice in her 30s with a clear Indian English accent, medium pace and an encouraging, friendly tone.'],
];

const DEFAULT_SCRIPT = 'Hello there! It is lovely to meet you. Let me read something for you so you can hear how I sound.';

export default function VoiceDesignView({ inworldReady, onVoicesChanged, onUseVoice }) {
  const [description, setDescription] = useState(PRESETS[0][1]);
  const [script, setScript] = useState(DEFAULT_SCRIPT);
  const [language, setLanguage] = useState('en-US');
  const [samples, setSamples] = useState('3');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [previews, setPreviews] = useState([]);
  const [names, setNames] = useState({});
  const [saving, setSaving] = useState(null);
  const [saved, setSaved] = useState({});

  const generate = async () => {
    setBusy(true);
    setError(null);
    setPreviews([]);
    setSaved({});
    try {
      const res = await designVoicePreview({ description, preview_text: script, language, samples: Number(samples) });
      setPreviews(res.previews || []);
      setNames(Object.fromEntries((res.previews || []).map((p, i) => [p.voice_id, `Designed voice ${i + 1}`])));
    } catch (err) {
      setError(err?.message || 'Voice design failed.');
    } finally {
      setBusy(false);
    }
  };

  const save = async (p) => {
    setSaving(p.voice_id);
    setError(null);
    try {
      const res = await publishDesignedVoice({ voice_id: p.voice_id, signature: p.signature, name: names[p.voice_id], description, language });
      setSaved((s) => ({ ...s, [p.voice_id]: res.voice?.id || p.voice_id }));
      await onVoicesChanged?.();
    } catch (err) {
      setError(err?.message || 'Could not save this voice.');
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="space-y-6 vx-animate-appear">
      <PageHeader
        eyebrow="Voice Lab"
        title="Voice"
        accent="Design"
        subtitle="Describe any voice in words — VOXIRA creates it from scratch, no recordings needed"
      />
      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      {!inworldReady && <ErrorBanner message="The VOXIRA AI engine is not configured yet, so voice design is unavailable." />}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <div className="vx-card p-5 space-y-4 xl:col-span-3">
          <Field label="Describe the voice" hint={`${description.length}/1000`}>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {PRESETS.map(([label, text]) => (
                <button key={label} type="button" onClick={() => setDescription(text)} className="rounded-md px-2 py-1 text-[11px]" style={chip(description === text)}>
                  {label}
                </button>
              ))}
            </div>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, 1000))}
              rows={4}
              className="vx-textarea text-sm"
              placeholder="Age, gender, accent, pitch, pace, tone and timbre — e.g. a young energetic male sports commentator with a fast, excited delivery"
            />
          </Field>
          <Field label="Preview script" hint="what the voice will say (1–30 s)">
            <textarea value={script} onChange={(e) => setScript(e.target.value.slice(0, 500))} rows={3} className="vx-textarea text-sm" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Language & accent">
              <LanguageSelect value={language} onChange={setLanguage} autoLabel="Detect from script" />
            </Field>
            <Field label="Variations">
              <Segmented value={samples} onChange={setSamples} options={['1', '2', '3'].map((v) => ({ value: v, label: v }))} ariaLabel="Number of variations" />
            </Field>
          </div>
          <button type="button" onClick={generate} disabled={busy || !inworldReady || description.trim().length < 20} className="vx-btn-primary w-full justify-center">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Wand2 className="h-4 w-4" aria-hidden="true" />}
            {busy ? 'Designing voices…' : 'Design voice'}
          </button>
          <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
            Each saved voice uses one of your custom-voice slots (shared with clones). Previews you do not save are free to discard.
          </p>
        </div>

        <div className="space-y-4 xl:col-span-2">
          {previews.length === 0 && !busy && (
            <div className="vx-card flex flex-col items-center gap-3 p-8 text-center">
              <Palette className="h-8 w-8" style={{ color: 'var(--color-text-muted)' }} aria-hidden="true" />
              <p className="text-sm" style={{ color: 'var(--color-text-muted)' }}>
                Your voice variations will appear here. Listen, pick your favourite, name it and save it to your library.
              </p>
            </div>
          )}
          {previews.map((p, i) => (
            <div key={p.voice_id} className="vx-card p-4 space-y-3">
              <div className="text-xs font-semibold">Variation {i + 1}</div>
              <audio controls src={`data:audio/wav;base64,${p.audio_base64}`} className="w-full" />
              {saved[p.voice_id] ? (
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--color-success)' }}>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Saved as “{names[p.voice_id]}”
                  </span>
                  <button type="button" onClick={() => onUseVoice?.(saved[p.voice_id])} className="vx-btn-secondary text-xs">
                    Use in Text to Speech
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    value={names[p.voice_id] || ''}
                    onChange={(e) => setNames((n) => ({ ...n, [p.voice_id]: e.target.value.slice(0, 80) }))}
                    className="vx-input flex-1 text-sm"
                    aria-label="Voice name"
                  />
                  <button type="button" onClick={() => save(p)} disabled={saving === p.voice_id || !names[p.voice_id]?.trim()} className="vx-btn-primary text-xs">
                    {saving === p.voice_id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
                    Save
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
