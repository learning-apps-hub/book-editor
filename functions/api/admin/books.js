// /api/admin/books — the admin's Library: add or replace a book, choose who may see or edit it, remove it.
//   GET                                          → { books: [...every book, with its access map] }
//   POST { action: 'begin', id, bookVersion }    → { v }  a new upload slot for this book
//   PUT  ?id=&v=&path=   (the file's bytes)      → { ok } one file of the upload (book.json, story.json, pictures/…)
//   PUT  ?id=&toy=1      (a PNG or WebP ≤ 2 MB)  → { books }  the book's toy in the holiday scene (replaces the old one)
//   POST { action: 'toy-remove', id }            → { books }
//   POST { action: 'commit', id, v }             → { books }  checks the upload and puts it in the Library (keeps its access)
//   POST { action: 'access', id, access }        → { books }  access = { email: 'read' | 'edit' } (people on the list only)
//   DELETE { id }                                → { books }
// Readers never see this. The book appears to nobody but admins until an admin opens it to someone.
import { sameOrigin, readPeople, cleanEmail, HttpError, json, errorResponse } from '../../../server/access.js';
import { requireAdmin } from '../../../server/session.js';
import {
  readIndex, writeIndex, listAll, deleteAll, commitUpload, bookPrefix, typeOf, toyKey, toyKind, ID_RE, V_RE, PATH_RE, MAX_FILE, MAX_TOY,
} from '../../../server/library.js';

async function body(request) {
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw new HttpError(415, 'json-only');
  const text = await request.text();
  if (text.length > 64 * 1024) throw new HttpError(413, 'too-big');
  try { return JSON.parse(text); } catch { throw new HttpError(400, 'bad-json'); }
}
const cleanId = x => { const id = String(x ?? ''); if (!ID_RE.test(id)) throw new HttpError(400, 'bad-book'); return id; };
const stamp = () => new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const rand6 = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');

export async function onRequestGet({ request, env }) {
  try {
    await requireAdmin(request, env);
    const { books } = await readIndex(env);
    return json({ books: books.map(({ v, ...b }) => b) });
  } catch (e) { return errorResponse(e); }
}

export async function onRequestPut({ request, env }) {
  try {
    sameOrigin(request);
    await requireAdmin(request, env);
    const q = new URL(request.url).searchParams, id = cleanId(q.get('id')), v = String(q.get('v') || ''), path = String(q.get('path') || '');
    if (q.get('toy')) return json({ books: await putToy(env, id, request) });
    if (!V_RE.test(v)) throw new HttpError(400, 'bad-upload');
    if (!PATH_RE.test(path)) throw new HttpError(400, 'bad-path');
    if (Number(request.headers.get('content-length') || 0) > MAX_FILE) throw new HttpError(413, 'too-big');
    const data = await request.arrayBuffer();
    if (!data.byteLength) throw new HttpError(400, 'empty-file');
    if (data.byteLength > MAX_FILE) throw new HttpError(413, 'too-big');
    await env.LIBRARY.put(bookPrefix(id, v) + path, data, { httpMetadata: { contentType: typeOf(path) } });
    return json({ ok: true });
  } catch (e) { return errorResponse(e); }
}

async function putToy(env, id, request) {
  if (Number(request.headers.get('content-length') || 0) > MAX_TOY) throw new HttpError(413, 'too-big');
  const data = await request.arrayBuffer(), kind = toyKind(data);
  if (data.byteLength > MAX_TOY) throw new HttpError(413, 'too-big');
  if (!kind) throw new HttpError(400, 'bad-picture');
  const { books, etag } = await readIndex(env);
  if (!books.some(x => x.id === id)) throw new HttpError(404, 'not-found');
  await env.LIBRARY.put(toyKey(id, kind), data, { httpMetadata: { contentType: typeOf('toy.' + kind) } });
  await env.LIBRARY.delete(toyKey(id, kind === 'png' ? 'webp' : 'png'));
  const next = books.map(x => x.id === id ? { ...x, toy: `${id}/toy.${kind}?${stamp()}` } : x);   // ?stamp: a new toy is never a cached old one
  await writeIndex(env, next, etag);
  return next.map(({ v, ...x }) => x);
}

export async function onRequestPost({ request, env }) {
  try {
    sameOrigin(request);
    const me = await requireAdmin(request, env);
    const b = await body(request);
    const id = cleanId(b.id);
    if (b.action === 'begin') {
      const n = Math.max(1, Math.min(999999, Math.floor(Number(b.bookVersion) || 1)));
      return json({ v: `v${n}-${stamp()}-${rand6()}` });
    }
    if (b.action === 'commit') {
      const entry = await commitUpload(env, id, String(b.v || ''), { by: me.email });
      const { books } = await readIndex(env);
      return json({ books: books.map(({ v, ...x }) => x), added: entry.id });
    }
    if (b.action === 'access') {
      const { people } = await readPeople(env), listed = new Set(people.map(p => p.email));
      const access = {};
      for (const [k, val] of Object.entries(b.access && typeof b.access === 'object' ? b.access : {})) {
        const email = cleanEmail(k);
        if (!email || !listed.has(email)) continue;                 // only people on the list; admins always see everything
        if (val === 'read' || val === 'edit') access[email] = val;
      }
      const { books, etag } = await readIndex(env);
      if (!books.some(x => x.id === id)) throw new HttpError(404, 'not-found');
      const next = books.map(x => x.id === id ? { ...x, access } : x);
      await writeIndex(env, next, etag);
      return json({ books: next.map(({ v, ...x }) => x) });
    }
    if (b.action === 'toy-remove') {
      const { books, etag } = await readIndex(env);
      if (!books.some(x => x.id === id)) throw new HttpError(404, 'not-found');
      await env.LIBRARY.delete([toyKey(id, 'png'), toyKey(id, 'webp')]);
      const next = books.map(({ toy, ...x }) => x.id === id ? x : { ...x, ...(toy ? { toy } : {}) });
      await writeIndex(env, next, etag);
      return json({ books: next.map(({ v, ...x }) => x) });
    }
    throw new HttpError(400, 'bad-action');
  } catch (e) { return errorResponse(e); }
}

export async function onRequestDelete({ request, env }) {
  try {
    sameOrigin(request);
    await requireAdmin(request, env);
    const id = cleanId((await body(request)).id);
    const { books, etag } = await readIndex(env);
    const next = books.filter(x => x.id !== id);
    if (next.length === books.length) throw new HttpError(404, 'not-found');
    await writeIndex(env, next, etag);
    await deleteAll(env, (await listAll(env, `books/${id}/`)).map(o => o.key));
    return json({ books: next.map(({ v, ...x }) => x) });
  } catch (e) { return errorResponse(e); }
}
