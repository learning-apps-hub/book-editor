/* The frames editor (eBooks v2.48.0, 'Create new layout', row …81b5; DESIGN.md §5).
   One self-standing file: no use of the app's state, so Book Editor can take it as it is.

   FrameEditor.mount(root, {model, langs, history, onChange, uploadPhoto, onError, words}) -> editor
     root     the (shadow) root holding the Preview's `.pg.frames` pages (frames.py page_html)
     model    the Preview's `frames` data: page {w, h}, pages, hidden_spreads, margin_mm,
              bleed_mm, limits, designs, pictures {"<page>/<frame>": {w, h}}, text_max
     langs    [{code, label}] the layout prints, in order
     history  {past: [], future: []}: kept by the host, so Undo outlives a reload of the Preview
     onChange({pages, hidden_spreads}, structural): a move, resize, crop or typing is not
              structural (the page's nodes are changed here at once; the host saves after a
              pause); a frame or page added or removed, a design or a picture is (the host
              saves, then draws the Preview again and mounts the editor on it)
     uploadPhoto(file) -> Promise<{photo, w, h}>: the host shrinks, sends and names it
     onError(message)
     words    optional {key: text}: the host's own words for the editor's labels, menus and messages
              (any subset; English for the rest). FrameEditor.words lists every key in English;
              {n}, {lang} and {what} in a text are filled in. Plain text, never HTML.
   editor.undo(), editor.redo(), editor.canUndo(), editor.canRedo(), editor.destroy().

   Moving and resizing snap to the grid, the margins and the page centre; a picture frame
   may reach the bleed past the page edge; a text box stays inside the margins (frames.py
   clamp). Nothing is modal; every change saves by itself. */
