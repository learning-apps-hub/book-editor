// A book laid out from one of eBooks' templates (B10 slice 3): Book Editor's book and story turned into the book model
// templates.js works on, the text boxes measured in the browser (eBooks measures them in Chromium), the pictures
// prepared on a canvas as eBooks prepares them with PIL, and the pages' markup. The result has the shape
// Layout.buildLayout returns, so the Layout preview and pdf.js take it as they take the other targets.
import * as Tpl from './templates.js';
import { scriptFor, bookletSides, mergePatch } from './layout.js';

const KIT = new URL('./kit/', import.meta.url);
let kitLoad = null, kitNow = null;
// eBooks' base look and its templates (site/kit, written by tools/sync_kit.sh). Loaded once.
export function loadKit() {
  return kitLoad ||= Promise.all(['base-look.json', 'templates.json'].map(f => fetch(new URL(f, KIT))
    .then(r => { if (!r.ok) throw new Error(`kit/${f} ${r.status}`); return r.json(); })))
    .then(([base, t]) => (kitNow = { base, templates: (t.templates || []).filter(x => x && /^[a-z0-9-]+$/.test(x.id || '')) }))
    .catch(e => { kitLoad = null; throw e; });
}
/** The kit once loaded, else null (render code reads it without waiting). */
export const kit = () => kitNow;
export const template = id => (kitNow?.templates || []).find(x => x.id === id) || null;
// The target key of a template in the Layout tab's Export-to menu.
export const TARGET = /^tpl:([a-z0-9-]+)$/;
export const targetOf = id => `tpl:${id}`;
export const idOf = target => (String(target || '').match(TARGET) || [])[1] || null;

// The languages a template starts with, as eBooks starts it (engine.py export settings): its own `languages` that the
// book has, else the book's first `first_languages`, else all of them.
export function startLanguages(id, codes) {
  const st = template(id)?.settings || {};
  const own = (st.languages || []).filter(c => codes.includes(c));
  if (own.length) return own;
  return st.first_languages > 0 ? codes.slice(0, st.first_languages) : [...codes];
}

const pad2 = n => String(n).padStart(2, '0');
const MM = 25.4 / 96;
const PLACEHOLDER = '#ECE0D6';                    // eBooks' plain paper-tone stand-in for a missing picture (236, 224, 214)

// Logical picture names (templates.js) → this book's picture paths.
export function artPaths(book, story) {
  const p = book.pictures || {}, out = {};
  const put = (name, path) => { if (typeof path === 'string' && path) out[name] = path; };
  put('cover', p.covers?.front); put('back-cover', p.covers?.back);
  put('lineart/cover', p.lineart?.front); put('lineart/back-cover', p.lineart?.back);
  for (const s of story) {
    const n = String(s.number), nn = pad2(s.number);
    put(`spread-${nn}`, p.colour?.[n]); put(`lineart/spread-${nn}`, p.colouring?.[n]); put(`vignette-${nn}`, p.small?.[n]);
  }
  return out;
}

const decode = src => new Promise(ok => {
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => ok(img.naturalWidth ? img : null);
  img.onerror = () => ok(null);
  img.src = src;
});

// ---- pictures: eBooks' _prep with a canvas (crop_to, fit_into, ink, greyscale, placeholder) ----
const cache = { book: '', map: new Map() };
function canvas(w, h) { return Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) }); }
const toUrl = (c, type) => new Promise(ok => c.toBlob(b => { c.width = c.height = 0; ok(URL.createObjectURL(b)); }, type, 0.9));

