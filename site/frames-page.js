// Frames layouts: the page rules of eBooks' frames.py (v2.48.0), in the browser.
// eBooks' kit (site/kit/: frames.js editor, frames.css, frames_fit.js, frames_cases.json, template-own.json) is
// copied verbatim by tools/sync_kit.sh and never edited here. frames.py is Python, so its rules live in this port;
// tests/frames.test.mjs runs the same inputs through both (tests/fixtures/frames-parity.json, made by
// tools/make_frames_fixture.py from eBooks' frames.py) so a page prints the same in both apps.
// Numbers round as Python rounds (half to even, on the exact value), and `:g` mm strings are Python's.

export const VERSION = 1;
export const KINDS = ['photo', 'text'];
export const ROLES = ['cover', 'inside', 'back'];
export const FITS = ['cover', 'contain'];
export const STYLES = ['title', 'body'];
export const ALIGNS = ['left', 'center', 'right'];
export const ZOOM = [1, 4];
export const TEXT_MAX = 4000;
export const STEP_MM = 0.5;
export const PAGES_MAX = 120;
export const ON_PHOTO = 0.5;

export class FramesError extends Error {}

const clone = o => o === undefined ? o : JSON.parse(JSON.stringify(o));
const isNum = v => typeof v === 'number' && !Number.isNaN(v);

// ---------- Python's numbers ----------
// The exact decimal digits of a double (toFixed is exact up to 100 places; frames' numbers are mm and px).
function digits(x) {
  const s = Math.abs(x).toFixed(100);
  const [i, f] = s.split('.');
  return { i, f };
}

// round(x, n) as Python does it: the exact value, ties to even. n >= 0.
export function pyRound(x, n = 0) {
  if (!Number.isFinite(x)) return x;
  const neg = x < 0 || Object.is(x, -0);
  const { i, f } = digits(x);
  const keep = f.slice(0, n), next = f[n] || '0', rest = f.slice(n + 1);
  let up = next > '5' || (next === '5' && /[1-9]/.test(rest));
  if (next === '5' && !/[1-9]/.test(rest)) {
    const last = n ? keep[n - 1] : i[i.length - 1];
    up = (+last) % 2 === 1;
  }
  let v = Number(`${i}.${keep || '0'}`);
  if (up) v = Number((BigInt(i + keep) + 1n).toString()) / 10 ** n;
  return neg ? -v : v;
}

// round(v) with no places is an int in Python: never -0.
export const half = v => (pyRound(+v / STEP_MM) + 0) * STEP_MM;

// f'{v:g}': 6 significant digits, trailing zeros dropped, exponent form outside 1e-4..1e6.
export function gfmt(v) {
  if (v === 0) return Object.is(v, -0) ? '-0' : '0';
  if (!Number.isFinite(v)) return Number.isNaN(v) ? 'nan' : v > 0 ? 'inf' : '-inf';
  const P = 6, neg = v < 0, a = Math.abs(v);
  let exp = Math.floor(Math.log10(a));
  // The exponent after rounding to P significant digits.
  let r = pyRound(a / 10 ** exp * 10 ** (P - 1));
  if (r >= 10 ** P) exp += 1;
  if (exp < -4 || exp >= P) {
    let m = pyRound(a / 10 ** exp, P - 1);
    if (m >= 10) { m /= 10; exp += 1; }
    let ms = m.toFixed(P - 1).replace(/\.?0+$/, '');
    return `${neg ? '-' : ''}${ms}e${exp < 0 ? '-' : '+'}${String(Math.abs(exp)).padStart(2, '0')}`;
  }
  const places = Math.max(0, P - 1 - exp);
  const s = pyRound(a, places).toFixed(places).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
  return (neg ? '-' : '') + s;
}

const mm = v => `${gfmt(v)}mm`;

// html.escape(t, quote=True)
export const escape = t => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#x27;' }[c]));

function num(v, what) {
  if (!isNum(v)) throw new FramesError(`${what}: not a number`);
  return v;
}

// ---------- the spec ----------
let BUILT_IN = null;
// The built-in spec comes from eBooks' template (kit/template-own.json): settings.frames.
export function setBuiltIn(template) { BUILT_IN = clone(template?.settings?.frames ?? template); }
export function builtIn() {
  if (!BUILT_IN) throw new FramesError('Frames: the kit is not loaded');
  return BUILT_IN;
}

