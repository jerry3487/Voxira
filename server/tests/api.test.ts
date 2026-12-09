/**
 * End-to-end API tests: the real Hono app + real Postgres SQL (PGlite, in-process)
 * with the Inworld HTTP API mocked — no network and no Inworld credits used.
 */
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

process.env.AUTH_SECRET = 'test-secret-that-is-long-enough-123456';
process.env.INWORLD_API_KEY = 'a2V5OnNlY3JldA==';
process.env.CLERK_SECRET_KEY = 'sk_test_dummy';
process.env.VOXIRA_DATA_DIR = mkdtempSync(path.join(tmpdir(), 'voxira-test-'));
delete process.env.BLOB_READ_WRITE_TOKEN;
delete process.env.BLOB_STORE_ID;
delete process.env.VERCEL;

const { default: app } = await import('../app.js');
const { setDb, createUser } = await import('../db.js');
const { createMediaToken } = await import('../auth.js');
const { invalidateVoiceCache } = await import('../inworld.js');
const { encodeWav } = await import('../audio.js');
const { config } = await import('../config.js');

// ---------------------------------------------------------------------------
// Fake Inworld
// ---------------------------------------------------------------------------

const SYSTEM_VOICES = [
  { voiceId: 'Ashley', displayName: 'Ashley', languageCode: 'en-US', gender: 'female', description: 'Warm', source: 'SYSTEM' },
  { voiceId: 'Dennis', displayName: 'Dennis', languageCode: 'en-US', gender: 'male', description: 'Calm', source: 'SYSTEM' },
];

function toneWavBase64(seconds = 0.5, sampleRate = 24000) {
  const samples = new Float32Array(Math.floor(seconds * sampleRate));
  for (let i = 0; i < samples.length; i += 1) samples[i] = 0.2 * Math.sin((2 * Math.PI * 440 * i) / sampleRate);
  return Buffer.from(encodeWav({ samples, sampleRate })).toString('base64');
}

type Call = { method: string; url: string; headers: Record<string, string>; body: any };
const fake = { calls: [] as Call[], custom: [] as any[] };
const realFetch = globalThis.fetch;

