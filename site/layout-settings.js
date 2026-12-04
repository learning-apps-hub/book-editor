// Layout settings for an eBooks template (row …81ac slice 1, DESIGN.md §6): eBook Production's panel, ported from its
// factory/web/app.js (settingsPanel, dd, fontsColours, the thumbnails). Three columns (Pages · Pictures & covers ·
// Words); every pick is a patch over the template's own settings, kept with this book (rec.layout.settings[target].look).
// A null in a patch takes her change away, so the template's own value shows again.
// Format (Owner 4 Dec, row …8157): PDF, or EPUB = the Apple Books file with the recorded voice (epub.js); as in eBooks an
// ePUB layout shows only Book pictures, the covers and the languages.
// Left out, as eBooks has them: the click-to-edit Preview and designer talk, "In this series' gallery only", a picture size per scene.
import { mergePatch } from './layout.js';

let OPTS = null;
export const loadOptions = () => OPTS ? Promise.resolve(OPTS)
  : fetch(new URL('./kit/layout-options.json', import.meta.url)).then(r => r.json()).then(o => (OPTS = o));
export const options = () => OPTS;

// Which fields a template shows (eBooks SHOW).
const SHOW = {
  tv: ['languages', 'language_pages', 'body_pt', 'main', 'front', 'back'],
  a5: ['languages', 'language_pages', 'body_pt', 'main', 'small', 'front', 'back'],
  custom: ['format', 'page', 'arrangement', 'language_pages', 'body_pt', 'languages', 'main', 'small', 'front', 'back'],
};
export const MAXLANG = { a5: 3 };
// One format per layout (eBooks' fmtOf): the first it lists, PDF when none.
export const hasFormat = tplId => (SHOW[tplId] || SHOW.custom).includes('format');
export const formatOf = st => ((st || {}).formats || []).find(f => f === 'pdf' || f === 'epub') || 'pdf';

