// node server/tests/voice.test.mjs — Tell the story (job 3), server side: upload a take, send it, the author adds or removes
// it, who hears what (C1: the author adds first), the limits, and a new upload of the book keeping its voices. Fake R2.
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
if (!globalThis.crypto) globalThis.crypto = webcrypto;

const S = await import('../session.js');
const A = await import('../access.js');
const L = await import('../library.js');
const LIB = await import('../../functions/library/[[path]].js');
const BK = await import('../../functions/api/admin/books.js');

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
      objs.set(k, { data: bytes(body), etag: 'e' + (++n), meta: o.customMetadata || {} }); return { etag: 'e' + n };
    },
    async delete(k) { for (const x of [].concat(k)) objs.delete(x); },
    async list({ prefix = '' } = {}) {
      return { objects: [...objs.keys()].filter(k => k.startsWith(prefix)).sort().map(k => ({ key: k, size: objs.get(k).data.length, customMetadata: objs.get(k).meta })), truncated: false };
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
const env = { ADMIN_EMAILS: 'boss@example.com', LIBRARY: R2, NTFY_URL: 'https://ntfy.example/topic', SESSION_SECRET: 's'.repeat(40), PASS_PEPPER: 'p'.repeat(40),
  ACCESS_POLICY_ID: 'pol', CF_ACCOUNT_ID: 'acct', CF_ACCESS_TOKEN: 'tok' };
await A.writePeople(env, [
  { email: 'ed@example.com', name: 'Ed', role: 'reader' }, { email: 'rita@example.com', name: 'Rita', role: 'reader' },
  { email: 'nobody@example.com', name: 'Nobody', role: 'reader' }], null);
const jar = {};
for (const e of ['boss@example.com', 'ed@example.com', 'rita@example.com', 'nobody@example.com']) {
  const c = await S.credsFor(env, e); jar[e] = (await S.makeCookie(env, e, c.sv)).split(';')[0];
}
const req = (method, path, { as, body, raw, origin = ORIGIN, headers = {} } = {}) => {
  const h = { ...headers };
  if (as) h.cookie = jar[as];
  if (origin) h.origin = origin;
  if (body !== undefined) h['content-type'] = 'application/json';
  return new Request(ORIGIN + path, { method, headers: h, body: raw !== undefined ? raw : body === undefined ? undefined : JSON.stringify(body) });
};
const call = async (fn, r, extra = {}) => { const res = await fn({ request: r, env, ...extra }); const t = await res.text(); let b; try { b = JSON.parse(t); } catch { b = t; } return { status: res.status, body: b, res }; };
let pass = 0; const ok = (c, m) => { assert.ok(c, m); pass++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); pass++; };
const V = await import('../voice.js');
const API = await import('../../functions/api/voice/[[path]].js');
const ADM = await import('../../functions/api/admin/voices.js');

const lib = (path, as) => call(LIB.onRequestGet, req('GET', '/library/' + path, { as }), { params: { path: path.split('/') } });
const M4A = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20, 1, 2, 3, 4]);
const WEBM = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 9, 9, 9, 9]);
const meta = (o = {}) => encodeURIComponent(JSON.stringify({ dur: 6.5, marks: [2.1, 4.4], n: 3, hash: 'abc123', ...o }));
const put = (path, as, body = M4A, m = meta()) => call(API.onRequestPut,
  req('PUT', '/api/voice/' + path, { as, raw: body, headers: { 'x-voice-meta': m, 'content-type': 'application/octet-stream' } }), { params: { path: path.split('/') } });
const post = (id, as, action) => call(API.onRequestPost, req('POST', '/api/voice/' + id, { as, body: { action } }), { params: { path: [id] } });
const adm = (as, body) => body ? call(ADM.onRequestPost, req('POST', '/api/admin/voices', { as, body })) : call(ADM.onRequestGet, req('GET', '/api/admin/voices', { as }));

