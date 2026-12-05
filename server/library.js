// The private Library in R2 (binding LIBRARY): which books there are, and who may see or edit each one.
//   system/library.json      the list: one entry per book, with its `access` map { email: 'read' | 'edit' }
//   books/<id>/<v>/…         a book's files, unpacked (book.json, story.json, pictures/…); <v> = one upload
// Admins see and edit every book. Anyone else sees only the books an admin opened to them.
// "read" = read it in the Library; "edit" = also add it to My shelf, change it and send it back to the author.
import { HttpError } from './access.js';
import { bookPreset } from './preset.js';

const INDEX_KEY = 'system/library.json';
export const MAX_BOOKS = 300, MAX_FILE = 30 * 1024 * 1024;
export const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
export const V_RE = /^v[0-9]{1,6}-[0-9]{14}-[a-z0-9]{6}$/;
// Files a book may hold: its two JSON files and pictures under pictures/<type>/.
export const PATH_RE = /^(book\.json|story\.json|pictures\/[a-z]{1,20}\/[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.(jpe?g|png|webp))$/;
const TYPES = { json: 'application/json; charset=utf-8', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
// A book's optional toy for the holiday scene (v0.12.0): one picture with a clear background, kept beside its versions at
// books/<id>/toy.<png|webp> so a new upload of the book keeps it. Set by an admin (⋯ → Put a toy in the room).
export const TOY_RE = /^toy\.(png|webp)$/, MAX_TOY = 2 * 1024 * 1024;
export const toyKey = (id, ext) => `books/${id}/toy.${ext}`;
/** 'png' | 'webp' | null, from the file's first bytes (never from its name or the header the browser sent). */
export function toyKind(buf) {
  const b = new Uint8Array(buf.slice(0, 12)), s = (i, n) => String.fromCharCode(...b.slice(i, i + n));
  if (b[0] === 0x89 && s(1, 3) === 'PNG') return 'png';
  if (s(0, 4) === 'RIFF' && s(8, 4) === 'WEBP') return 'webp';
  return null;
}
export const typeOf = path => TYPES[path.split('.').pop().toLowerCase()] || 'application/octet-stream';
export const bookPrefix = (id, v) => `books/${id}/${v}/`;

export async function readIndex(env) {
  if (!env.LIBRARY) throw new HttpError(503, 'not-configured');
  const obj = await env.LIBRARY.get(INDEX_KEY);
  if (!obj) return { books: [], etag: null, exists: false };
  const d = await obj.json();
  return { books: Array.isArray(d.books) ? d.books : [], etag: obj.etag, exists: true };
}
export async function writeIndex(env, books, etag) {
  const opts = { httpMetadata: { contentType: 'application/json' } };
  opts.onlyIf = etag ? { etagMatches: etag } : { uploadedBefore: new Date(0) };   // two admins at once must not undo each other
  const res = await env.LIBRARY.put(INDEX_KEY, JSON.stringify({ format: 'book-editor-library-index', version: 1, books }, null, 1), opts);
  if (res === null) throw new HttpError(409, 'changed');
}

/** 'edit' | 'read' | null: what this person may do with this book. */
export function canOn(me, entry) {
  if (!entry || !me) return null;
  if (me.role === 'admin') return 'edit';
  const a = entry.access?.[me.email];
  return a === 'edit' || a === 'read' ? a : null;
}

/** The Library as one person sees it (docs/book-file-format.md §3), plus `can` per book and this person's own preset
 *  (`story` languages, `layout`) where the admin set one. Never shows who else has access or their presets. */
export function libraryFor(me, books) {
  return {
    format: 'book-editor-library', formatVersion: 1,
    books: books.map(b => [b, canOn(me, b)]).filter(([, can]) => can).map(([b, can]) => ({
      id: b.id, bookVersion: b.bookVersion, titles: b.titles, languages: b.languages,
      ...(b.languageNames && Object.keys(b.languageNames).length ? { languageNames: b.languageNames } : {}),
      ...(b.round ? { round: b.round } : {}),
      ...(b.cover ? { cover: b.cover } : {}), ...(b.toy ? { toy: b.toy } : {}), shared: b.shared, bytes: b.bytes, can, ...bookPreset(me.preset, b),
    })),
  };
}

/** Every key under a prefix (R2 lists 1000 at a time). */
export async function listAll(env, prefix, withMeta = false) {
  const out = [];
  let cursor;
  do {
    const r = await env.LIBRARY.list({ prefix, cursor, ...(withMeta ? { include: ['customMetadata'] } : {}) });
    out.push(...r.objects);
    cursor = r.truncated ? r.cursor : undefined;
  } while (cursor);
  return out;
}
export async function deleteAll(env, keys) {
  for (let i = 0; i < keys.length; i += 1000) await env.LIBRARY.delete(keys.slice(i, i + 1000));
}

/** The shelf picture of a book.json (Owner 4 Dec: "the cover picture would be sufficient"): its front cover, else its
 *  first page's picture (colour, small, then colouring, as the reader shows a page); null when it has none. */
export function shelfPicture(book) {
  const P = book?.pictures || {};
  if (typeof P.covers?.front === 'string') return P.covers.front;
  for (const t of ['colour', 'small', 'colouring']) {
    const k = Object.keys(P[t] || {}).filter(n => typeof P[t][n] === 'string').sort((a, b) => Number(a) - Number(b))[0];
    if (k !== undefined) return P[t][k];
  }
  return null;
}

/** The picture paths a book.json lists (same rule as the app's shelf). */
export function picturePaths(book) {
  const out = new Set();
  for (const group of Object.values(book?.pictures || {})) for (const p of Object.values(group || {})) if (typeof p === 'string') out.add(p);
  return [...out];
}

const strMap = (o, max) => Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {})
  .filter(([k, v]) => typeof k === 'string' && k.length <= 40 && typeof v === 'string').slice(0, 60).map(([k, v]) => [k, v.slice(0, max)]));