export function spec(settings) {
  const own = settings && typeof settings === 'object' && !Array.isArray(settings) ? settings.frames : null;
  const base = builtIn(), out = clone(base);
  if (own && typeof own === 'object' && !Array.isArray(own)) {
    for (const [k, v] of Object.entries(own)) {
      if (k === 'limits' && v && typeof v === 'object' && !Array.isArray(v)) out.limits = { ...out.limits, ...v };
      else if (k in base) out[k] = clone(v);
    }
  }
  return out;
}

export function checkSpec(fr) {
  if (!fr || typeof fr !== 'object' || Array.isArray(fr)) throw new FramesError('Frames: bad settings');
  const base = builtIn();
  const bad = Object.keys(fr).filter(k => !(k in base)).sort();
  if (bad.length) throw new FramesError(`Frames: unknown setting ${bad.join(', ')}`);
  const out = { ...fr, version: VERSION };
  for (const [k, hi] of [['margin_mm', 40], ['bleed_mm', 10]]) {
    if (k in out) { const v = num(out[k], 'Frames'); if (!(v >= 0 && v <= hi)) throw new FramesError(`Frames: ${k} is 0 to ${hi} mm`); }
  }
  if ('designs' in out) {
    if (!Array.isArray(out.designs) || !out.designs.length || out.designs.length > 40) throw new FramesError('Frames: 1 to 40 designs');
    const ids = new Set();
    for (const d of out.designs) {
      if (!d || typeof d !== 'object' || !/^[a-z0-9-]{1,40}$/.test(String(d.id || '')) || ids.has(d.id)
          || !ROLES.includes(d.role) || !Array.isArray(d.frames)) throw new FramesError('Frames: a design needs an id, a role and frames');
      ids.add(d.id);
      for (const f of d.frames) {
        if (!f || typeof f !== 'object' || !KINDS.includes(f.kind)) throw new FramesError('Frames: a design frame is a picture or a text box');
        for (const k of ['x', 'y', 'w', 'h']) {
          const v = num(f[k], 'Frames');
          if (!(v >= 0 && v <= 1)) throw new FramesError('Frames: a design frame is a share of the page (0 to 1)');
        }
      }
    }
  }
  return out;
}

export const designs = (sp, role = null) => sp.designs.filter(d => role === null || d.role === role);

export function design(sp, did, role = 'inside') {
  return sp.designs.find(d => d.id === did) || designs(sp, role)[0] || sp.designs[0];
}

// ---------- frames in mm ----------
export function clamp(f, W, H, sp) {
  const lim = sp.limits, m = sp.margin_mm, b = sp.bleed_mm;
  const [loX, loY, hiX, hiY] = f.kind === 'photo' ? [-b, -b, W + b, H + b] : [m, m, W - m, H - m];
  const mn = lim.min_mm;
  const w = Math.min(Math.max(half(f.w), mn), hiX - loX);
  const h = Math.min(Math.max(half(f.h), mn), hiY - loY);
  const x = Math.min(Math.max(half(f.x), loX), hiX - w);
  const y = Math.min(Math.max(half(f.y), loY), hiY - h);
  return { ...f, x: half(x), y: half(y), w: half(w), h: half(h) };
}

export function fromDesign(d, W, H, sp) {
  return d.frames.map((f, i) => {
    const fr = { id: `f${i + 1}`, kind: f.kind, x: f.x * W, y: f.y * H, w: f.w * W, h: f.h * H, z: i };
    if (f.kind === 'photo') Object.assign(fr, { art: '', photo: '', fit: 'cover', crop: { cx: 0.5, cy: 0.5, zoom: 1 } });
    else Object.assign(fr, { from: null, text: {}, style: f.style ?? 'body', align: f.align ?? 'center', colour: '' });
    return clamp(fr, W, H, sp);
  });
}

const pad2 = n => String(n).padStart(2, '0');

export function newPage(sp, did, W, H, role = 'inside', spread = null, art = '', words = null, pid = null) {
  const d = design(sp, did, role);
  const frames = fromDesign(d, W, H, sp);
  const pic = frames.find(f => f.kind === 'photo'), box = frames.find(f => f.kind === 'text');
  if (pic && art) pic.art = art;
  if (box && words !== null && words !== undefined) box.from = words;
  const page = { id: pid || `pg-${role}` + (spread !== null && spread !== undefined ? `-${spread}` : ''), role,
    design: d.id, background: '', frames };
  if (spread !== null && spread !== undefined) page.spread = spread;
  return page;
}