// ---- Pure parts ----
eq([V.voiceKind(M4A.buffer), V.voiceKind(WEBM.buffer), V.voiceKind(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer)], ['m4a', 'webm', null], 'kind from the first bytes');
eq(V.cleanMeta(meta()), { dur: 6.5, marks: [2.1, 4.4], n: 3, hash: 'abc123' }, 'meta read');
eq(V.cleanMeta(meta({ marks: [1, 2, 3, 4], n: 2 })).marks, [1], 'marks past n-1 dropped');
eq(V.cleanMeta(meta({ noTitle: true })).noTitle, true, 'noTitle kept when true');
for (const x of [false, 'true', 1, null]) eq('noTitle' in V.cleanMeta(meta({ noTitle: x })), false, `noTitle ${JSON.stringify(x)} dropped`);
{ const doc = { vid: 'a'.repeat(16), state: 'on', by: { name: 'Nan' }, langs: { en: { pages: { 1: { f: 'm4a', dur: 3, marks: [], n: 1, hash: 'h', at: 'x', noTitle: true }, 2: { f: 'm4a', dur: 3, marks: [], n: 1, hash: 'h', at: 'x', noTitle: 'yes' } } } } };
  const out = V.voiceFor(null, 'b'.repeat(16), doc).langs.en.pages;
  eq(out[1].noTitle, true, 'voiceFor passes noTitle on'); eq('noTitle' in out[2], false, 'voiceFor drops a noTitle that is not true'); }
for (const [m, why] of [['%%%', 'not URI JSON'], [meta({ dur: 0 }), 'no duration'], [meta({ dur: 900 }), 'too long'],
  [meta({ marks: [3, 1] }), 'marks go back'], [meta({ marks: [99] }), 'mark past the end'], [meta({ hash: '<x>' }), 'odd hash'], [meta({ n: 0 }), 'no sentences']])
  assert.throws(() => V.cleanMeta(m), /bad-meta/, why), pass++;
const vEd = await S.voiceIdOf(env, 'ed@example.com'), vRita = await S.voiceIdOf(env, 'rita@example.com'), vBoss = await S.voiceIdOf(env, 'boss@example.com');
ok(/^[0-9a-f]{16}$/.test(vEd) && vEd !== vRita && vEd === await S.voiceIdOf(env, 'ed@example.com'), 'voice id: 16 hex, one per person, stable');

// ---- A Library book: Ed may edit, Rita may read, Nobody has no access ----
await L.writeIndex(env, [{ id: 'fox', v: 'v1-20261203000000-aaaaaa', bookVersion: 1, titles: { en: 'The Fox' }, languages: ['en', 'zh'], scenes: 3,
  access: { 'ed@example.com': 'edit', 'rita@example.com': 'read' } }], null);
await R2.put('books/fox/v1-20261203000000-aaaaaa/book.json', '{}');

let r = await put('fox/en/1', 'ed@example.com');
eq([r.status, r.body.voice.state, r.body.voice.mine, Object.keys(r.body.voice.langs.en.pages)], [200, 'draft', true, ['1']], 'Ed records page 1: a draft');
ok(R2.has(`books/fox/voices/${vEd}/en/1.m4a`) && !JSON.stringify(r.body).includes('ed@example.com'), 'take stored; no email in the answer');
eq((await put('fox/en/2', 'rita@example.com', WEBM)).status, 200, 'read access may record too (C2)');
eq((await put('fox/en/1', 'nobody@example.com')).status, 404, 'no access: as if the book were not there');
eq((await put('nofox/en/1', 'ed@example.com')).status, 404, 'unknown book');
eq((await put('fox/fr/1', 'ed@example.com')).status, 400, 'a language the book does not have');
eq((await put('fox/en/4', 'ed@example.com')).status, 400, 'a page past the end');
eq((await put('fox/en/0', 'ed@example.com')).status, 404, 'page 0');
eq((await put('fox/en/1', 'ed@example.com', new Uint8Array([60, 104, 116, 109, 108, 62, 0, 0]))).status, 415, 'not sound: refused');
eq((await put('fox/en/1', 'ed@example.com', M4A, '')).status, 400, 'no meta: refused');
eq((await put('fox/en/1', 'ed@example.com', new Uint8Array(V.MAX_TAKE + 1).fill(0x1a))).status, 413, 'over 3 MB: refused');
eq((await call(API.onRequestPut, req('PUT', '/api/voice/fox/en/1', { as: 'ed@example.com', raw: M4A, origin: 'https://evil.example', headers: { 'x-voice-meta': meta() } }),
  { params: { path: ['fox', 'en', '1'] } })).status, 403, 'other origin: refused');
r = await put('fox/en/1', 'ed@example.com', WEBM);
ok(R2.has(`books/fox/voices/${vEd}/en/1.webm`) && !R2.has(`books/fox/voices/${vEd}/en/1.m4a`), 'page recorded again in the other format: old file gone');

