/* Frames layouts (eBooks v2.48.0): a text box whose words are too long gets 5 % smaller at a
   time, down to 70 % (frames.py FIT_MIN, FIT_STEP). Past that the words are never cut: they
   show in full and the box gets the class "over" ("Too much text for this frame").
   The PDF build and the preview's measure pass (Chromium) and the editor load this same file.
   FramesFit.fit(root) -> [{page, fr, spread, lang: "", k, box_mm, need_mm}] for every text box. */
(function (g) {
  var MIN = 0.70, STEP = 0.05, MM = 25.4 / 96, SLACK = 0.5 / MM;
  function room(el) {
    var cs = getComputedStyle(el);
    return el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
  }
  function one(el) {
    var fit = el.querySelector('.fit'), k = 1;
    if (!fit) return null;
    el.classList.remove('over');
    el.style.setProperty('--k', '1');
    var box = room(el);
    while (fit.offsetHeight > box + SLACK && k > MIN + 1e-9) {
      k = Math.round((k - STEP) * 100) / 100;
      el.style.setProperty('--k', String(k));
    }
    var need = fit.offsetHeight;
    if (need > box + SLACK) el.classList.add('over');
    var pg = el.closest('.pg');
    return {page: pg ? pg.dataset.page : '', fr: el.dataset.fr, spread: pg ? +pg.dataset.spread : 0, lang: '',
            k: k, box_mm: Math.round(box * MM * 10) / 10, need_mm: Math.round(need * MM * 10) / 10};
  }
  function fit(root) {
    var out = [];
    (root || document).querySelectorAll('.pg.frames .fr.text').forEach(function (el) {
      var r = one(el);
      if (r) out.push(r);
    });
    return out;
  }
  g.FramesFit = {fit: fit, one: one, MIN: MIN, STEP: STEP};
})(typeof window !== 'undefined' ? window : this);
