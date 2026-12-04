// Book Editor — app shell: display language, My shelf / Library tabs, read-only reader (step 3);
// My shelf in this browser's storage, Select → Move to / Delete (step 4);
// a shelf book's Story, ported from eBook Production: scene list, the story shown once with changes and comments marked in it,
// select words → Comment / Replace (each Replace kept as made, with Undo), Next round bar: note, Send back / Approve story (step 5);
// the reader's identity: picture + colour + optional nickname, also their highlighter (identity.js).
// File formats: docs/book-file-format.md. No build step; plain ES modules.
import { UI, langName } from './i18n.js';
import * as Shelf from './shelf.js';
import * as Work from './work.js';
import * as Id from './identity.js';
import * as Layout from './layout.js';
import * as Pdf from './pdf.js';
import * as Read from './read.js';
import * as Voice from './voice.js';
import * as VoiceIO from './voiceio.js';
import * as Epub from './epub.js';
import * as Make from './make.js';
import * as TB from './template-book.js';
import * as LS from './layout-settings.js';
import * as ML from './mylayouts.js';
import { flatMp4 } from './mp4flat.js';
import { zipStore } from './zip.js';
import { canPasskey, savePasskey, cancelled } from './signin/passkey.js';

// ---- Library location ----
// The real Library sits at the app's own address under library/ (behind Cloudflare Access).
// Where there is none (local copy, public demo) the app falls back to the made-up sample.
const LIBRARIES = [{ base: 'library/', sample: false }, { base: 'samples/', sample: true }];

// ---- Display language: remembered on this device, else the browser's language ----
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode: just not remembered */ } },
};
function firstUi() {
  const saved = store.get('be.ui');
  if (saved && UI[saved]) return saved;
  for (const l of navigator.languages || [navigator.language || 'en']) {
    const k = String(l).slice(0, 2).toLowerCase();
    if (UI[k]) return k;
  }
  return 'en';
}

const S = {
  ui: firstUi(), langSheet: false,
  lib: null, libBase: null, sample: false, libError: null,    // libError: 'loadFail' | 'tooNew'
  books: {},                                                   // id -> { book, story } | { error }
  // Read (the reader's home + reading room, read.js): this device's places, story languages, text size; the open ⋯ menu / Aa / hint
  places: (() => { try { return JSON.parse(store.get('be.places')) || {}; } catch { return {}; } })(),   // id -> { at, m, t }
  shown: (() => { try { return JSON.parse(store.get('be.shown')) || {}; } catch { return {}; } })(),     // id -> [story languages]
  rsize: (() => { const n = parseInt(store.get('be.rsize'), 10); return n >= 0 && n < Read.SIZES.length ? n : Read.SIZE_DEFAULT; })(),
  rdMenu: null, rdSizeOpen: false, rdHintOff: {}, libPdf: null,     // libPdf: id of the Library book whose PDF is being made
  // Tell the story: record mode on, the language recorded per book, this device's takes per book, the take being recorded,
  // what Listen is playing, the lit sentence, a line for the reader (i18n key)
  vc: { on: false, lang: {}, takes: {}, run: null, play: null, lit: null, err: '', busy: false, tok: 0,
    pend: {}, tkFail: {},   // B8: takes not yet confirmed kept { id: { 'l/at': { take, state: 'saving' | 'unkept', why } } }; books whose takes did not load
    voices: {}, pick: {}, blobs: {}, who: false, send: null, ask: false },   // PR 2b: this book's voices on the server, Send / Remove
  theme: null, toyBusy: null, guide: null, gdFresh: false, gdSaid: null,                    // { id, base, slots, voice } while a holiday scene is on (loadTheme); toyBusy: book id
  route: { view: 'library' },
  shelf: null, folders: [], shelfError: null, covers: {}, libPic: {},      // shelf: book records from this device
  adding: null,                                                // { id, n, m } while a book is copied in
  mine: null,                                                  // { id, rec, urls } the shelf book being read
  home: (() => { try { return { view: 'shelves', sort: 'changed', filter: 'all', ...JSON.parse(store.get('be.home')) }; } catch { return { view: 'shelves', sort: 'changed', filter: 'all' }; } })(),
  selecting: false, picked: new Set(), sheet: null, closed: {},  // sheet: 'move' | 'delete'
  // Story (a shelf book being edited)
  view: {}, scene: {},                                         // id -> story language shown ('all' = every one) / last scene
  pop: null,                                                   // { n, f, l, start, end, quote, draft, top } words selected in the story
  delC: null, noteOpen: {}, sendAsk: null,                     // comment id asking "Delete?" / round note shown / 'rewrite'|'final' sheet
  dirty: false, save: '', saveFailed: false,                   // save: '' | 'saving' | 'saved' | 'fail'
  composing: false, renderLater: false,
  me: null, nameSheet: false, idDraft: null,                  // the reader's identity (identity.js) / the sheet choosing it
  editC: null,                                                 // { k: comment id, draft } comment being edited
  layoutScene: {}, pvSize: 'large',                            // selected preview scene / Large or Small
  exporting: false,                                            // a PDF is being made
  // Settings: acct = { email, role, googleUsersUrl? } | 'none' (no sign-in on this copy) | null (asking)
  acct: null, people: null, peopleErr: null, pForm: { email: '', name: '', role: 'reader', editing: false }, pBusy: false, pRemove: null,
  invite: null, passOpen: false,
  // Admin: Library books (with who may see them), what readers sent back, an upload in progress, the open sheets
  presetFor: null,                                             // { email, draft: preset, busy } the Set up sheet (Settings → People)
  aBooks: null, aBooksErr: null, upload: null, accessFor: null, bkRemove: null, inbox: null, inboxErr: null,
  sending: false,
};
S.me = Id.load(store);
const OLD_NAME = store.get('be.name') || '';                   // a name typed before identities (2026-11-11)
const T = (k, v = {}) => String(UI[S.ui][k] ?? UI.en[k] ?? k).replace(/\{(\w+)\}/g, (_, x) => v[x]);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const Th = (k, v = {}) => esc(String(UI[S.ui][k] ?? UI.en[k] ?? k)).replace(/\{(\w+)\}/g, (_, x) => v[x]);   // values are HTML
const titleOf = (titles, langs, prefer) => titles?.[prefer] || titles?.[langs?.[0]] || Object.values(titles || {})[0] || '';

// ---- Loading ----
class TooNew extends Error {}
async function getJson(url) {
  const r = await fetch(url, { cache: 'no-cache' });
  if (!r.ok) { const e = new Error(`${r.status} ${url}`); e.status = r.status; throw e; }
  return r.json();
}
function checkFormat(obj, format) {
  if (!obj || obj.format !== format) throw new Error(`not a ${format}`);
  if (obj.formatVersion !== 1) throw new TooNew();
}
async function loadLibrary() {
  S.libError = null; S.lib = null; render();
  for (const L of LIBRARIES) {
    try {
      const lib = await getJson(L.base + 'library.json');
      checkFormat(lib, 'book-editor-library');
      Object.assign(S, { lib, libBase: L.base, sample: L.sample, libPic: {} });
      shelfPics();
      return render();
    } catch (e) {
      if (e instanceof TooNew) { S.libError = 'tooNew'; return render(); }
      if (e.status === 404 && !L.sample) continue;       // no real Library here: try the sample
      S.libError = 'loadFail'; return render();
    }
  }
}
// A Library book shared without a front cover (its entry has no `cover`) still shows a picture on the shelf, never its
// name in big letters (Owner 4 Dec 12:17): its first page's picture, from its book.json. Books shared since carry it in `cover`.
async function shelfPics() {
  const lib = S.lib, base = S.libBase;
  await Promise.all(lib.books.filter(b => !b.cover).map(async b => {
    const dir = base + encodeURIComponent(b.id) + '/';
    try { const p = Read.shelfPicture(await getJson(dir + 'book.json')); if (p && S.lib === lib) S.libPic[b.id] = dir + p; } catch { /* the name shows */ }
  }));
  if (S.lib === lib && Object.keys(S.libPic).length) render();
}
async function loadBook(id) {
  if (S.books[id] && !S.books[id].error) return;
  S.books[id] = { loading: true }; render();
  try {
    const dir = S.libBase + encodeURIComponent(id) + '/';
    const [book, story] = await Promise.all([getJson(dir + 'book.json'), getJson(dir + 'story.json')]);
    checkFormat(book, 'book-editor-book');
    if (!Array.isArray(story)) throw new Error('story.json is not a list');
    story.sort((a, b) => a.number - b.number);
    S.books[id] = { book, story, dir };
  } catch (e) {
    S.books[id] = { error: e instanceof TooNew ? 'tooNew' : 'bookFail' };
  }
  render();
}

// ---- My shelf (this device) ----
async function loadShelf() {
  try {
    const { books, folders } = await Shelf.list();
    const keep = new Set(books.map(b => b.id));
    for (const [id, u] of Object.entries(S.covers)) if (!keep.has(id)) { URL.revokeObjectURL(u); delete S.covers[id]; }
    await Promise.all(books.map(async b => {
      const p = b.book?.pictures?.covers?.front;
      if (!p || S.covers[b.id]) return;
      const blob = await Shelf.file(b.id, p).catch(() => null);
      if (blob) S.covers[b.id] = URL.createObjectURL(blob);
    }));
    Object.assign(S, { shelf: books, folders, shelfError: null });
  } catch {
    Object.assign(S, { shelf: [], folders: [], shelfError: 'noStore' });
  }
  render();
}
const onShelf = id => !!S.shelf?.some(b => b.id === id);
// A real Library book opened to this person for reading only: no "Add to My shelf". (The sample and older Libraries say nothing: edit.)
const libEntry = id => S.lib?.books.find(b => b.id === id);
const readOnlyBook = id => libEntry(id)?.can === 'read';
// Send back goes straight to the author's inbox for a real Library book this person may edit; otherwise a file is saved.
const viaInbox = id => !S.sample && S.libBase === 'library/' && libEntry(id)?.can === 'edit';

async function addBook(id) {
  if (S.shelfError) return toast(T('noStore'));
  if (onShelf(id)) return go(bookHash(id));
  if (S.adding) return;
  S.adding = { id, n: 0, m: 0 }; render();
  try {
    await Shelf.addFromLibrary(S.libBase + encodeURIComponent(id) + '/', (n, m) => { S.adding = { id, n, m }; render(); });
    S.adding = null;
    await loadShelf();
    toast(T('added'));
    go(bookHash(id));   // "Open in my workshop": the book opens there once it is copied
  } catch (e) {
    S.adding = null; render();
    toast(T(e?.name === 'QuotaExceededError' ? 'full' : e?.name === 'TooNew' ? 'tooNew' : 'addFail'));
  }
}

function closeMine() {
  if (!S.mine) return;
  flushSave();
  for (const u of Object.values(S.mine.urls || {})) URL.revokeObjectURL(u);
  S.mine = null;
}
async function loadMine(id) {
  if (S.mine?.id === id) return;
  closeMine();
  S.mine = { id, loading: true }; render();
  try {
    const rec = await Shelf.get(id);
    if (S.mine?.id !== id) return;
    if (!rec) { S.mine = { id, gone: true }; return render(); }
    const urls = {};
    await Promise.all(Shelf.picturePaths(rec.book).map(async p => {
      const blob = await Shelf.file(id, p);
      if (blob) urls[p] = URL.createObjectURL(blob);
    }));
    if (S.mine?.id !== id) { Object.values(urls).forEach(u => URL.revokeObjectURL(u)); return; }
    rec.story.sort((a, b) => a.number - b.number);
    S.mine = { id, rec, urls };
    if (Work.migrate(rec)) { S.dirty = true; flushSave(); }   // saved by an older Book Editor: keep it in today's shape
    if (!rec.opened) Shelf.markOpened(id).then(loadShelf).catch(() => {});
  } catch {
    S.mine = { id, gone: true };
  }
  render();
}

// ---- Routes: #library, #shelf, #read/<id>/<page> (Library copy, read only),
// #book/<id>/story/<scene> and #book/<id>/layout (shelf copy). Page 0 = cover. Browser Back works.
// (#mine/<id>/<page>, the shelf copy's own reader, went 2026-11-12: the Layout preview shows the book; old links open Story.) ----
function parseRoute() {
  const [view, id, at, n] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (view === 'shelf') return { view: 'shelf' };
  if (view === 'settings') return { view: 'settings' };
  if (view === 'make' && id) return { view: 'make', id };   // Make a book (make.js)
  if (view === 'book' && id) return at === 'layout' ? { view, id, tab: 'layout' } : { view, id, tab: 'story', n: Math.max(1, parseInt(n, 10) || 1) };
  if (view === 'mine' && id) return { view: 'book', id, tab: 'story', n: Math.max(1, parseInt(at, 10) || 1) };
  if (view === 'read' && id) return { view, id, at: Math.max(0, parseInt(at, 10) || 0) };
  return { view: 'library' };
}
const go = (hash, replace = false) => {
  if (replace) history.replaceState(null, '', '#' + hash); else location.hash = hash;
  if (replace) onRoute();
};
function onRoute() {
  const prev = S.route, r = S.route = parseRoute();
  if (r.view !== 'shelf') { S.selecting = false; S.picked.clear(); S.sheet = null; }
  if (prev.view === 'book' && (r.view !== 'book' || r.id !== prev.id || r.n !== prev.n || r.tab !== prev.tab)) {
    flushSave();
    Object.assign(S, { pop: null, delC: null, editC: null, sendAsk: null });
  }
  if (GAL.id && !(r.view === 'book' && r.id === GAL.id && r.tab === 'layout')) galleryClose();   // left the Layout tab: nothing stays tried
  // Each visit to the Layout tab reads the book's voices again, so the Preview follows ones recorded on another device (Larry, PR #51)
  if (r.view === 'book' && r.tab === 'layout' && (prev.view !== 'book' || prev.tab !== 'layout' || prev.id !== r.id)) delete EPV.asked[r.id];
  if (r.view === 'book' && r.tab === 'story') S.scene[r.id] = r.n;
  if (r.view === 'book' && !S.me && !S.nameSheet) openId();
  if (r.view !== 'book') S.nameSheet = false;
  if (r.view === 'read' && S.lib) loadBook(r.id);
  voiceRoute(prev, r);
  if (r.view !== prev.view || r.id !== prev.id) Object.assign(S, { rdMenu: null, rdSizeOpen: false });
  if (r.view === 'book') loadMine(r.id); else closeMine();
  if (r.view === 'settings') loadAccount();
  if (r.view === 'make') Make.open(r.id); else if (prev.view === 'make') Make.close();
  if (r.view === 'shelf') Make.loadList();
  render();
  if (prev.view !== r.view || prev.id !== r.id || prev.n !== r.n || prev.tab !== r.tab) window.scrollTo(0, 0);
}
const bookHash = (id, n) => `book/${encodeURIComponent(id)}/story/${n || S.scene[id] || 1}`;

// ---- Icons ----
const ICON_BOOK = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--green)" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 6c-2-1.5-5-2-8-1.5v14c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-14c-3-.5-6 0-8 1.5z"/><path d="M12 6v14"/></svg>';
const ICON_GLOBE = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/></svg>';
const ICON_SHELF = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M2 21h20"/><rect x="4" y="5" width="4" height="16"/><rect x="9" y="3" width="4" height="18"/><path d="M14.6 6.4l3.8-1 3.4 14.6-3.8 1z"/></svg>';
const ICON_LIB = '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M2 9l10-5 10 5z"/><path d="M5 9v9M9.7 9v9M14.3 9v9M19 9v9"/><path d="M2 21h20"/></svg>';
const ICON_PEN = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
const ICON_GEAR = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6"/></svg>';
const ICON_CHECK = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="4"/><path d="M7.5 12.5l3 3 6-6.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';

// ---- Screens ----
// Header: eBooks' header.top (brand left, a .pubset pill right), the display language in that pill.
function header(rec) {
  // In a book: eBooks' book picker pill (cover letter, where it lives, the title); here it goes back to My shelf.
  const pick = rec ? (() => { const t = titleOf(rec.book.titles, rec.book.languages, S.ui), tl = rec.book.titles?.[S.ui] ? S.ui : rec.book.languages[0];
    return `<div class="pk"><button class="picker" data-act="go" data-k="shelf" aria-label="${esc(T('backShelf'))}"><span class="avatar" lang="${esc(tl)}">${esc([...t][0] || '?')}</span>
      <span class="meta"><span class="tiny muted">${esc(T('backShelf'))}</span><b lang="${esc(tl)}">${esc(t)}</b></span></button></div>`; })() : '';
  return `<header class="top"><button class="brand" data-act="go" data-k="library" aria-label="Book Editor">${ICON_BOOK}<span class="brand-name">Book Editor</span></button>${pick}<div class="grow"></div>
    <button class="pubset gearbtn" data-act="go" data-k="settings" aria-label="${esc(T('settings'))}"${S.route.view === 'settings' ? ' aria-current="page"' : ''}>${ICON_GEAR}</button>
    <button class="pubset langbig" data-act="lang-open" aria-haspopup="dialog" aria-label="${esc(T('dispLang'))}: ${esc(UI[S.ui].name)}">${ICON_GLOBE}<b>${esc(UI[S.ui].name)}</b><span class="car" aria-hidden="true">▾</span></button></header>`;
}
function langSheet() {
  if (!S.langSheet) return '';
  return `<div class="sheetbox" data-act="lang-close"><section class="card" role="dialog" aria-modal="true" aria-labelledby="lh" data-stop="1">
    <h2 id="lh">${esc(T('dispLang'))}</h2><p>${esc(T('dispHelp'))}</p>
    <div class="langgrid">${Object.keys(UI).map(k => `<button class="langbtn" lang="${k}" aria-pressed="${k === S.ui}" data-act="ui" data-k="${k}">${esc(UI[k].name)}</button>`).join('')}</div></section></div>`;
}
// My shelf / Library: eBooks' step tabs (nav.steps .step .num .lbl .sub).
function homeTabs(active) {
  const n = { shelf: S.shelf ? S.shelf.length : null, library: S.lib ? S.lib.books.length : null };
  const tab = (k, icon) => `<button class="step${active === k ? ' on' : ''}" role="tab" aria-selected="${active === k}" data-act="go" data-k="${k}"><span class="num">${icon}</span>
    <span class="lbl"><b>${esc(T(k === 'shelf' ? 'myShelf' : 'library'))}</b>${n[k] == null ? '' : `<span class="sub">${esc(T(n[k] === 1 ? 'books1' : 'booksN', { n: n[k] }))}</span>`}</span></button>`;
  return `<nav class="steps" role="tablist">${tab('shelf', ICON_SHELF)}${tab('library', ICON_LIB)}</nav>`;
}
const problem = (key, act) => `<div class="msg ${key === 'tooNew' ? '' : 'bad'}" role="alert"><p>${esc(T(key))}</p>${act ? `<button class="btn" data-act="${act}">${esc(T('tryAgain'))}</button>` : ''}</div>`;
const sampleNote = () => S.sample ? `<p class="muted" style="margin:0">${esc(T('sample'))}</p>` : '';
const addingLabel = () => S.adding.m ? T('addingN', { n: S.adding.n, m: S.adding.m }) : T('adding');


// eBooks' cover card (coverCard): .bk > .cv (picture, or a plain coloured cover with its title) + .bk-t + .bk-s.
const COVER_C = '#2F6B5E';
const coverOf = (src, title) => src ? `<span class="cv img"><img src="${esc(src)}" alt="" loading="lazy">` : `<span class="cv plain"><span class="cvt">${esc(title)}</span>`;

// ---- Read: the reader's home (read.js). Everyone lands here; editors also get My shelf and a ⋯ menu per book. ----
const canWorkshop = () => S.acct?.role === 'admin' || !!S.shelf?.length || !!S.lib?.books.some(b => b.can !== 'read');
function readHome() {
  if (S.libError) return `<div class="rd-home">${problem(S.libError, S.libError === 'loadFail' ? 'retry-lib' : null)}</div>`;
  if (!S.lib) return `<div class="rd-home"><div class="loading">${esc(T('loading'))}</div></div>`;
  const lib = S.lib.books.slice().sort((a, b) => String(b.shared).localeCompare(String(a.shared)));
  const view = b => {
    const title = titleOf(b.titles, b.languages, S.ui), p = S.places[b.id];
    const langs = Read.shownLangs(b.languages, { device: S.shown[b.id], preset: b.story, ui: S.ui }).map(l => langName(l, b.languageNames));
    // Download PDF for everyone (Owner 2 Dec 2026, audit v5 Q4: "Please separate these functions."); editing stays for editors.
    const menu = [{ act: 'lib-pdf', icon: 'dl', label: S.libPdf === b.id ? T('making') : T('dlPdf'), sub: T('dlPdfSub'), disabled: !!S.libPdf },
      ...(readOnlyBook(b.id) ? [] : [onShelf(b.id) ? { act: 'open-mine', label: T('onShelfOpen') }
        : { act: 'add', label: S.adding?.id === b.id ? addingLabel() : T('addShelf'), sub: T('addSub'), disabled: !!S.adding }]),
      // The book's toy in the holiday scene: admins only, on the real Library (v0.12.0 B5, Owner 2 Dec: "a Nutcracker toy … in the background")
      ...(S.acct?.role === 'admin' && !S.sample ? [{ act: 'toy-set', icon: 'toy', label: T(b.toy ? 'toyChange' : 'toySet'), sub: T('toySub'), disabled: !!S.toyBusy },
        ...(b.toy ? [{ act: 'toy-remove', icon: 'close', label: T('toyRemove'), disabled: !!S.toyBusy }] : [])] : [])];
    return { id: b.id, title, cover: b.cover ? S.libBase + b.cover : S.libPic[b.id] || '', toy: b.toy && S.libBase + b.toy, langs, isNew: Read.isNew(b, S.places), menu,
      at: p && p.at >= 1 && p.at <= p.m ? p.at : 0 };
  };
  const books = lib.map(view);
  const k = Read.pickKeep(lib, S.places), kb = k && books.find(b => b.id === k.id);
  // Santa's tour stops (row …8115): a stop whose button this person does not have is left out
  const stops = Read.GUIDE_STOPS.filter(x => x === 'shelf' ? books.length > 0 : x === 'read' ? !!kb : x === 'more' ? books.some(b => b.menu) : x === 'make' ? canWorkshop() : true);
  const guide = S.theme ? { at: S.guide ? S.guide.at : null, stops, name: S.acct && S.acct !== 'none' ? S.acct.name : '', editor: canWorkshop(), fresh: S.gdFresh,
    snd: S.theme.voice?.[S.ui] ? store.get('be.gdsnd') !== 'off' : null } : null;
  const scene = S.theme ? Read.sceneHtml({ T, esc, ...S.theme, books, guide }) : '';
  return Read.homeHtml({ T, esc, name: S.acct && S.acct !== 'none' ? S.acct.name : '', books, menuFor: S.rdMenu, scene,
    keep: kb ? { ...k, title: kb.title, cover: kb.cover } : null, workshop: canWorkshop(), uiName: UI[S.ui].name, sample: S.sample ? T('sample') : '' });
}
// A Library book's toy in the holiday scene (admins): a PNG or WebP with a clear background, ≤ 2 MB; file null = take it away.
async function setToy(id, file) {
  if (file && (!/^image\/(png|webp)$/.test(file.type) || file.size > 2 * 1024 * 1024)) return toast(T('toyBad'));
  S.toyBusy = id; render();
  try {
    if (file) {
      const r = await fetch(`api/admin/books?${new URLSearchParams({ id, toy: '1' })}`, { method: 'PUT', credentials: 'same-origin', headers: { 'content-type': file.type }, body: file });
      if (!r.ok) throw Object.assign(new Error(), { bad: r.status === 400 || r.status === 413 });
    } else await api('POST', 'api/admin/books', { action: 'toy-remove', id });
    S.toyBusy = null; S.rdMenu = null; toast(T(file ? 'toySaved' : 'toyGone'));
    await loadLibrary();
  } catch (e) { S.toyBusy = null; render(); toast(T(e.bad ? 'toyBad' : 'saveFail')); }
}
// The holiday scene (themes/themes.json, Owner 2 Dec 2026): the first theme whose dates cover today; none or any failure → the plain home.
async function loadTheme() {
  try {
    const t = Read.pickTheme((await getJson('themes/themes.json')).themes);
    if (!t) return;
    const base = `themes/${t.id}/`, slots = await getJson(base + 'slots.json');
    document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: base + 'theme.css' }));
    // Santa's voice (row …8115): themes.json names the room's voice.json; a room or a language without clips = bubbles only
    const voice = t.voice ? await getJson(base + t.voice).catch(() => null) : null;
    S.theme = { id: t.id, base, slots, voice: voice?.clips || null };
    if ((slots.wide?.guide || slots.tall?.guide) && store.get('be.guide') !== 'seen') S.guide = { at: 0 };   // first open on this device: Santa says hello (row …8115)
    if (S.route.view === 'library') render();
  } catch { /* no scene */ }
}
function savePlace(id, at, m) {
  const p = S.places[id];
  if (p && p.at === at && p.m === m) return;
  S.places[id] = { at, m, t: Date.now() };
  store.set('be.places', JSON.stringify(S.places));
}
function readScreen() {
  const { id } = S.route;
  const wrap = x => `<div class="rd-home"><header class="rd-top"><button class="rd-big soft" data-act="go" data-k="library">${esc(T('rdBack'))}</button></header>${x}</div>`;
  if (S.libError) return wrap(problem(S.libError, S.libError === 'loadFail' ? 'retry-lib' : null));
  if (!S.lib) return wrap(`<div class="loading">${esc(T('loading'))}</div>`);
  const entry = libEntry(id);
  if (!entry) return wrap(problem('notFound'));
  const B = S.books[id];
  if (!B || B.loading) return wrap(`<div class="loading">${esc(T('loading'))}</div>`);
  if (B.error) return wrap(problem(B.error, B.error === 'bookFail' ? 'retry-book' : null));
  const { book, story } = B, m = story.length, at = Math.min(S.route.at, m + 1), P = book.pictures || {};
  const shown0 = Read.shownLangs(book.languages, { device: S.shown[id], preset: entry.story, ui: S.ui });
  const rl = VC.on ? recLang(id, book, shown0) : null, shown = rl ? [rl] : shown0;   // record mode: one language
  // ▶ only where it can play: this page (the cover: page 1) has a voice in a shown language. Nothing dead on screen.
  const takes = VC.takes[id] || {}, heard = rl ? {} : heardTakes(id), listen = !rl && at <= m && shown.some(l => heard[takeKey(l, Math.max(1, at))]);
  const src = path => path ? B.dir + path : '';
  let page = { pic: src(P.covers?.front) };
  if (at >= 1 && at <= m) {
    const s = story[at - 1], k = String(s.number);
    page = { pic: src(P.colour?.[k] || P.small?.[k] || P.colouring?.[k]), title: s.title, text: s.text };
    // B8 …81f7: a page's sentences follow the take's own titles rule (a saved page shows what is in its recording);
    // a page not recorded yet follows the "Read the page titles" switch
    const nt = l => { if (!rl) return heard[takeKey(l, at)]?.noTitle === true; const R = recRun(id, at), pk = VC.pend[id]?.[takeKey(l, at)], tk = takes[takeKey(l, at)];
      return R ? R.noTitle : pk?.take ? pk.take.noTitle === true : !pk && tk ? tk.noTitle === true : !titlesOn(); };
    if (rl || listen) page.sent = Object.fromEntries(shown.map(l => [l, Voice.pageSentences(s, l, undefined, nt(l))]));
    if (rl && nt(rl) && Voice.hasTitle(s, rl)) page.skip = rl;
  }
  let voice = null;
  if (rl) {
    const noT = !titlesOn(), { done, missing } = Voice.recordedCount(takes, story, rl, noT), take = takes[takeKey(rl, at)];
    const run = recRun(id, at), pk = VC.pend[id]?.[takeKey(rl, at)], unkept = unkeptPages(id, rl);
    const state = at === 0 ? 'cover' : run ? 'running' : pk ? pk.state : take ? 'saved' : !page.sent?.[rl]?.length ? 'empty' : 'idle';
    const counts = Object.fromEntries(book.languages.map(l => { const c = Voice.recordedCount(takes, story, l, noT); return [l, { n: c.done.length, m: c.done.length + c.missing.length }]; }));
    voice = { mode: 'record', state, done, unkept, last: !!run && run.i >= run.n - 1, time: run ? Voice.clock(run.r.elapsed()) : '',
      note: VC.err || (state === 'unkept' ? (pk.why === 'blocked' ? 'rdVcBlocked' : 'rdVcUnkept') : '')
        || (state === 'saved' && Voice.takeFit(take, story[at - 1], rl) !== 'ok' ? 'rdVcChanged' : ''),
      // B8: what is recorded, shown (…81e8); Pause (…8140); the titles switch (…81f7)
      rl, counts, recN: run ? run.i : state === 'saved' || state === 'saving' ? Infinity : 0, dur: state === 'saved' ? Voice.clock(take.dur || 0) : '',
      playing: VC.play?.id === id && VC.play.at === at && !VC.play.paused,
      titles: story.some(p => Voice.hasTitle(p, rl)) ? { on: !noT } : null, locked: state === 'running' || state === 'saving',
      end: { n: done.length, m: done.length + missing.length, lang: langName(rl, book.languageNames), missing, list: listText(missing),
        unkept, ulist: listText(unkept), send: sendState(id), ab: abOwnCan(id, rl) } };
  } else if (listen) {
    const list = voiceList(id), cur = pickedVoice(id);
    voice = { mode: 'listen', playing: VC.play?.id === id && !VC.play.paused, offer: true,
      who: list.length > 1 ? { open: VC.who, cur: cur?.vid, list: list.map(v => ({ vid: v.vid, name: v.vid === ME_V ? T('rdVcMe') : v.name || T('someone') })) } : null };
  }
  else if (at > m) voice = { offer: true, ab: abCan(id) };
  savePlace(id, at, m);
  return Read.readerHtml({ T, esc, id, title: titleOf(book.titles, book.languages, shown[0]), at, m, page, shown, size: S.rsize, voice,
    langs: book.languages.map(l => ({ code: l, label: langName(l, book.languageNames) })), sizeOpen: S.rdSizeOpen, hint: false });
}
// Story fit (Owner 2026-12-02): when a page needs more than two screens, offer smaller words right then.
function checkFit() {
  const page = document.querySelector('.rd-page'), hint = document.querySelector('.rd-hint');
  if (!page || !hint) return;
  hint.hidden = !(Read.tooLong(page.scrollHeight, page.clientHeight) && S.rsize > 0 && !S.rdHintOff[S.route.id] && !S.rdSizeOpen);
}

