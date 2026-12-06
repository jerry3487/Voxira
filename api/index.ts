/**
 * Vercel Function entry point. vercel.json rewrites every /api/* request here,
 * and the Hono app routes it (see server/app.ts).
 */
import app from '../server/app.js';

const handler = (request: Request) => app.fetch(request);

export const GET = handler;
export const POST = handler;
export const PUT = handler;
export const PATCH = handler;
export const DELETE = handler;
export const OPTIONS = handler;
