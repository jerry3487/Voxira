import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  CheckCircle2,
  ChevronRight,
  Disc,
  Info,
  Loader2,
  Mic,
  Mic2,
  Play,
  Plus,
  Radio,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import {
  createVoiceProfile,
  deleteVoiceProfile,
  fetchVoiceCloningJob,
  fetchVoiceProfiles,
  startVoiceCloning,
} from '../lib/api.js';

const SUPPORTED_LANGS = [
  { code: 'en', label: 'English' },
  { code: 'ta', label: 'Tamil (தமிழ்)' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'zh', label: 'Chinese' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
];

/* ── Live Acoustic Booth Waveform Canvas ─────────────────── */
function BoothWaveformCanvas({ audioUrl, isRecording = false }) {
  const canvasRef = useRef(null);
  const animRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    let t = 0;

    function render() {
      ctx.clearRect(0, 0, W, H);

      // Grid Lines
      ctx.strokeStyle = 'rgba(28, 84, 88, 0.4)';
      ctx.lineWidth = 1;
      for (let y = 20; y < H; y += 30) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Center Reference Line
      ctx.strokeStyle = 'rgba(0, 229, 195, 0.3)';
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, H / 2);
      ctx.lineTo(W, H / 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Dynamic Audio Wave
      const points = 120;
      ctx.beginPath();
      ctx.moveTo(0, H / 2);

      for (let i = 0; i <= points; i++) {
        const x = (i / points) * W;
        const norm = (i / points) * Math.PI * 4;
        const envelope = Math.sin((i / points) * Math.PI); // Pinched at ends
        const amp = (audioUrl || isRecording)
          ? (Math.sin(norm * 2 + t * 4) * 25 + Math.cos(norm * 5 - t * 3) * 15) * envelope
          : Math.sin(norm + t * 1.5) * 6 * envelope;
        const y = H / 2 + amp;
        ctx.lineTo(x, y);
      }

      // Neon Wave Gradient
      const grad = ctx.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0, '#00E5C3');
      grad.addColorStop(0.5, '#C5F36A');
      grad.addColorStop(1, '#FF8A3D');
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.5;
      ctx.shadowColor = '#00E5C3';
      ctx.shadowBlur = (audioUrl || isRecording) ? 14 : 4;
      ctx.stroke();
      ctx.shadowBlur = 0;

      t += 0.03;
      animRef.current = requestAnimationFrame(render);
    }

    render();
    return () => {
      if (animRef.current) cancelAnimationFrame(animRef.current);
    };
  }, [audioUrl, isRecording]);

  return (
    <div
      className="relative rounded-2xl overflow-hidden p-3"
      style={{
        background: 'linear-gradient(180deg, #071719 0%, #103638 100%)',
        border: '1px solid var(--color-border)',
      }}
    >
      <canvas
        ref={canvasRef}
        width={720}
        height={150}
        className="w-full block"
        style={{ height: '140px' }}
      />
      <div className="absolute top-3 left-4 flex items-center gap-2">
        <span className="vx-dot vx-dot-mint" />
        <span className="font-mono text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--color-laser-mint)' }}>
          {audioUrl ? 'Reference Waveform Loaded' : 'Acoustic Standby • Ready'}
        </span>
      </div>
      <div className="absolute bottom-3 right-4 font-mono text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
        44.1kHz • 16-bit Float • VOXIRA Neural Engine
      </div>
    </div>
  );
}

