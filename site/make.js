// Make a book (v0.16.0 B9, row …e1ca): the screens. A book of her own photos and words on eBooks' frames kit:
// My workshop's "Make a book" tile and her own books, the start sheet (title, languages, page size), and the book's page,
// where the Preview is the editor (kit/frames.js, unedited). The model and photos: own.js; the device store: shelf.js.
// The host side follows eBooks' own (its app.js feMount/feChange/feSave): a move or typing is kept after 600 ms, a frame
// or page added or removed at once and the pages drawn again; Undo outlives the redraw.

import * as Own from './own.js';
import { FramesError } from './frames-page.js';
import * as Shelf from './shelf.js';
import * as Sync from './ownsync.js';
import * as BookFile from './bookfile.js';

let D = null;   // the app's parts: { S, T, esc, render, go, header, toast, makeAndSavePdf, saveFile, langName, UI }
export function init(deps) { D = deps; Sync.init(deps, synced); }
// Her account answered (a save kept there, a limit, signed out): the words under the bar, without drawing the editor again.
function synced() {
  if (!MK.rec) return D.render();
  const st = Sync.status(); if (st) bar(st);
  const n = document.getElementById('mk-acct'); if (n) n.innerHTML = Sync.noteHtml();
}

const MK = { list: null, err: '', rec: null, id: '', pics: new Map(), host: null, ro: null, ed: null, key: '', hist: {},
  timer: 0, pend: null, saving: false, tok: 0, again: false, status: '', css: '', kitErr: false, start: null, del: false, busy: false, filing: false, ready: null };
export const state = MK;

const KIT = new URL('./kit/', import.meta.url);
const PAGE_MAX_PX = 620;   // a page on screen is at most this wide; wider screens show pages side by side
const MK_CSS = `:host{display:block}.book{display:flex;flex-wrap:wrap;align-items:flex-start;justify-content:center;gap:9mm 12mm;padding:6mm;zoom:var(--z,.3)}
.pg.frames{box-shadow:0 1mm 5mm rgba(0,0,0,.22)}
.fr.photo[data-low]::after{content:attr(data-low);position:absolute;left:1mm;bottom:1mm;font:700 calc(11px/var(--z,.3)) system-ui,sans-serif;
  color:#fff;background:#B03020;padding:0 1.5mm;border-radius:1mm;pointer-events:none}`;

// ---- loading ----
async function kit() {
  await Own.loadKit(KIT);
  if (!MK.css) {
    const r = await fetch(new URL('frames.css', KIT));
    if (!r.ok) throw new Error('kit');
    MK.css = await r.text();
  }
  if (!window.FrameEditor || !window.FramesFit) throw new Error('kit');
}
async function readList() {
  try { MK.list = (await Shelf.ownList()).filter(Sync.visible).sort((a, b) => String(b.changed).localeCompare(String(a.changed))); }
  catch (e) { console.warn('own books', e); MK.list = []; }
  for (const b of MK.list) if (!D.S.covers['own:' + b.id]) coverOf(b);
  D.render();
}
// My workshop: her books on this device at once, then level with her account (books from another device come down,
// books made signed out go up).
export async function loadList() {
  await Sync.who();
  await readList();
  if (await Sync.sync()) await readList(); else D.render();
}
// The front cover's first photo, as a small picture for the workshop card.
async function coverOf(b) {
  const f = b.pages[0]?.frames.find(x => x.kind === 'photo' && x.photo);
  if (!f) return;
  const p = await Shelf.photoGet(b.id, f.photo).catch(() => null) || await Sync.fetchPhoto(b.id, f.photo);
  if (p?.blob) { D.S.covers['own:' + b.id] = URL.createObjectURL(p.blob); D.render(); }
}
async function picsFor(rec) {
  for (const p of MK.pics.values()) URL.revokeObjectURL(p.url);
  MK.pics = new Map();
  await Promise.all([...Own.photosUsed(rec)].map(async name => {
    const p = await Shelf.photoGet(rec.id, name).catch(() => null) || await Sync.fetchPhoto(rec.id, name);
    if (p?.blob) MK.pics.set(name, { url: URL.createObjectURL(p.blob), w: p.w, h: p.h });
  }));
}
export async function open(id) {
  if (MK.id === id && (MK.rec || MK.busy)) return;
  close();
  Object.assign(MK, { id, rec: null, err: '', busy: true, status: '' });
  D.render();
  try {
    await kit();
    await Sync.who();
    let rec = await Shelf.ownGet(id);
    if (!rec && await Sync.sync()) rec = await Shelf.ownGet(id);   // a book of hers made on another device
    if (MK.id !== id) return;
    if (!rec || !Sync.visible(rec)) MK.err = 'mkGone';
    else { await picsFor(rec); MK.rec = rec; }
  } catch (e) { console.warn('make', e); if (MK.id === id) MK.err = 'mkKitFail'; }
  if (MK.id === id) { MK.busy = false; D.render(); }
}
export function close() {
  if (MK.pend) save();
  if (MK.ed) { MK.ed.destroy(); MK.ed = null; }
  if (MK.host) MK.host.remove();
  Object.assign(MK, { id: '', rec: null, key: '', del: false });
}

