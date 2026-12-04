// Listen in Apple Books (job 3, v0.14.0 B7): a book with one recorded voice as a fixed-layout ePUB 3 with Media Overlays,
// so Apple Books' Read Aloud plays the voice and lights each sentence. Pure (tests: site/tests/epub.test.mjs); the End-page
// button, fetching, measuring and saving are in app.js. Design: working files/design/2026-12-03-apple-books-export/DESIGN.md.
//
// One sheet = one fixed 1200×800 page of the file: the cover, each book page (picture left, words right), a words-only
// page when a page's words do not fit at the smallest size, and the back cover. Each sheet with a voice has a SMIL file:
// one <par> per sentence (its <span id>) with the stretch of that page's take (clipBegin / clipEnd).

import { pageSentences, fillMarks, takeFit, hasTitle } from './voice.js';

export const W = 1200, H = 800;
export const SIZES = [34, 30, 26, 22, 19];          // words, px: the biggest at which every page fits
export const AUDIO_TYPE = 'audio/m4a';              // Apple's name for the type; a wrong one = no sound in Books
const NS_IBOOKS = 'http://vocabulary.itunes.apple.com/rdf/ibooks/vocabulary-extensions-1.0/';

/** XML text and attribute values; characters XML does not allow are dropped. */
export const xml = s => String(s ?? '').replace(/[^\t\n\r\x20-퟿-�\u{10000}-\u{10FFFF}]/gu, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A language code as a safe id / file name part. */
export const slug = s => String(s).replace(/[^A-Za-z0-9-]/g, '_');
export const clockS = sec => `${(Math.round(sec * 1000) / 1000).toFixed(3)}s`;
export function clockHms(sec) {
  const ms = Math.max(0, Math.round(sec * 1000)), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, s = (ms % 60000) / 1000;
  return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(3).padStart(6, '0')}`;
}

/** A take's place in the book: 'lang/page'. */
const key = (l, n) => `${l}/${n}`;

/** The words of one book page, in units the layout can move to a following sheet: one per paragraph per shown language.
 *  [{ l, li, title: { i, s } | null, sents: [{ i, s }] }]. i = the sentence's number in pageSentences (the take's timing).
 *  The title shows only in the first language, as in the reader (another language's title sentence is not on the page). */
export function units(page, shown, skip = {}) {
  const out = [];
  shown.forEach((l, li) => {
    // skip[l] (B8 …81f7): this page was recorded without its title: printed as before, but with no id, so never lit
    const all = pageSentences(page, l, undefined, !!skip[l]);
    const title = li !== 0 ? null : all[0]?.p === -1 ? { i: 0, s: all[0].s } : skip[l] && hasTitle(page, l) ? { i: -1, s: String(page.title[l]) } : null;
    const byP = [];
    all.forEach((x, i) => { if (x.p >= 0) (byP[x.p] ||= []).push({ i, s: x.s }); });
    const ps = byP.filter(Boolean);
    if (!ps.length && title) out.push({ l, li, title, sents: [] });
    ps.forEach((sents, k) => out.push({ l, li, title: k === 0 ? title : null, sents }));
  });
  return out;
}

/** Which shown languages of page n were recorded without the title: { l: true }. */
export const skipOf = (takes, shown, n) => Object.fromEntries(shown.filter(l => takes?.[key(l, n)]?.noTitle === true).map(l => [l, true]));

/** The sheets of the book. cuts[n] = how many units go on each sheet of page n (from measuring; none = all on one). */
export function sheets(story, shown, pics = {}, cuts = {}, takes = {}) {
  const out = [{ kind: 'cover', file: 'p000', pic: pics.front || null }];
  story.forEach((page, idx) => {
    const n = idx + 1, all = units(page, shown, skipOf(takes, shown, n)), sizes = cuts[n]?.length ? cuts[n] : [all.length];
    let at = 0;
    sizes.forEach((c, part) => {
      out.push({ kind: 'page', n, part, file: `p${String(n).padStart(3, '0')}${part ? '-' + (part + 1) : ''}`,
        pic: part === 0 ? pics.pages?.[n] || null : null, units: all.slice(at, at + c) });
      at += c;
    });
    if (at < all.length) out[out.length - 1].units.push(...all.slice(at));     // never lose words
  });
  if (pics.back) out.push({ kind: 'back', file: `p${String(story.length + 1).padStart(3, '0')}`, pic: pics.back });
  return out;
}

const spanId = (l, i) => `s-${slug(l)}-${i}`;
const blockId = l => `w-${slug(l)}`;

/** The words of a sheet as XHTML (also used, inside the app, to measure). */
export function wordsHtml(sh) {
  let html = '', cur = null;
  const close = () => { if (cur !== null) html += '</div>'; };
  for (const u of sh.units || []) {
    if (u.l !== cur) {
      close(); cur = u.l;
      html += `<div class="w${u.li ? ' second' : ''}" id="${blockId(u.l)}" lang="${xml(u.l)}" xml:lang="${xml(u.l)}">`;
    }
    if (u.title) html += u.title.i < 0 ? `<h2>${xml(u.title.s)}</h2>` : `<h2><span id="${spanId(u.l, u.title.i)}">${xml(u.title.s)}</span></h2>`;
    if (u.sents.length) html += `<p>${u.sents.map(x => `<span id="${spanId(u.l, x.i)}">${xml(x.s)}</span>`).join('')}</p>`;
  }
  close();
  return html;
}

/** The body of one sheet. play = the ▶ button's name; none (a book with no voice, row …8157) = no button on the cover. */
export function bodyHtml(sh, { title, lang, play }) {
  const img = p => `<img src="${xml(p.path)}" alt=""/>`;
  if (sh.kind === 'cover') {
    return `<body class="cover${sh.pic ? '' : ' nopic'}">${sh.pic ? `<div class="pic">${img(sh.pic)}</div>` : ''}
<div class="ct"><h1 lang="${xml(lang)}" xml:lang="${xml(lang)}">${xml(title)}</h1>
${play ? `<span class="go" role="button" aria-label="${xml(play)}" ibooks:readaloud="startstop"><span class="tri"></span></span>` : ''}</div></body>`;
  }
  if (sh.kind === 'back') return `<body class="back"><div class="pic">${img(sh.pic)}</div></body>`;
  return `<body class="pg${sh.pic ? '' : ' nopic'}">${sh.pic ? `<div class="pic">${img(sh.pic)}</div>` : ''}<div class="words"><div class="in">${wordsHtml(sh)}</div></div></body>`;
}

export function pageXhtml(sh, o) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xmlns:ibooks="${NS_IBOOKS}" lang="${xml(o.lang)}" xml:lang="${xml(o.lang)}">
<head><meta charset="UTF-8"/><meta name="viewport" content="width=${W}, height=${H}"/><title>${xml(o.pageTitle(sh))}</title>
<link rel="stylesheet" type="text/css" href="book.css"/></head>
${bodyHtml(sh, o)}
</html>
`;
}

