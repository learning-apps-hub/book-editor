// A made-up passkey authenticator with real keys, for tests only (webauthn.test, people.test).
import { b64u, unb64u } from '../webauthn.js';
const enc = new TextEncoder();
const sha = async b => new Uint8Array(await crypto.subtle.digest('SHA-256', b));
const cat = (...a) => { const o = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

// ---- a tiny CBOR writer for the fake authenticator ----
function head(type, len) {
  if (len < 24) return [type << 5 | len];
  if (len < 256) return [type << 5 | 24, len];
  if (len < 65536) return [type << 5 | 25, len >> 8, len & 255];
  return [type << 5 | 26, len >>> 24, (len >> 16) & 255, (len >> 8) & 255, len & 255];
}
export function W(v) {
  if (typeof v === 'number') return new Uint8Array(v >= 0 ? head(0, v) : head(1, -1 - v));
  if (v instanceof Uint8Array) return cat(new Uint8Array(head(2, v.length)), v);
  if (typeof v === 'string') { const b = enc.encode(v); return cat(new Uint8Array(head(3, b.length)), b); }
  if (Array.isArray(v)) return cat(new Uint8Array(head(4, v.length)), ...v.map(W));
  if (v instanceof Map) return cat(new Uint8Array(head(5, v.size)), ...[...v].flatMap(([k, x]) => [W(k), W(x)]));
  throw new Error('cbor ' + v);
}
export const rawToDer = raw => {
  const int = b => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; b = b.slice(i); if (b[0] & 0x80) b = cat(new Uint8Array([0]), b); return cat(new Uint8Array([2, b.length]), b); };
  const body = cat(int(raw.slice(0, 32)), int(raw.slice(32)));
  return cat(new Uint8Array([0x30, body.length]), body);
};

export const RP = 'dev.example.test', ORIGIN = 'https://' + RP;
export async function authenticator(kind = 'ec', site = {}) {
  const RPx = site.rp || RP, ORx = site.origin || ORIGIN;
  const algo = kind === 'ec' ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' };
  const keys = await crypto.subtle.generateKey(algo, true, ['sign', 'verify']);
  const j = await crypto.subtle.exportKey('jwk', keys.publicKey);
  const cose = kind === 'ec' ? new Map([[1, 2], [3, -7], [-1, 1], [-2, unb64u(j.x)], [-3, unb64u(j.y)]])
    : new Map([[1, 3], [3, -257], [-1, unb64u(j.n)], [-2, unb64u(j.e)]]);
  const id = site.id || crypto.getRandomValues(new Uint8Array(20));
  let count = 0;
  const auth = async (flags, extra = new Uint8Array(0), rp = RPx, c = count) =>
    cat(await sha(enc.encode(rp)), new Uint8Array([flags, c >>> 24, (c >> 16) & 255, (c >> 8) & 255, c & 255]), extra);
  return {
    id,
    async create(challenge, o = {}) {
      const cd = enc.encode(JSON.stringify({ type: o.type || 'webauthn.create', challenge, origin: o.origin || ORx }));
      const attested = cat(new Uint8Array(16), new Uint8Array([0, id.length]), id, W(cose));
      const ad = await auth(o.flags ?? 0x45, attested, o.rp);
      return { clientDataJSON: b64u(cd), attestationObject: b64u(W(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', ad]]))) };
    },
    async get(challenge, o = {}) {
      if (o.counting) count++;
      const cd = enc.encode(JSON.stringify({ type: 'webauthn.get', challenge, origin: o.origin || ORx }));
      const ad = await auth(o.flags ?? 0x05, undefined, o.rp, o.count ?? count);
      const data = cat(ad, await sha(cd));
      let sig = new Uint8Array(await crypto.subtle.sign(kind === 'ec' ? { name: 'ECDSA', hash: 'SHA-256' } : 'RSASSA-PKCS1-v1_5', keys.privateKey, data));
      if (kind === 'ec') sig = rawToDer(sig);
      if (o.tamper) sig[sig.length - 3] ^= 1;
      return { clientDataJSON: b64u(cd), authenticatorData: b64u(ad), signature: b64u(sig) };
    },
  };
}

