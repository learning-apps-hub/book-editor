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
eq(/role="group"[^]*?<\/div><div class="rd-hint"/.test(hinted) && !/class="rd-langs"[^>]*>(?:(?!<\/div>)[^])*rd-hint/.test(hinted), true, 'the offer is outside the language group (screen readers do not read it as a language)');
const hinted1 = R.readerHtml({ T, esc, id: 'b', title: 'T', at: 1, m: 3, size: 2, shown: ['en'], hint: true, langs: [{ code: 'en', label: 'English' }], page: { text: { en: 'x' } } });
eq(hinted1.indexOf('class="rd-hint"') > 0 && hinted1.indexOf('class="rd-hint"') < hinted1.indexOf('</header>'), true, 'one-language book: the offer stays under the header');

// holiday theme: first theme whose MM-DD dates cover today (may run over New Year); bad ids never picked
const TH = [{ id: 'xmas', from: '12-01', to: '01-06' }, { id: 'spring', from: '03-20', to: '04-10' }, { id: '../x', from: '01-01', to: '12-31' }];
eq(R.pickTheme(TH, new Date(2026, 11, 2))?.id, 'xmas', '2 Dec → xmas');
eq(R.pickTheme(TH, new Date(2027, 0, 6))?.id, 'xmas', '6 Jan → xmas (over New Year, last day)');
eq(R.pickTheme(TH, new Date(2027, 0, 7)), null, '7 Jan → none (a bad id is never picked)');
eq(R.pickTheme(TH, new Date(2027, 3, 1))?.id, 'spring', '1 Apr → spring');
eq(R.pickTheme([{ id: 'x', from: 'bad', to: '01-01' }], new Date(2027, 0, 1)), null, 'unreadable dates → none');
eq(R.pickTheme(null), null, 'no list → none');

// scene: books fill the shelf in order, wide + tall places on one button, parts only one shape has are hidden on the other
const slots = { wide: { size: [2000, 1000], books: [{ x: 1, y: 2, w: 3, h: 4 }, { x: 5, y: 2, w: 3, h: 4 }, { x: 9, y: 2, w: 3, h: 4 }],
  window: { x: 50, y: 20, w: 10, h: 20 }, fire: { x: 30, y: 60, w: 10, h: 18 }, twinkles: [{ x: 80, y: 50 }, { x: 81, y: 40 }], train: { y: 93, h: 9 },
  credits: [{ title: 'Pack', author: 'Ann', licence: 'CC-BY-4.0', source: 'https://example.com/pack' }] },
  tall: { size: [1170, 1462], books: [{ x: 6, y: 17, w: 13, h: 15 }], window: null, twinkles: [{ x: 90, y: 70 }], train: { y: 97, h: 9 } } };