// ---- Who hears what before the author adds it (C1) ----
const names = async as => (await lib('fox/voices.json', as)).body.voices.map(v => `${v.name}:${v.state ?? '-'}:${v.mine}`).sort();
eq(await names('ed@example.com'), ['Ed:draft:true'], 'Ed sees only his own draft');
eq(await names('rita@example.com'), ['Rita:draft:true'], 'Rita sees only her own');
eq(await names('boss@example.com'), ['Ed:draft:false', 'Rita:draft:false'], 'the author sees all, with their state');
eq((await lib(`fox/voices/${vEd}/en/1.webm`, 'rita@example.com')).status, 404, "Rita cannot play Ed's draft");
r = await lib(`fox/voices/${vEd}/en/1.webm`, 'ed@example.com');
eq([r.status, r.res.headers.get('content-type'), r.res.headers.get('x-content-type-options')], [200, 'audio/webm', 'nosniff'], 'Ed plays his own take');
eq((await lib(`fox/voices/${vEd}/en/1.m4a`, 'ed@example.com')).status, 404, 'the old format is gone');
eq((await lib('fox/voices.json', 'nobody@example.com')).status, 404, 'no access: no voices list');

// ---- Send, then the author adds ----
eq((await post('fox', 'nobody@example.com', 'send')).status, 404, 'no access: cannot send');
pushes.length = 0;
r = await post('fox', 'ed@example.com', 'send');
eq([r.status, r.body.voice.state, pushes.length], [200, 'sent', 1], 'Ed sends: sent, one push');
ok(!/ed@|Ed\b|Fox/.test(pushes[0].body + JSON.stringify(pushes[0].headers)), 'the push names nobody and no book');
eq((await post('fox', 'nobody@example.com', 'bogus')).status, 404, 'checked for access before the action');
eq((await post('fox', 'ed@example.com', 'bogus')).status, 400, 'unknown action');
r = await adm('boss@example.com');
eq(r.body.voices.map(v => [v.name, v.email, v.state, v.title, v.takes, v.langs]).sort(), [['Ed', 'ed@example.com', 'sent', 'The Fox', 1, { en: 1 }], ['Rita', 'rita@example.com', 'draft', 'The Fox', 1, { en: 1 }]],
  'author: every voice with who and how much');
eq(r.body.voices.find(v => v.name === 'Ed').webm, true, 'author: a voice with a WebM take says so (may not play on older iPads)');
eq((await adm('ed@example.com')).status, 403, 'readers cannot list voices');
eq((await adm('ed@example.com', { id: 'fox', vid: vEd, action: 'add' })).status, 403, 'readers cannot add');
eq((await adm('boss@example.com', { id: 'fox', vid: 'zz', action: 'add' })).status, 400, 'bad voice id');
eq((await adm('boss@example.com', { id: 'fox', vid: vBoss, action: 'add' })).status, 404, 'no such voice');
r = await adm('boss@example.com', { id: 'fox', vid: vEd, action: 'add' });
eq([r.status, r.body.voice.state], [200, 'on'], 'author adds Ed’s voice');
eq(await names('rita@example.com'), ['Ed:-:false', 'Rita:draft:true'], 'now Rita hears Ed (no state shown to her) and her own');
eq((await lib(`fox/voices/${vEd}/en/1.webm`, 'rita@example.com')).status, 200, 'Rita plays Ed’s take');
r = await post('fox', 'ed@example.com', 'send');
eq(r.body.voice.state, 'on', 'sending again with nothing new keeps an added voice on');

