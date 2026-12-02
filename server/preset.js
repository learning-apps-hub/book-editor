// What the admin sets up for one person, so a reader never sees a setup step (Owner 2026-12-02, audit v5 Q1):
//   preset = { ui?: 'en'|'zh'|…, books?: { <book id>: { story?: [language codes], layout?: 'a5'|'tv' } } }
// Kept on the person in system/people.json; the Library list gives each person only their own per-book part.
export const UI_LANGS = ['en', 'zh', 'pl', 'fr', 'de', 'es', 'ja', 'ko'];
export const LAYOUTS = ['a5', 'tv'];
const LANG_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/;
const MAX_BOOKS = 300, MAX_LANGS = 8;

/** A clean preset, or null when nothing is set. Unknown keys and bad values are dropped, never an error. */
export function cleanPreset(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null;
  const out = {};
  if (UI_LANGS.includes(x.ui)) out.ui = x.ui;
  const books = {};
  if (x.books && typeof x.books === 'object' && !Array.isArray(x.books)) {
    for (const [id, b] of Object.entries(x.books).slice(0, MAX_BOOKS)) {
      if (!ID_RE.test(id) || !b || typeof b !== 'object') continue;
      const one = {};
      const story = Array.isArray(b.story) ? [...new Set(b.story.filter(l => typeof l === 'string' && LANG_RE.test(l)))].slice(0, MAX_LANGS) : [];
      if (story.length) one.story = story;
      if (LAYOUTS.includes(b.layout)) one.layout = b.layout;
      if (Object.keys(one).length) books[id] = one;
    }
  }
  if (Object.keys(books).length) out.books = books;
  return Object.keys(out).length ? out : null;
}

/** This person's preset for one Library book, kept to the languages the book has. */
export function bookPreset(preset, entry) {
  const p = preset?.books?.[entry.id];
  if (!p) return {};
  const story = (p.story || []).filter(l => (entry.languages || []).includes(l));
  return { ...(story.length ? { story } : {}), ...(p.layout ? { layout: p.layout } : {}) };
}
