/** Pure-TypeScript audio helpers: WAV decode/encode, chunk merging, waveform, MP3. */
import { Mp3Encoder } from '@breezystack/lamejs';

export interface Pcm {
  samples: Float32Array;
  sampleRate: number;
}

/** Decode a PCM16 (or float32) WAV file into mono float samples. */
export function decodeWav(buf: Uint8Array): Pcm {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const tag = (o: number) => String.fromCharCode(buf[o], buf[o + 1], buf[o + 2], buf[o + 3]);
  if (buf.length < 12 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('Audio is not a WAV file.');

  let offset = 12;
  let channels = 1;
  let sampleRate = 24000;
  let bits = 16;
  let format = 1;
  while (offset + 8 <= buf.length) {
    const id = tag(offset);
    let size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (id === 'fmt ') {
      format = view.getUint16(body, true);
      channels = view.getUint16(body + 2, true);
      sampleRate = view.getUint32(body + 4, true);
      bits = view.getUint16(body + 14, true);
    } else if (id === 'data') {
      // Streaming encoders sometimes write 0/0xFFFFFFFF as the data size.
      if (size === 0 || body + size > buf.length) size = buf.length - body;
      const bytesPerSample = bits / 8;
      const frames = Math.floor(size / (bytesPerSample * channels));
      const out = new Float32Array(frames);
      for (let i = 0; i < frames; i += 1) {
        let sum = 0;
        for (let ch = 0; ch < channels; ch += 1) {
          const p = body + (i * channels + ch) * bytesPerSample;
          sum += format === 3 && bits === 32 ? view.getFloat32(p, true) : view.getInt16(p, true) / 32768;
        }
        out[i] = sum / channels;
      }
      return { samples: out, sampleRate };
    }
    offset = body + size + (size % 2);
  }
  throw new Error('WAV file has no audio data.');
}

/** Trim long leading/trailing silence so chunk joins sound natural. `start` is the first kept sample. */
function trimEdgeSilence(samples: Float32Array, sampleRate: number, threshold = 0.004, padMs = 35) {
  let first = -1;
  let last = -1;
  for (let i = 0; i < samples.length; i += 1) {
    if (Math.abs(samples[i]) > threshold) {
      if (first < 0) first = i;
      last = i;
    }
  }
  if (first < 0) return { samples: samples.subarray(0, Math.min(samples.length, Math.floor(sampleRate * 0.1))), start: 0 };
  const pad = Math.floor((sampleRate * padMs) / 1000);
  const start = Math.max(0, first - pad);
  return { samples: samples.subarray(start, Math.min(samples.length, last + pad)), start };
}

/** Where each chunk landed in the merged audio, so per-chunk timestamps can be shifted onto one timeline. */
export interface ChunkOffset {
  /** Seconds into the merged audio where this chunk's kept audio begins. */
  start: number;
  /** Seconds trimmed from the start of the chunk's own audio. */
  trimmed: number;
}

/** Concatenate chunks with a short gap between sentences and `paragraphPause` seconds between paragraphs. */
export function mergeChunks(
  chunks: Array<Pcm & { paragraphEnd: boolean }>,
  paragraphPause = 0.4,
): Pcm & { offsets: ChunkOffset[] } {
  if (!chunks.length) throw new Error('No audio chunks were produced.');
  const sampleRate = chunks[0].sampleRate;
  const sentenceGap = Math.floor(sampleRate * 0.08);
  const paraGap = Math.floor(sampleRate * Math.max(0, Math.min(3, paragraphPause)));

  const parts: Float32Array[] = [];
  const offsets: ChunkOffset[] = [];
  let cursor = 0;
  chunks.forEach((chunk, idx) => {
    let samples = chunk.samples;
    if (chunk.sampleRate !== sampleRate) samples = resample(samples, chunk.sampleRate, sampleRate);
    const trimmed = trimEdgeSilence(samples, sampleRate);
    offsets.push({ start: cursor / sampleRate, trimmed: trimmed.start / sampleRate });
    if (trimmed.samples.length) parts.push(trimmed.samples);
    cursor += trimmed.samples.length;
    if (idx < chunks.length - 1) {
      const gap = chunk.paragraphEnd ? paraGap : sentenceGap;
      parts.push(new Float32Array(gap));
      cursor += gap;
    }
  });

  const total = parts.reduce((n, p) => n + p.length, 0);
  if (!total) throw new Error('Generated audio was empty.');
  const merged = new Float32Array(total);
  let pos = 0;
  let peak = 0;
  for (const p of parts) {
    merged.set(p, pos);
    pos += p.length;
  }
  for (let i = 0; i < merged.length; i += 1) peak = Math.max(peak, Math.abs(merged[i]));
  if (peak > 0.98) for (let i = 0; i < merged.length; i += 1) merged[i] = (merged[i] / peak) * 0.95;
  return { samples: merged, sampleRate, offsets };
}

function resample(samples: Float32Array, from: number, to: number): Float32Array {
  const outLen = Math.max(1, Math.round((samples.length * to) / from));
  const out = new Float32Array(outLen);
  const ratio = (samples.length - 1) / Math.max(1, outLen - 1);
  for (let i = 0; i < outLen; i += 1) {
    const x = i * ratio;
    const i0 = Math.floor(x);
    const i1 = Math.min(samples.length - 1, i0 + 1);
    out[i] = samples[i0] + (samples[i1] - samples[i0]) * (x - i0);
  }
  return out;
}

/** Normalised envelope bars (90th-percentile amplitude per segment) for the UI waveform. */
export function computeWaveform(samples: Float32Array, bars = 96): number[] {
  if (!samples.length) return Array(bars).fill(0.05);
  const step = Math.max(1, Math.floor(samples.length / bars));
  const peaks: number[] = [];
  for (let b = 0; b < bars; b += 1) {
    const start = b * step;
    if (start >= samples.length) {
      peaks.push(0.05);
      continue;
    }
    const seg = Array.from(samples.subarray(start, Math.min(samples.length, start + step)), Math.abs).sort((x, y) => x - y);
    const p90 = seg[Math.min(seg.length - 1, Math.floor(seg.length * 0.9))] ?? 0;
    peaks.push(Math.min(1, Math.max(0.04, p90)));
  }
  const max = Math.max(...peaks) || 1;
  return peaks.map((p) => Math.round(Math.max(0.06, p / max) * 1000) / 1000);
}

function toInt16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

export function encodeWav({ samples, sampleRate }: Pcm): Uint8Array {
  const pcm = toInt16(samples);
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const view = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  view.setUint32(4, 36 + pcm.length * 2, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  str(36, 'data');
  view.setUint32(40, pcm.length * 2, true);
  new Int16Array(buf, 44).set(pcm);
  return new Uint8Array(buf);
}

export function encodeMp3({ samples, sampleRate }: Pcm, quality: string = 'high'): Uint8Array {
  const kbps = quality === 'high' ? 128 : 64;
  const encoder = new Mp3Encoder(1, sampleRate, kbps);
  const pcm = toInt16(samples);
  const parts: Uint8Array[] = [];
  for (let i = 0; i < pcm.length; i += 1152) {
    const out = encoder.encodeBuffer(pcm.subarray(i, i + 1152));
    if (out.length) parts.push(new Uint8Array(out));
  }
  const end = encoder.flush();
  if (end.length) parts.push(new Uint8Array(end));
  const total = parts.reduce((n, p) => n + p.length, 0);
  const result = new Uint8Array(total);
  let pos = 0;
  for (const p of parts) {
    result.set(p, pos);
    pos += p.length;
  }
  return result;
}