// ---- My workshop: the tile and her own books ----
export function tile() {
  return `<button class="addtile mk-tile" data-act="mk-start"><span class="plus" aria-hidden="true">+</span>${D.esc(D.T('mkTile'))}<small>${D.esc(D.T('mkTileS'))}</small></button>`;
}
export function ownShelf() {
  const { esc, T, S } = D;
  if (!MK.list?.length) return '';
  const card = b => {
    const t = b.title[S.ui] || b.title[b.languages[0]] || '?', src = S.covers['own:' + b.id];
    const cv = src ? `<span class="cv img"><img src="${esc(src)}" alt="" loading="lazy">` : `<span class="cv plain"><span class="cvt">${esc(t)}</span>`;
    return `<button class="bk" style="--c:#8A5A2B" data-act="go" data-k="make/${esc(b.id)}">${cv}</span><span class="bk-t">${esc(t)}</span>`
      + `<span class="bk-s">${esc(T(b.pages.length === 1 ? 'mkPages1' : 'mkPagesN', { n: b.pages.length }))}</span></button>`;
  };
  return `<section class="shelf mk-own"><div class="shelf-h"><span class="dot" style="background:#8A5A2B"></span><b>${esc(T('mkOwnH'))}</b>`
    + `<span class="muted">· ${esc(T(MK.list.length === 1 ? 'books1' : 'booksN', { n: MK.list.length }))}</span></div>`
    + `${Sync.noteHtml()}<div class="covers">${MK.list.map(card).join('')}</div></section>`;
}

