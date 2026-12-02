// Failure alerts (audit F10): a server error (5xx) sends one push to the author's phone (NTFY_URL), at most one per
// ALERT_GAP_MS per running copy, so a broken store does not flood her. The push names the site and the kind of call only:
// no names, emails, book ids or error text (those stay in the Cloudflare logs).
export const ALERT_GAP_MS = 15 * 60e3;
let last = 0;
export const resetAlerts = () => { last = 0; };

/** Where it broke, without anything personal: API paths are fixed words; any other path keeps its first part only. */
export function placeOf(pathname) {
  const p = String(pathname || '/');
  if (/^\/(api|join|signin)(\/[a-z-]+)*\/?$/.test(p)) return p.replace(/\/$/, '') || '/';
  return '/' + (p.split('/')[1] || '');
}

/** Sends the push in the background when `status` is a server error; returns true when one was sent. */
export function alertFailure(ctx, url, status, now = Date.now()) {
  const env = ctx?.env || {};
  if (!(status >= 500) || !env.NTFY_URL || now - last < ALERT_GAP_MS) return false;
  last = now;
  const site = /(^|\.)dev\./.test(url.hostname) ? 'dev site' : 'live site';
  const send = fetch(env.NTFY_URL, { method: 'POST', body: `Server error ${status} on the ${site} (${placeOf(url.pathname)}). Details are in the Cloudflare logs.`,
    headers: { title: 'Book Editor: something broke', tags: 'warning', priority: '4' } }).catch(() => { /* the logs still have it */ });
  if (typeof ctx.waitUntil === 'function') ctx.waitUntil(send);
  return true;
}
