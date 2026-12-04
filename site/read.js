// Read: the reader's home and the reading room (Owner 2026-12-02, audit v5: kids and grandparents read first).
// Pure functions only: app.js owns state, storage, routing and measuring. Everything here is HTML from plain data.
//   home   "Hi, <name>!", Keep reading (one big Read button), My books as big covers; a ⋯ menu per book (Download PDF; editors also Add/Open)
//   scene  a holiday room above Keep reading while a theme is on (themes/themes.json): the first books on its shelf, moving parts
//   reader one page at a time: picture + words in the story languages, two big round page-turn buttons (swipe too),
//          story languages as buttons, "Aa" text size inside the reader only, a cover page first and The End last
// Text is sized in rem from html (which follows the device's own text size while Read is on screen, read.css).

export const SIZES = [0.8, 0.9, 1, 1.15, 1.3];   // reader text size steps (× the device's size)
export const SIZE_DEFAULT = 2;
export const NEW_DAYS = 30;                       // a book shared this recently and never opened here shows "New"

const ICON = {
  read: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5z"/><path d="M12 6v13"/></svg>',
  globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>',
  shelf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M2 21h20"/><rect x="4" y="5" width="4" height="16"/><rect x="9" y="3" width="4" height="18"/><path d="M14.6 6.4l3.8-1 3.4 14.6-3.8 1z"/></svg>',
  person: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6"/></svg>',
  more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="12" r="2.2"/></svg>',
  dl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/></svg>',
  pen: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>',
  toy: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="9" width="16" height="11" rx="1.5"/><path d="M2.5 9h19M12 9v11M12 9c-1.5-4-6-4.5-6-2s4 2 6 2c2 0 6 .5 6-2s-4.5-2-6 2"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  prev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
  next: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10.2-6.5a1 1 0 0 0 0-1.8L9.5 4.6A1 1 0 0 0 8 5.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4.2" height="14" rx="1.2"/><rect x="13.8" y="5" width="4.2" height="14" rx="1.2"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>',
  again: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.5-5.8"/><path d="M4 4v4.5h4.5"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 3L10 14"/><path d="M21 3l-7 18-4-7-7-4z"/></svg>',
  books: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3"/><path d="M10 8.5v5l4-2.5z" fill="currentColor"/></svg>',
  snd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  mute: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
};

/** Which story languages to show: the reader's own pick on this device, else the admin's preset, else the menu language, else the first. */
export function shownLangs(bookLangs, { device, preset, ui } = {}) {
  const langs = bookLangs || [];
  for (const pick of [device, preset]) {
    const ok = (pick || []).filter(l => langs.includes(l));
    if (ok.length) return ok;
  }
  return [langs.includes(ui) ? ui : langs[0]].filter(Boolean);
}

/** The book for "Keep reading": the most recently read one that is started and not finished, else a new one, else none.
 *  places = { id: { at, m, t } } (this device); books = Library entries (newest first). */
export function pickKeep(books, places, now = Date.now()) {
  const ids = new Set(books.map(b => b.id));
  const going = Object.entries(places || {}).filter(([id, p]) => ids.has(id) && p.at >= 1 && p.at <= p.m)
    .sort((a, b) => b[1].t - a[1].t)[0];
  if (going) return { id: going[0], at: going[1].at, m: going[1].m, kind: 'keep' };
  const fresh = books.find(b => !places?.[b.id]);
  return fresh ? { id: fresh.id, at: 0, m: 0, kind: 'new' } : null;
}
export const isNew = (b, places, now = Date.now()) => !places?.[b.id] && !!b.shared && now - Date.parse(b.shared) < NEW_DAYS * 864e5;

/** The shelf picture of a book.json (Owner 4 Dec: "the cover picture would be sufficient"): its front cover, else its
 *  first page's picture (colour, small, then colouring); null when it has none. Same rule as server/library.js shelfPicture. */
export function shelfPicture(book) {
  const P = book?.pictures || {};
  if (typeof P.covers?.front === 'string') return P.covers.front;
  for (const t of ['colour', 'small', 'colouring']) {
    const k = Object.keys(P[t] || {}).filter(n => typeof P[t][n] === 'string').sort((a, b) => Number(a) - Number(b))[0];
    if (k !== undefined) return P[t][k];
  }
  return null;
}

/** The holiday theme on today: the first whose from–to dates (MM-DD, may run over New Year) cover the date, else null. */
export function pickTheme(themes, date = new Date()) {
  const md = (date.getMonth() + 1) * 100 + date.getDate();
  const n = s => { const [, m, d] = /^(\d\d)-(\d\d)$/.exec(s) || []; return m ? +m * 100 + +d : 0; };
  return (themes || []).find(t => {
    const f = n(t.from), e = n(t.to);
    return /^[a-z0-9-]+$/.test(t.id || '') && f > 0 && e > 0 && (f <= e ? md >= f && md <= e : md >= f || md <= e);
  }) || null;
}

