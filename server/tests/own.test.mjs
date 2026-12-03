// node server/tests/own.test.mjs — Make a book (v0.16.0 B9, row …81d2): her own books in her account. Who may read what,
// a newer copy wins, photos are JPEG only, the limits (50 books, 500 photos, 2 GB) and "near", delete. Fake R2.
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
if (!globalThis.crypto) globalThis.crypto = webcrypto;
const S = await import('../session.js');
const A = await import('../access.js');
const O = await import('../own.js');
const API = await import('../../functions/api/own/[[path]].js');
const ORIGIN = 'https://app.example.dev';
function fakeR2() {
  const objs = new Map(); let n = 0;
  const bytes = b => typeof b === 'string' ? new TextEncoder().encode(b) : new Uint8Array(b);
  const view = (k, o, withBody = true) => ({
    key: k, size: o.data.length, etag: o.etag, httpEtag: `"${o.etag}"`, customMetadata: o.meta,
    ...(withBody ? { body: new Blob([o.data]).stream() } : {}),
    json: async () => JSON.parse(new TextDecoder().decode(o.data)), arrayBuffer: async () => o.data.slice().buffer,
  });
  return {
    async get(k, opt = {}) {
      const o = objs.get(k); if (!o) return null;
      const inm = opt.onlyIf instanceof Headers ? opt.onlyIf.get('if-none-match') : null;
      return view(k, o, !(inm && inm === `"${o.etag}"`));
    },
    async put(k, body, o = {}) {
      const obj = objs.get(k);
      if (o.onlyIf?.etagMatches && (!obj || obj.etag !== o.onlyIf.etagMatches)) return null;
      if (o.onlyIf?.uploadedBefore && obj) return null;
      objs.set(k, { data: bytes(body), etag: 'e' + (++n), meta: o.customMetadata || {}, uploaded: new Date(Date.UTC(2026, 11, 3) + n * 1000) }); return { etag: 'e' + n };
    },
    async delete(k) { for (const x of [].concat(k)) objs.delete(x); },
    async list({ prefix = '' } = {}) {
      return { objects: [...objs.keys()].filter(k => k.startsWith(prefix)).sort().map(k => ({ key: k, size: objs.get(k).data.length, customMetadata: objs.get(k).meta, uploaded: objs.get(k).uploaded })), truncated: false };
    },
    has: k => objs.has(k), keys: () => [...objs.keys()],
  };
}
const pushes = [];
globalThis.fetch = async (url, init = {}) => {
  const u = String(url), m = init.method || 'GET';
  if (u === 'https://ntfy.example/topic') { pushes.push({ body: init.body, headers: init.headers }); return new Response('{}'); }
  const okr = x => new Response(JSON.stringify({ success: true, result: x }));
  if (u.endsWith('/access/policies/pol')) return okr({ name: 'Readers', decision: 'allow', session_duration: '720h', include: [] });
  if (u.endsWith('/access/organizations/revoke_user') && m === 'POST') return okr(true);
  return new Response('{}', { status: 404 });
};
const R2 = fakeR2();
const env = { ADMIN_EMAILS: 'boss@example.com', LIBRARY: R2, SESSION_SECRET: 's'.repeat(40), PASS_PEPPER: 'p'.repeat(40),
  ACCESS_POLICY_ID: 'pol', CF_ACCOUNT_ID: 'acct', CF_ACCESS_TOKEN: 'tok' };
