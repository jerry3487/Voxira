/**
 * REST client for VOXIRA Python FastAPI backend.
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

export function startTtsGeneration(payload) {
  return requestJson('/api/tts/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

export function fetchTtsJob(jobId) {
  return requestJson(`/api/tts/jobs/${encodeURIComponent(jobId)}`);
}

export function cancelTtsJob(jobId) {
  return requestJson(`/api/tts/jobs/${encodeURIComponent(jobId)}/cancel`, {
    method: 'POST',
  });
}

export function fetchEnhancementModes() {
  return requestJson('/api/enhance/modes');
}

export function enhanceText(text, mode, model) {
  return requestJson('/api/enhance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, mode, model: model || null }),
  });
}

export function detectTextLanguage(text) {
  return requestJson('/api/detect-language', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });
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

export function fetchModelsStatus() {
  return requestJson('/api/models/status');
}

export function downloadModel(engine, voiceId = null) {
  return requestJson('/api/models/download', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ engine, voice_id: voiceId }),
  });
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
// Voice Cloning & Singing Studio (OpenVoice V2 / Seed-VC)
// ---------------------------------------------------------------------------

export function fetchVoiceProfiles() {
  return requestJson('/api/voice-cloning/profiles');
}

export function createVoiceProfile(data) {
  return requestJson('/api/voice-cloning/profiles', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
}

export function deleteVoiceProfile(profileId) {
  return requestJson(`/api/voice-cloning/profiles/${encodeURIComponent(profileId)}`, {
    method: 'DELETE',
  });
}

export function startVoiceCloning(formData) {
  return requestJson('/api/voice-cloning/generate', {
    method: 'POST',
    body: formData,
  });
}

export function fetchVoiceCloningJob(jobId) {
  return requestJson(`/api/voice-cloning/job/${encodeURIComponent(jobId)}`);
}

export function startSingingConversion(formData) {
  return requestJson('/api/singing/convert', {
    method: 'POST',
    body: formData,
  });
}

export function fetchSingingJob(jobId) {
  return requestJson(`/api/singing/job/${encodeURIComponent(jobId)}`);
}

export function fetchSingingJobs() {
  return requestJson('/api/singing/jobs');
}

