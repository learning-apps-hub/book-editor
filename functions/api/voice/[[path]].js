// Tell the story (job 3): a reader's own voice for a Library book (server/voice.js has the store).
//   PUT  /api/voice/<id>/<lang>/<n>   body = one take (≤ 3 MB, MP4/AAC or WebM by its first bytes); header x-voice-meta =
//                                     URI-encoded JSON { dur, marks, n, hash }. Replaces this person's take for that page.
//                                     A reader's voice that was on the book goes back to draft (only the author's add puts it on).
//   POST /api/voice/<id> { action: 'send' }    → the author gets it (state 'sent'; an admin's own voice goes on at once)
//   POST /api/voice/<id> { action: 'remove' }  → this person's voice on this book is deleted, every take
// Anyone who may read the book may record it (design C2). Never for the sample book: it is not in the Library.
import { sameOrigin, HttpError, json, errorResponse } from '../../../server/access.js';
import { sessionUser, voiceIdOf } from '../../../server/session.js';
import { readIndex, canOn, listAll, deleteAll, ID_RE } from '../../../server/library.js';
import { MAX_TAKE, MAX_TAKES, MAX_VOICES, MAX_PAGE, LANG_RE, voiceKind, cleanMeta, changeVoice, takeCount, takeKeyOf,
  voicesPrefix, voiceFor } from '../../../server/voice.js';

async function bookFor(request, env, id) {
  sameOrigin(request);
  const me = await sessionUser(request, env);
  if (!ID_RE.test(id || '')) throw new HttpError(404, 'no-book');
  const { books } = await readIndex(env);
  const entry = books.find(b => b.id === id);
  if (!canOn(me, entry)) throw new HttpError(404, 'no-book');
  return { me, entry, vid: await voiceIdOf(env, me.email) };
}

export async function onRequestPut({ request, env, params }) {
  try {
    const [id, lang, num, ...more] = [].concat(params.path || []);
    const n = Number(num);
    if (more.length || !LANG_RE.test(lang || '') || !/^[1-9][0-9]{0,2}$/.test(num || '') || n > MAX_PAGE) throw new HttpError(404, 'not-found');
    const { me, entry, vid } = await bookFor(request, env, id);
    if (!(entry.languages || []).includes(lang)) throw new HttpError(400, 'bad-lang');
    if (entry.scenes && n > entry.scenes) throw new HttpError(400, 'bad-page');
    const meta = cleanMeta(request.headers.get('x-voice-meta'));
    if (Number(request.headers.get('content-length') || 0) > MAX_TAKE) throw new HttpError(413, 'too-big');
    const buf = await request.arrayBuffer();
    if (buf.byteLength > MAX_TAKE) throw new HttpError(413, 'too-big');
    const f = voiceKind(buf);
    if (!f) throw new HttpError(415, 'not-audio');
    const at = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
    let old = null;
    // Check the limits before the file is written, so a refused take leaves nothing behind.
    await changeVoice(env, id, vid, async doc => {
      if (!doc) {
        const others = (await listAll(env, voicesPrefix(id))).filter(o => o.key.endsWith('/voice.json')).length;
        if (others >= MAX_VOICES) throw new HttpError(507, 'too-many-voices');
      } else if (!doc.langs?.[lang]?.pages?.[n] && takeCount(doc) >= MAX_TAKES) throw new HttpError(507, 'too-many-takes');
      return null;
    });
    await env.LIBRARY.put(takeKeyOf(id, vid, lang, n, f), buf, { httpMetadata: { contentType: f === 'm4a' ? 'audio/mp4' : 'audio/webm' } });
    const doc = await changeVoice(env, id, vid, doc => {
      const d = doc || { format: 'book-editor-voice', version: 1, vid, by: { email: me.email, name: me.name || '' }, state: 'draft', at, langs: {} };
      d.by = { email: me.email, name: me.name || '' };                     // the name the admin gave, as it is now
      // C1, "author adds first": a reader's new take on a voice that is on the book takes the whole voice back to draft,
      // so nobody else hears it until the author adds it again (Larry's condition on PR #20). An admin's own voice stays on.
      if (d.state === 'on' && me.role !== 'admin') { d.state = 'draft'; delete d.sentAt; }
      const pages = ((d.langs[lang] ||= { pages: {} }).pages ||= {});
      old = pages[n]?.f !== f ? pages[n]?.f : null;
      pages[n] = { f, mime: f === 'm4a' ? 'audio/mp4' : 'audio/webm', ...meta, at };
      d.at = at;
      return d;
    });
    if (old) await env.LIBRARY.delete(takeKeyOf(id, vid, lang, n, old));    // the same page, recorded in the other format before
    return json({ ok: true, voice: voiceFor(me, vid, doc) });
  } catch (e) { return errorResponse(e); }
}

export async function onRequestPost({ request, env, params }) {
  try {
    const segs = [].concat(params.path || []);
    if (segs.length !== 1) throw new HttpError(404, 'not-found');
    const { me, entry, vid } = await bookFor(request, env, segs[0]);
    if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw new HttpError(415, 'json-only');
    let b; try { b = JSON.parse((await request.text()).slice(0, 2000)); } catch { throw new HttpError(400, 'bad-json'); }
    const id = entry.id;
    if (b?.action === 'remove') {
      await deleteAll(env, (await listAll(env, `${voicesPrefix(id)}${vid}/`)).map(o => o.key));
      return json({ ok: true });
    }
    if (b?.action !== 'send') throw new HttpError(400, 'bad-action');
    const admin = me.role === 'admin';
    const doc = await changeVoice(env, id, vid, doc => {
      if (!doc || !takeCount(doc)) throw new HttpError(400, 'nothing-recorded');
      // 'on' stays on only when nothing changed since the author added it: any new take took it back to draft (PUT).
      return { ...doc, state: admin || doc.state === 'on' ? 'on' : 'sent', sentAt: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z') };
    });
    if (!admin && env.NTFY_URL) {
      try {
        await fetch(env.NTFY_URL, { method: 'POST', body: 'A reader recorded a story. Open Settings to hear it.',
          headers: { title: 'Book Editor: a voice was sent', tags: 'microphone', click: new URL(request.url).origin + '/#settings' } });
      } catch { /* the voice is stored; the push is only a nudge */ }
    }
    return json({ ok: true, voice: voiceFor(me, vid, doc) });
  } catch (e) { return errorResponse(e); }
}
