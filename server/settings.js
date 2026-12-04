// The creator's app settings (B10 row …8176): which of eBooks' templates Book Editor offers in the Layout tab's Export to.
//   R2 system/settings.json = { format: 'book-editor-settings', version: 1, templates: [template ids] }
// No ids (or no file) = every template in site/kit/templates.json is offered. Ids eBooks later drops are ignored by the app.
import { HttpError } from './access.js';

const KEY = 'system/settings.json', ID_RE = /^[a-z0-9-]{1,60}$/, MAX_TEMPLATES = 200;

/** Clean settings: unknown keys and bad ids are dropped, never an error. */
export function cleanSettings(x) {
  const t = Array.isArray(x?.templates) ? x.templates.filter(i => typeof i === 'string' && ID_RE.test(i)) : [];
  return { templates: [...new Set(t)].slice(0, MAX_TEMPLATES) };
}
export async function readSettings(env) {
  const obj = await env.LIBRARY.get(KEY);
  if (!obj) return { settings: cleanSettings(null), etag: null };
  let data = null; try { data = await obj.json(); } catch { /* a broken file reads as no settings */ }
  return { settings: cleanSettings(data), etag: obj.etag };
}
/** Replace the settings we read (etag), so two admins saving at once can't undo each other unseen: 409 'changed'. */
export async function writeSettings(env, settings, etag) {
  const clean = cleanSettings(settings);
  const res = await env.LIBRARY.put(KEY, JSON.stringify({ format: 'book-editor-settings', version: 1, ...clean }, null, 1), {
    httpMetadata: { contentType: 'application/json' }, onlyIf: etag ? { etagMatches: etag } : { uploadedBefore: new Date(0) } });
  if (res === null) throw new HttpError(409, 'changed');
  return clean;
}
