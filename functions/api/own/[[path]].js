// Make a book (v0.16.0 B9, row …81d2): her own books, kept in her account (server/own.js has the store and the limits).
//   GET    /api/own                         → { books: [{ id, changed, size }], usage, limits, near }
//   GET    /api/own/<id>                    → the book record
//   PUT    /api/own/<id>                    body = the book record (JSON ≤ 1 MB); a newer copy wins (changed), an older one is refused.
//                                           Photos of this book it no longer uses leave her account; answer.missing = photos it
//                                           names that her account lacks (the device sends them again)
//   GET    /api/own/<id>/photos/<name>      → the photo (JPEG)
//   PUT    /api/own/<id>/photos/<name>      body = the photo (JPEG ≤ 12 MB); header x-photo-size = "<w>x<h>"
//   DELETE /api/own/<id>                    → the book and every photo of it
//   GET    /api/own/layouts                 → { layouts: [...] } her own layouts (row …81ac; server/own.js mergeLayouts)
//   PUT    /api/own/layouts                 body = { layouts: [...] } this device's list (≤ 256 KB); answer = the account's
//                                           list merged with it (per layout the newer copy; deleted ones as dated marks)
// Signed in only; everything is under her own voice id, so nobody else's books can be named.
import { sameOrigin, HttpError, json, errorResponse } from '../../../server/access.js';
import { sessionUser, voiceIdOf } from '../../../server/session.js';
import { listAll, deleteAll } from '../../../server/library.js';
import { MAX_BOOKS, MAX_PHOTOS, MAX_BYTES, MAX_PHOTO, OWN_ID_RE, PHOTO_RE, ownPrefix, bookKey, photoKey, limits, usageOf, nearOf,
  isJpeg, cleanBook, prunePlan, MAX_LAYOUTS, layoutsKey, cleanLayouts, mergeLayouts, liveLayouts } from '../../../server/own.js';

const fail = e => { throw new HttpError(e.status || 400, e.message); };
async function who(request, env, write) {
  if (write) sameOrigin(request);
  const me = await sessionUser(request, env);
  return { me, vid: await voiceIdOf(env, me.email) };
}
const account = async (env, vid) => { const objects = await listAll(env, ownPrefix(vid), true); return { ...usageOf(objects), objects }; };
const answer = (u, extra = {}) => json({ ok: true, ...extra, usage: u, limits: limits(), near: nearOf(u) });
function route(params) {
  const [id, sub, name, ...more] = [].concat(params.path || []);
  if (id === undefined) return { list: true };
  if (id === 'layouts' && sub === undefined) return { layouts: true };
  if (!OWN_ID_RE.test(id) || more.length) throw new HttpError(404, 'not-found');
  if (sub === undefined) return { id };
  if (sub !== 'photos' || !PHOTO_RE.test(name || '')) throw new HttpError(404, 'not-found');
  return { id, name };
}

// Her layouts: one small file, written only when it is still the copy read (R2 etag), so two devices saving at once
// both count; a list over MAX_LAYOUTS live layouts is refused and the device keeps the rest on itself.
async function readLayouts(env, vid) {
  const obj = await env.LIBRARY.get(layoutsKey(vid));
  if (!obj) return { layouts: [], etag: null };
  let d; try { d = await obj.json(); } catch { d = {}; }
  return { layouts: Array.isArray(d.layouts) ? d.layouts : [], etag: obj.etag };
}
async function putLayouts(env, vid, request, len) {
  if (len > 256 * 1024) throw new HttpError(413, 'too-big');
  let mine; try { mine = cleanLayouts(await request.text()); } catch (e) { fail(e); }
  for (let i = 0; i < 4; i++) {
    const { layouts, etag } = await readLayouts(env, vid), all = mergeLayouts(layouts, mine);
    if (liveLayouts(all) > MAX_LAYOUTS && liveLayouts(all) > liveLayouts(layouts)) throw new HttpError(507, 'too-many-layouts');
    const text = JSON.stringify({ layouts: all });
    if (new TextEncoder().encode(text).length > 256 * 1024) throw new HttpError(507, 'too-many-layouts');
    const done = await env.LIBRARY.put(layoutsKey(vid), text, { httpMetadata: { contentType: 'application/json' },
      onlyIf: etag ? { etagMatches: etag } : { uploadedBefore: new Date(0) } });
    if (done) return all;
  }
  throw new HttpError(409, 'busy');
}

