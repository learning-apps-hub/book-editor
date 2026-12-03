// eBooks' layout templates in the browser (B10): the page rules of eBooks' book_layout.py, so a book laid out from a
// template here prints as eBooks prints it. book_layout.py is Python, so its rules live in this port;
// tests/templates.test.mjs runs the same inputs through both (tests/fixtures/templates-parity.json, made by
// tools/make_templates_fixture.py from eBooks' code at the kit's version).
// Inputs: site/kit/base-look.json (eBooks' default series look) and site/kit/templates.json (its templates), both
// written by tools/sync_kit.sh. A book here is {spreads: [{number, title, text, parts?}], art: {name: [w, h]}} where
// art names are logical: cover, spread-01, main-01, vignette-01, back-cover, lineart/spread-01, lineart/cover,
// lineart/back-cover (a name is present when the book has that picture). Numbers round as Python rounds.
import { pyRound, spec as framesSpec, checkSize, escape } from './frames-page.js';

const round = pyRound;
const clone = o => o === undefined ? o : JSON.parse(JSON.stringify(o));
const isDict = v => !!v && typeof v === 'object' && !Array.isArray(v);
// Python's truth: empty strings, lists and dicts, 0, None and False are false.
const truthy = v => Array.isArray(v) ? v.length > 0 : isDict(v) ? Object.keys(v).length > 0 : !!v;
const sum = a => a.reduce((t, x) => t + x, 0);
const pad2 = n => String(n).padStart(2, '0');
const range = n => Array.from({ length: n }, (_, i) => i);

export const CJK = ['han', 'hangul', 'kana'];
export const CROP_LIMIT = 0.08;
export const OVER_MAX = 0.34, OVER_PAD = 5, OVER_GAP = 3;
export const FORMATS = ['pdf', 'pptx', 'epub'];
export const KINDLE_COVER_MM = [150, 200];
export const SIZE_MIN = 0.5;
export const SIZES = [14, 16, 18, 20, 22, 24];
export const PART_FONTS = ['book', 'andika', 'nunito'];

export class TemplateError extends Error {}

export function merge(base, extra) {
  const out = { ...base };
  for (const [k, v] of Object.entries(extra)) out[k] = isDict(v) && isDict(out[k]) ? merge(out[k], v) : v;
  return out;
}

// ---------- a series look (eBooks app: factory/newseries.py series_data) ----------
// A script's line height; a CJK script without its own takes Chinese's.
export const lineHeightOf = (heights, script) => heights[script] || heights[CJK.includes(script) ? 'han' : 'latin'] || 1.2;

// The template's text area split into one column per language; a CJK column keeps its extra width.
function splitColumns(rp, langs) {
  const xs = rp.columns_x_mm, w = rp.column_w_mm;
  const ws = Array.isArray(w) ? w : xs.map(() => w);
  const left = xs[0], right = xs[xs.length - 1] + ws[ws.length - 1], gap = xs[1] - xs[0] - ws[0];
  const weight = l => CJK.includes(l.script) ? Math.max(...ws) : ws[0];
  const room = right - left - gap * (langs.length - 1);
  const total = sum(langs.map(weight));
  const cw = langs.map(l => round(room * weight(l) / total, 1));
  const cx = [];
  let x = left;
  for (const c of cw) { cx.push(round(x, 1)); x += c + gap; }
  return [cx, Array.isArray(w) ? cw : cw[0]];
}

// The look a book starts from: the base look set up for the book's languages ({code, label, script}, in order) and
// body size, as eBooks sets up a new series from a template.
export function seriesLook(base, langs, size = null) {
  if (!langs.length || new Set(langs.map(l => l.code)).size !== langs.length) throw new TemplateError('Pick at least one language');
  const languages = langs.map(l => ({ code: l.code, label: l.label, script: l.script }));
  size = Math.trunc(size || base.sizes_pt.body);
  if (!SIZES.includes(size)) throw new TemplateError('Text size must be 14, 16, 18, 20, 22 or 24 pt');
  const sizes = { ...base.sizes_pt, body: size, title: size + base.sizes_pt.title - base.sizes_pt.body };
  const layout = clone(base.layout);
  layout.name = base.template;
  const rp = layout.right_page;
  if (languages.length !== rp.columns_x_mm.length) {
    [rp.columns_x_mm, rp.column_w_mm] = splitColumns(rp, languages);
    const v = rp.vignette_mm || {};
    if (Number.isInteger(v.column)) {
      v.column = Math.floor(languages.length / 2);
      if ('w' in v) { const cw = rp.column_w_mm; v.w = Array.isArray(cw) ? cw[v.column] : cw; }
    }
  }
  const scripts = [...new Set(['latin', 'han', ...languages.map(l => l.script)])].sort();
  const heights = Object.fromEntries(scripts.map(sc => [sc, lineHeightOf(base.line_height, sc)]));
  return { languages, sizes_pt: sizes, line_height: heights, colours: clone(base.colours), page: clone(base.page), template: layout };
}

// ---------- a layout's settings over the look (book_layout.py resolve) ----------
export const layoutFormat = st => (st.formats || []).find(f => FORMATS.includes(f)) || 'pdf';

// float(v) as Python reads it, or null where Python raises.
function pyFloat(v) {
  if (typeof v === 'boolean') return +v;
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t)) return Number(t);
  if (/^[+-]?inf(inity)?$/i.test(t)) return t.startsWith('-') ? -Infinity : Infinity;
  if (/^[+-]?nan$/i.test(t)) return NaN;
  return null;
}

