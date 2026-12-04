// Make a book (v0.16.0 B9, row …81d2): her own books and photos, kept in her account. The device (IndexedDB) is where she
// works; every save is also kept here while she is signed in, so the book is on any device she signs in on.
// R2 (binding LIBRARY, private bucket), under her voice id (vid = HMAC(PASS_PEPPER, email), session.js voiceIdOf):
//   own/<vid>/<book id>/book.json          the book record (own.js), as the app saved it; customMetadata { changed }
//   own/<vid>/<book id>/photos/<name>.jpg  a photo, shrunk and saved again as JPEG on her device (no EXIF)
// Only she reads or writes them: the key starts with her own vid, which only her session gives.
// Limits per account: 50 books, 500 photos, 2 GB in all; told when one is near (usage in every answer).

export const MAX_BOOKS = 50, MAX_PHOTOS = 500, MAX_BYTES = 2 * 1024 ** 3;
export const MAX_BOOK_JSON = 1024 * 1024, MAX_PHOTO = 12 * 1024 * 1024;
export const NEAR = 0.9;   // "near a limit" from 90 %
export const OWN_ID_RE = /^own-[a-z0-9]{6}$/, PHOTO_RE = /^p-[a-z0-9]{6}\.jpg$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

export const ownPrefix = vid => `own/${vid}/`;
export const bookKey = (vid, id) => `own/${vid}/${id}/book.json`;
export const photoKey = (vid, id, name) => `own/${vid}/${id}/photos/${name}`;
const KEY_RE = /^own\/[0-9a-f]{16}\/(own-[a-z0-9]{6})\/(book\.json|photos\/p-[a-z0-9]{6}\.jpg)$/;

export const limits = () => ({ books: MAX_BOOKS, photos: MAX_PHOTOS, bytes: MAX_BYTES });

/** What her account holds, from a listing of own/<vid>/: books, photos, bytes, and each book's id + changed. */
export function usageOf(objects) {
  const u = { books: 0, photos: 0, bytes: 0 }, books = [];
  for (const o of objects) {
    const m = KEY_RE.exec(o.key);
    if (!m) continue;
    u.bytes += o.size || 0;
    if (m[2] === 'book.json') { u.books++; books.push({ id: m[1], changed: o.customMetadata?.changed || '', size: o.size || 0 }); }
    else u.photos++;
  }
  books.sort((a, b) => String(b.changed).localeCompare(String(a.changed)));
  return { usage: u, books };
}

/** Which limits are near (≥ 90 %): a list of 'books' | 'photos' | 'bytes'. */
export const nearOf = u => Object.entries(limits()).filter(([k, max]) => u[k] >= max * NEAR).map(([k]) => k);

/** The JPEG start bytes (FF D8 FF): a photo is always saved again as JPEG on her device. */
export const isJpeg = buf => { const b = new Uint8Array(buf, 0, Math.min(3, buf.byteLength)); return b.length === 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff; };

/** A book record as the app keeps it, checked enough to store and give back (own.js newBook / checkPages make it). */
export function cleanBook(text, id) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_BOOK_JSON) throw Object.assign(new Error('too-big'), { status: 413 });
  let b; try { b = JSON.parse(text); } catch { throw Object.assign(new Error('bad-json'), { status: 400 }); }
  const bad = () => { throw Object.assign(new Error('bad-book'), { status: 400 }); };
  if (!b || typeof b !== 'object' || Array.isArray(b) || b.id !== id) bad();
  if (!b.title || typeof b.title !== 'object' || Array.isArray(b.title)) bad();
  if (!Array.isArray(b.languages) || !b.languages.length || b.languages.length > 20 || !b.languages.every(l => typeof l === 'string' && l.length <= 40)) bad();
  if (!b.page || !(b.page.w > 0) || !(b.page.h > 0) || !Array.isArray(b.pages) || b.pages.length > 400) bad();
  if (!DATE_RE.test(b.changed || '') || !DATE_RE.test(b.made || '')) bad();
  return b;
}

/** The photo names a book uses (same rule as own.js photosUsed). */
export const photosOf = b => [...new Set((b.pages || []).flatMap(p => (p.frames || []).filter(f => f && f.kind === 'photo' && typeof f.photo === 'string').map(f => f.photo)))];

