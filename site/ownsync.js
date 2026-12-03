// Make a book (v0.16.0 B9, row …81d2): her own books stay in her account. She works on this device (shelf.js stores "own"
// and "photos"); while she is signed in, every save is also kept in her account (functions/api/own, server/own.js), so the
// book is on any device she signs in on. Signed out, the book is kept on this device and moves to her account at sign-in.
// A book in an account carries acct = that email on this device: signed in, she sees hers and the ones in no account yet;
// another person's books on a shared device stay hidden and are never sent to her account.
// A photo sent to the account is marked up: true on this device, so a photo that did not go (offline) goes at the next sync.
// A photo taken out of a book leaves her account at the book's next save (server/own.js prunePlan).
import * as Shelf from './shelf.js';

let D = null, onChange = () => {};
export function init(deps, changed) { D = deps; onChange = changed || onChange; }
// who: undefined (not asked yet) | { email } signed in | 'out' (session ended) | 'none' (no server: a local copy)
export const SY = { who: undefined, near: [], usage: null, limits: null, full: '', state: '', timers: new Map(), busy: false };
const BASE = 'api/own';
const BOOK_WAIT_MS = 1500;

async function call(method, path, body, headers = {}) {
  const r = await fetch(path, { method, cache: 'no-store', credentials: 'same-origin', headers, body });
  const isJson = (r.headers.get('content-type') || '').includes('application/json');
  if (r.status === 401) { SY.who = 'out'; throw Object.assign(new Error('signed-out'), { code: 'signed-out' }); }
  if (!r.ok) { const d = isJson ? await r.json().catch(() => ({})) : {}; throw Object.assign(new Error(d.error || 'http-' + r.status), { code: d.error || (isJson ? 'server' : 'none'), status: r.status }); }
  return r;
}
function took(d) {
  if (!d?.usage) return;
  Object.assign(SY, { usage: d.usage, limits: d.limits, near: d.near || [] });
}

/** Who is signed in: asks the server once (api/me) unless the app already knows. */
export async function who() {
  const a = D.S.acct;
  if (a && a !== 'none') SY.who = { email: a.email };
  else if (a === 'none') SY.who = SY.who === 'out' ? 'out' : 'none';
  if (SY.who !== undefined) return SY.who;
  try {
    const r = await fetch('api/me', { cache: 'no-store', credentials: 'same-origin' });
    const isJson = (r.headers.get('content-type') || '').includes('application/json');
    if (r.status === 401) SY.who = 'out';
    else if (!r.ok || !isJson) SY.who = 'none';
    else { const me = await r.json(); SY.who = me?.email ? { email: me.email } : 'none'; }
  } catch { SY.who = 'none'; }
  return SY.who;
}
const signedIn = () => SY.who && typeof SY.who === 'object';
export const isIn = () => signedIn();

/** Shown on this device: signed in, hers and the ones in no account yet; otherwise every book here. */
export const visible = rec => !signedIn() || !rec.acct || rec.acct === SY.who.email;

/** Bring this device and her account level: newer copies come down, books in no account (or newer here) go up. */
export async function sync() {
  if (SY.busy || !signedIn()) return false;
  SY.busy = true;
  let changed = false;
  try {
    const list = await (await call('GET', BASE)).json();
    took(list);
    const there = new Map(list.books.map(b => [b.id, b]));
    const here = await Shelf.ownList();
    const mine = here.filter(visible), pulled = new Set();
    for (const b of list.books) {
      const rec = here.find(x => x.id === b.id);
      if (rec && rec.acct && rec.acct !== SY.who.email) continue;           // a book id of another person's: leave it
      if (!rec || String(rec.changed) < String(b.changed)) {
        const got = await (await call('GET', `${BASE}/${b.id}`)).json();
        await Shelf.ownPut({ ...got, acct: SY.who.email });
        pulled.add(b.id); changed = true;
      }
    }
    for (const rec of mine) {
      if (pulled.has(rec.id)) continue;
      const t = there.get(rec.id);
      if (!t || String(rec.changed) > String(t.changed) || !rec.acct) { await sendPhotos(rec); await sendBook(rec); changed = true; }
      else await sendPhotos(rec);
    }
    SY.full = '';
  } catch (e) { note(e); }
  SY.busy = false;
  return changed;
}