// A picture_size as a number in [SIZE_MIN, 1]; 1 (today's) for anything else.
export function pictureSize(v) {
  const f = pyFloat(v);
  if (f === null) return 1;
  const lo = f > SIZE_MIN ? f : SIZE_MIN;        // max(SIZE_MIN, f): Python keeps the first on a tie or NaN
  return lo < 1 ? lo : 1;
}

// On one page: the picture's frame and where the text starts (x0, mm).
export function onePageFrame(W, H, pictureWidth = 'half', artRatio = 0.75, size = 1) {
  const frame = { x: 8.5, y: 8.5, w: round(W - 17, 1), h: round(H - 25, 1) };
  if (pictureWidth === 'fit') {
    let fh = H - 17;
    const fw = Math.min(fh * artRatio, W * 0.6);
    fh = Math.min(fh, fw / artRatio);
    frame.w = round(fw * size, 1); frame.h = round(fh * size, 1);
    frame.y = round((H - frame.h) / 2, 1);
    return [frame, round(frame.x + frame.w + 8, 1)];
  }
  const half = W / 2 * size;
  const bw = half - 17, bh = frame.h * size;
  frame.w = round(Math.min(bw, bh * artRatio), 1);
  frame.h = round(Math.min(bh, bw / artRatio), 1);
  frame.x = round(8.5 + (bw - frame.w) / 2, 1);
  frame.y = round(8.5 + (H - 25 - frame.h) / 2, 1);
  return [frame, round(half + 11, 1)];
}

// The text columns' x and widths (mm) between x0 and x1.
export function columns(s, x0, x1, perPage) {
  const gap = 5.5;
  const mid = perPage === 3 && s.languages.length >= 3 ? s.languages[Math.floor(perPage / 2)] : null;
  const weights = mid && CJK.includes(mid.script) ? [56.5, 64, 56.5] : range(perPage).map(() => 1);
  const avail = x1 - x0 - gap * (perPage - 1);
  const widths = weights.map(w => round(avail * w / sum(weights), 1));
  return [range(perPage).map(i => round(x0 + sum(widths.slice(0, i)) + gap * i, 1)), widths];
}

// New page geometry in Cinderella's proportions for a page W x H mm (changes s).
export function geometry(s, W, H, arrangement, perPage, pictureWidth = 'half', artRatio = 0.75, size = 1) {
  const lp = s.template.left_page, rp = s.template.right_page;
  let frame = { x: 8.5, y: 8.5, w: round(W - 17, 1), h: round(H - 25, 1) };
  let x0 = 11;
  const x1 = W - 11;
  if (arrangement === 'one_page') [frame, x0] = onePageFrame(W, H, pictureWidth, artRatio, size);
  else if (arrangement === 'picture_page' || arrangement === 'picture_text') frame = { x: 0, y: 0, w: W, h: H };
  const [xs, widths] = columns(s, x0, x1, perPage);
  lp.frame_mm = frame;
  lp.page_number_mm = { x: 17, y: round(H - 10, 1) };
  rp.columns_x_mm = xs; rp.column_w_mm = widths;
  rp.text_bottom_mm = round(H - 15.5, 1);
  rp.page_number_mm = { x: round(W - 21, 1), y: round(H - 10, 1) };
  rp.vignette_mm = { column: 'auto', max_h: round(45 * H / 297), min_h: round(30 * H / 297), gap: 3 };
  s.page = { size: 'custom', orientation: W > H ? 'landscape' : 'portrait', width_mm: W, height_mm: H };
}

const get = (o, k, d) => (k in o ? o[k] : d);