// The template's settings with her changes over them.
export const effective = (tpl, look) => mergePatch((tpl && tpl.settings) || {}, look || {});
// Her changes with one more patch: a null takes a change away.
export const withPatch = (look, patch) => mergePatch(look || {}, patch);

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---- thumbnails (eBooks' own drawings) ----
const thSvg = (body, w = 64, h = 40) => `<svg class="th" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true" focusable="false">${body}</svg>`;
const thPage = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.2" fill="#FFFDF8" stroke="#A89C8E" stroke-width="0.8"/>`;
function thPic(x, y, w, h, mode = 'colour') {
  const c = mode === 'colour', s = c ? '' : ' fill="none" stroke="#5A524A" stroke-width="0.7"';
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="0.8" fill="${c ? '#CFE3EC' : '#FFFFFF'}"${c ? '' : ' stroke="#8A8075" stroke-width="0.6"'}/>`
    + `<circle cx="${x + w * 0.72}" cy="${y + h * 0.3}" r="${Math.min(w, h) * 0.12}"${c ? ' fill="#F0B95A"' : s}/>`
    + `<path d="M${x} ${y + h} L${x + w * 0.35} ${y + h * 0.5} L${x + w * 0.6} ${y + h * 0.8} L${x + w * 0.8} ${y + h * 0.6} L${x + w} ${y + h} Z"${c ? ' fill="#86B489"' : s}/>`;
}
const thText = (x, y, w, n, gap = 3.4) => Array.from({ length: n }, (_, i) =>
  `<rect x="${x}" y="${y + i * gap}" width="${i === n - 1 ? w * 0.6 : w}" height="1.5" rx="0.7" fill="#8A8075"/>`).join('');
const thWord = (x, y, t, size = 5, fill = '#5A524A', anchor = 'middle') => `<text x="${x}" y="${y}" font-size="${size}" font-family="Nunito, sans-serif" font-weight="700" fill="${fill}" text-anchor="${anchor}">${esc(t)}</text>`;
const TH_LAYOUT = {
  facing: thPage(4, 4, 28, 32) + thPage(32, 4, 28, 32) + thPic(6, 6, 24, 28) + thText(36, 10, 20, 6) + '<line x1="32" y1="4" x2="32" y2="36" stroke="#A89C8E" stroke-width="0.8"/>',
  picture_page: thPage(3, 6, 22, 28) + thPic(5, 8, 18, 24) + thWord(32, 23, '→', 8, '#8A8075') + thPage(39, 6, 22, 28) + thText(42, 11, 16, 6),
  picture_text: thPage(14, 3, 36, 34) + thPic(15, 4, 34, 32) + '<rect x="18" y="26" width="28" height="8" rx="1" fill="#FFFFFF" opacity="0.92"/>' + thText(20, 28, 24, 2),
  one_page_half: thPage(14, 3, 36, 34) + thPic(16, 10, 16, 20) + thText(34, 12, 13, 5),
  one_page_fit: thPage(14, 3, 36, 34) + thPic(15, 4, 21, 32) + thText(38, 12, 10, 5),
  booklet: thPage(4, 6, 56, 28) + '<line x1="32" y1="4" x2="32" y2="36" stroke="#E07B39" stroke-width="0.9" stroke-dasharray="2 1.5"/>' + thPic(7, 9, 22, 22) + thText(36, 12, 20, 5),
};
const thLayout = k => thSvg(TH_LAYOUT[k] || TH_LAYOUT.facing);
const thPictures = k => thSvg(k === 'small'
  ? thPage(14, 3, 36, 34) + thText(18, 8, 28, 3) + thPic(26, 19, 12, 9) + thText(18, 31, 28, 1)
  : thPage(14, 3, 36, 34) + thPic(16, 5, 32, 30, k === 'colouring' ? 'line' : 'colour'));
const thCover = (k, tone = 'colour', T) => thSvg({
  front: thPage(17, 2, 30, 36) + thPic(19, 4, 26, 32, tone === 'line' ? 'line' : 'colour') + '<rect x="21" y="7" width="22" height="5" rx="1" fill="#FFFFFF" opacity="0.9"/>' + thText(24, 9, 16, 1),
  back: thPage(17, 2, 30, 36) + thPic(19, 4, 26, 16, tone === 'line' ? 'line' : 'colour') + thText(21, 24, 22, 3),
  belongs: thPage(17, 2, 30, 36) + thText(21, 10, 22, 2, 4) + '<line x1="21" y1="28" x2="43" y2="28" stroke="#B03050" stroke-width="0.8"/>',
  end: thPage(17, 2, 30, 36) + thWord(32, 23, T('lsEnd'), 6),
  name: thPage(17, 2, 30, 36) + thPic(19, 4, 26, 32, 'colour') + '<rect x="21" y="29" width="22" height="5" rx="1" fill="#FFFFFF" opacity="0.9"/>' + thText(24, 31, 16, 1),
}[k]);
const thFormat = k => thSvg(k === 'epub'
  ? '<rect x="20" y="2" width="24" height="36" rx="3" fill="#3A3530"/><rect x="23" y="5" width="18" height="27" fill="#F4F1EA"/>' + thText(25, 9, 14, 6, 3.6) + '<rect x="29" y="34" width="6" height="1.4" rx="0.7" fill="#8A8075"/>'
  : thPage(18, 2, 28, 36) + thPic(21, 5, 22, 14) + thText(21, 23, 22, 3) + '<rect x="34" y="31" width="13" height="7" rx="1.2" fill="#C0392B"/>' + thWord(40.5, 36.2, 'PDF', 4, '#FFFFFF'));
function thSize(w, h, folded) {
  const k = Math.min(56 / w, 34 / h), W = w * k, H = h * k, x = (64 - W) / 2, y = (40 - H) / 2;
  return thSvg(thPage(x, y, W, H) + (folded ? `<line x1="32" y1="${y}" x2="32" y2="${y + H}" stroke="#E07B39" stroke-width="0.9" stroke-dasharray="2 1.5"/>` : ''));
}
// The fonts' own letters (fonts.css: PartAndika / PartNunito are the very files the PDF embeds).
const FONT_FACE = { '': 'BookLatin, Georgia, serif', book: 'BookLatin, Georgia, serif', andika: 'PartAndika, sans-serif', nunito: 'PartNunito, sans-serif' };
const thFonts = s => thSvg(thPage(2, 2, 60, 36)
  + `<text x="8" y="17" font-size="11" font-family="${FONT_FACE[s.font || ''] || FONT_FACE['']}" fill="#${esc(s.title || '3A3530')}">Aa</text>`
  + `<text x="8" y="29" font-size="6.5" font-family="${FONT_FACE[s.font || ''] || FONT_FACE['']}" fill="#${esc(s.body || '3A3530')}">Once upon</text>`
  + ['title', 'body', 'accent'].map((k, i) => `<circle cx="46" cy="${10 + i * 9}" r="3.4" fill="#${esc(s[k] || '3A3530')}" stroke="#FFFFFF" stroke-width="0.6"/>`).join(''));

// ---- controls (eBooks' dd, ddOpt, sfield, seg, sizeSlider) ----
// An option: { k, l, d (one line), th, patch | act, on (multi), off (why it can't), fixed, extra }.
function dd(ui, id, label, opts, cur, o = {}) {
  const open = ui.dd === id, one = opts.find(x => x.k === cur) || opts[0] || {};
  const text = o.multi ? (o.summary || '') : one.l;
  const list = open ? `<div class="ddlist${o.grid ? ' grid' : ''}" role="listbox" id="${id}-list" aria-labelledby="${id}-l"${o.multi ? ' aria-multiselectable="true"' : ''}>${opts.map(x => ddOpt(x, o.multi ? !!x.on : x.k === cur, o.multi)).join('')}</div>` : '';
  return `<div class="sfield${o.wide ? ' wide' : ''}"><div class="sl" id="${id}-l">${esc(label)}</div>
    <div class="dd${open ? ' open' : ''}"><button class="ddbtn" data-act="ls-dd" data-id="${id}" aria-haspopup="listbox" aria-expanded="${open}" aria-controls="${id}-list" aria-labelledby="${id}-l ${id}-v">${o.multi ? (opts.find(x => x.on) || {}).th || '' : one.th || ''}<span class="ddv" id="${id}-v">${esc(text || '')}</span><span class="ddcar" aria-hidden="true">▾</span></button>${list}</div>
    ${!o.multi && one.d && !o.noDesc ? `<div class="tiny muted sdesc">${esc(one.d)}</div>` : ''}${o.after || ''}</div>`;
}
function ddOpt(x, on, multi) {
  const inner = `${x.th || ''}<span class="ddol"><b>${esc(x.l)}</b>${x.d ? `<span class="tiny muted">${esc(x.d)}</span>` : ''}</span>${multi ? `<span class="ddck" aria-hidden="true">${on ? '✓' : ''}</span>` : ''}`;
  const act = x.fixed ? '' : `data-act="${x.act || 'ls-pick'}" data-patch="${esc(JSON.stringify(x.patch || {}))}"${multi ? ' data-multi="1"' : ''}`;
  return `<div class="ddrow"><button class="ddopt" role="option" aria-selected="${on}" ${x.fixed ? `aria-disabled="true" title="${esc(x.fixed)}"` : ''}${x.off ? ` disabled title="${esc(x.off)}"` : ''} ${act}>${inner}</button>${x.extra ? `<div class="ddextra">${x.extra}</div>` : ''}</div>`;
}
const sfield = (label, control, cls = '') => `<div class="sfield ${cls}"><div class="sl">${esc(label)}</div><div class="sc">${control}</div></div>`;
const seg = (opts, cur, aria) => `<span class="seg" role="group" aria-label="${esc(aria)}">${opts.map(([k, l, patch]) =>
  `<button aria-pressed="${k === cur}" data-act="ls-pick" data-patch="${esc(JSON.stringify(patch))}">${esc(l)}</button>`).join('')}</span>`;
const sizeSlider = (v, aria, k = 'book') => { const pc = Math.round(v * 100);
  return `<span class="psize"><input type="range" min="50" max="100" step="1" value="${pc}" data-ls-size="${esc(k)}" aria-label="${esc(aria)}"><output>${pc}%</output></span>`; };

// The selected spread's own picture size (eBooks' spreadSize, v2.37.0), on a one-page layout with pictures. Not the
// default: the book's one size stays until she moves this; "Use the book's size" puts the spread back.
export function spreadSize(tpl, look, n, T) {
  const st = effective(tpl, look);
  if (!(n > 0) || formatOf(st) === 'epub' || st.arrangement !== 'one_page' || (st.pictures || {}).main === 'none') return '';
  const own = (st.picture_sizes || {})[n], label = T('scenePictureSize', { n });
  return `<div class="psrow" id="ls-spread-size"><span class="small" style="font-weight:700">${esc(label)}</span>${sizeSlider(own ?? st.picture_size ?? 1, label, String(n))}
    ${own != null ? `<button class="linkbtn" data-act="ls-pick" data-patch="${esc(JSON.stringify({ picture_sizes: { [n]: null } }))}">${esc(T('useBookSize'))}</button>` : `<span class="tiny muted">${esc(T('sameBook'))}</span>`}</div>`;
}

const PAGE_D = { '169': 'lsMmTv', '43': 'lsMmIpad' };
const pageName = (T, p) => T('page_' + p.id);

/**
 * The panel's HTML.
 * o = { tplId, tpl (kit template), head (the name row: Save, Rename…, Delete), look (her changes), langs [{code, label}] (the book's), on [codes] (picked),
 *       has {main, colouring, small, cover, lineCover} (pictures this book has), base {title, body, label} (the kit's
 *       colours), ui {dd, fcOwn}, kid {name} (the Book layout and her own: the child's name she types; Owner 4 Dec), T (i18n) }
 */
export function panel(o) {
  const { tplId, tpl, look = {}, langs, on, has, base, ui, kid, T } = o, opts = OPTS;
  const st = effective(tpl, look), show = SHOW[tplId] || SHOW.custom;
  const booklet = st.arrangement === 'booklet', arr = st.arrangement || 'facing', n = on.length;
  const epub = show.includes('format') && formatOf(st) === 'epub';
  const c1 = [], c2 = [], c3 = [];

  // Column 1, Pages: Format · Page layout (+ Languages on a page, picture size) · Page size.
  if (show.includes('format')) c1.push(dd(ui, 'ls-format', T('lsFormat'), [
    { k: 'pdf', l: 'PDF', d: T('lsFmtPdfD'), th: thFormat('pdf'), patch: { formats: ['pdf'] } },
    { k: 'epub', l: T('lsFmtEpub'), d: T('lsFmtEpubD'), th: thFormat('epub'), patch: { formats: ['epub'] } },
  ], epub ? 'epub' : 'pdf'));
  const extra = [];
  if (!epub && show.includes('language_pages') && n > 1) {
    const slide = tplId === 'tv' || (st.page && st.page.w / st.page.h > 1.6 && !booklet);
    extra.push(`<div class="subrow"><span class="tiny muted">${esc(T('languages'))}</span>${seg([['together', T('sideBySide'), { language_pages: 'together' }],
      ['separate', T(slide ? 'oneSlide' : 'onePage'), { language_pages: 'separate' }]], st.language_pages || 'together', T('languagesPage'))}</div>`);
  }
  if (!epub && arr === 'one_page' && (st.pictures || {}).main !== 'none') {
    const own = Object.keys(st.picture_sizes || {}).length;
    extra.push(`<div class="subrow"><span class="tiny muted">${esc(T('pictureSize'))}</span>${sizeSlider(st.picture_size ?? 1, T('pictureSize'))}${own ? `<span class="tiny muted">${esc(T('ownSizes', { n: own }))} <button class="linkbtn" data-act="ls-pick" data-patch="${esc(JSON.stringify({ picture_sizes: null }))}">${esc(T('useAll'))}</button></span>` : ''}</div>`);
  }
  if (epub) { /* an ePUB has its own screens: no page layout, no page size */ }
  else if (show.includes('arrangement')) {
    const key = arr === 'one_page' ? `one_page_${st.picture_width || 'half'}` : arr;
    c1.push(dd(ui, 'ls-arr', T('pageLayout'), [
      ['facing', 'lsLayFacing', { arrangement: 'facing' }], ['picture_page', 'lsLayPicture', { arrangement: 'picture_page' }],
      ['picture_text', 'lsLayOnPic', { arrangement: 'picture_text' }], ['one_page_half', 'lsLayHalf', { arrangement: 'one_page', picture_width: 'half' }],
      ['one_page_fit', 'lsLayFit', { arrangement: 'one_page', picture_width: 'fit' }], ['booklet', 'lsLayBooklet', { arrangement: 'booklet' }],
    ].map(([k, l, patch]) => ({ k, l: T(l), d: T(l + 'D'), th: thLayout(k), patch })), key, { grid: true, after: extra.join('') }));
  } else if (extra.length) c1.push(sfield(T('pageLayout'), extra.join('')));
  if (show.includes('page') && !epub) {
    const mine = look.page ? (booklet ? opts.sheets : opts.pages).find(p => p.w === look.page.w && p.h === look.page.h) : null;
    const tp = (tpl.settings || {}).page || {};
    const list = [{ k: '', l: T('lsAsTpl'), d: T('lsAsTplPageD'), th: thSize(tp.w || 210, tp.h || 297, booklet), patch: { page: null } }]
      .concat((booklet ? opts.sheets : opts.pages).map(p => ({ k: p.id, l: booklet ? T('lsSheet', { name: pageName(T, p) }) : pageName(T, p),
        d: booklet ? T('lsFolded', { size: p.id === 'a3l' ? 'A4' : 'A5' }) : T(PAGE_D[p.id] || 'lsMm', { w: Math.round(p.w), h: Math.round(p.h) }),
        th: thSize(p.w, p.h, booklet), patch: { page: { w: p.w, h: p.h } } })));
    c1.push(dd(ui, 'ls-page', T(booklet ? 'lsSheetSize' : 'lsPageSize'), list, mine ? mine.id : ''));
  }

  // Column 2, Pictures & covers: only the kinds of picture this book has.
  const pics = st.pictures || {};
  if (show.includes('main')) {
    const main = pics.main || 'main', small = pics.small === 'small', noSmall = !show.includes('small') || !has.small || epub || arr === 'picture_text';
    const list = [['main', 'lsColourPics', 'lsColourPicsD'], ['colouring', 'lsColouringPages', 'lsColouringD']].filter(([k]) => has[k])
      .map(([k, l, d]) => ({ k, l: T(l), d: T(d), on: main === k, th: thPictures(k), patch: { pictures: { main: main === k ? 'none' : k } } }));
    if (!noSmall) list.push({ k: 'small', l: T('smallPictures'), d: T('lsSmallD'), on: small, th: thPictures('small'), patch: { pictures: { small: small ? 'none' : 'small' } } });
    const picked = list.filter(x => x.on).map(x => x.l);
    if (list.length) c2.push(dd(ui, 'ls-pics', T('lsBookPics'), list, '', { multi: true, summary: picked.length ? picked.join(' + ') : T('lsWordsOnly') }));
  }
  const cv = st.covers || {}, op = booklet || (st.opening || []).length > 0, cl = booklet || (st.closing || []).length > 0;
  const tone = w => has.lineCover ? seg([['colour', T('colour')], ['line', T('lineArt')]].map(([k, l]) => [k, l, { covers: { [w]: k } }]), cv[w] === 'line' ? 'line' : 'colour', T(w === 'front' ? 'lsFrontCover' : 'backCover')) : '';
  const co = [];
  if (show.includes('front') && has.cover) co.push({ k: 'front', l: T('lsFrontCover'), d: T('lsAlways'), on: true, fixed: T('lsEveryFront'), th: thCover('front', cv.front, T), extra: tone('front') });
  if (show.includes('back') && has.cover) co.push({ k: 'back', l: T('backCover'), d: T('lsAlways'), on: true, fixed: T('lsEveryBack'), th: thCover('back', cv.back, T), extra: tone('back') });
  if (!epub && kid && has.cover) co.push({ k: 'name', l: T('lsName'), d: T('lsNameD'), on: !!cv.name, th: thCover('name', '', T), patch: { covers: { name: !cv.name } } });
  if (!epub) co.push({ k: 'belongs', l: T('lsBelongs'), d: T('lsBelongsD'), on: op, th: thCover('belongs', '', T), ...(booklet ? { fixed: T('lsBookletHas') } : { patch: { opening: op ? [] : ['belongs'] } }) });
  if (!epub) co.push({ k: 'end', l: T('lsEnd'), d: T('lsEndD'), on: cl, th: thCover('end', '', T), ...(booklet ? { fixed: T('lsBookletHas') } : { patch: { closing: cl ? [] : ['end'] } }) });
  const sum = co.filter(x => x.on).map(x => x.k === 'front' || x.k === 'back' ? T(`ls${x.k === 'front' ? 'Front' : 'Back'}${cv[x.k] === 'line' ? 'Line' : 'Colour'}`) : x.l);
  if (co.length) c2.push(dd(ui, 'ls-covers', T('lsCovers'), co, '', { multi: true, summary: sum.join(' · ') }));
  if (!epub && kid && has.cover && cv.name) c2.push(sfield(T('lsKid'), `<input class="box" id="ls-kid" maxlength="40" value="${esc(kid.name || '')}" placeholder="${esc(T('lsKidPh'))}" aria-label="${esc(T('lsKid'))}">`));

  // Column 3, Words: Languages · Text size · Fonts & colours.
  const max = MAXLANG[tplId];
  c3.push(sfield(T('languages'), `<span class="lchips">${langs.map(l => { const sel = on.includes(l.code);
    return `<button class="tchip" aria-pressed="${sel}" data-act="lay-lang" data-code="${esc(l.code)}" ${!sel && max && n >= max ? `disabled title="${esc(T('upToN', { n: max }))}"` : ''}>${sel ? '✓ ' : ''}${esc(l.label)}</button>`; }).join('')}</span>`));
  if (show.includes('body_pt') && !epub) {
    const body = st.body_pt || o.bodyPt || 14, sizes = [8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 20, 22, 24];
    if (!sizes.includes(body)) sizes.push(body);
    c3.push(sfield(T('textSize'), `<select class="box narrow" data-ls-set="body_pt" aria-label="${esc(T('textSize'))}">${sizes.sort((a, b) => a - b).map(x => `<option value="${x}" ${x === body ? 'selected' : ''}>${x} pt</option>`).join('')}</select>`));
  }
  if (!epub) c3.push(fontsColours(o, st));

  const cols = [['lsPages', c1], ['lsPicCovers', c2], ['lsWords', c3]].filter(([, c]) => c.length);
  return `<div class="setpanel"><div class="sethead"><div class="seth">${esc(T('layoutSettings'))}</div>${o.head || ''}</div>
    <div class="setcols">${cols.map(([h, c]) => `<div class="setcol"><div class="setcolh">${esc(T(h))}</div>${c.join('')}</div>`).join('')}</div></div>`;
}

// Fonts & colours: one font for the book's Latin-letter words, and the colours of its titles, story words and small
// details. The template's own, a set from eBooks' gallery, or her own.
function fontsColours(o, st) {
  const { tpl, look = {}, base, ui, T } = o, opts = OPTS;
  const fv = (x, k) => k === 'font' && x[k] === 'book' ? '' : (x[k] || '');
  const tt = (tpl.settings || {}).theme || {};
  const own0 = { font: fv(tt, 'font'), title: tt.title || base.title, body: tt.body || base.body, accent: tt.accent || base.label };
  const th = { ...own0, ...(st.theme || {}), font: fv(st.theme || {}, 'font') };
  const same = s => ['font', 'title', 'body', 'accent'].every(k => fv(s, k) === fv(th, k));
  const cur = !look.theme ? '' : (opts.font_sets.find(same) || {}).id || 'own';
  const list = [{ k: '', l: T('lsTplOwn'), d: T('lsTplOwnD'), th: thFonts(own0), patch: { theme: null } }]
    .concat(opts.font_sets.map(s => ({ k: s.id, l: s.name, d: s.for, th: thFonts({ ...s, font: fv(s, 'font') }), patch: { theme: { font: s.font, title: s.title, body: s.body, accent: s.accent } } })))
    .concat([{ k: 'own', l: T('lsYourOwn'), d: T('lsYourOwnD'), th: thFonts(th), act: 'ls-own' }]);
  const own = cur === 'own' || ui.fcOwn;
  const col = (k, l, where) => `<label class="tgcol fccol"><input type="color" data-ls-theme="${k}" value="#${esc(th[k] || '3A3530')}" aria-label="${esc(T('lsColourOf', { part: T(l) }))}"><span class="tiny"><b>${esc(T(l))}</b> <span class="muted">${esc(T(where))}</span></span></label>`;
  const fonts = opts.part_fonts.map(f => ({ k: f.id, l: T('lsFont_' + (f.id || 'book')), th: thFonts({ ...th, font: f.id }), patch: { theme: { ...th, font: f.id || 'book' } } }));
  const after = own ? `<div class="fcown">${dd(ui, 'ls-font', T('lsFont'), fonts, th.font || '', { noDesc: true })}
      ${col('title', 'lsTitles', 'lsTitlesW')}${col('body', 'lsStory', 'lsStoryW')}${col('accent', 'lsDetails', 'lsDetailsW')}</div>` : '';
  return dd(ui, 'ls-fc', T('lsFonts'), list, cur, { grid: true, after });
}

// The pictures a book has, for the Pictures & covers column (names from template-book.js artPaths).
export function hasPictures(names) {
  const any = re => names.some(n => re.test(n));
  return { main: any(/^spread-/), colouring: any(/^lineart\/spread-/), small: any(/^vignette-/), cover: any(/^(lineart\/)?(cover|back-cover)$/),
    lineCover: any(/^lineart\/(cover|back-cover)$/) && any(/^(cover|back-cover)$/) };
}