// ---- C1 after adding: a reader's new take reaches nobody else until the author adds it again (Larry, PR #20) ----
r = await put('fox/en/1', 'ed@example.com', M4A, meta({ hash: 'new1' }));
eq([r.status, r.body.voice.state], [200, 'draft'], 'Ed records page 1 again: his voice goes back to draft');
eq(await names('rita@example.com'), ['Rita:draft:true'], 'Rita no longer gets Ed’s voice at all');
eq((await lib(`fox/voices/${vEd}/en/1.m4a`, 'rita@example.com')).status, 404, 'Rita cannot play Ed’s new take');
eq((await lib(`fox/voices/${vEd}/en/1.webm`, 'rita@example.com')).status, 404, '… nor the old one (gone)');
eq((await lib(`fox/voices/${vEd}/en/1.m4a`, 'ed@example.com')).status, 200, 'Ed plays his new take');
eq(await names('boss@example.com'), ['Ed:draft:false', 'Rita:draft:false'], 'the author sees it back in draft');
pushes.length = 0;
r = await post('fox', 'ed@example.com', 'send');
eq([r.body.voice.state, pushes.length], ['sent', 1], 'Ed sends again: sent, the author is told');
eq(await names('rita@example.com'), ['Rita:draft:true'], 'sent is not on: Rita still does not get it');
r = await adm('boss@example.com', { id: 'fox', vid: vEd, action: 'add' });
eq(r.body.voice.state, 'on', 'the author adds it again');
r = await lib('fox/voices.json', 'rita@example.com');
eq(r.body.voices.find(v => v.vid === vEd)?.langs.en.pages['1'].hash, 'new1', 'now Rita gets the new take');
eq((await lib(`fox/voices/${vEd}/en/1.m4a`, 'rita@example.com')).status, 200, '… and plays it');

// ---- An admin's own voice goes on at once ----
await put('fox/zh/3', 'boss@example.com');
pushes.length = 0;
r = await post('fox', 'boss@example.com', 'send');
eq([r.body.voice.state, pushes.length], ['on', 0], 'admin: on at once, no push');
eq((await post('fox', 'rita@example.com', 'remove')).status, 200, 'Rita removes her own voice');
ok(!R2.keys().some(k => k.includes(vRita)), 'every file of it is gone');
eq((await post('nofox', 'rita@example.com', 'send')).status, 404, 'send on an unknown book');
r = await call(API.onRequestPost, req('POST', '/api/voice/fox', { as: 'rita@example.com', body: { action: 'send' } }), { params: { path: ['fox'] } });
eq([r.status, r.body.error], [400, 'nothing-recorded'], 'nothing recorded: nothing to send');

// ---- A new upload of the book keeps its voices; removing the book removes them ----
await R2.put('books/fox/v0-old/book.json', '{}');
const stale = (await L.listAll(env, 'books/fox/')).map(o => o.key)
  .filter(k => !k.startsWith('books/fox/v1-20261203000000-aaaaaa/') && !L.TOY_RE.test(k.slice('books/fox/'.length)) && !k.startsWith('books/fox/voices/'));
eq(stale, ['books/fox/v0-old/book.json'], 'the clean-up rule after an upload leaves voices alone');
ok(/!k\.startsWith\(`books\/\$\{id\}\/voices\/`\)/.test(await (await import('node:fs/promises')).readFile(new URL('../library.js', import.meta.url), 'utf8')),
  'the shared commit (server/library.js) uses that rule');
r = await adm('boss@example.com', { id: 'fox', vid: vEd, action: 'remove' });
eq([r.status, R2.keys().some(k => k.includes(vEd))], [200, false], 'author removes Ed’s voice: every file gone');
eq((await adm('boss@example.com', { id: 'fox', vid: vEd, action: 'remove' })).status, 404, 'removing it twice');

// ---- Limits ----
const many = [];
for (let i = 0; i < V.MAX_VOICES; i++) many.push(R2.put(`books/fox/voices/${String(i).padStart(16, 'a')}/voice.json`, '{}'));
await Promise.all(many);
eq((await put('fox/en/1', 'ed@example.com')).body.error, 'too-many-voices', '20 voices on a book: no new one');
for (let i = 0; i < V.MAX_VOICES; i++) await R2.delete(`books/fox/voices/${String(i).padStart(16, 'a')}/voice.json`);
const full = { format: 'book-editor-voice', version: 1, vid: vEd, by: { email: 'ed@example.com', name: 'Ed' }, state: 'draft', at: '2026-12-03T00:00:00Z',
  langs: { en: { pages: Object.fromEntries(Array.from({ length: V.MAX_TAKES }, (_, i) => [String(i + 1), { f: 'm4a' }])) } } };
await R2.put(V.voiceDocKey('fox', vEd), JSON.stringify(full));
eq((await put('fox/zh/1', 'ed@example.com')).body.error, 'too-many-takes', '400 takes: no new page');
eq((await put('fox/en/1', 'ed@example.com')).status, 200, '…but a page already recorded can be recorded again');

console.log(`voice.test: ${pass} passed`);
