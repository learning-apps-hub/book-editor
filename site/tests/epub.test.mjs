// node site/tests/epub.test.mjs — the Apple Books file (site/epub.js): sheets, sentence ids, SMIL clips, durations, the
// package file, XML that parses in every language.
import assert from 'node:assert/strict';
import * as E from '../epub.js';
import { textHash, pageSentences } from '../voice.js';

let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; }, ok = (c, m) => eq(!!c, true, m);

/** Well-formed XML: tags balance, attributes quoted, only the five entities (or numeric ones). Returns '' or the problem. */
function wellFormed(s) {
  const body = s.replace(/^<\?xml[^>]*\?>\s*/, '').replace(/<!DOCTYPE[^>]*>/, '');
  const stack = [], re = /<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+="[^"<]*")*)\s*(\/?)>|<|&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g;
  let m;
  while ((m = re.exec(body))) {
    if (!m[2]) return `stray ${m[0]} at ${m.index}: ${body.slice(m.index, m.index + 40)}`;
    if (m[1]) { if (stack.pop() !== m[2]) return `bad close ${m[2]}`; }
    else if (!m[4]) stack.push(m[2]);
  }
  return stack.length ? `unclosed ${stack.join(',')}` : '';
}

const story = [
  { number: 1, title: { en: 'The Sniff', zh: '一声' }, text: { en: 'One night Pip heard a sniff. A hedgehog sat under a fern.\n\nPip said "hello" & smiled <3.', zh: '一天晚上，皮普听到一声。刺猬坐在蕨叶下。\n\n皮普笑了。' } },
  { number: 2, title: { en: 'Friends' }, text: { en: 'They became friends.', zh: '他们成了朋友。' } },
  { number: 3, title: {}, text: { en: 'The end of the walk.' } },
];
const shown = ['en', 'zh'];
const lensOf = (p, l) => pageSentences(p, l).length;
eq(lensOf(story[0], 'en'), 4, 'page 1 en: title + 3 sentences');
const take = (p, l, marks, dur, extra = {}) => ({ marks, dur, n: lensOf(p, l), hash: textHash(p, l), ...extra });
const takes = {
  'en/1': take(story[0], 'en', [1.5, 4, 6.5], 9),
  'zh/1': take(story[0], 'zh', [1, 3], 7),
  'en/2': { marks: [1], dur: 4, n: 7, hash: 'x' },                 // words changed a lot: the whole block lights
  'en/3': take(story[2], 'en', [], 3),
};
const audio = { 'en/1': { bytes: new Uint8Array([1]), dur: 9.2 }, 'zh/1': { bytes: new Uint8Array([2]), dur: 7 }, 'en/2': { bytes: new Uint8Array([3]), dur: 4 } };
const pics = { front: { path: 'img/front.jpg', bytes: new Uint8Array([9]) }, back: { path: 'img/back.png', bytes: new Uint8Array([8]) },
  pages: { 1: { path: 'img/1.jpg', bytes: new Uint8Array([7]) }, 2: { path: 'img/2.jpg', bytes: new Uint8Array([6]) } } };
const labels = { cover: 'Cover', page: k => `Page ${k}`, play: 'Read to me' };
const base = { bookId: 'pip', vid: 'me', title: 'Pip & the "Hedgehog"', shown, story, takes, audio, pics, labels, narrator: 'Grandma', modified: '2026-12-03T08:00:00Z', size: 30 };

// units: the title only in the first language; one unit per paragraph per language
const u = E.units(story[0], shown);
eq(u.map(x => [x.l, !!x.title, x.sents.map(s => s.i)]), [['en', true, [1, 2]], ['en', false, [3]], ['zh', false, [1, 2]], ['zh', false, [3]]], 'units');

const files = E.epubFiles(base), byPath = Object.fromEntries(files.map(f => [f.path, typeof f.bytes === 'string' ? f.bytes : f.bytes]));
eq(files[0], { path: 'mimetype', bytes: 'application/epub+zip' }, 'mimetype first');
eq(files[1].path, 'META-INF/container.xml', 'container second');
for (const f of files) if (typeof f.bytes === 'string' && f.path !== 'mimetype') eq(wellFormed(f.bytes), '', `well-formed ${f.path}`);

