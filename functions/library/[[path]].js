// /library/… — the private Library, served from R2 to signed-in people, each seeing only the books opened to them.
//   GET /library/library.json      the Library list for this person (404 while no book was ever added: the app shows the sample)
//   GET /library/<id>/<file>       one file of a book this person may see (book.json, story.json, pictures/…)
//   GET /library/<id>/toy.<ext>    the book's toy for the holiday scene, when an admin set one
//   GET /library/<id>/voices.json  the recorded voices this person may hear (server/voice.js): on the book, their own, or all for admins
//   GET /library/<id>/voices/<vid>/<lang>/<n>.<m4a|webm>   one take, under the same rule
import { HttpError, json, errorResponse } from '../../server/access.js';
import { sessionUser, voiceIdOf } from '../../server/session.js';
import { readIndex, libraryFor, canOn, bookPrefix, typeOf, toyKey, ID_RE, PATH_RE, TOY_RE } from '../../server/library.js';
import { voicesOf, readVoice, canHear, voiceFor, voiceMime, takeKeyOf, TAKE_RE } from '../../server/voice.js';

export async function onRequestGet({ request, env, params }) {
  try {
    const me = await sessionUser(request, env);
    const segs = [].concat(params.path || []);
    const { books, exists } = await readIndex(env);
    if (segs.length === 1 && segs[0] === 'library.json') {
      if (!exists) throw new HttpError(404, 'no-library');
      return json(libraryFor(me, books));
    }
    const [id, ...rest] = segs, path = rest.join('/');
    const toy = TOY_RE.exec(path), take = TAKE_RE.exec(path), list = path === 'voices.json';
    if (!ID_RE.test(id || '') || !(toy || take || list || PATH_RE.test(path))) throw new HttpError(404, 'not-found');
    const entry = books.find(b => b.id === id);
    if (!canOn(me, entry)) throw new HttpError(404, 'not-found');          // never says whether a hidden book exists
    if (list || take) {
      const myVid = await voiceIdOf(env, me.email), cc = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };
      if (list) {
        const voices = (await voicesOf(env, id)).filter(d => canHear(me, myVid, d)).map(d => voiceFor(me, myVid, d));
        return new Response(JSON.stringify({ voices }), { headers: { ...cc, 'content-type': 'application/json; charset=utf-8' } });
      }
      const [, vid, lang, n, f] = take, { doc } = await readVoice(env, id, vid);
      if (!canHear(me, myVid, doc) || doc.langs?.[lang]?.pages?.[n]?.f !== f) throw new HttpError(404, 'not-found');
      const obj = await env.LIBRARY.get(takeKeyOf(id, vid, lang, n, f));
      if (!obj) throw new HttpError(404, 'not-found');
      return new Response(obj.body, { headers: { 'cache-control': 'private, max-age=600', 'x-content-type-options': 'nosniff', 'content-type': voiceMime(f) } });
    }
    if (toy && !entry.toy) throw new HttpError(404, 'not-found');
    const obj = await env.LIBRARY.get(toy ? toyKey(id, toy[1]) : bookPrefix(id, entry.v) + path, { onlyIf: request.headers });
    if (!obj) throw new HttpError(404, 'not-found');
    const headers = { etag: obj.httpEtag, 'cache-control': 'private, max-age=600', 'x-content-type-options': 'nosniff' };
    if (!('body' in obj) || !obj.body) return new Response(null, { status: 304, headers });
    return new Response(obj.body, { headers: { ...headers, 'content-type': typeOf(path) } });
  } catch (e) { return errorResponse(e); }
}
