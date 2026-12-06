/**
 * Inworld AI REST client — the single AI provider for VOXIRA.
 *
 *   Text-to-speech         POST /tts/v1/voice (steering, reasoning, timestamps, scripts)
 *   Speech-to-text         POST /stt/v1/transcribe
 *   Voice catalogue        GET  /voices/v1/voices
 *   Instant voice cloning  POST /voices/v1/voices:clone, DELETE /voices/v1/voices/{id}
 *   Voice design           POST /voices/v1/voices:design, POST /voices/v1/voices/{id}:publish
 *   LLMs                   POST /v1/chat/completions, GET /llm/v1alpha/models
 *   Realtime sessions      POST /v1/sessionTokens/token:generate, GET /v1/realtime/ice-servers
 *
 * Docs: https://docs.inworld.ai/api-reference
 */
import { config, INWORLD_TTS_MODELS } from './config.js';
import { decodeWav } from './audio.js';

export const TTS_SAMPLE_RATE = 24_000;
const TIMEOUT_MS = 60_000;
const VOICE_CACHE_TTL_MS = 5 * 60_000;

export class InworldError extends Error {
  constructor(message: string, public status = 502) {
    super(message);
  }
}

export const isConfigured = () => Boolean(config.inworldApiKey);

async function request<T = any>(method: string, path: string, body?: unknown, query?: Record<string, string>): Promise<T> {
  if (!config.inworldApiKey) {
    throw new InworldError('The VOXIRA AI engine is not configured yet. Add the AI API key to the server environment.', 503);
  }
  const url = new URL(config.inworldBaseUrl + path);
  for (const [k, v] of Object.entries(query ?? {})) url.searchParams.set(k, v);

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        // The portal's "Copy key" value is already base64(key:secret): send it as-is.
        Authorization: `Basic ${config.inworldApiKey}`,
        'Content-Type': 'application/json',
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err: any) {
    throw new InworldError(`Could not reach the VOXIRA AI engine: ${err?.cause?.code || err?.message || err}`, 503);
  }

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { message: text };
  }
  if (!res.ok) {
    let message: string = data?.message || data?.error?.message || text || res.statusText;
    if (res.status === 401 || res.status === 403) message = `The AI API key was rejected (${res.status}): ${message}`;
    if (res.status === 429) message = 'The AI engine is busy (rate limit reached). Please wait a moment and try again.';
    console.warn(`Inworld ${method} ${path} -> ${res.status}: ${message}`);
    throw new InworldError(String(message).slice(0, 300), res.status);
  }
  return data as T;
}

// ---------------------------------------------------------------------------
// Voices
// ---------------------------------------------------------------------------

export interface Voice {
  id: string;
  name: string;
  gender: string;
  language: string;
  language_code: string;
  style: string;
  description: string;
  tags: string[];
  source: string;
  is_custom: boolean;
  engine: 'inworld';
  engine_name: 'VOXIRA';
}

function normalizeVoice(raw: any): Voice {
  const source = raw.source || 'SYSTEM';
  const languageCode = raw.languageCode || String(raw.langCode || '').replace('_', '-') || 'auto';
  const gender = String(raw.gender || '').trim();
  const tags: string[] = raw.tags || [];
  return {
    id: raw.voiceId,
    name: raw.displayName || raw.voiceId,
    gender: gender ? gender[0].toUpperCase() + gender.slice(1).toLowerCase() : '',
    language: languageCode,
    language_code: languageCode,
    style: raw.description || tags.slice(0, 3).join(', ') || 'VOXIRA voice',
    description: raw.description || '',
    tags,
    source,
    is_custom: ['IVC', 'TVD', 'PVC'].includes(source),
    engine: 'inworld',
    engine_name: 'VOXIRA',
  };
}

let voiceCache: { at: number; voices: Voice[] } = { at: 0, voices: [] };

export function invalidateVoiceCache() {
  voiceCache = { at: 0, voices: [] };
}

/** Inworld system voices plus this workspace's custom (cloned) voices. */
export async function listVoices(forceRefresh = false): Promise<Voice[]> {
  if (!forceRefresh && voiceCache.voices.length && Date.now() - voiceCache.at < VOICE_CACHE_TTL_MS) {
    return voiceCache.voices;
  }
  const voices: Voice[] = [];
  let pageToken = '';
  for (let page = 0; page < 20; page += 1) {
    const query: Record<string, string> = { pageSize: '500' };
    if (pageToken) query.pageToken = pageToken;
    const data = await request<any>('GET', '/voices/v1/voices', undefined, query);
    for (const v of data.voices ?? []) if (v.voiceId) voices.push(normalizeVoice(v));
    pageToken = data.nextPageToken || '';
    if (!pageToken) break;
  }
  voices.sort((a, b) => Number(a.is_custom === false) - Number(b.is_custom === false) || a.name.localeCompare(b.name));
  voiceCache = { at: Date.now(), voices };
  return voices;
}