// the package: every manifest file exists, nothing extra, spine order, overlays
const opf = byPath['OEBPS/book.opf'];
const items = [...opf.matchAll(/<item id="([^"]+)" href="([^"]+)" media-type="([^"]+)"([^>]*)\/>/g)].map(m => ({ id: m[1], href: m[2], type: m[3], rest: m[4] }));
eq(items.map(i => 'OEBPS/' + i.href).sort(), files.filter(f => f.path.startsWith('OEBPS/') && f.path !== 'OEBPS/book.opf').map(f => f.path).sort(), 'manifest = files');
eq([...opf.matchAll(/<itemref idref="([^"]+)"/g)].map(m => m[1]), ['p000', 'p001', 'p002', 'p003', 'p004'], 'spine: cover, pages, back');
ok(opf.includes('<meta property="rendition:layout">pre-paginated</meta>'), 'fixed layout');
ok(opf.includes('<meta property="media:active-class">-epub-media-overlay-active</meta>'), 'active class');
ok(/<item id="img0" href="img\/front.jpg" media-type="image\/jpeg" properties="cover-image"\/>/.test(opf), 'cover image');
eq(items.filter(i => i.type === 'audio/m4a').map(i => i.href), ['audio/en-1.m4a', 'audio/zh-1.m4a', 'audio/en-2.m4a'], 'audio as audio/m4a');
eq(items.filter(i => /media-overlay/.test(i.rest)).map(i => i.id), ['p001', 'p002'], 'overlays only where a voice plays');
ok(/<dc:title>Pip &amp; the &quot;Hedgehog&quot;<\/dc:title>/.test(opf), 'title escaped');
eq([...opf.matchAll(/<dc:language>([^<]+)</g)].map(m => m[1]), ['en', 'zh'], 'languages');
ok(/<dc:identifier id="bookid">urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}<\/dc:identifier>/.test(opf), 'uuid');
eq(E.uuidOf('a|b|en'), E.uuidOf('a|b|en'), 'same export → same id');
ok(E.uuidOf('a|b|en') !== E.uuidOf('a|b|zh'), 'other languages → other id');