/** The holiday scene. d = { T, esc, id, base, slots: { wide, tall } (themes/<id>/slots.json), books: [{ id, title, cover, toy?, at }],
 *  guide?: see guideHtml }.
 *  One room picture per screen shape (tall at ≤ 600 px); every part is placed in % of it with --x/--y/--w/--h (wide) and
 *  --tx/--ty/--tw/--th (tall). A part only one shape has is hidden on the other. Books fill the shelf in the Library's order;
 *  books with a toy (set by an admin) stand it on the floor spots, then the mantel; a toy opens its book like its cover. */
export function sceneHtml(d) {
  const { T, esc, base, slots } = d, W = slots.wide || {}, H = slots.tall || {};
  const num = v => Number.isFinite(+v) ? +v : 0;
  const v = (k, s) => s ? `--${k}x:${num(s.x)}%;--${k}y:${num(s.y)}%;--${k}w:${num(s.w)}%;--${k}h:${num(s.h)}%;` : '';
  const at = (cls, w, t, more = '') => `class="sc-p ${cls}${w ? '' : ' sc-ot'}${t ? '' : ' sc-ow'}" style="${v('', w)}${v('t', t)}${more}"`;
  const pairs = (a = [], b = []) => Array.from({ length: Math.max(a.length, b.length) }, (_, i) => [a[i], b[i]]);
  const books = pairs(W.books, H.books).slice(0, d.books.length).map(([w, t], i) => {
    const b = d.books[i];
    return `<button ${at('sc-bk', w, t)} data-act="rd-open" data-k="${esc(b.id)}" data-at="${b.at ?? 0}" aria-label="${esc(b.title)}">${b.cover
      ? `<img src="${esc(b.cover)}" alt="" loading="lazy">` : `<span class="sc-plain"><span>${esc(b.title)}</span></span>`}</button>`;
  }).join('');
  const withToy = d.books.filter(b => b.toy);
  const toys = pairs([...(W.toys || []), ...(W.mantel || [])], [...(H.toys || []), ...(H.mantel || [])]).slice(0, withToy.length).map(([w, t], i) => {
    const b = withToy[i];
    return `<button ${at('sc-toy', w, t)} data-act="rd-open" data-k="${esc(b.id)}" data-at="${b.at ?? 0}" aria-label="${esc(b.title)}"><img src="${esc(b.toy)}" alt="" loading="lazy"></button>`;
  }).join('');
  const lights = pairs(W.twinkles, H.twinkles).map(([w, t], i) => `<i ${at('sc-tw', w, t, `--d:${((i * 0.37) % 2.2).toFixed(2)}s`)}></i>`).join('');
  const tr = (s, k) => s ? `--${k}y:${num(s.y) - num(s.h)}%;--${k}h:${num(s.h)}%;` : '';
  const credits = (W.credits || H.credits || []).map(c => `<li>${esc(T('scCredit', { title: c.title, author: c.author, licence: c.licence }))}${
    /^https:\/\//.test(c.source || '') ? ` · <a href="${esc(c.source)}" target="_blank" rel="noopener">${esc(new URL(c.source).host)}</a>` : ''}</li>`).join('');
  const G = d.guide ? guideHtml(d, at, num) : { room: '', bubble: '' };
  return `<div class="sc-wrap"><section class="sc-scene" data-theme="${esc(d.id)}" aria-label="${esc(T('scShelf'))}">
    <picture><source media="(max-width: 600px)" srcset="${esc(base)}room-tall.webp" width="${num(H.size?.[0])}" height="${num(H.size?.[1])}">
      <img class="sc-room" src="${esc(base)}room-wide.webp" alt="" width="${num(W.size?.[0])}" height="${num(W.size?.[1])}"></picture>
    ${W.fire || H.fire ? `<i ${at('sc-fire', W.fire, H.fire)}></i>` : ''}
    ${W.window || H.window ? `<i ${at('sc-snow', W.window, H.window)}></i>` : ''}
    ${lights}
    ${W.train || H.train ? `<img class="sc-train${W.train ? '' : ' sc-ot'}${H.train ? '' : ' sc-ow'}" src="${esc(base)}train.webp" alt="" style="${tr(W.train, '')}${tr(H.train, 't')}">` : ''}
    ${books}${toys}${G.room}
    ${credits ? `<details class="sc-info"><summary aria-label="${esc(T('scInfo'))}" title="${esc(T('scInfo'))}">i</summary><ul>${credits}</ul></details>` : ''}
  </section>${G.bubble}</div>`;
}

