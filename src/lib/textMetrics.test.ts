import test from 'node:test';
import assert from 'node:assert/strict';
import {
  countWords,
  countParagraphs,
  estimateSpeechDurationSeconds,
  splitTextPreviewChunks,
  validateTtsInput,
  formatDuration,
  formatTotalDuration,
  filterVoices,
  MAX_TEXT_LENGTH,
} from './textMetrics.js';

test('countWords handles empty, whitespace, and multi-line strings', () => {
  assert.equal(countWords(''), 0);
  assert.equal(countWords('   \n\t '), 0);
  assert.equal(countWords('Hello local speech engine.'), 4);
  assert.equal(countWords('One\nTwo   Three'), 3);
});

test('countParagraphs counts blank-line separated blocks', () => {
  assert.equal(countParagraphs(''), 0);
  assert.equal(countParagraphs('Single paragraph.'), 1);
  assert.equal(countParagraphs('First.\n\nSecond.\n\nThird.'), 3);
});

test('estimateSpeechDurationSeconds scales with speed and paragraph pauses', () => {
  const sample = Array(50).fill('word').join(' ');
  const normal = estimateSpeechDurationSeconds(sample, 1.0, 0);
  const fast = estimateSpeechDurationSeconds(sample, 2.0, 0);
  assert.equal(normal, 20);
  assert.equal(fast, 10);

  const twoParas = `${sample}\n\n${sample}`;
  const withPause = estimateSpeechDurationSeconds(twoParas, 1.0, 2.0);
  assert.equal(withPause, 42);
});

test('splitTextPreviewChunks preserves sentences under max char budget', () => {
  const longText =
    'Sentence one is fairly short. Sentence two is also concise. Sentence three adds a bit more length to exceed fifty characters easily.';
  const chunks = splitTextPreviewChunks(longText, 65);
  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 65, `Chunk too long: ${chunk.length}`);
  }
});

test('validateTtsInput rejects empty and oversized inputs', () => {
  assert.equal(validateTtsInput('').valid, false);
  assert.equal(validateTtsInput('   ').valid, false);
  assert.equal(validateTtsInput('Valid speech input.').valid, true);
  assert.equal(validateTtsInput('a'.repeat(MAX_TEXT_LENGTH + 1)).valid, false);
});

test('formatDuration and formatTotalDuration format seconds deterministically', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(65), '1:05');
  assert.equal(formatDuration(3661), '1:01:01');
  assert.equal(formatTotalDuration(45), '45s');
  assert.equal(formatTotalDuration(125), '2m 5s');
  assert.equal(formatTotalDuration(3720), '1h 2m');
});

test('filterVoices filters by search, language, gender, and engine', () => {
  const sampleVoices = [
    { id: 'af_heart', name: 'Heart', language: 'English (US)', language_code: 'en-US', gender: 'Female', style: 'Warm', engine: 'kokoro', engine_name: 'Kokoro-82M' },
    { id: 'am_adam', name: 'Adam', language: 'English (US)', language_code: 'en-US', gender: 'Male', style: 'Narrative', engine: 'kokoro', engine_name: 'Kokoro-82M' },
    { id: 'en_US-lessac-medium', name: 'Lessac', language: 'English (US)', language_code: 'en-US', gender: 'Female', style: 'Neutral', engine: 'piper', engine_name: 'Piper TTS' },
    { id: 'ff_siwis', name: 'Siwis', language: 'French', language_code: 'fr-FR', gender: 'Female', style: 'Clear', engine: 'kokoro', engine_name: 'Kokoro-82M' },
  ];

  assert.equal(filterVoices(sampleVoices, { engine: 'piper' }).length, 1);
  assert.equal(filterVoices(sampleVoices, { gender: 'Male' }).length, 1);
  assert.equal(filterVoices(sampleVoices, { language: 'fr-FR' }).length, 1);
  assert.equal(filterVoices(sampleVoices, { search: 'heart' })[0].id, 'af_heart');
});