/** Check an upload slot and put it in the Library (admin upload and the eBooks publisher share this one path).
 *  `access` given → the book's new access map, set in the same index write; left out → the old map stays. */
export async function commitUpload(env, id, v, { by, access } = {}) {
  if (!V_RE.test(v)) throw new HttpError(400, 'bad-upload');
  const pre = bookPrefix(id, v);
  const get = async name => { const o = await env.LIBRARY.get(pre + name); if (!o) throw new HttpError(400, 'missing-' + name.split('.')[0]); return o.json().catch(() => { throw new HttpError(400, 'bad-' + name.split('.')[0]); }); };
  const book = await get('book.json'), story = await get('story.json');
  if (book?.format !== 'book-editor-book') throw new HttpError(400, 'not-a-book');
  if (book.formatVersion !== 1) throw new HttpError(400, 'too-new');
  if (book.id !== id) throw new HttpError(400, 'bad-book');
  if (!Array.isArray(story)) throw new HttpError(400, 'bad-story');
  const files = await listAll(env, pre), have = new Map(files.map(o => [o.key.slice(pre.length), o.size]));
  const pics = picturePaths(book);
  const missing = pics.filter(p => !PATH_RE.test(p) || !have.has(p));
  if (missing.length) throw new HttpError(400, 'missing-pictures');
  const bytes = [...have.values()].reduce((n, s) => n + s, 0);
  const { books, etag } = await readIndex(env);
  const old = books.find(b => b.id === id);
  if (!old && books.length >= MAX_BOOKS) throw new HttpError(400, 'too-many');
  const languages = Array.isArray(book.languages) ? book.languages.filter(l => typeof l === 'string').slice(0, 40) : [];
  const front = shelfPicture(book);   // the shelf shows a picture, never just the name
  const entry = {
    id, v, bookVersion: Number(book.bookVersion) || 1, ...(Number(book.round) > 1 ? { round: Number(book.round) } : {}),
    titles: strMap(book.titles, 200), languages, languageNames: strMap(book.languageNames, 60),
    ...(typeof front === 'string' && have.has(front) ? { cover: `${id}/${front}` } : {}),
    shared: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'), bytes, scenes: story.length,
    access: access || old?.access || {}, ...(old?.toy ? { toy: old.toy } : {}), by,
  };
  await writeIndex(env, old ? books.map(b => b.id === id ? entry : b) : [...books, entry], etag);
  // The new copy is live: drop the old one and any upload that was never finished.
  const stale = (await listAll(env, `books/${id}/`)).map(o => o.key).filter(k => !k.startsWith(pre) && !TOY_RE.test(k.slice(`books/${id}/`.length)) && !k.startsWith(`books/${id}/voices/`));   // toy + voices stay
  await deleteAll(env, stale);
  return entry;
}
