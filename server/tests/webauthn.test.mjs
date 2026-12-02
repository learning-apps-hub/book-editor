// node server/tests/webauthn.test.mjs — passkey checks against a made-up authenticator with real keys.
import { webcrypto } from 'node:crypto';
if (!globalThis.crypto) globalThis.crypto = webcrypto;
const { readRegistration, checkAssertion, derToRaw, cbor, b64u, unb64u, PasskeyError } = await import('../webauthn.js');

let n = 0, failed = 0;
const ok = (v, name) => { n++; if (!v) { failed++; console.log('FAIL', name); } };
async function throwsCode(p, code, name) {
  try { await p; ok(false, name + ' (no error)'); } catch (e) { ok(e instanceof PasskeyError && e.code === code, `${name} (${e.code || e.message})`); }
}
const { authenticator, W, rawToDer, RP, ORIGIN } = await import('./fake-authenticator.mjs');

const want = c => ({ challenge: c, origin: ORIGIN, rpId: RP });
const C1 = b64u(crypto.getRandomValues(new Uint8Array(32))), C2 = b64u(crypto.getRandomValues(new Uint8Array(32)));

// CBOR round trip
const back = cbor(W(new Map([[1, 2], [-7, 'x'], ['a', [1, new Uint8Array([9])]]]))).value;
ok(back.get(1) === 2 && back.get(-7) === 'x' && back.get('a')[1][0] === 9, 'cbor reads ints, text, arrays, maps, bytes');
await throwsCode(Promise.resolve().then(() => cbor(new Uint8Array([0x5f]))), 'bad-cbor', 'cbor refuses indefinite length');
await throwsCode(Promise.resolve().then(() => cbor(new Uint8Array([0x58, 10, 1]))), 'bad-cbor', 'cbor refuses a short buffer');

for (const kind of ['ec', 'rsa']) {
  const a = await authenticator(kind);
  const reg = await readRegistration(await a.create(C1), want(C1));
  ok(reg.id === b64u(a.id) && reg.alg === (kind === 'ec' ? -7 : -257) && reg.jwk.kty === (kind === 'ec' ? 'EC' : 'RSA'), `${kind}: registration gives id, alg, key`);
  const count = await checkAssertion(await a.get(C2), reg, want(C2));
  ok(count === 0, `${kind}: a good signature signs in`);
  await throwsCode(checkAssertion(await a.get(C2, { tamper: true }), reg, want(C2)), 'bad-signature', `${kind}: a changed signature is refused`);
  await throwsCode(checkAssertion(await a.get(C1), reg, want(C2)), 'bad-challenge', `${kind}: another challenge is refused`);
  await throwsCode(checkAssertion(await a.get(C2, { origin: 'https://evil.test' }), reg, want(C2)), 'bad-origin', `${kind}: another site is refused`);
  await throwsCode(checkAssertion(await a.get(C2, { rp: 'evil.test' }), reg, want(C2)), 'bad-rp', `${kind}: a key for another site is refused`);
  await throwsCode(checkAssertion(await a.get(C2, { flags: 0x04 }), reg, want(C2)), 'not-present', `${kind}: no user present is refused`);
}

// registration refusals
{
  const a = await authenticator();
  await throwsCode(readRegistration(await a.create(C1, { type: 'webauthn.get' }), want(C1)), 'bad-client', 'registration: a sign-in response is not a registration');
  await throwsCode(readRegistration(await a.create(C1), want(C2)), 'bad-challenge', 'registration: wrong challenge');
  await throwsCode(readRegistration(await a.create(C1, { origin: 'http://' + RP }), want(C1)), 'bad-origin', 'registration: plain http origin');
  await throwsCode(readRegistration(await a.create(C1, { rp: 'evil.test' }), want(C1)), 'bad-rp', 'registration: another site');
  await throwsCode(readRegistration(await a.create(C1, { flags: 0x05 }), want(C1)), 'bad-attestation', 'registration: no key in it');
  await throwsCode(readRegistration({ clientDataJSON: 'not base64!', attestationObject: '' }, want(C1)), 'bad-encoding', 'registration: junk');
}

// signature counters: a key that counts must go up
{
  const a = await authenticator();
  const reg = await readRegistration(await a.create(C1), want(C1));
  const c1 = await checkAssertion(await a.get(C2, { counting: true }), reg, want(C2));
  ok(c1 === 1, 'counter: first sign-in counts 1');
  await throwsCode(checkAssertion(await a.get(C2, { count: 1 }), { ...reg, count: 1 }, want(C2)), 'cloned', 'counter: the same count again is refused');
  ok(await checkAssertion(await a.get(C2, { counting: true }), { ...reg, count: 1 }, want(C2)) === 2, 'counter: a higher count signs in');
}

// DER with leading zeros and short values
{
  const raw = new Uint8Array(64); raw[31] = 5; raw[32] = 0x80; raw[63] = 1;
  ok(derToRaw(rawToDer(raw)).every((x, i) => x === raw[i]), 'DER ↔ raw keeps short and high-bit values');
}

console.log(failed ? `webauthn.test: ${failed} of ${n} FAILED` : `webauthn.test: ${n} passed`);
if (failed) process.exit(1);