// A layout's settings ({settings}) over the look; `artRatio` is the pictures' shape (width / height).
export function resolve(base, lay, artRatio = 0.75) {
  const st = { ...((lay || {}).settings || {}) };
  const fmt = layoutFormat(st);
  if (fmt === 'epub') {
    st.page = { w: KINDLE_COVER_MM[0], h: KINDLE_COVER_MM[1] }; st.arrangement = 'facing';
    delete st.language_pages;
  }
  const s = clone(base);
  const rp = s.template.right_page;
  const picked = truthy(st.languages) ? st.languages : s.print_languages;
  if (truthy(picked)) {
    const by = Object.fromEntries(s.languages.map(l => [l.code, l]));
    const got = picked.filter(c => c in by).map(c => by[c]);
    if (got.length) s.languages = got;
  }
  for (const [k, key] of [['body_pt', 'body'], ['title_pt', 'title']]) if (truthy(st[k])) s.sizes_pt[key] = st[k];
  if ('language_pages' in st) rp.language_pages = st.language_pages === 'separate' ? s.languages.map((_, i) => [i]) : null;
  const groups = truthy(rp.language_pages) ? rp.language_pages : [range(s.languages.length)];
  const perPage = Math.max(...groups.map(g => g.length));
  const arrangement = st.arrangement || s.arrangement || 'facing';
  const page = isDict(st.page) ? st.page : {};
  let W = page.w || s.page.width_mm, H = page.h || s.page.height_mm;
  if (arrangement === 'booklet') {
    s.sheet = { w: Math.max(W, H), h: Math.min(W, H) };
    [W, H] = [round(Math.max(W, H) / 2, 1), Math.min(W, H)];
  }
  if (arrangement === 'frames') {
    [W, H] = checkSize(W, H, framesSpec(st));
    Object.assign(s.page, { size: 'custom', orientation: W > H ? 'landscape' : 'portrait', width_mm: W, height_mm: H });
    s.frames = framesSpec(st);
  }
  const noMain = (isDict(st.pictures) ? st.pictures : {}).main === 'none';
  const geoArr = arrangement === 'booklet' || (noMain && ['one_page', 'picture_text'].includes(arrangement)) ? 'facing' : arrangement;
  if (arrangement !== 'frames' && (W !== s.page.width_mm || H !== s.page.height_mm || arrangement !== 'facing'
      || perPage !== rp.columns_x_mm.length)) {
    geometry(s, W, H, geoArr, perPage, get(st, 'picture_width', 'half'), artRatio, pictureSize(get(st, 'picture_size', 1)));
  }
  if (arrangement === 'one_page') {
    s.picture_size = pictureSize(get(st, 'picture_size', 1));
    s.picture_sizes = Object.fromEntries(Object.entries(isDict(st.picture_sizes) ? st.picture_sizes : {})
      .filter(([k]) => /^\d+$/.test(k)).map(([k, v]) => [String(parseInt(k, 10)), pictureSize(v)]));
    s.picture_width = get(st, 'picture_width', 'half');
    s.art_ratio = artRatio;
  }
  s.arrangement = arrangement;
  const pics = { ...(isDict(st.pictures) ? st.pictures : {}) };
  if (!('main' in pics)) pics.main = st.picture_style === 'lineart' ? 'colouring' : 'main';
  if (!('small' in pics)) pics.small = truthy(get(st, 'small_pictures', true)) ? 'small' : 'none';
  pics.cover = 'cover';
  if (fmt === 'epub') pics.small = 'none';
  s.pictures = pics;
  s.picture_style = 'colour';
  const covers = isDict(st.covers) ? st.covers : {};
  s.covers = Object.fromEntries(['front', 'back'].map(k => [k, ['colour', 'line'].includes(covers[k]) ? covers[k] : 'colour']));
  s.covers.name = covers.name === true;
  s.opening = (Array.isArray(st.opening) ? st.opening : []).filter(x => x === 'belongs').slice(0, 1);
  s.closing = (Array.isArray(st.closing) ? st.closing : []).filter(x => x === 'end').slice(0, 1);
  const theme = isDict(st.theme) ? st.theme : {};
  for (const [k, key] of [['title', 'title'], ['body', 'body'], ['accent', 'label']]) {
    if (/^[0-9A-Fa-f]{6}$/.test(String(theme[k] || ''))) s.colours[key] = String(theme[k]).toUpperCase();
  }
  if (PART_FONTS.includes(theme.font)) s.theme_font = theme.font;
  s.formats = [fmt];
  if (truthy(st.parts)) s.part_style = Object.fromEntries(Object.entries(st.parts).filter(([, v]) => isDict(v)));
  return s;
}

// The book's look as eBooks' Book makes it: resolve, then white paper for a printed layout.
export function look(base, lay, artRatio = 0.75) {
  const s = resolve(base, lay, artRatio);
  if (layoutFormat(s) === 'pdf') s.colours.paper = 'FFFFFF';
  return s;
}

// The pictures' shape (width / height), from the first spread's.
export function artRatio(book) {
  const first = Object.keys(book.art || {}).filter(n => /^spread-/.test(n)).sort()[0];
  return first ? book.art[first][0] / book.art[first][1] : 0.75;
}

// ---------- the page helpers (book_layout.py Book) ----------
const rpOf = s => s.template.right_page;
export const languagePages = s => truthy(rpOf(s).language_pages) ? rpOf(s).language_pages : [range(s.languages.length)];
export const autoVignette = s => (rpOf(s).vignette_mm || {}).column === 'auto';
export const showLabels = s => get(rpOf(s), 'show_labels', true);
export function lift(s) {
  const rp = rpOf(s);
  return truthy(showLabels(s)) ? 0 : round(rp.title_top_mm - get(rp, 'label_top_mm', rp.title_top_mm), 2);
}
export const textTop = s => round(rpOf(s).text_top_mm - lift(s), 2);
export function colW(s, col, geo = null) {
  const w = geo ? geo.ws : rpOf(s).column_w_mm;
  return Array.isArray(w) ? w[col] : w;
}
export const colX = (s, col, geo = null) => (geo ? geo.xs : rpOf(s).columns_x_mm)[col];
export const lineHeight = (s, lang) => lineHeightOf(s.line_height, lang.script);
export function overBox(s, n) {
  return round((s.page.height_mm * OVER_MAX - 2 * OVER_PAD - OVER_GAP * (n - 1)) / n, 1);
}
function fixedVbox(s) {
  const rp = rpOf(s), v = rp.vignette_mm;
  return { x: 'x' in v ? v.x : rp.columns_x_mm[v.column], y: v.y, w: v.w, h: v.h };
}
// (top, height) in mm of the body text in column `col`; it ends `gap` above the vignette box when they share width.
export function textBox(s, col, vbox, geo = null) {
  const rp = rpOf(s);
  let bottom = rp.text_bottom_mm;
  if (vbox) {
    const x = colX(s, col, geo), w = colW(s, col, geo);
    if (vbox.x < x + w && x < vbox.x + vbox.w && vbox.y < bottom) bottom = vbox.y - (autoVignette(s) ? get(rp.vignette_mm, 'gap', 3) : 0);
  }
  return [textTop(s), bottom - textTop(s)];
}