// ---- Tell the story (job 3, v0.13.0 B6): record my own voice; Listen with the words lit up (voice.js, voiceio.js) ----
// Record mode is a mode of the reading page: one language, one take per page, kept on this device; the reader taps Next
// after each lit sentence (the timing). Listen plays the shown languages that have a voice, page after page.
const VC = S.vc;
const takeKey = (l, at) => `${l}/${at}`;
const recLang = (id, book, shown) => book.languages.includes(VC.lang[id]) ? VC.lang[id] : shown[0];
const langOfKey = k => k.slice(0, k.lastIndexOf('/'));
const hasVoiceIn = (takes, langs) => Object.keys(takes).some(k => langs.includes(langOfKey(k)));
const readAt = () => Math.min(S.route.at, (S.books[S.route.id]?.story?.length ?? 0) + 1);
const shownOf = id => Read.shownLangs(S.books[id].book.languages, { device: S.shown[id], preset: libEntry(id)?.story, ui: S.ui });
const recLangOf = id => recLang(id, S.books[id].book, shownOf(id));
const recRun = (id, at) => VC.run?.id === id && VC.run.at === at ? VC.run : null;
/** "Read the page titles" (B8 …81f7): on unless turned off on this device; for every book. */
const titlesOn = () => store.get('be.vc.titles') !== '0';
function listText(nums) {
  const a = nums.slice(0, 8).map(String);
  if (nums.length > 8) a.push('…');
  try { return new Intl.ListFormat(S.ui, { type: 'conjunction' }).format(a); } catch { return a.join(', '); }
}
async function loadTakes(id, again = false) {
  if (VC.takes[id] && !again) return;
  VC.takes[id] ||= {};
  // No IndexedDB (a private window) or the store blocked by another tab: nothing shown as recorded; the next page turn tries again
  try {
    const fresh = await VoiceIO.takes(id);
    // A forced refresh is used when revisiting Preview. Let the other tab's committed take replace this tab's stale cache.
    VC.takes[id] = again ? fresh : { ...fresh, ...VC.takes[id] };
    delete VC.tkFail[id];
  } catch { VC.tkFail[id] = true; return; }
  if (S.route.view === 'read' && S.route.id === id) render();
}
/** Pages of one language whose take is not confirmed kept on this device (B8 …8114): they say so and offer Try again. */
const unkeptPages = (id, l) => Object.entries(VC.pend[id] || {}).filter(([k, p]) => p.state === 'unkept' && langOfKey(k) === l)
  .map(([k]) => +k.slice(l.length + 1)).sort((a, b) => a - b);
/** Keep a take on this device. The page counts as recorded only once the store confirmed it; until then it shows Keeping…,
 *  and when that fails it stays "not kept" (never a red dot) with Try again. */
async function keepTake(id, l, at, take) {
  const k = takeKey(l, at), P = (VC.pend[id] ||= {});
  P[k] = { take, state: 'saving', why: '' };
  render();
  try { await VoiceIO.saveTake(id, l, at, take); }
  catch (e) {
    if (P[k]?.take === take) { P[k] = { take, state: 'unkept', why: e?.name === 'Blocked' ? 'blocked' : '' }; render(); }
    return;
  }
  if (P[k]?.take !== take) return;                                                     // recorded again meanwhile: that one counts
  delete P[k];
  (VC.takes[id] ||= {})[k] = take;
  if (VC.tkFail[id]) await loadTakes(id, true);                                        // the store works again: show what it held
  render();
}
function voiceRoute(prev, r) {
  if (S.ab && !((r.view === 'read' || (r.view === 'book' && S.ab.opts?.lay)) && r.id === S.ab.id)) S.ab = null;                       // Apple Books sheet: only over its book
  if (VC.run && !(r.view === 'read' && r.id === VC.run.id && r.at === VC.run.at)) dropRun();   // turned the page or left: the take goes
  if (!(r.view === 'read' && prev.view === 'read' && r.id === prev.id)) { stopListen(); if (VC.on) recOff(); }
  else if (VC.play && r.at !== VC.play.at) {
    if (VC.play.paused || VC.play.once) stopListen(); else listenPage(r.at, 0);           // turned by hand or by itself: read on
  }
  if (!(r.view === 'read' && r.id === prev.id)) VC.who = false;
  if (r.view === 'read' && r.id) { loadTakes(r.id, !!VC.tkFail[r.id]); loadVoices(r.id); }
}
// The lit sentence: classes only, no re-render (the page keeps its scroll); kept in view, smoothly unless motion is reduced.
function paintLit() {
  const lit = VC.lit;
  document.querySelectorAll('.rd-s.on').forEach(e => e.classList.remove('on'));
  if (!lit) { VC.litAt = ''; return; }
  const els = [...document.querySelectorAll(`.rd-s[data-l="${CSS.escape(lit.l)}"]`)].filter(e => lit.i < 0 || +e.dataset.i === lit.i);
  els.forEach(e => e.classList.add('on'));
  const where = `${S.route.at}/${lit.l}/${lit.i}`;
  if (els[0] && lit.i >= 0 && VC.litAt !== where) {
    VC.litAt = where;
    els[0].scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
}
// ---- Listen ----
let raf = 0;
function listenStart(id, at, langs, li = 0, from = null, once = false, own = false) {
  VoiceIO.unlock();                                                                    // inside the tap: iOS lets this element play on
  VC.play = { id, at, langs, li, once, paused: false, takes: own ? { ...VC.takes[id], ...pendTakes(id) } : heardTakes(id) };
  if (at === 0) return go(`read/${encodeURIComponent(id)}/1`, true);                   // ▶ on the cover: page 1 and read
  return listenPage(at, li, from);
}
async function listenPage(at, li, from = null) {
  const P = VC.play, story = P && S.books[P.id]?.story;
  if (!story) return stopListen();
  const takes = P.takes;
  while (li < P.langs.length && !takes[takeKey(P.langs[li], at)]) li++;
  if (at < 1 || at > story.length || li >= P.langs.length) { stopListen(); return render(); }   // The End, or a page with no voice
  const l = P.langs[li], take = takes[takeKey(l, at)], page = story[at - 1];
  const starts = Voice.takeStarts(take, page, l);                                      // the take's own titles rule (B8 …811d)
  Object.assign(P, { at, li, l, starts, paused: false });
  const t0 = from != null && starts ? starts[from] || 0 : 0, tok = ++VC.tok;
  VC.lit = { l, i: starts ? Voice.sentenceAt(starts, t0) : -1 };
  render();
  try {
    const blob = await blobOf(take);
    if (tok !== VC.tok || VC.play !== P) return;                                        // stopped or moved on while it loaded
    await VoiceIO.play(blob, t0);
    const nx = takes[takeKey(l, at + 1)]; if (nx?.src) blobOf(nx).catch(() => {});       // the next page is ready when this one ends
  } catch { if (tok === VC.tok && VC.play === P) { stopListen(); render(); toast(T('rdVcCantPlay')); } return; }
  VoiceIO.keepAwake(true);
  tick();
}
function tick() {
  cancelAnimationFrame(raf);
  const P = VC.play;
  if (!P || P.paused) return;
  const i = P.starts ? Voice.sentenceAt(P.starts, VoiceIO.player().currentTime) : -1;
  if (VC.lit?.i !== i || VC.lit?.l !== P.l) { VC.lit = { l: P.l, i }; paintLit(); }
  raf = requestAnimationFrame(tick);
}
function stopListen() {
  const P = VC.play;
  if (!P) return;
  clearTimeout(P.turning); cancelAnimationFrame(raf);
  VC.play = null; VC.lit = null; VC.tok++;
  VoiceIO.stopPlay();
  if (!VC.run) VoiceIO.keepAwake(false);
  paintLit();
}
function listenEnded() {
  const P = VC.play;
  if (!P) return;
  if (P.langs.slice(P.li + 1).some(l => P.takes[takeKey(l, P.at)])) return listenPage(P.at, P.li + 1);   // the next shown language
  if (P.once) { stopListen(); return render(); }
  VC.lit = null; paintLit(); cancelAnimationFrame(raf);
  P.turning = setTimeout(() => { if (VC.play === P) go(`read/${encodeURIComponent(P.id)}/${P.at + 1}`, true); }, 700);   // a short beat, then turn
}
VoiceIO.player().addEventListener('ended', () => { if (!VoiceIO.isSilent()) listenEnded(); });   // not the unlock silence
VoiceIO.player().addEventListener('error', () => { if (VC.play && !VC.play.paused && !VoiceIO.isSilent()) { stopListen(); render(); toast(T('rdVcCantPlay')); } });
/** The shown languages that have a voice on this book, in the order shown. */
function listenLangs(id) {
  const heard = heardTakes(id);
  return shownOf(id).filter(l => hasVoiceIn(heard, [l]));
}
function listenTap() {
  const id = S.route.id, at = readAt(), P = VC.play;
  if (P && P.at === at) {
    P.paused = !P.paused;
    if (P.paused) { VoiceIO.player().pause(); cancelAnimationFrame(raf); } else { VoiceIO.player().play().catch(() => {}); tick(); }   // a tap: no unlock needed
    return render();
  }
  stopListen();
  return listenStart(id, at, listenLangs(id));
}
function listenFrom(l, i) {                                     // a tap on a sentence: read from there
  const id = S.route.id, at = readAt(), langs = listenLangs(id);
  if (!heardTakes(id)[takeKey(l, at)] || !langs.includes(l)) return;
  stopListen();
  listenStart(id, at, langs, langs.indexOf(l), i);
}
// ---- Record ----
/** This page's take is still being kept on the device (Keeping…): the language and the titles switch wait. */
const recBusy = id => VC.pend[id]?.[takeKey(recLangOf(id), readAt())]?.state === 'saving';
const pendTakes = id => Object.fromEntries(Object.entries(VC.pend[id] || {}).filter(([, p]) => p.take).map(([k, p]) => [k, p.take]));
function recOn() { stopListen(); VC.on = true; VC.err = VoiceIO.support(); }
function recOff() { dropRun(); VC.on = false; VC.err = ''; VoiceIO.closeMic(); }
function dropRun() {
  const R = VC.run;
  if (!R) return;
  VC.run = null; VC.lit = null; clearInterval(VC.clock);
  R.r.cancel(); VoiceIO.keepAwake(false);
}
async function recStart() {
  if (VC.busy || VC.run) return;
  const id = S.route.id, B = S.books[id], at = readAt();
  if (!B?.story || at < 1 || at > B.story.length) return;
  if (VC.pend[id]?.[takeKey(recLangOf(id), at)]?.state === 'saving') return;
  const why = VoiceIO.support();
  if (why) { VC.err = why; return render(); }
  stopListen();
  const l = recLangOf(id), noTitle = !titlesOn();
  const n = Voice.pageSentences(B.story[at - 1], l, undefined, noTitle).length;
  if (!n) return;
  const r = VoiceIO.recorder(() => recDone(true));
  VC.busy = true;
  try { await r.start(); }
  catch (e) { VC.busy = false; VC.err = ['NotAllowedError', 'SecurityError'].includes(e?.name) ? 'rdVcAllow' : 'rdVcNoMic'; return render(); }
  VC.busy = false;
  if (!VC.on || S.route.view !== 'read' || S.route.id !== id || readAt() !== at) return r.cancel();   // moved on while the browser asked
  VC.err = '';
  VC.run = { id, at, l, n, i: 0, marks: [], r, noTitle };
  VC.lit = { l, i: 0 };
  VoiceIO.keepAwake(true);
  clearInterval(VC.clock);
  VC.clock = setInterval(() => { const t = document.querySelector('.rd-time b'); if (t && VC.run) t.textContent = Voice.clock(VC.run.r.elapsed()); }, 250);
  render();
}
function recNext() {
  const R = VC.run;
  if (!R) return;
  if (R.i >= R.n - 1) return recDone();
  R.marks.push(Math.round(R.r.elapsed() * 100) / 100); R.i++;
  VC.lit = { l: R.l, i: R.i };
  render();
}
async function recDone(limit = false) {
  const R = VC.run;
  if (!R) return;
  VC.run = null; VC.lit = null; clearInterval(VC.clock);
  const P = (VC.pend[R.id] ||= {}), k = takeKey(R.l, R.at), was = P[k], mark = { take: null, state: 'saving', why: '' };
  P[k] = mark; render();                                                               // Keeping… from the tap on
  const out = await R.r.stop();
  VoiceIO.keepAwake(false);
  if (!out) { if (P[k] === mark) { if (was) P[k] = was; else delete P[k]; } return render(); }
  let buf;
  try { buf = await out.blob.arrayBuffer(); }
  catch { if (P[k] === mark) { if (was) P[k] = was; else delete P[k]; } toast(T('rdVcCantPlay')); return render(); }   // Larry's note 1 on PR #25
  const take = { buf, mime: out.mime, dur: Math.round(out.dur * 100) / 100, marks: R.marks, n: R.n,
    hash: Voice.textHash(S.books[R.id].story[R.at - 1], R.l, R.noTitle), at: new Date().toISOString(), up: false, ...(R.noTitle ? { noTitle: true } : {}) };
  if (limit) toast(T('rdVcFull'));
  await keepTake(R.id, R.l, R.at, take);
}

// ---- Voices on the server (PR 2b): a Library book's voices.json; the voice Listen plays; Send / Remove my voice ----
// Listen plays one voice at a time: "Me" (this device's takes over the ones I sent) or a voice the author added to the book.
// Admins also hear a sent voice they opened from Sent back. The sample book and a copy without a server: this device only.
const ME_V = 'me';
const onServer = id => !S.sample && S.libBase === 'library/' && !!libEntry(id);
const myServer = id => (VC.voices[id] || []).find(v => v.mine) || null;
const isAdmin = () => S.acct && S.acct !== 'none' && S.acct.role === 'admin';
async function loadVoices(id, force = false) {
  if (!onServer(id) || (VC.voices[id] && !force)) return;
  VC.voices[id] ||= [];
  try {
    const r = await fetch(`library/${encodeURIComponent(id)}/voices.json`, { cache: 'no-store', credentials: 'same-origin' });
    if (r.ok) VC.voices[id] = (await r.json()).voices || [];
  } catch { /* offline: this device's takes only */ }
  if (S.route.view === 'read' && S.route.id === id) render();
}
/** One voice's pages as takes: { 'lang/page': { dur, marks, n, hash, src } } (the take itself is fetched when it plays). */
function remoteTakes(id, v) {
  const out = {};
  for (const [l, x] of Object.entries(v?.langs || {})) for (const [n, p] of Object.entries(x?.pages || {}))
    out[takeKey(l, +n)] = { ...p, src: `library/${encodeURIComponent(id)}/voices/${v.vid}/${encodeURIComponent(l)}/${n}.${p.f}?v=${encodeURIComponent(p.at || '')}` };   // ?v: a page recorded again is never the old audio from the cache
  return out;
}
/** The voices a reader can pick for Listen, mine first. */
function voiceList(id) {
  const mine = myServer(id), out = [];
  if (Object.keys(VC.takes[id] || {}).length || Object.keys(remoteTakes(id, mine)).length) out.push({ vid: ME_V });
  for (const v of VC.voices[id] || []) if (!v.mine && (!v.state || v.state === 'on' || v.vid === VC.pick[id])) out.push(v);
  return out;
}
function pickedVoice(id) {
  const list = voiceList(id), want = VC.pick[id] || store.get('be.vc.' + id);
  return list.find(v => v.vid === want) || list[0] || null;
}
function heardTakes(id) {
  const v = pickedVoice(id);
  if (!v) return {};
  return v.vid === ME_V ? { ...remoteTakes(id, myServer(id)), ...(VC.takes[id] || {}) } : remoteTakes(id, v);
}
function blobOf(take) {
  if (take.blob || take.buf) return Promise.resolve(VoiceIO.takeBlob(take));
  return VC.blobs[take.src] ||= fetch(take.src, { credentials: 'same-origin' })
    .then(r => { if (!r.ok) throw new Error('voice-' + r.status); return r.blob(); })
    .catch(e => { delete VC.blobs[take.src]; throw e; });
}
/** My takes on this device that the server does not have yet (all of them when the server has no voice of mine). */
function unsent(id) {
  const all = Object.entries(VC.takes[id] || {}), mine = myServer(id);
  return mine ? all.filter(([, t]) => !t.up) : all;
}
/** The End in record mode, the Send part: { can, admin, state, pending, busy: { n, m } | null, any, ask }. */
function sendState(id) {
  const mine = myServer(id), any = !!Object.keys(VC.takes[id] || {}).length || !!mine;
  return { can: onServer(id), admin: !!isAdmin(), state: mine?.state || 'none',
    pending: unsent(id).length || +(mine?.state === 'draft'),   // on the server but not sent (or recorded again after the author added it)
    busy: VC.send?.id === id ? VC.send : null, any, ask: VC.ask };
}
async function sendVoice(id) {
  if (VC.send || !onServer(id)) return;
  const todo = unsent(id);
  VC.send = { id, n: 0, m: todo.length }; render();
  try {
    for (const [k, t] of todo) {
      const l = langOfKey(k), n = +k.slice(l.length + 1);
      const meta = { dur: t.dur, marks: t.marks.map(x => Math.min(x, t.dur)), n: t.n, hash: t.hash, ...(t.noTitle === true ? { noTitle: true } : {}) };
      const r = await fetch(`api/voice/${encodeURIComponent(id)}/${encodeURIComponent(l)}/${n}`, { method: 'PUT', credentials: 'same-origin', cache: 'no-store',
        headers: { 'content-type': t.mime || 'application/octet-stream', 'x-voice-meta': encodeURIComponent(JSON.stringify(meta)) }, body: VoiceIO.takeBlob(t) });
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw fail(d.error || 'upload'); }
      t.up = true;
      try { await VoiceIO.saveTake(id, l, n, t); } catch { /* sent; only the mark on this device is lost */ }
      VC.send.n++; render();
    }
    await api('POST', `api/voice/${encodeURIComponent(id)}`, { action: 'send' });
    toast(T(isAdmin() ? 'rdVcOnT' : 'rdVcSentT'));
  } catch (e) {
    toast(T(e.code === 'too-many-voices' || e.code === 'too-many-takes' ? 'rdVcTooMany' : 'rdVcSendFail'));
  }
  VC.send = null;
  await loadVoices(id, true);
  render();
}
async function removeVoice(id) {
  if (VC.send) return;
  VC.send = { id, n: 0, m: 0 };
  try { if (myServer(id)) await api('POST', `api/voice/${encodeURIComponent(id)}`, { action: 'remove' }); }
  catch (e) { VC.send = null; VC.ask = false; toast(T('rdVcSendFail')); return render(); }
  stopListen();
  for (const k of Object.keys(VC.takes[id] || {})) {
    const l = langOfKey(k);
    try { await VoiceIO.dropTake(id, l, +k.slice(l.length + 1)); } catch { /* no IndexedDB here: nothing was kept */ }
  }
  VC.takes[id] = {}; VC.send = null; VC.ask = false;
  if (onServer(id)) await loadVoices(id, true);
  toast(T('rdVcRemovedT'));
  render();
}
// ---- Admin: voices readers sent (Settings → Sent back) and voices on each Library book (Library books) ----
async function loadAdminVoices() {
  try { S.aVoices = (await api('GET', 'api/admin/voices')).voices; S.aVoicesErr = null; } catch (e) { S.aVoicesErr = e.code; }
  render();
}
async function adminVoice(id, vid, action) {
  const v = S.aVoices?.find(x => x.id === id && x.vid === vid);
  if (!v || S.pBusy) return;
  S.pBusy = true; render();
  try {
    await api('POST', 'api/admin/voices', { id, vid, action });
    if (action === 'add') toast(T('vcAddedT', { name: v.name || T('someone') }));
    else { toast(T('vcRemovedT')); S.avRemove = null; }
    delete VC.voices[id];
  } catch (e) { toast(errText(e.code)); }
  S.pBusy = false;
  await loadAdminVoices();
}
const voiceWho = v => v.name || T('someone');
function voiceRows() {
  const rows = (S.aVoices || []).filter(v => v.state === 'sent');
  return rows.map(v => {
    const b = S.aBooks?.find(x => x.id === v.id), langs = Object.entries(v.langs || {}).filter(([, n]) => n)
      .map(([l, n]) => T('vcPagesN', { lang: langName(l, b?.languageNames), n })).join(' · ');
    return `<li class="prs vcrow"><div class="pm"><b>🎤 ${esc(T('vcSentRow', { name: voiceWho(v), title: v.title }))}</b>
      <span class="muted">${esc(langs)}</span>
      <span class="tags"><span class="muted tiny">${esc(new Date(v.sentAt || v.at).toLocaleString(S.ui))}</span></span>
      ${v.webm ? `<span class="muted tiny">${esc(T('vcWebm'))}</span>` : ''}</div>
      <div class="pa"><button class="btn" data-act="av-listen" data-k="${esc(v.id)}" data-v="${esc(v.vid)}">${esc(T('rdVcListen'))}</button><button class="btn primary" data-act="av-add" data-k="${esc(v.id)}" data-v="${esc(v.vid)}" ${S.pBusy ? 'disabled' : ''}>${esc(T('vcAdd'))}</button><button class="btn danger" data-act="av-remove" data-k="${esc(v.id)}" data-v="${esc(v.vid)}" ${S.pBusy ? 'disabled' : ''}>${esc(T('vcRemove'))}</button></div></li>`;
  });
}
function bookVoiceChips(id) {
  const on = (S.aVoices || []).filter(v => v.id === id && v.state === 'on');
  return on.length ? `<span class="tags vctags" role="group" aria-label="${esc(T('vcOnBook'))}">${on.map(v =>
    `<button class="chip vchip" data-act="av-remove" data-k="${esc(id)}" data-v="${esc(v.vid)}" aria-label="${esc(T('vcChipRemove', { name: voiceWho(v) }))}">🎤 ${esc(voiceWho(v))} <span aria-hidden="true">✕</span></button>`).join('')}</span>` : '';
}
function voiceRemoveSheet() {
  const R = S.avRemove, v = R && S.aVoices?.find(x => x.id === R.id && x.vid === R.vid);
  if (!v || S.route.view !== 'settings') return '';
  return `<div class="sheetbox" data-act="av-remove-no"><section class="card" role="alertdialog" aria-modal="true" aria-labelledby="vh" aria-describedby="vp" data-stop="1">
    <h2 id="vh">${esc(T('vcRemoveQ', { name: voiceWho(v), title: v.title }))}</h2><p id="vp">${esc(T('vcRemoveHelp'))}</p>
    <div class="sheetacts"><button class="btn bigbtn" data-act="av-remove-no">${esc(T('cancel'))}</button><button class="btn bigbtn danger-solid" data-act="av-remove-yes" ${S.pBusy ? 'disabled aria-busy="true"' : ''}>${esc(T('vcRemove'))}</button></div></section></div>`;
}

// ---- Listen in Apple Books (job 3, v0.14.0 B7, epub.js): what Listen plays now (the picked voice, the shown languages)
// as a fixed-layout ePUB with Read Aloud. Made on this device: nothing new is stored on the server. Only on Apple devices,
// where Books is. The file name, the pages and the notes come from the takes' own bytes (AAC plays in Books; Opus/WebM not).
const appleDevice = () => /iP(ad|hone|od)|Macintosh/.test(navigator.userAgent);
const abCan = id => appleDevice() && voiceList(id).length > 0 && listenLangs(id).length > 0;
/** My own voice (this device over what I sent), whatever Listen would pick. */
const ownTakes = id => ({ ...remoteTakes(id, myServer(id)), ...(VC.takes[id] || {}) });
/** The End in record mode (B8 …8135): my voice in the record language, once at least one page of it is recorded. */
const abOwnCan = (id, l) => appleDevice() && hasVoiceIn(ownTakes(id), [l]);
const abPlayable = codec => codec === 'mp4a' || (!!globalThis.BE_TEST_ANY_MP4 && !!codec);   // the QA's Chromium has no AAC encoder
const fileSafe = s => String(s).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'book';
/** The shelf book as its ePUB layout shows it (Layout tab, Format = EPUB; row …8157): the words with her changes, the
 *  layout's languages, its pictures (colour, colouring or none) and covers (colour or line art). want = [[which, path]]. */
