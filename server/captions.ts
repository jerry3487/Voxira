/** Word timestamps → caption cues, SRT and WebVTT. */
import type { Word } from './inworld.js';

export interface Cue {
  start: number;
  end: number;
  text: string;
}

/** Group words into readable cues: split at sentence ends, ~7 words, or 3.5 seconds. */
export function wordsToCues(words: Word[], maxWords = 7, maxSeconds = 3.5): Cue[] {
  const cues: Cue[] = [];
  let current: Word[] = [];
  const flush = () => {
    if (!current.length) return;
    cues.push({ start: current[0].start, end: current[current.length - 1].end, text: current.map((w) => w.text).join(' ') });
    current = [];
  };
  for (const w of words) {
    if (current.length && (current.length >= maxWords || w.end - current[0].start > maxSeconds)) flush();
    current.push(w);
    if (/[.!?。！？]["')\]]*$/.test(w.text)) flush();
  }
  flush();
  return cues;
}

const pad = (n: number, width = 2) => String(n).padStart(width, '0');

function stamp(seconds: number, sep: ',' | '.') {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${pad(h)}:${pad(m)}:${pad(s)}${sep}${pad(ms % 1000, 3)}`;
}

export function toSrt(words: Word[]): string {
  return wordsToCues(words)
    .map((c, i) => `${i + 1}\n${stamp(c.start, ',')} --> ${stamp(c.end, ',')}\n${c.text}\n`)
    .join('\n');
}

export function toVtt(words: Word[]): string {
  return `WEBVTT\n\n${wordsToCues(words).map((c) => `${stamp(c.start, '.')} --> ${stamp(c.end, '.')}\n${c.text}\n`).join('\n')}`;
}