// ---- The start sheet ----
function startOpen() {
  const ui = D.S.ui;
  MK.start = { title: '', langs: [ui], size: 'square', w: 210, h: 210, err: '', busy: false };
  D.render();
  setTimeout(() => document.getElementById('mk-title')?.focus(), 0);
}
export function startSheet() {
  const s = MK.start, { esc, T, UI, langName } = D;
  if (!s) return '';
  let sizes = [];
  try { sizes = Own.sizes(); } catch { /* the kit loads when the sheet opens */ }
  const lim = (() => { try { return Own.spec().limits.page_mm; } catch { return [100, 320]; } })();
  const codes = Object.keys(UI);
  const seg = sizes.map(z => `<button class="tchip" aria-pressed="${s.size === z.id}" data-act="mk-size" data-k="${esc(z.id)}">${s.size === z.id ? '✓ ' : ''}${esc(T('mkSz_' + z.id))}<small> ${z.w} × ${z.h}</small></button>`).join('')
    + `<button class="tchip" aria-pressed="${s.size === 'custom'}" data-act="mk-size" data-k="custom">${s.size === 'custom' ? '✓ ' : ''}${esc(T('mkCustom'))}</button>`;
  const custom = s.size !== 'custom' ? '' : `<div class="row mk-wh"><label>${esc(T('mkW'))}<input id="mk-w" class="box" type="number" inputmode="decimal" min="${lim[0]}" max="${lim[1]}" step="0.5" value="${esc(s.w)}"></label>`
    + `<label>${esc(T('mkH'))}<input id="mk-h" class="box" type="number" inputmode="decimal" min="${lim[0]}" max="${lim[1]}" step="0.5" value="${esc(s.h)}"></label>`
    + `<span class="muted small">${esc(T('mkSizeRule', { lo: lim[0], hi: lim[1] }))}</span></div>`;
  return `<div class="sheetbox" data-act="mk-start-close"><section class="card mk-start" role="dialog" aria-modal="true" aria-labelledby="mk-sh" data-stop="1">
    <h2 id="mk-sh">${esc(T('mkStartH'))}</h2>
    <label class="mk-f"><b>${esc(T('mkTitleL'))}</b><input id="mk-title" class="box" maxlength="120" placeholder="${esc(T('mkTitlePh'))}" value="${esc(s.title)}"></label>
    <div class="mk-f"><b id="mk-lh">${esc(T('mkLangs'))}</b><div class="lchips" role="group" aria-labelledby="mk-lh">${codes.map(c =>
      `<button class="tchip" lang="${c}" aria-pressed="${s.langs.includes(c)}" data-act="mk-lang" data-k="${c}">${s.langs.includes(c) ? '✓ ' : ''}${esc(langName(c) || UI[c].name)}</button>`).join('')}</div></div>
    <div class="mk-f"><b id="mk-zh">${esc(T('mkSize'))}</b><div class="tchips mk-sizes" role="group" aria-labelledby="mk-zh">${seg}</div>${custom}</div>
    ${s.err ? `<p class="msg bad" role="alert">${esc(T(s.err, { lo: lim[0], hi: lim[1] }))}</p>` : ''}
    <div class="row"><div class="grow"></div><button class="btn" data-act="mk-start-close">${esc(T('cancel'))}</button>
      <button class="btn primary" data-act="mk-create" ${s.busy ? 'disabled aria-busy="true"' : ''}>${esc(T('mkCreate'))}</button></div></section></div>`;
}
function readStart() {
  const s = MK.start; if (!s) return;
  const t = document.getElementById('mk-title'), w = document.getElementById('mk-w'), h = document.getElementById('mk-h');
  if (t) s.title = t.value;
  if (w) s.w = w.value;
  if (h) s.h = h.value;
}
async function create() {
  readStart();
  const s = MK.start;
  if (!s || s.busy) return;
  if (!s.langs.length) { s.err = 'mkNoLang'; return D.render(); }
  s.busy = true; s.err = ''; D.render();
  try {
    await kit();
    const z = s.size === 'custom' ? { w: +s.w, h: +s.h } : Own.sizes().find(x => x.id === s.size);
    let rec;
    try { rec = Own.newBook({ title: s.title.trim() || D.T('mkTitlePh'), languages: s.langs, w: z.w, h: z.h }); }
    catch (e) { s.busy = false; s.err = 'mkSizeBad'; return D.render(); }
    await Shelf.ownPut(rec);
    Sync.book(rec);
    MK.start = null;
    MK.list = [rec, ...(MK.list || [])];
    D.go('make/' + rec.id);
  } catch (e) { console.warn('make: start', e); s.busy = false; s.err = e?.message === 'kit' ? 'mkKitFail' : 'mkSaveFail'; D.render(); }
}

