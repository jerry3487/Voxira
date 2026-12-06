import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Disc, Download, FileAudio, Info, Loader2, Music, Music2, Play, Sliders, Square, Upload, Wand2, Zap } from 'lucide-react';
import { generateSinging, transcribeAudio, writeScript } from '../lib/api.js';
import AudioPlayer from './AudioPlayer.jsx';
import { chip, DELIVERY_OPTIONS, ErrorBanner, Field, LanguageSelect, LlmControls, PageHeader, ReasoningPanel, Segmented, Toggle, VoiceSelect } from './ui.jsx';

const FALLBACK_STYLES = [
  { id: 'joyful', direction: 'sing joyfully with a bright upbeat melody' },
  { id: 'ballad', direction: 'sing a slow emotional ballad with long held notes' },
  { id: 'lullaby', direction: 'sing softly and gently like a lullaby' },
  { id: 'pop', direction: 'sing in an energetic modern pop style' },
  { id: 'soulful', direction: 'sing soulfully with rich vibrato' },
  { id: 'folk', direction: 'sing warmly in a simple acoustic folk style' },
  { id: 'opera', direction: 'sing dramatically in an operatic style' },
  { id: 'rap', direction: 'rap rhythmically with confident flow' },
  { id: 'chant', direction: 'chant rhythmically in a calm devotional style' },
  { id: 'hum', direction: 'hum the melody softly' },
];

const SAMPLE_LYRICS = `Morning light is breaking through my window
Every little worry fading slow

Sing it loud and let the whole world know
Today is ours, so let the music flow`;

/* ── Browser-side mixing (Web Audio): vocal + instrumental → stereo WAV ── */
function encodeStereoWav(buffer) {
  const channels = Math.min(2, buffer.numberOfChannels);
  const frames = buffer.length;
  const out = new DataView(new ArrayBuffer(44 + frames * channels * 2));
  const str = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  out.setUint32(4, 36 + frames * channels * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, channels, true);
  out.setUint32(24, buffer.sampleRate, true);
  out.setUint32(28, buffer.sampleRate * channels * 2, true);
  out.setUint16(32, channels * 2, true);
  out.setUint16(34, 16, true);
  str(36, 'data');
  out.setUint32(40, frames * channels * 2, true);
  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  let p = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      const s = Math.max(-1, Math.min(1, data[c][i]));
      out.setInt16(p, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      p += 2;
    }
  }
  return new Blob([out], { type: 'audio/wav' });
}

async function mixTracks(vocalUrl, musicFile, { vocalGain, musicGain, offset }) {
  const decoder = new (window.AudioContext || window.webkitAudioContext)();
  try {
    const [vocalBytes, musicBytes] = await Promise.all([
      fetch(vocalUrl, { credentials: 'include' }).then((r) => {
        if (!r.ok) throw new Error('Could not load the vocal track.');
        return r.arrayBuffer();
      }),
      musicFile.arrayBuffer(),
    ]);
    const [vocal, music] = await Promise.all([decoder.decodeAudioData(vocalBytes), decoder.decodeAudioData(musicBytes)]);
    const sampleRate = 44100;
    const length = Math.ceil(Math.max(music.duration, offset + vocal.duration) * sampleRate);
    const ctx = new OfflineAudioContext(2, length, sampleRate);
    const add = (buf, gain, at) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = gain;
      src.connect(g).connect(ctx.destination);
      src.start(at);
    };
    add(music, musicGain, 0);
    add(vocal, vocalGain, Math.max(0, offset));
    const rendered = await ctx.startRendering();
    // Prevent clipping.
    let peak = 0;
    for (let c = 0; c < rendered.numberOfChannels; c += 1) {
      const d = rendered.getChannelData(c);
      for (let i = 0; i < d.length; i += 1) peak = Math.max(peak, Math.abs(d[i]));
    }
    if (peak > 0.99) {
      for (let c = 0; c < rendered.numberOfChannels; c += 1) {
        const d = rendered.getChannelData(c);
        for (let i = 0; i < d.length; i += 1) d[i] = (d[i] / peak) * 0.97;
      }
    }
    return encodeStereoWav(rendered);
  } finally {
    decoder.close().catch(() => {});
  }
}