await A.writePeople(env, [{ email: 'ed@example.com', name: 'Ed', role: 'reader' }, { email: 'rita@example.com', name: 'Rita', role: 'reader' }], null);
const jar = {};
for (const e of ['ed@example.com', 'rita@example.com']) { const c = await S.credsFor(env, e); jar[e] = (await S.makeCookie(env, e, c.sv)).split(';')[0]; }
const req = (method, path, { as, raw, origin = ORIGIN, headers = {} } = {}) => {
  const h = { ...headers }; if (as) h.cookie = jar[as]; if (origin) h.origin = origin;
  return new Request(ORIGIN + path, { method, headers: h, body: raw });
};
const FN = { GET: API.onRequestGet, PUT: API.onRequestPut, DELETE: API.onRequestDelete };
const call = async (method, path, o = {}) => {
  const segs = path.replace(/^\/api\/own\/?/, ''); const res = await FN[method]({ request: req(method, path, o), env, params: { path: segs ? segs.split('/') : [] } });
  const ct = res.headers.get('content-type') || ''; const body = ct.startsWith('application/json') ? await res.json() : new Uint8Array(await res.arrayBuffer());
  return { status: res.status, body, res };
};
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); pass++; };
const book = (id, changed = '2026-12-03T10:00:00.000Z', extra = {}) => JSON.stringify({ id, title: { en: 'Our Trip' }, languages: ['en'], page: { w: 210, h: 210 },
  pages: [{ id: 'pg-aaaaaa', frames: [{ kind: 'photo', photo: 'p-abc123.jpg' }] }], hidden_spreads: [], made: '2026-12-03T09:00:00.000Z', changed, ...extra });
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6]), PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3, 4]);
const vEd = await S.voiceIdOf(env, 'ed@example.com');

// ---- Pure parts ----
ok(O.OWN_ID_RE.test('own-a1b2c3') && !O.OWN_ID_RE.test('own-../x') && !O.OWN_ID_RE.test('lantern-fox'), 'book id rule');
ok(O.PHOTO_RE.test('p-abc123.jpg') && !O.PHOTO_RE.test('p-abc123.png') && !O.PHOTO_RE.test('../p-abc123.jpg'), 'photo name rule');
ok(O.isJpeg(JPG.buffer) && !O.isJpeg(PNG.buffer) && !O.isJpeg(new Uint8Array([0xff]).buffer), 'JPEG by its first bytes');
eq(O.nearOf({ books: 45, photos: 449, bytes: 0 }), ['books'], 'near from 90 %');
eq(O.photosOf(JSON.parse(book('own-a1b2c3'))), ['p-abc123.jpg'], 'photos a book uses');
for (const [t, why] of [[book('own-zzzzzz'), 'other id'], ['{', 'not JSON'], [book('own-a1b2c3', 'yesterday'), 'odd date'],
  [book('own-a1b2c3', undefined, { languages: [] }), 'no language'], [book('own-a1b2c3', undefined, { pages: 'x' }), 'pages not a list']])
  assert.throws(() => O.cleanBook(t, 'own-a1b2c3'), /bad-book|bad-json/, why), pass++;
eq(O.usageOf([{ key: `own/${vEd}/own-a1b2c3/book.json`, size: 10, customMetadata: { changed: 'c' } }, { key: `own/${vEd}/own-a1b2c3/photos/p-abc123.jpg`, size: 5 },
  { key: `own/${vEd}/stray.txt`, size: 99 }]), { usage: { books: 1, photos: 1, bytes: 15 }, books: [{ id: 'own-a1b2c3', changed: 'c', size: 10 }] }, 'usage counts only her book files');

// ---- Signed in only; same site for changes ----
eq((await call('GET', '/api/own')).status, 401, 'signed out: no list');
eq((await call('PUT', '/api/own/own-a1b2c3', { raw: book('own-a1b2c3') })).status, 401, 'signed out: no save');
eq((await call('PUT', '/api/own/own-a1b2c3', { as: 'ed@example.com', raw: book('own-a1b2c3'), origin: 'https://evil.example' })).status, 403, 'other site refused');
eq((await call('GET', '/api/own/../x', { as: 'ed@example.com' })).status, 404, 'odd id refused');
eq((await call('GET', '/api/own/own-a1b2c3/photos/p-abc123.png', { as: 'ed@example.com' })).status, 404, 'odd photo name refused');

