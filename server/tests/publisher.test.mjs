// node server/tests/publisher.test.mjs — the eBooks publisher (/api/publisher/books, docs/publisher-api.md): signed
// requests only, replay and clock checks, the strict People-only access map, a failed commit changes nothing, the
// live copy is never written into, and the middleware lets the signed path through without a cookie. Fake R2.
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
if (!globalThis.crypto) globalThis.crypto = webcrypto;

const S = await import('../session.js');
const A = await import('../access.js');
const L = await import('../library.js');
const P = await import('../publisher.js');
const PB = await import('../../functions/api/publisher/books.js');
const BK = await import('../../functions/api/admin/books.js');
const LIB = await import('../../functions/library/[[path]].js');
const MW = await import('../../functions/_middleware.js');

const ORIGIN = 'https://app.example.dev', URL_ = ORIGIN + '/api/publisher/books';
function fakeR2() {
  const objs = new Map(); let n = 0;
  const bytes = b => typeof b === 'string' ? new TextEncoder().encode(b) : new Uint8Array(b);
  const view = (k, o) => ({ key: k, size: o.data.length, etag: o.etag, httpEtag: `"${o.etag}"`, customMetadata: o.meta,
    body: new Blob([o.data]).stream(), json: async () => JSON.parse(new TextDecoder().decode(o.data)), arrayBuffer: async () => o.data.slice().buffer });
  return {
    async get(k) { const o = objs.get(k); return o ? view(k, o) : null; },
    async put(k, body, o = {}) {
      const obj = objs.get(k);
      if (o.onlyIf?.etagMatches && (!obj || obj.etag !== o.onlyIf.etagMatches)) return null;
      if (o.onlyIf?.uploadedBefore && obj) return null;
      objs.set(k, { data: bytes(body), etag: 'e' + (++n), meta: o.customMetadata || {} }); return { etag: 'e' + n };
    },
    async delete(k) { for (const x of [].concat(k)) objs.delete(x); },
    async list({ prefix = '' } = {}) {
      return { objects: [...objs.keys()].filter(k => k.startsWith(prefix)).sort().map(k => ({ key: k, size: objs.get(k).data.length, customMetadata: objs.get(k).meta })), truncated: false };
    },
    has: k => objs.has(k), keys: () => [...objs.keys()],
  };
}
globalThis.fetch = async () => new Response('{}', { status: 404 });
const R2 = fakeR2();
const SECRET = 'k'.repeat(40), OLD = 'o'.repeat(40);
const env = { ADMIN_EMAILS: 'boss@example.com', LIBRARY: R2, SESSION_SECRET: 's'.repeat(40), PASS_PEPPER: 'p'.repeat(40), ACCESS_SYNC: 'off',
  PUBLISHER_KEYS: JSON.stringify({ ebooks2: SECRET, ebooks1: OLD, short: 'x' }) };
await A.writePeople(env, [{ email: 'ed@example.com', name: 'Ed', role: 'reader' }, { email: 'rita@example.com', name: 'Rita', role: 'reader' }], null);
const jar = {};
for (const e of ['boss@example.com', 'ed@example.com', 'rita@example.com']) { const c = await S.credsFor(env, e); jar[e] = (await S.makeCookie(env, e, c.sv)).split(';')[0]; }

