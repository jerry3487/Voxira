/**
 * Pure text metrics, chunk preview, validation, and formatting utilities.
 * Shared across workspace UI and unit tests.
 */

export const MAX_TEXT_LENGTH = 50000;
export const DEFAULT_CHUNK_LIMIT = 400;

/**
 * Count non-empty words in input text.
 * @param {string} text
 * @returns {number}
 */
export function countWords(text) {
  if (!text || typeof text !== 'string') return 0;
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Count paragraphs separated by blank lines or line breaks.
 * @param {string} text
 * @returns {number}
 */
export function countParagraphs(text) {
  if (!text || typeof text !== 'string') return 0;
  const parts = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length;
}

/**
 * Estimate speech duration in seconds based on ~150 words/minute baseline,
 * adjusted by speech speed and inter-paragraph pause duration.
 * @param {string} text
 * @param {number} speed
 * @param {number} paragraphPause
 * @returns {number}
 */
export function estimateSpeechDurationSeconds(text, speed = 1.0, paragraphPause = 0.4) {
  const words = countWords(text);
  if (words === 0) return 0;
  const safeSpeed = Math.max(0.5, Math.min(2.0, Number(speed) || 1.0));
  const safePause = Math.max(0, Math.min(3.0, Number(paragraphPause) || 0));
  const paragraphs = Math.max(1, countParagraphs(text));
  const baseWordsPerSecond = 2.5; // ~150 wpm natural speaking rate
  const speakingSeconds = words / (baseWordsPerSecond * safeSpeed);
  const pauseSeconds = Math.max(0, paragraphs - 1) * safePause;
  return Math.max(1, Math.round(speakingSeconds + pauseSeconds));
}

/**
 * Split long-form text into sentence-preserving chunks under maxChars,
 * matching backend chunking rules for accurate chunk count previews.
 * @param {string} text
 * @param {number} maxChars
 * @returns {string[]}
 */
export function splitTextPreviewChunks(text, maxChars = DEFAULT_CHUNK_LIMIT) {
  if (!text || typeof text !== 'string') return [];
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];

  const paragraphs = clean
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

  const chunks = [];
  for (const para of paragraphs) {
    if (para.length <= maxChars) {
      chunks.push(para);
      continue;
    }
    const sentences = para.match(/[^.!?]+[.!?]*\s*/g) || [para];
    let current = '';
    for (const sentence of sentences) {
      const s = sentence.trim();
      if (!s) continue;
      if ((current + ' ' + s).trim().length <= maxChars) {
        current = (current + ' ' + s).trim();
      } else {
        if (current) chunks.push(current);
        if (s.length <= maxChars) {
          current = s;
        } else {
          // Hard split overly long sentence at word boundaries
          const words = s.split(/\s+/);
          let part = '';
          for (const w of words) {
            if ((part + ' ' + w).trim().length <= maxChars) {
              part = (part + ' ' + w).trim();
            } else {
              if (part) chunks.push(part);
              part = w;
            }
          }
          current = part;
        }
      }
    }
    if (current) chunks.push(current);
  }
  return chunks;
}

/**
 * Validate TTS input text before submission.
 * @param {string} text
 * @returns {{ valid: boolean, error: string | null }}
 */
export function validateTtsInput(text) {
  if (!text || typeof text !== 'string' || !text.trim()) {
    return { valid: false, error: 'Please enter or paste text before generating speech.' };
  }
  if (text.length > MAX_TEXT_LENGTH) {
    return {
      valid: false,
      error: `Text exceeds the ${MAX_TEXT_LENGTH.toLocaleString()} character limit.`,
    };
  }
  return { valid: true, error: null };
}

/**
 * Format seconds as MM:SS or H:MM:SS.
 * @param {number} seconds
 * @returns {string}
 */
export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Format total accumulated seconds cleanly for dashboard summary.
 * @param {number} seconds
 * @returns {string}
 */
export function formatTotalDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
  const total = Math.round(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

/**
 * Filter voice list by search query, language, gender, and engine.
 * @param {Array} voices
 * @param {{ search?: string, language?: string, gender?: string, engine?: string }} filters
 * @returns {Array}
 */
export function filterVoices(voices, filters = {}) {
  if (!Array.isArray(voices)) return [];
  const q = (filters.search || '').trim().toLowerCase();
  const lang = filters.language || 'all';
  const gender = filters.gender || 'all';
  const engine = filters.engine || 'all';

  return voices.filter((voice) => {
    if (lang !== 'all' && voice.language_code !== lang) return false;
    if (gender !== 'all' && voice.gender !== gender) return false;
    if (engine !== 'all' && voice.engine !== engine) return false;
    if (q) {
      const hay = `${voice.name} ${voice.language} ${voice.style} ${voice.engine_name} ${voice.id}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
