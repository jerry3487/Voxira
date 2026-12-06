/**
 * Speech generation pipelines, all on Inworld TTS:
 *   speech   — chunk → synthesize (parallel) → merge → encode → store → history
 *   dialogue — multi-voice script synthesis (shared audio history between lines)
 *   singing  — TTS-2 vocal-style steering ("[sing …]") over lyrics
 */
import { randomBytes } from 'node:crypto';
import { config, INWORLD_TTS_MODELS, SYNTH_CONCURRENCY } from './config.js';
import { computeWaveform, encodeMp3, encodeWav, mergeChunks, type ChunkOffset, type Pcm } from './audio.js';
import { insertGeneration } from './db.js';
import * as inworld from './inworld.js';
import { audioKey, previewKey, readFileBytes, saveFile } from './storage.js';
import { carrySteering, cleanForSpeech, splitIntoChunks, stripMarkup, TextError, validateText } from './text.js';

export interface GenerateRequest {
  text: string;
  original_text?: string | null;
  enhancement_mode?: string;
  title?: string | null;
  model?: string | null;
  voice_id: string;
  language_code?: string;
  speed?: number;
  paragraph_pause?: number;
  audio_format?: string;
  mp3_quality?: string;
  /** TTS-2: STABLE | BALANCED | CREATIVE */
  delivery_mode?: string | null;
  /** TTS-2: let Inworld write a steering instruction for each part before speaking it. */
  reasoning?: boolean;
  reasoning_context?: string | null;
  /** Return word timings (captions, SRT/VTT export). */
  captions?: boolean;
  /** 'auto' | 'on' | 'off' */
  text_normalization?: string | null;
  /** Denoise the generated audio. */
  enhance_audio?: boolean;
}

/** Run async tasks with a concurrency limit, preserving result order. */
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, idx: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const idx = next++;
      results[idx] = await fn(items[idx], idx);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

const clamp = (n: unknown, lo: number, hi: number, fallback: number) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
};

const deliveryMode = (v: unknown): inworld.DeliveryMode | undefined => {
  const up = String(v ?? '').toUpperCase();
  return (inworld.DELIVERY_MODES as readonly string[]).includes(up) ? (up as inworld.DeliveryMode) : undefined;
};

const audioFormat = (v: unknown) => {
  const format = String(v || 'wav').toLowerCase();
  if (format !== 'wav' && format !== 'mp3') throw new TextError(`Format '${format}' is not supported.`);
  return format as 'wav' | 'mp3';
};

/** Shift each chunk's word timings onto the merged audio's timeline. */
function mergeWords(perChunk: inworld.Word[][], offsets: ChunkOffset[]): inworld.Word[] {
  const out: inworld.Word[] = [];
  perChunk.forEach((words, i) => {
    const o = offsets[i];
    if (!o) return;
    for (const w of words) {
      const start = Math.max(o.start, o.start + w.start - o.trimmed);
      const end = Math.max(start, o.start + w.end - o.trimmed);
      out.push({ text: w.text, start: Math.round(start * 1000) / 1000, end: Math.round(end * 1000) / 1000 });
    }
  });
  return out;
}

async function storeAudio(merged: Pcm, format: 'wav' | 'mp3', mp3Quality?: string) {
  const id = randomBytes(6).toString('hex');
  const filename = `vox_${id}.${format}`;
  const bytes = format === 'mp3' ? encodeMp3(merged, mp3Quality) : encodeWav(merged);
  await saveFile(audioKey(filename), bytes, format === 'mp3' ? 'audio/mpeg' : 'audio/wav');
  return { id, filename, duration: Math.round((merged.samples.length / merged.sampleRate) * 100) / 100 };
}

const autoTitle = (text: string) => {
  const words = stripMarkup(text).split(/\s+/).filter(Boolean);
  return words.slice(0, 6).join(' ') + (words.length > 6 ? '...' : '');
};

function requireInworld() {
  if (!inworld.isConfigured()) throw new TextError('The VOXIRA AI engine is not configured yet. Add the AI API key to the server environment.');
}

// ---------------------------------------------------------------------------
// Speech
// ---------------------------------------------------------------------------