/** The stylesheet; size = the words' px. */
export function css(size) {
  return `@charset "UTF-8";
html, body { margin: 0; padding: 0; width: ${W}px; height: ${H}px; overflow: hidden; }
body { background: #FFFDF8; color: #2A2723; font-family: ui-rounded, -apple-system, "PingFang SC", "Hiragino Sans", "Apple SD Gothic Neo", system-ui, sans-serif; }
.pic img { display: block; width: 100%; height: 100%; object-fit: contain; border-radius: 24px; }
.pg { display: flex; align-items: center; box-sizing: border-box; padding: 40px 24px; }
.pg .pic { flex: 0 0 680px; height: 510px; }
.pg .words { flex: 0 0 440px; margin-left: 32px; height: 720px; display: flex; align-items: center; overflow: hidden; }
.pg.nopic { justify-content: center; }
.pg.nopic .words { flex-basis: 900px; margin-left: 0; }
.in { width: 100%; }
.w h2 { margin: 0 0 .5em; font-size: ${Math.round(size * .9)}px; font-weight: 800; line-height: 1.3; color: #2F6B5E; }
.w p { margin: 0 0 .7em; font-family: ui-serif, "Iowan Old Style", Georgia, "PingFang SC", "Hiragino Mincho ProN", serif; font-size: ${size}px; line-height: 1.5; white-space: pre-line; overflow-wrap: break-word; }
.w p:last-child { margin-bottom: 0; }
.w.second { border-top: 2px dashed #E9DFCC; margin-top: .8em; padding-top: .8em; }
.w.second p { font-size: ${Math.round(size * .85)}px; color: #6B645A; }
.w:lang(zh) p { letter-spacing: .04em; }
.-epub-media-overlay-active { background: #FCE3A0; color: #2A2723; border-radius: .2em; }
.w.second .-epub-media-overlay-active { color: #2A2723; }
.cover { display: flex; align-items: center; box-sizing: border-box; padding: 40px; }
.cover .pic { flex: 0 0 auto; width: 540px; height: 720px; }
.cover .ct { flex: 1; margin-left: 48px; text-align: center; }
.cover.nopic .ct { margin-left: 0; }
.cover h1 { margin: 0 0 48px; font-size: 52px; line-height: 1.2; font-weight: 800; color: #2F6B5E; }
.go { display: inline-block; width: 160px; height: 160px; border-radius: 50%; background: #2F6B5E; position: relative; box-shadow: 0 10px 30px rgba(60, 40, 10, .25); }
.tri { position: absolute; left: 62px; top: 46px; width: 0; height: 0; border-style: solid; border-width: 34px 0 34px 56px; border-color: transparent transparent transparent #FFFFFF; }
.back { display: flex; align-items: center; justify-content: center; box-sizing: border-box; padding: 40px; }
.back .pic { width: 1120px; height: 720px; }
`;
}

