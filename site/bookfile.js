// Her own book as a book file (v0.18.0 B11, row …8173): `<Title>.book.zip` that carries its layout, so eBook Production
// can keep it as a layout of its own (docs/book-file-format.md §1, "A book that carries its layout"). Owner's OK 4 Dec.
// Additive to format 1: book.json `layout`, a `page` per story entry (the frames page exactly as the editor keeps it,
// eBooks' frames.py shape), and her photos under pictures/photos/. A reader that does not know them still has the words.
// Pure apart from crypto.subtle (browser; Node's webcrypto); tests: site/tests/bookfile.test.mjs.

import { zipStore } from './zip.js';
import { wordsFor, VERSION } from './frames-page.js';

export const TEMPLATE = 'own';   // eBooks' "Create new layout" template id (kit/template-own.json)

/** Canonical JSON: keys sorted, no spaces, non-ASCII as itself (= Python sort_keys, ensure_ascii=False). */
export const canon = v => Array.isArray(v) ? '[' + v.map(canon).join(',') + ']'
  : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}'
  : JSON.stringify(v);

/** "sha256:<hex>" of the story's number, title and text (book-file-format.md §The fingerprint). */
export async function fingerprint(story) {
  const data = new TextEncoder().encode(canon(story.map(s => ({ number: s.number, title: s.title, text: s.text }))));
  const c = globalThis.crypto?.subtle ? globalThis.crypto : (await import('node:crypto')).webcrypto;   // Node 18 has no global
  const h = new Uint8Array(await c.subtle.digest('SHA-256', data));
  return 'sha256:' + [...h].map(b => b.toString(16).padStart(2, '0')).join('');
}

const clone = v => JSON.parse(JSON.stringify(v));
const photoPath = name => `pictures/photos/${name}`;

/**
 * The story: one entry per page, in page order. `title` = the page's title text boxes, `text` = its other text boxes
 * (each joined by a blank line), for every language of the book, so a reader without layouts still has the words.
 * `page` = the page as the editor keeps it.
 */
export function storyOf(rec) {
  return rec.pages.map((p, i) => {
    const title = {}, text = {};
    for (const code of rec.languages) {
      const boxes = p.frames.filter(f => f.kind === 'text').sort((a, b) => (a.z ?? 0) - (b.z ?? 0));
      const words = pick => boxes.filter(pick).map(f => wordsFor(f, code, [], rec.title).filter(Boolean).join('\n\n'))
        .map(w => w.trim()).filter(Boolean).join('\n\n');
      title[code] = words(f => f.style === 'title');
      text[code] = words(f => f.style !== 'title');
    }
    return { number: i + 1, title, text, page: clone(p) };
  });
}

/**
 * book.json + story.json for her book. `names` = the photo files the zip carries (every photo its pages use).
 * `now` = an ISO time (the export time).
 */
export async function filesOf(rec, names, now) {
  const story = storyOf(rec);
  const photos = Object.fromEntries([...names].sort().map(n => [n, photoPath(n)]));
  const pictures = { photos };
  const front = rec.pages.find(p => p.role === 'cover')?.frames.filter(f => f.kind === 'photo' && f.photo && photos[f.photo])
    .sort((a, b) => (a.z ?? 0) - (b.z ?? 0))[0];
  if (front) pictures.covers = { front: photos[front.photo] };
  const book = {
    format: 'book-editor-book', formatVersion: 1, id: rec.id, bookVersion: 1,
    fingerprint: await fingerprint(story), exported: now,
    languages: [...rec.languages], titles: { ...rec.title }, scenes: story.length, pictures,
    layout: { template: TEMPLATE, templateVersion: VERSION, page: { width_mm: rec.page.w, height_mm: rec.page.h },
      theme: { title: '2B2B2B', body: '333333' } },
  };
  return { book, story };
}

export class BookFileError extends Error { constructor(code, name) { super(code); this.code = code; this.name_ = name; } }

/**
 * The whole file. `photo(name)` → Promise<Uint8Array | null> for each photo the pages use; a missing one stops the file
 * (BookFileError 'photo'), so the file never names a picture it does not carry.
 */
export async function bookZip(rec, photo, now = new Date().toISOString()) {
  const names = new Set(rec.pages.flatMap(p => p.frames.filter(f => f.kind === 'photo' && f.photo).map(f => f.photo)));
  const bytes = new Map();
  for (const n of names) {
    const b = await photo(n);
    if (!b || !b.length) throw new BookFileError('photo', n);
    bytes.set(n, b);
  }
  const { book, story } = await filesOf(rec, names, now);
  return zipStore([
    { path: 'book.json', bytes: JSON.stringify(book, null, 2) + '\n' },
    { path: 'story.json', bytes: JSON.stringify(story, null, 2) + '\n' },
    ...[...bytes].sort(([a], [b]) => a < b ? -1 : 1).map(([n, b]) => ({ path: photoPath(n), bytes: b })),
  ]);
}

/** `<Title>.book.zip`, the title in the book's first language. */
export const fileName = rec => `${(rec.title?.[rec.languages[0]] || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim() || 'book'}.book.zip`;
