/**
 * REST client for the VOXIRA API (Vercel Functions: speech, cloning, transcription, AI writing).
 */

const API_BASE = (import.meta.env?.VITE_API_BASE_URL || '').replace(/\/$/, '');

// Clerk's `getToken` is registered by <App/> so every request can send the
// short-lived session JWT that the backend verifies.
let getAuthToken = null;

export function setAuthTokenGetter(fn) {
  getAuthToken = typeof fn === 'function' ? fn : null;
}

async function authHeaders() {
  if (!getAuthToken) return {};
  try {
    const token = await getAuthToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

async function requestJson(url, options = {}) {
  const tokenHeaders = await authHeaders();
  const mergedOptions = {
    credentials: 'include',
    ...options,
    headers: { ...tokenHeaders, ...(options.headers || {}) },
  };
  const response = await fetch(`${API_BASE}${url}`, mergedOptions);
  const contentType = response.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const message =
      (data && (data.detail || data.message)) ||
      `Request failed with status ${response.status}`;
    const err = new Error(message);
    err.status = response.status;
    throw err;
  }
  return data;
}

export function fetchHealth() {
  return requestJson('/api/health');
}

export function fetchDashboard() {
  return requestJson('/api/dashboard');
}

export function fetchVoices() {
  return requestJson('/api/voices');
}

/** Synthesizes the whole script in one request and resolves with `{ status, generation }`. */
export function startTtsGeneration(payload, signal) {
  return requestJson('/api/tts/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
}

export function fetchEnhancementModes() {
  return requestJson('/api/enhance/modes');
}

/** opts: { model?, reasoning_effort? } — resolves with { enhanced_text, reasoning, model_used, usage } */
export function enhanceText(text, mode, opts = {}) {
  const o = typeof opts === 'string' ? { model: opts } : opts || {};
  return requestJson('/api/enhance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, mode, model: o.model || null, reasoning_effort: o.reasoning_effort || null }),
  });
}

const postJson = (url, payload, signal) =>
  requestJson(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

/** { brief, format, length_words, language, expressive, web_search, model, reasoning_effort } */
export function writeScript(payload) {
  return postJson('/api/ai/write-script', payload);
}

export function fetchLlmModels() {
  return requestJson('/api/llm/models');
}

// ---------------------------------------------------------------------------
// Dialogue, singing, transcription, voice design, realtime
// ---------------------------------------------------------------------------

/** { lines: [{ voice_id, speaker, text }], language_code, delivery_mode, line_pause, audio_format, captions, title } */
export function generateDialogue(payload, signal) {
  return postJson('/api/tts/dialogue', payload, signal);
}

/** { lyrics, style, custom_style, voice_id, language_code, speed, verse_pause, audio_format, captions, title } */
export function generateSinging(payload, signal) {
  return postJson('/api/singing/generate', payload, signal);
}

/** file: File/Blob; opts: { language, voiceProfile, wordTimestamps } */
export function transcribeAudio(file, opts = {}) {
  const form = new FormData();
  form.append('file', file, file.name || 'recording.wav');
  form.append('language', opts.language || 'auto');
  form.append('voice_profile', String(Boolean(opts.voiceProfile)));
  form.append('word_timestamps', String(opts.wordTimestamps !== false));
  return requestJson('/api/stt/transcribe', { method: 'POST', body: form });
}

/** { description, preview_text, language, samples } → { previews: [{ voice_id, audio_base64, signature }] } */
export function designVoicePreview(payload) {
  return postJson('/api/voice-design/preview', payload);
}

/** { voice_id, signature, name, description, language } */
export function publishDesignedVoice(payload) {
  return postJson('/api/voice-design/publish', payload);
}

export function createRealtimeSession() {
  return requestJson('/api/realtime/session', { method: 'POST', cache: 'no-store' });
}

export function fetchCaptions(generationId) {
  return requestJson(`/api/history/${encodeURIComponent(generationId)}/captions`);
}

export function captionsDownloadUrl(generationId, format = 'srt') {
  return `${API_BASE}/api/history/${encodeURIComponent(generationId)}/captions?format=${format}`;
}

export async function extractDocumentText(file) {
  const form = new FormData();
  form.append('file', file);
  return requestJson('/api/extract-text', {
    method: 'POST',
    body: form,
  });
}

export function fetchHistory(search = '') {
  const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
  return requestJson(`/api/history${qs}`);
}

export function renameHistoryItem(id, title) {
  return requestJson(`/api/history/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title }),
  });
}

export function deleteHistoryItem(id) {
  return requestJson(`/api/history/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export function fetchProviderStatus() {
  return requestJson('/api/provider/status');
}

export function previewVoiceUrl(voiceId) {
  return `${API_BASE}/api/voices/${encodeURIComponent(voiceId)}/preview`;
}

export function fetchSettings() {
  return requestJson('/api/settings');
}

export function updateSettings(updates) {
  return requestJson('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(updates),
  });
}

export function syncUser() {
  return requestJson('/api/auth/sync', { method: 'POST' });
}

export function fetchCurrentUser() {
  return requestJson('/api/auth/me');
}

export function logoutUser() {
  return requestJson('/api/auth/logout', {
    method: 'POST',
  });
}

// ---------------------------------------------------------------------------
// Voice cloning (instant voice cloning)
// ---------------------------------------------------------------------------

export function fetchVoiceProfiles() {
  return requestJson('/api/voice-cloning/profiles');
}

/** formData fields: name, language, transcription?, remove_background_noise, consent, sample (File) */
export function cloneVoice(formData) {
  return requestJson('/api/voice-cloning/profiles', {
    method: 'POST',
    body: formData,
  });
}

export function deleteVoiceProfile(voiceId) {
  return requestJson(`/api/voice-cloning/profiles/${encodeURIComponent(voiceId)}`, {
    method: 'DELETE',
  });
}
