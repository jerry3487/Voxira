import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  AudioLines,
  CheckCircle2,
  ChevronRight,
  Disc,
  Info,
  Layers,
  Loader2,
  Mic2,
  Music,
  Music2,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Square,
  Upload,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import {
  fetchSingingJob,
  startSingingConversion,
} from '../lib/api.js';

/* ── Timeline Track Lane ─────────────────────────────────── */
function TimelineTrackLane({
  trackNum,
  name,
  type,
  color,
  file,
  onUpload,
  error,
  isOutput = false,
  outputUrl = null,
}) {
  const [muted, setMuted] = useState(false);
  const [solo, setSolo] = useState(false);
  const [volume, setVolume] = useState(85);

  return (
    <div
      className="rounded-2xl overflow-hidden p-3.5 space-y-2.5 transition-all"
      style={{
        background: 'var(--color-surface)',
        border: `1.5px solid ${file || outputUrl ? color : 'var(--color-border)'}`,
        boxShadow: file || outputUrl ? `0 0 20px ${color}1A` : 'var(--shadow-card)',
      }}
    >
      {/* Track Header & Mixer Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div
            className="flex h-7 w-7 items-center justify-center rounded-lg font-mono text-xs font-bold"
            style={{ background: `${color}22`, color: color }}
          >
            {trackNum}
          </div>
          <div>
            <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-primary)' }}>
              {name}
            </div>
            <div className="text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
              {type}
            </div>
          </div>
        </div>

        {/* Mute, Solo, Volume strip */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setMuted(!muted)}
            className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase transition-colors"
            style={{
              background: muted ? 'var(--color-danger)' : 'var(--color-surface-2)',
              color: muted ? '#fff' : 'var(--color-text-muted)',
            }}
          >
            M
          </button>
          <button
            type="button"
            onClick={() => setSolo(!solo)}
            className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase transition-colors"
            style={{
              background: solo ? 'var(--color-acid-lime)' : 'var(--color-surface-2)',
              color: solo ? '#071719' : 'var(--color-text-muted)',
            }}
          >
            S
          </button>
          <div className="hidden sm:flex items-center gap-1.5 pl-2">
            <Volume2 className="h-3 w-3 text-[#568582]" />
            <input
              type="range"
              min={0}
              max={100}
              value={muted ? 0 : volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              className="studio-range w-16 h-1"
            />
          </div>
        </div>
      </div>

      {/* Track Waveform Timeline Lane */}
      <div
        className="relative h-20 rounded-xl overflow-hidden flex items-center justify-center px-4"
        style={{
          background: 'linear-gradient(90deg, #071719 0%, #103638 100%)',
          border: '1px solid var(--color-border)',
        }}
      >
        {file || outputUrl ? (
          <div className="w-full flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="vx-dot" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
              <div>
                <div className="text-xs font-bold truncate max-w-xs" style={{ color: 'var(--color-text-primary)' }}>
                  {file ? file.name : 'Master_Converted_Vocal_Take.wav'}
                </div>
                <div className="text-[10px] font-mono" style={{ color: 'var(--color-text-muted)' }}>
                  {file ? `${(file.size / 1024 / 1024).toFixed(2)} MB • Active` : 'Master Vocal Take Ready'}
                </div>
              </div>
            </div>

            {/* Audio player preview */}
            <audio
              controls
              src={file ? URL.createObjectURL(file) : outputUrl}
              className="h-8 max-w-xs"
            />
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center text-center">
            <button
              type="button"
              onClick={onUpload}
              className="vx-btn-ghost text-xs flex items-center gap-2"
              style={{ color }}
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Load Audio File</span>
            </button>
            <span className="text-[10px]" style={{ color: 'var(--color-text-muted)' }}>
              WAV, MP3, FLAC • Up to 50 MB
            </span>
          </div>
        )}
      </div>

      {error && (
        <p className="text-[11px] text-[#FF5A5F]">{error}</p>
      )}
    </div>
  );
}

export default function SingingStudioView() {
  const sourceInputRef = useRef(null);
  const refInputRef = useRef(null);

  const [sourceFile, setSourceFile] = useState(null);
  const [sourceError, setSourceError] = useState('');

  const [referenceFile, setReferenceFile] = useState(null);
  const [referenceError, setReferenceError] = useState('');

  // Rights checklist
  const [rightsChecked, setRightsChecked] = useState({
    composition: false,
    lyrics: false,
    recording: false,
    targetVoice: false,
  });

  // Mixer parameters
  const [pitchShift, setPitchShift] = useState(0);
  const [vocalTimbreBlend, setVocalTimbreBlend] = useState(100);

  // Job execution
  const [jobStatus, setJobStatus] = useState(null);
  const [jobError, setJobError] = useState('');
  const [outputUrl, setOutputUrl] = useState('');

  const allRightsConfirmed = Object.values(rightsChecked).every(Boolean);

  const validateAndSetAudio = (file, setter, errorSetter) => {
    if (!file) return;
    errorSetter('');
    if (!file.type.startsWith('audio/')) {
      errorSetter('Please upload an audio file.');
      return;
    }
    if (file.size > 50 * 1024 * 1024) {
      errorSetter('File size limit is 50 MB.');
      return;
    }
    setter(file);
  };

  const handleConvert = async () => {
    if (!sourceFile || !referenceFile || !allRightsConfirmed) return;
    setJobStatus('pending');
    setJobError('');
    setOutputUrl('');

    try {
      const formData = new FormData();
      formData.append('source_audio', sourceFile);
      formData.append('reference_audio', referenceFile);
      formData.append('pitch_shift', pitchShift);
      formData.append('timbre_blend', vocalTimbreBlend);

      const data = await startSingingConversion(formData);
      setJobStatus('processing');

      const pollInterval = setInterval(async () => {
        try {
          const statusData = await fetchSingingJob(data.job_id);
          if (statusData.status === 'completed') {
            clearInterval(pollInterval);
            setJobStatus('completed');
            setOutputUrl(statusData.audio_url || '');
          } else if (statusData.status === 'error') {
            clearInterval(pollInterval);
            setJobStatus('error');
            setJobError(statusData.error || 'Singing conversion failed.');
          } else if (statusData.status === 'quota_exhausted') {
            clearInterval(pollInterval);
            setJobStatus('quota_exhausted');
            setJobError('GPU quota exhausted on ZeroGPU.');
          }
        } catch {
          clearInterval(pollInterval);
          setJobStatus('error');
          setJobError('Connection lost while monitoring singing conversion.');
        }
      }, 4000);

      setTimeout(() => {
        clearInterval(pollInterval);
        if (jobStatus === 'processing') {
          setJobStatus('error');
          setJobError('Conversion timed out after 10 minutes.');
        }
      }, 600000);
    } catch (err) {
      if (err?.status === 503 && err.message?.toLowerCase().includes('quota')) {
        setJobStatus('quota_exhausted');
        setJobError('Free ZeroGPU quota exhausted. Daily allowance (~5 min) has been reached.');
      } else {
        setJobStatus('error');
        setJobError(err.message || 'Failed to submit singing conversion.');
      }
    }
  };

  const isProcessing = jobStatus === 'pending' || jobStatus === 'processing';
  const canConvert = sourceFile && referenceFile && allRightsConfirmed && !isProcessing;

  return (
    <div className="space-y-6">
      {/* Hidden File Inputs */}
      <input
        ref={sourceInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => validateAndSetAudio(e.target.files?.[0], setSourceFile, setSourceError)}
      />
      <input
        ref={refInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => validateAndSetAudio(e.target.files?.[0], setReferenceFile, setReferenceError)}
      />

      {/* ── HEADER & DAW TRANSPORT BAR ─────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="vx-badge vx-badge-amber">DAW Timeline Workstation</span>
            <span className="vx-badge vx-badge-lime">Neural Timbre Engine • 100% Free & Unlimited</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold mt-1" style={{ color: 'var(--color-text-primary)' }}>
            Singing Voice <span className="vx-gradient-amber">Studio</span>
          </h1>
        </div>

        {/* Master Transport Console */}
        <div
          className="flex items-center gap-3 rounded-2xl px-4 py-2"
          style={{
            background: 'var(--color-surface)',
            border: '1px solid var(--color-border)',
            boxShadow: 'var(--shadow-card)',
          }}
        >
          <div className="font-mono text-xs font-bold" style={{ color: 'var(--color-text-muted)' }}>
            128 BPM • 4/4
          </div>
          <div className="h-4 w-px bg-[var(--color-border)]" />
          <div className="font-mono text-xs font-bold text-[#00E5C3]">
            00:00:00.00
          </div>
        </div>
      </div>

      {/* ── MULTI-TRACK TIMELINE WORKSTATION ───────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Main Multi-Track Stack (8 Cols) */}
        <div className="lg:col-span-8 space-y-4">
          {/* Track 1: Source Singing Vocal */}
          <TimelineTrackLane
            trackNum="01"
            name="Source Vocal Track (Singing / Stem)"
            type="Stereo • 44.1kHz • Lead Melody"
            color="#FF8A3D"
            file={sourceFile}
            onUpload={() => sourceInputRef.current?.click()}
            error={sourceError}
          />

          {/* Track 2: Target Voice Timbre */}
          <TimelineTrackLane
            trackNum="02"
            name="Target Voice Timbre (Reference)"
            type="Mono • 16-bit • Acoustic Signature"
            color="#00E5C3"
            file={referenceFile}
            onUpload={() => refInputRef.current?.click()}
            error={referenceError}
          />

          {/* Track 3: Master Output Bus */}
          <TimelineTrackLane
            trackNum="03"
            name="Master Output Bus (Converted Voice)"
            type="Neural Timbre Converted • Master Vocal Take"
            color="#C5F36A"
            file={null}
            outputUrl={outputUrl}
            isOutput={true}
          />
        </div>

        {/* Mixer Rack & Legal Attestation (4 Cols) */}
        <div className="lg:col-span-4 space-y-4">
          {/* DSP Mixer Rack */}
          <div className="vx-card p-4 space-y-4">
            <div className="flex items-center justify-between pb-2" style={{ borderBottom: '1px solid var(--color-border)' }}>
              <div className="text-xs font-bold uppercase tracking-wider" style={{ color: 'var(--color-text-primary)' }}>
                DSP Conversion Rack
              </div>
              <Sliders className="h-4 w-4 text-[#FF8A3D]" />
            </div>

            <div className="space-y-3">
              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium" style={{ color: 'var(--color-text-secondary)' }}>Pitch Semitones</span>
                  <span className="font-mono font-bold text-[#00E5C3]">{pitchShift > 0 ? `+${pitchShift}` : pitchShift} st</span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  value={pitchShift}
                  onChange={(e) => setPitchShift(Number(e.target.value))}
                  className="studio-range w-full h-1"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1">
                  <span className="font-medium" style={{ color: 'var(--color-text-secondary)' }}>Timbre Preservation</span>
                  <span className="font-mono font-bold text-[#FF8A3D]">{vocalTimbreBlend}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={100}
                  value={vocalTimbreBlend}
                  onChange={(e) => setVocalTimbreBlend(Number(e.target.value))}
                  className="studio-range w-full h-1"
                />
              </div>
            </div>
          </div>

          {/* Legal Rights Attestation Card */}
          <div className="vx-card p-4 space-y-3">
            <div className="text-xs font-bold uppercase tracking-wider text-[#FF8A3D]">
              Music Rights & Authorization
            </div>
            <p className="text-[11px] leading-relaxed" style={{ color: 'var(--color-text-muted)' }}>
              You must confirm authorized ownership or licenses for all aspects of this conversion.
            </p>

            <div className="space-y-2">
              {[
                { key: 'composition', label: 'Musical composition and melody rights' },
                { key: 'lyrics', label: 'Lyrical content and phrasing rights' },
                { key: 'recording', label: 'Original sound recording and vocal take' },
                { key: 'targetVoice', label: 'Explicit target voice authorization' },
              ].map(({ key, label }) => (
                <label key={key} className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={rightsChecked[key]}
                    onChange={(e) => setRightsChecked({ ...rightsChecked, [key]: e.target.checked })}
                    className="mt-0.5 h-3.5 w-3.5 rounded cursor-pointer accent-[#FF8A3D]"
                  />
                  <span className="text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
                    {label}
                  </span>
                </label>
              ))}
            </div>

            {allRightsConfirmed && (
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#C5F36A] pt-1">
                <CheckCircle2 className="h-4 w-4" />
                <span>All 4 Rights Confirmed</span>
              </div>
            )}
          </div>

          {/* Action Trigger Card */}
          <div className="vx-card p-4 space-y-3">
            {jobStatus && (
              <div
                className="p-3.5 rounded-xl text-xs space-y-2"
                style={{
                  background: 'var(--color-surface-2)',
                  border: `1px solid ${jobStatus === 'completed' ? 'var(--color-acid-lime)' : 'var(--color-electric-amber)'}`,
                }}
              >
                <div className="flex items-center gap-2 font-bold">
                  {isProcessing && <Loader2 className="h-4 w-4 animate-spin text-[#FF8A3D]" />}
                  {jobStatus === 'completed' && <CheckCircle2 className="h-4 w-4 text-[#C5F36A]" />}
                  <span style={{ color: jobStatus === 'completed' ? 'var(--color-acid-lime)' : 'var(--color-electric-amber)' }}>
                    {jobStatus === 'pending' && 'Processing Audio Conversion...'}
                    {jobStatus === 'processing' && 'Neural timbre engine converting singing vocal...'}
                    {jobStatus === 'completed' && 'Singing conversion completed!'}
                    {jobStatus === 'error' && 'Conversion failed'}
                  </span>
                </div>
                {jobError && <p className="text-[11px] text-[#FF5A5F]">{jobError}</p>}
              </div>
            )}

            <button
              type="button"
              onClick={handleConvert}
              disabled={!canConvert}
              className="vx-btn-amber w-full justify-center text-sm font-bold shadow-lg"
              style={{
                padding: '0.75rem',
                opacity: !canConvert ? 0.45 : 1,
              }}
            >
              {isProcessing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Converting Vocal...</span>
                </>
              ) : (
                <>
                  <Zap className="h-4 w-4 fill-current" />
                  <span>Convert Singing Voice</span>
                </>
              )}
            </button>
            <p className="text-[10px] text-center" style={{ color: 'var(--color-text-muted)' }}>
              VOXIRA Neural Timbre Engine • 100% Free & Unlimited Local Studio Processing
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
