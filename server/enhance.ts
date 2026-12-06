/** Optional text refinement before synthesis, powered by Inworld's LLM API. */
import * as inworld from './inworld.js';

export const ENHANCEMENT_PROMPTS: Record<string, string | null> = {
  "Original Text": null,
  "Natural Conversation": "Rewrite the text so it sounds warm, spontaneous, and conversational when spoken aloud. Expand abbreviations into full spoken words, smooth abrupt phrasing, fix grammar and punctuation, and keep the exact meaning. Return only the revised spoken script with no commentary.",
  "Professional Narration": "Polish the text into crisp, authoritative professional narration suitable for a documentary or product briefing. Expand abbreviations, refine sentence flow, add clean paragraph breaks, and correct grammar and punctuation. Return only the revised script.",
  "Storytelling": "Adapt the text for expressive audiobook storytelling. Enhance pacing with natural pauses and vivid cadence, expand abbreviations, fix grammar, and keep the original facts intact. Return only the revised script.",
  "Educational Explanation": "Rewrite the text as a clear, structured educational explanation meant to be listened to. Simplify overly dense clauses, expand abbreviations, improve transitions between ideas, and add helpful paragraph breaks. Return only the revised script.",
  "News Reading": "Format and rewrite the text in concise, objective broadcast news cadence. Ensure numbers, acronyms, and abbreviations read naturally aloud with accurate punctuation. Return only the revised script.",
  "Podcast Script": "Transform the text into an engaging solo podcast host monologue with natural spoken transitions, conversational rhythm, expanded abbreviations, and clean paragraph breaks. Return only the revised script.",
  "Expressive Voice Direction": `You are a voice director preparing a script for Inworld TTS-2. Keep every word of the text exactly as written, but insert performance tags so it sounds human and expressive:
- Steering instructions in square brackets placed before the text they apply to, written in English, lowercase, no punctuation, e.g. [say warmly with a gentle smile], [whisper], [say excitedly], [say slowly with deliberate pauses]. An instruction lasts until the next instruction or [reset], so only add one where the delivery should change.
- Occasional non-verbal sounds where natural: [laugh], [chuckle], [sigh], [breathe], [gasp], [clear throat].
- Pauses with <break time="500ms" /> (at most 20, each at most 10 seconds).
- Emphasis by capitalising a key word.
Do not translate, summarise, or add commentary. Return only the tagged script.`,
};

export const enhancementModes = () => Object.keys(ENHANCEMENT_PROMPTS);

export interface LlmOptions {
  model?: string | null;
  reasoning_effort?: string | null;
}

const effort = (v: unknown): inworld.ReasoningEffort | null => {
  const e = String(v ?? '').toLowerCase();
  return (inworld.REASONING_EFFORTS as readonly string[]).includes(e) ? (e as inworld.ReasoningEffort) : null;
};

export async function enhanceText(text: string, mode: string, opts: LlmOptions | string | null = {}) {
  if (!(mode in ENHANCEMENT_PROMPTS)) throw new Error(`Unsupported enhancement mode: ${mode}`);
  const o: LlmOptions = typeof opts === 'string' || opts === null ? { model: opts } : opts;
  const prompt = ENHANCEMENT_PROMPTS[mode];
  if (!prompt) return { enhanced_text: text, mode, model_used: null, reasoning: null, usage: null, provider: 'inworld' };
  const result = await inworld.chat(prompt, text, { model: o.model, reasoningEffort: effort(o.reasoning_effort) });
  if (!result.text) throw new inworld.InworldError('The language model returned an empty response.');
  return {
    enhanced_text: result.text,
    mode,
    model_used: result.model,
    reasoning: result.reasoning,
    usage: result.usage,
    provider: 'inworld',
  };
}

const SCRIPT_FORMATS: Record<string, string> = {
  narration: 'a single-voice spoken narration',
  podcast: 'a solo podcast monologue',
  story: 'a short story told aloud by a narrator',
  ad: 'a punchy radio/video advertisement voiceover',
  explainer: 'a clear educational explainer',
  dialogue: 'a dialogue between two speakers. Put each line on its own line as "Name: line"',
  lyrics: 'song lyrics with verses and a chorus, separated by blank lines',
};

export const scriptFormats = () => Object.keys(SCRIPT_FORMATS);

/** Write a new speakable script from a brief. */
export async function writeScript(opts: LlmOptions & {
  brief: string;
  format?: string;
  length_words?: number;
  language?: string;
  expressive?: boolean;
  web_search?: boolean;
}) {
  const format = SCRIPT_FORMATS[opts.format || 'narration'] || SCRIPT_FORMATS.narration;
  const words = Math.min(2000, Math.max(30, Number(opts.length_words) || 200));
  const system = [
    `You are a professional scriptwriter. Write ${format} of about ${words} words, meant to be read aloud by a text-to-speech voice.`,
    opts.language && opts.language !== 'auto' ? `Write it in the language with code ${opts.language}.` : 'Write it in the language of the brief.',
    'Use natural spoken rhythm, short paragraphs, and spell out numbers and abbreviations the way they should be spoken.',
    opts.expressive
      ? 'Add Inworld TTS-2 performance tags sparingly: English steering instructions in square brackets before the text they apply to (e.g. [say warmly], [whisper]), and occasional non-verbals like [laugh] or [sigh].'
      : 'Do not include stage directions, tags, or markup.',
    'Return only the script, with no title, notes, or commentary.',
  ].join(' ');
  const result = await inworld.chat(system, opts.brief, {
    model: opts.model,
    reasoningEffort: effort(opts.reasoning_effort),
    temperature: 0.8,
    webSearch: Boolean(opts.web_search),
  });
  if (!result.text) throw new inworld.InworldError('The language model returned an empty response.');
  return { script: result.text, model_used: result.model, reasoning: result.reasoning, usage: result.usage };
}