const firstOf = sp => ({ ...builtIn().first, ...(sp.first || {}) });

export function firstPages(sp, spreads, W, H, hasBack = true) {
  const first = firstOf(sp);
  let inside = first.inside.filter(x => designs(sp, 'inside').some(d => d.id === x));
  if (!inside.length) inside = designs(sp, 'inside').map(d => d.id).slice(0, 1);
  const pages = [newPage(sp, first.cover, W, H, 'cover', null, 'cover', 'cover-title', 'pg-cover')];
  spreads.forEach((n, i) => pages.push(newPage(sp, inside[i % inside.length], W, H, 'inside', n,
    `spread-${pad2(n)}`, { spread: n }, `pg-s${n}`)));
  if (hasBack) pages.push(newPage(sp, first.back, W, H, 'back', null, 'back', null, 'pg-back'));
  else pages.push(newPage(sp, first.back_empty ?? 'back', W, H, 'back', null, '', null, 'pg-back'));
  return pages;
}

export function complete(pages, spreads, sp, W, H, hidden = []) {
  pages = (pages || []).filter(p => p && typeof p === 'object' && !Array.isArray(p));
  const have = new Set(pages.filter(p => p.role === 'inside').map(p => p.spread));
  const hid = new Set(hidden || []);
  if (!pages.some(p => p.role === 'cover')) pages.unshift(firstPages(sp, [], W, H)[0]);
  if (!pages.some(p => p.role === 'back')) pages.push(firstPages(sp, [], W, H, false).at(-1));
  const at = pages.findIndex(p => p.role === 'back');
  const first = firstOf(sp);
  const inside = first.inside.length ? first.inside : ['photo-text'];
  const add = spreads.filter(n => !have.has(n) && !hid.has(n));
  add.forEach((n, i) => pages.splice(at + i, 0, newPage(sp, inside[(have.size + i) % inside.length], W, H, 'inside', n,
    `spread-${pad2(n)}`, { spread: n }, `pg-s${n}`)));
  return pages;
}

export function scale(pages, W0, H0, W1, H1, sp) {
  const kx = W1 / W0, ky = H1 / H0, out = clone(pages);
  for (const p of out) p.frames = (p.frames || []).map(f => clamp({ ...f, x: f.x * kx, w: f.w * kx, y: f.y * ky, h: f.h * ky }, W1, H1, sp));
  return out;
}

export function checkSize(W, H, sp) {
  const [lo, hi] = sp.limits.page_mm;
  for (const v of [W, H]) { const n = num(v, 'Page size'); if (!(n >= lo && n <= hi)) throw new FramesError(`A page is ${lo} to ${hi} mm wide and high`); }
  return [half(W), half(H)];
}

const isInt = v => typeof v === 'number' && Number.isInteger(v);
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