let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); pass++; };
const enc = x => typeof x === 'string' ? new TextEncoder().encode(x) : x;
let nonceN = 0;
/** A signed request; `tamper` changes something after signing. */
async function signed(method, query, body, { kid = 'ebooks2', secret = SECRET, ts = Math.floor(Date.now() / 1000), nonce, tamper, headers = {} } = {}) {
  const url = URL_ + (query ? '?' + new URLSearchParams(query) : '');
  const bytes = body === undefined ? new Uint8Array() : enc(typeof body === 'object' && !(body instanceof Uint8Array) ? JSON.stringify(body) : body);
  nonce = nonce || ('n' + String(++nonceN).padStart(15, '0') + 'abc');
  const sig = await P.sign(secret, P.canonical(method, url, await P.sha256Hex(bytes), ts, nonce));
  const h = { 'x-be-publisher-key-id': kid, 'x-be-publisher-timestamp': String(ts), 'x-be-publisher-nonce': nonce, 'x-be-publisher-signature': sig,
    ...(method === 'POST' ? { 'content-type': 'application/json' } : {}), ...headers };
  let u = url, b = bytes;
  if (tamper === 'body') b = enc(new TextDecoder().decode(bytes).replace('fox', 'cat'));
  if (tamper === 'query') u = url.replace('book.json', 'story.json');
  return new Request(u, { method, headers: h, body: method === 'GET' ? undefined : b });
}
const call = async (fn, r) => { const res = await fn({ request: r, env }); const t = await res.text(); let b; try { b = JSON.parse(t); } catch { b = t; } return { status: res.status, body: b }; };
const post = async (body, o) => call(PB.onRequestPost, await signed('POST', null, body, o));
const put = async (v, path, data, o) => call(PB.onRequestPut, await signed('PUT', { id: 'fox', v, path }, data, o));
const libFor = async as => { const res = await LIB.onRequestGet({ request: new Request(ORIGIN + '/library/library.json', { headers: { cookie: jar[as] } }), env, params: { path: ['library.json'] } }); return res.status === 200 ? (await res.json()).books : res.status; };

const book = { format: 'book-editor-book', formatVersion: 1, id: 'fox', bookVersion: 3, languages: ['en'], titles: { en: 'The Fox' }, scenes: 1,
  pictures: { colour: { 1: 'pictures/colour/01.jpg' } } };
const story = [{ number: 1, text: { en: 'Hi' } }];

// ---- Signing ----
eq(P.canonical('put', 'https://x.dev/api/publisher/books?v=2&id=a%20b&path=book.json', 'h', 9, 'n'),
  'BE-PUBLISHER-1\nPUT\n/api/publisher/books\nid=a%20b&path=book.json&v=2\nh\n9\nn', 'canonical text: sorted, encoded query');
eq(Object.keys(P.publisherKeys(env)).sort(), ['ebooks1', 'ebooks2'], 'a short key is ignored');
eq(Object.keys(P.publisherKeys({ PUBLISHER_KEYS: 'not json' })), [], 'bad PUBLISHER_KEYS → no keys');

// ---- Refused before anything happens ----
let r = await call(PB.onRequestPost, new Request(URL_, { method: 'POST', headers: { 'content-type': 'application/json', cookie: jar['boss@example.com'] }, body: '{"action":"begin","id":"fox"}' }));
eq([r.status, r.body.error], [401, 'bad-key'], 'an admin cookie is not enough: unsigned → 401');
r = await call(PB.onRequestPost, await signed('POST', null, { action: 'begin', id: 'fox' }, { kid: 'nobody' }));
eq([r.status, r.body.error], [401, 'bad-key'], 'unknown key id');
r = await call(PB.onRequestPost, await signed('POST', null, { action: 'begin', id: 'fox' }, { kid: 'short', secret: 'x' }));
eq([r.status, r.body.error], [401, 'bad-key'], 'a too-short key is not a key');
r = await post({ action: 'begin', id: 'fox' }, { secret: 'w'.repeat(40) });
eq([r.status, r.body.error], [401, 'bad-signature'], 'wrong secret');
r = await post({ action: 'begin', id: 'fox' }, { ts: Math.floor(Date.now() / 1000) - P.WINDOW_S - 5 });
eq([r.status, r.body.error], [401, 'stale'], 'old timestamp');
r = await post({ action: 'begin', id: 'fox' }, { ts: Math.floor(Date.now() / 1000) + P.WINDOW_S + 5 });
eq([r.status, r.body.error], [401, 'stale'], 'future timestamp');
r = await post({ action: 'begin', id: 'fox' }, { nonce: 'short' });
eq([r.status, r.body.error], [401, 'bad-signature'], 'too-short nonce');
r = await post({ action: 'begin', id: 'fox' }, { tamper: 'body' });
eq([r.status, r.body.error], [401, 'bad-signature'], 'body changed after signing');
eq(R2.keys().filter(k => k.startsWith('system/publisher-nonces/')), [], 'no nonce stored for a refused request');
const noKeys = await PB.onRequestPost({ request: await signed('POST', null, { action: 'begin', id: 'fox' }), env: { ...env, PUBLISHER_KEYS: undefined } });
eq(noKeys.status, 404, 'no key set → the route is off (404, never a 5xx alert)');