function laySource(rec, target = layoutTarget(rec)) {
  const st = layoutSettings(rec, target), eff = LS.effective(TB.template(baseId(rec, target)), st.look);
  const story = rec.story.map(s => ({ number: s.number,
    title: Object.fromEntries(rec.book.languages.map(l => [l, Work.value(rec, s.number, 'title', l)])),
    text: Object.fromEntries(rec.book.languages.map(l => [l, Work.value(rec, s.number, 'text', l)])) }));
  const P = rec.book.pictures || {}, cv = eff.covers || {}, want = [];
  const main = (eff.pictures || {}).main || (eff.picture_style === 'lineart' ? 'colouring' : 'main');
  const front = (cv.front === 'line' && P.lineart?.front) || P.covers?.front, back = (cv.back === 'line' && P.lineart?.back) || P.covers?.back;
  if (front) want.push(['front', front]);
  story.forEach((s, i) => { const k = String(s.number), p = main === 'none' ? null : main === 'colouring' ? P.colouring?.[k] : P.colour?.[k]; if (p) want.push([i + 1, p]); });
  if (back) want.push(['back', back]);
  return { book: rec.book, story, shown: st.languages.filter(l => rec.book.languages.includes(l)), want };
}
// opts = { own: true, langs: [l] }: my voice in that language (record mode's The End); { lay: true }: the shelf book in
// its ePUB layout (the Layout tab's Export), with the voice Listen plays for it, or without sound when it has none.
async function abMake(id, opts = null) {
  const lay = !!opts?.lay, rec = lay && S.mine?.rec?.id === id ? S.mine.rec : null, B = lay ? rec && laySource(rec) : S.books[id];
  if (!B?.story) return;
  const own = !!opts?.own, tok = {}, story = B.story, shown = lay ? B.shown : own ? opts.langs : shownOf(id);
  const live = () => S.ab?.tok === tok;
  S.ab = { id, tok, opts, step: 'making', n: 0, m: 0, who: '', langs: [] };
  if (lay) {                                    // the Layout tab has not read this book's voices yet
    render();
    await Promise.all([loadTakes(id, true), loadVoices(id, true)]).catch(() => {});
    if (!live()) return;
  }
  const heard = own ? ownTakes(id) : heardTakes(id), v = own ? { vid: ME_V } : pickedVoice(id);
  const narrator = !v ? '' : v.vid === ME_V ? acctName() || S.me?.nick || '' : v.name || '';
  Object.assign(S.ab, { who: !v ? '' : v.vid === ME_V ? T('rdVcMe') : narrator || T('someone'),
    langs: shown.filter(l => hasVoiceIn(heard, [l])).map(l => langName(l, B.book.languageNames)) });
  render();
  try {
    const keys = Object.keys(heard).filter(k => { const l = langOfKey(k), n = +k.slice(l.length + 1); return shown.includes(l) && n >= 1 && n <= story.length; });
    const P = B.book.pictures || {}, want = lay ? B.want : [];
    if (!lay) {
      if (P.covers?.front) want.push(['front', P.covers.front]);
      story.forEach((s, i) => { const k = String(s.number), p = P.colour?.[k] || P.small?.[k] || P.colouring?.[k]; if (p) want.push([i + 1, p]); });
      if (P.covers?.back) want.push(['back', P.covers.back]);
    }
    S.ab.m = keys.length + want.length; render();
    const step = () => { if (live()) { S.ab.n++; render(); } };
    const audio = {}, playable = new Set();
    for (const k of keys) {
      const f = flatMp4(new Uint8Array(await (await blobOf(heard[k])).arrayBuffer()));
      if (!live()) return;
      if (abPlayable(f.codec)) { audio[k] = { bytes: f.bytes, dur: f.dur || heard[k].dur }; playable.add(k); }
      step();
    }
    const info = Epub.plan({ story, shown, heard, playable, noTitle: !titlesOn() });
    if (!info.pages.length && !lay) { S.ab = { ...S.ab, step: 'none', info }; return render(); }
    const quiet = !info.pages.length;           // the Layout tab's file goes out all the same, without sound
    const pics = { pages: {} }, nopic = [];
    for (const [which, path] of want) {
      let bytes;
      if (lay) {                                // the shelf's own copy of the picture; one that is gone leaves its page without
        const blob = await Shelf.file(id, path);
        bytes = blob ? new Uint8Array(await blob.arrayBuffer()) : null;
      } else {
        const r = await fetch(B.dir + path, { credentials: 'same-origin' });
        if (!r.ok) throw new Error('pic-' + r.status);
        bytes = new Uint8Array(await r.arrayBuffer());
      }
      if (!live()) return;
      const pic = bytes && { path: `img/${which === 'front' || which === 'back' ? which : 'p' + which}.${(path.split('.').pop() || 'jpg').toLowerCase()}`, bytes };
      if (!pic) { if (typeof which === 'number') nopic.push(which); step(); continue; }   // named in the sheet (Larry, PR #51)
      if (which === 'front' || which === 'back') pics[which] = pic; else pics.pages[which] = pic;
      step();
    }
    const { size, cuts } = abMeasure(story, shown, pics, heard);
    const title = titleOf(B.book.titles, B.book.languages, shown[0]);
    const files = Epub.epubFiles({ bookId: id, vid: v?.vid || '', title, shown, story, takes: heard, audio, pics, cuts, size, narrator: quiet ? '' : narrator,
      labels: { cover: T('rdCover'), page: n => T('rdPage', { n, m: story.length }), play: T('abPlay') }, modified: new Date().toISOString().replace(/\.\d+Z$/, 'Z') });
    const blob = new Blob([zipStore(files)], { type: 'application/epub+zip' });
    if (!live()) return;
    Object.assign(S.ab, { step: 'ready', info, blob, quiet, nopic, name: fileSafe(`${title}${narrator && !quiet ? ` (${narrator})` : ''}`) + '.epub' });
  } catch { if (!live()) return; S.ab.step = 'fail'; }
  render();
}
/** The type size for the whole book and the pages cut over two sheets, measured here in a hidden 1200×800 page with the
 *  file's own stylesheet (this is an Apple device: its fonts are the ones Books uses). 6 % of the height is kept spare. */