globalThis.fetch = (async (input: any, init: any = {}) => {
  const url = String(input instanceof Request ? input.url : input);
  if (!url.startsWith(config.inworldBaseUrl)) return realFetch(input, init);
  const method = init.method || 'GET';
  const body = init.body ? JSON.parse(init.body) : undefined;
  fake.calls.push({ method, url, headers: init.headers, body });
  const { pathname } = new URL(url);
  const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });

  if (pathname === '/voices/v1/voices' && method === 'GET') return json({ voices: [...SYSTEM_VOICES, ...fake.custom], nextPageToken: '' });
  if (pathname === '/tts/v1/voice' && body?.script) {
    return json({
      audioContent: '',
      scriptResult: {
        utterances: body.script.utterances.map((_: unknown, i: number) => ({
          utteranceIndex: i,
          audioContent: toneWavBase64(0.4),
          timestampInfo: body.timestampType ? { wordAlignment: { words: ['Hi', '.'], wordStartTimeSeconds: [0.05, 0.3], wordEndTimeSeconds: [0.3, 0.3] } } : undefined,
        })),
      },
    });
  }
  if (pathname === '/tts/v1/voice') {
    const reasoning = body?.synthesisContext?.reasoning === 'REASONING_ON';
    return json({
      audioContent: toneWavBase64(),
      usage: {},
      ...(reasoning ? { reasoningInstruction: 'say it with quiet relief' } : {}),
      ...(body?.timestampType === 'WORD'
        ? { timestampInfo: { wordAlignment: { words: ['[whisper]', 'Hello', ' ', 'world', '.'], wordStartTimeSeconds: [0, 0.0, 0.2, 0.2, 0.45], wordEndTimeSeconds: [0, 0.2, 0.2, 0.45, 0.45] } } }
        : {}),
    });
  }
  if (pathname === '/stt/v1/transcribe') {
    return json({
      transcription: {
        transcript: 'Hello there.',
        isFinal: true,
        wordTimestamps: [
          { word: 'Hello', startTimeMs: 0, endTimeMs: 300 },
          { word: 'there.', startTimeMs: 300, endTimeMs: 700 },
        ],
        voiceProfile: body.transcribeConfig.voiceProfileConfig ? { emotion: [{ label: 'happy', confidence: 0.8 }] } : undefined,
      },
    });
  }
  if (pathname === '/voices/v1/voices:design') {
    return json({ previewVoices: [{ voiceId: 'ws__design-voice-1', previewText: body.previewText, previewAudio: toneWavBase64(0.3) }] });
  }
  if (pathname.endsWith(':publish')) {
    const id = decodeURIComponent(pathname.split('/').pop()!.replace(':publish', ''));
    const voice = { voiceId: id, displayName: body.displayName, languageCode: 'en-US', source: 'TVD' };
    fake.custom.push(voice);
    return json(voice);
  }
  if (pathname === '/llm/v1alpha/models') {
    return json({
      models: [
        { id: 'anthropic/claude-haiku-5-5', model: 'claude-haiku-5-5', provider: 'anthropic', modelCreator: 'Anthropic', pricing: { promptToken: 0.000001 }, spec: { outputModalities: ['text'], capabilities: { reasoning: true } } },
        { id: 'google/imagen', model: 'imagen', provider: 'google', spec: { outputModalities: ['image'] } },
      ],
    });
  }
  if (pathname === '/v1/sessionTokens/token:generate') return json({ token: 'jwt-token', expirationTime: '2030-01-01T00:00:00Z' });
  if (pathname === '/v1/realtime/ice-servers') return json({ ice_servers: [{ urls: ['stun:stun.example.org'] }] });
  if (pathname === '/voices/v1/voices:clone') {
    const voice = { voiceId: `ws__${Math.random().toString(16).slice(2, 10)}`, displayName: body.displayName, languageCode: 'en-US', source: 'IVC' };
    fake.custom.push(voice);
    return json({ voice, audioSamplesValidated: [] });
  }
  if (pathname.startsWith('/voices/v1/voices/') && method === 'DELETE') {
    const id = decodeURIComponent(pathname.split('/').pop()!);
    fake.custom = fake.custom.filter((v) => v.voiceId !== id);
    return json({});
  }
  if (pathname === '/v1/chat/completions') {
    const reasoning = body.reasoning_effort && body.reasoning_effort !== 'none' ? 'Thinking it through.' : undefined;
    return json({ model: 'test-model', choices: [{ message: { role: 'assistant', content: 'Refined text.', reasoning } }] });
  }
  return json({ code: 5, message: 'not found' }, 404);
}) as typeof fetch;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let pg: PGlite;

before(async () => {
  pg = new PGlite();
  setDb({
    async query(text, params = []) {
      const r = await pg.query(text, params as any[]);
      return { rows: r.rows as any[], rowCount: r.affectedRows ?? r.rows.length };
    },
  });
});

after(async () => {
  globalThis.fetch = realFetch;
  await pg.close();
});

beforeEach(() => {
  fake.calls = [];
  invalidateVoiceCache();
});

async function newUser() {
  const user = await createUser('Test User', `test_${Math.random().toString(16).slice(2)}@example.com`);
  const cookie = `${config.cookieName}=${await createMediaToken(user.id)}`;
  const call = (pathname: string, init: RequestInit = {}) =>
    app.request(pathname, { ...init, headers: { Cookie: cookie, ...(init.headers as any) } });
  const json = (pathname: string, method: string, body: unknown) =>
    call(pathname, { method, body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } });
  return { user, call, json };
}

