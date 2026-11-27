import React, { useMemo, useRef, useState } from 'react';
import {
  ClipboardPaste,
  FileUp,
  Loader2,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Trash2,
  Volume2,
  Zap,
  AudioLines,
  ChevronDown,
} from 'lucide-react';
import {
  MAX_TEXT_LENGTH,
  countWords,
  estimateSpeechDurationSeconds,
  formatDuration,
  splitTextPreviewChunks,
  validateTtsInput,
} from '../lib/textMetrics.js';
import { enhanceText, extractDocumentText } from '../lib/api.js';
import AudioPlayer from './AudioPlayer.jsx';

const ENHANCEMENT_MODES = [
  'Original Text',
  'Natural Conversation',
  'Professional Narration',
  'Storytelling',
  'Educational Explanation',
  'News Reading',
  'Podcast Script',
];

/* ── Control panel row ───────────────────────────────────── */
function ControlRow({ label, children }) {
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
      <label className="vx-section-label shrink-0">{label}</label>
      <div className="flex-1 sm:max-w-[260px]">{children}</div>
    </div>
  );
}

/* ── Processing state card ───────────────────────────────── */
function ProcessingState({ job, onStop }) {
  const statusLabel = {
    queued: 'Queued',
    processing: 'Processing',
    completed: 'Completed',
    error: 'Failed',
    cancelled: 'Cancelled',
  }[job?.status] || job?.status;

  const isActive = job?.status === 'queued' || job?.status === 'processing';

  return (
    <div
      className="vx-card p-5"
      style={isActive ? { borderColor: 'var(--color-accent)', boxShadow: '0 0 0 3px var(--color-accent-glow)' } : {}}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {isActive ? (
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl"
              style={{ background: 'var(--color-accent-glow)' }}
            >
              <Loader2
                className="h-5 w-5 animate-spin"
                style={{ color: 'var(--color-accent)' }}
                aria-hidden="true"
              />
            </div>
          ) : (
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl"
              style={{
                background: job?.status === 'completed' ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.10)',
                color: job?.status === 'completed' ? 'var(--color-success)' : 'var(--color-danger)',
              }}
            >
              <AudioLines className="h-5 w-5" aria-hidden="true" />
            </div>
          )}
          <div>
            <div className="text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
              {isActive ? 'AI Synthesis Running…' : `Generation ${statusLabel}`}
            </div>
            <div className="mt-0.5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
              {isActive ? 'Please wait while your audio is being created' : ''}
              {job?.status === 'error' && (job.error || 'Generation failed')}
            </div>
          </div>
        </div>
        {isActive && (
          <button
            type="button"
            onClick={onStop}
            className="vx-btn-secondary shrink-0 text-xs"
            style={{ color: 'var(--color-danger)', borderColor: 'var(--color-danger)' }}
          >
            <Square className="h-3.5 w-3.5" aria-hidden="true" />
            Cancel
          </button>
        )}
      </div>
    </div>
  );
}