export async function findVoice(voiceId: string): Promise<Voice> {
  const hit = (await listVoices()).find((v) => v.id === voiceId);
  if (hit) return hit;
  // A just-cloned voice may not be cached yet.
  const fresh = (await listVoices(true)).find((v) => v.id === voiceId);
  if (fresh) return fresh;
  throw new InworldError(`Voice '${voiceId}' was not found. Refresh the page and pick another voice.`, 400);
}

// ---------------------------------------------------------------------------
// Text-to-speech
// ---------------------------------------------------------------------------

export const DELIVERY_MODES = ['STABLE', 'BALANCED', 'CREATIVE'] as const;
export type DeliveryMode = (typeof DELIVERY_MODES)[number];

export interface SynthesisOptions {
  text: string;
  voiceId: string;
  model?: string;
  speed?: number;
  languageCode?: string;
  /** TTS-2 only: how much the delivery may vary. */
  deliveryMode?: DeliveryMode;
  /** TTS-2 only: let Inworld write a steering instruction before synthesis. */
  reasoning?: boolean;
  /** Scene/character notes for Reasoning (max 600 chars, never spoken). */
  reasoningContext?: string;
  /** Text spoken just before this request, for continuity (not billed). */
  previousTexts?: string[];
  /** Ask for word-level timestamps (captions). */
  wordTimestamps?: boolean;
  /** 'on' | 'off' | undefined (auto) */
  textNormalization?: 'on' | 'off';
  /** Denoise the generated audio. */
  enhance?: boolean;
}

export interface Word {
  text: string;
  start: number;
  end: number;
}

export interface SynthesisResult {
  samples: Float32Array;
  sampleRate: number;
  words: Word[];
  reasoningInstruction: string | null;
}

/** Turn Inworld's wordAlignment (which includes spaces/punctuation tokens) into spoken words. */
export function alignmentToWords(info: any): Word[] {
  const a = info?.wordAlignment;
  if (!a?.words?.length) return [];
  const words: Word[] = [];
  a.words.forEach((token: string, i: number) => {
    // Markup ([sigh], <break …/>) is performed, not spoken: keep it out of captions.
    const text = String(token ?? '')
      .replace(/\[[^\]]*\]|<[^>]*>/g, '')
      .trim();
    const start = Number(a.wordStartTimeSeconds?.[i]);
    const end = Number(a.wordEndTimeSeconds?.[i]);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return;
    if (!/[\p{L}\p{N}]/u.test(text)) {
      // Attach trailing punctuation to the previous word so captions read naturally.
      if (text && words.length) words[words.length - 1].text += text;
      return;
    }
    words.push({ text, start, end });
  });
  return words;
}

function synthesisBody(opts: SynthesisOptions, model: string) {
  const isTts2 = model === 'inworld-tts-2';
  const body: Record<string, unknown> = {
    text: opts.text,
    voiceId: opts.voiceId,
    modelId: model,
    audioConfig: {
      audioEncoding: 'LINEAR16',
      sampleRateHertz: TTS_SAMPLE_RATE,
      speakingRate: Math.min(1.5, Math.max(0.5, opts.speed ?? 1)), // Inworld accepts 0.5–1.5
    },
  };
  if (opts.languageCode && opts.languageCode !== 'auto') body.language = opts.languageCode;
  if (isTts2 && opts.deliveryMode && DELIVERY_MODES.includes(opts.deliveryMode)) body.deliveryMode = opts.deliveryMode;
  if (opts.wordTimestamps) body.timestampType = 'WORD';
  if (opts.textNormalization === 'on') body.applyTextNormalization = 'ON';
  if (opts.textNormalization === 'off') body.applyTextNormalization = 'OFF';
  if (opts.enhance) body.enhanceGeneration = true;

  const context: Record<string, unknown> = {};
  const previous = (opts.previousTexts ?? []).filter(Boolean);
  if (previous.length) {
    // At most 5 previous requests, 2,000 characters combined.
    const kept: string[] = [];
    let budget = 2000;
    for (const t of previous.slice(-5).reverse()) {
      const piece = t.length > budget ? t.slice(t.length - budget) : t;
      if (!piece) break;
      kept.unshift(piece);
      budget -= piece.length;
      if (budget <= 0) break;
    }
    context.previousRequests = kept.map((text) => ({ text }));
  }
  if (isTts2 && opts.reasoning) {
    context.reasoning = 'REASONING_ON';
    if (opts.reasoningContext?.trim()) context.reasoningContext = opts.reasoningContext.trim().slice(0, 600);
  }
  if (Object.keys(context).length) body.synthesisContext = context;
  return body;
}

