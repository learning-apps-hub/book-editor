// Passkeys in the browser: save one on this device (signed in, from the private link or Settings), or sign in with one.
// Lives under /signin/ so the sign-in page can load it before anyone is signed in; the app imports it from here too.
const b64u = buf => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));

/** Can this browser make and use passkeys at all? (Very old phones can't; they keep using links.) */
export const canPasskey = () => typeof window !== 'undefined' && !!window.PublicKeyCredential && !!navigator.credentials?.create;

async function call(url, body) {
  const r = await fetch(url, { method: 'POST', cache: 'no-store', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const isJson = (r.headers.get('content-type') || '').includes('application/json'), d = isJson ? await r.json().catch(() => ({})) : {};
  if (!r.ok || !isJson) { const e = new Error(d.error || 'http'); e.code = d.error || (isJson ? 'server' : 'off'); throw e; }
  return d;
}
/** The person closed the phone's own passkey sheet: not an error to show. */
export const cancelled = e => e?.name === 'NotAllowedError' || e?.name === 'AbortError';

/** Saves a passkey for the signed-in person. Resolves { passkeys } or { already: true } when this device has one. */
export async function savePasskey() {
  const o = await call('/api/passkey', { action: 'begin' });
  let cred;
  try {
    cred = await navigator.credentials.create({ publicKey: {
      challenge: unb64u(o.challenge), rp: o.rp,
      user: { id: unb64u(o.user.id), name: o.user.name, displayName: o.user.displayName },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'preferred' },
      excludeCredentials: (o.exclude || []).map(id => ({ type: 'public-key', id: unb64u(id) })),
      attestation: 'none', timeout: 180000,
    } });
  } catch (e) { if (e?.name === 'InvalidStateError') return { already: true }; throw e; }
  return call('/api/passkey', { action: 'finish', clientDataJSON: b64u(cred.response.clientDataJSON), attestationObject: b64u(cred.response.attestationObject) });
}

/** Signs in with a passkey this device (or the person's phone) holds; the server sets the sign-in cookie. */
export async function passkeySignIn() {
  const o = await call('/signin/api', { action: 'pk-begin' });
  const cred = await navigator.credentials.get({ publicKey: { challenge: unb64u(o.challenge), rpId: o.rpId, userVerification: 'preferred', timeout: 180000 } });
  const r = cred.response;
  return call('/signin/api', { action: 'pk-login', id: b64u(cred.rawId), clientDataJSON: b64u(r.clientDataJSON), authenticatorData: b64u(r.authenticatorData), signature: b64u(r.signature) });
}
