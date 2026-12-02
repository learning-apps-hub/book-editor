// node site/tests/read.test.mjs — the Read space's pure parts (site/read.js): which story languages show,
// which book "Keep reading" offers, the "New" badge, and the story-fit rule (one or two screens per page).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../read.js', import.meta.url), 'utf8');
const R = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// story languages: own pick on this device > admin's preset > menu language > first; only languages the book has
eq(R.shownLangs(['en', 'zh', 'pl'], { device: ['pl'], preset: ['zh', 'en'], ui: 'en' }), ['pl'], 'device pick first');
eq(R.shownLangs(['en', 'zh', 'pl'], { device: ['xx'], preset: ['zh', 'en'], ui: 'en' }), ['zh', 'en'], 'unknown device pick → preset');
eq(R.shownLangs(['en', 'zh'], { preset: ['fr'], ui: 'zh' }), ['zh'], 'preset the book lacks → menu language');
eq(R.shownLangs(['en', 'zh'], { ui: 'ko' }), ['en'], 'else the first language');
eq(R.shownLangs([], { ui: 'en' }), [], 'no languages → none');

// Keep reading: most recent started-and-unfinished book; else the newest never-opened; else none
const books = [{ id: 'new1' }, { id: 'a' }, { id: 'b' }];
eq(R.pickKeep(books, { a: { at: 2, m: 5, t: 10 }, b: { at: 3, m: 5, t: 20 } }), { id: 'b', at: 3, m: 5, kind: 'keep' }, 'most recent wins');
eq(R.pickKeep(books, { a: { at: 6, m: 5, t: 30 }, b: { at: 3, m: 5, t: 20 } }).id, 'b', 'a finished book (The End) is skipped');
eq(R.pickKeep(books, { a: { at: 0, m: 5, t: 30 } }), { id: 'new1', at: 0, m: 0, kind: 'new' }, 'only the cover seen → offer a new book');
eq(R.pickKeep(books, { gone: { at: 2, m: 5, t: 99 }, new1: { at: 7, m: 6, t: 1 }, a: { at: 6, m: 5, t: 1 }, b: { at: 0, m: 0, t: 1 } }), null, 'removed books ignored; all opened and none in progress → none');

// New: shared within 30 days and never opened on this device
const now = Date.parse('2026-12-02T00:00:00Z');
eq(R.isNew({ id: 'x', shared: '2026-11-20T00:00:00Z' }, {}, now), true, 'recent, unopened → New');
eq(R.isNew({ id: 'x', shared: '2026-10-01T00:00:00Z' }, {}, now), false, 'old → not New');
eq(R.isNew({ id: 'x', shared: '2026-11-20T00:00:00Z' }, { x: { at: 0 } }, now), false, 'opened → not New');

// story fit: more than two screens of the page box
eq(R.tooLong(1600, 800), false, 'exactly two screens fits');
eq(R.tooLong(1602, 800), true, 'past two screens → offer smaller words');
eq(R.tooLong(500, 0), false, 'not laid out yet → no hint');

// the page HTML escapes the book's words and shows each shown language once, the first one first
const T = (k, v = {}) => k + JSON.stringify(v), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const html = R.readerHtml({ T, esc, id: 'b', title: 'T', at: 1, m: 3, size: 2, shown: ['zh', 'en'], langs: [{ code: 'en', label: 'English' }, { code: 'zh', label: '中文' }],
  page: { pic: 'p.png', title: { zh: '题' }, text: { en: '<b>hi</b>', zh: '你好' } } });
eq(html.includes('&lt;b&gt;hi&lt;/b&gt;') && !html.includes('<b>hi'), true, 'words escaped');
eq(html.indexOf('lang="zh"><h2>') < html.indexOf('class="rd-w second" lang="en"'), true, 'first shown language first, the second below');
eq((html.match(/class="rd-dots"/g) || []).length, 1, 'dots for a short book');
eq(R.readerHtml({ T, esc, id: 'b', title: 'T', at: 4, m: 3, size: 2, shown: ['en'], langs: [], page: {} }).includes('rd-end'), true, 'past the last page → The End');
const hinted = R.readerHtml({ T, esc, id: 'b', title: 'T', at: 1, m: 3, size: 2, shown: ['en'], hint: true, langs: [{ code: 'en', label: 'English' }, { code: 'zh', label: '中文' }], page: { text: { en: 'x' } } });
eq(hinted.indexOf('class="rd-hint"') > hinted.indexOf('class="rd-langs"') && hinted.indexOf('class="rd-hint"') < hinted.indexOf('class="rd-page"'), true, 'long-page offer opens under the language buttons, not over them');
const hinted1 = R.readerHtml({ T, esc, id: 'b', title: 'T', at: 1, m: 3, size: 2, shown: ['en'], hint: true, langs: [{ code: 'en', label: 'English' }], page: { text: { en: 'x' } } });
eq(hinted1.indexOf('class="rd-hint"') > 0 && hinted1.indexOf('class="rd-hint"') < hinted1.indexOf('</header>'), true, 'one-language book: the offer stays under the header');
console.log(`read.test: ${n} passed`);