export async function synthesize(opts: SynthesisOptions): Promise<SynthesisResult> {
  const model = opts.model && opts.model in INWORLD_TTS_MODELS ? opts.model : config.inworldTtsModel;
  const data = await request<any>('POST', '/tts/v1/voice', synthesisBody(opts, model));
  if (!data.audioContent) throw new InworldError('No audio was produced for this text. Please try again.');
  // LINEAR16 responses include a WAV header.
  const pcm = decodeWav(Buffer.from(data.audioContent, 'base64'));
  return {
    ...pcm,
    words: opts.wordTimestamps ? alignmentToWords(data.timestampInfo) : [],
    reasoningInstruction: data.reasoningInstruction || null,
  };
}

export interface ScriptLine {
  text: string;
  voiceId: string;
  speed?: number;
  deliveryMode?: DeliveryMode;
}

/**
 * Multi-speaker script synthesis (TTS-2): one request, shared audio history, so later
 * lines react naturally to earlier ones. Returns one recording per line.
 */
export async function synthesizeScript(
  lines: ScriptLine[],
  opts: { languageCode?: string; deliveryMode?: DeliveryMode; wordTimestamps?: boolean } = {},
): Promise<Array<{ samples: Float32Array; sampleRate: number; words: Word[] }>> {
  const body: Record<string, unknown> = {
    modelId: 'inworld-tts-2',
    audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: TTS_SAMPLE_RATE },
    outputMode: 'PER_UTTERANCE',
    script: {
      utterances: lines.map((l) => {
        const voiceConfig: Record<string, unknown> = { voiceId: l.voiceId };
        if (l.speed) voiceConfig.speakingRate = Math.min(1.5, Math.max(0.5, l.speed));
        if (l.deliveryMode && DELIVERY_MODES.includes(l.deliveryMode)) voiceConfig.deliveryMode = l.deliveryMode;
        return { text: l.text, voiceConfig };
      }),
    },
  };
  if (opts.languageCode && opts.languageCode !== 'auto') body.language = opts.languageCode;
  if (opts.deliveryMode && DELIVERY_MODES.includes(opts.deliveryMode)) body.deliveryMode = opts.deliveryMode;
  if (opts.wordTimestamps) body.timestampType = 'WORD';

  const data = await request<any>('POST', '/tts/v1/voice', body);
  const utterances: any[] = data?.scriptResult?.utterances ?? [];
  if (utterances.length !== lines.length) throw new InworldError('The dialogue recording came back incomplete. Please try again.');
  return utterances
    .sort((a, b) => (a.utteranceIndex ?? 0) - (b.utteranceIndex ?? 0))
    .map((u) => ({
      ...decodeWav(Buffer.from(u.audioContent, 'base64')),
      words: opts.wordTimestamps ? alignmentToWords(u.timestampInfo) : [],
    }));
}

// ---------------------------------------------------------------------------
// Speech-to-text
// ---------------------------------------------------------------------------

/** Languages Inworld STT recognises (inworld/inworld-stt-1). */
export const STT_LANGUAGES = [
  'ar', 'yue', 'zh', 'cs', 'da', 'nl', 'en', 'fil', 'fi', 'fr', 'de', 'el', 'hi', 'hu', 'id',
  'it', 'ja', 'ko', 'mk', 'ms', 'fa', 'pl', 'pt', 'ro', 'ru', 'es', 'sv', 'th', 'tr', 'vi',
];

export interface Transcription {
  transcript: string;
  words: Word[];
  voice_profile: Record<string, Array<{ label: string; confidence: number }>> | null;
  duration_seconds: number | null;
}