function abMeasure(story, shown, pics, takes = {}) {
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-30000px;top:0;width:${Epub.W}px;height:${Epub.H}px;overflow:hidden;visibility:hidden;pointer-events:none`;
  host.setAttribute('aria-hidden', 'true');
  document.body.append(host);
  const root = host.attachShadow({ mode: 'open' }), SPARE = 0.94;
  const all = story.map((p, i) => Epub.units(p, shown, Epub.skipOf(takes, shown, i + 1)));
  let css = -1;
  const fits = (size, n, units, pic) => {
    if (css !== size) {
      root.innerHTML = `<style>${Epub.css(size).replace(/html, body \{/, '.bd {').replace(/\nbody \{/, '\n.bd {')}</style><div id="pg"></div>`;
      css = size;
    }
    const sh = { kind: 'page', n, file: 'x', pic, units };
    root.getElementById('pg').outerHTML = Epub.bodyHtml(sh, {}).replace(/^<body class="/, '<div id="pg" class="bd ').replace(/<\/body>$/, '</div>').replace(/<img [^>]*\/>/g, '<i></i>');
    const box = root.querySelector('.words'), inner = root.querySelector('.in');
    return !!inner && inner.offsetHeight <= box.clientHeight * SPARE && inner.scrollWidth <= box.clientWidth + 1;
  };
  try {
    const size = Epub.pickSize(s => all.every((u, i) => fits(s, i + 1, u, pics.pages[i + 1] || null)));
    const cuts = {};
    all.forEach((u, i) => {
      const n = i + 1, pic = pics.pages[n] || null;
      if (!fits(size, n, u, pic)) cuts[n] = Epub.cutUnits(u.length, (a, b, first) => fits(size, n, u.slice(a, b), first ? pic : null));
    });
    return { size, cuts };
  } finally { host.remove(); }
}
async function abSave() {
  const A = S.ab;
  if (!A?.blob) return;
  const r = await saveFile(A.name, A.blob, 'application/epub+zip');
  if (r === 'saved' && S.ab === A) { S.ab = null; render(); toast(T('abDone')); }
}
function abSheet() {
  const A = S.ab;
  if (!A) return '';
  const I = A.info, lay = !!A.opts?.lay, rec = lay && S.mine?.rec?.id === A.id ? S.mine.rec : null;
  // The Layout tab's file with no voice in it: the languages it shows, and a line that it has no sound yet.
  const what = A.quiet ? (rec ? layoutSettings(rec).languages.map(l => langName(l, rec.book.languageNames)).join(', ') : '')
    : [A.who, A.langs.join(', '), I ? T('abPages', { n: I.pages.length, m: I.pages.length + I.silent.length + I.missing.length }) : ''].filter(Boolean).join(' · ');
  const note = (list, one, many) => list?.length ? `<p class="abnote">${esc(T(list.length === 1 ? one : many, { list: listText(list) }))}</p>` : '';
  let body = '', acts;
  const close = label => `<button class="btn bigbtn" data-act="ab-close">${esc(T(label))}</button>`;
  if (A.step === 'making') {
    body = `<p class="abbusy" role="status">${esc(T('abMaking', { n: A.n, m: A.m || '…' }))}</p>`;
    acts = close('cancel') + `<button class="btn primary bigbtn" disabled aria-busy="true">${esc(T('abOpen'))}</button>`;
  } else if (A.step === 'fail') {
    body = `<p role="alert">${esc(T('abFail'))}</p>`;
    acts = close('cancel') + `<button class="btn primary bigbtn" data-act="ab-retry">${esc(T('tryAgain'))}</button>`;
  } else if (A.step === 'none') {
    body = `<p role="status">${esc(T('abNone'))}</p>`;
    acts = close('done');
  } else {
    // No sound in the file: no voice at all (say so), or one Apple Books cannot play (name those pages, as the reader's sheet does).
    body = A.quiet && !I.silent.length ? `<p class="abnote" id="ab-quiet">${esc(T('abQuiet'))}</p>`
      : note(I.silent, 'abSilent1', 'abSilentN') + (A.quiet ? '' : note(I.missing, 'rdVcMissing1', 'rdVcMissingN'));
    body += note(A.nopic, 'abNoPic1', 'abNoPicN');
    acts = close('cancel') + `<button class="btn primary bigbtn" data-act="ab-save">${esc(T('abOpen'))}</button>`;
  }
  return `<div class="sheetbox" data-act="ab-close"><section class="card absheet" role="dialog" aria-modal="true" aria-labelledby="abh" data-stop="1">
    <h2 id="abh">${esc(T(lay ? 'lsFmtEpub' : 'abBtn'))}</h2><p class="abwhat">${esc(what)}</p>${body}
    <div class="sheetacts">${acts}</div>${A.step === 'ready' ? `<p class="tiny muted abhow">${esc(T(iosSafari() ? 'abHow' : 'abHowDl'))}</p>` : ''}</section></div>`;
}

const folderColour = i => `hsl(${30 + i * 140} 45% 55%)`;
// Home tools (eBooks' renderMenu): view pills, Sort by, state chips. This browser's own choices.
const bookState = b => !b.opened ? 'new' : b.sent ? 'sent' : (({ c, n, note }) => c || n || note)(Work.counts(b)) ? 'changed' : 'none';
const HOME_SORTS = ['changed', 'title', 'added'], HOME_FILTERS = ['all', 'none', 'changed', 'sent'];
const ago = iso => {
  const s = (Date.now() - new Date(iso)) / 1000;
  if (!(s >= 0)) return '';
  const R = new Intl.RelativeTimeFormat(S.ui, { numeric: 'auto' });
  return s < 3600 ? R.format(-Math.max(1, Math.floor(s / 60)), 'minute') : s < 86400 ? R.format(-Math.floor(s / 3600), 'hour') : s < 7 * 86400 ? R.format(-Math.floor(s / 86400), 'day') : when(iso);
};
function homeTools(extra = '') {
  const h = S.home;
  return `<div class="hometools">
    <div class="pills" role="group" aria-label="${esc(T('hView'))}">${[['shelves', 'hShelves'], ['all', 'hAll']].map(([k, l]) =>
      `<button class="pill" aria-pressed="${h.view === k}" data-act="home-view" data-k="${k}">${esc(T(l))}</button>`).join('')}</div>
    <label class="sortby">${esc(T('sortBy'))} <select class="box" id="home-sort">${HOME_SORTS.map(k => `<option value="${k}" ${h.sort === k ? 'selected' : ''}>${esc(T('sort_' + k))}</option>`).join('')}</select></label>
    <div class="fchips" role="group" aria-label="${esc(T('hShow'))}">${HOME_FILTERS.map(k =>
      `<button class="fchip st-${k}" aria-pressed="${h.filter === k}" data-act="home-filter" data-k="${k}">${k === 'all' ? '' : '<i></i>'}${esc(T(k === 'all' ? 'fAll' : 'f_' + k))}</button>`).join('')}</div>${extra}</div>`;
}
function shelfCard(b, c = COVER_C) {
  const title = titleOf(b.titles, b.languages, S.ui), picked = S.picked.has(b.id), st = bookState(b);
  const badge = st === 'new' ? T('isNew') : st === 'changed' ? T('f_changed') : st === 'sent' ? (b.sent.kind === 'final' ? T('stApprovedB') : T('f_sent')) : '';
  const status = st === 'new' ? T('stNew') : b.sent ? sentText(b.sent) : countText(Work.counts(b)) || T('stNone');
  const left = b.opened && (b.changed || b.added) ? `<span class="bk-l">${esc(T('leftOff', { t: ago(b.changed || b.added) }))}</span>` : '';
  const inner = `${coverOf(S.covers[b.id], title)}${badge ? `<span class="badge">${esc(badge)}</span>` : ''}${S.selecting ? `<span class="pickbox" aria-hidden="true">${picked ? '✓' : ''}</span>` : ''}</span>
    <span class="bk-t">${esc(title)}</span><span class="bk-s">${esc(status)}</span>${left}`;
  return `<button class="bk st-${st}" style="--c:${c}" data-act="${S.selecting ? 'pick' : 'open-mine'}" data-k="${esc(b.id)}"${S.selecting ? ` aria-pressed="${picked}"` : ''}>${inner}</button>`;
}
// eBooks' folded shelf: one book-like "folder", the first covers fanned out behind it.
function shelfFolder(name, key, c, bs) {
  const fan = bs.filter(b => S.covers[b.id]).slice(0, 3);
  const counts = HOME_FILTERS.slice(1).map(k => [k, bs.filter(b => (bookState(b) === 'new' ? 'none' : bookState(b)) === k).length]).filter(x => x[1]);
  return `<button class="folder" data-act="fold" data-k="${esc(key)}" style="--c:${c}" aria-expanded="false">
    <span class="fan">${fan.map((b, i) => `<img class="f${i}" src="${esc(S.covers[b.id])}" alt="" loading="lazy">`).join('')}
      <span class="scv"><span class="scv-n">${esc(name)}</span><span class="scv-c">${esc(T(bs.length === 1 ? 'books1' : 'booksN', { n: bs.length }))}</span></span></span>
    <span class="fstates">${counts.map(([k, n]) => `<span class="fst st-${k}"><i></i>${n} ${esc(T('f_' + k).toLowerCase())}</span>`).join('')}</span>
    <span class="fopen">${esc(T('openShelf'))} ›</span></button>`;
}
function shelfView() {
  if (!S.shelf) return `<div class="loading">${esc(T('loading'))}</div>`;
  if (S.shelfError) return problem(S.shelfError);
  const h = S.home;
  const head = (tools) => `<div class="home-h"><h1>${esc(T('myShelf'))}</h1>${tools}</div>`;
  if (!S.shelf.length) return `<div class="home">${head('')}${Make.ownShelf()}<div class="emptybox"><p>${esc(T('shelfEmpty'))}</p><div class="row mk-empty"><button class="btn primary bigbtn" data-act="go" data-k="library">${ICON_LIB}${esc(T('goLibrary'))}</button>${Make.tile()}</div></div></div>`;
  const ttl = b => titleOf(b.titles, b.languages, S.ui);
  const by = { title: (a, b) => ttl(a).localeCompare(ttl(b), S.ui), added: (a, b) => (b.added || '').localeCompare(a.added || ''),
    changed: (a, b) => (b.changed || b.added || '').localeCompare(a.changed || a.added || '') }[h.sort] || (() => 0);
  const keep = b => h.filter === 'all' || (h.filter === 'none' ? ['none', 'new'].includes(bookState(b)) : bookState(b) === h.filter);
  const nothing = `<div class="muted small empty">${esc(T('hNone'))}</div>`;
  const tile = () => S.selecting ? '' : `<button class="addtile" data-act="go" data-k="library"><span class="plus" aria-hidden="true">+</span>${esc(T('addFromLib'))}<small>${esc(T('addFromLibS'))}</small></button>${Make.tile()}`;
  const covers = (bs, c, withTile) => `<div class="covers">${bs.map(b => shelfCard(b, c)).join('') || nothing}${withTile ? tile() : ''}</div>`;
  let body;
  if (h.view === 'all' || !S.folders.length) {
    const bs = S.shelf.filter(keep).sort(by);
    body = `<section class="shelf">${h.view === 'all' ? `<div class="shelf-h"><b>${esc(T('hAll'))}</b><span class="muted">· ${esc(T(bs.length === 1 ? 'books1' : 'booksN', { n: bs.length }))}</span></div>` : ''}${covers(bs, COVER_C, true)}</section>`;
  } else {
    const groups = [...S.folders.map((f, i) => [f, f, folderColour(i)]), ['', '_', COVER_C]];
    body = groups.map(([f, key, c]) => {
      const all = S.shelf.filter(b => (b.folder || '') === f);
      if (!f && !all.length && S.selecting) return '';
      const folded = !!S.closed[key], name = f || T('noFolder');
      const head = `<div class="shelf-h"><button class="foldbtn" data-act="fold" data-k="${esc(key)}" aria-expanded="${!folded}"><span class="chev">${folded ? '▸' : '▾'}</span><span class="dot" style="background:${c}"></span><b>${esc(name)}</b><span class="muted">· ${esc(T(all.length === 1 ? 'books1' : 'booksN', { n: all.length }))}</span></button></div>`;
      if (folded && all.length) return `<section class="shelf folded">${head}${shelfFolder(name, key, c, all)}</section>`;
      return `<section class="shelf">${head}${covers(all.filter(keep).sort(by), c, !f)}</section>`;
    }).join('');
  }
  const sel = S.selecting
    ? `<div class="row"><span class="grow">${esc(T('pickSome'))}</span><button class="btn" data-act="select-off">${esc(T('done'))}</button></div>`
    : `<button class="btn selbtn" data-act="select-on">${ICON_CHECK}${esc(T('select'))}</button>`;
  return `<div class="home">${head(homeTools(S.selecting ? '' : sel))}${S.selecting ? sel : ''}${S.selecting ? '' : Make.ownShelf()}${body}<p class="small muted homefoot">${esc(T('keep'))}</p></div>`;
}
function actBar() {
  if (!S.selecting || S.route.view !== 'shelf') return '';
  const n = S.picked.size, dis = n ? '' : 'disabled';
  return `<div class="actbar"><div class="in"><span class="cnt" aria-live="polite">${esc(T(n === 0 ? 'nSel0' : n === 1 ? 'nSel1' : 'nSelN', { n }))}</span><div class="acts">
    <button class="btn" data-act="act-move" ${dis}>${esc(T('moveTo'))}…</button><button class="btn" data-act="act-export" ${dis}>${esc(T('exportA'))}</button>
    <button class="btn" data-act="act-send" ${dis}>${esc(T('sendBack'))}</button><button class="btn danger" data-act="act-delete" ${dis}>${esc(T('del'))}</button></div></div></div>`;
}
function shelfSheet() {
  if (S.sheet === 'move') {
    return `<div class="sheetbox" data-act="sheet-close"><section class="card" role="dialog" aria-modal="true" aria-labelledby="mh" data-stop="1">
      <div class="sheethead"><h2 id="mh">${esc(T('moveTitle'))}</h2><button class="btn" data-act="sheet-close">${esc(T('cancel'))}</button></div>
      <div class="movelist">${S.folders.map((f, i) => `<button data-act="move-to" data-k="${esc(f)}"><span class="dot" style="background:${folderColour(i)}" aria-hidden="true"></span>${esc(f)}</button>`).join('')}<button data-act="move-to" data-k="">${esc(T('noFolder'))}</button></div>
      <div class="newf"><input id="nf" maxlength="40" autocomplete="off" placeholder="${esc(T('folderPh'))}" aria-label="${esc(T('folderPh'))}"><button class="btn primary" data-act="create-folder">${esc(T('createMove'))}</button></div></section></div>`;
  }
  if (S.sheet === 'delete') {
    const n = S.picked.size;
    return `<div class="sheetbox" data-act="sheet-close"><section class="card" role="alertdialog" aria-modal="true" aria-labelledby="dh" aria-describedby="dp" data-stop="1">
      <h2 id="dh">${esc(T(n === 1 ? 'delTitle1' : 'delTitleN', { n }))}</h2><p id="dp">${esc(T('delHelp'))}</p>
      <div class="sheetacts"><button class="btn bigbtn" data-act="sheet-close">${esc(T('cancel'))}</button><button class="btn bigbtn danger-solid" data-act="del-yes">${esc(T('del'))}</button></div></section></div>`;
  }
  return '';
}

// ---- Settings: the account, and for admins the People list (who may sign in) ----
// The server (functions/) checks Book Editor's own sign-in (passcode, or Google / email code via /sso) on every call;
// this screen only shows what it answers.
// Where there is no server (public demo, a local copy) api/me is missing and the screen says sign-in is not used.
async function api(method, path, body) {
  const r = await fetch(path, { method, cache: 'no-store', credentials: 'same-origin',
    headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
  const isJson = (r.headers.get('content-type') || '').includes('application/json');
  const d = isJson ? await r.json().catch(() => ({})) : {};
  if (r.status === 401 && d.error === 'signed-out') { location.href = '/signin/?next=' + encodeURIComponent(location.pathname) + location.hash; throw Object.assign(new Error('signed-out'), { code: 'signed-out' }); }
  if (!r.ok || !isJson) { const e = new Error(d.error || `http-${r.status}`); e.code = d.error || (isJson ? 'server' : 'none'); e.status = r.status; throw e; }
  return d;
}
const errText = code => UI.en['err_' + String(code).replace(/-/g, '_')] ? T('err_' + code.replace(/-/g, '_')) : T('saveFail');
async function loadAccount() {
  if (S.acct && S.acct !== 'none') { if (S.acct.role === 'admin') { if (!S.people) loadPeople(); loadAdminBooks(); loadInbox(); loadAdminVoices(); loadTplKit(); } return; }
  try { S.acct = await api('GET', 'api/me'); } catch { S.acct = 'none'; }
  if (S.acct !== 'none' && S.acct.role === 'admin') { loadAdminBooks(); loadInbox(); loadAdminVoices(); loadTplKit(); return loadPeople(); }
  render();
}
async function loadPeople() {
  try { S.people = await api('GET', 'api/admin/people'); S.peopleErr = null; } catch (e) { S.peopleErr = e.code; }
  render();
}
const keepForm = () => { const e = document.getElementById('pemail'), n = document.getElementById('pname'); if (e) S.pForm.email = e.value; if (n) S.pForm.name = n.value; };
async function savePerson() {
  keepForm();
  const f = S.pForm, email = f.email.trim().toLowerCase(), name = f.name.trim();
  f.email = email;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast(errText('bad-email')); return document.getElementById('pemail')?.focus(); }
  if (name.length < 2) { toast(errText('name-needed')); return document.getElementById('pname')?.focus(); }
  S.pBusy = true; render();
  try {
    S.people = await api('POST', 'api/admin/people', { email, name, role: f.role });
    toast(T(f.editing ? 'savedP' : 'addedP', { email }));
    S.pForm = { email: '', name: '', role: 'reader', editing: false };
    if (S.people.invite) S.invite = S.people.invite;
  } catch (e) { toast(errText(e.code)); if (e.code === 'changed') await loadPeople(); }
  S.pBusy = false; render();
  if (!S.pForm.email) document.getElementById('pemail')?.focus();
}
async function approveRequest(email) {
  const q = S.people?.requests?.find(x => x.email === email); if (!q) return;
  S.pBusy = true; render();
  try { S.people = await api('POST', 'api/admin/people', { email, name: q.name, role: 'reader' }); toast(T('approvedP', { name: q.name })); if (S.people.invite) S.invite = S.people.invite; }
  catch (e) { toast(errText(e.code)); if (e.code === 'changed') await loadPeople(); }
  S.pBusy = false; render();
}
async function declineRequest(email) {
  const q = S.people?.requests?.find(x => x.email === email); if (!q) return;
  S.pBusy = true; render();
  try { S.people = await api('DELETE', 'api/admin/requests', { email }); toast(T('declinedP', { name: q.name })); }
  catch (e) { toast(errText(e.code)); await loadPeople(); }
  S.pBusy = false; render();
}
async function copyText(url) {
  try { await navigator.clipboard.writeText(url); toast(T('copied')); } catch { toast(url); }
}
const copyJoinLink = () => copyText(location.origin + '/join/');
const inviteUrl = inv => location.origin + '/signin/#i=' + inv.token;
async function makeInvite(email) {
  S.pBusy = true; render();
  try { const d = await api('POST', 'api/admin/invite', { email }); S.invite = d.invite; await loadPeople(); }
  catch (e) { toast(errText(e.code)); }
  S.pBusy = false; render();
}
async function shareInvite() {
  const inv = S.invite; if (!inv) return;
  try { await navigator.share({ title: 'Book Editor', text: T('inviteShareText', { name: inv.name || inv.email }), url: inviteUrl(inv) }); }
  catch (e) { if (e?.name !== 'AbortError') copyText(inviteUrl(inv)); }
}
async function savePasscode() {
  const a = document.getElementById('mp')?.value || '', b = document.getElementById('mp2')?.value || '';
  if ([...a].length < 8) { toast(errText('passcode-short')); return document.getElementById('mp')?.focus(); }
  if (a !== b) { toast(T('passDiffer')); return document.getElementById('mp2')?.focus(); }
  S.pBusy = true; render();
  try { await api('POST', 'api/passcode', { passcode: a }); S.acct.hasPasscode = true; S.passOpen = false; toast(T('passSaved')); }
  catch (e) { toast(errText(e.code)); }
  S.pBusy = false; render();
}
async function savePk() {
  S.pBusy = true; render();
  try { const r = await savePasskey(); if (r.already) toast(T('pkAlready')); else { S.acct.passkeys = r.passkeys; toast(T('pkSavedT')); } }
  catch (e) { if (!cancelled(e)) toast(errText(e.code)); }
  S.pBusy = false; render();
}
async function removePerson(email) {
  S.pBusy = true; render();
  try { S.people = await api('DELETE', 'api/admin/people', { email }); S.pRemove = null; toast(T('removedP', { email })); }
  catch (e) { S.pRemove = null; toast(errText(e.code)); if (e.code === 'changed') await loadPeople(); }
  S.pBusy = false; render();
}
const roleChip = role => `<span class="chip">${esc(T(role === 'admin' ? 'roleAdmin' : 'roleReader'))}</span>`;
function settingsView() {
  const a = S.acct;
  const head = `<div class="home-h"><h1>${esc(T('settings'))}</h1></div>`;
  if (!a) return `<div class="home">${head}<div class="loading">${esc(T('loading'))}</div></div>`;
  if (a === 'none') return `<div class="home">${head}<section class="card setcard"><h2>${esc(T('account'))}</h2><p class="muted">${esc(T('noAccount'))}</p></section></div>`;
  const passForm = S.passOpen ? `<form class="pform" id="f-pass" novalidate>
      <input class="hp" name="username" autocomplete="username" value="${esc(a.email)}" readonly tabindex="-1" aria-hidden="true">
      <label class="fl" for="mp">${esc(T('newPassL'))}</label><input id="mp" class="nickin" type="password" autocomplete="new-password" minlength="8" maxlength="128">
      <label class="fl" for="mp2">${esc(T('againL'))}</label><input id="mp2" class="nickin" type="password" autocomplete="new-password" minlength="8" maxlength="128">
      <div class="sheetacts"><button type="button" class="btn bigbtn" data-act="pass-cancel">${esc(T('cancel'))}</button>
        <button type="submit" class="btn primary bigbtn" ${S.pBusy ? 'disabled aria-busy="true"' : ''}>${esc(T('savePass'))}</button></div></form>`
    : `<button class="btn bigbtn" data-act="pass-open">${esc(T(a.hasPasscode ? 'changePass' : 'setPass'))}</button>`;
  const acct = `<section class="card setcard"><h2>${esc(T('account'))}</h2>
    <p class="who"><span class="muted">${esc(T('signedInAs'))}</span> <b class="mail">${esc(a.email)}</b> ${roleChip(a.role)}</p>
    <p class="muted">${esc(T(!canPasskey() ? 'pkNoBrowser' : a.passkeys ? 'pkHave' : 'pkNone'))}</p>
    ${canPasskey() ? `<button class="btn bigbtn${a.passkeys ? '' : ' primary'}" data-act="pk-save" ${S.pBusy ? 'disabled aria-busy="true"' : ''}>${esc(T('pkSaveHere'))}</button>` : ''}
    ${a.role === 'admin' ? `<p class="muted">${esc(T(a.hasPasscode ? 'passSet' : 'passNone'))}</p>${passForm}` : ''}
    <a class="btn bigbtn" href="/signout">${esc(T('signOut'))}</a></section>`;
  return `<div class="home">${head}${acct}${a.role === 'admin' ? inboxCard() + booksCard() + templatesCard() + peopleCard(a) : ''}</div>`;
}
// ---- Admin: which of eBooks' templates Book Editor offers in Export to (B10 …8176; server/settings.js). None ticked = all. ----
const loadTplKit = () => { if (!TB.kit() || !LS.options()) Promise.all([TB.loadKit(), LS.loadOptions()]).then(render, e => console.warn('templates kit', e)); };
const tplTicks = () => S.tplDraft || S.acct?.templates || [];
function templatesCard() {
  const all = TB.kit()?.templates, ticks = tplTicks(), on = (all || []).filter(x => ticks.includes(x.id)).length;
  const dirty = !!S.tplDraft && S.tplDraft.join() !== (S.acct?.templates || []).join();
  const list = !all ? `<div class="loading">${esc(T('loading'))}</div>` : `<div class="laylist" role="group" aria-label="${esc(T('tplOfferT'))}">${all.map(x => {
    const ck = ticks.includes(x.id);
    return `<label class="layrow${ck ? ' on' : ''}"><input type="checkbox" data-tpl-tick value="${esc(x.id)}" ${ck ? 'checked' : ''}><span class="layname"><b>${esc(x.name || x.id)}</b></span></label>`; }).join('')}</div>
    <p class="muted">${esc(on ? T('tplOfferN', { n: on, total: all.length }) : T('tplOfferAll', { total: all.length }))}</p>`;
  return `<section class="card setcard"><h2>${esc(T('tplOfferT'))}</h2><p class="muted">${esc(T('tplOfferHelp'))}</p>${list}
    <button class="btn primary bigbtn" data-act="tpl-save" ${!dirty || S.tplBusy ? 'disabled' : ''}${S.tplBusy ? ' aria-busy="true"' : ''}>${esc(T('save'))}</button></section>`;
}
function tplTick(id, on) {
  const all = (TB.kit()?.templates || []).map(x => x.id), now = new Set(tplTicks());
  if (on) now.add(id); else now.delete(id);
  S.tplDraft = all.filter(x => now.has(x)); render();
}
async function saveTplTicks() {
  if (!S.tplDraft || S.tplBusy) return;
  S.tplBusy = true; render();
  try { const r = await api('PUT', 'api/admin/settings', { templates: S.tplDraft }); S.acct.templates = r.templates; S.tplDraft = null; toast(T('tplSavedT')); }
  catch (e) { toast(errText(e.code)); }
  S.tplBusy = false; render();
}
// The templates in the Export-to menu: the ticked ones that this kit has, else all of them.
function tplOffered() {
  const all = TB.kit()?.templates || [], t = (S.acct && S.acct !== 'none' && S.acct.templates) || [];
  const on = all.filter(x => t.includes(x.id));
  return on.length ? on : all;
}
function peopleCard(a) {
  const f = S.pForm, seg = (name, k, opts) => `<div class="seg" role="group" aria-label="${esc(T(name))}">${opts.map(([v, l]) =>
    `<button type="button" data-act="pf" data-f="${k}" data-k="${v}" aria-pressed="${f[k] === v}">${esc(T(l))}</button>`).join('')}</div>`;
  const form = `<div class="pform">
      <label class="fl" for="pname">${esc(T('nameL'))}</label>
      <input id="pname" class="nickin" autocomplete="off" maxlength="80" value="${esc(f.name)}">
      <label class="fl" for="pemail">${esc(T('emailL'))}</label>
      <input id="pemail" class="nickin" type="email" inputmode="email" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="254" value="${esc(f.email)}" ${f.editing ? 'readonly' : ''}>
      <div class="prow"><span class="fl">${esc(T('roleL'))}</span>${seg('roleL', 'role', [['reader', 'roleReader'], ['admin', 'roleAdmin']])}</div>
      ${f.editing ? '' : `<p class="pnote">${esc(T('addNote'))}</p>`}
      <div class="sheetacts">${f.editing ? `<button class="btn bigbtn" data-act="pf-cancel">${esc(T('cancel'))}</button>` : ''}
        <button class="btn primary bigbtn${f.editing ? '' : ' wide'}" data-act="p-save" ${S.pBusy ? 'disabled aria-busy="true"' : ''}>${esc(T(f.editing ? 'savePerson' : 'addPerson'))}</button></div></div>`;
  let list;
  if (S.peopleErr) list = problem2(errText(S.peopleErr));
  else if (!S.people) list = `<div class="loading">${esc(T('loading'))}</div>`;
  else {
    const fixed = S.people.fixed.map(e => `<li class="prs"><div class="pm"><b class="mail">${esc(e)}</b><span class="tags">${roleChip('admin')}<span class="muted tiny">${esc(T('ownerTag'))}${e === a.email ? ' · ' + esc(T('youTag')) : ''}</span></span></div></li>`);
    const rows = S.people.people.slice().sort((x, y) => (x.name || x.email).localeCompare(y.name || y.email)).map(p => `<li class="prs"><div class="pm">${p.name ? `<b>${esc(p.name)}</b><span class="mail muted">${esc(p.email)}</span>` : `<b class="mail">${esc(p.email)}</b>`}
        <span class="tags">${roleChip(p.role)}${passChip(p)}${p.preset ? `<span class="chip good">${esc(T('psChip'))}</span>` : ''}${p.email === a.email ? `<span class="muted tiny">${esc(T('youTag'))}</span>` : ''}</span></div>
        <div class="pa"><button class="btn" data-act="p-edit" data-k="${esc(p.email)}" ${S.pBusy ? 'disabled' : ''}>${esc(T('editP'))}</button><button class="btn" data-act="p-preset" data-k="${esc(p.email)}" ${S.pBusy ? 'disabled' : ''}>${esc(T('psSetUp'))}</button><button class="btn" data-act="p-invite" data-k="${esc(p.email)}" ${S.pBusy ? 'disabled' : ''}>${esc(T('inviteP'))}</button>${p.email === a.email ? '' : `<button class="btn danger" data-act="p-remove" data-k="${esc(p.email)}" ${S.pBusy ? 'disabled' : ''}>${esc(T('removeP'))}</button>`}</div></li>`);
    list = `<ul class="plist">${fixed.join('')}${rows.join('')}</ul>${rows.length ? '' : `<p class="muted">${esc(T('nobodyYet'))}</p>`}`;
  }
  const reqs = S.people?.requests || [];
  const waiting = reqs.length ? `<section class="card setcard waitcard"><h2>${esc(T('waitingL'))} <span class="chip">${reqs.length}</span></h2><p class="muted">${esc(T('waitingHelp'))}</p>
    <ul class="plist">${reqs.map(q => `<li class="prs"><div class="pm"><b>${esc(q.name)}</b><span class="mail muted">${esc(q.email)}</span>
      ${q.note ? `<span class="qnote">“${esc(q.note)}”</span>` : ''}<span class="muted tiny">${esc(new Date(q.changedAt || q.at).toLocaleString(S.ui))}</span></div>
      <div class="pa"><button class="btn primary" data-act="q-yes" data-k="${esc(q.email)}" ${S.pBusy ? 'disabled' : ''}>${esc(T('approveP'))}</button><button class="btn danger" data-act="q-no" data-k="${esc(q.email)}" ${S.pBusy ? 'disabled' : ''}>${esc(T('declineP'))}</button></div></li>`).join('')}</ul></section>` : '';
  const share = `<div class="joinlink"><b>${esc(T('joinLinkL'))}</b><p class="muted">${esc(T('joinLinkHelp'))}</p><code class="mail">${esc(location.origin + '/join/')}</code><button class="btn" data-act="join-copy">${esc(T('copyLink'))}</button></div>`;
  const sso = `<p class="pnote">${esc(T('ssoNote'))}${a.googleUsersUrl ? ` <a href="${esc(a.googleUsersUrl)}" target="_blank" rel="noopener noreferrer">${esc(T('openGoogle'))}</a>` : ''}</p>`;
  return `${waiting}<section class="card setcard"><h2>${esc(T('people'))}</h2><p class="muted">${esc(T('peopleHelp'))}</p>${share}${form}${list}${sso}</section>`;
}
// ---- Admin: Library books (add a .book.zip, who may see each one, remove) and what readers sent back ----
async function loadAdminBooks() {
  try { S.aBooks = (await api('GET', 'api/admin/books')).books; S.aBooksErr = null; } catch (e) { S.aBooksErr = e.code; }
  render();
}
async function loadInbox() {
  try { S.inbox = (await api('GET', 'api/admin/inbox')).items; S.inboxErr = null; } catch (e) { S.inboxErr = e.code; }
  render();
}
const fail = code => Object.assign(new Error(code), { code });
const zipPictures = book => [...new Set(Object.values(book.pictures || {}).flatMap(g => Object.values(g || {})).filter(p => typeof p === 'string' && p))];
async function putFile(id, v, path, bytes) {
  const q = new URLSearchParams({ id, v, path });
  const r = await fetch('api/admin/books?' + q, { method: 'PUT', credentials: 'same-origin', cache: 'no-store', body: bytes });
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw fail(d.error || 'upload'); }
}
async function uploadBook(file) {
  if (!file || S.upload) return;
  S.upload = { n: 0, m: 0 }; render();
  try {
    const { readZip, ZipError } = await import('./unzip.js');
    let files;
    try { files = await readZip(file); } catch (e) { throw fail(e instanceof ZipError ? 'zip' : 'zip'); }
    if (!files.has('book.json') || !files.has('story.json')) throw fail('not-a-book');
    const bookBytes = await files.get('book.json')();
    let book; try { book = JSON.parse(new TextDecoder().decode(bookBytes)); } catch { throw fail('not-a-book'); }
    if (book?.format !== 'book-editor-book') throw fail('not-a-book');
    if (book.formatVersion !== 1) throw fail('too-new');
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(String(book.id))) throw fail('bad-book');
    const pics = zipPictures(book);
    if (pics.some(p => !files.has(p))) throw fail('missing-pictures');
    const list = ['book.json', 'story.json', ...pics], had = S.aBooks?.some(b => b.id === book.id);
    const { v } = await api('POST', 'api/admin/books', { action: 'begin', id: book.id, bookVersion: book.bookVersion });
    S.upload = { n: 0, m: list.length }; render();
    const queue = list.slice();
    const worker = async () => {
      for (let p; (p = queue.shift()) !== undefined;) {
        await putFile(book.id, v, p, p === 'book.json' ? bookBytes : await files.get(p)());
        S.upload.n++; render();
      }
    };
    await Promise.all(Array.from({ length: Math.min(3, list.length) }, worker));
    S.aBooks = (await api('POST', 'api/admin/books', { action: 'commit', id: book.id, v })).books;
    toast(T(had ? 'bkUpdated' : 'bkAdded', { title: titleOf(book.titles, book.languages, S.ui) || book.id }));
    loadLibrary();
  } catch (e) { toast(errText(e.code || 'upload')); }
  S.upload = null; render();
}
const bookTitle = b => titleOf(b.titles, b.languages, S.ui) || b.id;
const sizeText = n => n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
function accessLine(b) {
  const v = Object.values(b.access || {}), e = v.filter(x => x === 'edit').length, r = v.filter(x => x === 'read').length;
  return e || r ? T('bkOpenTo', { e, r }) : T('bkOnlyAdmins');
}
function booksCard() {
  const up = S.upload;
  const add = `<label class="btn primary bigbtn wide fileadd${up ? ' busy' : ''}"${up ? ' aria-busy="true"' : ''}>${esc(up ? (up.m ? T('bkUploading', { n: up.n, m: up.m }) : T('bkReading')) : T('bkAdd'))}
    <input type="file" id="bkfile" accept=".zip,application/zip" ${up ? 'disabled' : ''}></label>`;
  let list;
  if (S.aBooksErr) list = problem2(errText(S.aBooksErr));
  else if (!S.aBooks) list = `<div class="loading">${esc(T('loading'))}</div>`;
  else if (!S.aBooks.length) list = `<p class="muted">${esc(T('bkNone'))}</p>`;
  else list = `<ul class="plist">${S.aBooks.slice().sort((x, y) => String(y.shared).localeCompare(String(x.shared))).map(b => `<li class="prs bkrow">
      ${b.cover ? `<img class="bkthumb" src="${esc('library/' + b.cover)}" alt="" loading="lazy">` : '<span class="bkthumb"></span>'}
      <div class="pm"><b>${esc(bookTitle(b))}</b><span class="muted tiny">${esc(T('versionN', { n: b.bookVersion }))} · ${esc((b.languages || []).map(l => langName(l, b.languageNames)).join(' · '))} · ${esc(sizeText(b.bytes || 0))}</span>
        <span class="tags"><span class="chip">${esc(accessLine(b))}</span></span>${bookVoiceChips(b.id)}</div>
      <div class="pa"><button class="btn" data-act="bk-access" data-k="${esc(b.id)}">${esc(T('bkAccess'))}</button><button class="btn danger" data-act="bk-remove" data-k="${esc(b.id)}">${esc(T('bkRemove'))}</button></div></li>`).join('')}</ul>`;
  return `<section class="card setcard"><h2>${esc(T('booksT'))}</h2><p class="muted">${esc(T('booksHelp'))}</p>${add}${list}</section>`;
}
function openAccess(id) {
  const b = S.aBooks?.find(x => x.id === id); if (!b) return;
  S.accessFor = { id, draft: { ...(b.access || {}) }, busy: false }; render();
  document.querySelector('.accsheet button')?.focus();
}
// ---- Presets (Owner 2026-12-02, audit v5 Q1): what one person sees first, set by the admin; server/preset.js ----
function openPreset(email) {
  const p = S.people?.people.find(x => x.email === email); if (!p) return;
  S.presetFor = { email, draft: JSON.parse(JSON.stringify(p.preset || {})), busy: false };
  if (!S.aBooks) loadAdminBooks();
  render(); document.querySelector('.presheet h2')?.focus();
}
function presetSet(kind, k, id) {
  const d = S.presetFor?.draft; if (!d) return;
  if (kind === 'ui') { if (k) d.ui = k; else delete d.ui; return render(); }
  d.books = d.books || {}; const b = d.books[id] = d.books[id] || {};
  if (kind === 'layout') b.layout = k;
  if (kind === 'story') { const s = new Set(b.story || []); s.has(k) ? s.delete(k) : s.add(k); const bk = S.aBooks?.find(x => x.id === id);
    b.story = (bk?.languages || [...s]).filter(l => s.has(l)); if (!b.story.length) delete b.story; }
  render();
}
async function savePreset() {
  const P = S.presetFor; if (!P || P.busy) return;
  P.busy = true; render();
  try {
    S.people = await api('POST', 'api/admin/people', { action: 'preset', email: P.email, preset: P.draft });
    const p = S.people.people.find(x => x.email === P.email); S.presetFor = null; toast(T('psSaved', { name: p?.name || P.email }));
  } catch (e) { P.busy = false; toast(errText(e.code)); }
  render();
}
function presetSheet() {
  const P = S.presetFor, p = P && S.people?.people.find(x => x.email === P.email);
  if (!p || S.route.view !== 'settings') return '';
  const d = P.draft, name = p.name || p.email;
  const btn = (kind, k, id, on, label, lang) => `<button type="button" data-act="ps-set" data-f="${kind}" data-k="${esc(k)}" data-id="${esc(id || '')}" aria-pressed="${on}"${lang ? ` lang="${esc(lang)}"` : ''}>${esc(label)}</button>`;
  const ui = `<div class="seg wrapseg" role="group" aria-label="${esc(T('psMenu'))}">${btn('ui', '', '', !d.ui, T('psDevice'))}${Object.keys(UI).map(k => btn('ui', k, '', d.ui === k, UI[k].name, k)).join('')}</div>`;
  const open = (S.aBooks || []).filter(b => p.role === 'admin' || b.access?.[p.email]);
  const books = open.map(b => { const cur = d.books?.[b.id] || {};
    return `<li class="psbook"><b>${esc(bookTitle(b))}</b>
      <span class="fl">${esc(T('psStory'))}</span><div class="seg wrapseg" role="group" aria-label="${esc(T('psStory'))}: ${esc(bookTitle(b))}">${b.languages.map(l => btn('story', l, b.id, !!cur.story?.includes(l), langName(l, b.languageNames), l)).join('')}</div>
      <span class="fl">${esc(T('psLayout'))}</span><div class="seg" role="group" aria-label="${esc(T('psLayout'))}: ${esc(bookTitle(b))}">${[['a5', 'targetA5'], ['tv', 'targetTv']].map(([v, l]) => btn('layout', v, b.id, (cur.layout || 'a5') === v, T(l))).join('')}</div></li>`; }).join('');
  return `<div class="sheetbox" data-act="ps-close"><section class="card accsheet presheet" role="dialog" aria-modal="true" aria-labelledby="psh" data-stop="1">
    <h2 id="psh" tabindex="-1">${esc(T('psT', { name }))}</h2><p class="muted">${esc(T('psHelp'))}</p>
    <h3 class="fl">${esc(T('psMenu'))}</h3>${ui}
    <h3 class="fl">${esc(T('psBooks'))}</h3><p class="muted tiny">${esc(T('psStoryHelp'))}</p>
    ${!S.aBooks ? `<div class="loading">${esc(T('loading'))}</div>` : open.length ? `<ul class="plist pslist">${books}</ul>` : `<p class="muted">${esc(T('psNoBooks', { name }))}</p>`}
    <div class="sheetacts"><button class="btn bigbtn" data-act="ps-close">${esc(T('cancel'))}</button><button class="btn primary bigbtn" data-act="ps-save" ${P.busy ? 'disabled aria-busy="true"' : ''}>${esc(T('savePerson'))}</button></div></section></div>`;
}
async function saveAccess() {
  const A = S.accessFor; if (!A || A.busy) return;
  A.busy = true; render();
  try { S.aBooks = (await api('POST', 'api/admin/books', { action: 'access', id: A.id, access: A.draft })).books; S.accessFor = null; toast(T('accSaved')); loadLibrary(); }
  catch (e) { A.busy = false; toast(errText(e.code)); if (e.code === 'changed') loadAdminBooks(); }
  render();
}
function accessSheet() {
  const A = S.accessFor, b = A && S.aBooks?.find(x => x.id === A.id);
  if (!b || S.route.view !== 'settings') return '';
  const people = (S.people?.people || []).slice().sort((x, y) => (x.name || x.email).localeCompare(y.name || y.email));
  const rows = people.map(p => { const cur = A.draft[p.email] || 'none'; return `<li class="prs"><div class="pm"><b>${esc(p.name || p.email)}</b>${p.name ? `<span class="mail muted">${esc(p.email)}</span>` : ''}</div>
      <div class="seg" role="group" aria-label="${esc(p.name || p.email)}">${[['none', 'accNo'], ['read', 'accRead'], ['edit', 'accEdit']].map(([v, l]) =>
        `<button type="button" data-act="acc-set" data-e="${esc(p.email)}" data-k="${v}" aria-pressed="${cur === v}">${esc(T(l))}</button>`).join('')}</div></li>`; }).join('');
  return `<div class="sheetbox" data-act="acc-close"><section class="card accsheet" role="dialog" aria-modal="true" aria-labelledby="ah" data-stop="1">
    <h2 id="ah">${esc(T('accT', { title: bookTitle(b) }))}</h2><p class="muted">${esc(T('accHelp'))}</p>
    ${!S.people ? `<div class="loading">${esc(T('loading'))}</div>` : people.length ? `<ul class="plist">${rows}</ul>` : `<p class="muted">${esc(T('accNobody'))}</p>`}
    <div class="sheetacts"><button class="btn bigbtn" data-act="acc-close">${esc(T('cancel'))}</button><button class="btn primary bigbtn" data-act="acc-save" ${A.busy || !people.length ? 'disabled' : ''}${A.busy ? ' aria-busy="true"' : ''}>${esc(T('savePerson'))}</button></div></section></div>`;
}
async function removeBook(id) {
  const b = S.aBooks?.find(x => x.id === id); if (!b) return;
  S.pBusy = true; render();
  try { S.aBooks = (await api('DELETE', 'api/admin/books', { id })).books; toast(T('bkRemoved', { title: bookTitle(b) })); loadLibrary(); }
  catch (e) { toast(errText(e.code)); }
  S.bkRemove = null; S.pBusy = false; render();
}
function bookRemoveSheet() {
  const b = S.bkRemove && S.aBooks?.find(x => x.id === S.bkRemove);
  if (!b || S.route.view !== 'settings') return '';
  return `<div class="sheetbox" data-act="bk-remove-no"><section class="card" role="alertdialog" aria-modal="true" aria-labelledby="bh" aria-describedby="bp" data-stop="1">
    <h2 id="bh">${esc(T('bkRemoveQ', { title: bookTitle(b) }))}</h2><p id="bp">${esc(T('bkRemoveHelp'))}</p>
    <div class="sheetacts"><button class="btn bigbtn" data-act="bk-remove-no">${esc(T('cancel'))}</button><button class="btn bigbtn danger-solid" data-act="bk-remove-yes" ${S.pBusy ? 'disabled aria-busy="true"' : ''}>${esc(T('bkRemove'))}</button></div></section></div>`;
}
async function inboxDone(key) {
  S.pBusy = true; render();
  try { await api('POST', 'api/admin/inbox', { key, action: 'done' }); S.inbox = S.inbox.filter(x => x.key !== key); toast(T('ibDoneT')); }
  catch (e) { toast(errText(e.code)); loadInbox(); }
  S.pBusy = false; render();
}
function inboxCard() {
  let list;
  const vrows = voiceRows(), count = (S.inbox?.length || 0) + vrows.length;
  if (S.inboxErr) list = problem2(errText(S.inboxErr));
  else if (!S.inbox) list = `<div class="loading">${esc(T('loading'))}</div>`;
  else if (!count) list = `<p class="muted">${esc(T('inboxEmpty'))}</p>`;
  else list = `<ul class="plist">${vrows.join('')}${S.inbox.map(x => `<li class="prs"><div class="pm"><b>${esc(x.title || x.id)}</b>
      <span class="muted">${esc(x.name || x.from)}${x.name ? ` <span class="mail">· ${esc(x.from)}</span>` : ''}</span>
      <span class="tags"><span class="chip ${x.kind === 'final' ? 'good' : 'warn'}">${esc(T(x.kind === 'final' ? 'ibFinal' : 'ibRewrite', { n: x.kind === 'final' ? x.round : x.round + 1 }))}</span><span class="muted tiny">${esc(new Date(x.at).toLocaleString(S.ui))}</span></span></div>
      <div class="pa"><a class="btn" href="${esc('api/admin/inbox?key=' + encodeURIComponent(x.key))}" download>${esc(T('ibGet'))}</a><button class="btn" data-act="ib-done" data-k="${esc(x.key)}" ${S.pBusy ? 'disabled' : ''}>${esc(T('ibDone'))}</button></div></li>`).join('')}</ul>`;
  return `<section class="card setcard"><h2>${esc(T('inboxT'))}${count ? ` <span class="chip">${count}</span>` : ''}</h2><p class="muted">${esc(T('inboxHelp'))}</p>${vrows.length ? `<p class="muted">${esc(T('vcInboxHelp'))}</p>` : ''}${list}${S.aVoicesErr ? problem2(errText(S.aVoicesErr)) : ''}</section>`;
}
const passChip = p => p.passkey ? `<span class="chip good">${esc(T('chipPasskey'))}</span>`
  : p.inviteUntil && Date.parse(p.inviteUntil) > Date.now() ? `<span class="chip warn">${esc(T('chipInvite'))}</span>`
  : p.pass ? `<span class="chip">${esc(T('chipPass'))}</span>`
  : p.linkUsed ? `<span class="chip warn">${esc(T('chipLinkUsed'))}</span>` : `<span class="chip">${esc(T('chipNoSign'))}</span>`;
function inviteSheet() {
  const inv = S.invite;
  if (!inv || S.route.view !== 'settings') return '';
  const who = inv.name || inv.email, url = inviteUrl(inv);
  return `<div class="sheetbox" data-act="inv-done"><section class="card" role="dialog" aria-modal="true" aria-labelledby="ih" data-stop="1">
    <h2 id="ih">${esc(T('inviteT', { name: who }))}</h2><p>${esc(T('inviteHelp', { name: who }))}</p>
    <code class="mail invurl">${esc(url)}</code>
    <p class="muted tiny">${esc(T('inviteUntil', { date: new Date(inv.exp).toLocaleDateString(S.ui) }))}</p>
    <div class="sheetacts">${navigator.share ? `<button class="btn bigbtn" data-act="inv-share">${esc(T('shareL'))}</button>` : ''}<button class="btn bigbtn" data-act="inv-copy">${esc(T('copyLink'))}</button>
      <button class="btn primary bigbtn" data-act="inv-done">${esc(T('doneL'))}</button></div></section></div>`;
}
const problem2 = text => `<div class="msg bad" role="alert"><p>${esc(text)}</p></div>`;
function removeSheet() {
  if (!S.pRemove || S.route.view !== 'settings') return '';
  return `<div class="sheetbox" data-act="p-remove-no"><section class="card" role="alertdialog" aria-modal="true" aria-labelledby="ph" aria-describedby="pp" data-stop="1">
    <h2 id="ph" class="mail">${esc(T('removeAsk', { email: S.pRemove }))}</h2><p id="pp">${esc(T('removeHelp'))}</p>
    <div class="sheetacts"><button class="btn bigbtn" data-act="p-remove-no">${esc(T('cancel'))}</button><button class="btn bigbtn danger-solid" data-act="p-remove-yes" ${S.pBusy ? 'disabled aria-busy="true"' : ''}>${esc(T('removeP'))}</button></div></section></div>`;
}

// The reader, for a Library copy (read) or a shelf copy (mine). Picture left, words right, one language at a time.
// ---- A shelf book: top bar, Story / Layout steps ----
const ICON_CM = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>';
const ICON_CM_S = ICON_CM.replace(/width="20" height="20"/, 'width="14" height="14"');
const ICON_TICK = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#1F4A41" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7"/></svg>';
const ICON_EYE = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';

function countText({ c, n, note }) {
  return [c && T(c === 1 ? 'chg1' : 'chgN', { n: c }), n && T(n === 1 ? 'cm1' : 'cmN', { n }), note && T('yourNote')].filter(Boolean).join(', ');
}
// Sent back or approved: what the shelf card and the status box say.
const sentText = sent => T(sent.kind === 'final' ? 'stApproved' : 'stSent', { n: sent.round + 1 });
const whoAmI = () => S.me ? `<span class="whoami">${Th('you', { name: chip(S.me) })}<button class="btn quiet" data-act="name-open">${esc(T('changeName'))}</button></span>` : '';
const when = iso => { try { return new Intl.DateTimeFormat(S.ui, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); } catch { return ''; } };
// Who: an avatar (picture on the person's colour) + nickname if any. Older data: a typed name.
const colourOf = by => { const w = Id.resolve(by, S.me); return w && typeof w === 'object' && Id.COLOURS.includes(w.colour) ? w.colour : ''; };
const hl = by => colourOf(by) ? ` style="--c:${colourOf(by)}"` : '';
function chip(by) {
  const w = Id.resolve(by, S.me);
  if (!w) return `<b class="who">${esc(T('someone'))}</b>`;
  if (typeof w === 'string') return `<span class="who"><span class="av plain" aria-hidden="true">${esc([...w][0].toLocaleUpperCase())}</span><b>${esc(w)}</b></span>`;
  const c = Id.COLOURS.includes(w.colour) ? w.colour : '#8B8D98', sym = Id.SYMBOLS.includes(w.symbol) ? w.symbol : '?';
  return `<span class="who" style="--c:${c}"><span class="av" role="img" aria-label="${esc(w.nick || T('aReader'))}">${sym}</span>${w.nick ? `<b>${esc(w.nick)}</b>` : ''}</span>`;
}
const byLine = (by, at, edited) => `${chip(by)}<span>${esc(when(at))}${edited ? ` · ${esc(T('editedT'))}` : ''}</span>`;
function openId() {
  S.idDraft = S.me ? { ...S.me } : { symbol: '', colour: '', nick: OLD_NAME.slice(0, Id.NICK_MAX) };
  S.nameSheet = true;
}
function nameSheet() {
  if (!S.nameSheet || !S.idDraft) return '';
  const D = S.idDraft, ok = Id.SYMBOLS.includes(D.symbol) && Id.COLOURS.includes(D.colour), names = T('colourNames').split('|');
  const prev = ok ? chip({ ...D, nick: D.nick?.trim() }) : `<span class="who"><span class="av empty" aria-hidden="true">?</span></span>`;
  return `<div class="sheetbox idbox" data-act="name-close"><section class="card idcard" role="dialog" aria-modal="true" aria-labelledby="nh" data-stop="1">
    <div class="sheethead"><h2 id="nh">${esc(T('idTitle'))}</h2><span class="idprev"${D.colour ? ` style="--c:${D.colour}"` : ''}>${prev}</span></div>
    <p>${esc(T('idHelp'))}</p>
    <div class="flbl" id="idp">${esc(T('idPic'))}</div>
    <div class="symgrid" role="group" aria-labelledby="idp">${Id.SYMBOLS.map(x => `<button class="symbtn" data-act="id-sym" data-k="${x}" aria-pressed="${x === D.symbol}"${D.colour ? ` style="--c:${D.colour}"` : ''}>${x}</button>`).join('')}</div>
    <div class="flbl" id="idc">${esc(T('idColour'))}</div>
    <div class="colgrid" role="group" aria-labelledby="idc">${Id.COLOURS.map((c, i) => `<button class="colbtn" data-act="id-col" data-k="${c}" style="--c:${c}" aria-pressed="${c === D.colour}" aria-label="${esc(names[i] || c)}"></button>`).join('')}</div>
    ${acctName() ? `<div class="flbl">${esc(T('idSignName'))}</div><p class="idname"><b>${esc(acctName())}</b></p>` : `<label class="flbl" for="nm">${esc(T('idNick'))}</label>
    <input id="nm" class="nickin" maxlength="${Id.NICK_MAX}" autocomplete="nickname" value="${esc(D.nick || '')}">`}
    <div class="sheetacts"><button class="btn bigbtn" data-act="name-close">${esc(T(S.me ? 'cancel' : 'later'))}</button><button class="btn primary bigbtn" data-act="name-save" ${ok ? '' : 'disabled'}>${esc(T('save'))}</button></div></section></div>`;
}
const saveText = () => S.save === 'saving' ? T('saving') : S.save === 'saved' ? T('saved') : S.save === 'fail' ? T('notSaved') : '';
const viewOf = (id, langs) => {
  const v = S.view[id];
  return v === 'all' || langs.includes(v) ? v : langs.includes(S.ui) ? S.ui : langs[0];
};

// ---- Layout: eBook Production's Export-to card, settings grid, jump grid and real-page preview ----
const PV = { host: null, key: '', data: null, overflow: [], scroll: 0, observer: null };
const PV_CSS = `
:host{display:block}.book{display:grid;grid-template-columns:repeat(var(--cols,1),max-content);gap:9mm;padding:6mm;zoom:var(--z,.3)}
.sp{display:flex;flex-direction:column;gap:2mm;cursor:pointer}.cap{font:700 calc(13px/var(--z,.3)) Nunito,system-ui,sans-serif;color:#6B645A}
.pair{display:flex;flex-wrap:wrap;gap:4mm;align-self:flex-start}.pg{flex:none;background:#fff;box-shadow:0 1mm 5mm rgba(0,0,0,.22)}
.sp.on .pair{outline:calc(4px/var(--z,.3)) solid #2F6B5E;outline-offset:2mm}.sheetrow{display:flex;flex-direction:column;gap:2mm}
.sheet{display:flex;position:relative;align-self:flex-start;background:#fff;box-shadow:0 1mm 5mm rgba(0,0,0,.22)}.sheet .pg{box-shadow:none}
.sheet::after{content:"";position:absolute;left:50%;top:0;bottom:0;border-left:.5mm dashed rgba(0,0,0,.3);pointer-events:none}
.half{position:relative}.half.on{outline:calc(4px/var(--z,.3)) solid #2F6B5E;outline-offset:-1mm;z-index:1}.body.over{outline:calc(2px/var(--z,.3)) dashed #9B2C2C}
.pv-msg{padding:24px;font:15px Nunito,system-ui,sans-serif;color:#6B645A}`;

// A target: 'tpl:<id>' = one of eBooks' templates (kit/templates.json; B10), or 'changes' = the changes file for the author.
// Book Editor's own TV / A5 / Custom went away (row …811b): a pick saved before opens as the nearest template.
const OLD_TARGETS = { tv: 'tpl:tv', a5: 'tpl:a5', custom: 'tpl:book' };
const DEFAULT_TARGET = 'tpl:a5';
// One of her own layouts (row …81ac slice 2) is 'tpl:my-xxxxxx': her changes over the eBooks template it came from.
// A book keeps its own copy in settings[target] ({ from, name, look, languages }), so a layout changed or deleted later
// leaves it as it is; trying one in the Gallery (or a book with no copy yet) takes the layout's own settings.
// Its name follows a rename (Larry's note 1 on PR #44): the line, the Gallery, the Preview and the PDF name all say the same.
const isMine = t => /^my-/.test(TB.idOf(t) || '');
function mineCopy(rec, target) {
  const saved = rec?.layout?.settings?.[target], lay = ML.get(TB.idOf(target));
  const trying = !!rec && GAL.id === rec.id && GAL.try === target;
  if (lay && (trying || !saved?.from)) return { from: lay.from, look: lay.look || {}, name: lay.name };
  return saved?.from ? { from: saved.from, look: saved.look || {}, name: lay?.name || saved.name || '' } : null;
}
// The eBooks template a target draws on.
const baseId = (rec, target) => isMine(target) ? mineCopy(rec, target)?.from || null : TB.idOf(target);
const knownTarget = (t, rec) => t === 'changes' || (TB.TARGET.test(t || '') && (isMine(t) ? !!baseId(rec, t) && (!TB.kit() || !!TB.template(baseId(rec, t)))
  : (!TB.kit() || !!TB.template(TB.idOf(t)))));
const savedTarget = rec => OLD_TARGETS[rec.layout?.target] || rec.layout?.target;
// The first template shown: A5 when it is on offer (the creator's ticks, tplOffered), else the first one offered.
const firstTarget = () => { const on = tplOffered(), a5 = TB.idOf(DEFAULT_TARGET);
  return TB.targetOf((on.find(x => x.id === a5) || on[0])?.id || a5); };
// While the Gallery is open, the template being tried is shown (and exported) without being saved.
// 'Changes for the author' left the Gallery (Owner OK 4 Dec, row …8173-be24): a book saved on it shows its last printed look.
const layoutTarget = rec => { if (GAL.id === rec.id && GAL.try) return GAL.try;
  let t = savedTarget(rec);
  if (t === 'changes') t = OLD_TARGETS[rec.layout?.print] || rec.layout?.print;
  return t !== 'changes' && knownTarget(t, rec) ? t : firstTarget(); };
const targetName = (target, rec) => target === 'changes' ? T('targetChanges') : isMine(target) ? mineCopy(rec, target)?.name || T('tplYours')
  : TB.template(TB.idOf(target))?.name || TB.idOf(target) || target;
function layoutSettings(rec, target = layoutTarget(rec)) {
  const id = baseId(rec, target), old = Object.keys(OLD_TARGETS).find(k => OLD_TARGETS[k] === target);
  let saved = rec.layout?.settings?.[target] || (old && rec.layout?.settings?.[old]?.languages ? { languages: rec.layout.settings[old].languages } : undefined);
  if (isMine(target)) {                     // the book's copy of her layout, or (trying it, or not copied yet) the layout's own
    const c = mineCopy(rec, target);
    if (c) saved = { languages: saved?.languages || (TB.kit() ? TB.startLanguages(c.from, rec.book.languages) : undefined), ...c,
      look: saved?.from && !(GAL.id === rec.id && GAL.try === target && ML.get(TB.idOf(target))) ? saved.look || {} : c.look };
  }
  return Layout.normaliseSettings(rec.book, 'custom', saved || (id && TB.kit() ? { languages: TB.startLanguages(id, rec.book.languages) } : undefined));
}
function setLayout(rec, target, settings) {
  rec.layout = rec.layout || { target: DEFAULT_TARGET, settings: {} };
  if (!(GAL.id === rec.id && GAL.try === target)) {        // a template only tried in the Gallery is not picked yet
    rec.layout.target = target;
    if (target !== 'changes') rec.layout.print = target;   // the last printed look, carried in the changes file
  }
  rec.layout.settings = { ...(rec.layout.settings || {}), ...(settings ? { [target]: settings } : {}) };
  queueSave();
}
function layoutData(rec) {
  const settings = layoutSettings(rec), target = layoutTarget(rec);
  const story = rec.story.map(s => ({ number: s.number,
    title: Object.fromEntries(rec.book.languages.map(l => [l, Work.value(rec, s.number, 'title', l)])),
    text: Object.fromEntries(rec.book.languages.map(l => [l, Work.value(rec, s.number, 'text', l)])) }));
  const languageMeta = Object.fromEntries(rec.book.languages.map(l => [l, langName(l, rec.book.languageNames)]));
  if (TB.idOf(target)) return layoutFormat(rec, target) === 'epub' ? epubData(rec, target) : templateData(rec, target, settings, story, languageMeta);
  return Layout.buildLayout({ book: rec.book, story, settings, urls: S.mine?.urls || {}, languageMeta });
}
// Format = EPUB (Owner 4 Dec, row …8157): the layout makes the Apple Books file (epub.js) in place of a PDF. The Preview
// shows the file's own screens: its markup and stylesheet at the size the pages were measured to fit (once per change).
const layoutFormat = (rec, target = layoutTarget(rec)) => {
  const id = target !== 'changes' && baseId(rec, target), tpl = id && TB.template(id);
  return tpl && LS.hasFormat(id) ? LS.formatOf(LS.effective(tpl, layoutSettings(rec, target).look)) : 'pdf';
};
const EPV = { key: '', data: null, asked: {} };
const EPV_CSS = '.bd{flex:none;position:relative;box-shadow:0 1mm 5mm rgba(0,0,0,.22)}.bd.pg{background:#FFFDF8}';
const epubDiv = body => body.replace(/^<body class="/, '<div class="bd ').replace(/<\/body>$/, '</div>');
function epubData(rec, target) {
  const src = laySource(rec, target), urls = S.mine?.urls || {}, heard = VC.takes[rec.id] ? heardTakes(rec.id) : {};
  const pics = { pages: {} };
  for (const [which, path] of src.want) {
    if (!urls[path]) continue;
    if (which === 'front' || which === 'back') pics[which] = { path: urls[path] }; else pics.pages[which] = { path: urls[path] };
  }
  const voiced = hasVoiceIn(heard, src.shown);
  const key = JSON.stringify([rec.id, target, src.shown, src.story, src.want.map(([w, p]) => [w, urls[p] || '']), voiced,
    Object.keys(heard).filter(k => heard[k].noTitle === true), S.ui]);
  if (EPV.key !== key) {
    const { size, cuts } = abMeasure(src.story, src.shown, pics, heard);
    const o = { title: titleOf(rec.book.titles, rec.book.languages, src.shown[0]), lang: src.shown[0], play: voiced ? T('abPlay') : '' };
    const pages = Epub.sheets(src.story, src.shown, pics, cuts, heard).map((sh, i) => ({ kind: sh.kind, no: i + 1,
      spread: sh.kind === 'cover' ? 0 : sh.kind === 'back' ? -1 : src.story[sh.n - 1].number, html: epubDiv(Epub.bodyHtml(sh, o)) }));
    const css = Epub.css(size).replace(/html, body \{/, '.bd {').replace(/\nbody \{/, '\n.bd {') + EPV_CSS;
    Object.assign(EPV, { key, data: { widthMm: Epub.W * 25.4 / 96, heightMm: Epub.H * 25.4 / 96, single: true, size, pages, sheets: null, css, missingTitles: [] } });
  }
  return EPV.data;
}
// A template layout is made in the background (pictures decoded and prepared, text measured): the last one is kept,
// and until it is ready the Layout tab shows a waiting note in its place ({pending}), or {error} when it failed.
const TPL = { key: '', data: null, error: null, busy: null };
// The child's name on the front cover (Owner 4 Dec, row …813e): she types it herself, on the Book layout and her own layouts.
// One name per book (not part of a layout she saves, nor of the changes file).
const kidOn = (rec, target) => target !== 'changes' && (isMine(target) || baseId(rec, target) === 'book');
const kidName = (rec, target) => kidOn(rec, target) ? String(rec.layout?.childName || '').trim().slice(0, 40) : '';
function templateData(rec, target, settings, story, languageMeta) {
  const urls = S.mine?.urls || {};
  const childName = kidName(rec, target);
  const key = JSON.stringify([rec.id, target, settings.languages, settings.look || null, story, Object.keys(urls).length, childName]);
  if (TPL.key === key && TPL.data) return TPL.data;
  if (TPL.key !== key) {
    Object.assign(TPL, { key, data: null, error: null });
    TPL.busy = TB.buildTemplate({ book: rec.book, story, languages: settings.languages, look: settings.look || null, templateId: baseId(rec, target), urls, languageMeta, bookKey: rec.id, childName })
      .then(d => { if (TPL.key === key) { TPL.data = d; render(); } return d; },
        e => { console.warn('template layout failed', e); if (TPL.key === key) { TPL.error = e; render(); } throw e; });
    TPL.busy.catch(() => {});
  }
  return { pending: !TPL.error, error: !!TPL.error, widthMm: 210, heightMm: 297, pages: [], sheets: null, css: '', missingTitles: [] };
}
// The look last picked for print, sent with the changes file (docs/book-file-format.md §2 "layout"; the author may ignore it).
// An eBooks template is written as target "template" + its id; an older "tv" / "a5" / "custom" pick, as its template.
function layoutChoice(rec) {
  const saved = savedTarget(rec);
  const target = OLD_TARGETS[rec.layout?.print] || rec.layout?.print || (saved && saved !== 'changes' ? saved : null);
  const id = baseId(rec, target);         // one of her layouts reaches the author as the template it came from
  const st = id ? layoutSettings(rec, target) : null;
  return id ? { target: 'template', template: id, settings: { languages: st.languages, ...(st.look || {}) } } : undefined;
}
const pdfName = (rec, target) => fileName(rec).replace(/\.changes\.json$/, '') + ` - ${targetName(target, rec).replace(/[\\/:*?"<>|]+/g, ' ').trim()}.pdf`;
async function exportPdf(rec) {
  if (S.exporting) return;
  const target = layoutTarget(rec);
  S.exporting = true; render();
  try {
    let data = layoutData(rec);
    if (data.pending) data = await TPL.busy.catch(() => null);
    if (!data || data.error) { toast(T('pdfFail')); return; }
    await makeAndSavePdf(rec.book, data, pdfName(rec, target));
  } finally { S.exporting = false; render(); }
}
// Make the PDF and save it (or ask, on iOS Safari); errors become a toast. Shared by My workshop and the Library.
async function makeAndSavePdf(book, data, name) {
  try {
    const out = await Pdf.makePdf(data, { title: titleOf(book.titles, book.languages, S.ui) });
    const blob = new Blob([out.bytes], { type: 'application/pdf' });
    window.bePdf = { name, pages: out.pages, ms: out.ms, steps: out.steps, size: out.bytes.length };   // read by the QA scripts
    const r = await savePdf(name, blob);
    if (r === 'saved') toast(T('pdfSaved', { file: name, n: out.pages }));
    else if (r === 'ask') S.pdfReady = { name, blob, pages: out.pages };
  } catch (e) {
    const sc = e?.code === 'fontMissing' && e.detail;
    const language = sc && book.languages.filter(l => Layout.scriptFor(l) === sc).map(l => langName(l, book.languageNames)).join(', ');
    window.bePdf = { error: e?.code || String(e) };
    console.warn('PDF export failed', e);
    toast(sc ? T('pdfFont', { language: language || sc }) : T('pdfFail'));
  }
}
// Download PDF from the Library: the book as shared, in the creator's preset for this person (layout + story languages,
// else A5 in the menu language); nothing to choose. Pictures come straight from the Library folder.
async function libPdf(id) {
  const entry = libEntry(id);
  if (!entry || S.libPdf) return;
  S.libPdf = id; render();
  try {
    await loadBook(id);
    const B = S.books[id];
    if (!B?.book) { toast(T('pdfFail')); return; }
    const { book, story, dir } = B;
    // The creator's preset "a5" / "tv" prints in eBooks' template of that name (row …811b).
    const target = OLD_TARGETS[entry.layout] || (TB.TARGET.test(entry.layout || '') ? entry.layout : DEFAULT_TARGET);
    const settings = Layout.normaliseSettings(book, 'custom', { languages: Read.shownLangs(book.languages, { preset: entry.story, ui: S.ui }) });
    const urls = Object.fromEntries(Shelf.picturePaths(book).map(p => [p, dir + p]));
    const languageMeta = Object.fromEntries(book.languages.map(l => [l, langName(l, book.languageNames)]));
    const lines = story.map(s => ({ number: s.number, title: s.title || {}, text: s.text || {} }));
    const data = await TB.buildTemplate({ book, story: lines, languages: settings.languages, templateId: TB.idOf(target), urls, languageMeta, bookKey: 'lib:' + id });
    const name = `${titleOf(book.titles, book.languages, S.ui).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'book'} - ${targetName(target)}.pdf`;
    await makeAndSavePdf(book, data, name);
  } catch (e) {                                              // the book or its template could not be read: say so, never stop silently
    window.bePdf = { error: e?.code || String(e) };
    console.warn('Library PDF failed', e);
    toast(T('pdfFail'));
  } finally { S.libPdf = null; render(); }
}
const layRow = (label, control) => `<div class="sl">${esc(label)}</div><div class="sc">${control}</div>`;

// Layout settings for an eBooks template: eBooks' panel (layout-settings.js); her changes stay with this book.
const LSUI = { dd: '', fcOwn: '', name: '' };
function setLook(rec, patch) {
  const target = layoutTarget(rec), st = layoutSettings(rec, target);
  st.look = LS.withPatch(st.look, patch);
  setLayout(rec, target, st); render();
}
function layoutSettingsPanel(rec, target, st) {
  if (target === 'changes') return '';
  const id = baseId(rec, target), tpl = id && TB.template(id);
  if (tpl && LS.options()) {
    const base = TB.kit().base;
    return LS.panel({ tplId: id, tpl, head: nameRow(rec, target), look: st.look || {}, on: st.languages, ui: { dd: LSUI.dd, fcOwn: LSUI.fcOwn === target },
      kid: kidOn(rec, target) ? { name: rec.layout?.childName || '' } : null,
      langs: rec.book.languages.map(code => ({ code, label: langName(code, rec.book.languageNames) })),
      has: LS.hasPictures(Object.keys(TB.artPaths(rec.book, rec.story))), base: base.colours || {}, bodyPt: base.sizes_pt?.body, T });
  }
  const langs = st.languages;               // a template sets the look; the reader picks the languages
  return `<div class="setpanel"><div class="seth">${esc(T('layoutSettings'))}</div><div class="setgrid">${layRow(T('languages'), `<span class="lchips">${rec.book.languages.map(l => { const on = langs.includes(l);
    return `<button class="tchip" aria-pressed="${on}" data-act="lay-lang" data-code="${esc(l)}">${on ? '✓ ' : ''}${esc(langName(l, rec.book.languageNames))}</button>`; }).join('')}</span>`)}</div></div>`;
}

// Name + Save (eBooks' tplRow): an empty name saves under the shown one. A name of one of hers asks "Replace it?"; any
// other name in use (a built-in's) saves as "name_1"… Hers also show Rename… and Delete. Saved, this book uses it.
function nameRow(rec, target) {
  const mine = isMine(target) && !!ML.get(TB.idOf(target));
  const out = ML.signedOut() && ML.count() ? `<span class="tiny muted lsnote">${esc(T('mkKeptDevice'))} <a href="/signin/?next=${encodeURIComponent(location.pathname + location.hash)}">${esc(T('mkSignIn'))}</a></span>` : '';
  return `<div class="tplrow"><input class="box" id="tpl-name" value="${esc(LSUI.name)}" placeholder="${esc(targetName(target, rec))}" maxlength="${ML.NAME_MAX}" aria-label="${esc(T('lsNameL'))}" title="${esc(T('lsNameL'))}"><button class="btn small primary" data-act="ls-save">${esc(T('lsSave'))}</button>${mine
    ? `<button class="btn small" data-act="ls-rename">${esc(T('lsRename'))}</button><button class="btn small quiet danger" data-act="ls-delete">${esc(T('lsDelete'))}</button>` : ''}</div>${out}`;
}
async function mineSave(rec) {
  const target = layoutTarget(rec), st = layoutSettings(rec, target), from = baseId(rec, target);
  if (!from) return;
  let name = ML.cleanName(LSUI.name) || ML.cleanName(targetName(target, rec));
  const cards = galleryCards(rec), taken = n => cards.find(c => c[1].toLocaleLowerCase(S.ui) === n.toLocaleLowerCase(S.ui));
  const { picture_sizes: ownSizes, ...look } = st.look || {};      // a spread's own size is this book's, not the layout's
  const same = taken(name);
  let lay;
  try {
    if (same && isMine(same[0]) && ML.get(TB.idOf(same[0])) && confirm(T('lsReplaceQ', { name: same[1] }))) {
      lay = await ML.replace(TB.idOf(same[0]), { from, look }); toast(T('lsReplacedT', { name: lay.name }));
    } else {
      if (same) name = ML.freeName(name, taken);
      lay = await ML.add({ name, from, look }); toast(T('lsSavedT', { name }));
    }
  } catch (e) { if (e.code === 'full') { toast(T('lsFullT', { max: ML.MAX })); return; } throw e; }
  galleryClose(); LSUI.name = '';
  setLayout(rec, TB.targetOf(lay.id), { ...st, from: lay.from, name: lay.name, look: ownSizes ? { ...lay.look, picture_sizes: ownSizes } : lay.look });
  render();
}
async function mineRename(rec) {
  const target = layoutTarget(rec), lay = ML.get(TB.idOf(target));
  if (!lay) return;
  const name = ML.cleanName(prompt(T('lsRenameQ'), lay.name));
  if (!name || name === lay.name) return;
  await ML.rename(lay.id, name);
  const st = layoutSettings(rec, target);
  setLayout(rec, target, { ...st, name }); toast(T('lsRenamedT', { name })); render();
}
// Deleted: this book goes back to the template the layout came from, with the same settings (books keep what they have).
async function mineDelete(rec) {
  const target = layoutTarget(rec), lay = ML.get(TB.idOf(target));
  if (!lay || !confirm(T('lsDeleteQ', { name: lay.name }))) return;
  const st = layoutSettings(rec, target), back = TB.targetOf(lay.from);
  await ML.remove(lay.id);
  galleryClose();
  const { from, name, ...keep } = st;
  setLayout(rec, back, keep); toast(T('lsDeletedT', { name: lay.name })); render();
}

function layoutNote(target, rec) {
  if (target !== 'changes' && layoutFormat(rec, target) === 'epub') return T('noteEpub', { name: targetName(target, rec) });
  return target === 'changes' ? T('noteChanges') : T('noteTemplate', { name: targetName(target, rec) });
}

// The template line + Gallery with Select (row …811b), as in eBooks' Layout tab (v2.48.0): the line shows the template in use;
// tapping it opens the Gallery; a tile tapped is tried in the Preview below; Select (or a double tap) picks it; ✕ puts the
// pick back. Find, filters and sort show once the Gallery holds more than GALLERY_TOOLS_AT tiles.
const GAL = { id: '', try: '', q: '', kind: 'all', sort: '', lastK: '', lastAt: 0 };
const GALLERY_TOOLS_AT = 8;
const GAL_KINDS = [['all', 'tplAll'], ['built', 'tplBuilt'], ['series', 'tplSeries'], ['mine', 'tplYours']];
const galKind = id => /^sr-/.test(id) ? 'series' : /^my-/.test(id) ? 'mine' : 'built';
const GAL_TAG = { series: 'tplSeries', mine: 'tplYours', built: 'tplBuilt' };
// [target, name, tag]: Changes for the author first (always shown, like eBooks' first tile), then the templates on offer.
// A pick that is no longer on offer (or the kit still loading) stays in the list.
function galleryCards(rec) {
  // Built-ins first, then hers (eBooks: "Yours" after the built-ins).
  const list = tplOffered().map(x => [TB.targetOf(x.id), x.name || x.id, T(GAL_TAG[galKind(x.id)])])
    .concat(ML.list().filter(x => TB.template(x.from)).map(x => [TB.targetOf(x.id), x.name, T('tplYours')]));
  for (const t of [savedTarget(rec), layoutTarget(rec)]) if (TB.idOf(t) && knownTarget(t, rec) && !list.some(([k]) => k === t)) list.unshift([t, targetName(t, rec), T(GAL_TAG[galKind(TB.idOf(t))])]);
  return list;
}
// eBooks' 'Create new layout' tile (its ownTile), the Gallery's first: it opens Make a book (Owner OK 4 Dec, row …8173-be24).
function newTile() {
  const fr = (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="2" fill="#FFFFFF" stroke="#2F6B5E" stroke-width="1" stroke-dasharray="3 2"/>`;
  const plus = (x, y) => `<circle cx="${x}" cy="${y}" r="6" fill="#2F6B5E"/><path d="M${x - 3} ${y}h6M${x} ${y - 3}v6" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/>`;
  const lines = (x, y, w) => [0, 1, 2].map(i => `<rect x="${x}" y="${y + i * 6}" width="${w * (i === 2 ? .6 : 1)}" height="2.4" rx="1" fill="#9C948A"/>`).join('');
  const svg = `<svg class="tplthumb own" viewBox="0 0 160 100" aria-hidden="true" focusable="false"><rect x="13" y="12" width="136" height="80" rx="3" fill="#000" opacity=".1"/>
    <rect x="12" y="10" width="68" height="80" rx="2" fill="#FFFDF8"/><rect x="80" y="10" width="68" height="80" rx="2" fill="#FFFDF8"/>
    ${fr(18, 16, 56, 44)}${plus(46, 38)}${fr(20, 66, 52, 18)}${lines(24, 70, 44)}${fr(86, 16, 26, 30)}${plus(99, 31)}${fr(116, 16, 26, 30)}${plus(129, 31)}${fr(88, 52, 52, 32)}${lines(92, 58, 44)}</svg>`;
  return `<button class="tplcard pic tplown" aria-pressed="false" data-act="mk-start" aria-label="${esc(T('galNew'))}: ${esc(T('galNewS'))}">${svg}<span class="ownw"><b>${esc(T('galNew'))}</b><span class="ownsub">${esc(T('galNewS'))}</span><span class="tiny">${esc(T('galNewD'))}</span></span></button>`;
}
function templateLine(rec, target) {
  const open = GAL.id === rec.id, cur = galleryCards(rec).find(c => c[0] === target) || [target, targetName(target, rec), ''];
  return `<div class="tplnow"><button class="tplpick" data-act="${open ? 'tpl-close' : 'tpl-gallery'}" data-k="${esc(target)}" aria-expanded="${open}" aria-controls="tpl-gallery"
      aria-label="${esc(T('tplLab'))}: ${esc(cur[1])}. ${esc(T(open ? 'tplCloseG' : 'tplOpenG'))}"><span class="tplname"><span class="tiny tpllab" id="tpl-h">${esc(T('tplLab'))}</span><b>${esc(cur[1])}</b>${cur[2] ? `<span class="tiny muted">${esc(cur[2])}</span>` : ''}</span><span class="ddcar" aria-hidden="true">${open ? '▴' : '▾'}</span></button>
    ${open ? `<span class="tplbtns"><button class="btn primary" data-act="tpl-select">${esc(T('tplSelect'))}</button></span>` : ''}</div>`;
}
function galleryView(rec, target) {
  if (GAL.id !== rec.id) return '';
  const all = galleryCards(rec), tools = all.length > GALLERY_TOOLS_AT, q = GAL.q.trim().toLocaleLowerCase(S.ui);
  let shown = all;
  if (tools) {                             // Create new layout stays the first tile: sort and filter never move or hide it
    shown = all.filter(([k, name]) => (GAL.kind === 'all' || galKind(TB.idOf(k)) === GAL.kind) && (!q || name.toLocaleLowerCase(S.ui).includes(q)));
    if (GAL.sort === 'az') shown = [...shown].sort((a, b) => a[1].localeCompare(b[1], S.ui));
  }
  const art = galleryArt(rec);
  const cards = newTile() + shown.map(([k, name, tag]) => `<button class="tplcard pic" aria-pressed="${k === target}" data-act="xt-pick" data-k="${esc(k)}">${tplThumb(k, art, rec)}<b>${esc(name)}</b><span class="tiny">${esc(tag)}</span></button>`).join('');
  const find = tools ? `<div class="tplfind" role="group" aria-label="${esc(T('tplTools'))}">
      <input class="box" type="search" id="tpl-q" placeholder="${esc(T('tplFind'))}" aria-label="${esc(T('tplFind'))}" value="${esc(GAL.q)}">
      <div class="pills" role="group" aria-label="${esc(T('tplShow'))}">${GAL_KINDS.map(([k, l]) => `<button class="pill" aria-pressed="${GAL.kind === k}" data-act="tpl-kind" data-k="${k}">${esc(T(l))}</button>`).join('')}</div>
      <label class="tiny muted tplsort">${esc(T('tplSort'))} <select class="box" id="tpl-sort"><option value=""${GAL.sort ? '' : ' selected'}>${esc(T('tplSortBuilt'))}</option><option value="az"${GAL.sort === 'az' ? ' selected' : ''}>${esc(T('tplSortAz'))}</option></select></label></div>` : '';
  return `<div class="tplgallery" id="tpl-gallery"><button class="tplx" data-act="tpl-close" aria-label="${esc(T('tplCloseG'))}">✕</button><div class="tiny muted tplhint">${esc(T('tplHint'))}</div>${find}
    <div class="tplcards" role="group" aria-labelledby="tpl-h">${shown.length || !tools ? cards : cards + `<div class="tiny muted">${esc(T('tplNone'))}</div>`}</div></div>`;
}
function galleryClose() { Object.assign(GAL, { id: '', try: '', lastK: '' }); }
function gallerySelect(rec) {
  const target = layoutTarget(rec), st = layoutSettings(rec, target);   // read while trying: one of hers comes as saved now
  galleryClose();
  setLayout(rec, target, st); render();
}
function galleryClick(rec, a, k) {
  if (a === 'tpl-gallery') { Object.assign(GAL, { id: rec.id, try: '', lastK: '' }); render(); return true; }
  if (a === 'tpl-close') { galleryClose(); render(); return true; }
  if (a === 'tpl-select') { gallerySelect(rec); return true; }
  if (a === 'tpl-kind') { GAL.kind = GAL_KINDS.some(([x]) => x === k) ? k : 'all'; render(); return true; }
  if (a === 'xt-pick' && GAL.id === rec.id && knownTarget(k, rec)) {
    // A second tap on the same tile soon after = Select (our own timer: the first tap re-draws the tile, so dblclick may be lost).
    // The window starts when the first tap's work is done: trying a template can keep the page busy for a second or more
    // (the Preview is laid out), and a second tap made meanwhile only arrives after it.
    // So a second tap on that tile counts while its layout is still being made, and for 500 ms after it shows.
    const twice = GAL.lastK === k && (GAL.making || Date.now() - GAL.lastAt < 500);
    Object.assign(GAL, { try: k, lastK: k, making: false });
    if (twice) { gallerySelect(rec); return true; }
    render(); GAL.lastAt = Date.now();
    const made = !TPL.data && !TPL.error && TPL.busy;
    if (made) {
      GAL.making = true;
      made.catch(() => {}).finally(() => { if (GAL.lastK === k && GAL.making) Object.assign(GAL, { making: false, lastAt: Date.now() }); });
    }
    return true;
  }
  return false;
}
// The picture in every tile: this book's first scene picture (else its cover), drawn into the template's shape.
function galleryArt(rec) {
  const paths = TB.artPaths(rec.book, rec.story), urls = S.mine?.urls || {};
  const path = paths['spread-01'] || paths.cover;
  return path ? urls[path] || '' : '';
}
// A small open-book drawing of a template (eBooks' bookThumb, 3 Dec): the page shape, where the picture and the text sit,
// colour or colouring picture, with this book's own picture in the frame. One SVG, no extra request per tile.
let THUMB_N = 0;
function tplThumb(target, art, rec) {
  const W = 160, H = 100, n = ++THUMB_N, svg = body => `<svg class="tplthumb" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">${body}</svg>`;
  if (target === 'changes') {               // a sheet of changes with a pencil mark: the file that goes back to the author
    const rows = [0, 1, 2, 3, 4].map(i => `<rect x="58" y="${26 + i * 10}" width="${i === 4 ? 26 : 44}" height="3" rx="1.2" fill="${i === 1 || i === 3 ? '#2F6B5E' : '#9C948A'}"/>`).join('');
    return svg(`<rect x="51" y="13" width="60" height="80" rx="3" fill="#000" opacity=".1"/><rect x="50" y="10" width="60" height="80" rx="3" fill="#FFFDF8"/>${rows}<path d="M98 66 l14 -14 l5 5 l-14 14 l-7 2z" fill="#E07B39"/>`);
  }
  const from = baseId(rec, target), st = isMine(target) ? LS.effective(TB.template(from), mineCopy(rec, target)?.look) : TB.template(from)?.settings || {};
  const lineArt = st.pictures?.main === 'colouring';
  const ink = '#' + String(st.parts?.['spread-title']?.colour || '3A3530').replace('#', '');
  const pic = (x, y, w, h, c = `tc${n}`) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5" fill="#E9E2D6"/>${art
    ? `<image href="${esc(art)}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${c})"${lineArt ? ` filter="url(#tl${n})"` : ''}/>`
    : `<path d="M${x} ${y + h * .78} q${w * .3} ${-h * .3} ${w * .55} ${-h * .08} t${w * .45} ${-h * .12} V${y + h} H${x}Z" fill="#B9CDB1"/>`}`;
  const lines = (x, y, w, rows) => `<rect x="${x}" y="${y}" width="${w * .62}" height="3.4" rx="1.2" fill="${ink}"/>`
    + Array.from({ length: rows }, (_, i) => `<rect x="${x}" y="${y + 8 + i * 5.2}" width="${w * (i === rows - 1 ? .55 : .92)}" height="2.2" rx="1" fill="#9C948A"/>`).join('');
  const clip = (x, y, w, h, id = `tc${n}`) => `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.5"/></clipPath>`;
  const defs = c => `<defs>${c}<filter id="tl${n}"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope="2.4" intercept="-.55"/><feFuncG type="linear" slope="2.4" intercept="-.55"/><feFuncB type="linear" slope="2.4" intercept="-.55"/></feComponentTransfer></filter>
    <linearGradient id="tg${n}" x1="0" x2="1"><stop offset=".82" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".16"/></linearGradient>
    <linearGradient id="th${n}" x1="1" x2="0"><stop offset=".82" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".12"/></linearGradient></defs>`;
  if (from === 'tv' || st.arrangement === 'one_page' || (LS.hasFormat(from) && LS.formatOf(st) === 'epub')) {   // one widescreen page (an ePUB screen too): picture left, text beside it
    const x = 10, y = 14, w = 140, h = 78.8;
    return svg(defs(clip(x, y, w * .58, h)) + `<rect x="${x - 3}" y="${y - 3}" width="${w + 6}" height="${h + 6}" rx="4" fill="#2E2B28"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#FFFDF8"/>`
      + pic(x, y, w * .58, h) + lines(x + w * .63, y + 14, w * .33, 5) + `<rect x="${W / 2 - 14}" y="${y + h + 3}" width="28" height="3" rx="1.5" fill="#2E2B28"/>`);
  }
  // An open book: two pages on a soft shadow, the gutter shaded.
  const pw = st.arrangement === 'facing' || st.arrangement === 'picture_text' ? 58 : 64, ph = Math.min(88, pw * 1.414);
  const by = (H - ph) / 2 + 2, L = (W - pw * 2) / 2, R = L + pw;
  const book = `<rect x="${L - 1}" y="${by + 2}" width="${pw * 2 + 2}" height="${ph}" rx="3" fill="#000" opacity=".12"/><rect x="${L}" y="${by}" width="${pw}" height="${ph}" rx="2" fill="#FFFDF8"/><rect x="${R}" y="${by}" width="${pw}" height="${ph}" rx="2" fill="#FFFDF8"/>`;
  const gutter = `<rect x="${L}" y="${by}" width="${pw}" height="${ph}" fill="url(#tg${n})"/><rect x="${R}" y="${by}" width="${pw}" height="${ph}" fill="url(#th${n})"/>`;
  if (st.arrangement === 'picture_text') {                    // a picture on every page, the text on it
    const page = (x, c) => pic(x + 3, by + 3, pw - 6, ph - 6, c) + `<rect x="${x + 6}" y="${by + ph - 26}" width="${pw - 12}" height="19" rx="3" fill="#FFFDF8" opacity=".9"/>${lines(x + 9, by + ph - 23, pw - 18, 2)}`;
    return svg(defs(clip(L + 3, by + 3, pw - 6, ph - 6) + clip(R + 3, by + 3, pw - 6, ph - 6, `tc${n}r`)) + book + page(L, `tc${n}`) + page(R, `tc${n}r`) + gutter);
  }
  const fit = st.picture_width === 'fit' ? 4 : 0;
  return svg(defs(clip(L + fit, by + fit, pw - fit * 2, ph - fit * 2)) + book + pic(L + fit, by + fit, pw - fit * 2, ph - fit * 2)
    + lines(R + 7, by + 12, pw - 14, Math.max(3, Math.round(ph / 12))) + gutter);
}
function overflowMap() {
  const out = {};
  if (PV.key && PV.overflow) for (const x of PV.overflow) (out[x.spread] ||= []).push(x.lang);
  return out;
}
function layoutView(rec) {
  const target = layoutTarget(rec), st = layoutSettings(rec, target), data = layoutData(rec), over = overflowMap();
  const selected = S.layoutScene[rec.id] ?? 0;
  const missing = Object.fromEntries(data.missingTitles.map(x => [x.spread, x.languages]));
  const exportLabel = S.exporting ? T('making') : target === 'changes' ? T(rec.sent ? (rec.sent.via === 'inbox' ? 'saveCopy' : 'saveAgain') : 'sendBack') : T('exportA');
  const card = `<section class="card xcard"><div class="xline">${templateLine(rec, target)}<div class="xrow">
    <button class="btn primary" data-act="layout-export" ${S.exporting || data.error ? 'disabled aria-busy="true"' : data.single && !appleDevice() ? 'disabled' : ''}>${esc(exportLabel)}</button></div></div>${galleryView(rec, target)}
    <div class="xnote" role="note"><span class="xi" aria-hidden="true">i</span><div>${esc(layoutNote(target, rec))}</div></div>
    ${layoutSettingsPanel(rec, target, st)}</section>`;
  const jump = `<div class="side"><div class="eyebrow">${esc(T('jumpTo').toLocaleUpperCase(S.ui))}</div><div class="spreadgrid" id="pv-jump">
    <button class="sq picked ${selected === 0 ? 'on' : ''}" data-act="layout-page" data-k="0" aria-label="${esc(T('cover'))}">C</button>${rec.story.map(s => {
      const bad = over[s.number]?.length || missing[s.number]?.length;
      return `<button class="sq ${bad ? 'ready' : 'picked'} ${selected === s.number ? 'on' : ''}" data-act="layout-page" data-k="${s.number}" aria-label="${esc(T('sceneN', { n: s.number }))}">${s.number}</button>`; }).join('')}</div>
    <div class="legend"><span class="lp">${esc(T('fits'))}</span><span class="lr">${esc(T('runsOver'))}</span></div></div>`;
  const sizes = [['large', 'previewLarge'], ['small', 'previewSmall']].map(([k, label]) => `<button class="pill" aria-pressed="${S.pvSize === k}" data-act="pv-size" data-k="${k}">${esc(T(label))}</button>`).join('');
  let about = '';
  if (selected > 0) {
    const names = (over[selected] || []).map(l => langName(l, rec.book.languageNames));
    const untitled = (missing[selected] || []).map(l => langName(l, rec.book.languageNames));
    if (names.length) about += `<div class="warn" style="margin-top:12px"><b>${esc(T('pageFull', { n: selected }))}</b><div class="small">${esc(T('pageFullHelp', { languages: names.join(', ') }))}</div></div>`;
    if (untitled.length) about += `<div class="warn" style="margin-top:12px"><b>${esc(T('titleMissing', { n: selected }))}</b><div class="small">${esc(T('titleMissingHelp', { languages: untitled.join(', ') }))}</div></div>`;
    const id = target !== 'changes' && baseId(rec, target), tpl = id && TB.template(id);
    if (tpl) about += LS.spreadSize(tpl, st.look || {}, selected, T);
  }
  const pane = `<div class="pane"><div class="row" style="margin-bottom:6px"><b style="font-size:17px">${esc(T('preview'))}</b><span class="tiny muted">· ${esc(targetName(target, rec))}</span><div class="grow"></div><div class="pills" role="group" aria-label="${esc(T('previewSize'))}">${sizes}</div></div>
    <div id="pv-slot"></div>${about}</div>`;
  return `${card}<div class="cols">${jump}${pane}</div>`;
}

function pageCaption(p) {
  if (p.kind === 'cover') return T('cover');
  if (p.kind === 'back') return T('backCover');
  if (p.spread > 0) return `${T('sceneN', { n: p.spread })} · ${T('pageN', { n: p.no })}`;
  return T('pageN', { n: p.no });
}
function previewMarkup(data) {
  if (data.sheets) {
    const half = i => i == null ? '<div class="half"><div class="pg"></div></div>' : `<div class="half" data-spread="${data.pages[i].spread}">${data.pages[i].html}</div>`;
    return `<div class="book">${data.sheets.map((pair, i) => `<section class="sheetrow"><div class="cap">${esc(T('sheetSide', { sheet: Math.floor(i / 2) + 1, side: i % 2 + 1 }))}</div><div class="sheet">${half(pair[0])}${half(pair[1])}</div></section>`).join('')}</div>`;
  }
  const rows = [];
  for (const p of data.pages) {
    const last = rows.at(-1);
    if (last && last.spread === p.spread && !['cover', 'back'].includes(p.kind)) last.pages.push(p);
    else rows.push({ spread: p.spread, pages: [p] });
  }
  return `<div class="book">${rows.map(r => `<section class="sp" data-spread="${r.spread}"><div class="cap">${esc(pageCaption(r.pages[0]))}</div><div class="pair">${r.pages.map(p => p.html).join('')}</div></section>`).join('')}</div>`;
}
function fitLayoutPreview() {
  const book = PV.host?.shadowRoot.querySelector('.book');
  if (!book || !PV.data) return;
  const small = S.pvSize === 'small', sheets = !!PV.data.sheets, single = !!PV.data.single, cols = small ? (sheets || single ? 2 : 3) : 1;
  const unit = single ? PV.data.widthMm : 2 * PV.data.widthMm + (sheets ? 0 : 4);   // an ePUB screen is one wide page, not a pair
  const pairPx = (cols * unit + 12 + (cols - 1) * 9) * 96 / 25.4;
  book.style.setProperty('--cols', cols); book.style.setProperty('--z', Math.max(.05, Math.min(1, (PV.host.clientWidth - 18) / pairPx)).toFixed(4));
  markLayoutPreview();
}
function markLayoutPreview() {
  const root = PV.host?.shadowRoot, selected = S.mine?.rec ? (S.layoutScene[S.mine.rec.id] ?? 0) : 0;
  if (!root) return;
  root.querySelectorAll('[data-spread]').forEach(el => el.classList.toggle('on', +el.dataset.spread === selected));
  root.querySelectorAll('.body').forEach(el => el.classList.toggle('over', PV.overflow.some(x => x.spread === spreadOf(el) && x.lang === el.dataset.lang)));
}
// A text box's scene: its own data-spread (Book Editor's pages) or its page's (template pages).
const spreadOf = el => +(el.dataset.spread ?? el.closest('[data-spread]')?.dataset.spread);
function measureLayoutPreview(key) {
  const root = PV.host?.shadowRoot;
  if (!root || PV.key !== key) return;
  const next = [...root.querySelectorAll('.body')].filter(el => el.querySelector('.flow')?.scrollHeight > el.clientHeight + 1)
    .map(el => ({ spread: spreadOf(el), lang: el.dataset.lang }));
  const changed = JSON.stringify(next) !== JSON.stringify(PV.overflow);
  PV.overflow = next; markLayoutPreview();
  if (changed) render();
}
function mountLayoutPreview() {
  const slot = document.getElementById('pv-slot'), rec = S.mine?.rec;
  if (!slot || !rec || S.route.tab !== 'layout') return;
  if (!ML.ML.loaded && !ML.ML.loading) ML.load().catch(e => console.warn('layouts', e));   // her own layouts, for the Gallery
  if ((!TB.kit() || !LS.options()) && !PV.kitAsked) { PV.kitAsked = true; Promise.all([TB.loadKit(), LS.loadOptions()]).then(render, e => { PV.kitAsked = false; console.warn('templates kit', e); }); }
  const data = layoutData(rec), target = layoutTarget(rec);
  if (data.single && !EPV.asked[rec.id]) {    // an ePUB layout: this book's voice, for the cover's ▶ and the Export sheet
    EPV.asked[rec.id] = true;                 // read again on each visit: voices recorded on another device since show up
    Promise.all([loadTakes(rec.id, true), loadVoices(rec.id, true)]).then(() => { if (S.mine?.rec === rec && S.route.tab === 'layout') render(); }, () => {});
  }
  const key = JSON.stringify([rec.id, target, layoutSettings(rec), rec.edits || [], data.pending ? 'wait' : data.error ? 'error' : data.single ? EPV.key : TB.idOf(target) ? TPL.key : '']);
  if (!PV.host) {
    PV.host = document.createElement('div'); PV.host.className = 'pvhost'; PV.host.attachShadow({ mode: 'open' });
    PV.host.addEventListener('scroll', () => { PV.scroll = PV.host.scrollTop; });
    PV.host.addEventListener('click', e => { const x = e.composedPath().find(n => n.dataset?.spread); if (!x || +x.dataset.spread < 0) return;
      S.layoutScene[rec.id] = +x.dataset.spread; render(); });
    PV.observer = new ResizeObserver(fitLayoutPreview); PV.observer.observe(PV.host);
  }
  slot.appendChild(PV.host); PV.host.scrollTop = PV.scroll;
  if (PV.key !== key) {
    PV.key = key; PV.data = data; PV.overflow = [];
    const msg = data.pending ? T('tplWait') : data.error ? T('tplFail') : '';
    PV.host.shadowRoot.innerHTML = `<style>${data.css}\n${PV_CSS}</style>${msg ? `<div class="pv-msg" role="status">${esc(msg)}</div>` : previewMarkup(data)}`;
    document.fonts.ready.then(() => requestAnimationFrame(() => { fitLayoutPreview(); measureLayoutPreview(key); }));
  } else { PV.data = data; fitLayoutPreview(); markLayoutPreview(); }
}

// ---- The book: eBook Production's renderBook (header with the book's picker pill, nav.steps, the tab) ----
function bookScreen() {
  const { id } = S.route, M = S.mine, back = `<div class="row"><button class="btn" data-act="go" data-k="shelf">${esc(T('backShelf'))}</button></div>`;
  if (!M || M.id !== id || M.loading) return header() + `${back}<div class="loading">${esc(T('loading'))}</div>`;
  if (M.gone) return header() + back + problem('notOnShelf');
  const rec = M.rec, story = S.route.tab === 'story', sent = rec.sent;
  const step = (key, num, state, sub, subId) => `<button class="step ${state}${S.route.tab === key ? ' on' : ''}" role="tab" aria-selected="${S.route.tab === key}" data-act="tab" data-k="${key}">
      <span class="num">${num}</span><span class="lbl"><b>${esc(T(key))}</b><span class="sub"${subId ? ` id="${subId}"` : ''}>${esc(sub)}</span></span></button>`;
  const nav = `<nav class="steps" role="tablist">${step('story', sent ? '✓' : '1', sent ? 'done' : 'yours', storySub(rec), 'storysub')}${step('layout', '2', '', T('layoutSub'))}</nav>`;
  return header(rec) + nav + (story ? storyView(rec) : layoutView(rec));
}
// The Story step's line: sent / approved, else the round and what is waiting to go.
const storySub = rec => rec.sent ? sentText(rec.sent) : [T('roundN', { n: Work.round(rec) }), countText(Work.counts(rec)) || T('storySub')].join(' · ');

// ---- Story, as eBook Production's storyTab ----
// The story is shown once, as page text. Each Replace is kept as made: its new words are marked in the colour of whoever
// made it, and it has one note at the side (the words taken out struck through, the new words, Undo). Commented words are amber.
// Selecting words opens a pop-up: Comment on them, or Replace them. Once the round is sent the story is locked.
const edId = id => `ed-${id}`;
// eBooks' paragraphs(): <mark> runs from per-character flags. `tag` is p for the story, span for a title line.
function markedHtml(rec, n, f, l, tag = 'p') {
  const L = Work.layer(rec, n, f, l), text = L.text, C = new Array(text.length).fill('');
  const byId = new Map((rec.edits || []).map(e => [e.id, e]));
  if (f === 'text') for (const c of Work.sceneComments(rec, n)) {
    if (!c.quote || c.lang !== l) continue;
    const i = Work.findQuote(text, c.quote, c.position);
    if (i >= 0) for (let j = i; j < i + c.quote.length; j++) C[j] = C[j] || c.id;
  }
  const out = [];
  let off = 0;
  for (const line of text.split('\n')) {
    let html = '', run = '', e = null, c = '';
    const flush = () => {
      if (!run) return;
      html += !e && !c ? esc(run) : `<mark class="${e ? 'e' : ''}${c ? ' c' : ''}" data-act="mark"${e ? ` data-e="${esc(e)}"${hl(byId.get(e)?.by)}` : ''}${c ? ` data-c="${esc(c)}"` : ''}>${esc(run)}</mark>`;
      run = '';
    };
    for (let i = 0; i < line.length; i++) {
      if (L.owner[off + i] !== e || C[off + i] !== c) { flush(); e = L.owner[off + i]; c = C[off + i]; }
      run += line[i];
    }
    flush();
    out.push(`<${tag} data-para data-n="${n}" data-f="${f}" data-l="${esc(l)}" data-off="${off}"${tag === 'p' && !line.trim() ? ' class="gap"' : ''}>${html}</${tag}>`);
    off += line.length + 1;
  }
  return out.join('');
}
const langLabel = (l, names) => /^(zh|ja|ko)/.test(l) ? langName(l, names) : l.toUpperCase();
// One note per Replace (eBooks' .note.edit): "<avatar> changed", the words taken out struck through, the new words, Undo.
function editNote(rec, e, locked) {
  return `<div class="note edit" id="${esc(edId(e.id))}"${hl(e.by)}><div class="head"><span class="chip">${esc(langLabel(e.lang, rec.book.languageNames))}${e.field === 'title' ? ` · ${esc(T('fTitle'))}` : ''}</span>${Th('whoChanged', { name: chip(e.by) })}</div>
      ${e.quote ? `<div class="quote" lang="${esc(e.lang)}" style="text-decoration:line-through;opacity:.7">${esc(e.quote)}</div>` : ''}
      ${e.text ? `<button class="chnow" data-act="show-change" data-k="${esc(e.id)}" lang="${esc(e.lang)}">${esc(e.text)}</button>` : `<div class="tiny muted">${esc(T('removedW'))}</div>`}
      <div class="tiny muted">${esc(when(e.at))}</div>
      ${locked ? '' : `<div class="row" style="justify-content:flex-end"><button class="btn small quiet" data-act="undo-edit" data-k="${esc(e.id)}">${esc(T('undo'))}</button></div>`}</div>`;
}
// eBooks' pop-up under selected words: one box for a comment or the new words. A title can only be changed.
function popHtml() {
  const P = S.pop;
  if (!P || !S.mine?.rec) return '';
  const t = P.f === 'title';
  return `<div class="pop" id="pop" role="dialog" aria-labelledby="poph" style="top:${P.top}px;left:${P.left}px">
    <div class="tiny muted" style="font-weight:700" id="poph">${esc(T(t ? 'popTitleT' : 'popTitle'))} · ${esc(langName(P.l, S.mine.rec.book.languageNames))}</div>
    <div class="quote" lang="${esc(P.l)}">${esc(P.quote)}</div>
    <label class="field tiny muted" style="font-weight:600">${esc(T(t ? 'newWords' : 'draftLbl'))}<textarea class="box" rows="3" id="draft">${esc(P.draft || '')}</textarea></label>
    <div class="tiny muted">${esc(T(t ? 'popHelpT' : 'popHelp'))}</div>
    <div class="row" style="justify-content:flex-end"><button class="btn small" data-act="pop-cancel">${esc(T('cancel'))}</button><button class="btn small" data-act="pop-replace">${esc(T('replace'))}</button>${t ? '' : `<button class="btn small primary" data-act="pop-comment">${esc(T('comment'))}</button>`}</div></div>`;
}

function storyView(rec) {
  const id = rec.id, book = rec.book, langs = book.languages, story = rec.story, m = story.length, names = book.languageNames;
  const n = Math.min(S.route.n, m), view = viewOf(id, langs), all = view === 'all', shown = all ? langs : [view];
  const tl = all ? langs[0] : view, locked = !!rec.sent;
  const sceneTitle = x => Work.value(rec, x, 'title', tl);
  // One line a scene, in view while you read; a phone shows "Scene 3".
  const side = `<div class="side compact"><div class="eyebrow">${esc(T('scenes').toLocaleUpperCase(S.ui))}</div>${story.map(s => {
    const x = s.number, cc = Work.sceneComments(rec, x).length, ch = Work.sceneChanged(rec, x);
    return `<button class="item ${x === n ? 'on' : ''}" data-act="scene" data-k="${x}" ${x === n ? 'aria-current="true"' : ''} title="${esc(sceneTitle(x))}"><span class="t"><span class="t1"><b><span class="lbl">${esc(T('sceneN', { n: x }))}</span><span class="nonly">${x}</span></b><span class="ttl" lang="${esc(tl)}">${esc(sceneTitle(x))}</span></span></span>${ch ? `<span class="rtag mine" title="${esc(T('changed'))}">✎</span>` : ''}${cc ? `<span class="count" title="${esc(T(cc === 1 ? 'cm1' : 'cmN', { n: cc }))}">${cc}</span>` : ''}</button>`;
  }).join('')}</div>`;
  const pills = [...langs.map(l => ({ code: l, label: langLabel(l, names) })), ...(langs.length > 1 ? [{ code: 'all', label: T('allLangs') }] : [])]
    .map(p => `<button class="pill" aria-pressed="${p.code === view}" data-act="view" data-k="${esc(p.code)}"${p.code === 'all' ? '' : ` lang="${esc(p.code)}" title="${esc(langName(p.code, names))}"`}>${esc(p.label)}</button>`).join('');
  const blocks = shown.map(l => `<div class="block" lang="${esc(l)}">${all ? `<div class="lname">${esc(langName(l, names).toLocaleUpperCase(l))}</div><div class="btitle">${markedHtml(rec, n, 'title', l, 'span')}</div>` : ''}
      ${markedHtml(rec, n, 'text', l)}</div>`).join('');
  const heading = all ? esc(sceneTitle(n)) : markedHtml(rec, n, 'title', view, 'span');
  const navBtn = (x, dir) => x >= 1 && x <= m ? `<button class="btn small" data-act="scene" data-k="${x}">${esc(T(dir < 0 ? 'prevScene' : 'nextScene', { n: x }))}</button>` : '<span></span>';
  const nav = m > 1 ? `<div class="spnav">${navBtn(n - 1, -1)}${navBtn(n + 1, 1)}</div>` : '';
  const hint = `<div class="hint">${locked ? `<span>${esc(T('lockedHint'))}</span>` : `${ICON_PEN}<span style="flex:1 1 220px">${esc(T('selHint'))}</span>`}${whoAmI()}</div>`;
  const pane = `<div class="pane" id="pane"><div class="row" style="justify-content:space-between;align-items:flex-end;margin-bottom:18px">
      <div style="display:flex;flex-direction:column;gap:4px;min-width:0"><span class="small muted" style="font-weight:700">${esc(T('sceneOf', { n, m }))}<span class="savest ${S.save === 'fail' ? 'bad' : ''}" id="savest" aria-live="polite">${esc(saveText())}</span></span>
      <span class="heading" lang="${esc(tl)}" id="scenetitle">${heading}</span></div>
      ${pills ? `<div class="pills" role="group" aria-label="${esc(T('showLang'))}">${pills}</div>` : ''}</div>
    <div class="story" id="storytext">${blocks}</div>
    ${hint}${nav}${S.pop?.n === n && shown.includes(S.pop.l) && !locked ? popHtml() : ''}</div>`;
  // Comments: Edit and Remove for their own maker while the round is open (no replies, no Resolve: the author's next round answers).
  const own = by => !locked && Id.isOwn(by, S.me, OLD_NAME);
  const card = c => `<div class="note" id="cm-${esc(c.id)}"${hl(c.by)}><div class="head">${c.lang ? `<span class="chip">${esc(langLabel(c.lang, names))}</span>` : ''}${chip(c.by)}</div>
      ${c.quote ? `<button class="quote" data-act="show-comment" data-k="${esc(c.id)}" lang="${esc(c.lang)}">${esc(c.quote)}</button>` : `<div class="quote">${esc(T('wholeScene'))}</div>`}
      ${S.editC?.k === c.id ? `<textarea class="box" rows="3" id="ced" aria-label="${esc(T('edit'))}">${esc(S.editC.draft)}</textarea>
        <div class="row" style="justify-content:flex-end"><button class="btn small" data-act="edit-cancel">${esc(T('cancel'))}</button><button class="btn small primary" data-act="edit-save">${esc(T('save'))}</button></div>`
        : `<div style="font-size:15px;line-height:1.45;white-space:pre-wrap;overflow-wrap:anywhere">${esc(c.text)}</div>`}
      <div class="tiny muted">${esc(when(c.made))}${c.edited ? ` · ${esc(T('editedT'))}` : ''}</div>
      ${S.delC === c.id ? `<div class="row" style="justify-content:flex-end"><b class="small" style="flex:1 1 100%">${esc(T('delC'))}</b><button class="btn small" data-act="del-c-no">${esc(T('keepIt'))}</button><button class="btn small danger-solid" data-act="del-c-yes" data-k="${esc(c.id)}">${esc(T('del'))}</button></div>`
        : S.editC?.k === c.id || !own(c.by) ? ''
        : `<div class="row" style="justify-content:flex-end"><button class="btn small quiet" data-act="edit-c" data-k="${esc(c.id)}">${esc(T('edit'))}</button><button class="btn small quiet danger" data-act="del-comment" data-k="${esc(c.id)}">${esc(T('del'))}</button></div>`}</div>`;
  const notes = Work.sceneComments(rec, n).map(card).join('') + Work.sceneEdits(rec, n).map(e => editNote(rec, e, locked)).join('');
  const aside = `<aside class="notes" aria-label="${esc(T('notesOn'))}"><div class="eyebrow">${esc(T('notesOn').toLocaleUpperCase(S.ui))}</div>
      ${notes || `<div class="note muted small" style="border-style:dashed">${esc(T('noComments'))}</div>`}</aside>`;
  return `${doneBar(rec)}<div class="cols">${side}${pane}${aside}</div>${nextBar(rec)}`;
}

// Sent back or approved: eBooks' done-bar (reopenBar) above the story, with Save the file again and Unlock.
function doneBar(rec) {
  if (!rec.sent) return '';
  const fin = rec.sent.kind === 'final';
  return `<div class="done-bar"><span class="tick">${ICON_TICK}</span><div class="grow" style="flex-basis:260px"><b>${esc(T(fin ? 'approvedBar' : 'sentBar', { n: fin ? rec.sent.round : rec.sent.round + 1, t: when(rec.sent.at) }))}</b>
    <div class="small muted">${esc(T(rec.sent.via === 'inbox' ? (fin ? 'approvedSubIn' : 'sentSubIn') : (fin ? 'approvedSub' : 'sentSub')))}</div></div>
    <button class="btn small" data-act="save-again">${esc(T(rec.sent.via === 'inbox' ? 'saveCopy' : 'saveAgain'))}</button><button class="btn small" data-act="unlock">${esc(T('unlock'))}</button></div>`;
}
// eBooks' Next round bar (nextRound, fold): what goes, + Note for this round (the whole story),
// Send back for round n+1 (the author rewrites) or Approve story (final: kept as lessons, nothing rewritten).
function nextBar(rec) {
  if (rec.sent) return '';
  const R = Work.round(rec), open = S.noteOpen[rec.id] || !!(rec.note || '').trim();
  const box = open ? `<label class="field small">${esc(T('noteRound'))}<textarea class="box" id="rnote" rows="2" placeholder="${esc(T('notePh'))}">${esc(rec.note || '')}</textarea></label>` : '';
  return `<section class="next nr fold" aria-label="${esc(T('nextRound'))}">
    <div class="nr-foot"><div class="nr-a"><div class="nr-title"><b>${esc(T('nextRound'))}</b><span class="muted" id="nrst">${esc(sendLine(rec))}</span></div>
      ${open ? '' : `<button class="btn small quiet" data-act="note-open">+ ${esc(T('noteRound'))}</button>`}</div><div class="grow"></div>
      <div class="nr-b"><button class="btn" data-act="ask-send" data-k="rewrite" id="sendbtn" ${countText(Work.counts(rec)) ? '' : 'disabled'}>${esc(T('sendRound', { n: R + 1 }))}</button>
        <button class="btn primary" data-act="ask-send" data-k="final">${esc(T('approve'))}</button></div></div>${box}</section>`;
}
const sendLine = rec => { const w = countText(Work.counts(rec)); return w ? T('toSend', { what: w }) : T('nothingYet'); };
// Typing the round note doesn't re-render (it would lose the caret): the counts follow in place.
function liveCounts(rec) {
  const st = document.getElementById('nrst'), b = document.getElementById('sendbtn'), sub = document.getElementById('storysub');
  if (st) st.textContent = sendLine(rec);
  if (b) b.disabled = !countText(Work.counts(rec));
  if (sub) sub.textContent = storySub(rec);
}
// Send back / Approve story: a file is saved on this device; the reader sends it to the author (email, chat).
function sendSheet() {
  const rec = S.mine?.rec;
  if (!S.sendAsk || !rec || S.route.view !== 'book') return '';
  const fin = S.sendAsk === 'final', file = `<b>${esc(fileName(rec))}</b>`, inbox = viaInbox(rec.id);
  return `<div class="sheetbox" data-act="send-close"><section class="card" role="dialog" aria-modal="true" aria-labelledby="sh" aria-describedby="sp" data-stop="1">
    <h2 id="sh">${esc(T(fin ? 'approveQ' : 'sendQ', { n: Work.round(rec) + 1 }))}</h2>
    <p id="sp">${Th(inbox ? (fin ? 'approveHelpIn' : 'sendHelpIn') : (fin ? 'approveHelp' : 'sendHelp'), { n: Work.round(rec) + 1, file })}</p>
    ${countText(Work.counts(rec)) ? `<p class="muted">${esc(T('toSend', { what: countText(Work.counts(rec)) }))}</p>` : ''}
    <div class="sheetacts"><button class="btn bigbtn" data-act="send-close">${esc(T('cancel'))}</button><button class="btn primary bigbtn" data-act="send-yes" ${S.sending ? 'disabled aria-busy="true"' : ''}>${esc(T(S.sending ? 'sending' : inbox ? 'sendNow' : 'saveFile'))}</button></div></section></div>`;
}
const fileName = rec => `${(titleOf(rec.book.titles, rec.book.languages) || rec.id).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim() || 'book'}.changes.json`;
function download(name, obj) {
  const blob = obj instanceof Blob ? obj : new Blob([JSON.stringify(obj, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
// iPhone/iPad Safari opens a PDF link as a page instead of saving it, so PDFs go through the share sheet there ("Save to Files").
// iPadOS reports itself as a Mac; Chrome/Firefox/Edge on iOS (CriOS/FxiOS/EdgiOS) download fine and keep the link click.
const iosSafari = () => (/iP(ad|hone|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
  && !/CriOS|FxiOS|EdgiOS/.test(navigator.userAgent);
// Returns 'saved', 'cancelled', or 'ask' (the tap that started the export has run out while the file was made: ask for one more tap).
const savePdf = (name, blob) => saveFile(name, blob, 'application/pdf');
async function saveFile(name, blob, type) {
  const file = typeof File === 'function' && new File([blob], name, { type });
  if (!iosSafari() || !file || !navigator.canShare?.({ files: [file] })) { download(name, blob); return 'saved'; }
  try { await navigator.share({ files: [file] }); return 'saved'; }
  catch (e) {
    if (e?.name === 'AbortError') return 'cancelled';
    if (e?.name === 'NotAllowedError') return 'ask';
    download(name, blob); return 'saved';
  }
}
function pdfSheet() {
  if (!S.pdfReady) return '';
  return `<div class="sheetbox" data-act="pdf-close"><section class="card" role="dialog" aria-modal="true" aria-labelledby="ph" data-stop="1">
    <h2 id="ph">${esc(T('pdfReady'))}</h2><p><b>${esc(S.pdfReady.name)}</b></p>
    <div class="sheetacts"><button class="btn bigbtn" data-act="pdf-close">${esc(T('cancel'))}</button><button class="btn primary bigbtn" data-act="pdf-share">${esc(T('savePdf'))}</button></div></section></div>`;
}
async function sharePdfAgain() {
  const P = S.pdfReady; if (!P) return;
  S.pdfReady = null; render();
  const r = await savePdf(P.name, P.blob);
  if (r === 'saved') toast(T('pdfSaved', { file: P.name, n: P.pages }));
  else if (r === 'ask') { S.pdfReady = P; render(); }
}

// The reader's identity: asked once per device, changeable (a shared tablet: each person picks their own).
function saveName() {
  const box = document.getElementById('nm'), D = S.idDraft;
  const me = D && Id.clean({ ...D, id: S.me?.id, nick: acctName() || (box ? box.value : D.nick) });
  if (!me) return;
  S.me = me; Id.save(store, me); S.nameSheet = false; S.idDraft = null; render();
}
const myBy = () => S.me && { ...S.me, ...(acctName() ? { nick: acctName() } : {}) };   // a copy kept on each change, comment and reply
// One identity (audit F3): signed in, the name on every change and comment is the sign-in name the owner gave; the picture and
// colour stay the reader's own choice. A copy without sign-in (or an older file) keeps the device nickname.
function acctName() { return S.acct && typeof S.acct === 'object' ? String(S.acct.name || '').trim().replace(/\s+/g, ' ').slice(0, Id.NICK_MAX) : ''; }

// ---- Autosave: a short pause after typing, and at once when leaving the book or the page ----
let saveTimer;
function setSave(st) {
  S.save = st;
  const el = document.getElementById('savest');
  if (el) { el.textContent = saveText(); el.classList.toggle('bad', st === 'fail'); }
}
function queueSave() {
  S.dirty = true; setSave('saving');
  clearTimeout(saveTimer); saveTimer = setTimeout(flushSave, 600);
}
function flushSave() {
  clearTimeout(saveTimer);
  const M = S.mine;
  if (!M?.rec || !S.dirty) return;
  S.dirty = false;
  const { id, rec } = M, work = structuredClone({ edits: rec.edits || [], comments: rec.comments || [], note: rec.note || '', sent: rec.sent || null,
    layout: rec.layout || { target: DEFAULT_TARGET, settings: {} } });
  Shelf.saveWork(id, work).then(changed => {
    const b = S.shelf?.find(x => x.id === id);
    if (b) { Object.assign(b, work, { changed }); delete b.editBy; if (!work.sent) delete b.sent; }
    S.saveFailed = false;
    if (S.mine?.id === id && !S.dirty) setSave('saved');
  }).catch(e => {
    if (S.mine?.id === id) { S.dirty = true; setSave('fail'); }
    if (!S.saveFailed) toast(T(e?.name === 'QuotaExceededError' ? 'full' : 'notSaved'));
    S.saveFailed = true;
  });
}

function render() {
  // Never rebuild the page in the middle of Chinese/Japanese/Korean typing: wait for the word to finish.
  if (S.composing) { S.renderLater = true; return; }
  document.documentElement.lang = S.ui;
  const r = S.route;
  const reading = r.view === 'read' || r.view === 'library';
  document.documentElement.classList.toggle('rdmode', reading);
  const main = r.view === 'read' ? readScreen() : r.view === 'library' ? readHome() : r.view === 'book' ? bookScreen() : r.view === 'settings' ? settingsView()
    : r.view === 'make' ? Make.screen() : homeTabs(r.view) + shelfView();
  const app = document.getElementById('app');
  // Keep the box being typed in: same element id → same focus, cursor, selection and scroll.
  const f = document.activeElement, keep = f?.id && app.contains(f)
    ? { id: f.id, s: f.selectionStart, e: f.selectionEnd, d: f.selectionDirection, top: f.scrollTop } : null;
  app.classList.toggle('selecting', S.selecting && r.view === 'shelf');
  app.classList.toggle('rdwrap', reading);
  const pgKey = r.view === 'read' ? `${r.id}/${r.at}` : '', pg = pgKey && pgKey === S.pgKey ? app.querySelector('.rd-page') : null, pgTop = pg?.scrollTop;
  app.innerHTML = (r.view === 'book' || reading ? '' : header()) + main + actBar() + shelfSheet() + sendSheet() + pdfSheet() + nameSheet() + removeSheet() + inviteSheet() + accessSheet() + presetSheet() + bookRemoveSheet() + voiceRemoveSheet() + abSheet() + Make.startSheet() + Make.delSheet() + Make.fileSheet() + langSheet();
  const el = keep && document.getElementById(keep.id);
  if (el) {
    el.focus({ preventScroll: true });
    if (typeof keep.s === 'number' && el.setSelectionRange) try { el.setSelectionRange(keep.s, keep.e, keep.d || 'none'); } catch { /* not a text box */ }
    el.scrollTop = keep.top;
  }
  if (r.view === 'book' && r.tab === 'layout') mountLayoutPreview();
  if (r.view === 'make') Make.mount();
  if (r.view === 'read') {
    const p2 = pgTop && app.querySelector('.rd-page');   // same page re-drawn (Next while recording, ▶, Aa): keep where it was scrolled
    if (p2) p2.scrollTop = pgTop;
    checkFit(); paintLit();
  }
  S.pgKey = pgKey;
  // Santa's stop: a soft ring on the thing he talks about (row …8115)
  const gs = r.view === 'library' && app.querySelector('.gd-bub')?.dataset.stop;
  const ring = { shelf: '.sc-bk, .rd-shelf .rd-open', read: '.rd-keep .rd-big', lang: '[data-act="lang-open"]', more: '.rd-more', make: '.rd-top [data-k="shelf"]' }[gs];
  if (ring) app.querySelector(ring)?.classList.add('gd-ring');
  // After his Show me: the ring on the thing in the screen it opened, until her next tap (gd-go)
  if (r.view === 'library') S.gdLook = null;
  else if (S.gdLook) {
    const t = app.querySelector(S.gdLook);
    if (t) { t.classList.add('gd-ring'); if (!S.gdLookSeen) { S.gdLookSeen = true; t.scrollIntoView({ block: 'nearest' }); } }
  }
  guideSay(r.view === 'library' && app.querySelector('.gd-bub [aria-pressed="true"]') && app.querySelector('.gd-bub')?.dataset.say);
  // The Library ⋯ menu: under a narrow cover in the first column the right-anchored menu would run past the left edge, so
  // anchor it left. Done here, not in the click handler, so every re-render with the menu open keeps it (Larry, PR #13).
  const menu = r.view === 'library' && S.rdMenu && app.querySelector('.rd-menu');
  if (menu && menu.getBoundingClientRect().left < 8) menu.classList.add('rd-menu-l');
}
// Santa's voice (row …8115, Owner's picks 4 Dec 2026): the clip of the bubble on screen, once; a new bubble, sound off, his seat
// or another screen stops it. A browser plays sound only after a tap, so the welcome may stay silent; Show me starts him.
let gdAudio = null;
function guideSay(key) {
  const clip = key && S.theme?.voice?.[S.ui]?.[key], id = clip ? `${S.ui}/${key}/${S.guide?.at}` : null;
  if (id === S.gdSaid) return;
  S.gdSaid = id;
  if (gdAudio) { gdAudio.pause(); gdAudio = null; }
  if (!clip) return;
  gdAudio = new Audio(S.theme.base + 'voice/' + clip.file);
  gdAudio.play().catch(() => { /* blocked before the first tap, or no sound here: the bubble still says it */ });
}
let toastTimer;
function toast(m) {
  const t = document.getElementById('toast');
  t.textContent = m; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
}

// ---- Shelf actions ----
async function moveTo(folder) {
  const ids = [...S.picked];
  try {
    await Shelf.move(ids, folder);
    Object.assign(S, { sheet: null, selecting: false }); S.picked.clear();
    if (folder) delete S.closed[folder];
    await loadShelf();
    toast(folder ? T('moved', { f: folder }) : T('movedOut'));
  } catch { toast(T('saveFail')); }
}
async function deletePicked() {
  const ids = [...S.picked], n = ids.length;
  try {
    await Shelf.remove(ids);
    Object.assign(S, { sheet: null, selecting: false }); S.picked.clear();
    await loadShelf();
    toast(T(n === 1 ? 'deleted1' : 'deletedN', { n }));
  } catch { toast(T('saveFail')); }
}
function createFolder() {
  const box = document.getElementById('nf'), name = (box?.value || '').trim().replace(/\s+/g, ' ');
  if (!name) return box?.focus();
  const same = S.folders.find(f => f.toLocaleLowerCase() === name.toLocaleLowerCase());
  moveTo(same || name);
}
const closeSheet = () => { S.sheet = null; render(); document.querySelector('[data-act="select-off"]')?.focus(); };

// ---- Events ----
document.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  // Read: a tap anywhere outside the open ⋯ menu or Aa box closes it.
  if ((S.rdMenu || S.rdSizeOpen) && !e.target.closest('.rd-menu, .rd-pop, [data-act="rd-menu"], [data-act="rd-aa"]')) {
    Object.assign(S, { rdMenu: null, rdSizeOpen: false });
    if (!b || b.disabled) return render();
  }
  if (LSUI.dd && !e.target.closest('.dd')) { LSUI.dd = ''; if (!b || b.disabled) return render(); }
  if (!b && S.route.view === 'read' && !VC.on) { const s = e.target.closest('.rd-s'); if (s) return listenFrom(s.dataset.l, +s.dataset.i); }
  if (!b || b.disabled) return;
  // A tap inside a sheet's card (not on a button) must not close the sheet.
  if (['lang-close', 'sheet-close', 'name-close', 'send-close', 'pdf-close', 'p-remove-no', 'acc-close', 'ps-close', 'bk-remove-no', 'ab-close', ...Make.sheetCloseActs].includes(b.dataset.act) && b.classList.contains('sheetbox') && e.target.closest('[data-stop]')) return;
  const a = b.dataset.act, k = b.dataset.k;
  if (a.startsWith('mk-') && Make.act(a, k)) return;
  if (a === 'mark') return markTap(b);
  if (a === 'go') return go(k);
  if (a === 'pf') { keepForm(); S.pForm[b.dataset.f] = k; return render(); }
  if (a === 'p-save') return savePerson();
  if (a === 'bk-access') return openAccess(k);
  if (a === 'acc-set' && S.accessFor) { if (k === 'none') delete S.accessFor.draft[b.dataset.e]; else S.accessFor.draft[b.dataset.e] = k; return render(); }
  if (a === 'acc-save') return saveAccess();
  if (a === 'p-preset') return openPreset(k);
  if (a === 'ps-set') return presetSet(b.dataset.f, k, b.dataset.id);
  if (a === 'ps-save') return savePreset();
  if (a === 'ps-close') { S.presetFor = null; return render(); }
  if (a === 'acc-close') { S.accessFor = null; return render(); }
  if (a === 'bk-remove') { S.bkRemove = k; render(); return document.querySelector('[data-act="bk-remove-no"].btn')?.focus(); }
  if (a === 'bk-remove-no') { S.bkRemove = null; return render(); }
  if (a === 'bk-remove-yes') return removeBook(S.bkRemove);
  if (a === 'ib-done') return inboxDone(k);
  if (a === 'tpl-save') return saveTplTicks();
  if (a === 'q-yes') return approveRequest(k);
  if (a === 'q-no') return declineRequest(k);
  if (a === 'join-copy') return copyJoinLink();
  if (a === 'p-invite') return makeInvite(k);
  if (a === 'inv-copy') return S.invite && copyText(inviteUrl(S.invite));
  if (a === 'inv-share') return shareInvite();
  if (a === 'inv-done') { S.invite = null; return render(); }
  if (a === 'pk-save') return S.pBusy ? undefined : savePk();
  if (a === 'pass-open') { S.passOpen = true; render(); return document.getElementById('mp')?.focus(); }
  if (a === 'pass-cancel') { S.passOpen = false; return render(); }
  if (a === 'p-edit') { const p = S.people?.people.find(x => x.email === k); if (!p) return; S.pForm = { email: p.email, name: p.name || '', role: p.role, editing: true }; render(); return document.getElementById('pemail')?.scrollIntoView({ block: 'center' }); }
  if (a === 'pf-cancel') { S.pForm = { email: '', name: '', role: 'reader', editing: false }; return render(); }
  if (a === 'p-remove') { S.pRemove = k; render(); return document.querySelector('[data-act="p-remove-no"].btn')?.focus(); }
  if (a === 'p-remove-no') { S.pRemove = null; return render(); }
  if (a === 'p-remove-yes') return removePerson(S.pRemove);
  if (a === 'rd-open') return go(`read/${encodeURIComponent(k)}/${+b.dataset.at || 0}`);
  if (a === 'rd-go') return go(`read/${encodeURIComponent(S.route.id)}/${Math.max(0, +k)}`, true);
  if (a === 'rd-menu') {
    S.rdMenu = S.rdMenu === k ? null : k; render();
    return document.querySelector('.rd-menu [role="menuitem"]')?.focus();
  }
  // Santa, the guide (row …8115): Show me → the stops → the end; Not now, ✕ and Bye send him to his seat; a tap on him starts again
  if (a === 'gd-show' || a === 'gd-next' || a === 'gd-start') {
    S.guide = { at: a === 'gd-start' ? 1 : (S.guide?.at || 0) + 1 }; S.gdFresh = false; render();
    return document.querySelector('.gd-bub [data-gdf]')?.focus({ preventScroll: true });
  }
  // Santa's Show me (Owner 4 Dec 13:2x: "Can click on each bubble lead to where to find it"): it opens the real thing he names,
  // the way her own tap would; the tour waits at this stop, so back on the home his bubble is still there and Next goes on.
  if (a === 'gd-go') {
    const tap = sel => { const t = app.querySelector(sel); if (t) { t.scrollIntoView({ block: 'center' }); t.click(); } return !!t; };
    const look = sel => { S.gdLook = sel; S.gdLookSeen = false; };   // the route change draws the new screen and rings it
    const book = () => tap('.rd-keep .rd-big') || tap('.sc-bk') || tap('.rd-shelf .rd-open');
    if (k === 'shelf') tap('.sc-bk') || tap('.rd-shelf .rd-open');
    else if (k === 'read') { if (book()) look('.rd-turn:not([disabled])'); }
    else if (k === 'voice') { if (book()) look('.rd-mic'); }
    else if (k === 'lang') tap('[data-act="lang-open"]');
    else if (k === 'more') { if (tap('.rd-shelf .rd-more')) app.querySelector('.rd-menu')?.scrollIntoView({ block: 'nearest' }); }
    else if (k === 'make') { go('shelf'); look('.mk-tile'); }
    return;
  }
  if (S.gdLook) S.gdLook = null;
  if (a === 'gd-snd') {
    const on = store.get('be.gdsnd') === 'off';
    store.set('be.gdsnd', on ? 'on' : 'off'); guideSay(null); render();   // off: stops him now; on: this bubble again
    return document.querySelector('.gd-snd')?.focus({ preventScroll: true });
  }
  if (a === 'gd-sit') {
    S.guide = null; S.gdFresh = true; store.set('be.guide', 'seen'); render(); S.gdFresh = false;
    return document.querySelector('.sc-gd-sit')?.focus({ preventScroll: true });
  }
  if (a === 'rd-aa') { S.rdSizeOpen = !S.rdSizeOpen; return render(); }
  if (a === 'rd-size') { S.rsize = Math.min(Read.SIZES.length - 1, Math.max(0, S.rsize + (+k))); store.set('be.rsize', String(S.rsize)); return render(); }
  if (a === 'rd-hint-yes' || a === 'rd-hint-no') {
    S.rdHintOff[S.route.id] = true;
    if (a === 'rd-hint-yes') { S.rsize = Math.max(0, S.rsize - 1); store.set('be.rsize', String(S.rsize)); }
    return render();
  }
  if (a === 'vc-mic') { if (VC.on) recOff(); else recOn(); return render(); }
  if (a === 'vc-start') return recStart();
  if (a === 'vc-next') return recNext();
  if (a === 'vc-done') return recDone();
  if (a === 'vc-cancel') { dropRun(); return render(); }
  if (a === 'vc-keep') {                                       // Try again: keep the take from memory
    const id = S.route.id, l = recLangOf(id), p = VC.pend[id]?.[takeKey(l, readAt())];
    return p?.state === 'unkept' ? keepTake(id, l, readAt(), p.take) : undefined;
  }
  if (a === 'vc-play') return listenTap();
  if (a === 'vc-hear') {                                      // a saved page: Listen ↔ Pause, and on from where it paused (B8 …8140)
    if (VC.play?.id === S.route.id && VC.play.at === readAt() && VC.play.once) return listenTap();
    stopListen(); return listenStart(S.route.id, readAt(), [recLangOf(S.route.id)], 0, null, true, true);
  }
  if (a === 'vc-titles') {                                    // "Read the page titles" (B8 …81f7): never during a take
    if (VC.run || VC.busy || recBusy(S.route.id)) return;
    store.set('be.vc.titles', titlesOn() ? '0' : '1'); stopListen(); return render();
  }
  if (a === 'vc-rec-start') {                                  // The End: "Record my voice", from the first page without one
    const id = S.route.id;
    recOn();
    return go(`read/${encodeURIComponent(id)}/${Voice.recordedCount(VC.takes[id] || {}, S.books[id].story, recLangOf(id), !titlesOn()).missing[0] || 1}`, true);
  }
  if (a === 'vc-from-start') {                                 // The End in record mode: hear the whole recording from page 1
    const id = S.route.id, l = recLangOf(id);
    recOff();
    if (!shownOf(id).includes(l)) { S.shown[id] = [l]; store.set('be.shown', JSON.stringify(S.shown)); }
    return listenStart(id, 0, [l], 0, null, false, true);
  }
  if (a === 'vc-who') { VC.who = !VC.who; return render(); }
  if (a === 'vc-pick') { VC.who = false; stopListen(); VC.pick[S.route.id] = k; store.set('be.vc.' + S.route.id, k); return render(); }
  if (a === 'vc-send') return sendVoice(S.route.id);
  if (a === 'vc-remove') { VC.ask = true; render(); return document.querySelector('[data-act="vc-remove-no"]')?.focus(); }
  if (a === 'vc-remove-no') { VC.ask = false; return render(); }
  if (a === 'vc-remove-yes') return removeVoice(S.route.id);
  if (a === 'av-listen') { VC.pick[k] = b.dataset.v; return go(`read/${encodeURIComponent(k)}/1`); }
  if (a === 'av-add') return adminVoice(k, b.dataset.v, 'add');
  if (a === 'av-remove') { S.avRemove = { id: k, vid: b.dataset.v }; render(); return document.querySelector('[data-act="av-remove-no"].btn')?.focus(); }
  if (a === 'av-remove-no') { S.avRemove = null; return render(); }
  if (a === 'av-remove-yes') return adminVoice(S.avRemove?.id, S.avRemove?.vid, 'remove');
  if (a === 'rd-lang' && VC.on) { if (VC.run || VC.busy || recBusy(S.route.id)) return; VC.lang[S.route.id] = k; VC.err = VoiceIO.support(); return render(); }
  if (a === 'rd-lang') {
    const id = S.route.id, langs = S.books[id]?.book?.languages || [];
    const cur = Read.shownLangs(langs, { device: S.shown[id], preset: libEntry(id)?.story, ui: S.ui });
    const next = cur.includes(k) ? cur.filter(x => x !== k) : langs.filter(l => cur.includes(l) || l === k);
    if (!next.length) return;
    S.shown[id] = next; store.set('be.shown', JSON.stringify(S.shown)); return render();
  }
  if (a === 'open-mine') return go(bookHash(k));
  if (a === 'lib-pdf') { S.rdMenu = null; return libPdf(k); }
  if (a === 'toy-set') {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/png,image/webp' });
    input.addEventListener('change', () => input.files[0] && setToy(k, input.files[0]));
    return input.click();
  }
  if (a === 'toy-remove') return setToy(k, null);
  if (a === 'add') return addBook(k);
  if (a === 'retry-lib') return loadLibrary().then(onRoute);
  if (a === 'retry-book') { delete S.books[S.route.id]; return loadBook(S.route.id); }
  if (a === 'ab-open') { stopListen(); return abMake(S.route.id); }
  if (a === 'ab-own') { stopListen(); return abMake(S.route.id, { own: true, langs: [recLangOf(S.route.id)] }); }
  if (a === 'ab-retry') { stopListen(); return abMake(S.ab?.id || S.route.id, S.ab?.opts || null); }
  if (a === 'ab-save') return abSave();
  if (a === 'ab-close') { S.ab = null; return render(); }
  if (a === 'pdf-close') { S.pdfReady = null; return render(); }
  if (a === 'pdf-share') return sharePdfAgain();
  if (a === 'lang-open') { S.langSheet = true; render(); return document.querySelector('.langbtn[aria-pressed="true"]')?.focus(); }
  if (a === 'lang-close') { S.langSheet = false; render(); return document.querySelector('.langbig')?.focus(); }
  if (a === 'ui') { S.ui = k; store.set('be.ui', k); S.langSheet = false; render(); return document.querySelector('.langbig')?.focus(); }
  if (a === 'home-view' || a === 'home-filter') { S.home[a === 'home-view' ? 'view' : 'filter'] = k; store.set('be.home', JSON.stringify(S.home)); return render(); }
  if (a === 'fold') { S.closed[k] = !S.closed[k]; return render(); }
  if (a === 'select-on') { S.selecting = true; S.picked.clear(); return render(); }
  if (a === 'select-off') { S.selecting = false; S.picked.clear(); return render(); }
  if (a === 'pick') { S.picked.has(k) ? S.picked.delete(k) : S.picked.add(k); render(); return document.querySelector(`.bk[data-k="${CSS.escape(k)}"]`)?.focus(); }
  if (a === 'act-move') { S.sheet = 'move'; render(); return document.querySelector('.movelist button')?.focus(); }
  if (a === 'act-delete') { S.sheet = 'delete'; render(); return document.querySelector('.sheetacts .btn')?.focus(); }
  // Export / Send back from the shelf open the one picked book where that happens: its Layout, or its Send back sheet.
  if (a === 'act-export' || a === 'act-send') {
    if (S.picked.size !== 1) return toast(T('pickOne'));
    const id = [...S.picked][0], b = S.shelf?.find(x => x.id === id);
    if (a === 'act-export') return go(`book/${encodeURIComponent(id)}/layout`);
    if (b && !b.sent) S.sendAsk = 'rewrite';                   // already sent: its Story shows "Save the file again"
    return go(bookHash(id));
  }
  if (a === 'sheet-close') return closeSheet();
  if (a === 'move-to') return moveTo(k);
  if (a === 'create-folder') return createFolder();
  if (a === 'del-yes') return deletePicked();
  if (S.route.view === 'book' && S.route.tab === 'layout' && layoutClick(a, k, b)) return;
  return storyClick(a, k);
});

function layoutClick(a, k, button) {
  const rec = S.mine?.rec;
  if (!rec) return false;
  if (a === 'layout-page') {
    S.layoutScene[rec.id] = +k; render();
    requestAnimationFrame(() => PV.host?.shadowRoot.querySelector(`[data-spread="${+k}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
    return true;
  }
  if (a === 'pv-size') { S.pvSize = k === 'small' ? 'small' : 'large'; render(); return true; }
  if (galleryClick(rec, a, k)) return true;
  if (a === 'ls-save') { mineSave(rec).catch(e => { console.warn('layout save', e); toast(T('saveFail')); }); return true; }
  if (a === 'ls-rename') { mineRename(rec).catch(e => console.warn('layout rename', e)); return true; }
  if (a === 'ls-delete') { mineDelete(rec).catch(e => console.warn('layout delete', e)); return true; }
  if (a === 'ls-dd') { LSUI.dd = LSUI.dd === button.dataset.id ? '' : button.dataset.id; render(); return true; }
  if (a === 'ls-own') { Object.assign(LSUI, { fcOwn: layoutTarget(rec), dd: '' }); render(); return true; }
  if (a === 'ls-pick') {
    const patch = JSON.parse(button.dataset.patch || '{}');
    if (!button.dataset.multi) LSUI.dd = '';
    if (patch.theme !== undefined && !button.closest('#ls-font-list')) LSUI.fcOwn = '';
    setLook(rec, patch); return true;
  }
  if (a === 'lay-lang') {
    const st = layoutSettings(rec), code = button.dataset.code, on = st.languages.includes(code);
    if (on && st.languages.length === 1) { toast(T('oneLanguage')); return true; }
    st.languages = on ? st.languages.filter(x => x !== code) : [...st.languages, code];
    setLayout(rec, layoutTarget(rec), st); render(); return true;
  }
  if (a === 'layout-export') {
    if (layoutTarget(rec) !== 'changes') {
      if (layoutFormat(rec) !== 'epub') exportPdf(rec);
      else if (appleDevice()) abMake(rec.id, { lay: true });   // the Apple Books file, through the reader's own sheet
      return true;
    }
    if (rec.sent) { storyClick('save-again'); return true; }      // the round is sent: the same file again
    S.sendAsk = 'rewrite'; render(); document.querySelector('[data-act="send-yes"]')?.focus(); return true;
  }
  return false;
}

// ---- Story actions ----
function storyClick(a, k) {
  const M = S.mine, r = S.route;
  if (!M?.rec || r.view !== 'book') return;
  const rec = M.rec, id = rec.id, n = r.n, locked = !!rec.sent;
  const needName = () => { if (S.me) return false; openId(); render(); document.querySelector('.symbtn')?.focus(); return true; };
  const focusId = id2 => { const el = document.getElementById(id2); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  if (a === 'name-open') { openId(); render(); return document.querySelector('.symbtn[aria-pressed="true"]')?.focus() ?? document.querySelector('.symbtn')?.focus(); }
  if (a === 'name-close') { S.nameSheet = false; S.idDraft = null; return render(); }
  if ((a === 'id-sym' || a === 'id-col') && S.idDraft) {
    S.idDraft[a === 'id-sym' ? 'symbol' : 'colour'] = k; render();
    return document.querySelector(`[data-act="${a}"][data-k="${k}"]`)?.focus();
  }
  if (a === 'name-save') return saveName();
  if (a === 'tab') return go(k === 'layout' ? `book/${encodeURIComponent(id)}/layout` : bookHash(id), true);
  if (a === 'scene') { S.pop = null; return go(bookHash(id, +k), true); }
  if (a === 'view') { S.view[id] = k; S.pop = null; return render(); }
  if (a === 'show-change') {
    const e = (rec.edits || []).find(x => x.id === k);
    if (!e) return;
    if (!shownLangs(rec).includes(e.lang)) { S.view[id] = e.lang; render(); }
    return flash(document.querySelector(`#pane mark[data-e="${CSS.escape(e.id)}"]`));
  }
  if (a === 'show-comment') {
    const c = (rec.comments || []).find(x => x.id === k);
    if (!c) return;
    if (!shownLangs(rec).includes(c.lang)) { S.view[id] = c.lang; render(); }
    return flash(document.querySelector(`#pane mark[data-c="${CSS.escape(c.id)}"]`));
  }
  // The round: Send back / Approve story make the file; Unlock opens the story again.
  if (a === 'ask-send') { S.sendAsk = k === 'final' ? 'final' : 'rewrite'; render(); return document.querySelector('[data-act="send-yes"]')?.focus(); }
  if (a === 'send-close') { S.sendAsk = null; render(); return document.querySelector('[data-act="ask-send"]')?.focus(); }
  if (a === 'send-yes' || a === 'save-again') {
    const kind = a === 'save-again' ? rec.sent?.kind : S.sendAsk;
    const file = kind && Work.changesFile(rec, S.me, kind, layoutChoice(rec));
    if (!file) { S.sendAsk = null; render(); return toast(T('nothingYet')); }
    const done = (via, msg) => {
      if (a === 'send-yes') { rec.sent = { kind, round: Work.round(rec), at: new Date().toISOString(), ...(via ? { via } : {}) }; S.sendAsk = null; S.pop = null; S.editC = null; S.delC = null; queueSave(); flushSave(); }
      S.sending = false; render(); toast(msg);
      document.querySelector('[data-act="save-again"]')?.focus();
    };
    if (a === 'send-yes' && viaInbox(rec.id)) {
      if (S.sending) return;
      S.sending = true; render();
      return api('POST', 'api/inbox', { id: rec.id, changes: file }).then(() => done('inbox', T('sentIn')), () => {
        download(fileName(rec), file); done(null, T('sentFailFile', { file: fileName(rec) }));
      });
    }
    download(fileName(rec), file);
    return done(null, T('fileSaved', { file: fileName(rec) }));
  }
  if (a === 'unlock' && locked) { delete rec.sent; queueSave(); render(); return document.querySelector('[data-act="ask-send"]')?.focus(); }
  if (locked) return;                                            // sent: nothing below may change the story
  if (a === 'note-open') { S.noteOpen[id] = true; render(); return focusId('rnote'); }
  if (a === 'edit-c') { const c = (rec.comments || []).find(x => x.id === k); S.editC = { k, draft: c?.text || '' }; render(); return focusId('ced'); }
  if (a === 'edit-cancel') { S.editC = null; return render(); }
  if (a === 'edit-save') {
    const text = (document.getElementById('ced')?.value || '').trim(), c = (rec.comments || []).find(x => x.id === S.editC?.k);
    if (!text) return document.getElementById('ced')?.focus();
    if (c && c.text !== text) { c.text = text; c.edited = new Date().toISOString(); queueSave(); }
    S.editC = null; return render();
  }
  if (a === 'del-comment') { S.delC = k; return render(); }
  if (a === 'del-c-no') { S.delC = null; return render(); }
  if (a === 'del-c-yes') { rec.comments = (rec.comments || []).filter(c => c.id !== k); S.delC = null; queueSave(); return render(); }
  // Undo one Replace. One made on top of its new words goes with it.
  if (a === 'undo-edit') {
    const gone = Work.undoEdit(rec, k);
    if (!gone) return;
    queueSave(); render();
    if (gone > 1) toast(T('undoneN', { n: gone }));
    return;
  }
  if (a === 'pop-cancel') { S.pop = null; getSelection()?.removeAllRanges(); return render(); }
  if (a === 'pop-replace' || a === 'pop-comment') {
    const P = S.pop;
    if (!P) return;
    P.draft = document.getElementById('draft')?.value ?? P.draft;
    if (needName()) return;
    const words = (P.draft || '').trim();
    if (a === 'pop-comment') {
      if (!words) { toast(T('writeFirst')); return document.getElementById('draft')?.focus(); }
      const c = Work.newComment({ spread: n, lang: P.l, quote: P.quote, position: P.start, text: words, by: myBy() });
      rec.comments = [...(rec.comments || []), c];
      S.pop = null; getSelection()?.removeAllRanges(); queueSave(); render();
      return flash(document.getElementById(`cm-${c.id}`));
    }
    const e = Work.replace(rec, n, P.f, P.l, P.start, P.end, words, myBy());
    S.pop = null; getSelection()?.removeAllRanges();
    if (!e) return render();
    queueSave(); render();
    return flash(document.getElementById(edId(e.id)), true);
  }
}
// Show where something is: scroll to it and light it up for a moment.
function flash(el, quiet) {
  if (!el) return;
  if (!quiet || el.getBoundingClientRect().bottom > innerHeight || el.getBoundingClientRect().top < 0) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
  setTimeout(() => el.classList.remove('flash'), 1800);
}
const shownLangs = rec => { const v = viewOf(rec.id, rec.book.languages); return v === 'all' ? rec.book.languages : [v]; };
// Tapping marked words shows their note(s) at the side (on a phone: below).
function markTap(m) {
  if (getSelection()?.isCollapsed === false) return;
  const notes = [m.dataset.c && document.getElementById(`cm-${m.dataset.c}`), m.dataset.e && document.getElementById(m.dataset.e)].filter(Boolean);
  notes.forEach((el, i) => flash(el, i > 0));
}

// ---- Selecting words in the story → the pop-up (Comment / Replace) ----
// Offsets come from each paragraph's data-off, so they point into the reader's own text.
function onSelect(focus) {
  const r = S.route;
  if (r.view !== 'book' || r.tab !== 'story' || !S.mine?.rec || S.mine.rec.sent || S.composing || S.nameSheet || S.sendAsk) return;
  const sel = getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return;
  const range = sel.getRangeAt(0), box = document.getElementById('pane');
  const para = node => (node?.nodeType === 1 ? node : node?.parentElement)?.closest('[data-para]');
  const pa = para(range.startContainer), pb = para(range.endContainer);
  if (!pa || !pb || !box?.contains(pa) || !box.contains(pb) || pa.dataset.l !== pb.dataset.l || pa.dataset.f !== pb.dataset.f) return;
  const rec = S.mine.rec, n = +pa.dataset.n, f = pa.dataset.f, l = pa.dataset.l, text = Work.value(rec, n, f, l);
  const at = (p, node, off) => { const rr = document.createRange(); rr.selectNodeContents(p); rr.setEnd(node, off); return +p.dataset.off + rr.toString().length; };
  let start = at(pa, range.startContainer, range.startOffset), end = at(pb, range.endContainer, range.endOffset);
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  if (end <= start) return;
  const P = S.pop;
  if (P && P.n === n && P.f === f && P.l === l && P.start === start && P.end === end) { if (focus) focusDraft(); return; }
  const pane = box.getBoundingClientRect(), rect = range.getBoundingClientRect();
  S.pop = { n, f, l, start, end, quote: text.slice(start, end), draft: P?.draft || '', top: Math.round(rect.bottom - pane.top + 8),
    left: Math.round(Math.max(12, Math.min(rect.left - pane.left, pane.width - 352))) };
  const old = document.getElementById('pop');
  if (old) old.outerHTML = popHtml(); else box.insertAdjacentHTML('beforeend', popHtml());
  if (focus) focusDraft();
}
function focusDraft() {
  const d = document.getElementById('draft');
  d?.focus({ preventScroll: true });
  document.getElementById('pop')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
// Mouse: at once, typing goes straight into the box. Touch (long-press, handles) and keyboard: after the selection settles,
// without moving focus, so the selection stays adjustable.
document.addEventListener('mouseup', e => { if (e.target.closest?.('#pane [data-para]')) setTimeout(() => onSelect(true), 0); });
let selTimer;
document.addEventListener('selectionchange', () => { clearTimeout(selTimer); selTimer = setTimeout(() => onSelect(false), 450); });
document.addEventListener('submit', e => { if (e.target.id === 'f-pass') { e.preventDefault(); if (!S.pBusy) savePasscode(); } });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && S.pdfReady) { S.pdfReady = null; return render(); }
  if (e.key === 'Escape' && S.langSheet) { S.langSheet = false; render(); return; }
  if (e.key === 'Escape' && (Make.state.start || Make.state.del || Make.state.ready)) { Make.act(Make.state.start ? 'mk-start-close' : Make.state.del ? 'mk-del-no' : 'mk-file-close'); return; }
  if (e.key === 'Enter' && e.target.id === 'mk-title') { e.preventDefault(); Make.act('mk-create'); return; }
  if (e.key === 'Escape' && S.avRemove) { S.avRemove = null; return render(); }
  if (e.key === 'Escape' && S.route.view === 'read' && (VC.who || VC.ask)) { VC.who = false; VC.ask = false; return render(); }
  if (e.key === 'Escape' && S.pop && S.route.view === 'book') { S.pop = null; getSelection()?.removeAllRanges(); return render(); }
  if (e.key === 'Escape' && S.sendAsk && S.route.view === 'book') { S.sendAsk = null; render(); return document.querySelector('[data-act="ask-send"]')?.focus(); }
  if (e.key === 'Escape' && S.sheet) return closeSheet();
  if (e.key === 'Enter' && e.target.id === 'nf') { e.preventDefault(); return createFolder(); }
  if (e.key === 'Enter' && (e.target.id === 'pemail' || e.target.id === 'pname')) { e.preventDefault(); return savePerson(); }
  if (e.key === 'Escape' && S.pRemove) { S.pRemove = null; return render(); }
  if (e.key === 'Escape' && S.accessFor) { S.accessFor = null; return render(); }
  if (e.key === 'Escape' && S.presetFor) { S.presetFor = null; return render(); }
  if (e.key === 'Escape' && S.bkRemove) { S.bkRemove = null; return render(); }
  if (e.key === 'Escape' && S.invite) { S.invite = null; return render(); }
  if (e.key === 'Enter' && e.target.id === 'nm') { e.preventDefault(); return saveName(); }
  if (e.key === 'Escape' && S.nameSheet) { S.nameSheet = false; S.idDraft = null; return render(); }
  if (e.key === 'Escape' && (S.rdMenu || S.rdSizeOpen)) { Object.assign(S, { rdMenu: null, rdSizeOpen: false }); return render(); }
  if (S.route.view !== 'read' || S.langSheet || e.target.matches('input,textarea,select')) return;
  const story = S.books[S.route.id]?.story;
  if (!story) return;
  if (VC.run) return;                                        // during a take the arrows do not turn the page
  const at = Math.min(S.route.at, story.length + 1), base = `${S.route.view}/${encodeURIComponent(S.route.id)}/`;
  if (e.key === 'ArrowRight' && at <= story.length) go(base + (at + 1), true);
  else if (e.key === 'ArrowLeft' && at > 0) go(base + (at - 1), true);
});
window.addEventListener('hashchange', onRoute);

// Typing in a comment, reply or pop-up box: keep the draft (a re-render puts it back).
document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'tpl-q') { GAL.q = el.value; return render(); }
  if (el.id === 'tpl-name') { LSUI.name = el.value; return; }
  if (el.dataset?.lsSize) { const out = el.parentElement.querySelector('output'); if (out) out.textContent = el.value + '%'; return; }
  if (el.id === 'rnote' && S.mine?.rec && !S.mine.rec.sent) { S.mine.rec.note = el.value; queueSave(); return liveCounts(S.mine.rec); }
  if (el.id === 'ced' && S.editC) { S.editC.draft = el.value; return; }
  if (el.id === 'nm' && S.idDraft) { S.idDraft.nick = el.value; return; }
  if (el.id === 'pemail') { S.pForm.email = el.value; return; }
  if (el.id === 'pname') { S.pForm.name = el.value; return; }
  if (el.id === 'draft' && S.pop) { S.pop.draft = el.value; return; }
});
document.addEventListener('change', e => {
  const rec = S.mine?.rec, el = e.target;
  if (el.matches('[data-tpl-tick]')) return tplTick(el.value, el.checked);
  if (rec && S.route.tab === 'layout') {
    if (el.id === 'tpl-sort') { GAL.sort = el.value === 'az' ? 'az' : ''; render(); return; }
    if (el.dataset.lsSet === 'body_pt') return setLook(rec, { body_pt: +el.value });
    if (el.id === 'ls-kid') { rec.layout = rec.layout || { target: DEFAULT_TARGET, settings: {} };
      rec.layout.childName = el.value.trim().slice(0, 40); queueSave(); render(); return; }
    if (el.dataset.lsTheme) return setLook(rec, { theme: { [el.dataset.lsTheme]: el.value.replace('#', '').toUpperCase() } });
    if (el.dataset.lsSize) { const v = Math.max(50, Math.min(100, +el.value)) / 100, k = el.dataset.lsSize;
      return setLook(rec, k === 'book' ? { picture_size: v } : { picture_sizes: { [String(parseInt(k, 10))]: v } }); }
  }
  if (el.id === 'bkfile') { const f = el.files?.[0]; el.value = ''; return uploadBook(f); }
  if (e.target.id === 'home-sort') { S.home.sort = e.target.value; store.set('be.home', JSON.stringify(S.home)); render(); return document.getElementById('home-sort')?.focus(); }
  if (e.target.id === 'at' && S.mine?.rec) go(bookHash(S.mine.rec.id, +e.target.value), true);
});
document.addEventListener('compositionstart', () => { S.composing = true; });
document.addEventListener('compositionend', () => {
  S.composing = false;
  if (S.renderLater) { S.renderLater = false; render(); }
});
// Leaving the page (closing the tab, switching app on a phone): save now.
window.addEventListener('pagehide', flushSave);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') return flushSave();
  // back on the Layout tab (perhaps after recording on another device): read the voices again
  if (S.route.view === 'book' && S.route.tab === 'layout' && S.mine?.rec) { delete EPV.asked[S.mine.rec.id]; render(); }
});

// Read: swipe sideways to turn the page; re-check the story fit when a picture finishes loading.
let touchX = null, touchY = null;
document.addEventListener('touchstart', e => { if (S.route.view === 'read') [touchX, touchY] = [e.touches[0].clientX, e.touches[0].clientY]; }, { passive: true });
document.addEventListener('touchend', e => {
  if (touchX === null || S.route.view !== 'read' || VC.run) return;           // during a take a swipe does not turn the page
  const dx = e.changedTouches[0].clientX - touchX, dy = e.changedTouches[0].clientY - touchY; touchX = null;
  if (Math.abs(dx) < 60 || Math.abs(dy) > Math.abs(dx)) return;
  document.querySelectorAll('.rd-turn')[dx < 0 ? 1 : 0]?.click();
});
document.addEventListener('load', e => { if (e.target.closest?.('.rd-page')) checkFit(); }, true);
window.addEventListener('resize', () => { if (S.route.view === 'read') checkFit(); });

// Who is reading (name for "Hi, …!", the menu language the admin set for them). A copy without sign-in has none.
async function loadMe() {
  try { S.acct = await api('GET', 'api/me'); } catch { S.acct = 'none'; return; }
  if (!store.get('be.ui') && UI[S.acct.ui]) S.ui = S.acct.ui;
  if (S.me && acctName() && S.me.nick !== acctName()) { S.me = Id.clean({ ...S.me, nick: acctName() }); Id.save(store, S.me); }   // older nickname → sign-in name
  render();
}

S.route = parseRoute();
Make.init({ S, T, esc, render, go, header, toast, makeAndSavePdf, saveFile, langName: c => langName(c), UI });
ML.init(() => render(), () => toast(T('lsFullSyncT', { max: ML.MAX })));
render();
loadMe();
loadShelf();
loadLibrary().then(onRoute);
loadTheme();