/** Start and end second of every sentence of one take, or null when the words changed so much that the whole block lights. */
function clips(take, page, l, dur) {
  if (takeFit(take, page, l) === 'changed') return null;
  const sent = pageSentences(page, l, undefined, take.noTitle === true), starts = fillMarks((take.marks || []).map(m => Math.min(m, dur)), sent.map(x => x.s.length), dur);
  return starts.map((s, i) => [s, i + 1 < starts.length ? starts[i + 1] : dur]);
}

/** The SMIL of one sheet: { xml, dur } or null when nothing on it has a voice. audio['l/n'] = { path, dur }. */
export function smil(sh, story, takes, audio, seen) {
  if (sh.kind !== 'page') return null;
  const page = story[sh.n - 1], pars = [];
  let dur = 0;
  for (const l of [...new Set(sh.units.map(u => u.l))]) {
    const k = key(l, sh.n), a = audio[k], take = takes[k];
    if (!a || !take) continue;
    const c = clips(take, page, l, a.dur);
    if (!c) {                                                       // whole block, on the first sheet that has this language
      if (seen.has(k)) continue;
      seen.add(k);
      pars.push([`${sh.file}.xhtml#${blockId(l)}`, a.path, 0, a.dur]);
      dur += a.dur;
      continue;
    }
    const firstOfPage = !seen.has(k);
    seen.add(k);
    const ids = sh.units.filter(u => u.l === l).flatMap(u => [...(u.title && u.title.i >= 0 ? [u.title.i] : []), ...u.sents.map(x => x.i)]);
    ids.forEach((i, j) => {
      const from = firstOfPage && j === 0 ? 0 : c[i][0], to = c[i][1];   // a sentence not on the page (another language's title): its time goes to the next one
      if (to - from <= 0.0005) return;
      pars.push([`${sh.file}.xhtml#${spanId(l, i)}`, a.path, from, to]);
      dur += to - from;
    });
  }
  if (!pars.length) return null;
  const body = pars.map(([src, au, b, e], i) => `    <par id="par${i + 1}"><text src="${xml(src)}"/><audio src="${xml(au)}" clipBegin="${clockS(b)}" clipEnd="${clockS(e)}"/></par>`).join('\n');
  return { xml: `<?xml version="1.0" encoding="UTF-8"?>
<smil xmlns="http://www.w3.org/ns/SMIL" xmlns:epub="http://www.idpf.org/2007/ops" version="3.0">
  <body>
${body}
  </body>
</smil>
`, dur };
}