export async function transcribe(
  audio: Uint8Array,
  opts: { languageCode?: string; voiceProfile?: boolean; wordTimestamps?: boolean } = {},
): Promise<Transcription> {
  const transcribeConfig: Record<string, unknown> = {
    modelId: 'inworld/inworld-stt-1',
    audioEncoding: 'AUTO_DETECT', // WAV, MP3, OGG, FLAC, M4A, MP4/WEBM video…
  };
  if (opts.languageCode && opts.languageCode !== 'auto') transcribeConfig.language = opts.languageCode;
  if (opts.wordTimestamps !== false) transcribeConfig.includeWordTimestamps = true;
  if (opts.voiceProfile) transcribeConfig.voiceProfileConfig = { enableVoiceProfile: true, topN: 3 };

  const data = await request<any>('POST', '/stt/v1/transcribe', {
    transcribeConfig,
    audioData: { content: Buffer.from(audio).toString('base64') },
  });
  const t = data?.transcription ?? {};
  const words: Word[] = (t.wordTimestamps ?? []).map((w: any) => ({
    text: String(w.word ?? ''),
    start: Number(w.startTimeMs ?? 0) / 1000,
    end: Number(w.endTimeMs ?? 0) / 1000,
  }));
  const profile = t.voiceProfile && Object.keys(t.voiceProfile).length ? t.voiceProfile : null;
  return {
    transcript: String(t.transcript ?? '').trim(),
    words,
    voice_profile: profile,
    duration_seconds: words.length ? words[words.length - 1].end : null,
  };
}

// ---------------------------------------------------------------------------
// Voice design (create a voice from a description)
// ---------------------------------------------------------------------------

export async function designVoice(opts: {
  description: string;
  previewText: string;
  languageCode?: string;
  samples?: number;
}): Promise<Array<{ voice_id: string; audio_base64: string }>> {
  const body: Record<string, unknown> = {
    designPrompt: opts.description,
    previewText: opts.previewText,
    voiceDesignConfig: { numberOfSamples: Math.min(3, Math.max(1, opts.samples ?? 3)) },
  };
  if (opts.languageCode && opts.languageCode !== 'auto') body.languageCode = opts.languageCode;
  const data = await request<any>('POST', '/voices/v1/voices:design', body);
  const previews = (data.previewVoices ?? []).filter((v: any) => v.voiceId && v.previewAudio);
  if (!previews.length) throw new InworldError('Could not design a voice from that description. Try adding more detail.', 400);
  return previews.map((v: any) => ({ voice_id: v.voiceId, audio_base64: v.previewAudio }));
}

/** Save a designed draft voice to the workspace library. */
export async function publishVoice(voiceId: string, displayName: string, description?: string): Promise<Voice> {
  const body: Record<string, unknown> = { displayName };
  if (description) body.description = description.slice(0, 500);
  const data = await request<any>('POST', `/voices/v1/voices/${encodeURIComponent(voiceId)}:publish`, body);
  invalidateVoiceCache();
  return normalizeVoice({ ...data, voiceId: data.voiceId || voiceId, source: data.source || 'TVD' });
}

// ---------------------------------------------------------------------------
// Instant voice cloning
// ---------------------------------------------------------------------------

export async function cloneVoice(opts: {
  displayName: string;
  audio: Uint8Array;
  languageCode?: string;
  transcription?: string;
  removeBackgroundNoise?: boolean;
}): Promise<Voice> {
  const sample: Record<string, string> = { audioData: Buffer.from(opts.audio).toString('base64') };
  if (opts.transcription) sample.transcription = opts.transcription;
  const body: Record<string, unknown> = {
    displayName: opts.displayName,
    voiceSamples: [sample],
    audioProcessingConfig: { removeBackgroundNoise: Boolean(opts.removeBackgroundNoise) },
  };
  if (opts.languageCode && opts.languageCode !== 'auto') body.languageCode = opts.languageCode;

  const data = await request<any>('POST', '/voices/v1/voices:clone', body);
  if (!data.voice?.voiceId) {
    const errors = (data.audioSamplesValidated ?? []).flatMap((s: any) => s.errors ?? []);
    throw new InworldError(
      `Could not clone this sample${errors.length ? `: ${errors[0]}` : '. Try a clearer 10–30 second recording.'}`,
      400,
    );
  }
  invalidateVoiceCache();
  return normalizeVoice(data.voice);
}

export async function deleteVoice(voiceId: string): Promise<void> {
  await request('DELETE', `/voices/v1/voices/${encodeURIComponent(voiceId)}`);
  invalidateVoiceCache();
}

// ---------------------------------------------------------------------------
// LLM (OpenAI-compatible chat completions through Inworld's router)
// ---------------------------------------------------------------------------

export const REASONING_EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

export interface ChatOptions {
  model?: string | null;
  reasoningEffort?: ReasoningEffort | null;
  temperature?: number;
  webSearch?: boolean;
  maxTokens?: number;
}

export interface ChatResult {
  text: string;
  reasoning: string | null;
  model: string;
  usage: { prompt_tokens?: number; completion_tokens?: number; reasoning_tokens?: number } | null;
}