// ---- Save, read back, newer wins ----
let r = await call('PUT', '/api/own/own-a1b2c3', { as: 'ed@example.com', raw: book('own-a1b2c3') });
ok(r.status === 200 && r.body.usage.books === 1 && r.body.limits.books === 50 && Array.isArray(r.body.near), 'book saved, usage back');
ok(R2.has(`own/${vEd}/own-a1b2c3/book.json`), 'kept under her voice id');
r = await call('GET', '/api/own', { as: 'ed@example.com' });
eq(r.body.books.map(b => [b.id, b.changed]), [['own-a1b2c3', '2026-12-03T10:00:00.000Z']], 'listed with when it changed');
r = await call('GET', '/api/own/own-a1b2c3', { as: 'ed@example.com' });
eq(r.body.title, { en: 'Our Trip' }, 'read back');
eq((await call('GET', '/api/own', { as: 'rita@example.com' })).body.books, [], 'another person sees none of it');
eq((await call('GET', '/api/own/own-a1b2c3', { as: 'rita@example.com' })).status, 404, 'another person cannot open it');
eq((await call('PUT', '/api/own/own-a1b2c3', { as: 'ed@example.com', raw: book('own-a1b2c3', '2026-12-03T09:30:00.000Z') })).status, 409, 'an older copy is refused');
eq((await call('PUT', '/api/own/own-a1b2c3', { as: 'ed@example.com', raw: book('own-a1b2c3', '2026-12-03T11:00:00.000Z') })).status, 200, 'a newer copy wins');
eq((await call('PUT', '/api/own/own-a1b2c3', { as: 'ed@example.com', raw: book('own-a1b2c3', undefined, { pad: 'x'.repeat(1024 * 1024) }) })).status, 413, 'book over 1 MB refused');

// ---- Photos ----
r = await call('PUT', '/api/own/own-a1b2c3/photos/p-abc123.jpg', { as: 'ed@example.com', raw: JPG, headers: { 'x-photo-size': '3000x2000' } });
ok(r.status === 200 && r.body.usage.photos === 1, 'photo saved');
r = await call('GET', '/api/own/own-a1b2c3/photos/p-abc123.jpg', { as: 'ed@example.com' });
ok(r.res.headers.get('content-type') === 'image/jpeg' && r.res.headers.get('x-photo-size') === '3000x2000' && r.body.length === JPG.length, 'photo read back with its size');
eq(r.res.headers.get('x-content-type-options'), 'nosniff', 'photo answer: nosniff');
eq((await call('GET', '/api/own/own-a1b2c3', { as: 'ed@example.com' })).res.headers.get('x-content-type-options'), 'nosniff', 'book answer: nosniff');
r = await call('PUT', '/api/own/own-a1b2c3/photos/p-abc123.jpg', { as: 'ed@example.com', raw: JPG });
eq(r.body.usage.photos, 1, 'the same photo again is not counted twice');
eq((await call('PUT', '/api/own/own-a1b2c3/photos/p-zzz999.jpg', { as: 'ed@example.com', raw: PNG })).status, 415, 'not a JPEG refused');
eq((await call('GET', '/api/own/own-a1b2c3/photos/p-abc123.jpg', { as: 'rita@example.com' })).status, 404, 'another person cannot see the photo');

// ---- A photo taken out of a book leaves her account (Larry C1 on PR #29) ----
const bookWith = (changed, names) => JSON.stringify({ ...JSON.parse(book('own-c1c1c1', changed)),
  pages: [{ id: 'pg-aaaaaa', frames: names.map(n => ({ kind: 'photo', photo: n })) }] });