/** A stable urn:uuid from a text (the same book + voice + languages replaces itself in Books). */
export function uuidOf(text) {
  const h = [0x811c9dc5, 0x01000193, 0x2f6b5e00, 0x5bd1e995].map(seed => {
    let x = seed >>> 0;
    for (let i = 0; i < text.length; i++) { x ^= text.charCodeAt(i); x = Math.imul(x, 0x01000193) >>> 0; x ^= x >>> 13; }
    return (x >>> 0).toString(16).padStart(8, '0');
  }).join('');
  return `urn:uuid:${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${(8 | parseInt(h[16], 16) & 3).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const MEDIA = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' };
export const imageType = path => MEDIA[String(path).split('.').pop().toLowerCase()] || 'image/jpeg';

/** The package file. */
export function opf(o) {
  const { id, title, langs, narrator, modified, list, durs, total } = o;
  const items = list.map(x => `    <item id="${x.id}" href="${xml(x.href)}" media-type="${x.type}"${x.props ? ` properties="${x.props}"` : ''}${x.overlay ? ` media-overlay="${x.overlay}"` : ''}/>`).join('\n');
  const spine = list.filter(x => x.spine).map(x => `    <itemref idref="${x.id}"/>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${xml(langs[0])}"
  prefix="rendition: http://www.idpf.org/vocab/rendition/# ibooks: ${NS_IBOOKS}">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">${id}</dc:identifier>
    <dc:title>${xml(title)}</dc:title>
${langs.map(l => `    <dc:language>${xml(l)}</dc:language>`).join('\n')}
    <meta property="dcterms:modified">${modified}</meta>
    <meta property="rendition:layout">pre-paginated</meta>
    <meta property="rendition:spread">none</meta>
    <meta property="rendition:orientation">auto</meta>
    <meta property="ibooks:specified-fonts">true</meta>
${durs.length ? `    <meta property="media:active-class">-epub-media-overlay-active</meta>
    ${narrator ? `<meta property="media:narrator">${xml(narrator)}</meta>` : ''}
${durs.map(([sid, d]) => `    <meta property="media:duration" refines="#${sid}">${clockHms(d)}</meta>`).join('\n')}
    <meta property="media:duration">${clockHms(total)}</meta>` : ''}
  </metadata>
  <manifest>
${items}
  </manifest>
  <spine>
${spine}
  </spine>
</package>
`;
}

export function nav(o) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="${xml(o.lang)}" xml:lang="${xml(o.lang)}">
<head><meta charset="UTF-8"/><title>${xml(o.title)}</title></head>
<body><nav epub:type="toc" id="toc"><ol>
${o.entries.map(([href, label]) => `<li><a href="${xml(href)}">${xml(label)}</a></li>`).join('\n')}
</ol></nav></body>
</html>
`;
}