export async function generateSpeech(req: GenerateRequest, userId: string, kind: 'speech' | 'singing' = 'speech') {
  const cleaned = validateText(req.text);
  if (!req.voice_id) throw new TextError('Please select a voice.');
  requireInworld();

  const model = req.model || config.inworldTtsModel;
  if (!(model in INWORLD_TTS_MODELS)) throw new TextError(`Unknown speech model '${model}'.`);
  const format = audioFormat(req.audio_format);
  const languageCode = req.language_code || 'auto'; // "auto" lets Inworld detect the language
  const speed = clamp(req.speed, 0.5, 1.5, 1);
  const paragraphPause = clamp(req.paragraph_pause, 0, 3, 0.4);
  const wantCaptions = Boolean(req.captions);
  const normalization = req.text_normalization === 'on' || req.text_normalization === 'off' ? req.text_normalization : undefined;

  const voice = await inworld.findVoice(req.voice_id);
  const chunks = splitIntoChunks(cleaned);
  if (!chunks.length) throw new TextError('No speakable text chunks found.');
  const texts = carrySteering(chunks.map((c) => c.text));

  const audio = await mapLimit(texts, SYNTH_CONCURRENCY, async (text, i) => {
    const result = await inworld.synthesize({
      text,
      voiceId: voice.id,
      model,
      speed,
      languageCode,
      deliveryMode: deliveryMode(req.delivery_mode),
      reasoning: Boolean(req.reasoning),
      reasoningContext: req.reasoning_context || undefined,
      previousTexts: i > 0 ? [texts[i - 1]] : [],
      wordTimestamps: wantCaptions,
      textNormalization: normalization,
      enhance: Boolean(req.enhance_audio),
    });
    return { ...result, paragraphEnd: chunks[i].paragraphEnd };
  });
  const merged = mergeChunks(audio, paragraphPause);
  const stored = await storeAudio(merged, format, req.mp3_quality);
  const reasoning = [...new Set(audio.map((a) => a.reasoningInstruction).filter((r): r is string => Boolean(r)))].slice(0, 50);

  const enhancementMode = req.enhancement_mode || 'Original Text';
  return insertGeneration({
    id: stored.id,
    user_id: userId,
    title: (req.title || '').trim().slice(0, 120) || autoTitle(cleaned),
    original_text: req.original_text || req.text,
    enhanced_text: enhancementMode !== 'Original Text' ? cleaned : null,
    enhancement_mode: enhancementMode,
    voice_id: voice.id,
    voice_name: voice.name,
    language: languageCode === 'auto' ? voice.language : languageCode,
    language_code: languageCode === 'auto' ? voice.language_code : languageCode,
    model,
    engine: 'inworld',
    audio_filename: stored.filename,
    audio_format: format,
    duration_seconds: stored.duration,
    speed,
    paragraph_pause: paragraphPause,
    waveform: computeWaveform(merged.samples),
    kind,
    captions: wantCaptions ? mergeWords(audio.map((a) => a.words), merged.offsets) : null,
    reasoning,
  });
}

// ---------------------------------------------------------------------------
// Singing (TTS-2 vocal-style steering)
// ---------------------------------------------------------------------------

export const SINGING_STYLES: Record<string, string> = {
  joyful: 'sing joyfully with a bright upbeat melody',
  ballad: 'sing a slow emotional ballad with long held notes',
  lullaby: 'sing softly and gently like a lullaby',
  pop: 'sing in an energetic modern pop style',
  soulful: 'sing soulfully with rich vibrato',
  folk: 'sing warmly in a simple acoustic folk style',
  opera: 'sing dramatically in an operatic style',
  rap: 'rap rhythmically with confident flow',
  chant: 'chant rhythmically in a calm devotional style',
  hum: 'hum the melody softly',
};

export interface SingingRequest {
  lyrics: string;
  style?: string;
  custom_style?: string | null;
  voice_id: string;
  language_code?: string;
  speed?: number;
  verse_pause?: number;
  delivery_mode?: string | null;
  audio_format?: string;
  mp3_quality?: string;
  title?: string | null;
  captions?: boolean;
}

export async function generateSinging(req: SingingRequest, userId: string) {
  const lyrics = cleanForSpeech(String(req.lyrics ?? ''));
  if (!lyrics) throw new TextError('Add some lyrics to sing.');
  const custom = String(req.custom_style ?? '').replace(/[[\]]/g, '').trim().slice(0, 160);
  const styleKey = req.style && req.style in SINGING_STYLES ? req.style : 'joyful';
  const direction = custom || SINGING_STYLES[styleKey];
  return generateSpeech(
    {
      text: `[${direction}] ${lyrics}`,
      original_text: lyrics,
      enhancement_mode: `Singing · ${custom ? 'Custom style' : styleKey}`,
      title: req.title || `♪ ${autoTitle(lyrics)}`,
      model: 'inworld-tts-2', // steering (singing) needs TTS-2
      voice_id: req.voice_id,
      language_code: req.language_code,
      speed: req.speed,
      paragraph_pause: clamp(req.verse_pause, 0, 3, 0.6),
      audio_format: req.audio_format,
      mp3_quality: req.mp3_quality,
      delivery_mode: req.delivery_mode || 'CREATIVE',
      captions: req.captions,
    },
    userId,
    'singing',
  );
}

// ---------------------------------------------------------------------------
// Dialogue (multi-voice script synthesis)
// ---------------------------------------------------------------------------

export interface DialogueRequest {
  lines: Array<{ voice_id: string; text: string; speaker?: string; speed?: number }>;
  language_code?: string;
  delivery_mode?: string | null;
  line_pause?: number;
  audio_format?: string;
  mp3_quality?: string;
  title?: string | null;
  captions?: boolean;
}

const SCRIPT_GROUP_CHARS = 1_900; // Inworld unary script limit is 2,000 characters in total
const MAX_DIALOGUE_CHARS = 20_000;