/** Santa, the guide (row …8115, Owner 2 and 4 Dec 2026): a short tour of the Read home in speech bubbles, then he sits down and waits
 *  to be tapped for the tour again. d.guide = { at, stops, name, editor, fresh }: at = null (sitting) · 0 the welcome · 1..stops.length
 *  a stop · stops.length + 1 the end; stops ⊂ GUIDE_STOPS (app.js leaves out a stop whose button this person does not have);
 *  fresh = he has just sat down (fade in once); snd = his voice for this display language: null none (bubbles only), true on,
 *  false off (the speaker button; data-say on the bubble names the clip app.js plays, never the one with the name).
 *  Only a room with his own pictures (slots.guide.<wave|talk|sit>, files
 *  santa-<pose>-<shape>.webp) has the guide: he stands for the tour and sits after it. A room without them (the cartoon fallback)
 *  has no Santa to speak, so no tour. The bubble sits beside him on wide screens and under the room on narrow ones (read.css). */
export const GUIDE_STOPS = ['shelf', 'read', 'lang', 'voice', 'more', 'make'];
/** Each stop's Show me (Owner 4 Dec 13:2x: "Can click on each bubble lead to where to find it"): it opens the real thing he names
 *  (app.js gd-go), and Next goes on. The welcome and the end have none. */
function guideHtml(d, at, num) {
  const { T, esc, base, slots } = d, W = slots.wide || {}, H = slots.tall || {}, g = d.guide;
  const GW = W.guide || null, GT = H.guide || null;
  if (!GW && !GT) return { room: '', bubble: '' };
  const standW = GW?.talk || GW?.wave, standT = GT?.talk || GT?.wave;
  const pic = pose => `<picture><source media="(max-width: 600px)" srcset="${esc(base)}santa-${pose}-tall.webp"><img src="${esc(base)}santa-${pose}-wide.webp" alt="" draggable="false"></picture>`;
  const m = (g.stops || []).length, step = g.at;
  if (step == null) {                       // sitting, waiting to be woken up
    return { bubble: '', room: `<button ${at(`sc-gd sc-gd-sit${g.fresh ? ' sc-gd-new' : ''}`, GW?.sit, GT?.sit)} data-act="gd-start" aria-label="${esc(T('gdAgain'))}" title="${esc(T('gdAgain'))}">${pic('sit')}</button>` };
  }
  const kind = step <= 0 ? 'hi' : step > m ? 'end' : 'stop';
  const room = kind === 'stop'
    ? `<div ${at('sc-gd sc-gd-st sc-gd-talk', GW?.talk, GT?.talk)} aria-hidden="true">${pic('talk')}</div><div ${at('sc-gd sc-gd-st sc-gd-wave sc-gd-alt', GW?.wave, GT?.wave)} aria-hidden="true">${pic('wave')}</div>`
    : `<div ${at('sc-gd sc-gd-st sc-gd-wave', GW?.wave, GT?.wave)} aria-hidden="true">${pic('wave')}</div>`;
  const stop = kind === 'stop' ? g.stops[step - 1] : null;
  const key = { shelf: 'gdShelf', read: 'gdRead', lang: 'gdLang', voice: 'gdVoice', more: g.editor ? 'gdMoreEd' : 'gdMore', make: 'gdMake' }[stop];
  const text = kind === 'hi' ? (g.name ? T('gdHi', { name: g.name }) : T('gdHiAnon')) : kind === 'end' ? T('gdEnd') : T(key);
  const say = kind === 'hi' ? 'gdHiAnon' : kind === 'end' ? 'gdEnd' : key;
  const snd = g.snd == null ? '' : `<button class="gd-snd" data-act="gd-snd" aria-pressed="${g.snd}" aria-label="${esc(T('gdSound'))}" title="${esc(T('gdSound'))}">${g.snd ? ICON.snd : ICON.mute}</button>`;
  const btns = kind === 'hi'
    ? `<button class="rd-chip on" data-act="gd-show" data-gdf>${esc(T('gdShow'))}</button><button class="rd-chip" data-act="gd-sit">${esc(T('gdLater'))}</button>`
    : kind === 'end' ? `<button class="rd-chip on" data-act="gd-sit" data-gdf>${esc(T('gdBye'))}</button>`
    : `<button class="rd-chip" data-act="gd-go" data-k="${esc(stop)}">${esc(T('gdGo'))}</button><button class="rd-chip on" data-act="gd-next" data-gdf>${esc(T('gdNext'))}</button>`;
  const lead = snd + (kind === 'stop' ? `<span class="gd-n">${esc(T('gdCount', { n: step, m }))}</span>` : '');
  // beside him on wide screens: on his right if a third of the room is free there, else on his left
  const sw = standW || { x: 50, y: 30, w: 10, h: 40 }, right = num(sw.x) + num(sw.w), onRight = 100 - right >= 30;
  const side = onRight ? `left:${Math.round((right + 1) * 100) / 100}%;` : `right:${Math.round((100 - num(sw.x) + 1) * 100) / 100}%;`;
  const cx = s => s ? Math.round((num(s.x) + num(s.w) / 2) * 100) / 100 : 50;
  return { room, bubble: `<div class="gd-bub ${onRight ? 'gd-r' : 'gd-l'}" data-stop="${esc(stop || kind)}" data-say="${esc(say)}" role="group" aria-label="${esc(T('gdSanta'))}"
      style="${side}--gd-top:${Math.max(3, Math.round(num(sw.y) * 100) / 100)}%;--gd-cx:${cx(standW)}%;--gd-ct:${cx(standT)}%">
      ${kind === 'hi' ? '' : `<button class="gd-x" data-act="gd-sit" aria-label="${esc(T('gdClose'))}" title="${esc(T('gdClose'))}">×</button>`}
      <p aria-live="polite">${esc(text)}</p><div class="gd-row">${lead ? `<span class="gd-lt">${lead}</span>` : ''}${btns}</div></div>` };
}

