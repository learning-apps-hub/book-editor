// Tell the story (job 3): readers' own recorded voices, kept beside a book's versions so a new upload of the book keeps them.
//   books/<id>/voices/<vid>/voice.json         { format: 'book-editor-voice', version: 1, vid, by: { email, name },
//                                                state: 'draft' | 'sent' | 'on', at, sentAt?,
//                                                langs: { <lang>: { pages: { "<n>": { f, mime, dur, marks, n, hash, at, noTitle? } } } } }
//   books/<id>/voices/<vid>/<lang>/<n>.<f>     one take (f = 'm4a' | 'webm')
// vid = voiceIdOf(email) (server/session.js): never the email. Who hears a voice: everyone who may read the book once an
// admin added it ('on'); before that only the recorder and admins (design C1, "author adds first").
// A reader's new take on an added voice takes it back to 'draft' (hidden from others) until an admin adds it again.
import { HttpError } from './access.js';

export const MAX_TAKE = 3 * 1024 * 1024, MAX_TAKES = 400, MAX_VOICES = 20, MAX_PAGE = 999;
export const VID_RE = /^[0-9a-f]{16}$/, LANG_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,39}$/;
export const TAKE_RE = /^voices\/([0-9a-f]{16})\/([A-Za-z0-9][A-Za-z0-9-]{0,39})\/([1-9][0-9]{0,2})\.(m4a|webm)$/;
export const STATES = ['draft', 'sent', 'on'];
const MIME = { m4a: 'audio/mp4', webm: 'audio/webm' };
export const voiceMime = f => MIME[f] || 'application/octet-stream';
export const voicesPrefix = id => `books/${id}/voices/`;
export const voiceDocKey = (id, vid) => `books/${id}/voices/${vid}/voice.json`;
export const takeKeyOf = (id, vid, lang, n, f) => `books/${id}/voices/${vid}/${lang}/${n}.${f}`;

/** 'm4a' | 'webm' | null, from the take's first bytes (never from its name or the header the browser sent). */
export function voiceKind(buf) {
  const b = new Uint8Array(buf.slice(0, 12));
  if (b.length >= 8 && String.fromCharCode(...b.slice(4, 8)) === 'ftyp') return 'm4a';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm';
  return null;
}

/** The take's timing from the x-voice-meta header (URI-encoded JSON { dur, marks, n, hash, noTitle? }), checked and trimmed.
 *  noTitle (B8 …81f7): the take was recorded without the page title; kept only when exactly true. */
export function cleanMeta(raw) {
  let m;
  try { m = JSON.parse(decodeURIComponent(String(raw || ''))); } catch { throw new HttpError(400, 'bad-meta'); }
  const dur = Number(m?.dur), n = Math.floor(Number(m?.n));
  if (!(dur > 0 && dur <= 200) || !(n >= 1 && n <= 500) || !Array.isArray(m.marks)) throw new HttpError(400, 'bad-meta');
  const marks = m.marks.slice(0, n - 1).map(Number);
  if (marks.some((x, i) => !(x >= 0 && x <= dur) || (i && x < marks[i - 1]))) throw new HttpError(400, 'bad-meta');
  const hash = String(m.hash ?? '').slice(0, 40);
  if (!/^[0-9a-z]*$/i.test(hash)) throw new HttpError(400, 'bad-meta');
  return { dur: Math.round(dur * 100) / 100, marks: marks.map(x => Math.round(x * 100) / 100), n, hash, ...(m.noTitle === true ? { noTitle: true } : {}) };
}

export const takeCount = doc => Object.values(doc?.langs || {}).reduce((a, l) => a + Object.keys(l?.pages || {}).length, 0);

export async function readVoice(env, id, vid) {
  const obj = await env.LIBRARY.get(voiceDocKey(id, vid));
  return obj ? { doc: await obj.json(), etag: obj.etag } : { doc: null, etag: null };
}
export async function writeVoice(env, id, doc, etag) {
  const opts = { httpMetadata: { contentType: 'application/json' } };
  opts.onlyIf = etag ? { etagMatches: etag } : { uploadedBefore: new Date(0) };
  const res = await env.LIBRARY.put(voiceDocKey(id, doc.vid), JSON.stringify(doc), opts);
  if (res === null) throw new HttpError(409, 'changed');
}
/** Read, change and write voice.json; one retry when someone else wrote it in between. */
export async function changeVoice(env, id, vid, fn) {
  for (let i = 0; ; i++) {
    const { doc, etag } = await readVoice(env, id, vid);
    const next = await fn(doc);
    if (!next) return doc;
    try { await writeVoice(env, id, next, etag); return next; }
    catch (e) { if (i || e.status !== 409) throw e; }
  }
}
/** Every voice of a book: [doc]. */
export async function voicesOf(env, id) {
  const r = [];
  let cursor;
  do {
    const page = await env.LIBRARY.list({ prefix: voicesPrefix(id), cursor });
    for (const o of page.objects) if (o.key.endsWith('/voice.json')) r.push(o.key);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  const docs = await Promise.all(r.map(async k => (await env.LIBRARY.get(k))?.json()));
  return docs.filter(d => d && VID_RE.test(d.vid || ''));
}
/** May this person hear this voice? Admins and the recorder always; everyone else once it is on the book. */
export const canHear = (me, myVid, doc) => !!doc && (me?.role === 'admin' || doc.vid === myVid || doc.state === 'on');
/** One voice as a reader's app sees it: no email. `state` only for the recorder and admins. */
export function voiceFor(me, myVid, doc) {
  const mine = doc.vid === myVid, admin = me?.role === 'admin';
  const langs = Object.fromEntries(Object.entries(doc.langs || {}).map(([l, x]) => [l, { pages: Object.fromEntries(
    Object.entries(x?.pages || {}).map(([n, p]) => [n, { f: p.f, dur: p.dur, marks: p.marks, n: p.n, hash: p.hash, at: p.at, ...(p.noTitle === true ? { noTitle: true } : {}) }])) }]));
  return { vid: doc.vid, name: doc.by?.name || '', mine, ...(mine || admin ? { state: doc.state } : {}), at: doc.at, langs };
}