export function checkPages(pages, sp, W, H) {
  [W, H] = checkSize(W, H, sp);
  if (!Array.isArray(pages) || !pages.length || pages.length > PAGES_MAX) throw new FramesError(`A book has 1 to ${PAGES_MAX} pages`);
  const lim = sp.limits, out = [], ids = new Set();
  for (const p of pages) {
    if (!isObj(p) || !Array.isArray(p.frames)) throw new FramesError('A page needs its frames');
    const pid = String(p.id || '');
    if (!/^pg-[a-z0-9-]{1,40}$/.test(pid) || ids.has(pid)) throw new FramesError('A page needs its own id');
    ids.add(pid);
    const role = p.role ?? 'inside';
    if (!ROLES.includes(role)) throw new FramesError('A page is the cover, an inside page or the back');
    const bg = String(p.background || '');
    if (bg && !/^#[0-9A-Fa-f]{6}$/.test(bg)) throw new FramesError('A background colour is like #FFFAF2');
    const q = { id: pid, role, design: String(p.design || '').slice(0, 40), background: bg, frames: [] };
    if (p.spread !== null && p.spread !== undefined) {
      if (!isInt(p.spread) || p.spread < 0) throw new FramesError('No such spread');
      q.spread = p.spread;
    }
    const count = { photo: 0, text: 0 }, fids = new Set();
    for (const f of p.frames) {
      if (!isObj(f) || !KINDS.includes(f.kind)) throw new FramesError('A frame is a picture frame or a text box');
      const fid = String(f.id || '');
      if (!/^f[a-z0-9-]{1,20}$/.test(fid) || fids.has(fid)) throw new FramesError('A frame needs its own id');
      fids.add(fid);
      count[f.kind] += 1;
      const fr = { id: fid, kind: f.kind, x: num(f.x, 'A frame'), y: num(f.y, 'A frame'), w: num(f.w, 'A frame'),
        h: num(f.h, 'A frame'), z: Math.trunc(num(f.z ?? 0, 'A frame')) };
      if (f.kind === 'photo') {
        const art = String(f.art || ''), photo = String(f.photo || '');
        if (art && !/^(?:cover|back|spread-\d{2,3})$/.test(art)) throw new FramesError('No such book picture');
        if (photo && !/^[a-z0-9-]{1,60}\.(?:jpg|png)$/.test(photo)) throw new FramesError('No such picture file');
        const fit = f.fit ?? 'cover';
        if (!FITS.includes(fit)) throw new FramesError('A picture fills its frame or fits in it');
        const c = f.crop || {};
        if (!isObj(c)) throw new FramesError('Crop: bad settings');
        const crop = { cx: Math.min(1, Math.max(0, num(c.cx ?? 0.5, 'Crop'))), cy: Math.min(1, Math.max(0, num(c.cy ?? 0.5, 'Crop'))),
          zoom: num(c.zoom ?? 1, 'Crop') };
        if (!(crop.zoom >= ZOOM[0] && crop.zoom <= ZOOM[1])) throw new FramesError(`Zoom is ${ZOOM[0]} to ${ZOOM[1]}`);
        Object.assign(fr, { art, photo, fit, crop });
      } else {
        const src = f.from;
        const okSrc = src === null || src === undefined || src === '' || src === 'cover-title'
          || (isObj(src) && Object.keys(src).length === 1 && 'spread' in src && isInt(src.spread) && src.spread >= 0);
        if (!okSrc) throw new FramesError('No such story words');
        const text = f.text || {};
        if (!isObj(text) || Object.entries(text).some(([k, v]) => !/^[a-z]{2,3}$/.test(k) || typeof v !== 'string')) throw new FramesError('Bad words');
        if (Object.values(text).some(v => [...v].length > TEXT_MAX)) throw new FramesError(`A text box takes ${TEXT_MAX.toLocaleString('en')} characters per language`);
        const colour = String(f.colour || '');
        if (colour && !/^#[0-9A-Fa-f]{6}$/.test(colour)) throw new FramesError('A colour is like #B03020');
        if (!STYLES.includes(f.style ?? 'body') || !ALIGNS.includes(f.align ?? 'center')) throw new FramesError('A text box is a title or text, aligned left, centre or right');
        Object.assign(fr, { from: src || null, text: Object.fromEntries(Object.entries(text).map(([k, v]) => [k, v.replaceAll('\r\n', '\n')])),
          style: f.style ?? 'body', align: f.align ?? 'center', colour });
      }
      q.frames.push(clamp(fr, W, H, sp));
    }
    if (count.photo > lim.photo) throw new FramesError(`A page holds at most ${lim.photo} picture frames`);
    if (count.text > lim.text) throw new FramesError(`A page holds at most ${lim.text} text boxes`);
    out.push(q);
  }
  if (out.filter(p => p.role === 'cover').length !== 1 || out.filter(p => p.role === 'back').length !== 1) throw new FramesError('A book has one front cover and one back cover');
  if (out[0].role !== 'cover' || out.at(-1).role !== 'back') throw new FramesError('The front cover comes first and the back cover last');
  return out;
}

export function empty(pages) {
  const out = clone(pages);
  for (const p of out) for (const f of p.frames) {
    if (f.kind === 'photo') Object.assign(f, { art: '', photo: '' });
    else Object.assign(f, { from: null, text: {} });
  }
  return out;
}

// ---------- drawing ----------
export function cropBox(w, h, iw, ih, fit = 'cover', crop = null) {
  const c = crop || {};
  if (fit === 'contain') {
    const s = Math.min(w / iw, h / ih);
    return [pyRound((w - iw * s) / 2, 3), pyRound((h - ih * s) / 2, 3), pyRound(iw * s, 3), pyRound(ih * s, 3)];
  }
  const zoom = Math.min(ZOOM[1], Math.max(ZOOM[0], +(c.zoom ?? 1)));
  const s = Math.max(w / iw, h / ih) * zoom;
  const pw = iw * s, ph = ih * s;
  const left = Math.min(Math.max(w / 2 - +(c.cx ?? 0.5) * pw, w - pw), 0);
  const top = Math.min(Math.max(h / 2 - +(c.cy ?? 0.5) * ph, h - ph), 0);
  return [pyRound(left, 3), pyRound(top, 3), pyRound(pw, 3), pyRound(ph, 3)];
}

export function overlap(a, b) {
  const x = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const y = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return a.w && a.h ? x * y / (a.w * a.h) : 0;
}

// One frames page as markup (the same nodes print and are edited). ctx: langs [{code, script}], sizes {title, body}
// in pt, colours {title, body} hex without '#', lineHeight(lang), picture(frame) -> [url, iw, ih] or null,
// words(frame, code) -> [title, text].
export function pageHtml(page, ctx) {
  const e = escape;
  const bg = page.background || '';
  const style = bg ? ` style="background:${bg}"` : '';
  const spread = 'spread' in page ? page.spread : page.role === 'cover' ? 0 : page.role === 'back' ? -1 : 0;
  const out = [`<div class="pg frames" data-page="${e(page.id)}" data-role="${page.role ?? 'inside'}" data-spread="${spread}"${style}>`];
  const shown = [];
  const frames = [...page.frames].sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
  for (const f of frames) {
    const pos = `left:${mm(f.x)};top:${mm(f.y)};width:${mm(f.w)};height:${mm(f.h)};z-index:${f.z ?? 0}`;
    if (f.kind === 'photo') {
      const pic = ctx.picture(f);
      if (!pic) { out.push(`<div class="fr photo empty" data-fr="${e(f.id)}" style="${pos}"></div>`); continue; }
      const [url, iw, ih] = pic;
      const [l, t, w, h] = cropBox(f.w, f.h, iw, ih, f.fit ?? 'cover', f.crop);
      shown.push(f);
      out.push(`<div class="fr photo ${f.fit ?? 'cover'}" data-fr="${e(f.id)}" style="${pos}">`
        + `<img src="${e(url)}" alt="" data-iw="${iw}" data-ih="${ih}" `
        + `style="left:${mm(l)};top:${mm(t)};width:${mm(w)};height:${mm(h)}"/></div>`);
      continue;
    }
    const on = shown.some(p => overlap(f, p) > ON_PHOTO);
    const align = f.align ?? 'center';
    const colour = f.colour || '';
    const pt = ctx.sizes[f.style === 'title' ? 'title' : 'body'];
    const rows = [];
    for (const l of ctx.langs) {
      const [title, text] = ctx.words(f, l.code);
      if (!(title || text)) continue;
      const lh = ctx.lineHeight(l);
      let inner = '';
      if (title) {
        const tpt = pyRound(Math.max(pt, ctx.sizes.title * 0.75), 1);
        inner += `<p class="ti" style="font-size:calc(var(--k, 1) * ${tpt}pt);color:${colour || '#' + ctx.colours.title}">${e(title)}</p>`;
      }
      inner += text ? text.split('\n').map(x => `<p>${e(x)}</p>`).join('') : '';
      rows.push(`<div class="lg ${l.script}" lang="${l.code}" style="font-size:calc(var(--k, 1) * ${pt}pt);line-height:${lh}">${inner}</div>`);
    }
    const col = colour || '#' + ctx.colours[f.style === 'title' ? 'title' : 'body'];
    out.push(`<div class="fr text${on ? ' on-photo' : ''}${rows.length ? '' : ' blank'}" data-fr="${e(f.id)}" `
      + `style="${pos};text-align:${align};color:${col}"><div class="fit">${rows.join('')}</div></div>`);
  }
  out.push('</div>');
  return out.join('');
}

// (title, text) a text box shows in one language: her own words win; else the story's.
export function wordsFor(frame, code, spreads, title) {
  const own = frame.text || {};
  if (code in own) return ['', own[code]];
  const src = frame.from;
  if (src === 'cover-title') return ['', (title || {})[code] ?? ''];
  if (isObj(src)) {
    const s = spreads.find(x => x.number === src.spread);
    if (s) return [(s.title || {})[code] ?? '', (s.text || {})[code] ?? ''];
  }
  return ['', ''];
}