export async function chat(systemPrompt: string, userText: string, opts: ChatOptions | string = {}): Promise<ChatResult> {
  const o: ChatOptions = typeof opts === 'string' ? { model: opts } : opts;
  const body: Record<string, unknown> = {
    model: o.model || config.inworldLlmModel,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userText },
    ],
  };
  const effort = o.reasoningEffort && REASONING_EFFORTS.includes(o.reasoningEffort) ? o.reasoningEffort : null;
  if (effort) body.reasoning_effort = effort;
  // Reasoning models reject a custom temperature; only send it when not reasoning.
  if (!effort || effort === 'none') body.temperature = o.temperature ?? 0.4;
  if (o.maxTokens) body.max_tokens = o.maxTokens;
  if (o.webSearch) body.web_search = { engine: 'exa', max_results: 5, max_steps: 2 };

  const data = await request<any>('POST', '/v1/chat/completions', body);
  const message = data?.choices?.[0]?.message;
  const content = message?.content;
  if (typeof content !== 'string') throw new InworldError('The AI model returned an unexpected response. Please try again.');
  const usage = data?.usage
    ? {
        prompt_tokens: data.usage.prompt_tokens,
        completion_tokens: data.usage.completion_tokens,
        reasoning_tokens: data.usage.completion_tokens_details?.reasoning_tokens,
      }
    : null;
  return {
    text: content.trim(),
    reasoning: typeof message?.reasoning === 'string' && message.reasoning.trim() ? message.reasoning.trim() : null,
    model: (data.model as string) || String(body.model),
    usage,
  };
}

export interface LlmModel {
  id: string;
  name: string;
  provider: string;
  reasoning: boolean;
  reasoning_levels: string[];
  web_search: boolean;
  context_length: number | null;
  /** USD per 1M prompt / completion tokens */
  price_in: number | null;
  price_out: number | null;
}

let modelCache: { at: number; models: LlmModel[] } = { at: 0, models: [] };

/** Text models available through the Inworld router (cached for 30 minutes). */
export async function listLlmModels(): Promise<LlmModel[]> {
  if (modelCache.models.length && Date.now() - modelCache.at < 30 * 60_000) return modelCache.models;
  const data = await request<any>('GET', '/llm/v1alpha/models');
  const perMillion = (v: unknown) => (Number.isFinite(Number(v)) && v !== undefined ? Math.round(Number(v) * 1e6 * 1000) / 1000 : null);
  const models: LlmModel[] = (data.models ?? [])
    .filter((m: any) => m.id && (m.spec?.outputModalities ?? ['text']).includes('text'))
    .map((m: any) => {
      const caps = m.spec?.capabilities ?? {};
      return {
        id: m.id,
        name: String(m.model || m.id).replace(/^models\//, ''),
        provider: m.modelCreator || m.provider || '',
        reasoning: Boolean(caps.reasoning || caps.reasoningCapability),
        reasoning_levels: caps.reasoningCapability?.supportedLevels ?? [],
        web_search: Boolean(caps.webSearch),
        context_length: m.spec?.contextLength ?? null,
        price_in: perMillion(m.pricing?.promptToken),
        price_out: perMillion(m.pricing?.completionToken),
      };
    })
    .sort((a: LlmModel, b: LlmModel) => a.provider.localeCompare(b.provider) || a.name.localeCompare(b.name));
  modelCache = { at: Date.now(), models };
  return models;
}

// ---------------------------------------------------------------------------
// Realtime voice conversations (browser connects directly over WebRTC)
// ---------------------------------------------------------------------------

/** Mint a short-lived session token + ICE servers so the browser never sees the API key. */
export async function createRealtimeSession() {
  const [token, ice] = await Promise.all([
    request<any>('POST', '/v1/sessionTokens/token:generate', {}),
    request<any>('GET', '/v1/realtime/ice-servers').catch(() => ({ ice_servers: [] })),
  ]);
  if (!token?.token) throw new InworldError('Could not start a live voice session. Please try again.');
  return {
    token: token.token as string,
    expiration_time: token.expirationTime as string,
    ice_servers: ice?.ice_servers ?? [],
    url: `${config.inworldBaseUrl}/v1/realtime/calls`,
  };
}

export async function status() {
  if (!isConfigured()) return { configured: false, available: false, voices: 0, reason: 'INWORLD_API_KEY is not set.' };
  try {
    const voices = await listVoices();
    return { configured: true, available: true, voices: voices.length, reason: '' };
  } catch (err: any) {
    return { configured: true, available: false, voices: 0, reason: String(err?.message || err) };
  }
}
