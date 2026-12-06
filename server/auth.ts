/**
 * Authentication. Clerk issues session JWTs to the browser (sent as
 * `Authorization: Bearer`); they are verified here and mapped onto a local user.
 *
 * `<audio>` elements cannot send headers, so `/api/auth/sync` also sets a
 * short-lived signed httpOnly "media" cookie that authenticates audio requests.
 */
import { createClerkClient, verifyToken } from '@clerk/backend';
import type { Context, MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { sign, verify } from 'hono/jwt';
import { config } from './config.js';
import {
  createUser,
  getUserByClerkId,
  getUserByEmail,
  getUserById,
  linkUserToClerk,
  type PublicUser,
} from './db.js';

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export type AppEnv = { Variables: { user: PublicUser } };

// ---------------------------------------------------------------------------
// Media cookie (HS256 JWT signed with AUTH_SECRET)
// ---------------------------------------------------------------------------

function authSecret(): string {
  const secret = config.authSecret;
  if (secret.length < 16) throw new HttpError(500, 'AUTH_SECRET is missing or too short on the server.');
  return secret;
}

export async function createMediaToken(userId: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return sign({ sub: userId, iat: now, exp: now + config.sessionTtlHours * 3600 }, authSecret(), 'HS256');
}

async function decodeMediaToken(token: string): Promise<string | null> {
  try {
    const payload = await verify(token, authSecret(), 'HS256');
    return typeof payload.sub === 'string' && payload.sub ? payload.sub : null;
  } catch {
    return null;
  }
}

const cookieOptions = () => ({
  httpOnly: true,
  secure: config.isProduction,
  sameSite: 'Lax' as const,
  path: '/',
});

export async function setMediaCookie(c: Context, userId: string) {
  setCookie(c, config.cookieName, await createMediaToken(userId), {
    ...cookieOptions(),
    maxAge: Math.floor(config.sessionTtlHours * 3600),
  });
}

export function clearMediaCookie(c: Context) {
  deleteCookie(c, config.cookieName, cookieOptions());
}

// ---------------------------------------------------------------------------
// Clerk
// ---------------------------------------------------------------------------

function requestOrigin(c: Context): string | null {
  const host = (c.req.header('x-forwarded-host') || c.req.header('host') || '').split(',')[0].trim();
  if (!host) return null;
  const proto = (c.req.header('x-forwarded-proto') || new URL(c.req.url).protocol.replace(':', '') || 'http')
    .split(',')[0]
    .trim();
  return `${proto}://${host}`;
}

async function verifyClerkToken(token: string, origin: string | null) {
  if (!config.clerkSecretKey) throw new HttpError(503, 'Clerk is not configured on the server.');
  // `azp` must match a known origin (or the origin serving this request) to stop token replay.
  const authorizedParties = [...new Set([...config.corsOrigins, ...(origin ? [origin] : [])])];
  try {
    return await verifyToken(token, { secretKey: config.clerkSecretKey, authorizedParties, clockSkewInMs: 10_000 });
  } catch (err: any) {
    const reason = String(err?.reason || err?.message || '');
    if (/jwk-remote|failed-to-load|fetch failed/i.test(reason)) {
      throw new HttpError(503, 'Could not reach Clerk to verify the session.');
    }
    throw new HttpError(401, err?.message ? `Invalid session token: ${err.message}` : 'Invalid session token.');
  }
}

async function fetchClerkProfile(clerkUserId: string): Promise<{ email: string | null; name: string | null }> {
  try {
    const user = await createClerkClient({ secretKey: config.clerkSecretKey }).users.getUser(clerkUserId);
    const email =
      user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId)?.emailAddress ??
      user.emailAddresses[0]?.emailAddress ??
      null;
    const name = [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || user.username || null;
    return { email, name };
  } catch (err) {
    console.warn('Clerk profile lookup failed:', err);
    return { email: null, name: null };
  }
}

/** Map verified Clerk claims onto a local user record (linking existing accounts by email). */
async function resolveLocalUser(claims: Record<string, any>): Promise<PublicUser> {
  const clerkUserId = String(claims.sub);
  const existing = await getUserByClerkId(clerkUserId);
  if (existing) return existing;

  let email: string | null = claims.email ?? null;
  let name: string | null = claims.name ?? claims.full_name ?? null;
  if (!email) {
    const profile = await fetchClerkProfile(clerkUserId);
    email = profile.email;
    name = name || profile.name;
  }
  if (email) {
    const local = await getUserByEmail(email);
    if (local) {
      await linkUserToClerk(local.id, clerkUserId, name);
      return (await getUserByClerkId(clerkUserId)) ?? local;
    }
  }
  return createUser(name || email || 'VOXIRA User', email || `${clerkUserId}@clerk.local`, clerkUserId);
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

export const requireUser: MiddlewareHandler<AppEnv> = async (c, next) => {
  const header = c.req.header('authorization') || '';
  const bearer = /^bearer\s+/i.test(header) ? header.replace(/^bearer\s+/i, '').trim() : '';

  let user: PublicUser | null = null;
  if (bearer) {
    const claims = await verifyClerkToken(bearer, requestOrigin(c));
    if (!claims.sub) throw new HttpError(401, 'Session token is missing a subject.');
    user = await resolveLocalUser(claims as Record<string, any>);
  } else {
    const cookie = getCookie(c, config.cookieName);
    const userId = cookie ? await decodeMediaToken(cookie) : null;
    if (userId) user = await getUserById(userId);
  }
  if (!user) throw new HttpError(401, 'Not authenticated');
  c.set('user', user);
  await next();
};