export default function WorkspaceView({
  text,
  onChangeText,
  voices,
  capabilities,
  selectedEngine,
  onChangeEngine,
  selectedVoiceId,
  onChangeVoiceId,
  selectedLanguage,
  onChangeLanguage,
  speed,
  onChangeSpeed,
  paragraphPause,
  onChangeParagraphPause,
  audioFormat,
  onChangeAudioFormat,
  mp3Quality,
  onChangeMp3Quality,
  enhancementMode,
  onChangeEnhancementMode,
  ollamaStatus,
  activeJob,
  onGenerate,
  onStopGeneration,
  currentTrack,
  workspaceError,
  onClearError,
}) {
  const fileInputRef = useRef(null);

  const [originalBeforeEnhance, setOriginalBeforeEnhance] = useState(null);
  const [enhancing, setEnhancing]       = useState(false);
  const [enhanceNotice, setEnhanceNotice] = useState(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [localError, setLocalError]     = useState(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const engineVoices = useMemo(() => {
    const byEngine = voices.filter((v) => v.engine === selectedEngine);
    if (!selectedLanguage || selectedLanguage === 'auto') return byEngine;
    const byLang = byEngine.filter((v) => v.language_code === selectedLanguage);
    return byLang.length > 0 ? byLang : byEngine;
  }, [voices, selectedEngine, selectedLanguage]);

  const availableLanguages = useMemo(() => {
    const map = new Map();
    for (const v of voices) {
      if (!map.has(v.language_code)) map.set(v.language_code, v.language);
    }
    return Array.from(map.entries())
      .map(([code, label]) => ({ code, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [voices]);

  const handleLanguageChange = (langCode) => {
    onChangeLanguage(langCode);
    if (langCode === 'auto') return;
    const currentMatches = voices.filter(
      (v) => v.engine === selectedEngine && v.language_code === langCode
    );
    if (currentMatches.length > 0) {
      if (!currentMatches.some((v) => v.id === selectedVoiceId)) {
        onChangeVoiceId(currentMatches[0].id);
      }
      return;
    }
    const anyMatches = voices.filter((v) => v.language_code === langCode);
    if (anyMatches.length > 0) {
      onChangeEngine(anyMatches[0].engine);
      onChangeVoiceId(anyMatches[0].id);
    }
  };

  const wordCount  = countWords(text);
  const charCount  = text.length;
  const estSeconds = estimateSpeechDurationSeconds(text, speed);
  const validation = validateTtsInput(text);

  const selectedVoice = voices.find((v) => v.id === selectedVoiceId);
  const engines = [...new Set(voices.map((v) => v.engine))];
  const isGenerating = activeJob?.status === 'queued' || activeJob?.status === 'processing';

  const handleGenerate = () => {
    setLocalError(null);
    if (!validation.valid) { setLocalError(validation.error); return; }
    onGenerate({
      text,
      engine: selectedEngine,
      voice_id: selectedVoiceId,
      language: selectedLanguage,
      speed,
      paragraph_pause: paragraphPause,
      audio_format: audioFormat,
      mp3_quality: audioFormat === 'mp3' ? mp3Quality : undefined,
      enhancement_mode: enhancementMode,
    });
  };

  const handleEnhance = async () => {
    if (enhancementMode === 'Original Text') return;
    setEnhancing(true);
    setEnhanceNotice(null);
    try {
      setOriginalBeforeEnhance(text);
      const res = await enhanceText(text, enhancementMode);
      onChangeText(res.enhanced_text || text);
      setEnhanceNotice(`Enhanced using ${enhancementMode}`);
    } catch (err) {
      setLocalError(err?.message || 'Enhancement failed.');
      setOriginalBeforeEnhance(null);
    } finally {
      setEnhancing(false);
    }
  };

  const handleRevertEnhance = () => {
    if (originalBeforeEnhance !== null) {
      onChangeText(originalBeforeEnhance);
      setOriginalBeforeEnhance(null);
      setEnhanceNotice(null);
    }
  };

  const handlePaste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      onChangeText(t.slice(0, MAX_TEXT_LENGTH));
    } catch {
      setLocalError('Could not access clipboard.');
    }
  };

  const handleUploadDoc = async (file) => {
    if (!file) return;
    setUploadingDoc(true);
    setLocalError(null);
    try {
      const res = await extractDocumentText(file);
      onChangeText((res.text || '').slice(0, MAX_TEXT_LENGTH));
    } catch (err) {
      setLocalError(err?.message || 'Could not extract document text.');
    } finally {
      setUploadingDoc(false);
    }
  };

  const displayError = workspaceError || localError;

  return (
    <div className="space-y-6 vx-animate-appear">
      {/* Header */}
      <div>
        <div className="vx-section-label mb-1">AI Studios</div>
        <h1 className="font-display text-2xl font-bold" style={{ color: 'var(--color-text-primary)' }}>
          Text-to-Speech{' '}
          <span className="vx-gradient-text">Studio</span>
        </h1>
        <p className="mt-1 text-sm" style={{ color: 'var(--color-text-secondary)' }}>
          Professional speech synthesis powered by local open-source AI models
        </p>
      </div>

      {/* Error */}
      {displayError && (
        <div
          className="flex items-start justify-between gap-3 rounded-xl px-4 py-3 text-sm"
          role="alert"
          style={{
            background: 'rgba(239,68,68,0.08)',
            border: '1px solid rgba(239,68,68,0.3)',
            color: 'var(--color-danger)',
          }}
        >
          <span>{displayError}</span>
          <button
            type="button"
            onClick={() => { onClearError?.(); setLocalError(null); }}
            className="shrink-0 text-xs underline opacity-70 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        {/* Left: Text editor + controls */}
        <div className="space-y-5 xl:col-span-3">
          {/* Text editor */}
          <div className="vx-card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                Script Editor
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePaste}
                  className="vx-btn-ghost text-xs"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" aria-hidden="true" />
                  Paste
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingDoc}
                  className="vx-btn-ghost text-xs"
                >
                  {uploadingDoc ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Import
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.pdf,.docx,.md"
                  className="hidden"
                  aria-hidden="true"
                  onChange={(e) => { handleUploadDoc(e.target.files?.[0]); e.target.value = ''; }}
                />
                {text && (
                  <button
                    type="button"
                    onClick={() => { onChangeText(''); setOriginalBeforeEnhance(null); setEnhanceNotice(null); }}
                    className="vx-btn-ghost text-xs"
                    style={{ color: 'var(--color-danger)' }}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Clear
                  </button>
                )}
              </div>
            </div>

            <textarea
              value={text}
              onChange={(e) => onChangeText(e.target.value.slice(0, MAX_TEXT_LENGTH))}
              placeholder="Enter your script here… VOXIRA will synthesize it using the selected AI voice."
              rows={8}
              aria-label="Text to synthesize"
              className="vx-textarea"
              style={{ minHeight: 180 }}
            />

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--color-text-muted)' }}>
              <span>{wordCount} words · {charCount.toLocaleString()} / {MAX_TEXT_LENGTH.toLocaleString()} chars</span>
              {estSeconds > 0 && (
                <span>Est. duration: ~{formatDuration(estSeconds)}</span>
              )}
            </div>

            {/* Enhancement */}
            <div className="mt-3 flex flex-wrap items-center gap-2" style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.75rem' }}>
              <select
                value={enhancementMode}
                onChange={(e) => onChangeEnhancementMode(e.target.value)}
                className="vx-select text-xs"
                style={{ padding: '0.3rem 2rem 0.3rem 0.6rem', fontSize: '0.75rem' }}
                aria-label="Enhancement mode"
              >
                {ENHANCEMENT_MODES.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>

              {enhancementMode !== 'Original Text' && (
                <button
                  type="button"
                  onClick={handleEnhance}
                  disabled={enhancing || !ollamaStatus?.available}
                  className="vx-btn-secondary text-xs"
                  style={{ padding: '0.3rem 0.75rem' }}
                  title={!ollamaStatus?.available ? 'Ollama LLM not connected' : ''}
                >
                  {enhancing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  Enhance
                </button>
              )}
              {originalBeforeEnhance !== null && (
                <button
                  type="button"
                  onClick={handleRevertEnhance}
                  className="vx-btn-ghost text-xs"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Revert
                </button>
              )}
              {enhanceNotice && (
                <span className="text-xs" style={{ color: 'var(--color-success)' }}>
                  ✓ {enhanceNotice}
                </span>
              )}
            </div>
          </div>

          {/* Voice & engine controls */}
          <div className="vx-card p-5 space-y-4">
            <h2 className="font-display text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
              Voice Configuration
            </h2>

            {engines.length > 1 && (
              <ControlRow label="Engine">
                <div className="flex gap-2 flex-wrap">
                  {engines.map((eng) => (
                    <button
                      key={eng}
                      type="button"
                      onClick={() => {
                        onChangeEngine(eng);
                        const match =
                          voices.find(
                            (v) => v.engine === eng && v.language_code === selectedLanguage
                          ) || voices.find((v) => v.engine === eng);
                        if (match) onChangeVoiceId(match.id);
                      }}
                      className="rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-150"
                      style={
                        selectedEngine === eng
                          ? {
                              background: 'var(--color-accent-glow)',
                              color: 'var(--color-accent)',
                              border: '1px solid var(--glass-border)',
                            }
                          : {
                              background: 'var(--color-surface-2)',
                              color: 'var(--color-text-secondary)',
                              border: '1px solid var(--color-border)',
                            }
                      }
                    >
                      {eng === 'kokoro'
                        ? 'Kokoro-82M'
                        : eng === 'piper'
                        ? 'Piper TTS'
                        : eng === 'edge'
                        ? 'Neural Edge'
                        : eng}
                    </button>
                  ))}
                </div>
              </ControlRow>
            )}

            <ControlRow label="Language">
              <select
                value={selectedLanguage}
                onChange={(e) => handleLanguageChange(e.target.value)}
                className="vx-select w-full text-sm"
                aria-label="Select language"
              >
                <option value="auto">Auto-detect</option>
                {availableLanguages.map(({ code, label }) => (
                  <option key={code} value={code}>{label}</option>
                ))}
              </select>
            </ControlRow>

            <ControlRow label="Voice">
              <select
                value={selectedVoiceId}
                onChange={(e) => onChangeVoiceId(e.target.value)}
                className="vx-select w-full text-sm"
                aria-label="Select voice"
              >
                {engineVoices.length === 0 ? (
                  <option value="">No voices installed — download models in Settings</option>
                ) : (
                  engineVoices.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.language}{v.gender ? ` · ${v.gender}` : ''})
                    </option>
                  ))
                )}
              </select>
            </ControlRow>

            {/* Advanced */}
            <button
              type="button"
              onClick={() => setShowAdvanced((s) => !s)}
              className="vx-btn-ghost text-xs w-full justify-between"
              style={{ borderTop: '1px solid var(--color-border)', paddingTop: '0.75rem', marginTop: '0.5rem' }}
            >
              <span>Advanced settings</span>
              <ChevronDown
                className="h-3.5 w-3.5 transition-transform"
                style={{ transform: showAdvanced ? 'rotate(180deg)' : '' }}
                aria-hidden="true"
              />
            </button>

            {showAdvanced && (
              <div className="space-y-4 vx-animate-appear">
                <ControlRow label={`Speed — ${speed.toFixed(2)}x`}>
                  <input
                    type="range"
                    min={0.5}
                    max={2}
                    step={0.05}
                    value={speed}
                    onChange={(e) => onChangeSpeed(Number(e.target.value))}
                    className="studio-range h-1 w-full"
                    aria-label="Speech speed"
                  />
                </ControlRow>

                <ControlRow label={`Paragraph pause — ${paragraphPause.toFixed(1)}s`}>
                  <input
                    type="range"
                    min={0}
                    max={2}
                    step={0.1}
                    value={paragraphPause}
                    onChange={(e) => onChangeParagraphPause(Number(e.target.value))}
                    className="studio-range h-1 w-full"
                    aria-label="Paragraph pause duration"
                  />
                </ControlRow>

                <ControlRow label="Format">
                  <div className="flex gap-2">
                    {['wav', 'mp3'].map((fmt) => (
                      <button
                        key={fmt}
                        type="button"
                        onClick={() => onChangeAudioFormat(fmt)}
                        className="rounded-lg px-3 py-1.5 text-xs font-medium uppercase transition-all duration-150"
                        style={
                          audioFormat === fmt
                            ? {
                                background: 'var(--color-accent-glow)',
                                color: 'var(--color-accent)',
                                border: '1px solid var(--glass-border)',
                              }
                            : {
                                background: 'var(--color-surface-2)',
                                color: 'var(--color-text-secondary)',
                                border: '1px solid var(--color-border)',
                              }
                        }
                      >
                        {fmt}
                      </button>
                    ))}
                  </div>
                </ControlRow>

                {audioFormat === 'mp3' && (
                  <ControlRow label="MP3 Quality">
                    <select
                      value={mp3Quality}
                      onChange={(e) => onChangeMp3Quality(e.target.value)}
                      className="vx-select w-full text-sm"
                      aria-label="MP3 quality"
                    >
                      <option value="high">High (192 kbps)</option>
                      <option value="medium">Medium (128 kbps)</option>
                      <option value="low">Low (64 kbps)</option>
                    </select>
                  </ControlRow>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Player + generate */}
        <div className="space-y-5 xl:col-span-2">
          {/* Generate button */}
          <div className="vx-card p-5">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <div className="font-display text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                  Synthesis Ready
                </div>
                <div className="mt-0.5 text-xs" style={{ color: 'var(--color-text-muted)' }}>
                  {selectedVoice?.name || 'No voice selected'} · {selectedEngine}
                </div>
              </div>
              {validation.valid ? (
                <span className="vx-badge vx-badge-success">
                  <span className="vx-dot vx-dot-success mr-1" />
                  Ready
                </span>
              ) : (
                <span className="vx-badge vx-badge-warning">
                  <span className="vx-dot vx-dot-warning mr-1" />
                  Check input
                </span>
              )}
            </div>

            {!isGenerating ? (
              <button
                type="button"
                onClick={handleGenerate}
                disabled={!validation.valid || voices.length === 0}
                className="vx-btn-primary w-full justify-center"
                style={{ opacity: (!validation.valid || voices.length === 0) ? 0.5 : 1 }}
              >
                <Zap className="h-4 w-4" aria-hidden="true" />
                Generate Speech
              </button>
            ) : (
              <button
                type="button"
                onClick={onStopGeneration}
                className="vx-btn-secondary w-full justify-center"
                style={{ color: 'var(--color-danger)', borderColor: 'var(--color-danger)' }}
              >
                <Square className="h-4 w-4" aria-hidden="true" />
                Cancel Generation
              </button>
            )}

            {!validation.valid && (
              <p className="mt-2 text-xs" style={{ color: 'var(--color-warning)' }}>
                {validation.error}
              </p>
            )}
          </div>

          {/* Processing state */}
          {activeJob && (
            <ProcessingState job={activeJob} onStop={onStopGeneration} />
          )}

          {/* Audio player */}
          <AudioPlayer track={currentTrack} />
        </div>
      </div>
    </div>
  );
}
