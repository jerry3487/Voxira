import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanForSpeech, splitIntoChunks, validateText } from '../text.js';
import { computeWaveform, decodeWav, encodeMp3, encodeWav, mergeChunks } from '../audio.js';

test('cleanForSpeech strips markdown headings, bullets and bold', () => {
  assert.equal(cleanForSpeech('# Title\n- item one\n**bold** text'), 'Title\nitem one\nbold text');
});

test('validateText rejects empty and over-long input', () => {
  assert.throws(() => validateText('   '));
  assert.throws(() => validateText('a'.repeat(50_001)));
});

test('chunks respect the Inworld limit and mark paragraph ends', () => {
  const longPara = Array.from({ length: 200 }, (_, i) => `Sentence number ${i} is here.`).join(' ');
  const chunks = splitIntoChunks(`Short intro.\n\n${longPara}\n\nOutro.`);
  assert.ok(chunks.every((c) => c.text.length <= 1800));
  assert.equal(chunks[0].paragraphEnd, true);
  assert.equal(chunks.at(-1)!.paragraphEnd, false);
  assert.equal(chunks.filter((c) => c.paragraphEnd).length, 2);
  assert.equal(chunks.map((c) => c.text).join(' ').replace(/\s+/g, ' '), `Short intro. ${longPara} Outro.`);
});

test('WAV encode/decode round trip, merge pauses, waveform and MP3', () => {
  const sampleRate = 24000;
  const tone = new Float32Array(sampleRate).map((_, i) => 0.3 * Math.sin((2 * Math.PI * 220 * i) / sampleRate));
  const decoded = decodeWav(encodeWav({ samples: tone, sampleRate }));
  assert.equal(decoded.sampleRate, sampleRate);
  assert.equal(decoded.samples.length, tone.length);
  assert.ok(Math.abs(decoded.samples[100] - tone[100]) < 1e-3);

  const merged = mergeChunks(
    [{ ...decoded, paragraphEnd: true }, { ...decoded, paragraphEnd: false }],
    0.5,
  );
  const seconds = merged.samples.length / sampleRate;
  assert.ok(seconds > 2.4 && seconds < 2.6, `merged length ${seconds}s`);

  const bars = computeWaveform(merged.samples);
  assert.equal(bars.length, 96);
  assert.ok(Math.max(...bars) === 1);

  const mp3 = encodeMp3(merged);
  assert.ok(mp3.length > 1000);
  assert.equal(mp3[0], 0xff); // MPEG frame sync
});

test('markup survives chunking and steering carries across chunks', async () => {
  const { carrySteering } = await import('../text.js');
  const text = Array.from({ length: 30 }, (_, i) => `Line ${i} goes here. <break time="1.5s" /> [laugh] ok.`).join(' ');
  const chunks = splitIntoChunks(text, 200);
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((c) => !/time="1\. 5s/.test(c.text) && c.text.length <= 200));
  assert.deepEqual(carrySteering(['[shouting] Go! [laugh]', 'next', '[reset] calm', 'end']), ['[shouting] Go! [laugh]', '[shouting] next', '[reset] calm', 'end']);
});

test('captions: SRT and VTT formatting', async () => {
  const { toSrt, toVtt } = await import('../captions.js');
  const words = [
    { text: 'Hello', start: 0, end: 0.4 },
    { text: 'world.', start: 0.4, end: 0.9 },
    { text: 'Next', start: 1.2, end: 1.5 },
  ];
  assert.equal(toSrt(words), '1\n00:00:00,000 --> 00:00:00,900\nHello world.\n\n2\n00:00:01,200 --> 00:00:01,500\nNext\n');
  assert.ok(toVtt(words).startsWith('WEBVTT\n\n00:00:00.000 --> 00:00:00.900\nHello world.'));
});
