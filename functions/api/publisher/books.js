// /api/publisher/books — eBooks publishes a book straight to chosen readers (Owner approved 6 Dec 2026). Server to
// server only: every request is signed (server/publisher.js, docs/publisher-api.md); cookies are never looked at.
//   POST { action: 'begin', id, bookVersion }   → { v }  a new upload slot
//   PUT  ?id=&v=&path=   (the file's bytes)     → { ok } book.json, story.json, pictures/… (never into the live copy)
//   POST { action: 'commit', id, v, access }    → { ok, id, bookVersion }  checks the whole book, puts it in the
//        Library and sets who may see it, in one index write. access = { email: 'read' | 'edit' }, each email on the
//        People list; one bad entry refuses the whole commit and nothing changes. A repeated commit of the live slot
//        is harmless (same book, same access).
// It cannot read the Library, delete a book, change People, toys, voices or settings.
import { readPeople, cleanEmail, HttpError, json, errorResponse } from '../../../server/access.js';
import { readIndex, commitUpload, bookPrefix, typeOf, ID_RE, V_RE, PATH_RE, MAX_FILE } from '../../../server/library.js';
import { verifyPublisher, sweepNonces } from '../../../server/publisher.js';

const MAX_JSON = 64 * 1024, MAX_ACCESS = 200;
const stamp = () => new Date().toISOString().replace(/\D/g, '').slice(0, 14);
const rand6 = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
const cleanId = x => { const id = String(x ?? ''); if (!ID_RE.test(id)) throw new HttpError(400, 'bad-book'); return id; };

async function readBody(request, max) {
  if (Number(request.headers.get('content-length') || 0) > max) throw new HttpError(413, 'too-big');
  const data = await request.arrayBuffer();
  if (data.byteLength > max) throw new HttpError(413, 'too-big');
  return data;
}

/** The access map exactly as sent, or 400: every email valid and on the People list, every value read or edit. */
async function strictAccess(env, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new HttpError(400, 'bad-access');
  const entries = Object.entries(raw);
  if (entries.length > MAX_ACCESS) throw new HttpError(400, 'bad-access');
  const { people } = await readPeople(env), listed = new Set(people.map(p => p.email));
  const out = {};
  for (const [k, val] of entries) {
    const email = cleanEmail(k);
    if (!email || !listed.has(email) || (val !== 'read' && val !== 'edit') || email in out) throw new HttpError(400, 'bad-access');
    out[email] = val;
  }
  return out;
}

export async function onRequestPost({ request, env }) {
  try {
    const data = await readBody(request, MAX_JSON);
    const { kid, by } = await verifyPublisher(request, env, data);
    if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw new HttpError(415, 'json-only');
    let b; try { b = JSON.parse(new TextDecoder().decode(data)); } catch { throw new HttpError(400, 'bad-json'); }
    const id = cleanId(b?.id);
    if (b.action === 'begin') {
      const n = Math.max(1, Math.min(999999, Math.floor(Number(b.bookVersion) || 1)));
      return json({ v: `v${n}-${stamp()}-${rand6()}` });
    }
    if (b.action === 'commit') {
      const access = await strictAccess(env, b.access);          // before anything is written
      const entry = await commitUpload(env, id, String(b.v || ''), { by, access });
      try { await sweepNonces(env, kid); } catch { /* old nonces go next time */ }
      return json({ ok: true, id: entry.id, bookVersion: entry.bookVersion });
    }
    throw new HttpError(400, 'bad-action');
  } catch (e) { return errorResponse(e); }
}

export async function onRequestPut({ request, env }) {
  try {
    const data = await readBody(request, MAX_FILE);
    await verifyPublisher(request, env, data);
    const q = new URL(request.url).searchParams, id = cleanId(q.get('id')), v = String(q.get('v') || ''), path = String(q.get('path') || '');
    if (!V_RE.test(v)) throw new HttpError(400, 'bad-upload');
    if (!PATH_RE.test(path)) throw new HttpError(400, 'bad-path');
    if (!data.byteLength) throw new HttpError(400, 'empty-file');
    const { books } = await readIndex(env);
    if (books.some(x => x.id === id && x.v === v)) throw new HttpError(409, 'live-copy');   // the live copy only changes by a new commit
    await env.LIBRARY.put(bookPrefix(id, v) + path, data, { httpMetadata: { contentType: typeOf(path) } });
    return json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