// ---- The book's page ----
const title = rec => rec.title[D.S.ui] || rec.title[rec.languages[0]] || '';
export function screen() {
  const { esc, T } = D, back = `<button class="btn" data-act="go" data-k="shelf">${esc(T('backShelf'))}</button>`;
  if (MK.err) return `<div class="mk"><div class="row">${back}</div><div class="msg bad" role="alert"><p>${esc(T(MK.err))}</p></div></div>`;
  if (!MK.rec) return `<div class="mk"><div class="row">${back}</div><div class="loading">${esc(T('loading'))}</div></div>`;
  const rec = MK.rec, ed = MK.ed;
  return `<div class="mk"><div class="row mk-top">${back}<h1 class="grow mk-h">${esc(title(rec))}</h1></div>
    <div class="row mk-bar">
      <button class="btn" id="mk-undo" data-act="mk-undo" ${ed?.canUndo() ? '' : 'disabled'}>${esc(T('undo'))}</button>
      <button class="btn" id="mk-redo" data-act="mk-redo" ${ed?.canRedo() ? '' : 'disabled'}>${esc(T('mkRedo'))}</button>
      <span id="mk-status" class="muted small" role="status">${esc(MK.status)}</span><div class="grow"></div>
      <button class="btn primary" data-act="mk-pdf" ${D.S.exporting ? 'disabled aria-busy="true"' : ''}>${esc(D.S.exporting ? T('making') : T('dlPdf'))}</button>
      <button class="btn" data-act="mk-file" title="${esc(T('mkFileT'))}" ${MK.filing ? 'disabled aria-busy="true"' : ''}>${esc(T('mkFile'))}</button>
      <button class="btn danger" data-act="mk-del">${esc(T('mkDel'))}</button></div>
    <div id="mk-acct">${Sync.noteHtml()}</div>
    <div class="xnote" role="note"><span class="xi" aria-hidden="true">i</span><div>${esc(T('mkHelp'))}</div></div>
    <div id="mk-slot" class="mk-slot"></div></div>`;
}
// iPhone/iPad Safari: the share sheet needs a fresh tap when making the file took a while (as the PDF's pdfSheet).
export function fileSheet() {
  if (!MK.ready) return '';
  const { esc, T } = D;
  return `<div class="sheetbox" data-act="mk-file-close"><section class="card" role="dialog" aria-modal="true" aria-labelledby="mk-fh" data-stop="1">
    <h2 id="mk-fh">${esc(T('mkFileReady'))}</h2><p><b>${esc(MK.ready.name)}</b></p>
    <div class="sheetacts"><button class="btn bigbtn" data-act="mk-file-close">${esc(T('cancel'))}</button><button class="btn primary bigbtn" data-act="mk-file-save">${esc(T('save'))}</button></div></section></div>`;
}
export function delSheet() {
  if (!MK.del || !MK.rec) return '';
  const { esc, T } = D;
  return `<div class="sheetbox" data-act="mk-del-no"><section class="card" role="alertdialog" aria-modal="true" aria-labelledby="mk-dh" data-stop="1">
    <h2 id="mk-dh">${esc(T('mkDelQ', { t: title(MK.rec) }))}</h2><p>${esc(T('mkDelP'))}</p>
    <div class="row"><div class="grow"></div><button class="btn" data-act="mk-del-no">${esc(T('cancel'))}</button>
    <button class="btn danger" data-act="mk-del-yes">${esc(T('del'))}</button></div></section></div>`;
}