export const CONTAINER = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>
`;

/** What the sheet tells before the file is saved. heard = { 'l/n': take } (the picked voice), shown = languages shown,
 *  playable = Set of 'l/n' whose audio Apple Books can play, noTitle = the titles switch is off (a page with only a title and
 *  no take has nothing to record). → { pages: [n with a voice that plays], silent: [n recorded
 *  in a format Books cannot play], missing: [n with words but no voice], langs: [shown languages with a voice] } */
export function plan({ story, shown, heard, playable, noTitle = false }) {
  const pages = [], silent = [], missing = [], langs = shown.filter(l => story.some((_, i) => heard[key(l, i + 1)]));
  story.forEach((page, i) => {
    const n = i + 1, nt = l => heard[key(l, n)] ? heard[key(l, n)].noTitle === true : noTitle;   // a take's own rule, else the switch
    const ls = shown.filter(l => pageSentences(page, l, undefined, nt(l)).length);
    if (!ls.length) return;
    const rec = ls.filter(l => heard[key(l, n)]);
    if (rec.some(l => playable.has(key(l, n)))) pages.push(n);
    else if (rec.length) silent.push(n);
    else missing.push(n);
  });
  return { pages, silent, missing, langs };
}

/** Every file of the ePUB, in zip order (mimetype first). o = { bookId, vid, title, shown, story, takes (the picked voice's
 *  meta: marks, n, hash), audio: { 'l/n': { bytes, dur } } (playable ones only), pics: { front, back, pages: { n } } each
 *  { path (in the zip, under img/), bytes }, cuts, size, narrator, labels: { cover, page(n), play }, modified (ISO) }. */
export function epubFiles(o) {
  const { story, shown } = o, lang = shown[0];
  const pics = { front: o.pics?.front, back: o.pics?.back, pages: o.pics?.pages || {} };
  const all = sheets(story, shown, pics, o.cuts || {}, o.takes || {});
  const audio = {};
  for (const [k, a] of Object.entries(o.audio || {})) {
    const l = k.slice(0, k.lastIndexOf('/')), n = k.slice(k.lastIndexOf('/') + 1);
    audio[k] = { path: `audio/${slug(l)}-${n}.m4a`, dur: a.dur, bytes: a.bytes, id: `a-${slug(l)}-${n}` };
  }
  const pageTitle = sh => sh.kind === 'cover' ? `${o.title}` : sh.kind === 'back' ? `${o.title}` : `${o.title} · ${o.labels.page(sh.n)}`;
  const files = [], list = [], durs = [], seen = new Set(), voiced = Object.keys(audio).length > 0;   // no voice: no ▶ on the cover
  let total = 0;
  for (const sh of all) {
    const sm = smil(sh, story, o.takes || {}, audio, seen), sid = `m${sh.file.slice(1)}`;
    files.push({ path: `OEBPS/${sh.file}.xhtml`, bytes: pageXhtml(sh, { title: o.title, lang, play: voiced ? o.labels.play : '', pageTitle }) });
    list.push({ id: sh.file, href: `${sh.file}.xhtml`, type: 'application/xhtml+xml', spine: true, overlay: sm ? sid : '' });
    if (sm) {
      files.push({ path: `OEBPS/${sh.file}.smil`, bytes: sm.xml });
      list.push({ id: sid, href: `${sh.file}.smil`, type: 'application/smil+xml' });
      durs.push([sid, sm.dur]); total += sm.dur;
    }
  }
  const img = [];
  if (pics.front) img.push([pics.front, 'cover-image']);
  for (const p of Object.values(pics.pages)) if (p) img.push([p, '']);
  if (pics.back) img.push([pics.back, '']);
  const done = new Set();
  img.forEach(([p, props], i) => {
    if (done.has(p.path)) return;
    done.add(p.path);
    files.push({ path: `OEBPS/${p.path}`, bytes: p.bytes });
    list.push({ id: `img${i}`, href: p.path, type: imageType(p.path), props });
  });
  for (const a of Object.values(audio)) {
    files.push({ path: `OEBPS/${a.path}`, bytes: a.bytes });
    list.push({ id: a.id, href: a.path, type: AUDIO_TYPE });
  }
  const entries = [[`p000.xhtml`, o.labels.cover], ...all.filter(s => s.kind === 'page' && s.part === 0).map(s => [`${s.file}.xhtml`, o.labels.page(s.n)])];
  files.push({ path: 'OEBPS/nav.xhtml', bytes: nav({ lang, title: o.title, entries }) });
  list.unshift({ id: 'nav', href: 'nav.xhtml', type: 'application/xhtml+xml', props: 'nav' }, { id: 'css', href: 'book.css', type: 'text/css' });
  files.push({ path: 'OEBPS/book.css', bytes: css(o.size || SIZES[0]) });
  const id = uuidOf(`${o.bookId}|${o.vid}|${shown.join(',')}`);
  files.push({ path: 'OEBPS/book.opf', bytes: opf({ id, title: o.title, langs: shown, narrator: o.narrator, modified: o.modified, list, durs, total }) });
  return [{ path: 'mimetype', bytes: 'application/epub+zip' }, { path: 'META-INF/container.xml', bytes: CONTAINER }, ...files];
}

/** The biggest size at which every page fits; fits(size) → true. Sizes tried biggest first; none fits → the smallest. */
export function pickSize(fits) {
  for (const s of SIZES) if (fits(s)) return s;
  return SIZES[SIZES.length - 1];
}

/** How to cut a page's units into sheets at a size: fits(k0, k1) → true when units k0..k1-1 fit on one sheet (the first
 *  sheet has the picture; the others are words only, measured by the caller). → [count per sheet]. */
export function cutUnits(count, fits) {
  const out = [];
  let at = 0, first = true;
  while (at < count) {
    let k = at + 1;                                          // at least one unit per sheet, even when it alone does not fit
    while (k < count && fits(at, k + 1, first)) k++;
    out.push(k - at); at = k; first = false;
  }
  return out;
}