function sampleForm(fields: Record<string, string>, file = new File([Buffer.from(toneWavBase64(1), 'base64')], 'me.wav', { type: 'audio/wav' })) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append('sample', file);
  return form;
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('public + auth', () => {
  test('health is public and reports Inworld', async () => {
    const res = await app.request('/api/health');
    assert.equal(res.status, 200);
    assert.equal((await res.json()).provider, 'inworld');
  });

  test('protected routes require auth', async () => {
    for (const p of ['/api/dashboard', '/api/voices', '/api/history', '/api/settings', '/api/auth/me', '/api/provider/status', '/api/voice-cloning/profiles']) {
      assert.equal((await app.request(p)).status, 401, `${p} should be protected`);
    }
  });

  test('invalid Clerk bearer token is rejected', async () => {
    const res = await app.request('/api/auth/me', { headers: { Authorization: 'Bearer not-a-real-jwt' } });
    assert.equal(res.status, 401);
  });

  test('media cookie authenticates; sync re-issues it; logout clears it', async () => {
    const { user, call } = await newUser();
    const me = await call('/api/auth/me');
    assert.equal((await me.json()).user.email, user.email);
    const sync = await call('/api/auth/sync', { method: 'POST' });
    assert.match(sync.headers.get('set-cookie') || '', new RegExp(`${config.cookieName}=`));
    const out = await call('/api/auth/logout', { method: 'POST' });
    assert.match(out.headers.get('set-cookie') || '', /Max-Age=0/);
  });
});

describe('Inworld integration', () => {
  test('voices hide other users clones; only the owner can delete', async () => {
    const alice = await newUser();
    const bob = await newUser();
    const res = await alice.call('/api/voice-cloning/profiles', { method: 'POST', body: sampleForm({ name: 'Alice Voice', consent: 'true' }) });
    assert.equal(res.status, 200, await res.clone().text());
    const voiceId = (await res.json()).voice.id;
    assert.ok(fake.calls.at(-1)!.url.endsWith('/voices/v1/voices:clone'));
    assert.equal(fake.calls.at(-1)!.headers.Authorization, 'Basic a2V5OnNlY3JldA==');

    const ids = async (u: typeof alice) => ((await (await u.call('/api/voices')).json()).voices as any[]).map((v) => v.id);
    assert.ok((await ids(alice)).includes(voiceId));
    assert.ok(!(await ids(bob)).includes(voiceId));
    assert.ok((await ids(bob)).includes('Ashley'));

    assert.equal((await bob.call(`/api/voice-cloning/profiles/${voiceId}`, { method: 'DELETE' })).status, 404);
    assert.equal((await alice.call(`/api/voice-cloning/profiles/${voiceId}`, { method: 'DELETE' })).status, 200);
    invalidateVoiceCache();
    assert.ok(!(await ids(alice)).includes(voiceId));
  });

  test('cloning requires consent and a WAV/MP3 file', async () => {
    const { call } = await newUser();
    assert.equal((await call('/api/voice-cloning/profiles', { method: 'POST', body: sampleForm({ name: 'X', consent: 'false' }) })).status, 400);
    const txt = new File(['hello'], 'notes.txt', { type: 'text/plain' });
    assert.equal((await call('/api/voice-cloning/profiles', { method: 'POST', body: sampleForm({ name: 'X', consent: 'true' }, txt) })).status, 400);
    assert.deepEqual((await (await call('/api/voice-cloning/profiles')).json()).profiles, []);
  });

  test('enhance uses the Inworld LLM', async () => {
    const { json } = await newUser();
    const res = await json('/api/enhance', 'POST', { text: 'hi there', mode: 'Storytelling' });
    assert.equal(res.status, 200);
    assert.equal((await res.json()).enhanced_text, 'Refined text.');
    const call = fake.calls.at(-1)!;
    assert.ok(call.url.endsWith('/v1/chat/completions'));
    assert.equal(call.body.messages[1].content, 'hi there');
  });

  for (const format of ['wav', 'mp3']) {
    test(`generation end to end (${format})`, async () => {
      const { call, json } = await newUser();
      const res = await json('/api/tts/generate', 'POST', {
        text: 'First paragraph of the script.\n\nSecond paragraph of the script.',
        voice_id: 'Ashley',
        model: 'inworld-tts-2-flash',
        audio_format: format,
        speed: 2,
        language_code: 'en-US',
      });
      assert.equal(res.status, 200, await res.clone().text());
      const { generation } = await res.json();
      assert.equal(generation.model, 'inworld-tts-2-flash');
      assert.equal(generation.audio_format, format);
      assert.ok(generation.duration_seconds > 0.8, `duration ${generation.duration_seconds}`);
      assert.equal(generation.waveform.length, 96);

      const tts = fake.calls.filter((c) => c.url.endsWith('/tts/v1/voice'));
      assert.equal(tts.length, 2, 'one Inworld request per paragraph');
      assert.equal(tts[0].body.audioConfig.speakingRate, 1.5, 'speed clamped to Inworld max');
      assert.equal(tts[0].body.language, 'en-US');

      const audio = await call(generation.audio_url);
      assert.equal(audio.status, 200);
      assert.ok((await audio.arrayBuffer()).byteLength > 1000);
      const items = (await (await call('/api/history')).json()).items;
      assert.ok(items.some((i: any) => i.id === generation.id));
      assert.equal((await call(`/api/history/${generation.id}`, { method: 'DELETE' })).status, 200);
    });
  }

  test('unknown voice gives a clear 400', async () => {
    const { json } = await newUser();
    const res = await json('/api/tts/generate', 'POST', { text: 'Hello', voice_id: 'Nobody' });
    assert.equal(res.status, 400);
    assert.match((await res.json()).detail, /not found/);
  });

  test('voice preview is generated once, then served from cache', async () => {
    const { call } = await newUser();
    const first = await call('/api/voices/Dennis/preview');
    assert.equal(first.status, 200);
    assert.equal(first.headers.get('content-type'), 'audio/wav');
    await call('/api/voices/Dennis/preview');
    assert.equal(fake.calls.filter((c) => c.url.endsWith('/tts/v1/voice')).length, 1);
  });
});

