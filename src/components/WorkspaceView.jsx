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
  Tags,
  Wand2,
  Brain,
  Download,
} from 'lucide-react';
import {
  MAX_TEXT_LENGTH,
  countWords,
  estimateSpeechDurationSeconds,
  formatDuration,
  splitTextPreviewChunks,
  validateTtsInput,
} from '../lib/textMetrics.js';
import { captionsDownloadUrl, enhanceText, extractDocumentText, writeScript } from '../lib/api.js';
import AudioPlayer from './AudioPlayer.jsx';
import TagPalette from './TagPalette.jsx';
import { DELIVERY_OPTIONS, Field, LlmControls, ReasoningPanel, Segmented, Toggle, VoiceSelect } from './ui.jsx';

const ENHANCEMENT_MODES = [
  'Original Text',
  'Natural Conversation',
  'Professional Narration',
  'Storytelling',
  'Educational Explanation',
  'News Reading',
  'Podcast Script',
  'Expressive Voice Direction',
];

const SCRIPT_FORMATS = [
  ['narration', 'Narration'],
  ['podcast', 'Podcast'],
  ['story', 'Story'],
  ['ad', 'Advert'],
  ['explainer', 'Explainer'],
  ['lyrics', 'Song lyrics'],
];

// VOXIRA Studio speaks 470+ languages with any voice; these are the best-supported ones.
const COMMON_LANGUAGES = [
  'en-US', 'en-GB', 'hi-IN', 'ta-IN', 'te-IN', 'ml-IN', 'kn-IN', 'bn-IN', 'es-ES', 'fr-FR',
  'de-DE', 'it-IT', 'pt-BR', 'nl-NL', 'pl-PL', 'ru-RU', 'ar-SA', 'he-IL', 'ja-JP', 'ko-KR', 'zh-CN',
];

const languageNames = (() => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' });
  } catch {
    return null;
  }
})();