export async function onRequestGet({ request, env, params }) {
  try {
    const r = route(params), { vid } = await who(request, env, false);
    if (r.list) { const { usage, books } = await account(env, vid); return answer(usage, { books }); }
    if (r.layouts) return json({ ok: true, layouts: (await readLayouts(env, vid)).layouts });
    const obj = await env.LIBRARY.get(r.name ? photoKey(vid, r.id, r.name) : bookKey(vid, r.id));
    if (!obj) throw new HttpError(404, 'not-found');
    const h = { 'content-type': r.name ? 'image/jpeg' : 'application/json; charset=utf-8', 'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff' };
    if (r.name && obj.customMetadata?.size) h['x-photo-size'] = obj.customMetadata.size;
    return new Response(obj.body, { headers: h });
  } catch (e) { return errorResponse(e); }
}

export async function onRequestPut({ request, env, params }) {
  try {
    const r = route(params);
    if (r.list) throw new HttpError(405, 'method');
    const { vid } = await who(request, env, true);
    const len = Number(request.headers.get('content-length') || 0);
    if (r.layouts) return json({ ok: true, layouts: await putLayouts(env, vid, request, len) });
    const { usage, books, objects } = await account(env, vid);
    if (!r.name) {
      if (len > 1024 * 1024) throw new HttpError(413, 'too-big');
      const text = await request.text();
      let b; try { b = cleanBook(text, r.id); } catch (e) { fail(e); }
      const n = new TextEncoder().encode(text).length;
      const had = books.find(x => x.id === r.id);
      if (!had && usage.books >= MAX_BOOKS) throw new HttpError(507, 'too-many-books');
      if (had && had.changed && had.changed > b.changed) throw new HttpError(409, 'older');   // another device saved later
      const { drop, freed, missing } = prunePlan(objects, vid, r.id, b);   // photos taken out of this book leave her account
      if (usage.bytes - (had?.size || 0) - freed + n > MAX_BYTES) throw new HttpError(507, 'too-full');
      await env.LIBRARY.put(bookKey(vid, r.id), text, { httpMetadata: { contentType: 'application/json' }, customMetadata: { changed: b.changed } });
      if (drop.length) await deleteAll(env, drop);
      const u = { ...usage, books: usage.books + (had ? 0 : 1), photos: usage.photos - drop.length, bytes: usage.bytes - (had?.size || 0) - freed + n };
      return answer(u, { missing });
    }
    if (len > MAX_PHOTO) throw new HttpError(413, 'too-big');
    const size = /^[1-9][0-9]{0,4}x[1-9][0-9]{0,4}$/.test(request.headers.get('x-photo-size') || '') ? request.headers.get('x-photo-size') : '';
    const buf = await request.arrayBuffer();
    if (buf.byteLength > MAX_PHOTO) throw new HttpError(413, 'too-big');
    if (!isJpeg(buf)) throw new HttpError(415, 'not-jpeg');
    const key = photoKey(vid, r.id, r.name);
    const old = objects.find(o => o.key === key);
    if (!old && usage.photos >= MAX_PHOTOS) throw new HttpError(507, 'too-many-photos');
    if (usage.bytes - (old?.size || 0) + buf.byteLength > MAX_BYTES) throw new HttpError(507, 'too-full');
    await env.LIBRARY.put(key, buf, { httpMetadata: { contentType: 'image/jpeg' }, customMetadata: size ? { size } : {} });
    return answer({ ...usage, photos: usage.photos + (old ? 0 : 1), bytes: usage.bytes - (old?.size || 0) + buf.byteLength });
  } catch (e) { return errorResponse(e); }
}

export async function onRequestDelete({ request, env, params }) {
  try {
    const r = route(params);
    if (r.list || r.name || r.layouts) throw new HttpError(405, 'method');
    const { vid } = await who(request, env, true);
    await deleteAll(env, (await listAll(env, `${ownPrefix(vid)}${r.id}/`)).map(o => o.key));
    const { usage } = await account(env, vid);
    return answer(usage);
  } catch (e) { return errorResponse(e); }
}
