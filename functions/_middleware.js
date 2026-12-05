// Every request to Book Editor passes here first. Signed-in people (Book Editor's own cookie) get the app; everyone
// else only reaches the sign-in page, the ask-to-join page and /sso (Google / email code via Cloudflare Access).
// Pages and /api calls check that the person is still on the list; plain files (scripts, pictures) check the cookie only.
import { HttpError, json, errorResponse } from '../server/access.js';
import { HEADERS } from '../server/headers.js';
import { alertFailure } from '../server/alert.js';
import { readCookie, sessionUser, makeCookie, clearCookie, hasCookie, SESSION_DAYS } from '../server/session.js';

// /api/publisher/books: eBooks' server, no cookie; every request there is signed and checked (server/publisher.js).
const OPEN = [/^\/signin(\/|$)/, /^\/join(\/|$)/, /^\/sso\/?$/, /^\/signout\/?$/, /^\/404\.html$/, /^\/api\/publisher\/books\/?$/];
const REFRESH_AFTER_S = 30 * 86400;          // a cookie in use is renewed once a month, so active people never get signed out

function harden(res) {
  const r = new Response(res.body, res);
  for (const [k, v] of Object.entries(HEADERS)) r.headers.set(k, v);
  return r;
}
const wantsPage = (request, url) => request.method === 'GET' && (
  ['document', 'iframe'].includes(request.headers.get('sec-fetch-dest')) || (request.headers.get('accept') || '').includes('text/html')
  || url.pathname.endsWith('/') || url.pathname.endsWith('.html'));

export async function onRequest(ctx) {
  const url = new URL(ctx.request.url);
  const res = await guard(ctx, url);
  alertFailure(ctx, url, res.status);                       // a 5xx anywhere → one push to the author (server/alert.js)
  return res;
}

async function guard(ctx, url) {
  const { request, env, next } = ctx;
  if (OPEN.some(r => r.test(url.pathname))) return harden(await next());
  const page = wantsPage(request, url), full = page || url.pathname.startsWith('/api/');
  try {
    if (!full) {
      if (!(await readCookie(request, env))) throw new HttpError(401, 'signed-out');
      return harden(await next());
    }
    const me = await sessionUser(request, env);
    ctx.data.me = me;
    const res = harden(await next());
    const left = me.session.x - Date.now() / 1000;          // renewed monthly; a year-long cookie from before v0.9.0 is cut to 90 days
    if (left < (SESSION_DAYS * 86400) - REFRESH_AFTER_S || left > (SESSION_DAYS + 1) * 86400) res.headers.append('set-cookie', await makeCookie(env, me.email, me.session.v));
    if (page) res.headers.set('cache-control', 'private, no-cache');
    return res;
  } catch (e) {
    if (!(e instanceof HttpError) || e.status !== 401) return harden(errorResponse(e));
    const res = page
      ? new Response(null, { status: 302, headers: { location: '/signin/?next=' + encodeURIComponent(url.pathname + url.search), 'cache-control': 'no-store' } })
      : json({ error: 'signed-out' }, 401);
    if (hasCookie(request)) res.headers.append('set-cookie', clearCookie());
    return harden(res);
  }
}