function languageLabel(code) {
  if (!code || code === 'auto') return 'Multilingual';
  try {
    return languageNames?.of(code) || code;
  } catch {
    return code;
  }
}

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
  models = [],
  selectedModel,
  onChangeModel,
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
  llmAvailable,
  activeJob,
  onGenerate,
  onStopGeneration,
  currentTrack,
  workspaceError,
  onClearError,
  ttsOptions,
  onChangeTtsOptions,
  llmModels = [],
  llmOptions,
  onChangeLlmOptions,
  initialBrief = '',
}) {
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);
  const [showTags, setShowTags] = useState(false);
  // A brief handed over from the dashboard prompt opens the AI writer prefilled.
  const [showWriter, setShowWriter] = useState(!!initialBrief);
  const [brief, setBrief] = useState(initialBrief);
  const [scriptFormat, setScriptFormat] = useState('narration');
  const [scriptWords, setScriptWords] = useState(200);
  const [expressiveScript, setExpressiveScript] = useState(false);
  const [webSearch, setWebSearch] = useState(false);
  const [writing, setWriting] = useState(false);
  const [aiReasoning, setAiReasoning] = useState(null);
  const setTts = (patch) => onChangeTtsOptions({ ...ttsOptions, ...patch });
  const setLlm = (patch) => onChangeLlmOptions({ ...llmOptions, ...patch });

  const [originalBeforeEnhance, setOriginalBeforeEnhance] = useState(null);
  const [enhancing, setEnhancing]       = useState(false);
  const [enhanceNotice, setEnhanceNotice] = useState(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [localError, setLocalError]     = useState(null);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Any VOXIRA voice can speak any supported language; the picker lists voices
  // native to the chosen language first.
  const availableLanguages = useMemo(() => {
    const codes = new Set(COMMON_LANGUAGES);
    for (const v of voices) {
      if (v.language_code && v.language_code !== 'auto') codes.add(v.language_code);
    }
    return Array.from(codes)
      .map((code) => ({ code, label: languageLabel(code) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [voices]);

  const wordCount  = countWords(text);
  const charCount  = text.length;
  const estSeconds = estimateSpeechDurationSeconds(text, speed);
  const validation = validateTtsInput(text);

  const selectedVoice = voices.find((v) => v.id === selectedVoiceId);
  const selectedModelInfo = models.find((m) => m.id === selectedModel);
  const isGenerating = activeJob?.status === 'queued' || activeJob?.status === 'processing';
  const isTts2 = selectedModel === 'inworld-tts-2';

  const handleGenerate = () => {
    setLocalError(null);
    if (!validation.valid) { setLocalError(validation.error); return; }
    onGenerate({
      text,
      model: selectedModel,
      voice_id: selectedVoiceId,
      language_code: selectedLanguage,
      speed,
      paragraph_pause: paragraphPause,
      audio_format: audioFormat,
      mp3_quality: audioFormat === 'mp3' ? mp3Quality : undefined,
      enhancement_mode: enhancementMode,
      delivery_mode: isTts2 ? ttsOptions.deliveryMode : undefined,
      reasoning: isTts2 && ttsOptions.reasoning,
      reasoning_context: isTts2 && ttsOptions.reasoning ? ttsOptions.reasoningContext : undefined,
      captions: ttsOptions.captions,
      enhance_audio: ttsOptions.denoise,
      text_normalization: ttsOptions.normalization,
    });
  };

  const handleWriteScript = async () => {
    if (!brief.trim()) return;
    setWriting(true);
    setLocalError(null);
    setAiReasoning(null);
    try {
      const res = await writeScript({
        brief,
        format: scriptFormat,
        length_words: scriptWords,
        language: selectedLanguage,
        expressive: expressiveScript,
        web_search: webSearch,
        model: llmOptions.model,
        reasoning_effort: llmOptions.reasoningEffort,
      });
      setOriginalBeforeEnhance(text);
      onChangeText((res.script || '').slice(0, MAX_TEXT_LENGTH));
      setAiReasoning(res.reasoning ? { text: res.reasoning, usage: res.usage } : null);
      setEnhanceNotice(`Written by ${res.model_used || 'VOXIRA AI'}`);
    } catch (err) {
      setLocalError(err?.message || 'AI writing failed.');
    } finally {
      setWriting(false);
    }
  };

  const handleEnhance = async () => {
    if (enhancementMode === 'Original Text') return;
    setEnhancing(true);
    setEnhanceNotice(null);
    try {
      setOriginalBeforeEnhance(text);
      setAiReasoning(null);
      const res = await enhanceText(text, enhancementMode, { model: llmOptions.model, reasoning_effort: llmOptions.reasoningEffort });
      onChangeText(res.enhanced_text || text);
      setAiReasoning(res.reasoning ? { text: res.reasoning, usage: res.usage } : null);
      setEnhanceNotice(`${enhancementMode} · ${res.model_used || 'VOXIRA AI'}`);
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
          VOXIRA AI voices with reasoning, delivery direction, emotion tags and captions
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
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowWriter((v) => !v)}
                  className="vx-btn-ghost text-xs"
                  style={showWriter ? { color: 'var(--color-accent)' } : {}}
                  disabled={!llmAvailable}
                >
                  <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Write with AI
                </button>
                <button
                  type="button"
                  onClick={() => setShowTags((v) => !v)}
                  className="vx-btn-ghost text-xs"
                  style={showTags ? { color: 'var(--color-accent)' } : {}}
                >
                  <Tags className="h-3.5 w-3.5" aria-hidden="true" />
                  Tags
                </button>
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

            {showWriter && (
              <div className="mb-3 space-y-3 rounded-xl p-3 vx-animate-appear" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}>
                <textarea
                  value={brief}
                  onChange={(e) => setBrief(e.target.value.slice(0, 4000))}
                  rows={2}
                  placeholder="What should the script be about? e.g. A 30-second warm welcome for our yoga studio's new members"
                  className="vx-textarea text-sm"
                  aria-label="Script brief"
                />
                <div className="grid gap-2 sm:grid-cols-3">
                  <select value={scriptFormat} onChange={(e) => setScriptFormat(e.target.value)} className="vx-select text-xs" aria-label="Script format">
                    {SCRIPT_FORMATS.map(([v, l]) => (
                      <option key={v} value={v}>{l}</option>
                    ))}
                  </select>
                  <select value={scriptWords} onChange={(e) => setScriptWords(Number(e.target.value))} className="vx-select text-xs" aria-label="Script length">
                    {[60, 120, 200, 400, 800, 1500].map((n) => (
                      <option key={n} value={n}>~{n} words</option>
                    ))}
                  </select>
                  <button type="button" onClick={handleWriteScript} disabled={writing || !brief.trim()} className="vx-btn-primary justify-center text-xs">
                    {writing ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    {writing ? 'Writing…' : 'Write script'}
                  </button>
                </div>
                <LlmControls
                  models={llmModels}
                  model={llmOptions.model}
                  onChangeModel={(model) => setLlm({ model })}
                  effort={llmOptions.reasoningEffort}
                  onChangeEffort={(reasoningEffort) => setLlm({ reasoningEffort })}
                />
                <div className="flex flex-wrap gap-x-6 gap-y-2">
                  <Toggle checked={expressiveScript} onChange={setExpressiveScript} label="Add emotion tags" description="Writes delivery tags like [whisper] into the script" />
                  <Toggle checked={webSearch} onChange={setWebSearch} label="Search the web" description="Ground facts in fresh web results" />
                </div>
              </div>
            )}

            {showTags && (
              <div className="mb-3 vx-animate-appear">
                <TagPalette textareaRef={textareaRef} value={text} onChange={onChangeText} flash={!isTts2} />
              </div>
            )}

            <textarea
              ref={textareaRef}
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
                  disabled={enhancing || !llmAvailable}
                  className="vx-btn-secondary text-xs"
                  style={{ padding: '0.3rem 0.75rem' }}
                  title={!llmAvailable ? 'The VOXIRA AI engine is not configured yet' : ''}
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
            {enhancementMode !== 'Original Text' && !showWriter && (
              <div className="mt-2">
                <LlmControls
                  models={llmModels}
                  model={llmOptions.model}
                  onChangeModel={(model) => setLlm({ model })}
                  effort={llmOptions.reasoningEffort}
                  onChangeEffort={(reasoningEffort) => setLlm({ reasoningEffort })}
                />
              </div>
            )}
            {aiReasoning && (
              <div className="mt-2">
                <ReasoningPanel reasoning={aiReasoning.text} usage={aiReasoning.usage} />
              </div>
            )}
          </div>

          {/* Voice & model controls */}
          <div className="vx-card p-5 space-y-4">
            <h2 className="font-display text-sm font-semibold" style={{ color: 'var(--color-text-primary)' }}>
              Voice Configuration
            </h2>

            {models.length > 0 && (
              <ControlRow label="Model">
                <div className="flex gap-2 flex-wrap">
                  {models.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChangeModel(m.id)}
                      title={m.description}
                      className="rounded-lg px-3 py-1.5 text-xs font-medium transition-all duration-150"
                      style={
                        selectedModel === m.id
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
                      {m.name}
                    </button>
                  ))}
                </div>
              </ControlRow>
            )}

            <ControlRow label="Language">
              <select
                value={selectedLanguage}
                onChange={(e) => onChangeLanguage(e.target.value)}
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
              <VoiceSelect
                voices={voices}
                value={selectedVoiceId}
                onChange={onChangeVoiceId}
                preferLanguage={selectedLanguage}
                emptyLabel="No voices — the VOXIRA AI engine is not configured"
              />
            </ControlRow>

            <ControlRow label="Delivery">
              <Segmented
                value={ttsOptions.deliveryMode}
                onChange={(deliveryMode) => setTts({ deliveryMode })}
                options={DELIVERY_OPTIONS}
                disabled={!isTts2}
                ariaLabel="Delivery mode"
              />
            </ControlRow>

            <div className="space-y-3 rounded-xl p-3" style={{ background: 'var(--color-surface-2)', border: '1px solid var(--color-border)' }}>
              <Toggle
                checked={isTts2 && ttsOptions.reasoning}
                onChange={(reasoning) => setTts({ reasoning })}
                disabled={!isTts2}
                label={
                  <span className="inline-flex items-center gap-1.5">
                    <Brain className="h-3.5 w-3.5" aria-hidden="true" /> Reasoning
                  </span>
                }
                description={
                  isTts2
                    ? 'VOXIRA reads your text first and writes its own delivery direction (e.g. "say it with quiet relief"). Your own [tags] still win.'
                    : 'Available on VOXIRA Studio only.'
                }
              />
              {isTts2 && ttsOptions.reasoning && (
                <Field label="Scene / character" hint={`${(ttsOptions.reasoningContext || '').length}/600`}>
                  <textarea
                    value={ttsOptions.reasoningContext || ''}
                    onChange={(e) => setTts({ reasoningContext: e.target.value.slice(0, 600) })}
                    rows={2}
                    placeholder="Optional: e.g. Narrator of a cosy bedtime story for children"
                    className="vx-textarea text-sm"
                  />
                </Field>
              )}
              <Toggle
                checked={ttsOptions.captions}
                onChange={(captions) => setTts({ captions })}
                label="Captions"
                description="Word timings for live captions and SRT / VTT subtitle downloads"
              />
            </div>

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
                    max={1.5}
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

                <ControlRow label="Number reading">
                  <select
                    value={ttsOptions.normalization}
                    onChange={(e) => setTts({ normalization: e.target.value })}
                    className="vx-select w-full text-sm"
                    aria-label="Text normalization"
                  >
                    <option value="auto">Auto</option>
                    <option value="on">Expand numbers, dates &amp; abbreviations</option>
                    <option value="off">Read exactly as written (faster)</option>
                  </select>
                </ControlRow>

                <Toggle
                  checked={ttsOptions.denoise}
                  onChange={(denoise) => setTts({ denoise })}
                  label="Denoise output"
                  description="Clean background noise and artifacts from the generated audio"
                />

                {audioFormat === 'mp3' && (
                  <ControlRow label="MP3 Quality">
                    <select
                      value={mp3Quality}
                      onChange={(e) => onChangeMp3Quality(e.target.value)}
                      className="vx-select w-full text-sm"
                      aria-label="MP3 quality"
                    >
                      <option value="high">High quality</option>
                      <option value="standard">Standard (smaller file)</option>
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
                  {selectedVoice?.name || 'No voice selected'} · {selectedModelInfo?.name || selectedModel}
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

          {currentTrack?.reasoning_instructions?.length > 0 && (
            <div className="vx-card p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--color-text-primary)' }}>
                <Brain className="h-3.5 w-3.5" aria-hidden="true" /> Delivery chosen by VOXIRA Reasoning
              </div>
              <ul className="space-y-1">
                {currentTrack.reasoning_instructions.map((r) => (
                  <li key={r} className="font-mono text-[11px]" style={{ color: 'var(--color-text-secondary)' }}>
                    [{r}]
                  </li>
                ))}
              </ul>
              <p className="text-[11px]" style={{ color: 'var(--color-text-muted)' }}>
                Like it? Paste the tag at the start of your script to keep this delivery.
              </p>
            </div>
          )}

          {currentTrack?.has_captions && (
            <div className="vx-card flex flex-wrap items-center gap-2 p-4 text-xs">
              <span className="font-semibold" style={{ color: 'var(--color-text-primary)' }}>Subtitles</span>
              {['srt', 'vtt'].map((f) => (
                <a key={f} href={captionsDownloadUrl(currentTrack.id, f)} className="vx-btn-secondary text-xs" style={{ padding: '0.3rem 0.7rem' }}>
                  <Download className="h-3.5 w-3.5" aria-hidden="true" /> .{f}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
