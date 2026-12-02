// Passkeys (WebAuthn) checked with the platform's own WebCrypto: no outside library. Pure functions, no storage.
// We ask for no attestation ("none"), so saving a passkey is trusted because the person is already signed in (by their
// private link); signing in with it later is a signature check against the public key saved then.
// Keys: ES256 (P-256, what phones and iPads make) and RS256 (some Windows laptops).
const enc = new TextEncoder(), dec = new TextDecoder();
/** This site as passkeys see it: the page origin and its host name (the relying party id). */
export const site = request => { const u = new URL(request.url); return { origin: u.origin, rpId: u.hostname }; };
export class PasskeyError extends Error { constructor(code) { super(code); this.code = code; } }
const bad = code => { throw new PasskeyError(code); };

export const b64u = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export function unb64u(s) {
  s = String(s ?? '');
  if (!/^[A-Za-z0-9_-]*$/.test(s)) bad('bad-encoding');
  return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
}
const sha = async bytes => new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

/** Just enough CBOR (RFC 8949) for attestation objects and COSE keys: ints, byte/text strings, arrays, maps. */
export function cbor(bytes) {
  let at = 0;
  const need = n => { if (at + n > bytes.length) bad('bad-cbor'); };
  const len = info => {
    if (info < 24) return info;
    const n = { 24: 1, 25: 2, 26: 4 }[info]; if (!n) bad('bad-cbor');
    need(n); let v = 0; for (let i = 0; i < n; i++) v = v * 256 + bytes[at++]; return v;
  };
  const item = depth => {
    if (depth > 8) bad('bad-cbor');
    need(1); const b = bytes[at++], type = b >> 5, n = len(b & 31);
    if (type === 0) return n;
    if (type === 1) return -1 - n;
    if (type === 2) { need(n); return bytes.slice(at, at += n); }
    if (type === 3) { need(n); return dec.decode(bytes.slice(at, at += n)); }
    if (type === 4) return Array.from({ length: n }, () => item(depth + 1));
    if (type === 5) { const m = new Map(); for (let i = 0; i < n; i++) { const k = item(depth + 1); m.set(k, item(depth + 1)); } return m; }
    return bad('bad-cbor');
  };
  const v = item(0);
  return { value: v, end: at };
}

/** authenticatorData → { rpIdHash, up, uv, count, cred?: { id, key (COSE map) } } */
export function parseAuthData(a) {
  if (a.length < 37) bad('bad-authdata');
  const flags = a[32], count = ((a[33] << 24) >>> 0) + (a[34] << 16) + (a[35] << 8) + a[36];
  const out = { rpIdHash: a.slice(0, 32), up: !!(flags & 1), uv: !!(flags & 4), count };
  if (flags & 64) {                                     // attested credential data follows
    if (a.length < 55) bad('bad-authdata');
    const n = (a[53] << 8) + a[54];
    if (n < 16 || n > 1023 || a.length < 55 + n + 1) bad('bad-authdata');
    const id = a.slice(55, 55 + n), { value } = cbor(a.slice(55 + n));
    if (!(value instanceof Map)) bad('bad-key');
    out.cred = { id, key: value };
  }
  return out;
}

/** A COSE public key → { alg, jwk } for WebCrypto; only ES256 and RS256. */
export function coseToJwk(m) {
  const kty = m.get(1), alg = m.get(3);
  if (kty === 2 && alg === -7 && m.get(-1) === 1 && m.get(-2)?.length === 32 && m.get(-3)?.length === 32)
    return { alg: -7, jwk: { kty: 'EC', crv: 'P-256', x: b64u(m.get(-2)), y: b64u(m.get(-3)) } };
  if (kty === 3 && alg === -257 && m.get(-1)?.length >= 256 && m.get(-2)?.length)
    return { alg: -257, jwk: { kty: 'RSA', n: b64u(m.get(-1)), e: b64u(m.get(-2)) } };
  return bad('bad-alg');
}

/** clientDataJSON must be for this site, this kind of call and this challenge. */
function checkClient(cdBytes, type, want) {
  let cd; try { cd = JSON.parse(dec.decode(cdBytes)); } catch { bad('bad-client'); }
  if (cd?.type !== type) bad('bad-client');
  if (cd.challenge !== want.challenge) bad('bad-challenge');
  if (cd.origin !== want.origin) bad('bad-origin');
  if (cd.crossOrigin === true) bad('bad-origin');
  return cd;
}
// User presence (UP) is required; user verification (UV) is not: the browser asks 'preferred', and a device with no screen lock
// already holds the 90-day sign-in cookie, so refusing such a device would add little.
async function checkRp(ad, rpId) { if (!same(ad.rpIdHash, await sha(enc.encode(rpId)))) bad('bad-rp'); if (!ad.up) bad('not-present'); }

/**
 * A new passkey from navigator.credentials.create(): { clientDataJSON, attestationObject } (base64url).
 * want = { challenge, origin, rpId } → { id, alg, jwk, count }
 */
export async function readRegistration(r, want) {
  checkClient(unb64u(r?.clientDataJSON), 'webauthn.create', want);
  const { value: att } = cbor(unb64u(r?.attestationObject));
  if (!(att instanceof Map) || !(att.get('authData') instanceof Uint8Array)) bad('bad-attestation');
  const ad = parseAuthData(att.get('authData'));
  await checkRp(ad, want.rpId);
  if (!ad.cred) bad('bad-attestation');
  const { alg, jwk } = coseToJwk(ad.cred.key);
  return { id: b64u(ad.cred.id), alg, jwk, count: ad.count };
}

/** ECDSA signatures arrive DER-encoded; WebCrypto wants r ‖ s, 32 bytes each. */
export function derToRaw(der) {
  const fail = () => bad('bad-signature');
  if (der[0] !== 0x30) fail();
  let at = 2; if (der[1] & 0x80) at = 2 + (der[1] & 0x7f);
  const part = () => {
    if (der[at] !== 0x02) fail();
    const n = der[at + 1]; let v = der.slice(at + 2, at + 2 + n); at += 2 + n;
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    if (v.length > 32) fail();
    const out = new Uint8Array(32); out.set(v, 32 - v.length); return out;
  };
  const r = part(), s = part(), raw = new Uint8Array(64); raw.set(r); raw.set(s, 32); return raw;
}

/**
 * Signing in: navigator.credentials.get() → { clientDataJSON, authenticatorData, signature } (base64url), checked
 * against a saved key { alg, jwk, count }. Returns the new signature count (0 for keys that don't count).
 */
export async function checkAssertion(r, saved, want) {
  const cdBytes = unb64u(r?.clientDataJSON), adBytes = unb64u(r?.authenticatorData), sig = unb64u(r?.signature);
  checkClient(cdBytes, 'webauthn.get', want);
  const ad = parseAuthData(adBytes);
  await checkRp(ad, want.rpId);
  const data = new Uint8Array(adBytes.length + 32); data.set(adBytes); data.set(await sha(cdBytes), adBytes.length);
  let ok;
  if (saved.alg === -7) {
    const k = await crypto.subtle.importKey('jwk', saved.jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, derToRaw(sig), data);
  } else if (saved.alg === -257) {
    const k = await crypto.subtle.importKey('jwk', saved.jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', k, sig, data);
  } else bad('bad-alg');
  if (!ok) bad('bad-signature');
  if ((saved.count || ad.count) && ad.count <= (saved.count || 0)) bad('cloned');     // a counting key went backwards
  return ad.count;
}
