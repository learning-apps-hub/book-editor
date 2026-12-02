// /api/passkey — the signed-in person saves a passkey on this device, so next time it opens Book Editor without a link.
//   POST { action: 'begin' }  → { challenge, rp: { id, name }, user: { id, name, displayName }, exclude: [ids] }
//   POST { action: 'finish', clientDataJSON, attestationObject } → { ok, passkeys: <how many they have> }
import { sameOrigin, HttpError, json, errorResponse } from '../../server/access.js';
import { requireUser, newChallenge, takeChallenge, userHandle, readCreds, addPasskey } from '../../server/session.js';
import { readRegistration, PasskeyError, site } from '../../server/webauthn.js';

export async function onRequestPost({ request, env }) {
  try {
    sameOrigin(request);
    const me = await requireUser(request, env);
    if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw new HttpError(415, 'json-only');
    const text = await request.text();
    if (text.length > 8192) throw new HttpError(413, 'too-big');
    let b; try { b = JSON.parse(text); } catch { throw new HttpError(400, 'bad-json'); }
    if (b.action === 'begin') {
      const c = await readCreds(env, me.email);
      return json({
        challenge: await newChallenge(env, 'add', me.email),
        rp: { id: site(request).rpId, name: 'Book Editor' },
        user: { id: await userHandle(me.email), name: me.email, displayName: me.name || me.email },
        exclude: (c?.passkeys || []).map(k => k.id),
      });
    }
    if (b.action === 'finish') {
      const ch = await takeChallenge(env, b.clientDataJSON, 'add');
      if (ch.email !== me.email) throw new HttpError(401, 'passkey-expired');
      let key;
      try { key = await readRegistration(b, { challenge: ch.challenge, ...site(request) }); }
      catch (e) { if (e instanceof PasskeyError) throw new HttpError(400, 'passkey-bad'); throw e; }
      await addPasskey(env, me.email, key);
      return json({ ok: true, passkeys: ((await readCreds(env, me.email))?.passkeys || []).length });
    }
    throw new HttpError(400, 'bad-action');
  } catch (e) { return errorResponse(e); }
}
