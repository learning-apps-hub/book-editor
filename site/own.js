// Make a book (v0.16.0 B9): a book of her own photos and words, on eBooks' frames kit (site/kit/, unedited).
// Pages follow frames-page.js (eBooks' frames.py rules); kit/frames.js is the editor, kit/frames_fit.js fits the words.
// A book record (shelf.js store "own"):
//   { id, title: {<lang>: words}, languages: [codes], page: {w, h} mm, pages: [frames pages], hidden_spreads: [],
//     made, changed }
// Her photos (store "photos", [id, name]): { blob, w, h }, shrunk on this device to 3,000 px at most and saved again as
// JPEG, which drops the photo's details (place, time, camera).

import * as F from './frames-page.js';

export const PHOTO_MAX_PX = 3000, PHOTO_MAX_BYTES = 12 * 1024 * 1024, LOW_DPI = 200, INSIDE_START = 3;
const rid = p => p + Math.random().toString(36).slice(2, 8).replace(/[^a-z0-9]/g, '0').padEnd(6, '0');

let kit = null;
/** Load eBooks' own template once (kit/template-own.json); the frames rules need it. */
export async function loadKit(base = new URL('./kit/', import.meta.url)) {
  if (!kit) kit = fetch(new URL('template-own.json', base)).then(r => { if (!r.ok) throw new Error('kit'); return r.json(); })
    .then(t => { F.setBuiltIn(t); return t; }).catch(e => { kit = null; throw e; });
  return kit;
}
export const spec = () => F.spec({});
export const sizes = () => spec().sizes;

/** A new book: the front cover (its title from the book's title), three inside pages, the back cover. */
export function newBook({ title, languages, w, h }) {
  const sp = spec(), [W, H] = F.checkSize(w, h, sp);
  const first = F.firstPages(sp, [], W, H, false);
  const inside = { ...F.builtIn().first, ...(sp.first || {}) }.inside;
  const pages = [first[0]];
  for (let i = 0; i < INSIDE_START; i++) pages.push(F.newPage(sp, inside[i % inside.length], W, H, 'inside', null, '', null, rid('pg-')));
  pages.push(first[1]);
  for (const p of pages) for (const f of p.frames) if (f.kind === 'photo') f.art = '';   // no book pictures in her own book
  const now = new Date().toISOString();
  return { id: rid('own-'), title: Object.fromEntries(languages.map(l => [l, title])), languages: [...languages], page: { w: W, h: H },
    pages: F.checkPages(pages, sp, W, H), hidden_spreads: [], made: now, changed: now };
}

/** Pages as the editor sends them, checked against the rules (FramesError says what is wrong). */
export const checkPages = (rec, pages) => F.checkPages(pages, spec(), rec.page.w, rec.page.h);

const SCRIPT = c => /^zh(?:-|$)/i.test(c) ? 'han' : /^ja(?:-|$)/i.test(c) ? 'kana' : /^ko(?:-|$)/i.test(c) ? 'hangul' : 'latin';
const LINE = { latin: 1.4, han: 1.6, kana: 1.6, hangul: 1.6 };
export const SIZES_PT = { title: 28, body: 16 }, COLOURS = { title: '2B2B2B', body: '333333' };

/** frames-page.js's drawing context: `pics` = Map(name -> { url, w, h }). */
export function ctx(rec, pics, langs = rec.languages) {
  return { langs: langs.map(code => ({ code, script: SCRIPT(code) })), sizes: SIZES_PT, colours: COLOURS,
    lineHeight: l => LINE[l.script] || 1.4,
    picture: f => { const p = f.photo && pics.get(f.photo); return p ? [p.url, p.w, p.h] : null; },
    words: (f, code) => F.wordsFor(f, code, [], rec.title) };
}

/** Every page's markup, in order. */
export const pagesHtml = (rec, pics, langs) => { const c = ctx(rec, pics, langs); return rec.pages.map(p => F.pageHtml(p, c)); };

/** The page look: eBooks' frames.css is added by the host; this is the page box and the fonts (as eBooks' book_layout). */
export function pageCss(rec) {
  return `.pg.frames { position: relative; flex: none; width: ${rec.page.w}mm; height: ${rec.page.h}mm; background: #fff; overflow: hidden }
.latin { font-family: BookLatin, Georgia, serif }
.han { font-family: BookHan, 'Songti SC', serif }
.hangul { font-family: BookHangul, 'AppleMyungjo', serif; word-break: keep-all }
.kana { font-family: BookKana, 'Hiragino Mincho ProN', serif }`;
}

/** The editor's model (kit/frames.js FrameEditor.mount). */
export function editorModel(rec, pics) {
  const sp = spec(), pictures = {};
  for (const p of rec.pages) for (const f of p.frames) {
    const pic = f.kind === 'photo' && f.photo && pics.get(f.photo);
    if (pic) pictures[`${p.id}/${f.id}`] = { w: pic.w, h: pic.h };
  }
  return { page: { ...rec.page }, pages: structuredClone(rec.pages), hidden_spreads: [...(rec.hidden_spreads || [])],
    margin_mm: sp.margin_mm, bleed_mm: sp.bleed_mm, limits: sp.limits, sizes: sp.sizes, designs: sp.designs, pictures,
    fit: { min: 0.7, step: 0.05 }, text_max: F.TEXT_MAX };
}

/** Photo frames that would print under LOW_DPI: [{page, frame}]. */
export function lowDpi(rec, pics) {
  const out = [];
  for (const p of rec.pages) for (const f of p.frames) {
    const pic = f.kind === 'photo' && f.photo && pics.get(f.photo);
    if (!pic) continue;
    const [, , w] = F.cropBox(f.w, f.h, pic.w, pic.h, f.fit, f.crop);     // the photo's printed width in mm
    if (pic.w / (w / 25.4) < LOW_DPI) out.push({ page: p.id, frame: f.id });
  }
  return out;
}

/** Photo names a book's pages still use (the rest can go). */
export const photosUsed = rec => new Set(rec.pages.flatMap(p => p.frames.filter(f => f.kind === 'photo' && f.photo).map(f => f.photo)));

export class PhotoError extends Error { constructor(code) { super(code); this.code = code; } }

/**
 * Her photo, drawn again on this device: the longest side 3,000 px at most, white under any see-through part, saved as
 * JPEG (which drops the place, time and camera). Turned the way the camera held it (the browser reads that before
 * drawing). Returns { name, blob, w, h }. PhotoError 'heic' (this browser can't open HEIC), 'read', 'big'.
 */
export function shrinkPhoto(file) {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const k = Math.min(1, PHOTO_MAX_PX / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => {
        const w = c.width, h = c.height; c.width = c.height = 0;          // let the pixels go at once (iPad memory)
        if (!b) return no(new PhotoError('read'));
        if (b.size > PHOTO_MAX_BYTES) return no(new PhotoError('big'));
        ok({ name: rid('p-') + '.jpg', blob: b, w, h });
      }, 'image/jpeg', 0.9);
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new PhotoError(/\.hei[cf]$/i.test(file.name || '') || /hei[cf]/i.test(file.type || '') ? 'heic' : 'read')); };
    img.src = url;
  });
}