const cover = (esc, src, title) => src
  ? `<span class="rd-cv"><img src="${esc(src)}" alt="" loading="lazy"></span>`
  : `<span class="rd-cv plain"><span>${esc(title)}</span></span>`;

/** The reader's home. d = { T, esc, name, books: [{ id, title, cover, langs, isNew, menu? }], keep: { id, title, cover, at, m, kind } | null,
 *  workshop: bool, menuFor: id | null, uiName, sample: text | '', scene: html | '' (sceneHtml) }. menu = [{ act, label, sub?, disabled?, icon?: 'dl' }] (Download PDF for everyone; editors also get the workshop item). */
export function homeHtml(d) {
  const { T, esc } = d;
  const hi = d.name ? T('rdHi', { name: d.name }) : T('rdHiAnon');
  const k = d.keep;
  const keep = k ? `<section class="rd-keep" aria-labelledby="rd-kh">
      ${cover(esc, k.cover, k.title)}
      <div class="rd-keep-t">
        <h2 id="rd-kh">${esc(T(k.kind === 'keep' ? 'rdKeep' : 'rdNewBook'))}</h2>
        <h3>${esc(k.title)}</h3>
        ${k.kind === 'keep' ? `<div class="rd-bar" role="progressbar" aria-label="${esc(T('rdPage', { n: k.at, m: k.m }))}" aria-valuemin="1" aria-valuemax="${k.m}" aria-valuenow="${k.at}"><i style="width:${Math.round(k.at / k.m * 100)}%"></i></div>
        <p class="rd-pg">${esc(T('rdPage', { n: k.at, m: k.m }))}</p>` : ''}
        <button class="rd-big" data-act="rd-open" data-k="${esc(k.id)}" data-at="${k.at}">${ICON.read}<span>${esc(T(k.kind === 'keep' ? 'rdRead' : 'rdStart'))}</span></button>
      </div></section>` : '';
  const book = b => `<li class="rd-book">
      ${b.isNew ? `<span class="rd-new">${esc(T('rdNew'))}</span>` : ''}
      <button class="rd-open" data-act="rd-open" data-k="${esc(b.id)}" data-at="${b.at ?? 0}">
        ${cover(esc, b.cover, b.title)}<span class="rd-t">${esc(b.title)}</span><span class="rd-l">${esc(b.langs.join(' · '))}</span></button>
      ${b.menu ? `<button class="rd-round rd-more" data-act="rd-menu" data-k="${esc(b.id)}" aria-label="${esc(T('rdMore', { title: b.title }))}" aria-haspopup="menu" aria-expanded="${d.menuFor === b.id}">${ICON.more}</button>` : ''}
      ${b.menu && d.menuFor === b.id ? `<div class="rd-menu" role="menu" aria-label="${esc(b.title)}"><div class="rd-menu-t">${esc(b.title)}</div>
        ${b.menu.map(m => `<button role="menuitem" data-act="${esc(m.act)}" data-k="${esc(b.id)}" ${m.disabled ? 'disabled' : ''}>${ICON[m.icon] || ICON.pen}<span>${esc(m.label)}${m.sub ? `<small>${esc(m.sub)}</small>` : ''}</span></button>`).join('')}
      </div>` : ''}
    </li>`;
  return `<div class="rd-home">
    <header class="rd-top">
      <button class="rd-me" data-act="go" data-k="settings" aria-label="${esc(T('rdMe'))}">${d.name ? esc([...d.name][0].toLocaleUpperCase()) : ICON.person}</button>
      <div class="rd-hello"><h1>${esc(hi)}</h1><p>${esc(T('rdToday'))}</p></div>
      ${d.workshop ? `<button class="rd-round" data-act="go" data-k="shelf" aria-label="${esc(T('myShelf'))}" title="${esc(T('myShelf'))}">${ICON.shelf}</button>` : ''}
      <button class="rd-round" data-act="lang-open" aria-haspopup="dialog" aria-label="${esc(T('dispLang'))}: ${esc(d.uiName)}" title="${esc(d.uiName)}">${ICON.globe}</button>
    </header>
    ${d.scene || ''}
    ${keep}
    <h2 class="rd-shelf-h">${esc(T('rdMyBooks'))}</h2>
    ${d.books.length ? `<ul class="rd-shelf">${d.books.map(book).join('')}</ul>` : `<p class="rd-empty">${esc(T('rdNone'))}</p>`}
    ${d.sample ? `<p class="rd-sample">${esc(d.sample)}</p>` : ''}
  </div>`;
}