export async function generateDialogue(req: DialogueRequest, userId: string) {
  requireInworld();
  const raw = Array.isArray(req.lines) ? req.lines : [];
  const lines = raw
    .map((l) => ({ voice_id: String(l.voice_id || ''), text: cleanForSpeech(String(l.text || '')), speaker: String(l.speaker || '').trim().slice(0, 40), speed: l.speed }))
    .filter((l) => l.text);
  if (lines.length < 1) throw new TextError('Add at least one line of dialogue.');
  if (lines.length > 200) throw new TextError('A dialogue can have at most 200 lines.');
  if (lines.some((l) => !l.voice_id)) throw new TextError('Pick a voice for every line.');
  const totalChars = lines.reduce((n, l) => n + l.text.length, 0);
  if (totalChars > MAX_DIALOGUE_CHARS) throw new TextError(`Dialogue exceeds ${MAX_DIALOGUE_CHARS.toLocaleString()} characters.`);

  const voiceIds = [...new Set(lines.map((l) => l.voice_id))];
  const voices = new Map((await Promise.all(voiceIds.map((id) => inworld.findVoice(id)))).map((v) => [v.id, v]));
  const format = audioFormat(req.audio_format);
  const linePause = clamp(req.line_pause, 0, 3, 0.25);
  const mode = deliveryMode(req.delivery_mode);
  const wantCaptions = Boolean(req.captions);

  // Long lines become several utterances of the same voice; utterances are grouped into requests.
  const utterances: Array<inworld.ScriptLine & { lineEnd: boolean }> = [];
  for (const l of lines) {
    const parts = splitIntoChunks(l.text, SCRIPT_GROUP_CHARS);
    parts.forEach((p, i) =>
      utterances.push({ text: p.text, voiceId: l.voice_id, speed: l.speed ? clamp(l.speed, 0.5, 1.5, 1) : undefined, lineEnd: i === parts.length - 1 }),
    );
  }
  const groups: Array<typeof utterances> = [];
  let current: typeof utterances = [];
  let chars = 0;
  for (const u of utterances) {
    if (current.length && (chars + u.text.length > SCRIPT_GROUP_CHARS || current.length >= 100)) {
      groups.push(current);
      current = [];
      chars = 0;
    }
    current.push(u);
    chars += u.text.length;
  }
  if (current.length) groups.push(current);

  const results = await mapLimit(groups, 2, (group) =>
    inworld.synthesizeScript(group, { languageCode: req.language_code, deliveryMode: mode, wordTimestamps: wantCaptions }),
  );
  const clips = results.flat().map((clip, i) => ({ ...clip, paragraphEnd: utterances[i].lineEnd }));
  const merged = mergeChunks(clips, linePause);
  const stored = await storeAudio(merged, format, req.mp3_quality);

  const label = (l: (typeof lines)[number]) => l.speaker || voices.get(l.voice_id)?.name || 'Speaker';
  const script = lines.map((l) => `${label(l)}: ${l.text}`).join('\n');
  const first = voices.get(lines[0].voice_id)!;
  return insertGeneration({
    id: stored.id,
    user_id: userId,
    title: (req.title || '').trim().slice(0, 120) || `Dialogue · ${autoTitle(lines[0].text)}`,
    original_text: script,
    enhanced_text: null,
    enhancement_mode: 'Dialogue',
    voice_id: first.id,
    voice_name: voiceIds.map((id) => voices.get(id)?.name).filter(Boolean).join(', ').slice(0, 200),
    language: req.language_code && req.language_code !== 'auto' ? req.language_code : first.language,
    language_code: req.language_code && req.language_code !== 'auto' ? req.language_code : first.language_code,
    model: 'inworld-tts-2',
    engine: 'inworld',
    audio_filename: stored.filename,
    audio_format: format,
    duration_seconds: stored.duration,
    speed: 1,
    paragraph_pause: linePause,
    waveform: computeWaveform(merged.samples),
    kind: 'dialogue',
    captions: wantCaptions ? mergeWords(clips.map((c) => c.words), merged.offsets) : null,
    reasoning: null,
  });
}

// ---------------------------------------------------------------------------
// Voice previews
// ---------------------------------------------------------------------------

const PREVIEW_TEXT = 'Hello! This is a preview of my voice. Type any script in VOXIRA and I will read it aloud.';

/** WAV preview for a voice, cached in storage so each voice is synthesized only once. */
export async function voicePreview(voiceId: string): Promise<Uint8Array> {
  const voice = await inworld.findVoice(voiceId);
  const key = previewKey(config.inworldTtsModel, voice.id);
  const cached = await readFileBytes(key).catch(() => null);
  if (cached && cached.length > 1000) return cached;

  const pcm = await inworld.synthesize({ text: PREVIEW_TEXT, voiceId: voice.id, model: config.inworldTtsModel });
  const bytes = encodeWav(mergeChunks([{ ...pcm, paragraphEnd: false }], 0));
  await saveFile(key, bytes, 'audio/wav').catch((err) => console.warn('Could not cache preview:', err?.message));
  return bytes;
}
