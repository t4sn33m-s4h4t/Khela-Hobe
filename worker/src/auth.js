/** Auth: PBKDF2 password hashing (WebCrypto) + opaque session tokens. */
import { sha256Hex, timingSafeEqual } from './util.js';

const PBKDF2_ITERATIONS = 100000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function b64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function unb64(str) {
  const bin = atob(str);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export async function hashPassword(password, saltB64) {
  const salt = saltB64 ? unb64(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key, 256,
  );
  return { hash: b64(new Uint8Array(bits)), salt: b64(salt) };
}

export async function verifyPassword(password, saltB64, hashB64) {
  const { hash } = await hashPassword(password, saltB64);
  return timingSafeEqual(hash, hashB64);
}

/** Create a session token; only its SHA-256 is stored in the DB. */
export async function newSession() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const token = b64(bytes).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  return { token, tokenHash: await sha256Hex(token), expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString() };
}

export async function sessionHash(token) {
  return sha256Hex(token);
}

/** Extract a Bearer token and resolve it to a user via the store. */
export async function authenticate(request, store) {
  const header = request.headers.get('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/.exec(header);
  if (!match) return null;
  const user = await store.getUserBySessionHash(await sessionHash(match[1]));
  if (!user) return null;
  if (user.session_expires_at && new Date(user.session_expires_at) < new Date()) return null;
  return user;
}

/** Admin check: ADMIN_TOKEN env secret, compared timing-safely. Never hardcode a value. */
export function isAdmin(request, env) {
  const configured = env.ADMIN_TOKEN;
  if (!configured) return false;
  const supplied = request.headers.get('x-admin-token') ?? '';
  return timingSafeEqual(supplied, configured);
}