describe('user isolation + settings', () => {
  test('history and audio are private to their owner', async () => {
    const owner = await newUser();
    const other = await newUser();
    const res = await owner.json('/api/tts/generate', 'POST', { text: 'Private clip', voice_id: 'Ashley' });
    const { generation } = await res.json();

    const otherItems = (await (await other.call('/api/history')).json()).items;
    assert.ok(!otherItems.some((i: any) => i.id === generation.id));
    assert.equal((await other.call(generation.audio_url)).status, 403);
    assert.equal((await other.json(`/api/history/${generation.id}`, 'PATCH', { title: 'hijacked' })).status, 404);
    assert.equal((await other.call(`/api/history/${generation.id}`, { method: 'DELETE' })).status, 404);

    const renamed = await owner.json(`/api/history/${generation.id}`, 'PATCH', { title: 'Renamed' });
    assert.equal((await renamed.json()).title, 'Renamed');
    const search = (await (await owner.call('/api/history?search=renam')).json()).items;
    assert.equal(search.length, 1);
    const stats = await (await owner.call('/api/dashboard')).json();
    assert.equal(stats.total_generations, 1);
    assert.equal(stats.available_voices_count, 2);
    assert.equal(stats.activity.length, 14, 'continuous 14-day series');
    assert.equal(stats.activity[13].count, 1, 'today is the last day');
    assert.equal(stats.activity.slice(0, 13).reduce((n: number, d: any) => n + d.count, 0), 0);
    assert.equal(stats.this_week, 1);
    assert.equal(stats.by_kind.speech.count, 1);
    assert.equal(stats.by_kind.singing.count, 0);
    assert.equal(stats.top_voices[0].count, 1);
  });

  test('path traversal in audio filename is blocked', async () => {
    const { call } = await newUser();
    assert.ok([400, 404].includes((await call('/api/audio/..%2F..%2Fetc%2Fpasswd')).status));
  });

  test('settings are per user and validated', async () => {
    const a = await newUser();
    const b = await newUser();
    assert.equal((await (await a.json('/api/settings', 'PUT', { theme: 'dark', default_model: 'inworld-tts-2-flash' })).json()).theme, 'dark');
    assert.equal((await (await b.call('/api/settings')).json()).theme, 'light');
    assert.equal((await a.json('/api/settings', 'PUT', { default_model: 'nope' })).status, 400);
  });
});

// ---------------------------------------------------------------------------
// Inworld feature set: reasoning, captions, dialogue, singing, STT, design, LLMs, realtime
// ---------------------------------------------------------------------------

