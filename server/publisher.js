// The eBooks publisher's signed requests (docs/publisher-api.md). Server to server only: no cookie, no browser.
// Each request carries a key id, a timestamp, a one-time nonce and an HMAC-SHA-256 signature over the method, the
// path, the sorted query, the body's SHA-256, the timestamp and the nonce. The keys live only in the Pages secret
// PUBLISHER_KEYS ({"<key id>": "<secret>"}; two ids overlap while a key is rotated). A used nonce is kept in R2 for
// a while, so a copied request is refused.
import { HttpError } from './access.js';
import { listAll, deleteAll } from './library.js';

export const WINDOW_S = 300;                                   // a request older or newer than 5 minutes is refused
export const KID_RE = /^[A-Za-z0-9_-]{1,32}$/, NONCE_RE = /^[A-Za-z0-9_-]{16,64}$/, SIG_RE = /^[0-9a-f]{64}$/;
export const MIN_SECRET = 32;
export const noncePrefix = kid => `system/publisher-nonces/${kid}/`;

const enc = new TextEncoder();
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');

/** The configured keys; a key shorter than MIN_SECRET or with a bad id is ignored. */
export function publisherKeys(env) {
  let o;
  try { o = JSON.parse(env.PUBLISHER_KEYS || '{}'); } catch { return {}; }
  return Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {})
    .filter(([k, v]) => KID_RE.test(k) && typeof v === 'string' && v.length >= MIN_SECRET));
}

export const sha256Hex = async data => hex(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? enc.encode(data) : data));

/** The text that is signed. The query is sorted by name, then value, each part percent-encoded. */
export function canonical(method, url, bodyHash, ts, nonce) {
  const u = new URL(url);
  const q = [...u.searchParams].sort(([a, x], [b, y]) => a < b ? -1 : a > b ? 1 : x < y ? -1 : x > y ? 1 : 0)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  return ['BE-PUBLISHER-1', method.toUpperCase(), u.pathname, q, bodyHash, String(ts), nonce].join('\n');
}

export async function sign(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}

function sameHex(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

/** Throws 401 unless this request is signed by a configured key and its nonce is new. `body` = the bytes read. */
export async function verifyPublisher(request, env, body, now = Date.now()) {
  const keys = publisherKeys(env);
  if (!Object.keys(keys).length) throw new HttpError(404, 'not-found');     // no key set: the route is off (and no 5xx alert)
  const h = n => request.headers.get('x-be-publisher-' + n) || '';
  const kid = h('key-id'), tsRaw = h('timestamp'), nonce = h('nonce'), sig = h('signature').toLowerCase();
  if (!KID_RE.test(kid) || !Object.hasOwn(keys, kid)) throw new HttpError(401, 'bad-key');
  if (!/^\d{1,12}$/.test(tsRaw) || Math.abs(now / 1000 - Number(tsRaw)) > WINDOW_S) throw new HttpError(401, 'stale');
  if (!NONCE_RE.test(nonce) || !SIG_RE.test(sig)) throw new HttpError(401, 'bad-signature');
  const want = await sign(keys[kid], canonical(request.method, request.url, await sha256Hex(body), tsRaw, nonce));
  if (!sameHex(want, sig)) throw new HttpError(401, 'bad-signature');
  // Only after a good signature: record the nonce, create-only, so a replay (or a race of two copies) fails.
  const put = await env.LIBRARY.put(noncePrefix(kid) + nonce, '1', { customMetadata: { at: String(Math.floor(now / 1000)) }, onlyIf: { uploadedBefore: new Date(0) } });
  if (put === null) throw new HttpError(401, 'replay');
  return { kid, by: `publisher:${kid}` };
}

/** Nonces older than two windows can no longer be replayed (the timestamp check refuses them): drop them. */
export async function sweepNonces(env, kid, now = Date.now()) {
  const cut = now / 1000 - 2 * WINDOW_S;
  const old = (await listAll(env, noncePrefix(kid), true)).filter(o => !(Number(o.customMetadata?.at) > cut)).map(o => o.key);
  await deleteAll(env, old);
}