// ---------- the pages (book_layout.py Book._pages) ----------
// The book's pages in order, each {kind, no, spread?, langs?, art?, vignette?, geo?, vbox?, end?, full?}, with art
// and vignette as logical picture names; `missing` (pictures the book lacks, printed as plain paper) and `misfit`
// (pictures fitted whole because a crop would cut more than CROP_LIMIT) as eBooks reports them.
export function pages(s, book) {
  if (s.arrangement === 'frames') throw new TemplateError('A frames layout makes its pages in frames-page.js');
  const art = book.art || {};
  const W = s.page.width_mm, H = s.page.height_mm;
  const missing = [], misfit = [];
  const artOf = (...names) => names.find(n => n in art) || null;
  const frame = kind => kind === 'cover' ? [W, H] : [s.template.left_page.frame_mm.w, s.template.left_page.frame_mm.h];
  const prep = (src, kind, name) => {
    if (kind !== 'vignette' && src !== null) {
      const [fw, fh] = frame(kind), [w, h] = art[src];
      const cut = 1 - Math.min(w / h, fw / fh) / Math.max(w / h, fw / fh);
      if (cut > CROP_LIMIT) {
        misfit.push({ name, picture_px: [w, h], picture_ratio: round(w / h, 2), frame_ratio: round(fw / fh, 2), would_cut_pct: round(cut * 100) });
      }
    }
    if (src === null) missing.push(name);
    return name;
  };
  const pics = s.pictures, booklet = s.arrangement === 'booklet', rp = rpOf(s);
  const out = [{ kind: 'cover', art: prep(artOf(s.covers.front === 'line' ? 'lineart/cover' : 'cover'), 'cover', 'cover') }];
  if (s.formats.length === 1 && s.formats[0] === 'epub') {
    out[0].no = 0;
    return { pages: out, missing, misfit };
  }
  if (booklet || truthy(s.opening)) out.push({ kind: 'belongs' }, { kind: 'title' });
  const groups = languagePages(s);
  const perPage = Math.max(...groups.map(g => g.length));
  const spreadGeo = n => {
    const size = (s.picture_sizes || {})[String(n)];
    if (size === undefined || size === get(s, 'picture_size', 1)) return null;
    const [fr, x0] = onePageFrame(W, H, s.picture_width, s.art_ratio, size);
    const [xs, ws] = columns(s, x0, W - 11, perPage);
    return { frame: fr, xs, ws };
  };
  for (const sp of book.spreads) {
    const n = sp.number, nn = pad2(n);
    const main = pics.main === 'colouring' ? artOf(`lineart/spread-${nn}`) : artOf(`spread-${nn}`, `main-${nn}`);
    const over = s.arrangement === 'picture_text';
    const small = (rp.no_vignette_spreads || []).includes(n) || pics.small === 'none' || over ? null : artOf(`vignette-${nn}`);
    const pic = pics.main === 'none' ? null : prep(main, 'main', `spread-${nn}`);
    const one = s.arrangement === 'one_page' || over;
    if (!one && pic) out.push({ kind: 'art', spread: n, art: pic });
    const vignette = small ? prep(small, 'vignette', `vignette-${nn}`) : null;
    const geo = one && pic && !over ? spreadGeo(n) : null;
    groups.forEach((langs, g) => {
      if (g && booklet && pic) out.push({ kind: 'art', spread: n, art: pic });
      const v = g === groups.length - 1 ? vignette : null;
      out.push({ kind: 'text', spread: n, langs, vignette: v, art: one ? pic : null, geo,
        vbox: v && !autoVignette(s) ? fixedVbox(s) : null });
    });
  }
  const back = () => {
    const tone = s.covers.back;
    const src = artOf(tone === 'line' ? 'lineart/back-cover' : 'back-cover');
    if (src === null) { missing.push('back-cover'); return { kind: 'back', art: 'back-cover', full: false }; }
    const [w, h] = art[src], ratio = W / H;
    return { kind: 'back', art: 'back-cover', full: 1 - Math.min(w / h, ratio) / Math.max(w / h, ratio) <= CROP_LIMIT };
  };
  if (booklet) {
    const n = out.length + 1;
    if (n % 4 === 0 && out[out.length - 1].kind === 'text') out[out.length - 1].end = true;
    else if (n % 4 === 2) {
      let v = null;
      if (pics.small !== 'none') {
        for (const sp of [...book.spreads].reverse()) {
          const src = artOf(`vignette-${pad2(sp.number)}`);
          if (src) { v = prep(src, 'vignette', `vignette-${pad2(sp.number)}`); break; }
        }
      }
      out.push({ kind: 'extra', spread: 0, vignette: v }, { kind: 'end' });
    } else {
      out.push({ kind: 'end' });
      while ((out.length + 1) % 4) out.push({ kind: 'blank' });
    }
    out.push(back());
  } else {
    if (truthy(s.closing)) out.push({ kind: 'end', spread: -1 });
    out.push(back());
  }
  out.forEach((p, i) => { if (p.kind === 'back') p.spread = -1; p.no = i; });
  return { pages: out, missing, misfit };
}

// ---------- small pictures placed by measuring (book_layout.py _place_vignettes) ----------
// The text boxes to measure before placing: [{spread, lang}] in page order (the DOM order eBooks measures in).
export function toMeasure(s, list) {
  if (!autoVignette(s)) return [];
  return list.filter(p => p.kind === 'text' && p.vignette)
    .flatMap(p => p.langs.map(k => ({ spread: p.spread, lang: s.languages[k].code })));
}