// ---- Replay ----
const once = await signed('POST', null, { action: 'begin', id: 'fox', bookVersion: 3 }, { nonce: 'replay-me-0000000001' });
const again = once.clone();
r = await call(PB.onRequestPost, once);
ok(L.V_RE.test(r.body.v), 'signed begin gives a slot');
r = await call(PB.onRequestPost, again);
eq([r.status, r.body.error], [401, 'replay'], 'the same request again → replay');
r = await post({ action: 'begin', id: 'fox' }, { kid: 'ebooks1', secret: OLD });
eq(r.status, 200, 'the older key still works during rotation');

// ---- Upload ----
r = await post({ action: 'begin', id: 'fox', bookVersion: 3 });
const v1 = r.body.v;
eq(v1.startsWith('v3-'), true, 'slot carries the book version');
eq((await put(v1, '../../system/people.json', 'x')).body.error, 'bad-path', 'path escape refused');
eq((await put('vX', 'book.json', 'x')).body.error, 'bad-upload', 'bad slot refused');
eq((await put(v1, 'book.json', '')).body.error, 'empty-file', 'empty file refused');
r = await call(PB.onRequestPut, await signed('PUT', { id: 'fox', v: v1, path: 'book.json' }, JSON.stringify(book), { tamper: 'query' }));
eq([r.status, r.body.error], [401, 'bad-signature'], 'path changed after signing');
eq((await put(v1, 'book.json', JSON.stringify(book))).status, 200, 'book.json');
eq((await put(v1, 'story.json', JSON.stringify(story))).status, 200, 'story.json');

// ---- Commit: strict access, all or nothing ----
r = await post({ action: 'commit', id: 'fox', v: v1, access: { 'ed@example.com': 'edit' } });
eq([r.status, r.body.error], [400, 'missing-pictures'], 'a picture missing → refused');
eq((await put(v1, 'pictures/colour/01.jpg', new Uint8Array([1, 2, 3]))).status, 200, 'picture');
for (const [bad, why] of [[undefined, 'no map'], [[], 'a list'], [{ 'stranger@example.com': 'read' }, 'not on People'], [{ 'ed@example.com': 'owner' }, 'bad value'],
  [{ 'ed@example.com': 'edit', 'boss@example.com': 'read' }, 'an admin not on People'], [{ 'ed@example.com': 'read', 'ED@example.com': 'edit' }, 'same person twice'], [{ 'not-an-email': 'read' }, 'bad email']]) {
  r = await post({ action: 'commit', id: 'fox', v: v1, access: bad });
  eq([r.status, r.body.error], [400, 'bad-access'], 'commit refused: ' + why);
}
eq(await libFor('boss@example.com'), 404, 'nothing went live after the refused commits');
r = await post({ action: 'commit', id: 'fox', v: v1, access: { 'Ed@Example.com': 'edit', 'rita@example.com': 'read' } });
eq([r.status, r.body], [200, { ok: true, id: 'fox', bookVersion: 3 }], 'commit: only ok, id and version back (never the Library)');
eq((await libFor('ed@example.com')).map(b => [b.id, b.can]), [['fox', 'edit']], 'Ed can edit');
eq((await libFor('rita@example.com')).map(b => [b.id, b.can]), [['fox', 'read']], 'Rita can read');
let idx = (await L.readIndex(env)).books[0];
eq([idx.by, idx.v], ['publisher:ebooks2', v1], 'the index records the publisher, not a person');
r = await post({ action: 'commit', id: 'fox', v: v1, access: { 'ed@example.com': 'edit', 'rita@example.com': 'read' } });
eq(r.status, 200, 'committing the live slot again is harmless');
eq((await put(v1, 'book.json', JSON.stringify(book))).body.error, 'live-copy', 'the live copy is never written into');

