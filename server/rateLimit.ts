/**
 * Small in-memory sliding-window limiter. On Vercel each function instance keeps
 * its own window, so this is a best-effort guard against accidental floods.
 */
export class SlidingWindowLimiter {
  private events = new Map<string, number[]>();

  constructor(private maxEvents: number, private windowMs: number) {}

  allow(key: string): boolean {
    const now = Date.now();
    const recent = (this.events.get(key) ?? []).filter((t) => t > now - this.windowMs);
    if (recent.length >= this.maxEvents) {
      this.events.set(key, recent);
      return false;
    }
    recent.push(now);
    this.events.set(key, recent);
    return true;
  }
}

/** Speech generation: 30 requests per 10 minutes per user. */
export const generationLimiter = new SlidingWindowLimiter(30, 10 * 60_000);
/** LLM enhancement: 60 requests per 10 minutes per user. */
export const enhancementLimiter = new SlidingWindowLimiter(60, 10 * 60_000);
/** Speech-to-text: 40 transcriptions per 10 minutes per user. */
export const transcriptionLimiter = new SlidingWindowLimiter(40, 10 * 60_000);
/** Voice design previews: 20 per 10 minutes per user. */
export const designLimiter = new SlidingWindowLimiter(20, 10 * 60_000);
/** Realtime voice sessions: 10 per 10 minutes per user. */
export const realtimeLimiter = new SlidingWindowLimiter(10, 10 * 60_000);