// mode: 'crop' (centre-cut to ratio), 'fit' (whole, centred on paper of ratio), 'whole', 'ink' (darkness → alpha).
async function prepare(img, { mode, ratio, grey, paper }) {
  const w = img.naturalWidth, h = img.naturalHeight;
  if (mode === 'ink') {
    const k = Math.min(1, 1200 / Math.max(w, h)), c = canvas(w * k, h * k), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height), px = d.data;
    for (let i = 0; i < px.length; i += 4) {
      const lum = Math.round((px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000);   // PIL's convert('L')
      px[i + 3] = Math.round((255 - lum) * px[i + 3] / 255); px[i] = 20; px[i + 1] = 18; px[i + 2] = 16;
    }
    g.putImageData(d, 0, 0);
    return toUrl(c, 'image/png');
  }
  let sx = 0, sy = 0, sw = w, sh = h, cw = w, ch = h, dx = 0, dy = 0;
  if (mode === 'crop') {
    if (w / h > ratio) { sw = Math.round(h * ratio); sx = Math.floor((w - sw) / 2); } else { sh = Math.round(w / ratio); sy = Math.floor((h - sh) / 2); }
    cw = sw; ch = sh;
  } else if (mode === 'fit') {
    [cw, ch] = w / h < ratio ? [Math.round(h * ratio), h] : [w, Math.round(w / ratio)];
    dx = Math.floor((cw - w) / 2); dy = Math.floor((ch - h) / 2);
  }
  const k = Math.min(1, 2400 / cw), c = canvas(cw * k, ch * k), g = c.getContext('2d', { willReadFrequently: grey });
  g.fillStyle = paper; g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, sx, sy, sw, sh, dx * k, dy * k, sw * k, sh * k);
  if (grey) {                                  // PIL's convert('L') by hand (ctx.filter is missing in older iPad Safari)
    const d = g.getImageData(0, 0, c.width, c.height), px = d.data;
    for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = Math.round((px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000);
    g.putImageData(d, 0, 0);
  }
  return toUrl(c, 'image/jpeg');
}
async function placeholder(ratio) {
  const c = canvas(1200, 1200 / ratio), g = c.getContext('2d');
  g.fillStyle = PLACEHOLDER; g.fillRect(0, 0, c.width, c.height);
  return toUrl(c, 'image/jpeg');
}
async function prepared(bookKey, key, make) {
  if (cache.book !== bookKey) { for (const u of cache.map.values()) u.then(x => URL.revokeObjectURL(x)).catch(() => {}); cache.book = bookKey; cache.map = new Map(); }
  if (!cache.map.has(key)) cache.map.set(key, make().catch(e => { cache.map.delete(key); throw e; }));
  return cache.map.get(key);
}

// ---- the text boxes' words, measured as eBooks' MEASURE does ----
async function measure(s, book, list, css) {
  const todo = Tpl.toMeasure(s, list);
  if (!todo.length) return [];
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:-20000px;top:0;pointer-events:none;contain:layout style';
  const root = host.attachShadow({ mode: 'open' });
  const spreads = new Set(todo.map(x => x.spread));
  root.innerHTML = `<style>${css}</style>` + list.filter(p => p.kind === 'text' && spreads.has(p.spread))
    .map(p => Tpl.pageMarkup(s, book, p, () => '')).join('');
  document.body.appendChild(host);
  try {
    await document.fonts.ready;
    return [...root.querySelectorAll('.body')].map(el => ({ spread: +el.closest('.pg').dataset.spread, lang: el.dataset.lang,
      need_mm: Math.round(el.querySelector('.flow').getBoundingClientRect().height * MM * 10) / 10 }));
  } finally { host.remove(); }
}

// The stylesheet for this site: fonts come from fonts.css (the files pdf.js embeds), so the kit's @font-face rules go;
// ligatures off so pdf.js reads one box per character, as on Book Editor's own pages.
export const siteCss = css => css.split('\n').filter(l => !l.startsWith('@font-face')).join('\n')
  + '\n.pg{font-variant-ligatures:none;font-kerning:normal;box-sizing:border-box}';

// The template part fonts (fonts.css; pdf.js PART_FONT_FILES: keep the two lists alike), loaded when the stylesheet uses them.
export const PART_FAMILIES = ['PartNunito', 'PartAndika'];
const FONT_PROBE = { latin: ['BookLatin', 'Hg'], han: ['BookHan', '狐'], kana: ['BookKana', 'の'], hangul: ['BookHangul', '이'] };

/**
 * The book laid out from template `templateId` in `languages` (codes, in order).
 * look: her changes over the template's settings (eBooks' keys), or null.
 * story: [{number, title: {code}, text: {code}}]; urls: picture path → URL; languageMeta: code → label.
 * Returns {widthMm, heightMm, sheet, pages: [{kind, spread, no, html, languages?}], sheets, css, missingTitles, missing, misfit}.
 */