// Puts each small picture at the bottom of its page's roomiest column (the middle one on a tie), or leaves it out
// when there is too little room. `need`: [{spread, lang, need_mm}], the height each text box's words take.
// Changes the pages; returns {spread: {lang, h_mm} | null}.
export function placeVignettes(s, list, need) {
  const placed = {};
  if (!autoVignette(s)) return placed;
  const rp = rpOf(s), v = rp.vignette_mm;
  const top = textTop(s), bottom = rp.text_bottom_mm;
  const gap = get(v, 'gap', 3), maxH = get(v, 'max_h', 45), minH = get(v, 'min_h', 30);
  const todo = list.filter(p => p.kind === 'text' && p.vignette);
  if (!todo.length) return placed;
  const room = new Map(need.map(x => [`${x.spread}|${x.lang}`, x.need_mm]));
  for (const p of todo) {
    const codes = p.langs.map(k => s.languages[k].code);
    const spare = codes.map(c => {
      const k = `${p.spread}|${c}`;
      if (!room.has(k)) throw new TemplateError(`not measured: spread ${p.spread} ${c}`);
      return bottom - top - room.get(k);
    });
    const mid = (codes.length - 1) / 2;
    let col = 0;
    for (let i = 1; i < codes.length; i++) {
      if (spare[i] > spare[col] || (spare[i] === spare[col] && -Math.abs(i - mid) > -Math.abs(col - mid))) col = i;
    }
    const h = Math.min(maxH, spare[col] - 2 * gap);
    if (h < minH) { p.vignette = null; placed[p.spread] = null; continue; }
    const geo = p.geo || null;
    p.vbox = { x: colX(s, col, geo), y: bottom - h, w: colW(s, col, geo), h };
    placed[p.spread] = { lang: codes[col], h_mm: round(h, 1) };
  }
  return placed;
}

// ---------- markup (book_layout.py css, page_markup and the text parts) ----------
// A booklet's own words, per language (eBooks may change them); English for any other.
export const WORDS = {
  belongs: { en: 'This book belongs to', zh: '这本书属于', pl: 'Ta książka należy do', fr: 'Ce livre appartient à', de: 'Dieses Buch gehört',
    es: 'Este libro pertenece a', ko: '이 책의 주인은', ja: 'このほんの もちぬし' },
  made_for: { en: 'Made especially for', zh: '特别送给', pl: 'Specjalnie dla', fr: 'Spécialement pour', de: 'Ganz besonders für',
    es: 'Hecho especialmente para', it: 'Fatto apposta per', ko: '특별히 이 책을', ja: 'とくべつに' },
  end: { en: 'The End', zh: '完', pl: 'Koniec', fr: 'Fin', de: 'Ende', es: 'Fin', ko: '끝', ja: 'おしまい' },
};
export const words = (key, code) => WORDS[key][code] ?? WORDS[key].en;
const LATIN_FONTS = ['gelasio-latin-400-normal.woff2', 'gelasio-latin-ext-400-normal.woff2'];
const LATIN_EXT = 'U+0100-024F,U+1E00-1EFF';
export const CJK_FONTS = { han: ['BookHan', 'NotoSerifSC-Regular.otf'], hangul: ['BookHangul', 'NotoSerifKR-Regular.otf'],
  kana: ['BookKana', 'NotoSerifJP-Regular.otf'] };
const PART_FONT_FILES = { book: ['BookLatin', []], andika: ['PartAndika', ['andika-latin-400-normal.woff2', 'andika-latin-ext-400-normal.woff2']],
  nunito: ['PartNunito', ['nunito-latin-400-normal.woff2', 'nunito-latin-ext-400-normal.woff2']] };
const PART_PLACES = ['text', 'picture-top', 'picture-bottom'];
const PART_ALIGN = ['left', 'center', 'right'];
const ID = /^[a-z0-9-]+$/;
const isNum = v => typeof v === 'number' && Number.isFinite(v);

// f'{v:.nf}': the exact value rounded half to even, the sign kept.
const fx = (v, n = 1) => { const t = Math.abs(pyRound(v, n)).toFixed(n); return v < 0 || Object.is(v, -0) ? `-${t}` : t; };
const coverScale = s => Math.min(1, s.page.width_mm / 210);
const squash = t => String(t || '').replace(/\s+/g, ' ').trim();

// [(part id, text)] of a spread in one language, or null when it has none or they no longer add up to its text.
// `names`: the series' part ids, for a text with no `parts` of its own (split at its blank lines).
export function spreadParts(sp, code, names = []) {
  const text = (sp.text || {})[code] ?? '';
  if (!truthy(sp.parts) && names.length) {
    const blocks = text.trim().split(/\n[ \t]*\n/).filter(b => b.trim());
    return blocks.length === names.length ? names.map((n, i) => [n, blocks[i]]) : null;
  }
  const parts = (sp.parts || []).filter(x => isDict(x) && ID.test(String(x.part || '')))
    .map(x => [x.part, (x.text || {})[code] ?? '']).filter(([, x]) => x.trim());
  if (!parts.length || squash(parts.map(([, x]) => x).join(' ')) !== squash(text)) return null;
  return parts;
}
const partNames = s => (s.text_parts || []).filter(x => isDict(x) && ID.test(String(x.id || ''))).map(x => x.id);
const partStyle = (s, pid) => (s.part_style || {})[pid] || {};
const partPlace = (s, pid) => { const pl = partStyle(s, pid).place; return PART_PLACES.includes(pl) ? pl : 'text'; };

