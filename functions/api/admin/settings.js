// /api/admin/settings — the creator's app settings (server/settings.js). Admins only.
//   GET                         → { templates: [ids Book Editor offers; [] = all] }
//   PUT { templates: [ids] }    → the same, as saved
import { sameOrigin, HttpError, json, errorResponse } from '../../../server/access.js';
import { requireAdmin } from '../../../server/session.js';
import { readSettings, writeSettings } from '../../../server/settings.js';

export async function onRequestGet({ request, env }) {
  try {
    await requireAdmin(request, env);
    return json((await readSettings(env)).settings);
  } catch (e) { return errorResponse(e); }
}

export async function onRequestPut({ request, env }) {
  try {
    sameOrigin(request);
    await requireAdmin(request, env);
    if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw new HttpError(415, 'json-only');
    let body; try { body = JSON.parse(await request.text()); } catch { throw new HttpError(400, 'bad-json'); }
    if (!body || !Array.isArray(body.templates)) throw new HttpError(400, 'bad-templates');
    const { etag } = await readSettings(env);
    return json(await writeSettings(env, { templates: body.templates }, etag));
  } catch (e) { return errorResponse(e); }
}
