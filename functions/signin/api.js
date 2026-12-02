// /signin/api — Book Editor's own sign-in (open to everyone; the middleware lets it through).
//   POST { action: 'invite', invite }            → { email, name }      (who the private link is for)
//   POST { action: 'redeem', invite }            → { ok } + cookie      (the link signs them in; it then stops working)
//   POST { action: 'pk-begin' }                  → { challenge, rpId }  (sign in with a passkey: step 1)
//   POST { action: 'pk-login', id, clientDataJSON, authenticatorData, signature } → { ok } + cookie
//   POST { action: 'login', email, passcode }    → { ok } + cookie      (admins, and older accounts that chose one)
// Wrong passcodes lock that email (5 tries) and that network address (20 tries) for 15 minutes; failed passkey
// sign-ins count against the network address.
import { whoIs, cleanEmail, sameOrigin, HttpError, json, errorResponse } from '../../server/access.js';
import {
  readCreds, checkPasscode, emailLock, ipLock, checkLocks, addFailure, clearLock, openInvite, useInvite, makeCookie,
  loginChallenge, openLoginChallenge, seenChallenge, findPasskey, notePasskeyUse,
} from '../../server/session.js';
import { checkAssertion, PasskeyError, site } from '../../server/webauthn.js';

async function body(request) {
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw new HttpError(415, 'json-only');
  const text = await request.text();
  if (text.length > 8192) throw new HttpError(413, 'too-big');
  try { return JSON.parse(text); } catch { throw new HttpError(400, 'bad-json'); }
}
const listed = (email, env) => whoIs(email, env).catch(e => { if (e.status === 403) return null; throw e; });
const signedIn = async (env, email, sv) => { const r = json({ ok: true }); r.headers.append('set-cookie', await makeCookie(env, email, sv)); return r; };

export async function onRequestPost({ request, env }) {
  try {
    sameOrigin(request);
    const b = await body(request);
    if (b.action === 'invite') {
      const inv = await openInvite(env, b.invite), me = await listed(inv.email, env);
      if (!me) throw new HttpError(404, 'invite-bad');
      return json({ email: inv.email, name: me.name || '' });
    }
    if (b.action === 'redeem') {
      const inv = await openInvite(env, b.invite);
      if (!(await listed(inv.email, env))) throw new HttpError(404, 'invite-bad');
      const c = await useInvite(env, inv);
      return signedIn(env, inv.email, c.sv);
    }
    if (b.action === 'pk-begin') {
      await checkLocks(env, [await ipLock(request)]);                  // a read only: nothing is written before sign-in
      return json({ challenge: await loginChallenge(env), rpId: site(request).rpId });
    }
    if (b.action === 'pk-login') {
      const ip = await ipLock(request);
      await checkLocks(env, [ip]);
      const challenge = await openLoginChallenge(env, b.clientDataJSON);
      const found = await findPasskey(env, b.id);
      const me = found && await listed(found.email, env);
      if (!found || !me) { await addFailure(env, [ip]); throw new HttpError(401, 'passkey-unknown'); }
      if (seenChallenge(found.key, challenge)) throw new HttpError(401, 'passkey-expired');
      let count;
      try { count = await checkAssertion(b, found.key, { challenge, ...site(request) }); }
      catch (e) { if (!(e instanceof PasskeyError)) throw e; await addFailure(env, [ip]); throw new HttpError(401, 'passkey-bad'); }
      await notePasskeyUse(env, found.email, found.key.id, count, challenge);
      return signedIn(env, found.email, found.creds.sv);
    }
    if (b.action === 'login') {
      const email = cleanEmail(b.email), passcode = String(b.passcode ?? '');
      if (!email) throw new HttpError(400, 'bad-email');
      if (!passcode || passcode.length > 128) throw new HttpError(401, 'wrong');
      const locks = [await emailLock(email), await ipLock(request)];
      await checkLocks(env, locks);
      const me = await listed(email, env), c = me ? await readCreds(env, email) : null;
      const ok = await checkPasscode(env, passcode, c?.pass);
      if (!ok || !me) { await addFailure(env, locks); throw new HttpError(401, 'wrong'); }
      await clearLock(env, locks[0]);
      return signedIn(env, email, c.sv);
    }
    throw new HttpError(400, 'bad-action');
  } catch (e) { return errorResponse(e); }
}