function cjkFontFiles(s) {
  return [...new Set(s.languages.map(l => l.script))].filter(sc => sc in CJK_FONTS).map(sc => CJK_FONTS[sc]);
}

// @font-face for each part font in use, then one rule per styled part.
function partCss(s, fontUrl) {
  const out = [], used = new Set();
  const tf = PART_FONT_FILES[s.theme_font];
  if (tf && tf[1].length) {
    used.add(s.theme_font);
    out.push(`.pg .latin, .pg.latin, .pg .latin *{font-family:${tf[0]},BookLatin,Georgia,serif}`);
  }
  for (const [pid, st] of Object.entries(s.part_style || {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (!ID.test(pid)) continue;
    const rule = [], latin = [];
    const fam = PART_FONT_FILES[st.font];
    if (fam && fam[1].length) { used.add(st.font); latin.push(`font-family:${fam[0]},BookLatin,Georgia,serif`); }
    if (isNum(st.size_pt) && typeof st.size_pt !== 'boolean' && st.size_pt >= 6 && st.size_pt <= 60) rule.push(`font-size:${st.size_pt}pt`);
    if (/^[0-9A-Fa-f]{6}$/.test(String(st.colour || ''))) rule.push(`color:#${st.colour}`);
    if (PART_ALIGN.includes(st.align)) rule.push(`text-align:${st.align}`);
    if (rule.length) out.push(`.pg .part-${pid}{${rule.join(';')}}`);
    if (latin.length) out.push(`.pg .latin .part-${pid}, .pg .latin.part-${pid}, .pg .latin .part-${pid} *{${latin.join(';')}}`);
  }
  const faces = [];
  for (const key of [...used].sort()) {
    const [fam, files] = PART_FONT_FILES[key];
    faces.push(`@font-face{font-family:${fam};src:url('${fontUrl(files[0])}');font-weight:400}`);
    faces.push(`@font-face{font-family:${fam};src:url('${fontUrl(files[1])}');font-weight:400;unicode-range:${LATIN_EXT}}`);
  }
  return [...faces, ...out, '.part p, .pic-panel p { margin: 0 }',
    '.pic-panel { position: absolute; box-sizing: border-box; padding: 2.5mm 5mm; display: flex; flex-direction: column;'
    + ' gap: 1.5mm; text-align: center; border-radius: 4mm; background: rgba(255,255,255,0.86) }'];
}

// The book's stylesheet; `fontUrl(file)` gives the URL a font file loads from.
export function css(s, fontUrl) {
  if (s.arrangement === 'frames') throw new TemplateError('A frames layout styles its pages with kit/frames.css');
  const c = s.colours, z = s.sizes_pt, rp = rpOf(s), fr = s.template.left_page.frame_mm;
  const W = s.page.width_mm, H = s.page.height_mm, k = coverScale(s);
  const faces = [`@font-face{font-family:BookLatin;src:url('${fontUrl(LATIN_FONTS[0])}');font-weight:400}`,
    `@font-face{font-family:BookLatin;src:url('${fontUrl(LATIN_FONTS[1])}');font-weight:400;unicode-range:${LATIN_EXT}}`];
  for (const [fam, f] of cjkFontFiles(s)) faces.push(`@font-face{font-family:${fam};src:url('${fontUrl(f)}');font-weight:400}`);
  faces.push(...partCss(s, fontUrl));
  const rgb = h => `${parseInt(h.slice(0, 2), 16)}, ${parseInt(h.slice(2, 4), 16)}, ${parseInt(h.slice(4), 16)}`;
  return faces.join('\n') + `
@page { size: ${W}mm ${H}mm; margin: 0 }
html, body { margin: 0; padding: 0; font-family: BookLatin, Georgia, serif }
.pg { width: ${W}mm; height: ${H}mm; position: relative; overflow: hidden;
       background: #${c.paper}; page-break-after: always; break-after: page }
${truthy(rp.plain_white) ? '.pg.text { background: none }' : ''}
${rp.heading_align === 'center' ? '.pg.text .label, .pg.text .title { text-align: center }' : ''}
.full { position: absolute; left: 0; top: 0; width: 100%; height: 100%; object-fit: cover }
.pg.art.whole .frame { border-radius: 0 }
.frame { position: absolute; left: ${fr.x}mm; top: ${fr.y}mm; width: ${fr.w}mm; height: ${fr.h}mm;
          object-fit: cover; border-radius: 1.5mm }
.label, .title, .body, .pn, .cover-title { position: absolute; margin: 0 }
.label { top: ${rp.label_top_mm}mm; font-size: ${z.label}pt; color: #${c.label}; line-height: 1.2 }
.title { top: ${round(rp.title_top_mm - lift(s), 2)}mm; font-size: ${z.title}pt; color: #${c.title}; line-height: 1.2;
          font-weight: 400 }
.body { font-size: ${z.body}pt; color: #${c.body} }
.body p { margin: 0 }
.latin { font-family: BookLatin, Georgia, serif }
.han { font-family: BookHan, 'Songti SC', serif }
.hangul { font-family: BookHangul, 'AppleMyungjo', serif; word-break: keep-all }
.kana { font-family: BookKana, 'Hiragino Mincho ProN', serif }
.vignette { position: absolute; object-fit: contain }
.over-panel { position: absolute; left: 8mm; right: 8mm; bottom: 8mm; padding: ${OVER_PAD}mm 6mm;
               display: flex; flex-direction: column; gap: ${OVER_GAP}mm; text-align: center; text-wrap: balance;
               background: rgba(${rgb(c.paper)}, 0.86); border-radius: 6mm }
.over-panel .body { position: static }
.over-panel.plain { background: #fff; border: 0.35mm solid #${c.body} }
.pn { left: ${rp.page_number_mm.x}mm; top: ${rp.page_number_mm.y}mm; transform: translateY(-50%);
       font-size: ${z.page_number}pt; color: #${c.page_number}; font-family: BookLatin, Georgia, serif }
.cover-panel { position: absolute; left: ${fx(48 * k)}mm; top: ${fx(10 * k)}mm; width: ${fx(W - 96 * k)}mm;
                padding: ${fx(5 * k)}mm 0; background: rgba(${rgb(c.paper)}, 0.88); border-radius: ${fx(9 * k)}mm;
                text-align: center }
.cover-panel div { color: #${c.title}; line-height: 1.25 }
.cover-panel .cover-name { margin-top: ${fx(2 * k)}mm; color: #${c.label} }
.fm { position: absolute; left: 12mm; right: 12mm; top: 0; bottom: 0; display: flex; flex-direction: column;
       justify-content: center; align-items: center; gap: 3mm; text-align: center; color: #${c.title} }
.fm div { line-height: 1.25 }
.fm .rule { width: 75%; height: 14mm; border-bottom: 0.35mm solid #${c.label} }
.the-end { position: absolute; left: 0; right: 0; top: ${rp.page_number_mm.y}mm; transform: translateY(-50%);
            text-align: center; font-size: ${round(z.title * 0.8, 1)}pt; color: #${c.title} }
.mid { position: absolute; left: ${fx(W * 0.19)}mm; top: ${fx(H * 0.25)}mm; width: ${fx(W * 0.62)}mm;
        height: ${fx(H * 0.5)}mm; object-fit: contain }
`;
}

const lines = t => t.split('\n').map(x => `<p>${escape(x)}</p>`).join('');

// The inside of a language's text box: its lines, or its text parts placed in the text (each in its own look).
function flow(s, sp, l) {
  const parts = spreadParts(sp, l.code, partNames(s));
  if (parts === null) return lines((sp.text || {})[l.code] ?? '');
  return parts.filter(([pid]) => partPlace(s, pid) === 'text')
    .map(([pid, x]) => `<div class="part part-${pid}" data-part="${pid}">${lines(x.trim())}</div>`).join('');
}

// The parts placed on the picture ('picture-top' / 'picture-bottom'), each language's in its own look.
function pictureParts(s, sp, langs, place) {
  const out = [];
  for (const l of langs) {
    for (const [pid, x] of spreadParts(sp, l.code, partNames(s)) || []) {
      if (partPlace(s, pid) !== place) continue;
      out.push(`<div class="${l.script} part part-${pid}" lang="${l.code}" data-part="${pid}" `
        + `style="font-size:${s.sizes_pt.body}pt;line-height:${lineHeight(s, l)};color:#${s.colours.body}">`
        + x.trim().split('\n').map(y => `<p>${escape(y)}</p>`).join('') + '</div>');
    }
  }
  return out.join('');
}

// Panels over a picture's top and foot for its picture-placed parts; box = [x, y, w, h] mm of the picture.
function picPanels(s, sp, langs, [x, y, w, h]) {
  const H = s.page.height_mm, out = [];
  for (const [place, edge] of [['picture-top', `top:${fx(y + 4)}mm`], ['picture-bottom', `bottom:${fx(H - y - h + 4)}mm`]]) {
    const inner = pictureParts(s, sp, langs, place);
    if (inner) out.push(`<div class="pic-panel ${place}" style="left:${fx(x + 4)}mm;width:${fx(w - 8)}mm;${edge}">${inner}</div>`);
  }
  return out.join('');
}

// One page as an XHTML fragment. book = {spreads, title: {code: text}, childName}; `imgUrl(name)` gives a picture's URL.
export function pageMarkup(s, book, p, imgUrl) {
  const e = escape, langs = s.languages, W = s.page.width_mm, H = s.page.height_mm;
  const title = code => (book.title || {})[code] || '';
  if (p.kind === 'frames') throw new TemplateError('A frames page is drawn by frames-page.js');
  if (p.kind === 'cover') {
    const out = [];
    const own = partStyle(s, 'cover-title').size_pt;
    const top = isNum(own) && own >= 6 && own <= 60 ? own : 36 * coverScale(s);
    langs.forEach((l, i) => {
      const t = title(l.code);
      if (t) {
        const size = round(i === 0 ? top : top * 26 / 36, 1);
        out.push(`<div class="${l.script} part-cover-title" lang="${l.code}" data-tgbox="cover-title" style="font-size:${size}pt">${e(t)}</div>`);
      }
    });
    if (s.covers.name) {
      const l = langs[0], own2 = partStyle(s, 'name').size_pt;
      const size = round(isNum(own2) && own2 >= 6 && own2 <= 60 ? own2 : 16 * coverScale(s), 1);
      const kid = String(book.childName || '').trim().slice(0, 40) || '[Name]';
      out.push(`<div class="${l.script} part-name cover-name" lang="${l.code}" data-tgbox="name" style="font-size:${size}pt">`
        + `${e(words('made_for', l.code))} <span class="kid">${e(kid)}</span></div>`);
    }
    return `<div class="pg cover"><img class="full" src="${imgUrl(p.art)}" alt=""/><div class="cover-panel">${out.join('')}</div></div>`;
  }
  const line = (l, t, pt) => `<div class="${l.script}" lang="${l.code}" style="font-size:${pt}pt">${e(t)}</div>`;
  const z = s.sizes_pt;
  if (p.kind === 'belongs') {
    return '<div class="pg front"><div class="fm">' + langs.map(l => line(l, words('belongs', l.code), z.title)).join('')
      + '<div class="rule"></div></div></div>';
  }
  if (p.kind === 'title') {
    const k = coverScale(s);
    return '<div class="pg front"><div class="fm">'
      + langs.map((l, i) => title(l.code) ? line(l, title(l.code), round((i === 0 ? 36 : 26) * k, 1)) : '').join('') + '</div></div>';
  }
  if (p.kind === 'end') {
    return '<div class="pg front"><div class="fm">' + langs.map(l => line(l, words('end', l.code), round(z.title * 1.6, 1))).join('') + '</div></div>';
  }
  if (p.kind === 'back' && p.full) return `<div class="pg back"><img class="full" src="${imgUrl(p.art)}" alt=""/></div>`;
  if (['extra', 'back', 'blank'].includes(p.kind)) {
    const art = p.art || p.vignette;
    return `<div class="pg ${p.kind}">${art ? `<img class="mid" src="${imgUrl(art)}" alt=""/>` : ''}</div>`;
  }
  const sp = book.spreads.find(x => x.number === p.spread) || null;
  if (p.kind === 'art') {
    const fr = s.template.left_page.frame_mm;
    const whole = s.arrangement === 'picture_page';
    const box = whole ? [0, 0, W, H] : [fr.x, fr.y, fr.w, fr.h];
    const panels = sp ? picPanels(s, sp, langs, box) : '';
    if (whole) return `<div class="pg art whole" data-spread="${p.spread}"><img class="frame" src="${imgUrl(p.art)}" alt=""/>${panels}</div>`;
    const pn = s.template.left_page.page_number_mm;
    return `<div class="pg art" data-spread="${p.spread}"><img class="frame" src="${imgUrl(p.art)}" alt=""/>${panels}`
      + `<div class="pn" style="left:${pn.x}mm;top:${pn.y}mm">${p.no}</div></div>`;
  }
  const pl = p.langs.map(k => langs[k]);
  if (p.art && s.arrangement === 'picture_text') {
    const box = overBox(s, p.langs.length);
    let rows = pl.map(l => `<div class="body ${l.script}" lang="${l.code}" data-lang="${l.code}" data-box="${fx(box)}" `
      + `style="line-height:${lineHeight(s, l)}"><div class="flow part-body">` + flow(s, sp, l) + '</div></div>').join('');
    let top = pictureParts(s, sp, pl, 'picture-top');
    top = top ? `<div class="pic-panel picture-top" style="left:8mm;right:8mm;top:8mm">${top}</div>` : '';
    rows += pictureParts(s, sp, pl, 'picture-bottom');
    const plain = s.pictures.main === 'colouring' ? ' plain' : '';
    return `<div class="pg text over" data-spread="${p.spread}"><img class="full" src="${imgUrl(p.art)}" `
      + `alt=""/>${top}<div class="over-panel${plain}">${rows}</div></div>`;
  }
  const out = [`<div class="pg text" data-spread="${p.spread}">`];
  const geo = p.geo || null;
  if (p.art) {
    const f = geo ? geo.frame : null;
    const own = f ? ` style="left:${f.x}mm;top:${f.y}mm;width:${f.w}mm;height:${f.h}mm"` : '';
    out.push(`<img class="frame" src="${imgUrl(p.art)}" alt=""${own}/>`);
    const fb = f || s.template.left_page.frame_mm;
    out.push(picPanels(s, sp, pl, [fb.x, fb.y, fb.w, fb.h]));
  }
  pl.forEach((l, i) => {
    const x = colX(s, i, geo), w = colW(s, i, geo), code = l.code, cls = l.script;
    const [top, h] = textBox(s, i, p.vbox || null, geo);
    const pos = `left:${x}mm;width:${w}mm`;
    if (truthy(showLabels(s))) out.push(`<div class="label ${cls}" style="${pos}">${e(l.label)}</div>`);
    out.push(`<h2 class="title part-title ${cls}" data-tgbox="title" lang="${code}" style="${pos}">${e((sp.title || {})[code] ?? '')}</h2>`
      + `<div class="body ${cls}" lang="${code}" data-lang="${code}" data-box="${fx(h)}" `
      + `style="${pos};top:${top}mm;height:${fx(h)}mm;line-height:${lineHeight(s, l)}">`
      + `<div class="flow part-body">${flow(s, sp, l)}</div></div>`);
  });
  if (p.vignette && p.vbox) {
    const v = p.vbox;
    out.push(`<img class="vignette" src="${imgUrl(p.vignette)}" alt="" style="left:${v.x}mm;top:${fx(v.y)}mm;width:${v.w}mm;height:${fx(v.h)}mm"/>`);
  }
  if (p.end) {
    out.push('<div class="the-end">' + langs.map(l => `<span class="${l.script}" lang="${l.code}">${e(words('end', l.code))}</span>`).join(' · ') + '</div>');
  }
  out.push(`<div class="pn">${p.no}</div></div>`);
  return out.join('');
}
