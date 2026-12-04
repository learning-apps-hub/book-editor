// GET /api/me → who is signed in and what they may do. Used by the Settings screen.
// `templates`: the eBooks templates the creator offers (server/settings.js); left out when none are ticked (= all).
import { json, errorResponse } from '../../server/access.js';
import { requireUser, readCreds } from '../../server/session.js';
import { readSettings } from '../../server/settings.js';

export async function onRequestGet({ request, env }) {
  try {
    const me = await requireUser(request, env);
    const c = await readCreds(env, me.email);
    const out = { email: me.email, role: me.role, name: me.name || '', hasPasscode: !!c?.pass, passkeys: (c?.passkeys || []).length, ...(me.preset?.ui ? { ui: me.preset.ui } : {}) };
    if (me.role === 'admin' && env.GOOGLE_USERS_URL) out.googleUsersUrl = env.GOOGLE_USERS_URL;
    const { templates } = (await readSettings(env)).settings;
    if (templates.length) out.templates = templates;
    return json(out);
  } catch (e) { return errorResponse(e); }
}