const paras = (esc, t) => String(t || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('');
/** Words of one language as sentences (Tell the story): each sentence a span the voice lights up, or a tap starts from.
 *  sent = [{ p, s }] (voice.js pageSentences; p = -1 is the title, shown only for the first language).
 *  o = { recN: sentences 0..recN-1 underlined red (in the recording, B8 …81e8), title: a title that is not a sentence
 *  (recorded without it, B8 …81f7): printed plain, never lit; grey when skip }. */
function sentHtml(esc, l, sent, withTitle, o = {}) {
  const recN = o.recN || 0;
  const span = (k, x) => `<span class="rd-s${k < recN ? ' rec' : ''}" data-l="${esc(l)}" data-i="${k}">${esc(x)}</span>`;
  const byP = [];
  sent.forEach((x, k) => { if (x.p >= 0) (byP[x.p] ||= []).push(span(k, x.s)); });
  const head = !withTitle ? '' : sent[0]?.p === -1 ? `<h2>${span(0, sent[0].s)}</h2>`
    : o.title ? `<h2${o.skip ? ' class="rd-skip"' : ''}>${esc(o.title)}</h2>` : '';
  return head + byP.filter(Boolean).map(a => `<p>${a.join('')}</p>`).join('');
}

/** The reading room. d = { T, esc, id, title, langs: [{ code, label }], shown: [codes], at, m, size,
 *  page: { pic, title: {l: text}, text: {l: text}, sent?: {l: [{ p, s }]} } (at 1..m) | { pic } (at 0, the cover), sizeOpen, hint,
 *  voice? } (Tell the story, see footHtml). at = 0 cover · 1..m pages · m + 1 The End. */
export function readerHtml(d) {
  const { T, esc, at, m } = d;
  const end = at > m;
  let body;
  const V = d.voice || null, recording = V?.mode === 'record';
  if (end && recording) {
    const e = V.end;
    body = `<section class="rd-end rd-vend"><div class="rd-star" aria-hidden="true"></div><h2>${esc(T('rdEnd'))}</h2>
      <p class="rd-vsum">${esc(T('rdVcCount', { n: e.n, m: e.m, lang: e.lang }))}</p>
      ${e.missing.length ? `<p class="rd-vmiss">${esc(T(e.missing.length === 1 ? 'rdVcMissing1' : 'rdVcMissingN', { list: e.list }))}
        <button class="rd-chip" data-act="rd-go" data-k="${e.missing[0]}">${esc(T('rdVcGoPage', { n: e.missing[0] }))}</button></p>` : ''}
      ${e.unkept?.length ? `<p class="rd-vmiss rd-vunk" role="alert">${esc(T(e.unkept.length === 1 ? 'rdVcUnkept1' : 'rdVcUnkeptN', { list: e.ulist }))}
        <button class="rd-chip" data-act="rd-go" data-k="${e.unkept[0]}">${esc(T('rdVcGoPage', { n: e.unkept[0] }))}</button></p>` : ''}
      ${sendHtml(T, esc, e.send).main}
      <div class="rd-row">${e.n ? `<button class="rd-big${e.send?.pending ? ' soft' : ''}" data-act="vc-from-start">${ICON.play}<span>${esc(T('rdVcFromStart'))}</span></button>` : ''}
        <button class="rd-big soft" data-act="vc-mic">${esc(T('rdVcBackRead'))}</button></div>
      ${e.ab ? `<div class="rd-row"><button class="rd-big soft rd-ab" data-act="ab-own">${ICON.books}<span>${esc(T('abBtn'))}</span></button></div>` : ''}
      ${sendHtml(T, esc, e.send).rest}</section>`;
  } else if (end) {
    body = `<section class="rd-end"><div class="rd-star" aria-hidden="true"></div><h2>${esc(T('rdEnd'))}</h2>
      <div class="rd-row"><button class="rd-big" data-act="rd-go" data-k="0">${ICON.read}<span>${esc(T('rdAgain'))}</span></button>
      <button class="rd-big soft" data-act="go" data-k="library">${esc(T('rdMyBooks'))}</button></div>
      ${V?.offer ? `<div class="rd-row"><button class="rd-big soft rd-vrec" data-act="vc-rec-start"><i class="rd-dot" aria-hidden="true"></i><span>${esc(T('rdVcRecord'))}</span></button></div>` : ''}
      ${V?.ab ? `<div class="rd-row"><button class="rd-big soft rd-ab" data-act="ab-open">${ICON.books}<span>${esc(T('abBtn'))}</span></button></div>` : ''}</section>`;
  } else if (at === 0) {
    body = `<section class="rd-page rd-coverpage" aria-label="${esc(T('rdCover'))}">
      <div class="rd-pic">${d.page.pic ? `<img src="${esc(d.page.pic)}" alt="">` : `<span class="rd-cv plain"><span>${esc(d.title)}</span></span>`}</div>
      <div class="rd-cover-t"><h2 lang="${esc(d.shown[0])}">${esc(d.title)}</h2>
        <button class="rd-big" data-act="rd-go" data-k="1">${ICON.read}<span>${esc(T('rdStart'))}</span></button></div></section>`;
  } else {
    const words = d.shown.map((l, i) => {
      const t = d.page.text?.[l], sent = d.page.sent?.[l], skip = d.page.skip === l;
      const inner = sent && t ? sentHtml(esc, l, sent, i === 0, { recN: recording && l === V.rl ? V.recN : 0, title: d.page.title?.[l], skip })
        : `${i === 0 && d.page.title?.[l] ? `<h2${skip ? ' class="rd-skip"' : ''}>${esc(d.page.title[l])}</h2>` : ''}${t ? paras(esc, t) : `<p class="rd-gap">${esc(T('noWords'))}</p>`}`;
      return `<div class="rd-w${i ? ' second' : ''}" lang="${esc(l)}">${inner}</div>`;
    }).join('');
    const pill = recording && V.dur ? `<div class="rd-vpill"><i class="rd-dot" aria-hidden="true"></i>${esc(T('rdVcRecordedT', { time: V.dur }))}</div>` : '';
    body = `<section class="rd-page" aria-label="${esc(T('rdPage', { n: at, m }))}">
      ${d.page.pic ? `<div class="rd-pic"><img src="${esc(d.page.pic)}" alt=""></div>` : ''}
      <div class="rd-words">${pill}${words}</div></section>`;
  }
  const dots = m <= 24
    ? `<div class="rd-dots" aria-hidden="true">${Array.from({ length: m + 2 }, (_, i) => `<i class="${i === at ? 'on' : ''}${i === 0 || i > m ? ' cap' : ''}${V?.done?.includes(i) ? ' rec' : ''}${V?.unkept?.includes(i) ? ' unk' : ''}"></i>`).join('')}</div>`
    : `<div class="rd-pn">${at === 0 ? esc(T('rdCover')) : end ? esc(T('rdEnd')) : esc(T('rdPage', { n: at, m }))}${recording ? ` · ${esc(T('rdVcNRec', { n: V.done.length }))}` : ''}</div>`;
  const size = d.sizeOpen ? `<div class="rd-pop" role="group" aria-label="${esc(T('rdSize'))}">
      <button data-act="rd-size" data-k="-1" ${d.size <= 0 ? 'disabled' : ''}><span class="a1">A</span>${esc(T('rdSmaller'))}</button>
      <button data-act="rd-size" data-k="1" ${d.size >= SIZES.length - 1 ? 'disabled' : ''}><span class="a2">A</span>${esc(T('rdBigger'))}</button></div>` : '';
  const hint = `<div class="rd-hint" role="status" ${d.hint ? '' : 'hidden'}><p>${esc(T('rdLong'))}</p>
      <div class="rd-row"><button class="rd-chip on" data-act="rd-hint-yes">${esc(T('rdMakeSmaller'))}</button><button class="rd-chip" data-act="rd-hint-no">${esc(T('rdNoThanks'))}</button></div></div>`;
  return `<div class="rd-reader${recording ? ' rd-recm' : ''}" style="--rd-s:${SIZES[d.size] ?? 1}">
    <header class="rd-rtop">
      <button class="rd-round" data-act="go" data-k="library" aria-label="${esc(T('rdBack'))}">${ICON.close}</button>
      <div class="rd-title" lang="${esc(d.shown[0])}">${esc(d.title)}</div>
      <button class="rd-round rd-mic" data-act="vc-mic" aria-label="${esc(T('rdVcRecord'))}" aria-pressed="${recording}">${ICON.mic}</button>
      <button class="rd-round rd-aa" data-act="rd-aa" aria-label="${esc(T('rdSize'))}" aria-expanded="${!!d.sizeOpen}"><span aria-hidden="true">A<small>a</small></span></button>
      ${size}${d.langs.length > 1 || recording ? '' : hint}
    </header>
    ${d.langs.length > 1 || recording ? `<div class="rd-lwrap">${recording ? recRow(d) : `<div class="rd-langs" role="group" aria-label="${esc(T('rdLangs'))}">${d.langs.map(l =>
      `<button class="rd-chip" lang="${esc(l.code)}" data-act="rd-lang" data-k="${esc(l.code)}" aria-pressed="${d.shown.includes(l.code)}">${esc(l.label)}</button>`).join('')}</div>`}${hint}</div>` : ''}
    ${body}
    ${footHtml(d, dots)}
  </div>`;
}

/** Record mode's "Record in" row (B8 …81e8, …81f7): every language as a chip with its count, its outline a red progress
 *  ring (--p = % recorded), ✓ when all are done; then the "Read the page titles" switch when the book has a title in the
 *  picked language. Locked while a take runs or is being kept. */
function recRow(d) {
  const { T, esc } = d, V = d.voice, dis = V.locked ? ' disabled' : '';
  const chip = l => {
    const c = V.counts?.[l.code] || { n: 0, m: 0 }, all = c.m > 0 && c.n >= c.m, p = c.m ? Math.round(c.n / c.m * 100) : 0;
    return `<button class="rd-chip rd-rchip${all ? ' all' : ''}" lang="${esc(l.code)}" data-act="rd-lang" data-k="${esc(l.code)}" aria-pressed="${l.code === V.rl}" style="--p:${p}"
      aria-label="${esc(T('rdVcChipL', { lang: l.label, n: c.n, m: c.m }))}"${dis}><span>${esc(l.label)}</span> <b aria-hidden="true">${all ? '✓' : `${c.n}/${c.m}`}</b></button>`;
  };
  const sw = V.titles ? `<button class="rd-chip rd-vtitles" data-act="vc-titles" aria-pressed="${V.titles.on}"${dis}><i aria-hidden="true"></i><span>${esc(T('rdVcTitles'))}</span></button>` : '';
  return `<div class="rd-langs rd-rec" role="group" aria-label="${esc(T('rdVcRecIn'))}"><span class="rd-lbl" aria-hidden="true">${esc(T('rdVcRecIn'))}</span>${d.langs.map(chip).join('')}${sw}</div>`;
}

/** The bar under the page. No voice and not recording: ‹ dots › as always. Otherwise the dots move to a thin row above and
 *  the centre holds the voice control. d.voice =
 *    { mode: 'listen', playing }                                       the book has a voice: big ▶ / ❚❚
 *    { mode: 'record', state, last, note, done, unkept, end }          record mode, state = 'cover' | 'empty' | 'idle' | 'running' | 'saving'
 *                                                                       | 'unkept' | 'saved'
 *  note = an i18n key shown above the bar (no microphone, words changed, not kept); done = recorded page numbers (red dots);
 *  unkept = pages whose take the device did not confirm (red rings). */
function footHtml(d, dots) {
  const { T, esc, at, m } = d, V = d.voice, end = at > m;
  const turn = (k, dis, label, icon) => `<button class="rd-turn" data-act="rd-go" data-k="${k}" ${dis ? 'disabled' : ''} aria-label="${esc(T(label))}">${icon}</button>`;
  const prev = turn(at - 1, at <= 0, 'rdPrev', ICON.prev), next = turn(at + 1, end, 'rdNext', ICON.next);
  const nav = mid => `<nav class="rd-bottom" aria-label="${esc(T('rdTurn'))}">${mid}</nav>`;
  if (!V || end) return nav(prev + dots + next);
  let mid;
  if (V.mode === 'listen') {
    const W = V.who, cur = W?.list.find(v => v.vid === W.cur) || W?.list[0];
    const who = W ? `<div class="rd-vwho"><button class="rd-chip rd-vchip" data-act="vc-who" aria-haspopup="true" aria-expanded="${!!W.open}" aria-label="${esc(T('rdVcWho'))}: ${esc(cur.name)}"><span>${esc(cur.name)}</span><span aria-hidden="true">▾</span></button>
      ${W.open ? `<div class="rd-vpop" role="group" aria-label="${esc(T('rdVcWho'))}">${W.list.map(v => `<button class="rd-chip" data-act="vc-pick" data-k="${esc(v.vid)}" aria-pressed="${v.vid === cur.vid}">${esc(v.name)}</button>`).join('')}</div>` : ''}</div>` : '';
    mid = prev + `<div class="rd-vmid">${who}<button class="rd-play" data-act="vc-play" aria-label="${esc(T(V.playing ? 'rdVcPause' : 'rdVcListen'))}">${V.playing ? ICON.pause : ICON.play}</button>${W ? '<span class="rd-vbal" aria-hidden="true"></span>' : ''}</div>` + next;
  } else if (V.state === 'running') {
    mid = `<button class="rd-round rd-vx" data-act="vc-cancel" aria-label="${esc(T('rdVcCancel'))}">${ICON.close}</button>
      <span class="rd-time" role="timer" aria-label="${esc(T('rdVcRecording'))}"><i class="rd-dot" aria-hidden="true"></i><b>${esc(d.voice.time || '0:00')}</b></span>
      ${V.last ? `<button class="rd-vbtn" data-act="vc-done">${ICON.check}<span>${esc(T('rdVcDone'))}</span></button>`
        : `<button class="rd-vbtn" data-act="vc-next"><span>${esc(T('rdVcNext'))}</span>${ICON.next}</button>
           <button class="rd-round rd-vok" data-act="vc-done" aria-label="${esc(T('rdVcDone'))}">${ICON.check}</button>`}`;
  } else if (V.state === 'saving') {
    mid = `<span class="rd-vkeep" role="status"><i class="rd-dot" aria-hidden="true"></i>${esc(T('rdVcKeeping'))}</span>`;
  } else if (V.state === 'unkept') {
    mid = `<button class="rd-vsoft" data-act="vc-hear" aria-pressed="${!!V.playing}">${V.playing ? ICON.pause : ICON.play}<span>${esc(T(V.playing ? 'rdVcPause' : 'rdVcListen'))}</span></button>
      <button class="rd-vsoft" data-act="vc-start">${ICON.again}<span>${esc(T('rdVcAgain'))}</span></button>
      <button class="rd-vbtn rec" data-act="vc-keep">${ICON.check}<span>${esc(T('rdVcTryAgain'))}</span></button>`;
  } else if (V.state === 'saved') {
    mid = `<button class="rd-vsoft" data-act="vc-hear" aria-pressed="${!!V.playing}">${V.playing ? ICON.pause : ICON.play}<span>${esc(T(V.playing ? 'rdVcPause' : 'rdVcListen'))}</span></button>
      <button class="rd-vsoft" data-act="vc-start">${ICON.again}<span>${esc(T('rdVcAgain'))}</span></button>
      <button class="rd-vbtn" data-act="rd-go" data-k="${at + 1}"><span>${esc(T('rdNext'))}</span>${ICON.next}</button>`;
  } else {
    const big = V.state === 'idle' ? `<button class="rd-vbtn rec" data-act="vc-start"><i class="rd-dot" aria-hidden="true"></i><span>${esc(T('rdVcThis'))}</span></button>`
      : V.state === 'cover' ? `<button class="rd-vbtn" data-act="rd-go" data-k="1"><span>${esc(T('rdStart'))}</span>${ICON.next}</button>`
      : `<button class="rd-vbtn" data-act="rd-go" data-k="${at + 1}"><span>${esc(T('rdNext'))}</span>${ICON.next}</button>`;
    mid = prev + big + next;
  }
  return `<div class="rd-foot">${V.note ? `<p class="rd-vnote${V.state === 'unkept' ? ' unk' : ''}" role="${V.state === 'unkept' ? 'alert' : 'status'}">${esc(T(V.note))}</p>` : ''}${dots.replace('rd-dots', 'rd-dots thin').replace('rd-pn', 'rd-pn thin')}${nav(mid)}</div>`;
}

/** The End in record mode, the Send part: { main (above Listen / Back to reading), rest (at the bottom) }. s = { can, admin, state: 'none' | 'draft' | 'sent' | 'on', pending, busy, any, ask }.
 *  Not in the Library (the sample book, a copy without a server): the voice stays on this device. */
function sendHtml(T, esc, s) {
  if (!s) return { main: '', rest: '' };
  const remove = s.any ? (s.ask
    ? `<div class="rd-vask" role="alertdialog" aria-labelledby="rd-vq"><p id="rd-vq">${esc(T('rdVcRemoveQ'))}</p><p class="rd-vlocal">${esc(T(s.can ? 'rdVcRemoveHelp' : 'rdVcRemoveHelpLocal'))}</p>
        <div class="rd-row"><button class="rd-big soft" data-act="vc-remove-no">${esc(T('cancel'))}</button><button class="rd-big rd-vdanger" data-act="vc-remove-yes" ${s.busy ? 'disabled' : ''}>${esc(T('rdVcRemove'))}</button></div></div>`
    : `<button class="rd-vlink" data-act="vc-remove" ${s.busy ? 'disabled' : ''}>${esc(T('rdVcRemove'))}</button>`) : '';
  if (!s.can) return { main: '', rest: `<p class="rd-vlocal">${esc(T('rdVcLocal'))}</p>${remove}` };
  let main = '';
  if (s.busy) main = `<p class="rd-vsent" role="status">${esc(s.busy.m ? T('rdVcSending', { n: s.busy.n, m: s.busy.m }) : T('saving'))}</p>`;
  else if (s.pending) main = `<div class="rd-row"><button class="rd-big rd-vsend" data-act="vc-send">${ICON.send}<span>${esc(T(s.admin ? 'rdVcAdd' : s.state === 'sent' || s.state === 'on' ? 'rdVcSendAgain' : 'rdVcSend'))}</span></button></div>`;
  else if (s.state === 'sent') main = `<p class="rd-vsent" role="status">${esc(T('rdVcSent'))}</p>`;
  else if (s.state === 'on') main = `<p class="rd-vsent" role="status">${esc(T('rdVcOn'))}</p>`;
  return { main, rest: remove };
}

/** Story fit (Owner 2026-12-02): a page should fit in one or two screens. True when the words run past two
 *  screens of the page box, so the reader is offered smaller words right then (never as a setup step). */
export const tooLong = (scrollHeight, clientHeight) => clientHeight > 0 && scrollHeight > clientHeight * 2 + 1;
