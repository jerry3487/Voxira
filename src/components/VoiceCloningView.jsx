import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Info,
  Loader2,
  Mic,
  Mic2,
  Square,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { cloneVoice, deleteVoiceProfile, fetchVoiceProfiles, previewVoiceUrl } from '../lib/api.js';
import { useWavRecorder } from '../lib/recorder.js';

const LANGUAGE_OPTIONS = [
  ['auto', 'Auto-detect'],
  ['en-US', 'English (US)'],
  ['en-GB', 'English (UK)'],
  ['hi-IN', 'Hindi'],
  ['ta-IN', 'Tamil'],
  ['te-IN', 'Telugu'],
  ['ml-IN', 'Malayalam'],
  ['kn-IN', 'Kannada'],
  ['es-ES', 'Spanish'],
  ['fr-FR', 'French'],
  ['de-DE', 'German'],
  ['it-IT', 'Italian'],
  ['pt-BR', 'Portuguese (BR)'],
  ['ja-JP', 'Japanese'],
  ['ko-KR', 'Korean'],
  ['zh-CN', 'Chinese (Mandarin)'],
  ['ar-SA', 'Arabic'],
];

const MAX_SAMPLE_MB = 4; // Vercel Functions accept request bodies up to ~4.5 MB
const RECORD_SAMPLE_RATE = 24000; // keeps a 30 s recording around 1.4 MB