async function sendBook(rec) {
  const { acct, ...body } = rec;
  let d;
  try {
    d = await (await call('PUT', `${BASE}/${rec.id}`, JSON.stringify(body), { 'content-type': 'application/json' })).json();
    took(d);
  } catch (e) {
    if (e.status === 409) return;          // another device saved it later: the next sync brings that copy down
    throw e;
  }
  // The account takes photos out of a book as it is saved; one this book names but the account lacks goes again.
  for (const name of d.missing || []) {
    const p = await Shelf.photoGet(rec.id, name).catch(() => null);
    if (!p?.blob) continue;
    await Shelf.photoPut(rec.id, name, { ...p, up: false });   // not sent: the next sync tries again if this fails
    await sendPhoto(rec.id, name, p);
  }
  if (acct !== SY.who.email) await Shelf.ownPut({ ...rec, acct: SY.who.email });
  SY.state = 'acct';
}
async function sendPhotos(rec) {
  for (const name of photosOf(rec)) {
    const p = await Shelf.photoGet(rec.id, name).catch(() => null);
    if (p?.blob && !p.up) await sendPhoto(rec.id, name, p);
  }
}
async function sendPhoto(id, name, p) {
  took(await (await call('PUT', `${BASE}/${id}/photos/${name}`, p.blob, { 'content-type': 'image/jpeg', 'x-photo-size': `${p.w}x${p.h}` })).json());
  await Shelf.photoPut(id, name, { ...p, up: true });
}
const photosOf = rec => [...new Set(rec.pages.flatMap(p => p.frames.filter(f => f.kind === 'photo' && f.photo).map(f => f.photo)))];

function note(e) {
  if (e?.code === 'signed-out') SY.state = 'device';
  else if (['too-many-books', 'too-many-photos', 'too-full'].includes(e?.code)) { SY.full = e.code; SY.state = 'device'; }
  else { console.warn('own sync', e); SY.state = 'device-err'; }
  onChange();
}

/** A book was saved on this device: keep it in her account too (a burst of saves goes as one). */
export function book(rec) {
  if (!signedIn()) { SY.state = SY.who === 'out' ? 'device' : ''; return; }
  clearTimeout(SY.timers.get(rec.id));
  SY.timers.set(rec.id, setTimeout(async () => {
    SY.timers.delete(rec.id);
    const cur = await Shelf.ownGet(rec.id).catch(() => null);
    if (!cur) return;
    try { await sendPhotos(cur); await sendBook(cur); SY.full = ''; onChange(); } catch (e) { note(e); }
  }, BOOK_WAIT_MS));
}
/** A photo was added on this device: send it now (the book follows with its next save). */
export async function photo(id, name, p) {
  if (!signedIn()) return;
  try { await sendPhoto(id, name, p); } catch (e) { note(e); }
}
/** A photo this device does not have (the book came from her account): bring it down. */
export async function fetchPhoto(id, name) {
  if (!signedIn()) return null;
  try {
    const r = await call('GET', `${BASE}/${id}/photos/${name}`);
    const blob = await r.blob(), [w, h] = (r.headers.get('x-photo-size') || '').split('x').map(Number);
    const p = { blob: blob.type ? blob : new Blob([blob], { type: 'image/jpeg' }), w: w || 0, h: h || 0, up: true };
    if (!p.w || !p.h) { const bm = await createImageBitmap(p.blob); p.w = bm.width; p.h = bm.height; bm.close?.(); }
    await Shelf.photoPut(id, name, p);
    return p;
  } catch (e) { if (e.status !== 404) note(e); return null; }
}
/** The book was deleted on this device: delete it from her account too. */
export async function remove(rec) {
  clearTimeout(SY.timers.get(rec?.id)); SY.timers.delete(rec?.id);
  if (!signedIn() || !rec || (rec.acct && rec.acct !== SY.who.email)) return;
  try { took(await (await call('DELETE', `${BASE}/${rec.id}`)).json()); } catch (e) { if (e.status !== 404) note(e); }
}

/** The words under the editor bar / shelf: where the book is kept, and a limit that is near or reached. */
export function status() {
  const T = D.T;
  if (SY.state === 'acct') return T('mkSavedAcct');
  if (SY.state === 'device' || SY.state === 'device-err') return T('saved');
  return '';
}
export function noteHtml() {
  const { T, esc } = D, out = [];
  const what = k => {
    const l = { books: 50, photos: 500, bytes: 2 * 1024 ** 3, ...(SY.limits || {}) }, u = k.startsWith('too-') ? l : (SY.usage || {});   // full: at the limit
    if (k === 'books' || k === 'too-many-books') return T('mkNearBooks', { n: u.books ?? l.books, max: l.books });
    if (k === 'photos' || k === 'too-many-photos') return T('mkNearPhotos', { n: u.photos ?? l.photos, max: l.photos });
    const gb = x => (Math.round((x || 0) / 1024 ** 3 * 10) / 10).toString();
    return T('mkNearBytes', { n: gb(u.bytes ?? l.bytes), max: gb(l.bytes) });
  };
  if (SY.who === 'out') out.push(`${esc(T('mkKeptDevice'))} <a href="/signin/?next=${encodeURIComponent(location.pathname + location.hash)}">${esc(T('mkSignIn'))}</a>`);
  if (SY.full) out.push(esc(T('mkFull', { what: what(SY.full) })));
  else if (signedIn() && SY.near.length) out.push(esc(T('mkNear', { what: SY.near.map(what).join(', ') })));
  return out.length ? `<p class="mk-note small" role="status">${out.join('<br>')}</p>` : '';
}