// The editor host: one shadow root kept across renders (render() rebuilds the page; the host is put back in its slot).
export function mount() {
  const slot = document.getElementById('mk-slot'), rec = MK.rec;
  if (!slot || !rec) return;
  if (!MK.host) {
    MK.host = document.createElement('div'); MK.host.className = 'mkhost'; MK.host.attachShadow({ mode: 'open' });
    MK.ro = new ResizeObserver(fit); MK.ro.observe(MK.host);
  }
  if (MK.host.parentNode !== slot) slot.appendChild(MK.host);
  const key = rec.id + '|' + rec.changed + '|' + D.S.ui;
  if (MK.key === key && MK.ed) return fit();
  draw();
}
function draw() {
  const rec = MK.rec, root = MK.host.shadowRoot, tok = ++MK.tok;
  if (MK.ed) { MK.ed.destroy(); MK.ed = null; }
  MK.key = rec.id + '|' + rec.changed + '|' + D.S.ui;
  const html = Own.pagesHtml(rec, MK.pics);
  root.innerHTML = `<style>${MK.css}\n${Own.pageCss(rec)}\n${MK_CSS}</style><div class="book">${html.join('')}</div>`;
  fit();
  document.fonts.ready.then(() => {
    if (tok !== MK.tok || MK.host?.shadowRoot !== root || !MK.rec) return;
    window.FramesFit.fit(root);
    markLow(root);
    MK.hist[rec.id] ||= { past: [], future: [] };
    MK.ed = window.FrameEditor.mount(root, { model: Own.editorModel(rec, MK.pics), langs: rec.languages.map(c => ({ code: c, label: D.langName(c) || c })),
      history: MK.hist[rec.id], onChange, uploadPhoto, onError: m => D.toast(m), words: editorWords() });
    bar();
  });
}
// The editor's own labels, menus and messages in her display language (kit FrameEditor.words keys, i18n.js fe_*).
// Raw text: the editor fills its own {n}, {lang} and {what}. A key the kit adds later stays English until translated.
function editorWords() {
  const ui = D.UI[D.S.ui] || D.UI.en;
  return Object.fromEntries(Object.keys(window.FrameEditor.words || {}).filter(k => ui['fe_' + k] != null).map(k => [k, ui['fe_' + k]]));
}
function fit() {
  const book = MK.host?.shadowRoot.querySelector('.book');
  if (!book || !MK.rec) return;
  const px = (MK.rec.page.w + 12) * 96 / 25.4;      // a page and the book's padding, at full size
  book.style.setProperty('--z', Math.max(0.05, Math.min(1, Math.min(MK.host.clientWidth - 18, PAGE_MAX_PX) / px)).toFixed(4));
}
function markLow(root) {
  const low = Own.lowDpi(MK.rec, MK.pics), word = D.T('mkBlurry');
  root.querySelectorAll('.fr.photo[data-low]').forEach(el => el.removeAttribute('data-low'));
  for (const x of low) root.querySelector(`.pg.frames[data-page="${x.page}"] .fr[data-fr="${x.frame}"]`)?.setAttribute('data-low', word);
}
// Status and Undo/Redo without a render (a render would move the host and drop the typing).
function bar(t) {
  if (t !== undefined) MK.status = t;
  const s = document.getElementById('mk-status'); if (s) s.textContent = MK.status;
  const u = document.getElementById('mk-undo'); if (u) u.disabled = !MK.ed?.canUndo();
  const r = document.getElementById('mk-redo'); if (r) r.disabled = !MK.ed?.canRedo();
}
function onChange(st, structural) {
  const was = MK.pend?.structural;
  MK.pend = { id: MK.rec.id, st: JSON.parse(JSON.stringify(st)), structural: !!(structural || was) };
  bar(D.T('saving'));
  clearTimeout(MK.timer);
  if (structural) return save();
  MK.timer = setTimeout(save, 600);
}
async function save() {
  clearTimeout(MK.timer);
  if (MK.saving) { MK.again = true; return; }
  const p = MK.pend, rec = MK.rec;
  if (!p || !rec || rec.id !== p.id) { MK.pend = null; return; }
  MK.pend = null; MK.saving = true;
  let redraw = p.structural;
  try {
    const pages = Own.checkPages(rec, p.st.pages);
    const next = { ...rec, pages, hidden_spreads: p.st.hidden_spreads || [], changed: new Date().toISOString() };
    await Shelf.ownPut(next);
    Sync.book(next);
    MK.rec = next;
    if (!redraw) MK.key = next.id + '|' + next.changed + '|' + D.S.ui;    // the editor already shows it
    const i = MK.list?.findIndex(b => b.id === next.id); if (i >= 0) MK.list[i] = next;
    MK.status = D.T(Sync.isIn() ? 'saving' : 'saved');   // signed in: "Saved in your account" once it is there
  } catch (e) {
    console.warn('make: save', e);
    D.toast(e instanceof FramesError ? e.message : D.T('mkSaveFail'));
    MK.status = ''; redraw = true;
  } finally { MK.saving = false; }
  if (MK.again || MK.pend) { MK.again = false; if (MK.pend) { if (redraw) MK.pend.structural = true; return save(); } }
  bar();
  if (redraw && MK.rec) { await picsFor(MK.rec); draw(); D.render(); }
}
async function uploadPhoto(file) {
  const rec = MK.rec;
  bar(D.T('mkAdding'));
  try {
    const p = await Own.shrinkPhoto(file);
    await Shelf.photoPut(rec.id, p.name, { blob: p.blob, w: p.w, h: p.h });
    Sync.photo(rec.id, p.name, { blob: p.blob, w: p.w, h: p.h });
    MK.pics.set(p.name, { url: URL.createObjectURL(p.blob), w: p.w, h: p.h });
    bar('');
    return { photo: p.name, w: p.w, h: p.h };
  } catch (e) {
    bar('');
    throw new Error(D.T(e instanceof Own.PhotoError ? ({ heic: 'mkHeic', big: 'mkBig' }[e.code] || 'mkReadFail') : 'mkSaveFail'));
  }
}
async function pdf() {
  const rec = MK.rec, S = D.S;
  if (!rec || S.exporting) return;
  if (MK.pend) await save();
  S.exporting = true; D.render();
  try {
    const data = { css: `${MK.css}\n${Own.pageCss(MK.rec)}`, pages: Own.pagesHtml(MK.rec, MK.pics).map(html => ({ html })),
      widthMm: MK.rec.page.w, heightMm: MK.rec.page.h, prepare: root => window.FramesFit.fit(root) };
    const name = `${title(MK.rec).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim() || 'book'}.pdf`;
    await D.makeAndSavePdf({ titles: MK.rec.title, languages: MK.rec.languages }, data, name);
  } finally { S.exporting = false; D.render(); }
}
// Book file (v0.18.0 B11, row …8173): `<Title>.book.zip` with the pages as laid out and the photos, for eBook Production.
async function photoBytes(id, name) {
  const p = await Shelf.photoGet(id, name).catch(() => null) || await Sync.fetchPhoto(id, name).catch(() => null);
  return p?.blob ? new Uint8Array(await p.blob.arrayBuffer()) : null;
}
async function bookFile() {
  const rec = MK.rec;
  if (!rec || MK.filing) return;
  if (MK.pend) await save();
  MK.filing = true; D.render();
  try {
    const zip = await BookFile.bookZip(MK.rec, name => photoBytes(rec.id, name));
    const name = BookFile.fileName(MK.rec), blob = new Blob([zip], { type: 'application/zip' });
    window.beBookFile = { name, size: zip.length };   // read by the QA scripts
    await saveBookFile(name, blob);
  } catch (e) {
    console.warn('make: book file', e);
    window.beBookFile = { error: e?.code || String(e) };
    D.toast(D.T(e instanceof BookFile.BookFileError ? 'mkFileFail' : 'mkSaveFail'));
  } finally { MK.filing = false; D.render(); }
}
async function saveBookFile(name, blob) {
  const r = await D.saveFile(name, blob, 'application/zip');
  if (r === 'saved') D.toast(D.T('mkFileOk', { file: name }));
  else if (r === 'ask') { MK.ready = { name, blob }; D.render(); }
}
async function remove() {
  const id = MK.rec?.id, gone = MK.rec;
  if (!id) return;
  MK.pend = null; clearTimeout(MK.timer);
  try { await Shelf.ownRemove(id); } catch (e) { console.warn('make: delete', e); return D.toast(D.T('mkSaveFail')); }
  Sync.remove(gone);
  MK.list = (MK.list || []).filter(b => b.id !== id);
  delete MK.hist[id];
  if (D.S.covers['own:' + id]) { URL.revokeObjectURL(D.S.covers['own:' + id]); delete D.S.covers['own:' + id]; }
  MK.del = false;
  D.go('shelf');
}

