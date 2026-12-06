import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AudioLines, Copy, Download, FileAudio, Loader2, Mic, Music2, Square, Upload, X } from 'lucide-react';
import { transcribeAudio } from '../lib/api.js';
import { useWavRecorder } from '../lib/recorder.js';
import { ErrorBanner, Field, LanguageSelect, PageHeader, Toggle } from './ui.jsx';

const MAX_MB = 4; // Vercel request limit (~4.5 MB)
const MAX_RECORD_SECONDS = 120; // 16 kHz mono WAV ≈ 32 KB/s
const FALLBACK_STT_LANGUAGES = ['en', 'hi', 'es', 'fr', 'de', 'it', 'pt', 'ja', 'ko', 'zh', 'ar', 'ru', 'nl', 'tr', 'vi', 'th', 'id', 'ms', 'fil'];

const PROFILE_LABELS = { age: 'Age', gender: 'Gender', emotion: 'Emotion', vocalStyle: 'Vocal style', accent: 'Accent' };

function download(name, content, type) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function TranscribeView({ sttLanguages, onSendToWorkspace, onSendToSinging }) {
  const fileRef = useRef(null);
  const recorder = useWavRecorder(16000); // STT works best at 16 kHz
  const [file, setFile] = useState(null);
  const [language, setLanguage] = useState('auto');
  const [voiceProfile, setVoiceProfile] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const [transcript, setTranscript] = useState('');
  const [copied, setCopied] = useState(false);

  const pick = (f) => {
    setError(null);
    if (!f) return;
    if (f.size > MAX_MB * 1024 * 1024) {
      setError(`That file is ${(f.size / 1048576).toFixed(1)} MB. Upload a file under ${MAX_MB} MB (about 4 minutes of MP3).`);
      return;
    }
    setFile(f);
  };

  const toggleRecording = async () => {
    setError(null);
    if (recorder.recording) {
      const blob = recorder.stop();
      pick(new File([blob], `recording-${new Date().toISOString().slice(11, 19).replace(/:/g, '')}.wav`, { type: 'audio/wav' }));
      return;
    }
    try {
      await recorder.start();
    } catch {
      setError('Microphone access was blocked. Allow it in your browser and try again.');
    }
  };

  // Stop automatically before the recording outgrows the upload limit.
  useEffect(() => {
    if (recorder.recording && recorder.seconds >= MAX_RECORD_SECONDS) {
      const blob = recorder.stop();
      pick(new File([blob], 'recording.wav', { type: 'audio/wav' }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recorder.recording, recorder.seconds]);

  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl]);

  const run = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const res = await transcribeAudio(file, { language, voiceProfile });
      setResult(res);
      setTranscript(res.transcript || '');
      if (!res.transcript) setError('No speech was detected in that audio.');
    } catch (err) {
      setError(err?.message || 'Transcription failed.');
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    await navigator.clipboard.writeText(transcript);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const baseName = (result?.filename || 'transcript').replace(/\.[^.]+$/, '');
  const codes = sttLanguages?.length ? sttLanguages : FALLBACK_STT_LANGUAGES;

  return (
    <div className="space-y-6 vx-animate-appear">
      <PageHeader
        title="Speech to"
        accent="Text"
        subtitle="VOXIRA transcription: transcripts with word timings, speaker traits (age, emotion, accent) and subtitles in 30 languages"
      />
      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <div className="space-y-5 xl:col-span-2">
          <div className="vx-card p-5 space-y-4">
            <h2 className="font-display text-sm font-semibold">Audio</h2>
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                pick(e.dataTransfer.files?.[0]);
              }}
              className="flex flex-col items-center gap-3 rounded-xl px-4 py-6 text-center"
              style={{ border: '1.5px dashed var(--color-border)', background: 'var(--color-surface-2)' }}
            >
              <FileAudio className="h-8 w-8" style={{ color: 'var(--color-text-muted)' }} aria-hidden="true" />
              <p className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                Drop audio or video here — WAV, MP3, M4A, OGG, FLAC, MP4, WEBM (max {MAX_MB} MB)
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <button type="button" onClick={() => fileRef.current?.click()} className="vx-btn-secondary text-xs" disabled={recorder.recording}>
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" /> Choose file
                </button>
                <button
                  type="button"
                  onClick={toggleRecording}
                  className="vx-btn-secondary text-xs"
                  style={recorder.recording ? { color: 'var(--color-danger)', borderColor: 'var(--color-danger)' } : {}}
                >
                  {recorder.recording ? <Square className="h-3.5 w-3.5" aria-hidden="true" /> : <Mic className="h-3.5 w-3.5" aria-hidden="true" />}
                  {recorder.recording ? `Stop (${recorder.seconds}s / ${MAX_RECORD_SECONDS}s)` : 'Record'}
                </button>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="audio/*,video/mp4,video/webm,video/quicktime,.m4a,.flac,.ogg,.mkv"
                className="hidden"
                onChange={(e) => {
                  pick(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </div>

            {file && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs" style={{ background: 'var(--color-surface-2)' }}>
                  <span className="truncate">
                    <AudioLines className="mr-1.5 inline h-3.5 w-3.5" aria-hidden="true" />
                    {file.name} · {(file.size / 1048576).toFixed(2)} MB
                  </span>
                  <button type="button" onClick={() => setFile(null)} aria-label="Remove file" className="vx-btn-ghost p-1">
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <audio controls src={previewUrl} className="w-full" />
              </div>
            )}

            <Field label="Spoken language" hint="a hint improves accuracy">
              <LanguageSelect value={language} onChange={setLanguage} codes={codes} autoLabel="Detect automatically" />
            </Field>
            <Toggle
              checked={voiceProfile}
              onChange={setVoiceProfile}
              label="Voice profile"
              description="Estimate the speaker's age, gender, emotion, vocal style and accent"
            />
            <button type="button" onClick={run} disabled={!file || busy || recorder.recording} className="vx-btn-primary w-full justify-center">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <AudioLines className="h-4 w-4" aria-hidden="true" />}
              {busy ? 'Transcribing…' : 'Transcribe'}
            </button>
            <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
              Transcription supports 30 languages (English, Hindi, Spanish, Arabic, Japanese and more). Tamil and other Indian
              languages besides Hindi are not recognised yet.
            </p>
          </div>
        </div>

        <div className="space-y-5 xl:col-span-3">
          <div className="vx-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold">Transcript</h2>
              {result && (
                <span className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  {transcript.split(/\s+/).filter(Boolean).length} words
                  {result.duration_seconds ? ` · ${result.duration_seconds.toFixed(1)}s` : ''}
                </span>
              )}
            </div>
            <textarea
              value={transcript}
              onChange={(e) => setTranscript(e.target.value)}
              rows={12}
              placeholder="Your transcript will appear here. You can edit it before sending it on."
              className="vx-textarea text-sm"
              aria-label="Transcript"
            />
            {transcript && (
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={copy} className="vx-btn-secondary text-xs">
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" /> {copied ? 'Copied' : 'Copy'}
                </button>
                <button type="button" onClick={() => download(`${baseName}.txt`, transcript, 'text/plain')} className="vx-btn-secondary text-xs">
                  <Download className="h-3.5 w-3.5" aria-hidden="true" /> .txt
                </button>
                {result?.srt && (
                  <button type="button" onClick={() => download(`${baseName}.srt`, result.srt, 'application/x-subrip')} className="vx-btn-secondary text-xs">
                    <Download className="h-3.5 w-3.5" aria-hidden="true" /> .srt
                  </button>
                )}
                {result?.vtt && (
                  <button type="button" onClick={() => download(`${baseName}.vtt`, result.vtt, 'text/vtt')} className="vx-btn-secondary text-xs">
                    <Download className="h-3.5 w-3.5" aria-hidden="true" /> .vtt
                  </button>
                )}
                <button type="button" onClick={() => onSendToWorkspace(transcript)} className="vx-btn-primary text-xs">
                  <AudioLines className="h-3.5 w-3.5" aria-hidden="true" /> Re-voice in Text to Speech
                </button>
                <button type="button" onClick={() => onSendToSinging(transcript)} className="vx-btn-secondary text-xs">
                  <Music2 className="h-3.5 w-3.5" aria-hidden="true" /> Use as lyrics
                </button>
              </div>
            )}
          </div>

          {result?.voice_profile && (
            <div className="vx-card p-5 space-y-3">
              <h2 className="font-display text-sm font-semibold">Voice profile</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {Object.entries(result.voice_profile).map(([category, labels]) =>
                  Array.isArray(labels) && labels.length ? (
                    <div key={category} className="rounded-xl p-3" style={{ background: 'var(--color-surface-2)' }}>
                      <div className="vx-section-label mb-2">{PROFILE_LABELS[category] || category}</div>
                      {labels.slice(0, 3).map((l) => (
                        <div key={l.label} className="mb-1.5">
                          <div className="flex justify-between text-xs">
                            <span className="capitalize">{String(l.label).replace(/_/g, ' ')}</span>
                            <span style={{ color: 'var(--color-text-muted)' }}>{Math.round((l.confidence || 0) * 100)}%</span>
                          </div>
                          <div className="mt-1 h-1 rounded-full" style={{ background: 'var(--color-border)' }}>
                            <div className="h-1 rounded-full" style={{ width: `${Math.round((l.confidence || 0) * 100)}%`, background: 'var(--color-accent)' }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null,
                )}
              </div>
            </div>
          )}

          {result?.words?.length > 0 && (
            <div className="vx-card p-5 space-y-2">
              <h2 className="font-display text-sm font-semibold">Word timings</h2>
              <div className="flex max-h-48 flex-wrap gap-1 overflow-y-auto text-xs">
                {result.words.map((w, i) => (
                  <span key={i} className="rounded px-1.5 py-0.5" style={{ background: 'var(--color-surface-2)' }} title={`${w.start.toFixed(2)}s – ${w.end.toFixed(2)}s`}>
                    {w.text}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
