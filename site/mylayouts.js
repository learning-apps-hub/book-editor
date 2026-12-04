// Her own layouts (v0.17.0 B10, row …81ac slice 2; DESIGN.md §6.3–6.5), as eBook Production has them: her Layout settings
// over one of eBooks' templates, saved under a name, for any of her books. A built-in template is only copied; hers can be
// saved over, renamed and deleted. A book keeps its own copy (app.js), so a change or a delete here leaves books as they are.
// A layout: { id: "my-xxxxxx", name, from: <eBooks template id>, look: {…}, changed, acct? }; deleted: { id, changed,
// deleted: true } (a dated mark, so another device drops it too). On this device: Shelf meta "layouts". Signed in, the list
// is also in her account (GET / PUT api/own/layouts, server/own.js mergeLayouts: per layout the copy changed last).
// acct = the account a layout is in, on this device: another person's on a shared device stay hidden and are never sent.
import * as Shelf from './shelf.js';
import * as Sync from './ownsync.js';

export const MAX = 100, NAME_MAX = 40, ID_RE = /^my-[a-z0-9]{6}$/;
const KEY = 'layouts', URL_ = 'api/own/layouts', WAIT_MS = 800;
export const ML = { all: [], loaded: false, loading: null, timer: null, full: false, state: '' };
let onChange = () => {}, onFull = () => {};
/** changed: the list changed; full: her account refused this device's list (over MAX together), said once per page. */
export function init(changed, full) { onChange = changed || onChange; onFull = full || onFull; }

const me = () => Sync.isIn() ? Sync.SY.who.email : '';
const mineHere = x => !me() || !x.acct || x.acct === me();
const rid = () => 'my-' + Math.random().toString(36).slice(2, 8).replace(/[^a-z0-9]/g, '0').padEnd(6, '0');
const now = () => new Date().toISOString();

/** Per id the copy changed last (a delete mark wins a tie), newest first: the same rule as the account's. */
export function merge(a, b) {
  const by = new Map();
  for (const x of [...a, ...b]) {
    const had = by.get(x.id);
    if (!had || x.changed > had.changed || (x.changed === had.changed && x.deleted && !had.deleted)) by.set(x.id, x);
  }
  return [...by.values()].sort((p, q) => q.changed.localeCompare(p.changed) || p.id.localeCompare(q.id));
}

/** Her layouts that can be picked: not deleted, hers on this device; by name. */
export const list = () => ML.all.filter(x => !x.deleted && mineHere(x)).sort((a, b) => a.name.localeCompare(b.name));
export const get = id => ML.all.find(x => x.id === id && !x.deleted && mineHere(x)) || null;
export const count = () => list().length;
/** Her session ended while the page is open: her layouts stay on this device until she signs in again. */
export const signedOut = () => Sync.SY.who === 'out';

async function store() { await Shelf.metaPut(KEY, ML.all); }
async function readHere() { try { ML.all = (await Shelf.metaGet(KEY)) || []; } catch (e) { console.warn('layouts', e); ML.all = []; } }

/** Read this device's list, then level it with her account (once per page; again after a change). */
export function load() {
  if (ML.loaded) return Promise.resolve();
  return ML.loading ||= (async () => {
    await readHere();
    ML.loaded = true; onChange();
    await Sync.who().catch(() => {});
    if (await sync()) onChange();
  })().finally(() => { ML.loading = null; });
}

async function call(method, body) {
  const r = await fetch(URL_, { method, cache: 'no-store', credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json' } : {}, body });
  if (r.status === 401) { Sync.SY.who = 'out'; throw Object.assign(new Error('signed-out'), { code: 'signed-out' }); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'http-' + r.status), { code: d.error, status: r.status });
  return d.layouts || [];
}
/** Her account and this device level: hers here (none in an account yet, or hers) go up when the account lacks them. */
export async function sync() {
  if (!Sync.isIn()) { ML.state = Sync.SY.who === 'out' ? 'device' : ''; return false; }
  const who = me();
  try {
    const there = await call('GET');
    const here = ML.all.filter(x => !x.acct || x.acct === who).map(({ acct, ...x }) => x);
    const both = merge(there, here), byThere = new Map(there.map(x => [x.id, x]));
    const send = here.some(x => { const t = byThere.get(x.id); return !t || x.changed > t.changed || (x.changed === t.changed && x.deleted && !t.deleted); });
    const got = send ? await call('PUT', JSON.stringify({ layouts: both })) : both;
    const before = JSON.stringify(ML.all);
    ML.all = [...ML.all.filter(x => x.acct && x.acct !== who), ...got.map(x => ({ ...x, acct: who }))];
    ML.full = false; ML.state = 'acct';
    await store();
    return JSON.stringify(ML.all) !== before;
  } catch (e) {
    if (e.code === 'too-many-layouts') { const was = ML.full; ML.full = true; if (!was) onFull(); }
    if (e.code !== 'signed-out') console.warn('layouts sync', e);
    ML.state = 'device';
    return false;
  }
}
function later() {
  clearTimeout(ML.timer);
  ML.timer = setTimeout(async () => { ML.timer = null; if (await sync()) onChange(); else onChange(); }, WAIT_MS);
}
async function put(x) {
  ML.all = merge(ML.all.filter(y => y.id !== x.id), [x]);
  await store(); later(); onChange();
  return x;
}

/** A new layout of hers; FullError when she has MAX. */
export class FullError extends Error { constructor() { super('full'); this.code = 'full'; } }
export async function add({ name, from, look }) {
  if (count() >= MAX) throw new FullError();
  let id; do id = rid(); while (ML.all.some(x => x.id === id));
  return put({ id, name: cleanName(name), from, look: look || {}, changed: now(), ...(me() ? { acct: me() } : {}) });
}
/** Save over one of hers (Replace it?). */
export async function replace(id, { from, look }) {
  const x = get(id); if (!x) return null;
  return put({ ...x, from, look: look || {}, changed: now() });
}
export async function rename(id, name) {
  const x = get(id), n = cleanName(name); if (!x || !n) return null;
  return put({ ...x, name: n, changed: now() });
}
export async function remove(id) {
  const x = ML.all.find(y => y.id === id); if (!x) return null;
  return put({ id, changed: now(), deleted: true, ...(x.acct ? { acct: x.acct } : {}) });
}
export const cleanName = s => [...String(s || '').trim().replace(/\s+/g, ' ')].slice(0, NAME_MAX).join('');

/** A name not yet taken (eBooks: a name in use, or a built-in's, saves as "name_1", "name_2"…). */
export function freeName(name, taken) {
  const base = [...name].slice(0, NAME_MAX - 4).join('');
  let n = 1; while (taken(`${base}_${n}`)) n++;
  return `${base}_${n}`;
}