const pc = n => `own/${vEd}/own-c1c1c1/photos/${n}`;
await call('PUT', '/api/own/own-c1c1c1/photos/p-one001.jpg', { as: 'ed@example.com', raw: JPG });
await call('PUT', '/api/own/own-c1c1c1/photos/p-two002.jpg', { as: 'ed@example.com', raw: JPG });
r = await call('PUT', '/api/own/own-c1c1c1', { as: 'ed@example.com', raw: bookWith('2026-12-03T13:00:00.000Z', ['p-one001.jpg', 'p-two002.jpg']) });
ok(r.status === 200 && R2.has(pc('p-one001.jpg')) && R2.has(pc('p-two002.jpg')) && r.body.missing.length === 0, 'book with 2 photos: both kept');
const before = r.body.usage;
r = await call('PUT', '/api/own/own-c1c1c1', { as: 'ed@example.com', raw: bookWith('2026-12-03T13:01:00.000Z', ['p-one001.jpg']) });
ok(r.status === 200 && R2.has(pc('p-one001.jpg')) && !R2.has(pc('p-two002.jpg')), 'photo taken out: deleted from her account');
ok(r.body.usage.photos === before.photos - 1 && r.body.usage.bytes < before.bytes, 'and her usage drops');
eq((await call('GET', '/api/own', { as: 'ed@example.com' })).body.usage, r.body.usage, 'usage answered = usage listed');
// sent ahead: the device sends a new photo at once; a save that does not name it yet (made before it) keeps it
await call('PUT', '/api/own/own-c1c1c1/photos/p-new003.jpg', { as: 'ed@example.com', raw: JPG });
r = await call('PUT', '/api/own/own-c1c1c1', { as: 'ed@example.com', raw: bookWith('2026-12-03T13:02:00.000Z', ['p-one001.jpg']) });
ok(R2.has(pc('p-new003.jpg')), 'a photo sent ahead of the save that names it is kept');
r = await call('PUT', '/api/own/own-c1c1c1', { as: 'ed@example.com', raw: bookWith('2026-12-03T13:03:00.000Z', ['p-one001.jpg', 'p-new003.jpg']) });
ok(R2.has(pc('p-new003.jpg')) && r.body.missing.length === 0, 'then the save that names it keeps it');
// a photo sent ahead and taken out before any save named it goes at the save after
await call('PUT', '/api/own/own-c1c1c1/photos/p-oops04.jpg', { as: 'ed@example.com', raw: JPG });
await call('PUT', '/api/own/own-c1c1c1', { as: 'ed@example.com', raw: bookWith('2026-12-03T13:04:00.000Z', ['p-one001.jpg', 'p-new003.jpg']) });
ok(R2.has(pc('p-oops04.jpg')), 'unnamed new photo kept through one save');
await call('PUT', '/api/own/own-c1c1c1', { as: 'ed@example.com', raw: bookWith('2026-12-03T13:05:00.000Z', ['p-one001.jpg', 'p-new003.jpg']) });
ok(!R2.has(pc('p-oops04.jpg')), 'and deleted at the next save');
// named but not held: answered as missing, so the device sends it again
await R2.delete(pc('p-new003.jpg'));
r = await call('PUT', '/api/own/own-c1c1c1', { as: 'ed@example.com', raw: bookWith('2026-12-03T13:06:00.000Z', ['p-one001.jpg', 'p-new003.jpg']) });
eq(r.body.missing, ['p-new003.jpg'], 'a named photo the account lacks comes back as missing');
// an older copy (409) deletes nothing; another book's photos are never touched
await R2.put(`own/${vEd}/own-d1d1d1/photos/p-keep05.jpg`, JPG);
eq((await call('PUT', '/api/own/own-c1c1c1', { as: 'ed@example.com', raw: bookWith('2026-12-03T12:00:00.000Z', []) })).status, 409, 'older copy refused');
ok(R2.has(pc('p-one001.jpg')) && R2.has(`own/${vEd}/own-d1d1d1/photos/p-keep05.jpg`), 'older copy deletes nothing; other books untouched');
for (const k of R2.keys().filter(k => k.includes('own-c1c1c1') || k.includes('own-d1d1d1'))) await R2.delete(k);
// plan rules on their own: no earlier save → keep every photo; odd names ignored
{ const objs = [{ key: pc('p-aaa111.jpg'), size: 3, uploaded: new Date(5) }];
  eq(O.prunePlan(objs, vEd, 'own-c1c1c1', JSON.parse(bookWith('2026-12-03T13:00:00.000Z', []))).drop, [], 'first save: nothing deleted');
  const withBook = [...objs, { key: `own/${vEd}/own-c1c1c1/book.json`, size: 9, uploaded: new Date(10) }];
  eq(O.prunePlan(withBook, vEd, 'own-c1c1c1', JSON.parse(bookWith('2026-12-03T13:00:00.000Z', ['../x.jpg']))), { drop: [pc('p-aaa111.jpg')], freed: 3, missing: [] }, 'odd photo names ignored'); }