// SMIL: every text src resolves to an id in its page; clips rise and stay inside the take; durations add up
const durs = Object.fromEntries([...opf.matchAll(/<meta property="media:duration" refines="#([^"]+)">([^<]+)</g)].map(m => [m[1], m[2]]));
const total = opf.match(/<meta property="media:duration">([^<]+)</)[1];
const hms = s => { const [h, m, x] = s.split(':'); return +h * 3600 + +m * 60 + +x; };
let sum = 0;
for (const f of files.filter(f => f.path.endsWith('.smil'))) {
  const pars = [...f.bytes.matchAll(/<text src="([^"#]+)#([^"]+)"\/><audio src="([^"]+)" clipBegin="([\d.]+)s" clipEnd="([\d.]+)s"\/>/g)];
  ok(pars.length, `${f.path} has pars`);
  let last = { au: '', end: 0 }, d = 0;
  for (const [, page, id, au, b, e] of pars) {
    ok(byPath['OEBPS/' + page].includes(`id="${id}"`), `${f.path}: #${id} in ${page}`);
    const a = audio[au.replace(/^audio\/|\.m4a$/g, '').replace('-', '/')];
    ok(+e > +b && +b >= (last.au === au ? last.end - 1e-6 : 0) && +e <= a.dur + 1e-6, `${f.path}: clip ${b}-${e} rises, inside ${a.dur}`);
    last = { au, end: +e }; d += e - b;
  }
  const sid = 'm' + f.path.match(/p(\d+[-\d]*)\.smil/)[1];
  ok(Math.abs(hms(durs[sid]) - d) < 0.002, `${sid} duration = its clips`);
  sum += d;
}
ok(Math.abs(hms(total) - sum) < 0.005, 'book duration = all pages');
eq(hms(total), 9.2 + 7 + 4, 'whole takes: page 1 both languages, page 2 whole block');

// page 1: English clips follow the taps, the last one runs to the file's real end; Chinese starts at 0 (its title is not on the page)
const s1 = byPath['OEBPS/p001.smil'];
ok(s1.includes('<text src="p001.xhtml#s-en-0"/><audio src="audio/en-1.m4a" clipBegin="0.000s" clipEnd="1.500s"/>'), 'en title clip');
ok(s1.includes('#s-en-3"/><audio src="audio/en-1.m4a" clipBegin="6.500s" clipEnd="9.200s"/>'), 'last clip to the real end');
ok(s1.includes('#s-zh-1"/><audio src="audio/zh-1.m4a" clipBegin="0.000s" clipEnd="3.000s"/>'), 'zh: hidden title time goes to sentence 1');
ok(!s1.includes('#s-zh-0'), 'no par for a sentence not on the page');
ok(s1.indexOf('en-1.m4a') < s1.indexOf('zh-1.m4a'), 'languages in the shown order');
// page 2: words changed → one par for the whole English block
eq([...byPath['OEBPS/p002.smil'].matchAll(/<par /g)].length, 1, 'changed take → one par');
ok(byPath['OEBPS/p002.smil'].includes('#w-en"/><audio src="audio/en-2.m4a" clipBegin="0.000s" clipEnd="4.000s"/>'), 'whole block clip');
ok(byPath['OEBPS/p002.xhtml'].includes('id="w-en"'), 'block id on the page');
// page 3: a take whose audio Books cannot play (not in `audio`) → no SMIL, page in without voice
ok(!byPath['OEBPS/p003.smil'] && byPath['OEBPS/p003.xhtml'], 'silent page');

// pages: escaped text, the picture, the start/stop button on the cover, the size in the CSS
ok(byPath['OEBPS/p001.xhtml'].includes('Pip said &quot;hello&quot; &amp; smiled &lt;3.'), 'text escaped');
ok(byPath['OEBPS/p001.xhtml'].includes('<img src="img/1.jpg" alt=""/>'), 'picture');
ok(/ibooks:readaloud="startstop"/.test(byPath['OEBPS/p000.xhtml']) && byPath['OEBPS/p000.xhtml'].includes('xmlns:ibooks='), 'cover button');
ok(byPath['OEBPS/p003.xhtml'].includes('class="pg nopic"'), 'no picture → words centred');
ok(byPath['OEBPS/p004.xhtml'].includes('img/back.png'), 'back cover last');
ok(byPath['OEBPS/book.css'].includes('font-size: 30px'), 'size');
ok(/<meta name="viewport" content="width=1200, height=800"\/>/.test(byPath['OEBPS/p001.xhtml']), 'viewport');
eq(byPath['OEBPS/nav.xhtml'].match(/<a href/g).length, 4, 'nav: cover + 3 pages');

// a page cut over two sheets: the second sheet carries on in the same take
const cutFiles = E.epubFiles({ ...base, cuts: { 1: [2, 2] } }), cp = Object.fromEntries(cutFiles.map(f => [f.path, f.bytes]));
ok(cp['OEBPS/p001-2.xhtml'] && cp['OEBPS/p001-2.smil'], 'continuation sheet with its own SMIL');
ok(cp['OEBPS/p001-2.xhtml'].includes('class="pg nopic"'), 'continuation: words only');
ok(cp['OEBPS/p001-2.smil'].includes('#s-zh-1"/><audio src="audio/zh-1.m4a" clipBegin="0.000s"'), 'zh starts on the second sheet');
ok(cp['OEBPS/p001.smil'].includes('#s-en-3"/><audio src="audio/en-1.m4a" clipBegin="6.500s" clipEnd="9.200s"'), 'en stays on the first');
eq([...cp['OEBPS/book.opf'].matchAll(/<itemref idref="([^"]+)"/g)].map(m => m[1]), ['p000', 'p001', 'p001-2', 'p002', 'p003', 'p004'], 'spine with the continuation');
eq(cp['OEBPS/nav.xhtml'].match(/<a href/g).length, 4, 'nav lists book pages only');
for (const f of cutFiles) if (typeof f.bytes === 'string' && f.path !== 'mimetype') eq(wellFormed(f.bytes), '', `cut: well-formed ${f.path}`);

// every language escapes: control characters dropped, CJK kept
eq(E.xml('a\u0001b<é中>'), 'ab&lt;é中&gt;', 'xml()');
eq(E.clockHms(3723.4567), '1:02:03.457', 'h:mm:ss.mmm');
eq(E.clockS(1.5), '1.500s', 'seconds');

// plan: which pages play, which are silent (format), which have no voice
eq(E.plan({ story, shown, heard: takes, playable: new Set(['en/1', 'zh/1', 'en/2']) }), { pages: [1, 2], silent: [3], missing: [], langs: ['en', 'zh'] }, 'plan');
eq(E.plan({ story, shown: ['zh'], heard: { 'zh/1': takes['zh/1'] }, playable: new Set() }), { pages: [], silent: [1], missing: [2], langs: ['zh'] }, 'plan: zh only');
const story3 = [{ title: { en: 'Only a title' } }, { title: { en: 'T' }, text: { en: 'x.' } }], t3 = { 'en/2': { noTitle: true } };
eq(E.plan({ story: story3, shown: ['en'], heard: t3, playable: new Set(['en/2']) }).missing, [1], 'plan, titles on: a title-only page is missing');
eq(E.plan({ story: story3, shown: ['en'], heard: t3, playable: new Set(['en/2']), noTitle: true }), { pages: [2], silent: [], missing: [], langs: ['en'] }, 'plan, titles off: a title-only page has nothing to record');

// size and cuts
eq(E.pickSize(s => s <= 26), 26, 'biggest size that fits');
eq(E.pickSize(() => false), 19, 'none fits → smallest');
eq(E.cutUnits(4, (a, b) => b - a <= 2), [2, 2], 'cut in twos');
eq(E.cutUnits(3, () => false), [1, 1, 1], 'one unit per sheet at least');
eq(E.cutUnits(3, () => true), [3], 'all fit');

// B8 …81f7: a take recorded without the title: the title is printed with no id and gets no <par>; the story starts at 0
{
  const nt = { marks: [1.5, 4], dur: 6, n: pageSentences(story[0], 'en', undefined, true).length, hash: textHash(story[0], 'en', true), noTitle: true };
  eq(nt.n, 3, 'noTitle take: 3 sentences');
  const un = E.units(story[0], ['en'], E.skipOf({ 'en/1': nt }, ['en'], 1));
  eq(un.map(x => [x.title?.i ?? null, x.sents.map(s => s.i)]), [[-1, [0, 1]], [null, [2]]], 'noTitle units: title i = -1, sentences from 0');
  eq(E.skipOf({ 'en/1': nt, 'zh/1': { noTitle: 'yes' } }, ['en', 'zh'], 1), { en: true }, 'skipOf: only exactly true');
  const fs = E.epubFiles({ ...base, shown: ['en'], takes: { 'en/1': nt }, audio: { 'en/1': { bytes: new Uint8Array([1]), dur: 6 } } });
  const x1 = fs.find(f => f.path === 'OEBPS/p001.xhtml').bytes, s1 = fs.find(f => f.path === 'OEBPS/p001.smil').bytes;
  ok(/<h2>The Sniff<\/h2>/.test(x1), 'skipped title printed, no span');
  ok(!x1.includes('id="s-en-3"') && x1.includes('id="s-en-0"'), 'ids 0..2 only');
  eq([...s1.matchAll(/#(s-[^"]+)"/g)].map(m => m[1]), ['s-en-0', 's-en-1', 's-en-2'], 'SMIL: no par for the title');
  eq([...s1.matchAll(/clipBegin="([\d.]+)s" clipEnd="([\d.]+)s"/g)].map(m => [+m[1], +m[2]]), [[0, 1.5], [1.5, 4], [4, 6]], 'noTitle clips');
  for (const f of fs) if (typeof f.bytes === 'string' && f.path !== 'mimetype') eq(wellFormed(f.bytes), '', `noTitle well-formed ${f.path}`);
}

// A book with no voice (the Layout tab's EPUB format, row …8157): the same pages, no ▶ on the cover, no overlay metadata.
{
  const fs = E.epubFiles({ ...base, takes: {}, audio: {} }), by = Object.fromEntries(fs.map(f => [f.path, f.bytes]));
  eq(fs.some(f => /\.smil$|\.m4a$/.test(f.path)), false, 'silent: no smil, no audio');
  eq(/readaloud|class="go"/.test(by['OEBPS/p000.xhtml']), false, 'silent: no play button on the cover');
  eq(/media:|media-overlay/.test(by['OEBPS/book.opf']), false, 'silent: no media metadata');
  eq(/rendition:layout">pre-paginated/.test(by['OEBPS/book.opf']), true, 'silent: still fixed layout');
  eq(fs.filter(f => /p\d+.*\.xhtml$/.test(f.path)).length, E.epubFiles(base).filter(f => /p\d+.*\.xhtml$/.test(f.path)).length, 'silent: same pages');
  for (const f of fs) if (typeof f.bytes === 'string' && f.path !== 'mimetype') eq(wellFormed(f.bytes), '', `silent well-formed ${f.path}`);
  eq(/class="go"/.test(byPath['OEBPS/p000.xhtml']), true, 'with a voice: the play button stays');
  eq(/media:active-class/.test(byPath['OEBPS/book.opf']), true, 'with a voice: overlay metadata stays');
}

console.log(`epub: ${n} passed`);
