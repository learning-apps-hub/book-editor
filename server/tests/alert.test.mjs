// Failure alerts: a 5xx through the middleware sends one push (no names or ids), at most one per 15 minutes.
import assert from 'node:assert/strict';
const A = await import('../alert.js');
const MW = await import('../../functions/_middleware.js');
let pass = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); pass++; };
const pushes = [];
globalThis.fetch = async (u, init = {}) => { pushes.push({ u: String(u), body: init.body, headers: init.headers }); return new Response('ok'); };
const env = { NTFY_URL: 'https://ntfy.example/topic' };
const run = async (path, status, host = 'book-editor-hub.pages.dev') => {
  const waits = [];
  const res = await MW.onRequest({ request: new Request(`https://${host}${path}`, { method: 'POST' }), env, data: {},
    next: async () => new Response('{}', { status }), waitUntil: p => waits.push(p) });
  await Promise.all(waits);
  return res;
};

eq(A.placeOf('/api/admin/people'), '/api/admin/people', 'API path kept');
eq(A.placeOf('/library/fox/1/book.json'), '/library', 'book paths cut to their first part');
eq(A.placeOf('/join/api'), '/join/api', 'join API kept');
eq(A.placeOf('/'), '/', 'home');

eq((await run('/join/api', 200)).status, 200, 'fine call passes through');
eq(pushes.length, 0, 'no push for a fine call');
eq((await run('/join/api', 500)).status, 500, '5xx still reaches the caller');
eq(pushes.length, 1, 'one push for a server error');
assert.match(pushes[0].body, /Server error 500 on the live site \(\/join\/api\)/); pass++;
eq(pushes[0].headers.title, 'Book Editor: something broke', 'push title');
await run('/join/api', 503);
eq(pushes.length, 1, 'second error within 15 minutes: no second push');
A.resetAlerts();
await run('/join/api', 502, 'dev.book-editor-hub.pages.dev');
eq(pushes.length, 2, 'after the gap: another push');
assert.match(pushes[1].body, /on the dev site/); pass++;
A.resetAlerts();
await run('/join/api', 404);
eq(pushes.length, 2, 'a 4xx is not a failure');
eq(A.alertFailure({ env: {} }, new URL('https://x.dev/api'), 500), false, 'no NTFY_URL: nothing sent');

console.log(`alert.test: ${pass} passed`);
