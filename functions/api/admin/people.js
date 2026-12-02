// /api/admin/people — the admin's People list (who may sign in), kept in R2 and pushed to Cloudflare Access (/sso).
//   GET                      → { people: [...], requests: [...waiting to join], fixed: [admin emails set on the server] }
//   POST   { email, name, role }   add or change one person (approving a join request = adding that email);
//                                  a NEW person also gets `invite` back: their one-time link to choose a passcode
//   POST   { action: 'preset', email, preset }   set what this person sees first (server/preset.js); null clears it
//   DELETE { email }               remove one person and end their sessions everywhere
// Admins only; writes only from this site's own pages.
import {
  sameOrigin, readPeople, writePeople, readRequests, writeRequests, cleanText, NAME_MAX, syncPolicy, revokeUser, adminEmails, cleanEmail,
  ROLES, HttpError, json, errorResponse, forgetPeopleCache,
} from '../../../server/access.js';
import { requireAdmin, newInvite, deleteCreds } from '../../../server/session.js';
import { readIndex, writeIndex } from '../../../server/library.js';
import { cleanPreset } from '../../../server/preset.js';

const MAX_PEOPLE = 200;
const view = async (env, people) => ({ people, requests: (await readRequests(env)).requests.map(({ from, ...q }) => q), fixed: adminEmails(env) });

/** Keep-time (FOUNDATION §3): a join request older than REQUEST_DAYS leaves the store, not only the list, when the admin opens People. */
async function dropExpiredRequests(env) {
  try {
    const rq = await readRequests(env);
    if (rq.stored > rq.requests.length) await writeRequests(env, rq.requests, rq.etag);
  } catch { /* a write raced: tried again on the next open */ }
}

async function body(request) {
  if (!(request.headers.get('content-type') || '').startsWith('application/json')) throw new HttpError(415, 'json-only');
  const text = await request.text();
  if (text.length > 32768) throw new HttpError(413, 'too-big');
  try { return JSON.parse(text); } catch { throw new HttpError(400, 'bad-json'); }
}

export async function onRequestGet({ request, env }) {
  try {
    await requireAdmin(request, env);
    const { people } = await readPeople(env);
    await dropExpiredRequests(env);
    return json(await view(env, people));
  } catch (e) { return errorResponse(e); }
}

export async function onRequestPost({ request, env }) {
  try {
    sameOrigin(request);
    const me = await requireAdmin(request, env);
    const b = await body(request);
    const email = cleanEmail(b.email);
    if (!email) throw new HttpError(400, 'bad-email');
    if (b.action === 'preset') return json(await setPreset(env, email, b.preset));
    const role = ROLES.includes(b.role) ? b.role : 'reader';
    const name = cleanText(b.name, NAME_MAX);
    if (name.length < 2) throw new HttpError(400, 'name-needed');
    if (adminEmails(env).includes(email)) throw new HttpError(400, 'fixed-admin');
    const { people, etag } = await readPeople(env);
    const old = people.find(p => p.email === email);
    if (!old && people.length >= MAX_PEOPLE) throw new HttpError(400, 'too-many');
    const next = old
      ? people.map(p => p.email === email ? { ...p, name, role, changedAt: new Date().toISOString() } : p)
      : [...people, { email, name, role, addedAt: new Date().toISOString(), addedBy: me.email }];
    await syncPolicy(env, next);                 // Access first: the list is only saved once sign-in matches it
    await writePeople(env, next, etag);
    const rq = await readRequests(env);          // approved: no longer waiting
    if (rq.requests.some(x => x.email === email)) {
      try { await writeRequests(env, rq.requests.filter(x => x.email !== email), rq.etag); } catch { /* shown again; approving twice is harmless */ }
    }
    if (old) return json(await view(env, next));
    const { token, exp } = await newInvite(env, email);
    const { people: now } = await readPeople(env);
    return json({ ...(await view(env, now)), invite: { email, name, token, exp } });
  } catch (e) { return errorResponse(e); }
}

async function setPreset(env, email, raw) {
  const { people, etag } = await readPeople(env);
  if (!people.some(p => p.email === email)) throw new HttpError(404, 'not-found');
  const preset = cleanPreset(raw);
  const next = people.map(p => {
    if (p.email !== email) return p;
    const { preset: _, ...rest } = p;
    return preset ? { ...rest, preset } : rest;
  });
  await writePeople(env, next, etag);
  forgetPeopleCache();
  return view(env, next);
}

export async function onRequestDelete({ request, env }) {
  try {
    sameOrigin(request);
    const me = await requireAdmin(request, env);
    const email = cleanEmail((await body(request)).email);
    if (!email) throw new HttpError(400, 'bad-email');
    if (email === me.email) throw new HttpError(400, 'not-yourself');
    const { people, etag } = await readPeople(env);
    const next = people.filter(p => p.email !== email);
    if (next.length === people.length) throw new HttpError(404, 'not-found');
    await syncPolicy(env, next);
    await writePeople(env, next, etag);
    await deleteCreds(env, email);               // every Book Editor cookie of theirs stops working
    try {                                        // and no Library book stays open to them if they are ever added again
      const { books, etag } = await readIndex(env);
      if (books.some(b => b.access?.[email])) await writeIndex(env, books.map(b => { const { [email]: _, ...access } = b.access || {}; return { ...b, access }; }), etag);
    } catch { /* not on the list = no access anyway */ }
    try { await revokeUser(env, email); } catch { /* already out of the policy; an Access session alone cannot open the app */ }
    return json(await view(env, next));
  } catch (e) { return errorResponse(e); }
}