// ---- Limits ----
for (let i = 0; i < 49; i++) await R2.put(`own/${vEd}/own-x${String(i).padStart(5, '0')}/book.json`, '{}', { customMetadata: { changed: '2026-01-01T00:00:00Z' } });
r = await call('GET', '/api/own', { as: 'ed@example.com' });
ok(r.body.usage.books === 50 && r.body.near.includes('books'), '50 books: near says so');
eq((await call('PUT', '/api/own/own-b1b2b3', { as: 'ed@example.com', raw: book('own-b1b2b3') })).body.error, 'too-many-books', 'the 51st book refused');
eq((await call('PUT', '/api/own/own-a1b2c3', { as: 'ed@example.com', raw: book('own-a1b2c3', '2026-12-03T12:00:00.000Z') })).status, 200, 'a book she has still saves at the limit');
for (let i = 0; i < 499; i++) await R2.put(`own/${vEd}/own-x00000/photos/p-${String(i).padStart(6, '0')}.jpg`, 'x');
eq((await call('PUT', '/api/own/own-a1b2c3/photos/p-new001.jpg', { as: 'ed@example.com', raw: JPG })).body.error, 'too-many-photos', 'the 501st photo refused');
for (const k of R2.keys().filter(k => k.includes('/own-x'))) await R2.delete(k);
await R2.put(`own/${vEd}/own-a1b2c3/photos/p-big000.jpg`, new Uint8Array(8));
const full = O.MAX_BYTES;   // one photo listed as nearly 2 GB shows the limit
{ const list = R2.list; R2.list = async o => { const x = await list(o); x.objects = x.objects.map(b => b.key.endsWith('p-big000.jpg') ? { ...b, size: full - 20 } : b); return x; };
  eq((await call('PUT', '/api/own/own-a1b2c3/photos/p-new002.jpg', { as: 'ed@example.com', raw: JPG })).body.error, 'too-full', '2 GB in all: refused');
  ok((await call('GET', '/api/own', { as: 'ed@example.com' })).body.near.includes('bytes'), 'near 2 GB says so');
  R2.list = list; }

// ---- Her own layouts (row …81ac slice 2): one file per account, per layout the newer copy, deleted ones as marks ----
const lay = (id, name, changed, extra = {}) => ({ id, name, from: 'a5', look: { body_pt: 16 }, changed, ...extra });
const T1 = '2026-12-04T01:00:00.000Z', T2 = '2026-12-04T02:00:00.000Z', T3 = '2026-12-04T03:00:00.000Z';
eq(O.mergeLayouts([lay('my-aaaaaa', 'Big words', T1)], [lay('my-aaaaaa', 'Big words 2', T2)]).map(x => x.name), ['Big words 2'], 'newer copy wins');
eq(O.mergeLayouts([lay('my-aaaaaa', 'Big words', T2)], [lay('my-aaaaaa', 'Old', T1)]).map(x => x.name), ['Big words'], 'older copy loses');
eq(O.mergeLayouts([lay('my-aaaaaa', 'Big words', T2)], [{ id: 'my-aaaaaa', changed: T2, deleted: true }])[0].deleted, true, 'a delete wins a tie');
eq(O.mergeLayouts([{ id: 'my-aaaaaa', changed: '2026-01-01T00:00:00.000Z', deleted: true }], [], Date.parse(T1)), [], 'a mark over 180 days old goes');
eq(O.mergeLayouts([lay('my-aaaaaa', 'A', T1)], [lay('my-bbbbbb', 'B', T2)]).map(x => x.id), ['my-bbbbbb', 'my-aaaaaa'], 'newest first');
for (const [x, why] of [[{ id: 'own-aaaaaa', name: 'x', from: 'a5', look: {}, changed: T1 }, 'book id'], [lay('my-aaaaaa', '', T1), 'no name'],
  [lay('my-aaaaaa', 'x'.repeat(41), T1), 'name over 40'], [lay('my-aaaaaa', 'x', T1, { from: '../a5' }), 'odd template'], [lay('my-aaaaaa', 'x', T1, { look: [] }), 'look not an object'],
  [lay('my-aaaaaa', 'x', 'yesterday'), 'odd date']])
  assert.throws(() => O.cleanLayout(x), /bad-layouts/, why), pass++;