describe('inworld features', () => {
  test('TTS-2 reasoning, delivery mode, captions and steering carry-over', async () => {
    const { json, call } = await newUser();
    const long = `[whisper] ${'This sentence keeps going. '.repeat(90)}`;
    const res = await json('/api/tts/generate', 'POST', {
      text: long,
      voice_id: 'Ashley',
      model: 'inworld-tts-2',
      delivery_mode: 'creative',
      reasoning: true,
      reasoning_context: 'A bedtime story.',
      captions: true,
    });
    assert.equal(res.status, 200);
    const { generation } = await res.json();
    assert.deepEqual(generation.reasoning_instructions, ['say it with quiet relief']);
    assert.equal(generation.has_captions, true);

    const ttsCalls = fake.calls.filter((c) => c.url.endsWith('/tts/v1/voice'));
    assert.ok(ttsCalls.length >= 2, 'long text is chunked');
    for (const c of ttsCalls) {
      assert.equal(c.body.deliveryMode, 'CREATIVE');
      assert.equal(c.body.timestampType, 'WORD');
      assert.equal(c.body.synthesisContext.reasoning, 'REASONING_ON');
      assert.ok(c.body.text.startsWith('[whisper]'), 'every chunk keeps the active steering instruction');
    }
    assert.ok(ttsCalls.some((c) => c.body.synthesisContext.previousRequests?.length), 'later chunks get previous text as context');

    const captions = await (await call(`/api/history/${generation.id}/captions`)).json();
    assert.ok(captions.words.length >= 2);
    assert.ok(captions.words.every((w: any) => !w.text.includes('[')), 'markup never appears in captions');
    assert.ok(captions.words.every((w: any, i: number, a: any[]) => i === 0 || w.start >= a[i - 1].start), 'timeline is monotonic');
    const srt = await call(`/api/history/${generation.id}/captions?format=srt`);
    assert.equal(srt.status, 200);
    assert.match(await srt.text(), /00:00:00,000 --> /);
  });

  test('TTS-2 Flash never sends steering-only options', async () => {
    const { json } = await newUser();
    const res = await json('/api/tts/generate', 'POST', { text: 'Quick test.', voice_id: 'Ashley', model: 'inworld-tts-2-flash', delivery_mode: 'STABLE', reasoning: true });
    assert.equal(res.status, 200);
    const body = fake.calls.find((c) => c.url.endsWith('/tts/v1/voice'))!.body;
    assert.equal(body.deliveryMode, undefined);
    assert.equal(body.synthesisContext?.reasoning, undefined);
  });

  test('dialogue uses script synthesis with one utterance per line', async () => {
    const { json } = await newUser();
    const res = await json('/api/tts/dialogue', 'POST', {
      lines: [
        { voice_id: 'Ashley', speaker: 'Host', text: 'Welcome to the show.' },
        { voice_id: 'Dennis', speaker: 'Guest', text: 'Thanks for having me.' },
      ],
      captions: true,
    });
    assert.equal(res.status, 200);
    const { generation } = await res.json();
    assert.equal(generation.kind, 'dialogue');
    assert.match(generation.original_text, /Host: Welcome/);
    const call = fake.calls.find((c) => c.body?.script)!;
    assert.equal(call.body.outputMode, 'PER_UTTERANCE');
    assert.deepEqual(call.body.script.utterances.map((u: any) => u.voiceConfig.voiceId), ['Ashley', 'Dennis']);

    const bad = await json('/api/tts/dialogue', 'POST', { lines: [{ voice_id: '', text: 'x' }] });
    assert.equal(bad.status, 400);
  });

  test('singing wraps lyrics in a TTS-2 vocal-style instruction', async () => {
    const { json } = await newUser();
    const res = await json('/api/singing/generate', 'POST', { lyrics: 'Twinkle twinkle little star', style: 'lullaby', voice_id: 'Ashley' });
    assert.equal(res.status, 200);
    const { generation } = await res.json();
    assert.equal(generation.kind, 'singing');
    const body = fake.calls.find((c) => c.url.endsWith('/tts/v1/voice'))!.body;
    assert.equal(body.modelId, 'inworld-tts-2');
    assert.match(body.text, /^\[sing softly and gently like a lullaby\] Twinkle/);
    assert.equal(body.deliveryMode, 'CREATIVE');
  });

  test('speech-to-text returns transcript, word timings, voice profile and SRT', async () => {
    const { call } = await newUser();
    const form = new FormData();
    form.append('file', new File([Buffer.from(toneWavBase64(1), 'base64')], 'talk.wav', { type: 'audio/wav' }));
    form.append('language', 'en');
    form.append('voice_profile', 'true');
    const res = await call('/api/stt/transcribe', { method: 'POST', body: form });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.transcript, 'Hello there.');
    assert.equal(data.words.length, 2);
    assert.equal(data.voice_profile.emotion[0].label, 'happy');
    assert.match(data.srt, /Hello there\./);
    const sent = fake.calls.find((c) => c.url.endsWith('/stt/v1/transcribe'))!.body;
    assert.equal(sent.transcribeConfig.language, 'en');
    assert.equal(sent.transcribeConfig.audioEncoding, 'AUTO_DETECT');
  });

  test('voice design: preview, signed publish, ownership', async () => {
    const owner = await newUser();
    const other = await newUser();
    const res = await owner.json('/api/voice-design/preview', 'POST', {
      description: 'A warm middle-aged narrator with a calm British accent.',
      preview_text: 'Hello and welcome to the story.',
      samples: 1,
    });
    assert.equal(res.status, 200);
    const [preview] = (await res.json()).previews;
    assert.ok(preview.audio_base64 && preview.signature);

    const stolen = await other.json('/api/voice-design/publish', 'POST', { voice_id: preview.voice_id, signature: preview.signature, name: 'Mine' });
    assert.equal(stolen.status, 403);

    const pub = await owner.json('/api/voice-design/publish', 'POST', { voice_id: preview.voice_id, signature: preview.signature, name: 'Narrator' });
    assert.equal(pub.status, 200);
    assert.equal((await pub.json()).profile.provider_name, 'inworld-design');
    const ownerVoices = (await (await owner.call('/api/voices')).json()).voices.map((v: any) => v.id);
    const otherVoices = (await (await other.call('/api/voices')).json()).voices.map((v: any) => v.id);
    assert.ok(ownerVoices.includes(preview.voice_id));
    assert.ok(!otherVoices.includes(preview.voice_id));
  });

  test('LLM models list, reasoning effort and AI script writing', async () => {
    const { call, json } = await newUser();
    const models = (await (await call('/api/llm/models')).json()).models;
    assert.deepEqual(models.map((m: any) => m.id), ['anthropic/claude-haiku-5-5']);
    assert.equal(models[0].reasoning, true);

    const enh = await json('/api/enhance', 'POST', { text: 'hi', mode: 'Expressive Voice Direction', reasoning_effort: 'high', model: 'anthropic/claude-haiku-5-5' });
    assert.equal(enh.status, 200);
    assert.equal((await enh.json()).reasoning, 'Thinking it through.');
    const chatBody = fake.calls.filter((c) => c.url.endsWith('/v1/chat/completions')).pop()!.body;
    assert.equal(chatBody.reasoning_effort, 'high');
    assert.equal(chatBody.temperature, undefined);

    const script = await json('/api/ai/write-script', 'POST', { brief: 'A short ad for a coffee shop', format: 'ad', web_search: true });
    assert.equal(script.status, 200);
    assert.equal((await script.json()).script, 'Refined text.');
    assert.ok(fake.calls.filter((c) => c.url.endsWith('/v1/chat/completions')).pop()!.body.web_search);
  });

  test('realtime session returns a short-lived token, never the API key', async () => {
    const { call } = await newUser();
    const res = await call('/api/realtime/session', { method: 'POST' });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    const text = await res.text();
    assert.ok(!text.includes(process.env.INWORLD_API_KEY!));
    const data = JSON.parse(text);
    assert.equal(data.token, 'jwt-token');
    assert.match(data.url, /\/v1\/realtime\/calls$/);
  });
});
