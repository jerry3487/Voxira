/**
 * VOXIRA API (Hono). Runs as one Vercel Function (api/index.ts) and inside the
 * local dev server (server.ts). Every route except /api/health requires a user.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import { toSrt, toVtt } from './captions.js';
import { config, INWORLD_TTS_MODELS, MAX_UPLOAD_BYTES } from './config.js';
import { clearMediaCookie, HttpError, requireUser, setMediaCookie, type AppEnv } from './auth.js';
import {
  createVoiceProfile,
  deleteGeneration,
  deleteVoiceProfile,
  getDashboardStats,
  getGenerationCaptions,
  getGenerationOwnerByFilename,
  getSettings,
  listGenerations,
  listVoiceProfiles,
  renameGeneration,
  updateSettings,
} from './db.js';
import { enhanceText, enhancementModes, scriptFormats, writeScript } from './enhance.js';
import * as inworld from './inworld.js';
import { designLimiter, enhancementLimiter, generationLimiter, realtimeLimiter, transcriptionLimiter } from './rateLimit.js';
import { audioKey, deleteFile, readFileBytes, StorageError } from './storage.js';
import { extractTextFromDocument, TextError } from './text.js';
import {
  generateDialogue,
  generateSinging,
  generateSpeech,
  SINGING_STYLES,
  voicePreview,
  type DialogueRequest,
  type GenerateRequest,
  type SingingRequest,
} from './tts.js';

const app = new Hono<AppEnv>().basePath('/api');

const speechModels = () => Object.entries(INWORLD_TTS_MODELS).map(([id, meta]) => ({ id, ...meta }));

/** Inworld system voices + only this user's own clones (all users share one Inworld workspace). */
async function voicesForUser(userId: string) {
  const [voices, profiles] = await Promise.all([inworld.listVoices(), listVoiceProfiles(userId)]);
  const owned = new Set(profiles.map((p) => p.id));
  return voices.filter((v) => !v.is_custom || owned.has(v.id));
}

async function jsonBody<T = any>(c: { req: { json: () => Promise<T> } }): Promise<T> {
  try {
    return await c.req.json();
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.');
  }
}

function limit(limiter: { allow: (k: string) => boolean }, userId: string, what: string) {
  if (!limiter.allow(userId)) throw new HttpError(429, `Too many ${what} requests. Please wait a moment and try again.`);
}

/** A file field from a multipart form, checked against Vercel's request-size limit. */
function uploadedFile(form: Record<string, unknown>, field: string, label: string): File {
  const file = form[field];
  if (!(file instanceof File) || !file.name) throw new HttpError(400, `Missing ${label}.`);
  if (!file.size) throw new HttpError(400, `The uploaded ${label} is empty.`);
  if (file.size > MAX_UPLOAD_BYTES) throw new HttpError(413, `The ${label} must be under 4 MB.`);
  return file;
}

// Designed voices are drafts in the shared Inworld workspace until published. Sign each preview's
// voice id for the user who designed it so nobody can publish someone else's draft.
const draftSignature = (userId: string, voiceId: string) =>
  createHmac('sha256', config.authSecret || 'voxira-dev-secret').update(`${userId}:${voiceId}`).digest('hex');

function verifyDraft(userId: string, voiceId: string, signature: string) {
  const expected = Buffer.from(draftSignature(userId, voiceId));
  const given = Buffer.from(String(signature || ''));
  return expected.length === given.length && timingSafeEqual(expected, given);
}

const audioResponse = (bytes: Uint8Array, contentType: string, extraHeaders: Record<string, string> = {}) =>
  new Response(Buffer.from(bytes), {
    headers: { 'Content-Type': contentType, 'Content-Length': String(bytes.length), 'Cache-Control': 'private, max-age=3600', ...extraHeaders },
  });

// ---------------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------------