export async function buildTemplate({ book, story, languages, templateId, look = null, urls = {}, languageMeta = {}, bookKey = '', childName = '' }) {
  const { base } = await loadKit();
  const tpl = template(templateId);
  if (!tpl) throw new Tpl.TemplateError(`No template ${templateId}`);
  const langs = languages.map(code => ({ code, label: languageMeta[code] || code, script: scriptFor(code) }));
  // The pictures this book has, at their real sizes.
  const paths = artPaths(book, story), imgs = {}, art = {};
  await Promise.all(Object.entries(paths).map(async ([name, path]) => {
    const img = await decode(urls[path] || path);
    if (img) { imgs[name] = img; art[name] = [img.naturalWidth, img.naturalHeight]; }
  }));
  const model = { spreads: story.map(s => ({ number: s.number, title: s.title || {}, text: s.text || {} })),
    title: Object.fromEntries(langs.map(l => [l.code, book.titles?.[l.code] || ''])), art, childName: String(childName || '').trim().slice(0, 40) };
  // Her changes in the Layout settings (layout-settings.js) over the template's own settings; a null takes one away.
  const s = Tpl.look(Tpl.seriesLook(base, langs), { settings: look ? mergePatch(tpl.settings, look) : tpl.settings }, Tpl.artRatio(model));
  // "Made especially for <name>": only with a name she typed (the Book layout and her own, Owner 4 Dec); never "[Name]".
  s.covers.name = s.covers.name === true && !!model.childName;
  const { pages: list, missing, misfit } = Tpl.pages(s, model);
  const css = siteCss(Tpl.css(s, () => ''));

  // Fonts first: the measured words must be in the very fonts pdf.js embeds.
  const scripts = new Set(['latin', ...langs.map(l => l.script).filter(x => x in FONT_PROBE)]);
  const probes = [...[...scripts].map(sc => FONT_PROBE[sc]), ...PART_FAMILIES.filter(f => css.includes(f)).map(f => [f, 'Hg'])];
  await Promise.all(probes.map(([fam, text]) => document.fonts.load(`16px ${fam}`, text).catch(() => [])));
  Tpl.placeVignettes(s, list, await measure(s, model, list, css));

  // Each picture as eBooks prints it.
  const W = s.page.width_mm, H = s.page.height_mm, fr = s.template.left_page.frame_mm, paper = '#' + s.colours.paper;
  const off = new Set(misfit.map(x => x.name));
  const plan = {};                                          // logical name in the markup → how to prepare it
  const add = (name, src, how) => { if (name && !(name in plan)) plan[name] = { src, ...how }; };
  const pick = (...names) => names.find(n => n in art) || null;
  for (const p of list) {
    if (p.kind === 'cover') add(p.art, pick(s.covers.front === 'line' ? 'lineart/cover' : 'cover'), { kind: 'cover', ratio: W / H, grey: s.covers.front === 'line' });
    else if (p.kind === 'back') {
      const src = pick(s.covers.back === 'line' ? 'lineart/back-cover' : 'back-cover');
      add(p.art, src, { kind: 'back', ratio: W / H, grey: s.covers.back === 'line', whole: !p.full });
    } else {
      if (p.art) {
        const nn = pad2(p.spread);
        const src = s.pictures.main === 'colouring' ? pick(`lineart/spread-${nn}`) : pick(`spread-${nn}`, `main-${nn}`);
        add(p.art, src, { kind: 'main', ratio: fr.w / fr.h, grey: s.pictures.main === 'colouring' });
      }
      if (p.vignette) add(p.vignette, p.vignette in art ? p.vignette : null, { kind: 'vignette' });
    }
  }
  const inkOn = !!s.template.right_page.vignette_ink;
  const done = {};
  await Promise.all(Object.entries(plan).map(async ([name, x]) => {
    if (!x.src) { done[name] = await prepared(bookKey, `ph|${x.ratio.toFixed(4)}`, () => placeholder(x.ratio)); return; }
    const mode = x.kind === 'vignette' ? (inkOn ? 'ink' : null) : x.whole ? 'whole' : off.has(name) ? 'fit' : 'crop';
    if (!mode) { done[name] = imgs[x.src].src; return; }                  // a small picture kept as it is (PNG, alpha)
    const key = [paths[x.src], mode, mode === 'ink' || mode === 'whole' ? '' : x.ratio.toFixed(4), x.grey ? 'g' : '', mode === 'fit' ? paper : ''].join('|');
    done[name] = await prepared(bookKey, key, () => prepare(imgs[x.src], { mode, ratio: x.ratio, grey: x.grey, paper }));
  }));
  const imgUrl = name => done[name] || '';

  const out = list.map(p => ({ kind: p.kind, spread: p.spread ?? 0, no: p.no, html: Tpl.pageMarkup(s, model, p, imgUrl),
    ...(p.langs ? { languages: p.langs.map(k => s.languages[k].code) } : {}) }));
  const missingTitles = story.map(x => ({ spread: x.number, languages: languages.filter(c => !String(x.title?.[c] || '').trim()) }))
    .filter(x => x.languages.length);
  return { widthMm: W, heightMm: H, sheet: s.sheet || null, pages: out, sheets: s.arrangement === 'booklet' ? bookletSides(out.length) : null,
    css, missingTitles, missing, misfit, template: tpl.id };
}