// ---- Taps (data-act mk-*); true when handled ----
export function act(a, k) {
  const s = MK.start;
  switch (a) {
    case 'mk-start': startOpen(); kit().then(() => D.render(), () => { if (MK.start) { MK.start.err = 'mkKitFail'; D.render(); } }); return true;
    case 'mk-start-close': MK.start = null; D.render(); return true;
    case 'mk-lang': readStart(); if (s) { s.langs = s.langs.includes(k) ? s.langs.filter(x => x !== k) : [...s.langs, k]; s.err = ''; } D.render(); return true;
    case 'mk-size': readStart(); if (s) { s.size = k; s.err = ''; const z = k !== 'custom' && Own.sizes().find(x => x.id === k); if (z) Object.assign(s, { w: z.w, h: z.h }); } D.render(); return true;
    case 'mk-create': create(); return true;
    case 'mk-undo': MK.ed?.undo(); bar(); return true;
    case 'mk-redo': MK.ed?.redo(); bar(); return true;
    case 'mk-pdf': pdf(); return true;
    case 'mk-file': bookFile(); return true;
    case 'mk-file-close': MK.ready = null; D.render(); return true;
    case 'mk-file-save': { const r = MK.ready; MK.ready = null; D.render(); if (r) saveBookFile(r.name, r.blob); return true; }
    case 'mk-del': MK.del = true; D.render(); return true;
    case 'mk-del-no': MK.del = false; D.render(); return true;
    case 'mk-del-yes': remove(); return true;
    default: return false;
  }
}
export const sheetCloseActs = ['mk-start-close', 'mk-del-no', 'mk-file-close'];