(function (g) {
  'use strict';
  var Z = 'var(--z, .3)';
  var px = function (n) { return 'calc(' + n + 'px / ' + Z + ')'; };
  var CSS = [
    '.fe-wrap { position: relative; display: flex; flex-direction: column; gap: ' + px(6) + '; align-self: flex-start; }',
    '.fe-pgbox { position: relative; }',
    // A page never scrolls inside (focus or scrollIntoView would move its frames off their handles).
    '.fe-pgbox .pg.frames { overflow: clip; }',
    '.fe-ov { position: absolute; inset: 0; pointer-events: none; z-index: 900; }',
    '.fe-ov > * { pointer-events: auto; }',
    '.pg.frames .fr { cursor: move; outline-offset: 0; }',
    '.pg.frames .fr:hover { outline: ' + px(1.5) + ' dashed #2F6B5E; }',
    '.pg.frames .fr.fe-on { outline: ' + px(2) + ' solid #2F6B5E; touch-action: none; }',
    '.pg.frames .fr.fe-typing { cursor: text; outline: ' + px(2) + ' solid #E07B39; }',
    '.pg.frames .fr:focus-visible { outline: ' + px(3) + ' solid #2F6B5E; }',
    '.pg.frames .fr.photo.empty { background: repeating-linear-gradient(45deg, #F3EEE4 0 ' + px(8) + ', #EAE3D6 ' + px(8) + ' ' + px(16) + ');',
    '  display: flex; align-items: center; justify-content: center; cursor: pointer; }',
    '.pg.frames .fr.photo.empty::after { content: "+ Add a picture"; font: 700 ' + px(13) + '/1.2 Nunito, system-ui, sans-serif; color: #2F6B5E;',
    '  background: #fff; padding: ' + px(4) + ' ' + px(10) + '; border-radius: ' + px(14) + '; box-shadow: 0 1px 3px rgba(0,0,0,.2); }',
    '.pg.frames .fr.text.blank { outline: ' + px(1) + ' dashed #B9B0A2; }',
    '.pg.frames .fr .lg[contenteditable] { outline: none; min-height: 1.2em; white-space: pre-wrap; cursor: text; }',
    '.pg.frames .fr .lg[contenteditable]:empty::before { content: attr(data-ph); color: #9C948A; font-style: italic; }',
    '.pg.frames .fr.fe-soft::before { content: attr(data-soft); position: absolute; left: 0; bottom: 0; z-index: 5;',
    '  font: 700 ' + px(11) + '/1.3 system-ui, sans-serif; color: #fff; background: #8A5A00; padding: ' + px(2) + ' ' + px(6) + '; }',
    '.fe-h { position: absolute; width: ' + px(12) + '; height: ' + px(12) + '; margin: ' + px(-6) + ' 0 0 ' + px(-6) + '; box-sizing: border-box;',
    '  background: #fff; border: ' + px(2) + ' solid #2F6B5E; border-radius: 50%; touch-action: none; }',
    '.fe-h::before { content: ""; position: absolute; inset: ' + px(-8) + '; }',
    '.fe-h[data-h=n], .fe-h[data-h=s] { cursor: ns-resize; } .fe-h[data-h=e], .fe-h[data-h=w] { cursor: ew-resize; }',
    '.fe-h[data-h=nw], .fe-h[data-h=se] { cursor: nwse-resize; } .fe-h[data-h=ne], .fe-h[data-h=sw] { cursor: nesw-resize; }',
    '.fe-bar, .fe-menu, .fe-prow { font: 700 ' + px(13) + '/1.2 Nunito, system-ui, sans-serif; color: #2E2B28; }',
    '.fe-bar { position: absolute; display: flex; flex-wrap: wrap; align-items: center; gap: ' + px(2) + '; background: #fff;',
    '  border-radius: ' + px(10) + '; box-shadow: 0 2px 10px rgba(0,0,0,.25); padding: ' + px(4) + '; z-index: 2; width: max-content; max-width: ' + px(340) + '; }',
    '.fe-bar button, .fe-prow button, .fe-menu button, .fe-add { font: inherit; color: inherit; background: none; border: 0; cursor: pointer;',
    '  padding: ' + px(5) + ' ' + px(8) + '; border-radius: ' + px(7) + '; min-height: ' + px(30) + '; }',
    '.fe-bar button:hover, .fe-prow button:hover, .fe-menu button:hover { background: #E8F0EC; }',
    '.fe-bar button[aria-pressed=true] { background: #2F6B5E; color: #fff; }',
    '.fe-bar button:disabled, .fe-prow button:disabled { opacity: .45; cursor: default; background: none; }',
    '.fe-bar .fe-sep { width: 1px; align-self: stretch; background: #E2DBCF; margin: 0 ' + px(2) + '; }',
    '.fe-bar .fe-del { color: #9B2C2C; }',
    '.fe-bar input[type=range] { width: ' + px(110) + '; }',
    '.fe-bar input[type=color], .fe-prow input[type=color] { width: ' + px(28) + '; height: ' + px(24) + '; padding: 0; border: 0; background: none; cursor: pointer; }',
    '.fe-bar label { display: inline-flex; align-items: center; gap: ' + px(3) + '; padding: 0 ' + px(4) + '; }',
    '.fe-size { display: grid; grid-template-columns: repeat(4, auto); gap: ' + px(4) + '; padding: ' + px(4) + '; flex-basis: 100%; }',
    '.fe-size label { flex-direction: column; align-items: flex-start; font-size: ' + px(11) + '; }',
    '.fe-size input { width: ' + px(62) + '; font: 600 ' + px(13) + ' system-ui, sans-serif; padding: ' + px(3) + '; border: 1px solid #CFC6B8; border-radius: ' + px(5) + '; }',
    '.fe-prow { display: flex; flex-wrap: wrap; align-items: center; gap: ' + px(2) + '; justify-content: flex-end; position: relative; }',
    '.fe-prow .fe-pname { margin-right: auto; color: #6B645A; padding-left: ' + px(2) + '; }',
    '.fe-menu { position: absolute; right: 0; top: 100%; z-index: 950; background: #fff; border-radius: ' + px(10) + ';',
    '  box-shadow: 0 2px 12px rgba(0,0,0,.25); padding: ' + px(4) + '; display: flex; flex-direction: column; min-width: ' + px(200) + '; }',
    '.fe-menu button { text-align: left; display: flex; align-items: center; gap: ' + px(8) + '; }',
    '.fe-menu svg { width: ' + px(34) + '; height: ' + px(34) + '; flex: none; }',
    '.fe-add { font: 700 ' + px(13) + '/1.2 Nunito, system-ui, sans-serif; align-self: center; color: #2F6B5E; border: ' + px(1.5) + ' dashed #2F6B5E !important; background: #fff !important; }',
    '.fe-guide { position: absolute; background: #E07B39; pointer-events: none !important; z-index: 3; }',
    '.fe-tip { position: absolute; left: 0; top: 100%; margin-top: ' + px(4) + '; font: 600 ' + px(12) + '/1.3 system-ui, sans-serif;',
    '  background: #2E2B28; color: #fff; padding: ' + px(3) + ' ' + px(8) + '; border-radius: ' + px(5) + '; white-space: nowrap; }'
  ].join('\n');

  var HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  var SNAP_MM = 2;
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  var half = function (v) { return Math.round(v * 2) / 2; };
  var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var rid = function (p) { return p + Math.random().toString(36).slice(2, 8); };

  // frames.py crop_box: where a picture of iw x ih px lies in a frame of w x h mm.
  function cropBox(w, h, iw, ih, fit, c) {
    c = c || {};
    if (fit === 'contain') { var s0 = Math.min(w / iw, h / ih); return [(w - iw * s0) / 2, (h - ih * s0) / 2, iw * s0, ih * s0]; }
    var zoom = Math.min(4, Math.max(1, +(c.zoom || 1))), s = Math.max(w / iw, h / ih) * zoom, pw = iw * s, ph = ih * s;
    var cx = c.cx == null ? 0.5 : +c.cx, cy = c.cy == null ? 0.5 : +c.cy;
    return [Math.min(Math.max(w / 2 - cx * pw, w - pw), 0), Math.min(Math.max(h / 2 - cy * ph, h - ph), 0), pw, ph];
  }

  // Every word the editor shows. A host passes its own as o.words (any subset; English for the rest).
  // {n} and {lang} are filled in. FrameEditor.words lists the keys with their English.
  var WORDS = {
    addPage: '+ Add page', pictureFrame: 'Picture frame', emptyPictureFrame: 'Empty picture frame: add a picture',
    textBox: 'Text box', zoom: 'Zoom', dragPicture: 'Drag the picture to place it', done: 'Done',
    addPicture: 'Add a picture', changePicture: 'Change picture', crop: 'Crop',
    fill: 'Fill', fit: 'Fit', fillFrame: 'Fill the frame', showWhole: 'Show the whole picture',
    useBookPicture: "Use the book's picture", title: 'Title', text: 'Text', titleOrText: 'Title or text size',
    alignLeft: 'Left', alignCentre: 'Centre', alignRight: 'Right', colour: 'Colour', textColour: 'Text colour',
    useStoryWords: "Use the story's words", size: 'Size…', delete: 'Delete',
    left: 'Left', top: 'Top', width: 'Width', height: 'Height', inMm: '{what} (mm)',
    frontCover: 'Front cover', backCover: 'Back cover', spreadPage: 'Spread {n}’s picture and words', yourPage: 'Your page',
    design: 'Design', addPictureFrame: '+ Picture', addTextBox: '+ Text', background: 'Background',
    backgroundColour: 'Background colour', moreForPage: 'More for this page',
    maxPictures: 'A page holds at most {n} picture frames', maxTexts: 'A page holds at most {n} text boxes',
    duplicate: 'Duplicate', moveUp: 'Move up', moveDown: 'Move down',
    firstInside: 'It is the first inside page', lastInside: 'It is the last inside page',
    everyPage: 'Use this arrangement on every inside page', deletePage: 'Delete page',
    typeWords: 'Type the {lang} words', langWords: '{lang} words',
    textMax: 'A text box takes {n} characters per language', jpegPng: 'A picture is a JPEG or a PNG',
    smallPicture: 'Small picture: may print soft'
  };

  function Ed(root, o) {
    this.root = root; this.o = o; this.m = o.model;
    this.words = Object.assign({}, WORDS, o.words || {});
    this.W = this.m.page.w; this.H = this.m.page.h;
    this.pages = clone(this.m.pages); this.hidden = clone(this.m.hidden_spreads || []);
    this.pics = clone(this.m.pictures || {});
    this.hist = o.history || { past: [], future: [] };
    this.sel = null; this.mode = ''; this.typed = false;
    this.on = {};
    this._setup();
  }
  var P = Ed.prototype;

  P._setup = function () {
    var self = this, r = this.root;
    if (!r.getElementById || !r.getElementById('fe-css')) {
      var st = document.createElement('style'); st.id = 'fe-css'; st.textContent = CSS;
      (r.firstChild ? r.insertBefore(st, r.firstChild) : r.appendChild(st));
    }
    r.querySelectorAll('.pg.frames').forEach(function (pg) {
      var id = pg.dataset.page, page = self.page(id);
      if (!page) return;
      var wrap = document.createElement('div'); wrap.className = 'fe-wrap'; wrap.dataset.page = id;
      var box = document.createElement('div'); box.className = 'fe-pgbox';
      var ov = document.createElement('div'); ov.className = 'fe-ov';
      pg.parentNode.insertBefore(wrap, pg);
      wrap.appendChild(self._prow(page));
      wrap.appendChild(box); box.appendChild(pg); box.appendChild(ov);
      if (page.role !== 'back') {
        var add = document.createElement('button'); add.className = 'fe-add'; add.dataset.fe = 'addpage';
        add.textContent = self.t('addPage'); wrap.appendChild(add);
      }
      pg.querySelectorAll('.fr').forEach(function (el) {
        el.tabIndex = 0;
        var f = self.frame(id, el.dataset.fr);
        el.setAttribute('role', 'button');
        el.setAttribute('aria-label', self.t(f && f.kind === 'photo' ? (el.classList.contains('empty') ? 'emptyPictureFrame' : 'pictureFrame') : 'textBox'));
        self._soft(id, el.dataset.fr);
      });
    });
    var L = function (t, fn, opt) { self.on[t] = fn.bind(self); r.addEventListener(t, self.on[t], opt); };
    L('pointerdown', this._down); L('click', this._click); L('keydown', this._key);
    L('input', this._input); L('change', this._changeEv); L('paste', this._paste);
    L('dragover', this._dragover); L('drop', this._drop); L('focusin', this._focus);
    this._outside = function (e) { if (!e.composedPath().some(function (n) { return n === self.root.host || n === self.root; })) self.select(null); };
    document.addEventListener('pointerdown', this._outside);
  };

  P.destroy = function () {
    var r = this.root, self = this;
    Object.keys(this.on).forEach(function (t) { r.removeEventListener(t, self.on[t]); });
    document.removeEventListener('pointerdown', this._outside);
    clearTimeout(this._tipT);
  };

  // ---------- the model ----------
  P.page = function (id) { return this.pages.find(function (p) { return p.id === id; }); };
  P.frame = function (pid, fid) { var p = this.page(pid); return p && p.frames.find(function (f) { return f.id === fid; }); };
  P.el = function (pid, fid) { return this.root.querySelector('.pg.frames[data-page="' + pid + '"] .fr[data-fr="' + fid + '"]'); };
  P.pgEl = function (pid) { return this.root.querySelector('.pg.frames[data-page="' + pid + '"]'); };
  P.ov = function (pid) { var w = this.root.querySelector('.fe-wrap[data-page="' + pid + '"]'); return w && w.querySelector('.fe-ov'); };
  P.ppm = function (pid) { var pg = this.pgEl(pid); return pg ? pg.getBoundingClientRect().width / this.W : 1; };
  P.state = function () { return { pages: this.pages, hidden_spreads: this.hidden }; };
  P.snapshot = function () {
    this.hist.past.push(JSON.stringify(this.state()));
    if (this.hist.past.length > 50) this.hist.past.shift();
    this.hist.future.length = 0;
  };
  P.changed = function (structural) { this.o.onChange(this.state(), !!structural); };
  P.canUndo = function () { return this.hist.past.length > 0; };
  P.canRedo = function () { return this.hist.future.length > 0; };
  P.undo = function () { this._step(this.hist.past, this.hist.future); };
  P.redo = function () { this._step(this.hist.future, this.hist.past); };
  P._step = function (from, to) {
    if (!from.length) return;
    to.push(JSON.stringify(this.state()));
    var s = JSON.parse(from.pop());
    this.pages = s.pages; this.hidden = s.hidden_spreads;
    this.changed(true);
  };
  P.count = function (page, kind) { return page.frames.filter(function (f) { return f.kind === kind; }).length; };
  // A word (t) or the same, safe inside HTML (h); vars fill {n}, {lang}, {what}.
  P.t = function (k, v) { var w = String(this.words[k] != null ? this.words[k] : WORDS[k]); return v ? w.replace(/\{(\w+)\}/g, function (m, x) { return x in v ? v[x] : m; }) : w; };
  P.h = function (k, v) { return esc(this.t(k, v)); };
  P.err = function (m) { if (this.o.onError) this.o.onError(m); };

  // frames.py clamp: the smallest size, a picture up to the bleed, a text box inside the margins.
  P.clamp = function (f) {
    var m = this.m.margin_mm, b = this.m.bleed_mm, mn = this.m.limits.min_mm, W = this.W, H = this.H;
    var box = f.kind === 'photo' ? [-b, -b, W + b, H + b] : [m, m, W - m, H - m];
    var w = Math.min(Math.max(half(f.w), mn), box[2] - box[0]), h = Math.min(Math.max(half(f.h), mn), box[3] - box[1]);
    f.w = half(w); f.h = half(h);
    f.x = half(Math.min(Math.max(half(f.x), box[0]), box[2] - f.w));
    f.y = half(Math.min(Math.max(half(f.y), box[1]), box[3] - f.h));
    return f;
  };
  // Snap one coordinate to the grid, or to a margin, the centre or an edge within SNAP_MM.
  P.snapLines = function (axis) {
    var L = axis === 'x' ? this.W : this.H, m = this.m.margin_mm;
    return [0, m, L / 2, L - m, L];
  };
  P.snap = function (v, axis, guides, edges) {
    var lines = this.snapLines(axis), best = null;
    (edges || [0]).forEach(function (off) {
      lines.forEach(function (l) {
        var d = Math.abs(v + off - l);
        if (d <= SNAP_MM && (!best || d < best.d)) best = { d: d, v: l - off, line: l };
      });
    });
    if (best) { guides.push([axis, best.line]); return best.v; }
    var gr = this.m.limits.grid_mm || 5;
    return Math.round(v / gr) * gr;
  };

  // ---------- drawing a frame's place ----------
  P.place = function (pid, fid) {
    var f = this.frame(pid, fid), el = this.el(pid, fid);
    if (!f || !el) return;
    el.style.left = f.x + 'mm'; el.style.top = f.y + 'mm'; el.style.width = f.w + 'mm'; el.style.height = f.h + 'mm';
    if (f.kind === 'photo') this.placeImg(pid, f, el);
    else if (g.FramesFit) g.FramesFit.one(el);
    this._soft(pid, fid);
    if (!(this.sel && this.sel.page === pid && this.sel.fr === fid)) return;
    // While a finger or the mouse drags, the handles move in place: a new handle under a
    // finger would lose the touch.
    if (this.drag) this.moveChrome(f); else this.chrome();
  };
  P.moveChrome = function (f) {
    var ov = this.ov(this.sel.page);
    if (!ov) return;
    ov.querySelectorAll('.fe-h').forEach(function (d) {
      var h = d.dataset.h;
      d.style.left = (f.x + (h.indexOf('w') >= 0 ? 0 : h.indexOf('e') >= 0 ? f.w : f.w / 2)) + 'mm';
      d.style.top = (f.y + (h.indexOf('n') >= 0 ? 0 : h.indexOf('s') >= 0 ? f.h : f.h / 2)) + 'mm';
    });
    var bar = ov.querySelector('.fe-bar');
    if (bar) bar.style.visibility = 'hidden';      // back in place when the drag ends
  };
  P.picSize = function (pid, f, el) {
    var img = el && el.querySelector('img');
    if (img && img.dataset.iw) return [+img.dataset.iw, +img.dataset.ih];
    var s = this.pics[pid + '/' + f.id];
    return s ? [s.w, s.h] : null;
  };
  P.placeImg = function (pid, f, el) {
    var img = el.querySelector('img'), sz = this.picSize(pid, f, el);
    if (!img || !sz) return;
    var b = cropBox(f.w, f.h, sz[0], sz[1], f.fit, f.crop);
    img.style.left = b[0] + 'mm'; img.style.top = b[1] + 'mm'; img.style.width = b[2] + 'mm'; img.style.height = b[3] + 'mm';
    el.classList.toggle('cover', f.fit !== 'contain'); el.classList.toggle('contain', f.fit === 'contain');
  };
  // A picture under 200 dpi at its printed size: "Small picture: may print soft" (her own photos only).
  P._soft = function (pid, fid) {
    var f = this.frame(pid, fid), el = this.el(pid, fid);
    if (!f || !el || f.kind !== 'photo') return;
    var sz = f.photo && this.pics[pid + '/' + fid], soft = false;
    if (sz) { var b = cropBox(f.w, f.h, sz.w, sz.h, f.fit, f.crop); soft = sz.w / (b[2] / 25.4) < 200; }
    el.classList.toggle('fe-soft', soft);
    if (soft) el.dataset.soft = this.t('smallPicture'); else delete el.dataset.soft;
  };

  // ---------- selection, handles and the frame's bar ----------
  P.select = function (s, keepMode) {
    if (this.mode === 'text' && !(s && this.sel && s.page === this.sel.page && s.fr === this.sel.fr)) this.endText();
    if (!keepMode) this.mode = '';
    this.sel = s; this.sizeOpen = false;
    this.root.querySelectorAll('.fr.fe-on').forEach(function (e) { e.classList.remove('fe-on'); });
    this.closeMenus();
    this.chrome();
  };
  P.clearChrome = function () {
    this.root.querySelectorAll('.fe-h, .fe-bar, .fe-guide').forEach(function (e) { e.remove(); });
  };
  P.chrome = function () {
    this.clearChrome();
    var s = this.sel;
    if (!s) return;
    var f = this.frame(s.page, s.fr), el = this.el(s.page, s.fr), ov = this.ov(s.page);
    if (!f || !el || !ov) { this.sel = null; return; }
    el.classList.add('fe-on');
    var self = this, ppm = this.ppm(s.page), small = Math.min(f.w, f.h) * ppm < 60;
    if (this.mode !== 'crop' && this.mode !== 'text') {
      HANDLES.forEach(function (h) {
        if (small && h.length === 1) return;
        var d = document.createElement('div'); d.className = 'fe-h'; d.dataset.h = h;
        d.style.left = (f.x + (h.indexOf('w') >= 0 ? 0 : h.indexOf('e') >= 0 ? f.w : f.w / 2)) + 'mm';
        d.style.top = (f.y + (h.indexOf('n') >= 0 ? 0 : h.indexOf('s') >= 0 ? f.h : f.h / 2)) + 'mm';
        ov.appendChild(d);
      });
    }
    var bar = document.createElement('div'); bar.className = 'fe-bar'; bar.setAttribute('role', 'toolbar');
    bar.setAttribute('aria-label', this.t(f.kind === 'photo' ? 'pictureFrame' : 'textBox'));
    bar.innerHTML = this.barHtml(f);
    ov.appendChild(bar);
    // Above the frame; below it when there is no room; inside the page at worst. A finger's gap
    // (24 px) from the frame's edge, so a touch on a corner handle never lands on the bar.
    bar.style.left = Math.max(0, Math.min(f.x, this.W - bar.getBoundingClientRect().width / ppm)) + 'mm';
    var bh = bar.getBoundingClientRect().height / ppm, gap = 24 / ppm;
    bar.style.top = (f.y - bh - gap >= -6 ? f.y - bh - gap : f.y + f.h + gap + bh <= this.H + 40 ? f.y + f.h + gap
      : f.y + f.h / 2 - bh / 2) + 'mm';
  };
  P.barHtml = function (f) {
    var self = this, h = function (k, v) { return self.h(k, v); };
    var B = function (act, label, more) { return '<button type="button" data-fe="' + act + '"' + (more || '') + '>' + label + '</button>'; };
    var sep = '<span class="fe-sep"></span>', out = '';
    if (this.mode === 'crop') {
      return '<label>' + h('zoom') + ' <input type="range" min="1" max="4" step="0.05" data-fe="zoom" value="' + ((f.crop || {}).zoom || 1) + '" aria-label="' + h('zoom') + '"></label>'
        + '<span class="tiny">' + h('dragPicture') + '</span>' + B('cropdone', h('done'));
    }
    if (f.kind === 'photo') {
      var has = !!(f.photo || f.art), pic = !!this.el(this.sel.page, f.id).querySelector('img');
      out += B('pick', h(pic ? 'changePicture' : 'addPicture'));
      if (pic) out += B('crop', h('crop')) + B('fit', h(f.fit === 'contain' ? 'fill' : 'fit'), ' title="' + h(f.fit === 'contain' ? 'fillFrame' : 'showWhole') + '"');
      if (f.photo && f.art) out += B('bookpic', h('useBookPicture'));
    } else {
      out += B('style', h(f.style === 'title' ? 'title' : 'text'), ' title="' + h('titleOrText') + '"')
        + B('al-left', '⟸', ' aria-label="' + h('alignLeft') + '" aria-pressed="' + (f.align === 'left') + '"')
        + B('al-center', '≡', ' aria-label="' + h('alignCentre') + '" aria-pressed="' + (f.align === 'center') + '"')
        + B('al-right', '⟹', ' aria-label="' + h('alignRight') + '" aria-pressed="' + (f.align === 'right') + '"')
        + '<label title="' + h('colour') + '"><input type="color" data-fe="colour" aria-label="' + h('textColour') + '" value="' + esc(f.colour || '#3A3530') + '"></label>';
      if (f.from && f.text && Object.keys(f.text).length) out += B('storywords', h('useStoryWords'));
    }
    out += sep + B('size', h('size'), ' aria-expanded="' + !!this.sizeOpen + '"') + B('del', h('delete'), ' class="fe-del"');
    if (this.sizeOpen) {
      var N = function (k, l) { return '<label>' + h('inMm', { what: self.t(l) }) + '<input type="number" step="0.5" data-fe="num" data-k="' + k + '" value="' + f[k] + '"></label>'; };
      out += '<div class="fe-size">' + N('x', 'left') + N('y', 'top') + N('w', 'width') + N('h', 'height') + '</div>';
    }
    return out;
  };

  // ---------- the page's row ----------
  P._prow = function (page) {
    var row = document.createElement('div'); row.className = 'fe-prow'; row.dataset.page = page.id;
    var name = page.role === 'cover' ? this.t('frontCover') : page.role === 'back' ? this.t('backCover') : page.spread != null ? this.t('spreadPage', { n: page.spread }) : this.t('yourPage');
    var lim = this.m.limits, pf = this.count(page, 'photo') >= lim.photo, tf = this.count(page, 'text') >= lim.text;
    row.innerHTML = '<span class="fe-pname">' + esc(name) + '</span>'
      + '<button type="button" data-fe="design" aria-haspopup="menu">' + this.h('design') + ' ▾</button>'
      + '<button type="button" data-fe="addphoto"' + (pf ? ' disabled title="' + this.h('maxPictures', { n: lim.photo }) + '"' : '') + '>' + this.h('addPictureFrame') + '</button>'
      + '<button type="button" data-fe="addtext"' + (tf ? ' disabled title="' + this.h('maxTexts', { n: lim.text }) + '"' : '') + '>' + this.h('addTextBox') + '</button>'
      + '<label title="' + this.h('backgroundColour') + '" style="display:inline-flex;align-items:center;gap:4px;padding:0 6px">' + this.h('background') + ' <input type="color" data-fe="bg" aria-label="' + this.h('backgroundColour') + '" value="' + esc(page.background || '#ffffff') + '"></label>'
      + (page.role === 'inside' ? '<button type="button" data-fe="more" aria-haspopup="menu" aria-label="' + this.h('moreForPage') + '">⋯</button>' : '');
    return row;
  };
  P.closeMenus = function () { this.root.querySelectorAll('.fe-menu').forEach(function (e) { e.remove(); }); };
  P.designThumb = function (d) {
    var s = '<svg viewBox="0 0 34 34" aria-hidden="true"><rect x="1" y="1" width="32" height="32" rx="2" fill="#FFFDF8" stroke="#CFC6B8"/>';
    d.frames.forEach(function (f) {
      s += '<rect x="' + (1 + f.x * 32) + '" y="' + (1 + f.y * 32) + '" width="' + (f.w * 32) + '" height="' + (f.h * 32) + '" rx="1" fill="' + (f.kind === 'photo' ? '#B9CDB1' : '#E9E2D6') + '" stroke="' + (f.kind === 'photo' ? '#2F6B5E' : '#9C948A') + '" stroke-width=".6"/>';
    });
    return s + '</svg>';
  };
  P.menu = function (anchor, items) {
    this.closeMenus();
    var m = document.createElement('div'); m.className = 'fe-menu'; m.setAttribute('role', 'menu');
    m.innerHTML = items.map(function (x) { return '<button type="button" role="menuitem" data-fe="' + x[0] + '"' + (x[2] ? ' data-arg="' + esc(x[2]) + '"' : '') + (x[3] ? ' disabled title="' + esc(x[3]) + '"' : '') + '>' + x[1] + '</button>'; }).join('');
    anchor.parentNode.appendChild(m);
    var b = m.querySelector('button:not([disabled])'); if (b) b.focus();
  };

  // ---------- pointer: select, move, resize, crop ----------
  P._down = function (e) {
    if (e.button > 0) return;
    var t = e.composedPath()[0], h = t.closest && t.closest('.fe-h'), fr = t.closest && t.closest('.pg.frames .fr');
    if (t.closest && (t.closest('.fe-bar') || t.closest('.fe-menu') || t.closest('.fe-prow'))) return;
    if (!h && !fr) { if (!(t.closest && t.closest('.fe-menu'))) { this.select(null); } return; }
    if (fr && this.mode === 'text' && fr.classList.contains('fe-typing')) return;   // the cursor in the words
    var pid = (fr || h).closest('.fe-wrap').dataset.page, fid = fr ? fr.dataset.fr : this.sel.fr;
    var f = this.frame(pid, fid);
    if (!f) return;
    var was = this.sel && this.sel.page === pid && this.sel.fr === fid;
    if (!was) this.select({ page: pid, fr: fid });
    this.drag = { pid: pid, fid: fid, h: h ? h.dataset.h : '', sx: e.clientX, sy: e.clientY, o: clone(f), moved: false,
      was: was, crop: this.mode === 'crop', ppm: this.ppm(pid), pointer: e.pointerId };
    var self = this;
    this._mv = function (ev) { self._move(ev); };
    this._up = function (ev) { self._release(ev); };
    window.addEventListener('pointermove', this._mv);
    window.addEventListener('pointerup', this._up);
    window.addEventListener('pointercancel', this._up);
    if (this.o.dragging) this.o.dragging(true);
    var el = this.el(pid, fid);
    if (el) { el.style.touchAction = 'none'; if (this.root.activeElement !== el) el.focus({ preventScroll: true }); }
    e.preventDefault();
  };
  P._move = function (e) {
    var d = this.drag;
    if (!d || e.pointerId !== d.pointer) return;
    var dx = (e.clientX - d.sx) / d.ppm, dy = (e.clientY - d.sy) / d.ppm;
    if (!d.moved && Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) < 4) return;
    if (!d.moved) { d.moved = true; this.snapshot(); }
    var f = this.frame(d.pid, d.fid), o = d.o, guides = [];
    if (d.crop) {
      var sz = this.picSize(d.pid, f, this.el(d.pid, d.fid));
      if (!sz) return;
      var b = cropBox(o.w, o.h, sz[0], sz[1], 'cover', o.crop);
      f.crop = { cx: Math.min(1, Math.max(0, o.crop.cx - dx / b[2])), cy: Math.min(1, Math.max(0, o.crop.cy - dy / b[3])), zoom: o.crop.zoom };
      this.placeImg(d.pid, f, this.el(d.pid, d.fid));
      return;
    }
    if (!d.h) {
      f.x = this.snap(o.x + dx, 'x', guides, [0, o.w / 2, o.w]);
      f.y = this.snap(o.y + dy, 'y', guides, [0, o.h / 2, o.h]);
      f.w = o.w; f.h = o.h;
    } else {
      var x0 = o.x, y0 = o.y, x1 = o.x + o.w, y1 = o.y + o.h, mn = this.m.limits.min_mm;
      if (d.h.indexOf('w') >= 0) x0 = Math.min(this.snap(o.x + dx, 'x', guides), x1 - mn);
      if (d.h.indexOf('e') >= 0) x1 = Math.max(this.snap(x1 + dx, 'x', guides), x0 + mn);
      if (d.h.indexOf('n') >= 0) y0 = Math.min(this.snap(o.y + dy, 'y', guides), y1 - mn);
      if (d.h.indexOf('s') >= 0) y1 = Math.max(this.snap(y1 + dy, 'y', guides), y0 + mn);
      f.x = x0; f.y = y0; f.w = x1 - x0; f.h = y1 - y0;
    }
    this.clamp(f);
    this.place(d.pid, d.fid);
    this.guides(d.pid, guides);
  };
  P.guides = function (pid, gs) {
    var ov = this.ov(pid);
    if (!ov) return;
    ov.querySelectorAll('.fe-guide').forEach(function (e) { e.remove(); });
    gs.forEach(function (gd) {
      var e = document.createElement('div'); e.className = 'fe-guide';
      if (gd[0] === 'x') { e.style.left = gd[1] + 'mm'; e.style.top = '0'; e.style.bottom = '0'; e.style.width = px(1.5); }
      else { e.style.top = gd[1] + 'mm'; e.style.left = '0'; e.style.right = '0'; e.style.height = px(1.5); }
      ov.appendChild(e);
    });
  };
  P._release = function (e) {
    var d = this.drag;
    window.removeEventListener('pointermove', this._mv);
    window.removeEventListener('pointerup', this._up);
    window.removeEventListener('pointercancel', this._up);
    this.drag = null;
    if (this.o.dragging) this.o.dragging(false);
    if (!d) return;
    var el = this.el(d.pid, d.fid); if (el) el.style.touchAction = '';
    this.guides(d.pid, []);
    if (d.moved) { this.chrome(); return this.changed(false); }
    if (d.h || d.crop) return;
    var f = this.frame(d.pid, d.fid);
    // A click: an empty picture frame opens the file picker at once; a selected text box takes the cursor.
    if (f.kind === 'photo' && el && el.classList.contains('empty')) return this.pickPhoto(d.pid, d.fid);
    if (f.kind === 'text' && d.was) this.startText(d.pid, d.fid, e);
  };
  P._click = function (e) {
    var t = e.composedPath()[0], b = t.closest && t.closest('[data-fe]');
    if (!b || b.disabled || b.tagName === 'INPUT') return;
    var a = b.dataset.fe, wrap = b.closest('.fe-wrap'), pid = wrap && wrap.dataset.page, s = this.sel;
    var f = s && this.frame(s.page, s.fr), self = this;
    switch (a) {
      case 'pick': return this.pickPhoto(s.page, s.fr);
      case 'crop': this.mode = 'crop'; if (!f.crop) f.crop = { cx: .5, cy: .5, zoom: 1 }; if (f.fit === 'contain') { this.snapshot(); f.fit = 'cover'; this.placeImg(s.page, f, this.el(s.page, s.fr)); this.changed(false); } return this.chrome();
      case 'cropdone': this.mode = ''; return this.chrome();
      case 'fit': this.snapshot(); f.fit = f.fit === 'contain' ? 'cover' : 'contain'; this.place(s.page, s.fr); return this.changed(false);
      case 'bookpic': this.snapshot(); f.photo = ''; return this.changed(true);
      case 'storywords': this.snapshot(); f.text = {}; return this.changed(true);
      case 'style': this.snapshot(); f.style = f.style === 'title' ? 'body' : 'title'; return this.changed(true);
      case 'al-left': case 'al-center': case 'al-right':
        this.snapshot(); f.align = a.slice(3); this.el(s.page, s.fr).style.textAlign = f.align; this.chrome(); return this.changed(false);
      case 'size': this.sizeOpen = !this.sizeOpen; this.chrome(); { var n = this.root.querySelector('.fe-size input'); if (n) n.focus(); } return;
      case 'del': return this.removeFrame(s.page, s.fr);
      case 'design': return this.menu(b, this.m.designs.filter(function (d) { return d.role === self.page(pid).role; })
        .map(function (d) { return ['usedesign', self.designThumb(d) + esc(d.name), d.id]; }));
      case 'usedesign': return this.useDesign(pid, b.dataset.arg);
      case 'addphoto': case 'addtext': return this.addFrame(pid, a === 'addphoto' ? 'photo' : 'text');
      case 'more': {
        var ins = this.pages.filter(function (p) { return p.role === 'inside'; }), i = ins.findIndex(function (p) { return p.id === pid; });
        return this.menu(b, [['dup', this.h('duplicate')], ['up', this.h('moveUp'), '', i <= 0 ? this.t('firstInside') : ''],
          ['down', this.h('moveDown'), '', i >= ins.length - 1 ? this.t('lastInside') : ''],
          ['every', this.h('everyPage')], ['delpage', this.h('deletePage')]]);
      }
      case 'dup': return this.dupPage(pid);
      case 'up': case 'down': return this.movePage(pid, a === 'up' ? -1 : 1);
      case 'every': return this.everyPage(pid);
      case 'delpage': return this.deletePage(pid);
      case 'addpage': {
        var ds = this.m.designs.filter(function (d) { return d.role === 'inside'; });
        return this.menu(b, ds.map(function (d) { return ['newpage', self.designThumb(d) + esc(d.name), d.id]; }));
      }
      case 'newpage': return this.addPage(pid, b.dataset.arg);
    }
  };
  P._changeEv = function (e) {
    var t = e.composedPath()[0], a = t.dataset && t.dataset.fe;
    if (!a) return;
    var s = this.sel, f = s && this.frame(s.page, s.fr);
    if (a === 'bg') {
      var pid = t.closest('.fe-wrap').dataset.page, p = this.page(pid);
      this.snapshot(); p.background = t.value; this.pgEl(pid).style.background = t.value; return this.changed(false);
    }
    if (a === 'colour' && f) { this.snapshot(); f.colour = t.value.toUpperCase(); this.el(s.page, s.fr).style.color = t.value; return this.changed(false); }
    if (a === 'zoom' && f) { this.snapshot(); f.crop = Object.assign({ cx: .5, cy: .5 }, f.crop, { zoom: +t.value }); this.place(s.page, s.fr); return this.changed(false); }
    if (a === 'num' && f) {
      var v = parseFloat(t.value);
      if (isNaN(v)) return;
      this.snapshot(); f[t.dataset.k] = v; this.clamp(f); this.place(s.page, s.fr); this.changed(false);
      this.sizeOpen = true; this.chrome();
    }
  };
  P._focus = function (e) {
    var t = e.composedPath()[0];
    if (!t.classList || !t.classList.contains('fr') || this.drag) return;
    var pid = t.closest('.fe-wrap').dataset.page;
    if (!this.sel || this.sel.page !== pid || this.sel.fr !== t.dataset.fr) this.select({ page: pid, fr: t.dataset.fr });
  };

  // ---------- keyboard ----------
  P._key = function (e) {
    var t = e.composedPath()[0];
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z') && this.mode !== 'text' && t.tagName !== 'INPUT') {
      if (e.shiftKey) this.redo(); else this.undo();
      e.preventDefault(); return;
    }
    if (e.key === 'Escape') {
      if (this.root.querySelector('.fe-menu')) { this.closeMenus(); return; }
      if (this.mode === 'text') { var s0 = this.sel; this.endText(); this.mode = ''; this.chrome(); var el0 = s0 && this.el(s0.page, s0.fr); if (el0) el0.focus(); e.preventDefault(); return; }
      if (this.mode === 'crop') { this.mode = ''; this.chrome(); return; }
      if (this.sel) { this.select(null); e.preventDefault(); }
      return;
    }
    if (this.mode === 'text' || !this.sel || (t.tagName === 'INPUT') || !(t.classList && t.classList.contains('fr'))) {
      if (this.sel && this.mode !== 'text' && t.classList && t.classList.contains('fr') && e.key === 'Enter') { this.startText(this.sel.page, this.sel.fr); e.preventDefault(); }
      return;
    }
    var s = this.sel, f = this.frame(s.page, s.fr), st = e.shiftKey ? 5 : 1;
    var mv = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
    if (mv) {
      this.snapshot();
      if (e.altKey) { f.w += mv[0]; f.h += mv[1]; } else { f.x += mv[0]; f.y += mv[1]; }
      this.clamp(f); this.place(s.page, s.fr); this.changed(false); e.preventDefault(); return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') { this.removeFrame(s.page, s.fr); e.preventDefault(); return; }
    if (e.key === 'Enter' && f.kind === 'photo') { this.pickPhoto(s.page, s.fr); e.preventDefault(); return; }
    if (f.kind === 'text' && e.key.length === 1 && !e.ctrlKey && !e.metaKey) this.startText(s.page, s.fr);
  };

  // ---------- words ----------
  P.startText = function (pid, fid, ev) {
    var f = this.frame(pid, fid), el = this.el(pid, fid), self = this;
    if (!f || !el || f.kind !== 'text') return;
    this.select({ page: pid, fr: fid }, true);
    this.mode = 'text'; this.typed = false;
    el.classList.add('fe-typing');
    var fit = el.querySelector('.fit') || el.appendChild(Object.assign(document.createElement('div'), { className: 'fit' }));
    var tmpl = el.querySelector('.lg') || this.root.querySelector('.pg.frames .fr.text .lg');
    var style = tmpl ? tmpl.getAttribute('style') : '';
    var rows = this.o.langs.map(function (l) {
      var cur = fit.querySelector('.lg[lang="' + l.code + '"]'), sameScript = self.root.querySelector('.lg[lang="' + l.code + '"]');
      var txt = f.text && l.code in f.text ? f.text[l.code] : cur ? Array.prototype.map.call(cur.querySelectorAll('p'), function (p) { return p.textContent; }).join('\n') : '';
      var cls = (cur || sameScript) ? (cur || sameScript).className : 'lg';
      return '<div class="' + esc(cls) + '" lang="' + l.code + '" style="' + esc((cur && cur.getAttribute('style')) || style || '') + '" contenteditable="true" spellcheck="true" data-ph="' + self.h('typeWords', { lang: l.label }) + '" aria-label="' + self.h('langWords', { lang: l.label }) + '">' + esc(txt) + '</div>';
    });
    fit.innerHTML = rows.join('');
    this.chrome();
    var first = fit.querySelector('[contenteditable]');
    if (first) {
      first.focus();
      try {
        var r = document.createRange(), node = ev && ev.composedPath ? ev.composedPath()[0] : null, tgt = node && node.closest && node.closest('[contenteditable]');
        r.selectNodeContents(tgt || first); r.collapse(false);
        var sel = (this.root.getSelection ? this.root.getSelection() : window.getSelection()); sel.removeAllRanges(); sel.addRange(r);
        if (tgt) tgt.focus();
      } catch (x) { /* the caret stays at the start */ }
    }
  };
  P.endText = function () {
    var s = this.sel, el = s && this.el(s.page, s.fr);
    this.mode = '';
    if (!el) return;
    el.classList.remove('fe-typing');
    el.querySelectorAll('[contenteditable]').forEach(function (e) { e.removeAttribute('contenteditable'); if (!e.textContent) e.remove(); });
    if (g.FramesFit) g.FramesFit.one(el);
  };
  P._input = function (e) {
    var t = e.composedPath()[0];
    if (!t.isContentEditable || !this.sel) return;
    var f = this.frame(this.sel.page, this.sel.fr), el = this.el(this.sel.page, this.sel.fr);
    if (!f) return;
    if (!this.typed) { this.snapshot(); this.typed = true; }
    var v = t.innerText.replace(/\r\n/g, '\n').replace(/\n$/, ''), max = this.m.text_max || 4000;
    if (v.length > max) { v = v.slice(0, max); t.textContent = v; this.err(this.t('textMax', { n: max.toLocaleString() })); }
    f.text = Object.assign({}, f.text); f.text[t.getAttribute('lang')] = v;
    el.classList.toggle('blank', !el.textContent.trim());
    if (g.FramesFit) g.FramesFit.one(el);
    this.changed(false);
  };
  P._paste = function (e) {
    var t = e.composedPath()[0], files = e.clipboardData && Array.prototype.filter.call(e.clipboardData.files || [], function (x) { return /^image\//.test(x.type); });
    if (files && files.length && this.sel) {
      var f = this.frame(this.sel.page, this.sel.fr);
      if (f && f.kind === 'photo') { e.preventDefault(); return this.fill(this.sel.page, this.sel.fr, files[0]); }
    }
    if (t.isContentEditable) {        // a paste is plain text
      e.preventDefault();
      document.execCommand('insertText', false, (e.clipboardData && e.clipboardData.getData('text/plain')) || '');
    }
  };

  // ---------- pictures ----------
  P.pickPhoto = function (pid, fid) {
    var inp = document.createElement('input'), self = this;
    inp.type = 'file'; inp.accept = 'image/jpeg,image/png';
    inp.onchange = function () { if (inp.files && inp.files[0]) self.fill(pid, fid, inp.files[0]); };
    inp.click();
  };
  P.fill = function (pid, fid, file) {
    var self = this;
    if (!/^image\/(jpeg|png)$/.test(file.type)) return this.err(this.t('jpegPng'));
    return Promise.resolve(this.o.uploadPhoto(file)).then(function (r) {
      if (!r) return;
      var f = self.frame(pid, fid);
      if (!f) return;
      self.snapshot();
      f.photo = r.photo; f.fit = f.fit || 'cover'; f.crop = { cx: .5, cy: .5, zoom: 1 };
      self.pics[pid + '/' + fid] = { w: r.w, h: r.h };
      self.changed(true);
    }, function (x) { self.err(x && x.message ? x.message : String(x)); });
  };
  P._dragover = function (e) {
    if (e.dataTransfer && Array.prototype.some.call(e.dataTransfer.types || [], function (t) { return t === 'Files'; })) e.preventDefault();
  };
  P._drop = function (e) {
    var files = Array.prototype.filter.call((e.dataTransfer && e.dataTransfer.files) || [], function (x) { return /^image\/(jpeg|png)$/.test(x.type); });
    if (!files.length) return;
    e.preventDefault();
    var t = e.composedPath()[0], fr = t.closest && t.closest('.pg.frames .fr'), pgEl = t.closest && t.closest('.pg.frames');
    if (!pgEl) return;
    var pid = pgEl.dataset.page;
    if (fr && this.frame(pid, fr.dataset.fr).kind === 'photo') return this.fill(pid, fr.dataset.fr, files[0]);
    var page = this.page(pid);
    if (this.count(page, 'photo') >= this.m.limits.photo) return this.err(this.t('maxPictures', { n: this.m.limits.photo }));
    var r = pgEl.getBoundingClientRect(), ppm = r.width / this.W, w = Math.round(this.W * 0.4), h = Math.round(this.H * 0.3);
    var f = this.newFrame(page, 'photo', (e.clientX - r.left) / ppm - w / 2, (e.clientY - r.top) / ppm - h / 2, w, h);
    var self = this;
    Promise.resolve(this.o.uploadPhoto(files[0])).then(function (res) {
      if (!res) return;
      self.snapshot();
      f.photo = res.photo; page.frames.push(f); self.pics[pid + '/' + f.id] = { w: res.w, h: res.h };
      self.changed(true);
    }, function (x) { self.err(x && x.message ? x.message : String(x)); });
  };

  // ---------- frames and pages (structural: saved, then the Preview is drawn again) ----------
  P.newFrame = function (page, kind, x, y, w, h) {
    var ids = page.frames.map(function (f) { return f.id; }), n = page.frames.length + 1;
    while (ids.indexOf('f' + n) >= 0) n++;
    var z = page.frames.reduce(function (a, f) { return Math.max(a, f.z || 0); }, -1) + 1;
    var f = { id: 'f' + n, kind: kind, x: x, y: y, w: w, h: h, z: z };
    if (kind === 'photo') Object.assign(f, { art: '', photo: '', fit: 'cover', crop: { cx: .5, cy: .5, zoom: 1 } });
    else Object.assign(f, { from: null, text: {}, style: 'body', align: 'center', colour: '' });
    return this.clamp(f);
  };
  P.addFrame = function (pid, kind) {
    var page = this.page(pid), lim = this.m.limits;
    if (this.count(page, kind) >= lim[kind]) return this.err(kind === 'photo' ? this.t('maxPictures', { n: lim.photo }) : this.t('maxTexts', { n: lim.text }));
    this.snapshot();
    var w = Math.round(this.W * (kind === 'photo' ? 0.5 : 0.6)), h = Math.round(this.H * (kind === 'photo' ? 0.4 : 0.2));
    var f = this.newFrame(page, kind, (this.W - w) / 2, (this.H - h) / 2, w, h);
    page.frames.push(f);
    this.after = { page: pid, fr: f.id };
    this.changed(true);
  };
  P.removeFrame = function (pid, fid) {
    var page = this.page(pid);
    this.snapshot();
    page.frames = page.frames.filter(function (f) { return f.id !== fid; });
    this.sel = null;
    this.changed(true);
  };
  // A design's frames on this page; her pictures and words move into the new frames in order.
  P.framesOf = function (d, old) {
    var W = this.W, H = this.H, self = this;
    var photos = old.filter(function (f) { return f.kind === 'photo'; }), texts = old.filter(function (f) { return f.kind === 'text'; });
    return d.frames.map(function (df, i) {
      var f = { id: 'f' + (i + 1), kind: df.kind, x: df.x * W, y: df.y * H, w: df.w * W, h: df.h * H, z: i }, src;
      if (df.kind === 'photo') {
        src = photos.shift();
        Object.assign(f, { art: src ? src.art : '', photo: src ? src.photo : '', fit: src ? src.fit : 'cover', crop: { cx: .5, cy: .5, zoom: 1 } });
      } else {
        src = texts.shift();
        Object.assign(f, { from: src ? src.from : null, text: src ? src.text : {}, style: df.style || 'body', align: df.align || 'center', colour: src ? src.colour : '' });
      }
      return self.clamp(f);
    });
  };
  P.design = function (did) { return this.m.designs.find(function (d) { return d.id === did; }); };
  P.useDesign = function (pid, did) {
    var page = this.page(pid), d = this.design(did);
    if (!d) return;
    this.snapshot(); page.design = did; page.frames = this.framesOf(d, page.frames); this.changed(true);
  };
  P.everyPage = function (pid) {
    var src = this.page(pid), W = this.W, H = this.H, self = this;
    var d = { frames: src.frames.slice().sort(function (a, b) { return (a.z || 0) - (b.z || 0); }).map(function (f) {
      return { kind: f.kind, x: f.x / W, y: f.y / H, w: f.w / W, h: f.h / H, style: f.style, align: f.align }; }) };
    this.snapshot();
    this.pages.forEach(function (p) { if (p.role === 'inside' && p.id !== pid) { p.design = src.design; p.frames = self.framesOf(d, p.frames); } });
    this.changed(true);
  };
  P.dupPage = function (pid) {
    var i = this.pages.findIndex(function (p) { return p.id === pid; }), c = clone(this.pages[i]);
    c.id = rid('pg-');
    this.snapshot(); this.pages.splice(i + 1, 0, c); this.changed(true);
  };
  P.movePage = function (pid, k) {
    var i = this.pages.findIndex(function (p) { return p.id === pid; }), j = i + k;
    if (j < 1 || j > this.pages.length - 2) return;
    this.snapshot();
    var t = this.pages[i]; this.pages[i] = this.pages[j]; this.pages[j] = t;
    this.changed(true);
  };
  P.deletePage = function (pid) {
    var page = this.page(pid);
    if (!page || page.role !== 'inside') return;
    this.snapshot();
    this.pages = this.pages.filter(function (p) { return p.id !== pid; });
    // A story spread whose page she deleted stays out (hidden_spreads).
    if (page.spread != null && !this.pages.some(function (p) { return p.spread === page.spread; }) && this.hidden.indexOf(page.spread) < 0) this.hidden.push(page.spread);
    this.sel = null;
    this.changed(true);
  };
  P.addPage = function (afterId, did) {
    var i = this.pages.findIndex(function (p) { return p.id === afterId; }), d = this.design(did);
    if (!d) return;
    var page = { id: rid('pg-'), role: 'inside', design: did, background: '', frames: this.framesOf(d, []) };
    this.snapshot(); this.pages.splice(Math.min(i + 1, this.pages.length - 1), 0, page); this.changed(true);
  };
  // After a reload: the frame just added is selected.
  P.reselect = function (s) {
    if (s && this.frame(s.page, s.fr)) {
      this.select(s);
      var el = this.el(s.page, s.fr); if (el) el.focus({ preventScroll: true });
    }
  };

  g.FrameEditor = {
    mount: function (root, o) { return new Ed(root, o); },
    words: clone(WORDS),
    cropBox: cropBox
  };
})(typeof window !== 'undefined' ? window : this);
