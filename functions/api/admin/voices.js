// /api/admin/voices — readers' recorded voices on Library books (Tell the story; server/voice.js), for the author.
//   GET                                   → { voices: [{ id, title, vid, name, email, state, at, sentAt, takes, webm, langs: { <lang>: pages } }] }
//                                           newest first; drafts included (the author may see one being made)
//   POST { id, vid, action: 'add' }       → state 'on': everyone who may read the book can hear it
//   POST { id, vid, action: 'remove' }    → the voice and every take of it are deleted
// Admins only.
import { sameOrigin, HttpError, json, errorResponse } from '../../../server/access.js';
import { requireAdmin } from '../../../server/session.js';
import { readIndex, listAll, deleteAll, ID_RE } from '../../../server/library.js';
import { voicesOf, changeVoice, takeCount, voicesPrefix, VID_RE } from '../../../server/voice.js';

const titleOf = b => b.titles?.[b.languages?.[0]] || Object.values(b.titles || {})[0] || b.id;
const row = (b, d) => ({ id: b.id, title: titleOf(b), vid: d.vid, name: d.by?.name || '', email: d.by?.email || '', state: d.state,
  at: d.at, ...(d.sentAt ? { sentAt: d.sentAt } : {}), takes: takeCount(d),
  webm: Object.values(d.langs || {}).some(x => Object.values(x?.pages || {}).some(p => p?.f === 'webm')),   // may not play on older iPads
  langs: Object.fromEntries(Object.entries(d.langs || {}).map(([l, x]) => [l, Object.keys(x?.pages || {}).length])) });

export async function onRequestGet({ request, env }) {
  try {
    await requireAdmin(request, env);
    const { books } = await readIndex(env);
    const per = await Promise.all(books.map(async b => (await voicesOf(env, b.id)).map(d => row(b, d))));
    const voices = per.flat().sort((a, b) => (b.sentAt || b.at || '').localeCompare(a.sentAt || a.at || ''));
    return json({ voices });
  } catch (e) { return errorResponse(e); }
}

export async function onRequestPost({ request, env }) {
  try {
    sameOrigin(request);
    await requireAdmin(request, env);
    if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw new HttpError(415, 'json-only');
    let b; try { b = JSON.parse((await request.text()).slice(0, 2000)); } catch { throw new HttpError(400, 'bad-json'); }
    const id = String(b?.id ?? ''), vid = String(b?.vid ?? '');
    if (!ID_RE.test(id) || !VID_RE.test(vid)) throw new HttpError(400, 'bad-voice');
    const { books } = await readIndex(env), entry = books.find(x => x.id === id);
    if (!entry) throw new HttpError(404, 'no-book');
    if (b.action === 'remove') {
      const keys = (await listAll(env, `${voicesPrefix(id)}${vid}/`)).map(o => o.key);
      if (!keys.length) throw new HttpError(404, 'no-voice');
      await deleteAll(env, keys);
      return json({ ok: true });
    }
    if (b.action !== 'add') throw new HttpError(400, 'bad-action');
    const doc = await changeVoice(env, id, vid, d => {
      if (!d) throw new HttpError(404, 'no-voice');
      return { ...d, state: 'on', addedAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z') };
    });
    return json({ ok: true, voice: row(entry, doc) });
  } catch (e) { return errorResponse(e); }
}