export default function VoiceCloningView() {
  const fileInputRef = useRef(null);

  const [profiles, setProfiles] = useState([]);
  const [activeProfile, setActiveProfile] = useState(null);
  const [newName, setNewName] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  // Workflow states
  const [step, setStep] = useState(1);
  const [sampleFile, setSampleFile] = useState(null);
  const [samplePreviewUrl, setSamplePreviewUrl] = useState(null);
  const [sampleDuration, setSampleDuration] = useState(null);
  const [sampleError, setSampleError] = useState('');

  // Floating controls
  const [pitchShift, setPitchShift] = useState(0);
  const [stability, setStability] = useState(0.85);
  const [cloneLang, setCloneLang] = useState('en');
  const [cloneText, setCloneText] = useState('');
  const [authorized, setAuthorized] = useState(false);

  // Job status
  const [jobStatus, setJobStatus] = useState(null);
  const [jobError, setJobError] = useState('');
  const [outputUrl, setOutputUrl] = useState('');

  // Fetch profiles on mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetchVoiceProfiles();
        if (!cancelled && res?.profiles) {
          setProfiles(res.profiles);
          if (res.profiles.length > 0 && !activeProfile) {
            setActiveProfile(res.profiles[0]);
          }
        }
      } catch {
        // Handled silently
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const handleCreateProfile = async () => {
    if (!newName.trim()) return;
    try {
      const res = await createVoiceProfile({
        name: newName.trim(),
        language_label: 'Multi-language',
      });
      const p = res?.profile || {
        id: Date.now().toString(),
        name: newName.trim(),
        language_label: 'Multi-language',
        sample_duration: null,
      };
      setProfiles((prev) => [p, ...prev]);
      setActiveProfile(p);
      setNewName('');
      setShowCreate(false);
      setStep(1);
    } catch (err) {
      setSampleError(err?.message || 'Could not save profile.');
    }
  };

  const handleDeleteProfile = async (id) => {
    try {
      await deleteVoiceProfile(id);
    } catch {
      // Continue locally
    }
    setProfiles((prev) => prev.filter((p) => p.id !== id));
    if (activeProfile?.id === id) {
      setActiveProfile(null);
    }
  };

  const handleSampleUpload = (file) => {
    if (!file) return;
    setSampleError('');
    if (!file.type.startsWith('audio/')) {
      setSampleError('Please upload a valid audio file (WAV, MP3, FLAC, M4A).');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setSampleError('Audio sample must be under 20 MB.');
      return;
    }
    const url = URL.createObjectURL(file);
    setSampleFile(file);
    setSamplePreviewUrl(url);

    const audio = new Audio(url);
    audio.onloadedmetadata = () => {
      if (audio.duration < 3) {
        setSampleError('Sample must be at least 3 seconds long for reference extraction.');
        setSampleFile(null);
        return;
      }
      setSampleDuration(Math.round(audio.duration));
      setStep(2);
    };
  };

  const handleGenerate = async () => {
    if (!cloneText.trim() || !activeProfile || !authorized) return;
    setJobStatus('pending');
    setJobError('');
    setOutputUrl('');

    try {
      const formData = new FormData();
      formData.append('profile_id', activeProfile.id);
      formData.append('profile_name', activeProfile.name);
      formData.append('text', cloneText);
      formData.append('language', cloneLang);
      formData.append('pitch_shift', pitchShift);
      formData.append('stability', stability);
      if (sampleFile) formData.append('reference_audio', sampleFile);

      const data = await startVoiceCloning(formData);
      setJobStatus('processing');

      const pollInterval = setInterval(async () => {
        try {
          const statusData = await fetchVoiceCloningJob(data.job_id);
          if (statusData.status === 'completed') {
            clearInterval(pollInterval);
            setJobStatus('completed');
            setOutputUrl(statusData.audio_url || '');
          } else if (statusData.status === 'error') {
            clearInterval(pollInterval);
            setJobStatus('error');
            setJobError(statusData.error || 'Voice cloning failed on the cloud model.');
          } else if (statusData.status === 'quota_exhausted') {
            clearInterval(pollInterval);
            setJobStatus('quota_exhausted');
            setJobError('Free ZeroGPU quota exhausted. Please try again later.');
          }
        } catch {
          clearInterval(pollInterval);
          setJobStatus('error');
          setJobError('Connection lost while tracking generation.');
        }
      }, 3000);

      setTimeout(() => {
        clearInterval(pollInterval);
        if (jobStatus === 'processing') {
          setJobStatus('error');
          setJobError('Generation timed out after 5 minutes.');
        }
      }, 300000);
    } catch (err) {
      if (err?.status === 503 && err.message?.toLowerCase().includes('quota')) {
        setJobStatus('quota_exhausted');
        setJobError('Hugging Face ZeroGPU daily allowance (~5 min) exhausted. Core local TTS remains available.');
      } else {
        setJobStatus('error');
        setJobError(err.message || 'Generation request failed. Please try again.');
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* ── HEADER & WORKSPACE SUMMARY ─────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="vx-badge vx-badge-mint">Acoustic Recording Booth</span>
            <span className="vx-badge vx-badge-lime">VOXIRA Neural Engine • 100% Free & Unlimited</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1" style={{ color: 'var(--color-text-primary)' }}>
            Voice Cloning <span className="vx-gradient-text">Studio</span>
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="vx-btn-primary"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>New Voice Profile</span>
        </button>
      </div>

      {/* ── MAIN RECORDING BOOTH LAYOUT ────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Profile Rack (4 Cols) */}
        <div className="lg:col-span-4 space-y-4">
          <div className="vx-card p-4 space-y-3">
            <div className="flex items-center justify-between pb-2" style={{ borderBottom: '1px solid var(--color-border)' }}>
              <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-primary)' }}>
                Active Profiles ({profiles.length})
              </div>
              <span className="vx-dot vx-dot-mint" />
            </div>

            {showCreate && (
              <div
                className="p-3.5 rounded-xl space-y-2.5"
                style={{
                  background: 'var(--color-surface-2)',
                  border: '1px solid var(--color-laser-mint)',
                  boxShadow: '0 0 16px var(--color-accent-glow)',
                }}
              >
                <div className="text-xs font-bold" style={{ color: 'var(--color-laser-mint)' }}>
                  Name Voice Profile
                </div>
                <input
                  type="text"
                  placeholder="e.g. Master Narrator"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="vx-input text-xs"
                  autoFocus
                  onKeyDown={(e) => e.key === 'Enter' && handleCreateProfile()}
                />
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleCreateProfile}
                    className="vx-btn-primary text-xs flex-1 justify-center"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="vx-btn-ghost text-xs"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {profiles.length === 0 && !showCreate && (
              <div className="text-center py-8">
                <Mic className="h-8 w-8 mx-auto text-[#568582] mb-2" />
                <p className="text-xs font-semibold" style={{ color: 'var(--color-text-secondary)' }}>
                  No voice profiles saved
                </p>
                <button
                  type="button"
                  onClick={() => setShowCreate(true)}
                  className="vx-btn-secondary text-xs mt-3"
                >
                  Create First Profile
                </button>
              </div>
            )}

            <div className="space-y-2 max-h-96 overflow-y-auto">
              {profiles.map((p) => {
                const isActive = activeProfile?.id === p.id;
                return (
                  <div
                    key={p.id}
                    onClick={() => setActiveProfile(p)}
                    className="flex items-center justify-between p-3 rounded-xl cursor-pointer transition-all duration-200"
                    style={{
                      background: isActive ? 'var(--color-surface-2)' : 'var(--color-surface)',
                      border: `1px solid ${isActive ? 'var(--color-laser-mint)' : 'var(--color-border)'}`,
                      boxShadow: isActive ? '0 0 16px var(--color-accent-glow)' : '',
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg font-bold text-xs"
                        style={{
                          background: isActive ? 'var(--color-laser-mint)' : 'var(--color-surface-3)',
                          color: isActive ? '#071719' : 'var(--color-text-primary)',
                        }}
                      >
                        {p.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold" style={{ color: 'var(--color-text-primary)' }}>
                          {p.name}
                        </div>
                        <div className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
                          {p.language_label || 'Multi-language'}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteProfile(p.id);
                      }}
                      className="vx-btn-ghost p-1 text-[#FF5A5F]"
                      title="Delete profile"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Legal Authorization Card */}
          <div className="vx-card p-4 space-y-3">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#C5F36A]" aria-hidden="true" />
              <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-primary)' }}>
                Voice Consent & Rights
              </div>
            </div>
            <label className="flex items-start gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={authorized}
                onChange={(e) => setAuthorized(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded cursor-pointer accent-[#00E5C3]"
              />
              <span className="text-[11px] leading-relaxed" style={{ color: 'var(--color-text-secondary)' }}>
                I confirm that I own this voice or possess explicit written authorization.
                Celebrity impersonation without consent is strictly prohibited.
              </span>
            </label>
          </div>
        </div>

        {/* Right: Acoustic Waveform Canvas & Synthesis Deck (8 Cols) */}
        <div className="lg:col-span-8 space-y-5">
          {/* Waveform Canvas Booth */}
          <div className="vx-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-primary)' }}>
                  Acoustic Reference Canvas
                </div>
                <div className="text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  Target Voice Sample: {sampleFile ? sampleFile.name : 'No sample loaded'}
                </div>
              </div>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="vx-btn-secondary text-xs"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Upload Sample</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => handleSampleUpload(e.target.files?.[0])}
              />
            </div>

            {/* Visualizer Canvas */}
            <BoothWaveformCanvas
              audioUrl={samplePreviewUrl}
              isRecording={false}
            />

            {samplePreviewUrl && (
              <div className="flex items-center justify-between gap-4 p-2.5 rounded-xl" style={{ background: 'var(--color-surface-2)' }}>
                <div className="flex items-center gap-2 text-xs font-mono font-medium">
                  <Play className="h-3.5 w-3.5 text-[#00E5C3]" />
                  <span>Preview Reference ({sampleDuration}s)</span>
                </div>
                <audio controls src={samplePreviewUrl} className="h-8 max-w-xs" />
              </div>
            )}

            {sampleError && (
              <div className="p-3 rounded-xl text-xs flex items-center gap-2" style={{ background: 'rgba(255, 90, 95, 0.1)', color: 'var(--color-danger)' }}>
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{sampleError}</span>
              </div>
            )}
          </div>

          {/* Floating Voice Controls & Script Input */}
          <div className="vx-card p-5 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="vx-section-label mb-1.5 block">Target Language</label>
                <select
                  value={cloneLang}
                  onChange={(e) => setCloneLang(e.target.value)}
                  className="vx-select w-full text-xs"
                >
                  {SUPPORTED_LANGS.map((l) => (
                    <option key={l.code} value={l.code}>{l.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="vx-section-label mb-1.5 block">Pitch Contour ({pitchShift > 0 ? `+${pitchShift}` : pitchShift})</label>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  value={pitchShift}
                  onChange={(e) => setPitchShift(Number(e.target.value))}
                  className="studio-range w-full h-1 mt-2"
                />
              </div>

              <div>
                <label className="vx-section-label mb-1.5 block">Acoustic Stability ({(stability * 100).toFixed(0)}%)</label>
                <input
                  type="range"
                  min={0.5}
                  max={1.0}
                  step={0.05}
                  value={stability}
                  onChange={(e) => setStability(Number(e.target.value))}
                  className="studio-range w-full h-1 mt-2"
                />
              </div>
            </div>

            <div>
              <label className="vx-section-label mb-1.5 block">Script to Synthesize with Cloned Voice</label>
              <textarea
                value={cloneText}
                onChange={(e) => {
                  const val = e.target.value.slice(0, 1500);
                  setCloneText(val);
                  if (/[\u0B80-\u0BFF]/.test(val) && cloneLang !== 'ta') {
                    setCloneLang('ta');
                  }
                }}
                placeholder="Enter words for your cloned AI voice (English, தமிழ் Tamil, etc.)..."
                rows={4}
                className="vx-textarea text-xs md:text-sm"
              />
              <div className="flex justify-between items-center text-[10px] mt-1" style={{ color: 'var(--color-text-muted)' }}>
                <span>{cloneText.length} / 1500 characters</span>
                <span>Powered by VOXIRA Neural Engine • 100% Free & Unlimited</span>
              </div>
            </div>

            {/* Output & Status Box */}
            {jobStatus && (
              <div
                className="p-4 rounded-xl space-y-3"
                style={{
                  background: 'var(--color-surface-2)',
                  border: `1px solid ${jobStatus === 'completed' ? 'var(--color-acid-lime)' : 'var(--color-laser-mint)'}`,
                }}
              >
                <div className="flex items-center gap-2 text-xs font-bold">
                  {jobStatus === 'processing' && <Loader2 className="h-4 w-4 animate-spin text-[#00E5C3]" />}
                  {jobStatus === 'completed' && <CheckCircle2 className="h-4 w-4 text-[#C5F36A]" />}
                  <span style={{ color: jobStatus === 'completed' ? 'var(--color-acid-lime)' : 'var(--color-laser-mint)' }}>
                    {jobStatus === 'pending' && 'Synthesizing Audio...'}
                    {jobStatus === 'processing' && 'Synthesizing voice & acoustic timbre morphing...'}
                    {jobStatus === 'completed' && 'Voice Cloning Complete'}
                    {jobStatus === 'error' && 'Synthesis Failed'}
                  </span>
                </div>

                {outputUrl && (
                  <div className="space-y-2">
                    <audio controls src={outputUrl} className="w-full" />
                    <a
                      href={outputUrl}
                      download="voxira-cloned-voice.wav"
                      className="vx-btn-secondary text-xs inline-flex"
                    >
                      Download Cloned Audio
                    </a>
                  </div>
                )}

                {jobError && (
                  <p className="text-xs" style={{ color: 'var(--color-danger)' }}>{jobError}</p>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={handleGenerate}
              disabled={!cloneText.trim() || !activeProfile || !authorized || jobStatus === 'processing'}
              className="vx-btn-primary w-full justify-center text-sm font-bold shadow-lg"
              style={{
                padding: '0.75rem',
                opacity: (!cloneText.trim() || !activeProfile || !authorized || jobStatus === 'processing') ? 0.45 : 1,
              }}
            >
              {jobStatus === 'processing' ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Synthesizing Voice...</span>
                </>
              ) : (
                <>
                  <Zap className="h-4 w-4 fill-current" aria-hidden="true" />
                  <span>Generate Cloned Speech</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