app.get('/health', (c) =>
  c.json({
    status: 'ok',
    app: config.appName,
    provider: 'inworld',
    inworld_configured: inworld.isConfigured(),
    default_model: config.inworldTtsModel,
  }),
);

// Everything below requires a signed-in user.
app.use('*', async (c, next) => (c.req.path === '/api/health' ? next() : requireUser(c, next)));

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

app.post('/auth/sync', async (c) => {
  const user = c.get('user');
  await setMediaCookie(c, user.id);
  return c.json({ user });
});

app.get('/auth/me', (c) => c.json({ user: c.get('user') }));

app.post('/auth/logout', (c) => {
  clearMediaCookie(c);
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Dashboard, voices, provider
// ---------------------------------------------------------------------------

app.get('/dashboard', async (c) => {
  const user = c.get('user');
  const [stats, settings, voicesCount] = await Promise.all([
    getDashboardStats(user.id),
    getSettings(user.id),
    voicesForUser(user.id).then((v) => v.length).catch(() => 0),
  ]);
  return c.json({
    ...stats,
    available_voices_count: voicesCount,
    provider: 'inworld',
    inworld_configured: inworld.isConfigured(),
    default_model: settings.default_model,
  });
});

app.get('/voices', async (c) => {
  const user = c.get('user');
  const [voices, settings] = await Promise.all([voicesForUser(user.id), getSettings(user.id)]);
  return c.json({ voices, models: speechModels(), default_model: settings.default_model, provider: 'inworld' });
});

app.get('/provider/status', async (c) =>
  c.json({
    provider: 'inworld',
    ...(await inworld.status()),
    tts_models: speechModels(),
    llm_model: config.inworldLlmModel,
    delivery_modes: inworld.DELIVERY_MODES,
    reasoning_efforts: inworld.REASONING_EFFORTS,
    stt_languages: inworld.STT_LANGUAGES,
    singing_styles: Object.entries(SINGING_STYLES).map(([id, direction]) => ({ id, direction })),
    script_formats: scriptFormats(),
  }),
);

app.get('/llm/models', async (c) => c.json({ models: await inworld.listLlmModels(), default_model: config.inworldLlmModel }));

app.get('/voices/:voiceId/preview', async (c) => audioResponse(await voicePreview(c.req.param('voiceId')), 'audio/wav'));

// ---------------------------------------------------------------------------
// Speech generation (synchronous: the response carries the finished clip)
// ---------------------------------------------------------------------------

app.post('/tts/generate', async (c) => {
  const user = c.get('user');
  limit(generationLimiter, user.id, 'generation');
  const generation = await generateSpeech(await jsonBody<GenerateRequest>(c), user.id);
  return c.json({ status: 'completed', generation });
});

app.post('/tts/dialogue', async (c) => {
  const user = c.get('user');
  limit(generationLimiter, user.id, 'generation');
  const generation = await generateDialogue(await jsonBody<DialogueRequest>(c), user.id);
  return c.json({ status: 'completed', generation });
});

app.post('/singing/generate', async (c) => {
  const user = c.get('user');
  limit(generationLimiter, user.id, 'generation');
  const generation = await generateSinging(await jsonBody<SingingRequest>(c), user.id);
  return c.json({ status: 'completed', generation });
});

// ---------------------------------------------------------------------------
// Speech-to-text
// ---------------------------------------------------------------------------

app.post('/stt/transcribe', async (c) => {
  const user = c.get('user');
  limit(transcriptionLimiter, user.id, 'transcription');
  const form = await c.req.parseBody();
  const file = uploadedFile(form, 'file', 'audio file');
  const result = await inworld.transcribe(new Uint8Array(await file.arrayBuffer()), {
    languageCode: String(form.language || 'auto'),
    voiceProfile: String(form.voice_profile) === 'true',
    wordTimestamps: String(form.word_timestamps) !== 'false',
  });
  return c.json({
    ...result,
    filename: file.name.split(/[\\/]/).pop(),
    srt: result.words.length ? toSrt(result.words) : '',
    vtt: result.words.length ? toVtt(result.words) : '',
  });
});

// ---------------------------------------------------------------------------
// Live voice conversation (Inworld Realtime over WebRTC)
// ---------------------------------------------------------------------------

app.post('/realtime/session', async (c) => {
  const user = c.get('user');
  limit(realtimeLimiter, user.id, 'voice chat');
  c.header('Cache-Control', 'no-store');
  return c.json(await inworld.createRealtimeSession());
});

// ---------------------------------------------------------------------------
// Text refinement + document import
// ---------------------------------------------------------------------------

app.get('/enhance/modes', (c) =>
  c.json({ modes: enhancementModes(), provider: 'inworld', available: inworld.isConfigured(), model: config.inworldLlmModel }),
);

app.post('/enhance', async (c) => {
  const user = c.get('user');
  if (!enhancementLimiter.allow(user.id)) {
    throw new HttpError(429, 'Too many enhancement requests. Please wait a moment and try again.');
  }
  const body = await jsonBody<{ text?: string; mode?: string; model?: string; reasoning_effort?: string }>(c);
  if (!body.text?.trim()) throw new HttpError(400, 'Text cannot be empty.');
  try {
    return c.json(
      await enhanceText(body.text, body.mode || 'Natural Conversation', { model: body.model, reasoning_effort: body.reasoning_effort }),
    );
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Unsupported enhancement mode')) throw new HttpError(400, err.message);
    throw err;
  }
});

app.post('/ai/write-script', async (c) => {
  const user = c.get('user');
  limit(enhancementLimiter, user.id, 'AI writing');
  const body = await jsonBody<Record<string, any>>(c);
  const brief = String(body.brief ?? '').trim();
  if (!brief) throw new HttpError(400, 'Describe what the script should be about.');
  if (brief.length > 4000) throw new HttpError(400, 'Keep the brief under 4,000 characters.');
  return c.json(
    await writeScript({
      brief,
      format: body.format,
      length_words: body.length_words,
      language: body.language,
      expressive: Boolean(body.expressive),
      web_search: Boolean(body.web_search),
      model: body.model,
      reasoning_effort: body.reasoning_effort,
    }),
  );
});

app.post('/extract-text', async (c) => {
  const form = await c.req.parseBody();
  const file = form.file;
  if (!(file instanceof File) || !file.name) throw new HttpError(400, 'Missing file.');
  if (file.size > MAX_UPLOAD_BYTES) throw new HttpError(413, 'Uploaded file exceeds the 4 MB limit.');
  const text = await extractTextFromDocument(file.name, new Uint8Array(await file.arrayBuffer()));
  return c.json({ filename: file.name.split(/[\\/]/).pop(), text });
});

// ---------------------------------------------------------------------------
// History + audio files (user-scoped)
// ---------------------------------------------------------------------------

app.get('/history', async (c) => c.json({ items: await listGenerations(c.get('user').id, c.req.query('search') || '') }));

app.patch('/history/:id', async (c) => {
  const body = await jsonBody<{ title?: string }>(c);
  if (!body.title?.trim() || body.title.length > 120) throw new HttpError(422, 'Title must be 1–120 characters.');
  const updated = await renameGeneration(c.req.param('id'), c.get('user').id, body.title);
  if (!updated) throw new HttpError(404, 'Audio generation not found.');
  return c.json(updated);
});

app.delete('/history/:id', async (c) => {
  const id = c.req.param('id');
  const filename = await deleteGeneration(id, c.get('user').id);
  if (!filename) throw new HttpError(404, 'Audio generation not found.');
  await deleteFile(audioKey(filename)).catch((err) => console.warn(`Failed to delete ${filename}:`, err?.message));
  return c.json({ deleted: true, id });
});

app.get('/history/:id/captions', async (c) => {
  const words = await getGenerationCaptions(c.req.param('id'), c.get('user').id);
  if (words === null) throw new HttpError(404, 'Audio generation not found.');
  const format = (c.req.query('format') || 'json').toLowerCase();
  if (format === 'json') return c.json({ words });
  if (!words.length) throw new HttpError(404, 'This clip has no captions. Turn on captions before generating.');
  const body = format === 'vtt' ? toVtt(words) : toSrt(words);
  return new Response(body, {
    headers: {
      'Content-Type': format === 'vtt' ? 'text/vtt; charset=utf-8' : 'application/x-subrip; charset=utf-8',
      'Content-Disposition': `attachment; filename="voxira_${c.req.param('id')}.${format === 'vtt' ? 'vtt' : 'srt'}"`,
    },
  });
});

app.get('/audio/:filename', async (c) => {
  const filename = c.req.param('filename');
  if (!/^[A-Za-z0-9_.-]+\.(wav|mp3)$/.test(filename)) throw new HttpError(400, 'Invalid audio filename.');
  const owner = await getGenerationOwnerByFilename(filename);
  if (!owner) throw new HttpError(404, 'Audio file not found.');
  if (owner !== c.get('user').id) throw new HttpError(403, 'You do not have access to this audio.');
  const bytes = await readFileBytes(audioKey(filename));
  if (!bytes) throw new HttpError(404, 'Audio file not found.');
  const headers: Record<string, string> = c.req.query('download') ? { 'Content-Disposition': `attachment; filename="${filename}"` } : {};
  return audioResponse(bytes, filename.endsWith('.mp3') ? 'audio/mpeg' : 'audio/wav', headers);
});

// ---------------------------------------------------------------------------
// Settings (per user)
// ---------------------------------------------------------------------------

app.get('/settings', async (c) => c.json(await getSettings(c.get('user').id)));

app.put('/settings', async (c) => {
  const body = await jsonBody<Record<string, unknown>>(c);
  if (body.default_model !== undefined && !(String(body.default_model) in INWORLD_TTS_MODELS)) {
    throw new HttpError(400, 'Unknown speech model.');
  }
  if (body.default_format !== undefined && !['wav', 'mp3'].includes(String(body.default_format))) {
    throw new HttpError(400, 'Unknown audio format.');
  }
  if (body.default_delivery_mode !== undefined && !(inworld.DELIVERY_MODES as readonly string[]).includes(String(body.default_delivery_mode))) {
    throw new HttpError(400, 'Unknown delivery mode.');
  }
  if (body.default_tts_reasoning !== undefined && !['on', 'off'].includes(String(body.default_tts_reasoning))) {
    throw new HttpError(400, 'TTS reasoning must be on or off.');
  }
  if (body.default_reasoning_effort !== undefined && !(inworld.REASONING_EFFORTS as readonly string[]).includes(String(body.default_reasoning_effort))) {
    throw new HttpError(400, 'Unknown reasoning effort.');
  }
  if (body.default_llm_model !== undefined && !/^[\w./:-]{1,120}$/.test(String(body.default_llm_model))) {
    throw new HttpError(400, 'Unknown language model.');
  }
  return c.json(await updateSettings(c.get('user').id, body));
});

// ---------------------------------------------------------------------------
// Voice cloning (Inworld instant voice cloning)
// ---------------------------------------------------------------------------

app.get('/voice-cloning/profiles', async (c) => c.json({ profiles: await listVoiceProfiles(c.get('user').id) }));

app.post('/voice-cloning/profiles', async (c) => {
  const user = c.get('user');
  const form = await c.req.parseBody();
  const name = String(form.name ?? '').trim().slice(0, 80);
  const sample = form.sample;
  if (!name) throw new HttpError(400, 'Voice name cannot be empty.');
  if (String(form.consent) !== 'true') throw new HttpError(400, 'Please confirm you have permission to clone this voice.');
  if (!(sample instanceof File) || !/\.(wav|mp3)$/i.test(sample.name)) throw new HttpError(400, 'Upload a WAV or MP3 voice sample.');
  if (!sample.size) throw new HttpError(400, 'The uploaded sample is empty.');
  if (sample.size > MAX_UPLOAD_BYTES) throw new HttpError(413, 'Voice sample must be under 4 MB (about 30 seconds of WAV).');

  const language = String(form.language || 'auto');
  const voice = await inworld.cloneVoice({
    displayName: name,
    audio: new Uint8Array(await sample.arrayBuffer()),
    languageCode: language,
    transcription: String(form.transcription ?? '').trim() || undefined,
    removeBackgroundNoise: String(form.remove_background_noise) === 'true',
  });
  const profile = await createVoiceProfile(user.id, voice.id, name, voice.language_code || language);
  return c.json({ profile, voice });
});

app.delete('/voice-cloning/profiles/:voiceId', async (c) => {
  const user = c.get('user');
  const voiceId = c.req.param('voiceId');
  const owned = (await listVoiceProfiles(user.id)).some((p) => p.id === voiceId);
  if (!owned) throw new HttpError(404, 'Voice not found.');
  try {
    await inworld.deleteVoice(voiceId);
  } catch (err) {
    // Already gone on Inworld's side: still drop our record.
    if (!(err instanceof inworld.InworldError && err.status === 404)) throw err;
  }
  await deleteVoiceProfile(user.id, voiceId);
  return c.json({ success: true });
});

// ---------------------------------------------------------------------------
// Voice design (create a voice from a description)
// ---------------------------------------------------------------------------

app.post('/voice-design/preview', async (c) => {
  const user = c.get('user');
  limit(designLimiter, user.id, 'voice design');
  const body = await jsonBody<Record<string, any>>(c);
  const description = String(body.description ?? '').trim();
  const previewText = String(body.preview_text ?? '').trim();
  if (description.length < 20) throw new HttpError(400, 'Describe the voice in at least 20 characters (age, gender, accent, tone, pace).');
  if (description.length > 1000) throw new HttpError(400, 'Keep the voice description under 1,000 characters.');
  if (previewText.length < 10) throw new HttpError(400, 'Add a preview script of at least a sentence.');
  if (previewText.length > 500) throw new HttpError(400, 'Keep the preview script under 500 characters.');
  const previews = await inworld.designVoice({
    description,
    previewText,
    languageCode: body.language,
    samples: Number(body.samples) || 3,
  });
  return c.json({
    previews: previews.map((p) => ({ ...p, signature: draftSignature(user.id, p.voice_id) })),
  });
});

app.post('/voice-design/publish', async (c) => {
  const user = c.get('user');
  const body = await jsonBody<Record<string, any>>(c);
  const voiceId = String(body.voice_id ?? '');
  const name = String(body.name ?? '').trim().slice(0, 80);
  if (!voiceId || !verifyDraft(user.id, voiceId, body.signature)) throw new HttpError(403, 'This voice preview does not belong to you.');
  if (!name) throw new HttpError(400, 'Give the voice a name.');
  const voice = await inworld.publishVoice(voiceId, name, String(body.description ?? '').trim() || undefined);
  const profile = await createVoiceProfile(user.id, voice.id, name, voice.language_code || String(body.language || 'auto'), 'inworld-design');
  return c.json({ profile, voice });
});

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

app.notFound((c) => c.json({ detail: 'Not Found' }, 404));

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ detail: err.message }, err.status as any);
  if (err instanceof TextError) return c.json({ detail: err.message }, 400);
  if (err instanceof StorageError) return c.json({ detail: err.message }, 503);
  if (err instanceof inworld.InworldError) {
    const status = [400, 401, 403, 404, 429, 503].includes(err.status) ? err.status : 502;
    return c.json({ detail: err.message }, status as any);
  }
  console.error('Unhandled API error:', err);
  return c.json({ detail: 'Internal server error.' }, 500);
});

export default app;