/** At a book save: which of this book's photos leave her account, and which it names that her account lacks.
 *  A photo the saved book no longer uses is deleted, unless it was sent after the book's last save: that is a photo sent
 *  ahead (the device sends a new photo at once; the book that names it follows ~1.5 s later), kept until the next save.
 *  missing: named but not held (another save took it out meanwhile, or it never arrived): the device sends it again. */
export function prunePlan(objects, vid, id, book) {
  const dir = `${ownPrefix(vid)}${id}/photos/`, used = new Set(photosOf(book).filter(n => PHOTO_RE.test(n)));
  const prev = objects.find(o => o.key === bookKey(vid, id)), since = prev ? time(prev.uploaded) : -Infinity;   // first save: keep all
  const held = objects.filter(o => o.key.startsWith(dir) && PHOTO_RE.test(o.key.slice(dir.length)));
  const gone = held.filter(o => !used.has(o.key.slice(dir.length)) && time(o.uploaded) < since);
  const have = new Set(held.map(o => o.key.slice(dir.length)));
  return { drop: gone.map(o => o.key), freed: gone.reduce((s, o) => s + (o.size || 0), 0), missing: [...used].filter(n => !have.has(n)) };
}
const time = d => { const t = d instanceof Date ? d.getTime() : Date.parse(d || ''); return Number.isFinite(t) ? t : 0; };

// ---- Her own layouts (v0.17.0 B10, row …81ac slice 2; DESIGN.md §6.3–6.5) ----
//   own/<vid>/layouts.json   { layouts: [{ id: "my-xxxxxx", name, from: <eBooks template id>, look: {…}, changed }] }
// A layout is her changes (look) over one of eBooks' templates (from), saved under a name. A deleted one stays as a dated
// mark ({ id, changed, deleted: true }) so another device that still has it drops it too; marks older than MARK_DAYS go.
// Every device sends its whole list; the account keeps, per layout, the copy changed last (mergeLayouts).
export const MAX_LAYOUTS = 100, MAX_LAYOUTS_JSON = 256 * 1024, LAYOUT_NAME_MAX = 40, MARK_DAYS = 180;
export const MY_ID_RE = /^my-[a-z0-9]{6}$/;
const FROM_RE = /^[a-z0-9-]{1,40}$/;
export const layoutsKey = vid => `own/${vid}/layouts.json`;
const badLayouts = () => { throw Object.assign(new Error('bad-layouts'), { status: 400 }); };

/** One layout as sent, checked; a wrong one makes the whole list wrong (the device sends what it made). */
export function cleanLayout(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x) || !MY_ID_RE.test(x.id || '') || !DATE_RE.test(x.changed || '')) badLayouts();
  if (x.deleted === true) return { id: x.id, changed: x.changed, deleted: true };
  const name = typeof x.name === 'string' ? x.name.trim() : '';
  if (!name || [...name].length > LAYOUT_NAME_MAX || !FROM_RE.test(x.from || '')) badLayouts();
  if (!x.look || typeof x.look !== 'object' || Array.isArray(x.look)) badLayouts();
  return { id: x.id, name, from: x.from, look: x.look, changed: x.changed };
}
/** The body of PUT /api/own/layouts: { layouts: [...] }, at most MAX_LAYOUTS_JSON bytes. */
export function cleanLayouts(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > MAX_LAYOUTS_JSON) throw Object.assign(new Error('too-big'), { status: 413 });
  let d; try { d = JSON.parse(text); } catch { throw Object.assign(new Error('bad-json'), { status: 400 }); }
  if (!d || !Array.isArray(d.layouts) || d.layouts.length > MAX_LAYOUTS * 4) badLayouts();
  return d.layouts.map(cleanLayout);
}
/** Two lists as one: per id the copy changed last (a delete mark wins a tie); old marks go. Newest first. */
export function mergeLayouts(a, b, now = Date.now()) {
  const by = new Map();
  for (const x of [...a, ...b]) {
    const had = by.get(x.id);
    if (!had || x.changed > had.changed || (x.changed === had.changed && x.deleted && !had.deleted)) by.set(x.id, x);
  }
  const cut = new Date(now - MARK_DAYS * 864e5).toISOString();
  return [...by.values()].filter(x => !x.deleted || x.changed >= cut).sort((p, q) => q.changed.localeCompare(p.changed) || p.id.localeCompare(q.id));
}
export const liveLayouts = list => list.filter(x => !x.deleted).length;