// ---- A new version replaces it; the access map is the one sent; toy and voices stay ----
await R2.put('books/fox/toy.png', new Uint8Array([0x89]));
await R2.put('books/fox/voices/abc/en/1.m4a', 'v');
const nextIdx = (await L.readIndex(env));
await L.writeIndex(env, nextIdx.books.map(b => ({ ...b, toy: 'fox/toy.png?1' })), nextIdx.etag);
r = await post({ action: 'begin', id: 'fox', bookVersion: 4 });
const v2 = r.body.v;
await put(v2, 'book.json', JSON.stringify({ ...book, bookVersion: 4 }));
await put(v2, 'story.json', JSON.stringify(story));
await put(v2, 'pictures/colour/01.jpg', new Uint8Array([4]));
r = await post({ action: 'commit', id: 'fox', v: v2, access: { 'rita@example.com': 'edit' } });
eq([r.status, r.body.bookVersion], [200, 4], 'new version committed');
eq(await libFor('ed@example.com'), [], 'Ed is off the new map');
eq((await libFor('rita@example.com')).map(b => b.can), ['edit'], 'Rita now edits');
ok(!R2.keys().some(k => k.startsWith(`books/fox/${v1}/`)), 'the old copy is gone');
ok(R2.has('books/fox/toy.png') && R2.has('books/fox/voices/abc/en/1.m4a'), 'toy and recorded voices stay');
eq((await L.readIndex(env)).books[0].toy, 'fox/toy.png?1', 'the toy stays on the entry');

// ---- What it cannot do ----
eq(['onRequestGet', 'onRequestDelete', 'onRequest'].filter(f => f in PB), [], 'no read, no delete');
r = await post({ action: 'access', id: 'fox', access: { 'ed@example.com': 'edit' } });
eq([r.status, r.body.error], [400, 'bad-action'], 'no access-only change');
r = await post({ action: 'toy-remove', id: 'fox' });
eq([r.status, r.body.error], [400, 'bad-action'], 'no toy change');

// ---- Admin upload still keeps its access (shared commit path) ----
r = await call(BK.onRequestPost, new Request(ORIGIN + '/api/admin/books', { method: 'POST', headers: { cookie: jar['boss@example.com'], origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'begin', id: 'fox', bookVersion: 5 }) }));
const v3 = r.body.v;
for (const [p, d] of [['book.json', JSON.stringify({ ...book, bookVersion: 5 })], ['story.json', JSON.stringify(story)], ['pictures/colour/01.jpg', 'x']])
  await BK.onRequestPut({ request: new Request(`${ORIGIN}/api/admin/books?${new URLSearchParams({ id: 'fox', v: v3, path: p })}`, { method: 'PUT', headers: { cookie: jar['boss@example.com'], origin: ORIGIN }, body: d }), env });
r = await call(BK.onRequestPost, new Request(ORIGIN + '/api/admin/books', { method: 'POST', headers: { cookie: jar['boss@example.com'], origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'commit', id: 'fox', v: v3 }) }));
eq([r.status, r.body.books[0].access, (await L.readIndex(env)).books[0].by], [200, { 'rita@example.com': 'edit' }, 'boss@example.com'], 'admin commit keeps the map and records the admin');

// ---- Old nonces are swept ----
await R2.put(P.noncePrefix('ebooks2') + 'ancient-nonce-000001', '1', { customMetadata: { at: String(Math.floor(Date.now() / 1000) - 3 * P.WINDOW_S) } });
await P.sweepNonces(env, 'ebooks2');
ok(!R2.has(P.noncePrefix('ebooks2') + 'ancient-nonce-000001'), 'an old nonce is swept');
ok(R2.keys().some(k => k.startsWith(P.noncePrefix('ebooks2'))), 'recent nonces stay');

// ---- The middleware lets the signed path through without a cookie; nothing else ----
const through = async path => {
  let reached = false;
  const res = await MW.onRequest({ request: new Request(ORIGIN + path, { method: 'POST', headers: { accept: 'application/json' } }), env, data: {}, waitUntil() {},
    next: async () => { reached = true; return new Response('{}'); } });
  return [reached, res.status];
};
eq(await through('/api/publisher/books'), [true, 200], 'middleware: publisher path reaches its own check');
eq(await through('/api/publisher/books/x'), [false, 401], 'middleware: nothing below it is open');
eq(await through('/api/admin/books'), [false, 401], 'middleware: admin API still needs a session');

console.log(`publisher.test: ${pass} passed`);