eq(O.cleanLayout({ id: 'my-aaaaaa', changed: T1, deleted: true, name: 'gone', look: { a: 1 } }), { id: 'my-aaaaaa', changed: T1, deleted: true }, 'a mark keeps no name or look');
eq(O.cleanLayout(lay('my-aaaaaa', '  Big words ', T1, { extra: 'x' })).name, 'Big words', 'name trimmed, other keys dropped');
const putL = (as, layouts, o = {}) => call('PUT', '/api/own/layouts', { as, raw: JSON.stringify({ layouts }), ...o });
eq((await call('GET', '/api/own/layouts')).status, 401, 'layouts: signed out, none');
eq((await putL(undefined, [])).status, 401, 'layouts: signed out, no save');
eq((await putL('ed@example.com', [], { origin: 'https://evil.example' })).status, 403, 'layouts: other site refused');
eq((await call('GET', '/api/own/layouts', { as: 'ed@example.com' })).body.layouts, [], 'none yet');
r = await putL('ed@example.com', [lay('my-aaaaaa', 'Big words', T1)]);
ok(r.status === 200 && r.body.layouts.length === 1 && R2.has(O.layoutsKey(vEd)), 'saved in her account');
r = await putL('ed@example.com', [lay('my-bbbbbb', 'Calm', T2)]);
eq(r.body.layouts.map(x => x.id), ['my-bbbbbb', 'my-aaaaaa'], 'another device: both kept');
r = await putL('ed@example.com', [{ id: 'my-aaaaaa', changed: T3, deleted: true }]);
ok(r.body.layouts.find(x => x.id === 'my-aaaaaa').deleted, 'deleted: a mark stays for other devices');
r = await putL('ed@example.com', [lay('my-aaaaaa', 'Big words', T1)]);
ok(r.body.layouts.find(x => x.id === 'my-aaaaaa').deleted, 'an old device does not bring it back');
eq((await call('GET', '/api/own/layouts', { as: 'rita@example.com' })).body.layouts, [], 'Rita sees none of Ed\'s');
eq((await putL('ed@example.com', [{ id: 'my-cccccc', name: 'x' }])).status, 400, 'a wrong layout refused');
eq((await call('PUT', '/api/own/layouts', { as: 'ed@example.com', raw: '{' })).status, 400, 'not JSON refused');
eq((await call('DELETE', '/api/own/layouts', { as: 'ed@example.com' })).status, 405, 'no delete of the whole file');
eq((await call('GET', '/api/own/layouts/x', { as: 'ed@example.com' })).status, 404, 'nothing under layouts/');
{ const many = Array.from({ length: 99 }, (_, i) => lay('my-' + String(i).padStart(6, '0'), 'L' + i, T1));
  eq((await putL('ed@example.com', many)).body.layouts.filter(x => !x.deleted).length, 100, '100 layouts kept');
  eq((await putL('ed@example.com', [lay('my-zzzzzz', 'One more', T2)])).body.error, 'too-many-layouts', 'the 101st refused');
  eq((await putL('ed@example.com', [lay('my-000001', 'Renamed', T3)])).status, 200, 'at the limit, one of hers still changes');
  eq((await call('GET', '/api/own', { as: 'ed@example.com' })).body.books.map(b => b.id), ['own-a1b2c3'], 'layouts are not counted as books'); }
{ const vRita = await S.voiceIdOf(env, 'rita@example.com');
  r = await putL('rita@example.com', [lay('my-rrrrrr', 'Rita', T1)]);
  ok(r.body.layouts.length === 1 && R2.has(O.layoutsKey(vRita)), 'Rita\'s saved under her own id, apart from Ed\'s'); }
{ const put = R2.put; let n = 0;   // another device writes between the read and the write: read again, both kept
  R2.put = async (k, b, o) => { if (k === O.layoutsKey(vEd) && !n++) await put(k, JSON.stringify({ layouts: [lay('my-yyyyyy', 'Other device', T3)] }), {}); return put(k, b, o); };
  r = await putL('ed@example.com', [lay('my-000002', 'Again', T3)]);
  R2.put = put;
  ok(r.status === 200 && r.body.layouts.some(x => x.id === 'my-yyyyyy') && r.body.layouts.some(x => x.id === 'my-000002'), 'a write in between: read again, both kept'); }

// ---- Delete ----
r = await call('DELETE', '/api/own/own-a1b2c3', { as: 'ed@example.com' });
ok(r.status === 200 && r.body.usage.books === 0 && !R2.keys().some(k => k.includes('own-a1b2c3')), 'deleted with every photo');
console.log(`own.test: ${pass} passed`);