const T2 = (k, v) => k === 'scCredit' ? `${v.title} by ${v.author}, ${v.licence}` : k;
const sc = R.sceneHtml({ T: T2, esc, id: 'xmas', base: 'themes/xmas/', slots, books: [{ id: 'a', title: 'A <b>', at: 3 }, { id: 'b', title: 'B', cover: 'c.png' }] });
eq((sc.match(/class="sc-p sc-bk/g) || []).length, 2, 'two books → two shelf buttons');
eq(/data-act="rd-open" data-k="a" data-at="3" aria-label="A &lt;b&gt;"/.test(sc), true, 'a shelf book opens like a cover, title escaped');
eq(/class="sc-p sc-bk" style="--x:1%;--y:2%;--w:3%;--h:4%;--tx:6%;--ty:17%;--tw:13%;--th:15%;"/.test(sc), true, 'first book has both places');
eq(/class="sc-p sc-bk sc-ow"/.test(sc), true, 'second book: wide only (tall shelf has one place)');
eq(/class="sc-p sc-snow sc-ow"/.test(sc), true, 'snow window: wide only');
eq((sc.match(/sc-tw/g) || []).length, 2, 'tree lights: one per wide/tall pair');
eq(sc.includes('--y:84%;--h:9%;--ty:88%;--th:9%;'), true, 'train sits on the floor line (top = y − h)');
eq(sc.includes('<source media="(max-width: 600px)" srcset="themes/xmas/room-tall.webp"') && sc.includes('src="themes/xmas/room-wide.webp"'), true, 'tall picture at ≤ 600 px');
eq(sc.includes('Pack by Ann, CC-BY-4.0 · <a href="https://example.com/pack"'), true, 'credits with the source link');
eq(R.sceneHtml({ T: T2, esc, id: 'x', base: 'b/', slots: { wide: { credits: [{ title: 't', author: 'a', licence: 'l', source: 'javascript:x' }] } }, books: [] }).includes('<a '), false, 'only https source links');
const scT = R.sceneHtml({ T: T2, esc, id: 'xmas', base: 'b/', slots: { wide: { toys: [{ x: 20, y: 68, w: 6, h: 15 }], mantel: [{ x: 31, y: 37, w: 3, h: 8 }] }, tall: { toys: [{ x: 39, y: 73, w: 18, h: 17 }] } },
  books: [{ id: 'a', title: 'A' }, { id: 'n', title: 'Nut', toy: 'library/n/toy.png?1', at: 2 }, { id: 'm', title: 'Mouse', toy: 'library/m/toy.webp?2' }, { id: 'z', title: 'Z', toy: 'z.png' }] });
eq((scT.match(/sc-toy/g) || []).length, 2, 'toys: floor spots then mantel; more toys than spots → the rest wait');
eq(/class="sc-p sc-toy" style="--x:20%;[^"]*--tx:39%;[^"]*" data-act="rd-open" data-k="n" data-at="2" aria-label="Nut"><img src="library\/n\/toy.png\?1"/.test(scT), true, 'first toy on the floor, opens its book');
eq(/class="sc-p sc-toy sc-ow" style="--x:31%;[^"]*" data-act="rd-open" data-k="m"/.test(scT), true, 'second on the mantel (wide only here)');
// Santa, the guide (row …8115): only a room with his own pictures; welcome → stops → end; sitting = a tap target
{
  const gs = { wide: { santa: { x: 48, y: 34, w: 14, h: 51 }, guide: { wave: { x: 46, y: 35, w: 15, h: 50 }, talk: { x: 46, y: 35, w: 16, h: 50 }, sit: { x: 60, y: 44, w: 12, h: 38 } } },
    tall: { santa: { x: 34, y: 32, w: 40, h: 57 }, guide: { wave: { x: 30, y: 33, w: 44, h: 57 }, talk: { x: 31, y: 33, w: 46, h: 57 }, sit: { x: 0, y: 37, w: 36, h: 48 } } } };
  const TG = (k, v) => v ? `${k}[${Object.values(v).join(',')}]` : k, stops = ['shelf', 'read', 'lang', 'voice', 'more'];
  const G = (g, slots = gs) => R.sceneHtml({ T: TG, esc, id: 'xmas-real', base: 't/', slots, books: [], guide: { stops, name: 'Mia', editor: false, ...g } });
  const hi = G({ at: 0 });
  eq(hi.includes('gdHi[Mia]') && hi.includes('data-act="gd-show"') && hi.includes('data-act="gd-sit"') && !hi.includes('gd-x'), true, 'welcome: his name, Show me, Not now, no ✕');
  eq(hi.includes('srcset="t/santa-wave-tall.webp"') && hi.includes('src="t/santa-wave-wide.webp"') && !hi.includes('santa-talk'), true, 'welcome: he waves (both shapes)');
  eq(G({ at: 0, name: '' }).includes('gdHiAnon'), true, 'welcome without a name');
  const s1 = G({ at: 1 });
  eq(s1.includes('data-stop="shelf"') && s1.includes('gdShelf') && s1.includes('gdCount[1,5]') && s1.includes('data-act="gd-next"') && s1.includes('class="gd-x"'), true, 'stop 1: the shelf, 1 of 5, Next, ✕');
  eq(s1.includes('santa-talk') && s1.includes('sc-gd-alt'), true, 'a stop: talking, with the wave picture taking turns');
  eq(s1.includes('class="gd-bub gd-r"') && s1.includes('left:63%;'), true, 'wide: the bubble on his right when a third of the room is free there');
  eq(G({ at: 1 }, { wide: { guide: { talk: { x: 70, y: 30, w: 15, h: 50 } } }, tall: {} }).includes('class="gd-bub gd-l"'), true, 'no room on his right → on his left');
  eq(G({ at: 5, editor: true }).includes('gdMoreEd') && G({ at: 5 }).includes('gdMore<'), true, 'the ⋯ stop: editors also hear about their shelf');
  const end = G({ at: 6 });
  eq(end.includes('data-stop="end"') && end.includes('gdEnd') && end.includes('gdBye'), true, 'the end: That\'s all, Bye');
  const sit = G({ at: null, fresh: true });
  eq(/class="sc-p sc-gd sc-gd-sit sc-gd-new" style="--x:60%;[^"]*--tx:0%;[^"]*" data-act="gd-start" aria-label="gdAgain"/.test(sit) && sit.includes('santa-sit-wide.webp') && !sit.includes('gd-bub'), true, 'after the tour he sits, fades in once, a tap starts again');
  eq(G({ at: null }).includes('sc-gd-new'), false, 'no fade on later renders');
  const cartoon = G({ at: 0 }, { wide: { santa: { x: 59, y: 49, w: 8, h: 19 } }, tall: {} });
  eq(cartoon.includes('gd-') || cartoon.includes('sc-gd'), false, 'a room without his pictures (cartoon fallback): no guide');
  eq(R.sceneHtml({ T: TG, esc, id: 'x', base: 't/', slots: gs, books: [] }).includes('gd-'), false, 'no guide data → no Santa');
  eq(R.GUIDE_STOPS.join(), 'shelf,read,lang,voice,more,make', 'the stops, in the order of the app\'s jobs; Make a book last (Owner 4 Dec)');
  eq(/data-act="gd-go" data-k="shelf">gdGo<\/button><button class="rd-chip on" data-act="gd-next"/.test(s1), true, 'a stop: Show me (opens the thing), then Next');
  eq(G({ at: 0 }).includes('gd-go') || G({ at: 6 }).includes('gd-go'), false, 'welcome and the end: no Show me');
  const mk = R.sceneHtml({ T: TG, esc, id: 'x', base: 't/', slots: gs, books: [], guide: { stops: [...stops, 'make'], editor: true, at: 6 } });
  eq(mk.includes('data-stop="make"') && mk.includes('gdMake') && mk.includes('data-k="make"') && mk.includes('gdCount[6,6]'), true, 'the Make-a-book stop: its words and its Show me');
  // his voice (Owner's picks 4 Dec): the clip the bubble names; the speaker button only where his language has clips
  eq(hi.includes('gd-snd') || G({ at: 1, snd: null }).includes('gd-snd'), false, 'no clips for this language → no speaker button, bubbles only');
  const v0 = G({ at: 0, snd: true });
  eq(v0.includes('data-say="gdHiAnon"') && v0.includes('gdHi[Mia]'), true, 'the welcome shows her name but plays the clip without it');
  eq(v0.includes('data-act="gd-snd" aria-pressed="true"') && v0.includes('aria-label="gdSound"'), true, 'sound on: a pressed speaker button');
  eq(G({ at: 1, snd: false }).includes('aria-pressed="false"'), true, 'sound off: not pressed');
  eq(/<span class="gd-lt"><button class="gd-snd"[^]*?<\/button><span class="gd-n">gdCount\[1,5\]<\/span><\/span>/.test(G({ at: 1, snd: true })), true, 'a stop: speaker, then the count, on the left');
  eq(G({ at: 1, snd: true }).includes('data-say="gdShelf"') && G({ at: 5, snd: true, editor: true }).includes('data-say="gdMoreEd"') && G({ at: 6, snd: true }).includes('data-say="gdEnd"'), true, 'each bubble names its own clip');
}
eq(R.homeHtml({ T, esc, books: [], scene: '<section class="sc-scene"></section>', keep: null, uiName: 'English' }).indexOf('class="sc-scene"') > 0, true, 'home carries the scene');
// B8 record mode: chips with count + ring, the titles switch, underlined recorded words, a skipped title, the pill, Pause,
// the long-book line, Apple Books on the record End page
{
  const langs = [{ code: 'en', label: 'English' }, { code: 'zh', label: '中文' }];
  const sent = [{ p: 0, s: 'One. ' }, { p: 0, s: 'Two.' }, { p: 1, s: 'Three.' }];
  const V = (o = {}) => ({ mode: 'record', state: 'saved', done: [1], unkept: [], rl: 'en', counts: { en: { n: 1, m: 3 }, zh: { n: 3, m: 3 } },
    recN: Infinity, dur: '0:42', playing: false, titles: { on: false }, locked: false, ...o });
  const rd = (v, extra = {}) => R.readerHtml({ T, esc, id: 'b', title: 'T', at: 1, m: 3, size: 2, shown: ['en'], langs,
    page: { title: { en: 'Title' }, text: { en: 'One. Two.\n\nThree.' }, sent: { en: sent }, skip: 'en' }, voice: v, ...extra });
  const h = rd(V());
  eq(/class="rd-chip rd-rchip" lang="en"[^>]*aria-pressed="true" style="--p:33"/.test(h), true, 'en chip: picked, ring at 33 %');
  eq(h.includes('<b aria-hidden="true">1/3</b>') && h.includes('<b aria-hidden="true">✓</b>') && h.includes('rd-rchip all'), true, 'counts: 1/3 and ✓ when all are done');
  eq(h.includes('aria-label="rdVcChipL{&quot;lang&quot;:&quot;English&quot;,&quot;n&quot;:1,&quot;m&quot;:3}"'), true, 'chip says its count in words');
  eq(/data-act="vc-titles" aria-pressed="false"/.test(h), true, 'titles switch, off');
  eq((h.match(/class="rd-s rec"/g) || []).length, 3, 'saved page: every sentence underlined');
  eq(h.includes('<h2 class="rd-skip">Title</h2>'), true, 'a title left out: printed plain and grey, not a sentence');
  eq(h.includes('class="rd-vpill"') && h.includes('rdVcRecordedT{&quot;time&quot;:&quot;0:42&quot;}'), true, 'Recorded · 0:42 pill');
  eq(h.includes('rd-reader rd-recm'), true, 'record mode class on the reader');
  const run = rd(V({ state: 'running', recN: 2, dur: '', locked: true }));
  eq((run.match(/class="rd-s rec"/g) || []).length, 2, 'running: the sentences tapped past are underlined');
  eq((run.match(/data-act="(rd-lang|vc-titles)"[^>]*disabled/g) || []).length, 3, 'running: chips and switch locked');
  eq(rd(V({ titles: null })).includes('vc-titles'), false, 'no titles in that language → no switch');
  eq(rd(V({ playing: true })).includes('data-act="vc-hear" aria-pressed="true"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect'), true, 'saved page playing: ❚❚ Pause');
  eq(rd(V()).includes('<span>rdVcListen{}</span>'), true, 'saved page not playing: ▶ Listen');
  const one = R.readerHtml({ T, esc, id: 'b', title: 'T', at: 1, m: 3, size: 2, shown: ['en'], langs: [langs[0]], page: { text: { en: 'x' } }, voice: V({ counts: { en: { n: 0, m: 3 } } }) });
  eq(one.includes('rd-rchip'), true, 'record mode: the Record in row shows for a one-language book too');
  const long = R.readerHtml({ T, esc, id: 'b', title: 'T', at: 7, m: 30, size: 2, shown: ['en'], langs, page: { text: { en: 'x' } }, voice: V({ done: [1, 2, 3, 4, 5] }) });
  eq(long.includes('rdPage{&quot;n&quot;:7,&quot;m&quot;:30} · rdVcNRec{&quot;n&quot;:5}'), true, 'over 24 pages: Page 7 of 30 · 5 recorded');
  const end = e => R.readerHtml({ T, esc, id: 'b', title: 'T', at: 4, m: 3, size: 2, shown: ['en'], langs, page: {},
    voice: V({ state: 'idle', end: { n: 1, m: 3, lang: 'English', missing: [2, 3], list: '2, 3', unkept: [], ulist: '', send: null, ...e } }) });
  eq(end({ ab: true }).includes('data-act="ab-own"'), true, 'record End: Listen in Apple Books');
  eq(end({ ab: false }).includes('ab-own'), false, 'record End: no Apple Books button when it cannot');
}
// Santa's clips (tools/make_santa_voice.py) still say what the bubbles say: a changed bubble needs the clips made again
{
  const { UI } = await import(new URL('../i18n.js', import.meta.url));
  const { existsSync } = await import('node:fs');
  const dir = new URL('../themes/xmas-real/voice/', import.meta.url), man = JSON.parse(await readFile(new URL('voice.json', dir), 'utf8'));
  const themes = JSON.parse(await readFile(new URL('../themes/themes.json', import.meta.url), 'utf8')).themes;
  eq(themes.find(t => t.id === 'xmas-real').voice, 'voice/voice.json', 'the lifelike room names its voice');
  const keys = ['gdHiAnon', 'gdShelf', 'gdRead', 'gdLang', 'gdVoice', 'gdMore', 'gdMoreEd', 'gdMake', 'gdEnd'];
  eq(Object.keys(man.clips).sort(), ['en', 'zh'], 'his voice: English (John) and Chinese (Chaowen), the Owner\'s picks');
  for (const [l, c] of Object.entries(man.clips)) for (const k of keys) {
    eq(c[k]?.text, UI[l][k], `${l} ${k}: the clip says the bubble's current words (else run tools/make_santa_voice.py)`);
    eq(existsSync(new URL(c[k].file, dir)), true, `${l} ${k}: clip file there`);
  }
}
{ const SP = R.shelfPicture;
// The shelf picture (Owner 4 Dec): front cover, else the lowest-numbered page's picture; none → null (the name shows)
eq(SP({ pictures: { covers: { front: 'c/f.jpg' }, colour: { 1: 'a.jpg' } } }), 'c/f.jpg', 'front cover first');
eq(SP({ pictures: { covers: { back: 'b.jpg' }, colour: { 10: 'p10.jpg', 2: 'p2.jpg' } } }), 'p2.jpg', 'no front cover → first page, by number');
eq(SP({ pictures: { colouring: { 1: 'line.png' }, small: { 3: 's3.jpg' } } }), 's3.jpg', 'colour, then small, then colouring');
eq(SP({ pictures: { colouring: { 1: 'line.png' } } }), 'line.png', 'colouring only');
eq(SP({ pictures: {} }), null, 'no pictures → none'); eq(SP({}), null, 'no pictures key → none');
}
console.log(`read.test: ${n} passed`);