export default function SingingStudioView({
  voices,
  singingStyles,
  initialLyrics,
  llmAvailable,
  llmModels = [],
  llmOptions,
  onChangeLlmOptions,
  onGenerated,
}) {
  const styles = singingStyles?.length ? singingStyles : FALLBACK_STYLES;
  const [lyrics, setLyrics] = useState(initialLyrics || SAMPLE_LYRICS);
  const [style, setStyle] = useState('joyful');
  const [customStyle, setCustomStyle] = useState('');
  const [voiceId, setVoiceId] = useState(voices[0]?.id || '');
  const [language, setLanguage] = useState('auto');
  const [speed, setSpeed] = useState(1);
  const [versePause, setVersePause] = useState(0.6);
  const [delivery, setDelivery] = useState('CREATIVE');
  const [format, setFormat] = useState('wav');
  const [captions, setCaptions] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [track, setTrack] = useState(null);
  const [extracting, setExtracting] = useState(false);
  const [brief, setBrief] = useState('');
  const [writing, setWriting] = useState(false);
  const [aiReasoning, setAiReasoning] = useState(null);
  const abortRef = useRef(null);
  const songRef = useRef(null);
  const musicRef = useRef(null);

  // Mixer
  const [music, setMusic] = useState(null);
  const [vocalGain, setVocalGain] = useState(1);
  const [musicGain, setMusicGain] = useState(0.55);
  const [offset, setOffset] = useState(0);
  const [mixing, setMixing] = useState(false);
  const [mixBlob, setMixBlob] = useState(null);
  const mixUrl = useMemo(() => (mixBlob ? URL.createObjectURL(mixBlob) : null), [mixBlob]);
  useEffect(() => () => mixUrl && URL.revokeObjectURL(mixUrl), [mixUrl]);

  useEffect(() => {
    if (initialLyrics) setLyrics(initialLyrics);
  }, [initialLyrics]);
  useEffect(() => {
    if (!voiceId && voices[0]) setVoiceId(voices[0].id);
  }, [voices, voiceId]);

  const lyricsFromSong = async (file) => {
    if (!file) return;
    if (file.size > 4 * 1024 * 1024) return setError('Upload a song file under 4 MB (an MP3 clip of up to ~4 minutes).');
    setExtracting(true);
    setError(null);
    try {
      const res = await transcribeAudio(file, { language: 'auto' });
      if (!res.transcript) throw new Error('No sung or spoken words were detected in that file.');
      // Break the transcript into short lines for singing.
      const lines = res.transcript.replace(/([.!?])\s+/g, '$1\n').split('\n').map((l) => l.trim()).filter(Boolean);
      setLyrics(lines.join('\n'));
    } catch (err) {
      setError(err?.message || 'Could not get lyrics from that song.');
    } finally {
      setExtracting(false);
    }
  };

  const writeLyrics = async () => {
    setWriting(true);
    setError(null);
    setAiReasoning(null);
    try {
      const res = await writeScript({ brief, format: 'lyrics', length_words: 120, language, model: llmOptions.model, reasoning_effort: llmOptions.reasoningEffort });
      setLyrics(res.script || '');
      setAiReasoning(res.reasoning ? { text: res.reasoning, usage: res.usage } : null);
    } catch (err) {
      setError(err?.message || 'AI writing failed.');
    } finally {
      setWriting(false);
    }
  };

  const generate = async () => {
    setError(null);
    setMixBlob(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setBusy(true);
    try {
      const res = await generateSinging(
        {
          lyrics,
          style,
          custom_style: customStyle || null,
          voice_id: voiceId,
          language_code: language,
          speed,
          verse_pause: versePause,
          delivery_mode: delivery,
          audio_format: format,
          captions,
        },
        controller.signal,
      );
      setTrack(res.generation);
      onGenerated?.(res.generation);
    } catch (err) {
      if (err?.name !== 'AbortError') setError(err?.message || 'Singing generation failed.');
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  };

  const mix = async () => {
    if (!track || !music) return;
    setMixing(true);
    setError(null);
    try {
      setMixBlob(await mixTracks(track.audio_url, music, { vocalGain, musicGain, offset }));
    } catch (err) {
      setError(err?.message || 'Could not mix these tracks. Try an MP3 or WAV instrumental.');
    } finally {
      setMixing(false);
    }
  };

  return (
    <div className="space-y-6 vx-animate-appear">
      <PageHeader
        title="Singing"
        accent="Studio"
        subtitle="Any VOXIRA voice — including your clones and designed voices — sings your lyrics in the style you choose"
      />
      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <div className="space-y-5 xl:col-span-3">
          <div className="vx-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold">
                <Music className="mr-1.5 inline h-4 w-4" aria-hidden="true" /> Lyrics
              </h2>
              <button type="button" onClick={() => songRef.current?.click()} disabled={extracting} className="vx-btn-ghost text-xs">
                {extracting ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <FileAudio className="h-3.5 w-3.5" aria-hidden="true" />}
                Get lyrics from a song
              </button>
              <input
                ref={songRef}
                type="file"
                accept="audio/*,video/mp4,.m4a"
                className="hidden"
                onChange={(e) => {
                  lyricsFromSong(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>
            {llmAvailable && (
              <div className="space-y-2 rounded-xl p-3" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}>
                <div className="flex gap-2">
                  <input
                    value={brief}
                    onChange={(e) => setBrief(e.target.value.slice(0, 1000))}
                    placeholder="Write lyrics with AI: e.g. a happy birthday song for my sister Priya"
                    className="vx-input flex-1 text-sm"
                  />
                  <button type="button" onClick={writeLyrics} disabled={writing || !brief.trim()} className="vx-btn-secondary text-xs">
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
            <textarea
              value={lyrics}
              onChange={(e) => setLyrics(e.target.value.slice(0, 5000))}
              rows={10}
              className="vx-textarea text-sm"
              placeholder="One line per phrase. Leave a blank line between verses."
              aria-label="Lyrics"
            />
            <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
              {lyrics.length.toLocaleString()} / 5,000 chars · blank lines become verse breaks
            </div>
          </div>

          <div className="vx-card p-5 space-y-3">
            <h2 className="font-display text-sm font-semibold">Vocal style</h2>
            <div className="flex flex-wrap gap-1.5">
              {styles.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  title={s.direction}
                  onClick={() => {
                    setStyle(s.id);
                    setCustomStyle('');
                  }}
                  className="rounded-lg px-3 py-1.5 text-xs font-medium capitalize"
                  style={chip(!customStyle && style === s.id)}
                >
                  {s.id}
                </button>
              ))}
            </div>
            <input
              value={customStyle}
              onChange={(e) => setCustomStyle(e.target.value.slice(0, 160))}
              placeholder="…or describe your own: e.g. sing like a 1950s jazz crooner with a smoky voice"
              className="vx-input w-full text-sm"
            />
          </div>

          {/* Backing track mixer */}
          <div className="vx-card p-5 space-y-4">
            <h2 className="font-display text-sm font-semibold">
              <Sliders className="mr-1.5 inline h-4 w-4" aria-hidden="true" /> Backing track mixer
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => musicRef.current?.click()} className="vx-btn-secondary text-xs">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" /> {music ? 'Change instrumental' : 'Add instrumental'}
              </button>
              {music && (
                <span className="truncate text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  <Disc className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
                  {music.name}
                </span>
              )}
              <input
                ref={musicRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  setMusic(e.target.files?.[0] || null);
                  setMixBlob(null);
                  e.target.value = '';
                }}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={`Vocal ${Math.round(vocalGain * 100)}%`}>
                <input type="range" min={0} max={1.5} step={0.05} value={vocalGain} onChange={(e) => setVocalGain(Number(e.target.value))} className="studio-range h-1 w-full" />
              </Field>
              <Field label={`Music ${Math.round(musicGain * 100)}%`}>
                <input type="range" min={0} max={1.5} step={0.05} value={musicGain} onChange={(e) => setMusicGain(Number(e.target.value))} className="studio-range h-1 w-full" />
              </Field>
              <Field label={`Vocal starts at ${offset.toFixed(1)}s`}>
                <input type="range" min={0} max={30} step={0.1} value={offset} onChange={(e) => setOffset(Number(e.target.value))} className="studio-range h-1 w-full" />
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={mix} disabled={!track || !music || mixing} className="vx-btn-primary text-xs">
                {mixing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
                Mix vocal + music
              </button>
              {mixUrl && (
                <a href={mixUrl} download={`voxira_song_${track?.id || 'mix'}.wav`} className="vx-btn-secondary text-xs">
                  <Download className="h-3.5 w-3.5" aria-hidden="true" /> Download mix (WAV)
                </a>
              )}
            </div>
            {mixUrl && <audio controls src={mixUrl} className="w-full" />}
            <p className="flex gap-1.5 text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
              <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              VOXIRA invents its own melody and tempo — it cannot follow an existing song's tune. Use the offset and volume to line the vocal up with
              your instrumental. Mixing happens in your browser; nothing is uploaded.
            </p>
          </div>
        </div>

        <div className="space-y-5 xl:col-span-2">
          <div className="vx-card p-5 space-y-4">
            <Field label="Singer (voice)">
              <VoiceSelect voices={voices} value={voiceId} onChange={setVoiceId} />
            </Field>
            <Field label="Language">
              <LanguageSelect value={language} onChange={setLanguage} />
            </Field>
            <Field label="Delivery">
              <Segmented value={delivery} onChange={setDelivery} options={DELIVERY_OPTIONS} ariaLabel="Delivery mode" />
            </Field>
            <Field label={`Tempo — ${speed.toFixed(2)}x`}>
              <input type="range" min={0.5} max={1.5} step={0.05} value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="studio-range h-1 w-full" />
            </Field>
            <Field label={`Pause between verses — ${versePause.toFixed(1)}s`}>
              <input type="range" min={0} max={3} step={0.1} value={versePause} onChange={(e) => setVersePause(Number(e.target.value))} className="studio-range h-1 w-full" />
            </Field>
            <Field label="Format">
              <Segmented value={format} onChange={setFormat} options={[{ value: 'wav', label: 'WAV' }, { value: 'mp3', label: 'MP3' }]} ariaLabel="Audio format" />
            </Field>
            <Toggle checked={captions} onChange={setCaptions} label="Karaoke captions" description="Highlight each word as it is sung" />
            {!busy ? (
              <button type="button" onClick={generate} disabled={!voiceId || !lyrics.trim()} className="vx-btn-primary w-full justify-center">
                <Zap className="h-4 w-4" aria-hidden="true" /> Sing it
              </button>
            ) : (
              <button type="button" onClick={() => abortRef.current?.abort()} className="vx-btn-secondary w-full justify-center" style={{ color: 'var(--color-danger)' }}>
                <Square className="h-4 w-4" aria-hidden="true" /> Cancel
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              </button>
            )}
            <p className="flex gap-1.5 text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
              <Music2 className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
              Singing is an AI vocal style, so results vary between takes — generate a few and keep your favourite.
            </p>
          </div>
          <AudioPlayer track={track} />
        </div>
      </div>
    </div>
  );
}