export default function VoiceCloningView({ inworldReady, onVoicesChanged, onUseVoice }) {
  const [profiles, setProfiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [name, setName] = useState('');
  const [language, setLanguage] = useState('auto');
  const [transcription, setTranscription] = useState('');
  const [removeNoise, setRemoveNoise] = useState(false);
  const [consent, setConsent] = useState(false);
  const [sample, setSample] = useState(null); // { file, url, label }
  const [cloning, setCloning] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  const fileInputRef = useRef(null);
  const audioRef = useRef(null);
  const recorder = useWavRecorder(RECORD_SAMPLE_RATE);

  const loadProfiles = useCallback(async () => {
    try {
      const res = await fetchVoiceProfiles();
      setProfiles(res.profiles || []);
    } catch (err) {
      setError(err?.message || 'Could not load your cloned voices.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfiles();
  }, [loadProfiles]);

  useEffect(() => () => sample?.url && URL.revokeObjectURL(sample.url), [sample]);

  const setSampleFile = (file, label) => {
    if (!file) return;
    if (file.size > MAX_SAMPLE_MB * 1024 * 1024) {
      setError(`Voice sample must be under ${MAX_SAMPLE_MB} MB.`);
      return;
    }
    setError(null);
    setSample({ file, url: URL.createObjectURL(file), label });
  };

  const handleFile = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!/\.(wav|mp3)$/i.test(file.name)) {
      setError('Please upload a WAV or MP3 file.');
      return;
    }
    setSampleFile(file, file.name);
  };

  const handleRecordToggle = async () => {
    setError(null);
    if (recorder.recording) {
      const blob = recorder.stop();
      const file = new File([blob], 'recording.wav', { type: 'audio/wav' });
      setSampleFile(file, `Recording (${recorder.seconds}s)`);
      return;
    }
    try {
      await recorder.start();
    } catch {
      setError('Microphone access was denied. Allow it in your browser, or upload a file instead.');
    }
  };

  const canSubmit = inworldReady && name.trim() && sample && consent && !cloning && !recorder.recording;

  const handleClone = async () => {
    if (!canSubmit) return;
    setCloning(true);
    setError(null);
    setNotice(null);
    try {
      const form = new FormData();
      form.append('name', name.trim());
      form.append('language', language);
      if (transcription.trim()) form.append('transcription', transcription.trim());
      form.append('remove_background_noise', removeNoise ? 'true' : 'false');
      form.append('consent', 'true');
      form.append('sample', sample.file, sample.file.name);
      const res = await cloneVoice(form);
      setNotice(`“${res.profile.name}” is ready. Use it in the workspace like any other voice.`);
      setName('');
      setTranscription('');
      setSample(null);
      setConsent(false);
      await loadProfiles();
      onVoicesChanged?.();
    } catch (err) {
      setError(err?.message || 'Voice cloning failed.');
    } finally {
      setCloning(false);
    }
  };

  const handleDelete = async (profile) => {
    if (!window.confirm(`Delete the cloned voice “${profile.name}”? This cannot be undone.`)) return;
    setDeletingId(profile.id);
    setError(null);
    try {
      await deleteVoiceProfile(profile.id);
      setProfiles((prev) => prev.filter((p) => p.id !== profile.id));
      onVoicesChanged?.();
    } catch (err) {
      setError(err?.message || 'Could not delete the voice.');
    } finally {
      setDeletingId(null);
    }
  };

  const handlePreview = (profile) => {
    audioRef.current?.pause();
    audioRef.current = new Audio(previewVoiceUrl(profile.id));
    audioRef.current.play().catch(() => setError('Could not play the preview.'));
  };

  return (
    <div className="space-y-6 vx-animate-appear">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2">
          <span className="vx-badge vx-badge-mint">Instant Voice Cloning</span>
          <span className="vx-badge vx-badge-lime">{profiles.length} Cloned</span>
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1" style={{ color: 'var(--color-text-primary)' }}>
          Voice <span className="vx-gradient-text">Cloning</span>
        </h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--color-text-secondary)' }}>
          Upload or record 10–30 seconds of clear speech. Your cloned voice then appears in the
          workspace and voice library, marked with ★.
        </p>
      </div>

      {!inworldReady && (
        <div role="alert" className="flex items-start gap-2 rounded-xl px-4 py-3 text-sm"
          style={{ background: 'rgba(245,158,11,0.08)', border: '1px solid rgba(245,158,11,0.35)', color: 'var(--color-warning, #f59e0b)' }}>
          <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
          The VOXIRA AI engine is not configured yet, so voice cloning is unavailable. Add the AI API key to the server environment and restart.
        </div>
      )}
      {error && (
        <div role="alert" className="flex items-start justify-between gap-2 rounded-xl px-4 py-3 text-sm"
          style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.3)', color: 'var(--color-danger)' }}>
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss error"><X className="h-4 w-4" /></button>
        </div>
      )}
      {notice && (
        <div role="status" className="flex items-start gap-2 rounded-xl px-4 py-3 text-sm"
          style={{ background: 'rgba(16,185,129,0.08)', border: '1px solid rgba(16,185,129,0.3)', color: 'var(--color-success)' }}>
          <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" aria-hidden="true" />
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* New clone form */}
        <div className="lg:col-span-7 vx-card p-5 space-y-4">
          <h2 className="font-display text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
            Create a new voice
          </h2>

          <div className="space-y-1.5">
            <label className="vx-section-label" htmlFor="clone-name">Voice name</label>
            <input id="clone-name" type="text" maxLength={80} value={name}
              onChange={(e) => setName(e.target.value)} placeholder="e.g. My Narrator Voice"
              className="vx-input text-sm" />
          </div>

          <div className="space-y-1.5">
            <span className="vx-section-label">Voice sample (WAV or MP3, 10–30 s)</span>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => fileInputRef.current?.click()}
                disabled={recorder.recording} className="vx-btn-secondary text-xs">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" /> Upload file
              </button>
              <button type="button" onClick={handleRecordToggle} className="vx-btn-secondary text-xs"
                style={recorder.recording ? { color: 'var(--color-danger)', borderColor: 'var(--color-danger)' } : {}}>
                {recorder.recording ? (
                  <><Square className="h-3.5 w-3.5" aria-hidden="true" /> Stop recording ({recorder.seconds}s)</>
                ) : (
                  <><Mic className="h-3.5 w-3.5" aria-hidden="true" /> Record with microphone</>
                )}
              </button>
              <input ref={fileInputRef} type="file" accept=".wav,.mp3,audio/wav,audio/mpeg"
                className="hidden" onChange={handleFile} />
            </div>
            {sample && (
              <div className="flex items-center gap-3 rounded-xl p-3 mt-2"
                style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}>
                <audio controls src={sample.url} className="h-8 flex-1 min-w-0" />
                <span className="text-xs truncate max-w-[10rem]" style={{ color: 'var(--color-text-muted)' }}>{sample.label}</span>
                <button type="button" onClick={() => setSample(null)} className="vx-btn-ghost p-1" aria-label="Remove sample">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="vx-section-label" htmlFor="clone-lang">Sample language</label>
              <select id="clone-lang" value={language} onChange={(e) => setLanguage(e.target.value)} className="vx-select w-full text-sm">
                {LANGUAGE_OPTIONS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm self-end pb-2" style={{ color: 'var(--color-text-secondary)' }}>
              <input type="checkbox" checked={removeNoise} onChange={(e) => setRemoveNoise(e.target.checked)} />
              Remove background noise
            </label>
          </div>

          <div className="space-y-1.5">
            <label className="vx-section-label" htmlFor="clone-transcript">Transcript of the sample (optional, improves accuracy)</label>
            <textarea id="clone-transcript" rows={2} value={transcription}
              onChange={(e) => setTranscription(e.target.value)}
              placeholder="What is said in the recording…" className="vx-input text-sm" />
          </div>

          <label className="flex items-start gap-2 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
            <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            This is my own voice, or I have the speaker’s explicit permission to clone it.
          </label>

          <button type="button" onClick={handleClone} disabled={!canSubmit}
            className="vx-btn-primary w-full justify-center text-sm">
            {cloning ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Mic2 className="h-4 w-4" aria-hidden="true" />}
            {cloning ? 'Cloning voice…' : 'Clone voice'}
          </button>

          <p className="flex items-start gap-1.5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
            <Info className="h-3.5 w-3.5 mt-0.5 shrink-0" aria-hidden="true" />
            Your plan can keep a limited number of custom voices. Delete ones you no longer need.
          </p>
        </div>

        {/* Existing clones */}
        <div className="lg:col-span-5 vx-card p-5 space-y-3">
          <div className="flex items-center justify-between pb-2" style={{ borderBottom: '1px solid var(--color-border)' }}>
            <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-primary)' }}>
              My cloned voices ({profiles.length})
            </div>
          </div>

          {loading ? (
            <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin" style={{ color: 'var(--color-accent)' }} /></div>
          ) : profiles.length === 0 ? (
            <div className="text-center py-8">
              <Mic className="h-8 w-8 mx-auto text-[#568582] mb-2" aria-hidden="true" />
              <p className="text-xs font-semibold" style={{ color: 'var(--color-text-secondary)' }}>No cloned voices yet</p>
            </div>
          ) : (
            <div className="space-y-2 max-h-[28rem] overflow-y-auto">
              {profiles.map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 p-3 rounded-xl"
                  style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold truncate" style={{ color: 'var(--color-text-primary)' }}>★ {p.name}</div>
                    <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                      {p.language_label || 'auto'} · {new Date(p.created_at).toLocaleDateString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button type="button" onClick={() => handlePreview(p)} className="vx-btn-ghost p-1.5" aria-label={`Preview ${p.name}`} title="Preview">
                      <Volume2 className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => onUseVoice?.(p.id)} className="vx-btn-ghost p-1.5" aria-label={`Use ${p.name} in workspace`} title="Use in workspace">
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" onClick={() => handleDelete(p)} disabled={deletingId === p.id}
                      className="vx-btn-ghost p-1.5" style={{ color: 'var(--color-danger)' }} aria-label={`Delete ${p.name}`} title="Delete">
                      {deletingId === p.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
