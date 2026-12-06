/** Text cleanup, chunking for Inworld's per-request limit, and document text extraction. */
import { CHUNK_MAX_CHARS, MAX_TEXT_CHARS } from './config.js';

export class TextError extends Error {}

export function cleanForSpeech(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '') // markdown headings
    .replace(/^\s*[-*•]\s+/gm, '') // bullets
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .trim();
}

export function validateText(text: unknown): string {
  if (typeof text !== 'string' || !text.trim()) throw new TextError('Text input cannot be empty.');
  const cleaned = cleanForSpeech(text);
  if (!cleaned) throw new TextError('Text input contains no speakable characters.');
  if (cleaned.length > MAX_TEXT_CHARS) {
    throw new TextError(`Text exceeds maximum length of ${MAX_TEXT_CHARS.toLocaleString()} characters.`);
  }
  return cleaned;
}

// Inworld inline markup: [steering] / [non-verbal] tags and SSML-style <break/>, <lang>, <verbatim>.
const MARKUP_RE = /\[[^\]\n]{1,200}\]|<\/?[a-zA-Z][^<>\n]{0,200}>/g;

/** Swap markup for punctuation-free placeholders so sentence splitting never cuts inside a tag. */
function protectMarkup(text: string) {
  const tags: string[] = [];
  const masked = text.replace(MARKUP_RE, (m) => {
    tags.push(m);
    return `\u0000${tags.length - 1}\u0000`;
  });
  const restore = (t: string) => t.replace(/\u0000(\d+)\u0000/g, (_, i) => tags[Number(i)]);
  return { masked, restore };
}

/**
 * Split into sentence-preserving chunks of at most `maxChars`.
 * `paragraphEnd` marks where a paragraph pause belongs (never after the last chunk).
 */
export function splitIntoChunks(text: string, maxChars = CHUNK_MAX_CHARS): Array<{ text: string; paragraphEnd: boolean }> {
  const { masked, restore } = protectMarkup(text);
  const paragraphs = masked.trim().split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  const results: Array<{ text: string; paragraphEnd: boolean }> = [];
  const len = (t: string) => restore(t).length;

  paragraphs.forEach((para, paraIdx) => {
    const chunks: string[] = [];
    if (len(para) <= maxChars) {
      chunks.push(para);
    } else {
      const sentences = para.match(/[^.!?。！？]+[.!?。！？]*\s*/g) ?? [para];
      let current = '';
      for (const raw of sentences) {
        const s = raw.trim();
        if (!s) continue;
        const candidate = current ? `${current} ${s}` : s;
        if (len(candidate) <= maxChars) {
          current = candidate;
          continue;
        }
        if (current) chunks.push(current);
        if (len(s) <= maxChars) {
          current = s;
          continue;
        }
        let part = '';
        for (const word of s.split(/\s+/)) {
          const cand = part ? `${part} ${word}` : word;
          if (len(cand) <= maxChars) part = cand;
          else {
            if (part) chunks.push(part);
            part = len(word) > maxChars ? restore(word).slice(0, maxChars) : word;
          }
        }
        current = part;
      }
      if (current) chunks.push(current);
    }
    const lastPara = paraIdx === paragraphs.length - 1;
    chunks.forEach((chunk, i) =>
      results.push({ text: restore(chunk), paragraphEnd: i === chunks.length - 1 && !lastPara }),
    );
  });
  return results;
}

/** Non-verbal sounds recognised by TTS-2: a tag naming one of these inserts a sound, it is not a style. */
export const NON_VERBAL_TAGS = [
  'breathe', 'sigh', 'gasp', 'pant', 'huff', 'grunt', 'groan', 'moan', 'laugh', 'chuckle', 'giggle',
  'cackle', 'snort', 'scoff', 'cry', 'sob', 'wail', 'whimper', 'whine', 'sniffle', 'sniff', 'shriek',
  'squeal', 'howl', 'clear throat', 'cough', 'sneeze', 'hiccup', 'yawn', 'burp', 'snore', 'choke',
  'gag', 'swallow', 'gulp', 'spit', 'tongue click', 'mouth click', 'mouth sound', 'lip smack', 'kiss',
  'shush', 'raspberry', 'whistle', 'bleh', 'chew', 'slurp', 'babble', 'beatbox', 'growl',
];

const normalizeTag = (t: string) => t.toLowerCase().replace(/[_\-]+/g, ' ').replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
const NON_VERBAL_SET = new Set(NON_VERBAL_TAGS);

function isNonVerbal(tag: string) {
  const n = normalizeTag(tag);
  if (NON_VERBAL_SET.has(n)) return true;
  // Common inflections: [laughs], [sighing], [clears throat], [throat clearing]
  const stem = n.replace(/(ing|es|s)$/g, '');
  return NON_VERBAL_SET.has(stem) || n === 'clears throat' || n === 'throat clearing';
}

/**
 * A TTS-2 steering instruction lasts until the next instruction or [reset], but each chunk is
 * its own Inworld request. Re-state the instruction that is active at the start of every chunk.
 */
export function carrySteering(chunks: string[]): string[] {
  let active: string | null = null;
  return chunks.map((chunk) => {
    const startsWithInstruction = /^\s*\[([^\]]+)\]/.exec(chunk);
    const prefixed = active && !(startsWithInstruction && !isNonVerbal(startsWithInstruction[1])) ? `[${active}] ${chunk}` : chunk;
    for (const m of chunk.matchAll(/\[([^\]\n]+)\]/g)) {
      if (isNonVerbal(m[1])) continue;
      active = normalizeTag(m[1]) === 'reset' ? null : m[1].trim();
    }
    return prefixed;
  });
}

/** Strip inline markup, leaving only the words that are spoken (for titles and search). */
export function stripMarkup(text: string): string {
  return text.replace(MARKUP_RE, ' ').replace(/[ \t]+/g, ' ').replace(/ ([.,!?;:])/g, '$1').replace(/ ?\n ?/g, '\n').trim();
}

export async function extractTextFromDocument(filename: string, content: Uint8Array): Promise<string> {
  const lower = filename.toLowerCase();
  if (/\.(txt|md|csv)$/.test(lower)) {
    let text: string;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(content);
    } catch {
      text = new TextDecoder('latin1').decode(content);
    }
    return cleanForSpeech(text).slice(0, MAX_TEXT_CHARS);
  }
  if (lower.endsWith('.pdf')) {
    const { extractText, getDocumentProxy } = await import('unpdf');
    const pdf = await getDocumentProxy(new Uint8Array(content));
    const { text } = await extractText(pdf, { mergePages: false });
    const pages = (Array.isArray(text) ? text : [text]).map((p) => p.trim()).filter(Boolean);
    return cleanForSpeech(pages.join('\n\n')).slice(0, MAX_TEXT_CHARS);
  }
  throw new TextError('Unsupported file type. Upload a .txt, .md, or .pdf document.');
}
