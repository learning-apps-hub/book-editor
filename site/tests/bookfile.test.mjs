// node site/tests/bookfile.test.mjs — her own book as a book file that carries its layout (site/bookfile.js, B11 …8173).
// Read back with unzip.js; checked against docs/book-file-format.md (format 1 + the additive layout fields), the
// Library's file rule (server/library.js PATH_RE) and the fingerprint as Python writes it.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import * as F from '../frames-page.js';
import * as Own from '../own.js';
import * as BF from '../bookfile.js';
import { readZip } from '../unzip.js';
import { PATH_RE } from '../../server/library.js';

let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; }, ok = (v, m) => { assert.ok(v, m); n++; };
const dec = new TextDecoder();
F.setBuiltIn(JSON.parse(await readFile(new URL('../kit/template-own.json', import.meta.url), 'utf8')));

// A made-up book: two languages, a photo on the cover and on page 2, words typed on page 2, page 3 left empty.
const rec = Own.newBook({ title: 'Pip and the Kite', languages: ['en', 'zh'], w: 210, h: 210 });
rec.title.zh = '皮普和风筝';
const photoOf = (p, i = 0) => p.frames.filter(f => f.kind === 'photo')[i];
const textOf = p => p.frames.filter(f => f.kind === 'text' && f.style !== 'title');
photoOf(rec.pages[0]).photo = 'p-cover1.jpg';
photoOf(rec.pages[1]).photo = 'p-kite22.jpg';
photoOf(rec.pages[1]).crop = { cx: 0.4, cy: 0.6, zoom: 1.5 };
textOf(rec.pages[1])[0].text = { en: 'Pip ran up the hill.\n\nThe kite flew.', zh: '皮普跑上山。' };
const JPEG = name => Uint8Array.from([0xff, 0xd8, 0xff, ...new TextEncoder().encode(name), 0xff, 0xd9]);
const store = new Map([['p-cover1.jpg', JPEG('cover')], ['p-kite22.jpg', JPEG('kite')], ['p-unused.jpg', JPEG('x')]]);
const NOW = '2026-12-04T01:00:00.000Z';

const zip = await BF.bookZip(rec, async name => store.get(name) || null, NOW);
const files = await readZip(new Blob([zip]));
const read = async p => dec.decode(await files.get(p)());
const book = JSON.parse(await read('book.json')), story = JSON.parse(await read('story.json'));

// What the zip holds: the two JSON files and only the photos the pages use.
eq([...files.keys()].sort(), ['book.json', 'pictures/photos/p-cover1.jpg', 'pictures/photos/p-kite22.jpg', 'story.json'], 'zip entries');
for (const p of files.keys()) ok(PATH_RE.test(p), `Library accepts ${p}`);
eq(await files.get('pictures/photos/p-kite22.jpg')(), store.get('p-kite22.jpg'), 'photo bytes unchanged');

// book.json: format 1, unchanged fields, plus layout.
eq([book.format, book.formatVersion, book.id, book.bookVersion, book.exported], ['book-editor-book', 1, rec.id, 1, NOW], 'book.json head');
eq(book.languages, ['en', 'zh'], 'languages'); eq(book.titles, { en: 'Pip and the Kite', zh: '皮普和风筝' }, 'titles');
eq(book.scenes, rec.pages.length, 'scenes = pages'); eq(story.length, rec.pages.length, 'one entry per page');
eq(book.pictures, { photos: { 'p-cover1.jpg': 'pictures/photos/p-cover1.jpg', 'p-kite22.jpg': 'pictures/photos/p-kite22.jpg' },
  covers: { front: 'pictures/photos/p-cover1.jpg' } }, 'pictures: photos + front cover');
eq(book.layout, { template: 'own', templateVersion: 1, page: { width_mm: 210, height_mm: 210 }, theme: { title: '2B2B2B', body: '333333' } }, 'layout');

// story.json: numbers 1..n, words in every language, the page exactly as the editor keeps it.
story.forEach((s, i) => {
  eq(s.number, i + 1, `entry ${i + 1} number`);
  for (const l of book.languages) for (const k of ['title', 'text']) ok(typeof s[k][l] === 'string', `entry ${i + 1} ${k}.${l}`);
  eq(s.page, rec.pages[i], `entry ${i + 1} page = the editor's page`);
});
eq(story[0].title, { en: 'Pip and the Kite', zh: '皮普和风筝' }, 'cover title = the book title');
eq(story[1].text, { en: 'Pip ran up the hill.\n\nThe kite flew.', zh: '皮普跑上山。' }, 'typed words');
eq(story[2].text, { en: '', zh: '' }, 'an empty page: empty strings, not missing keys');
eq(story[1].page.frames.find(f => f.photo === 'p-kite22.jpg').crop, { cx: 0.4, cy: 0.6, zoom: 1.5 }, 'crop kept');
for (const s of story) for (const f of s.page.frames) if (f.photo) ok(book.pictures.photos[f.photo], `photo ${f.photo} listed`);
ok(F.checkPages(story.map(s => s.page), F.spec({}), book.layout.page.width_mm, book.layout.page.height_mm), 'pages pass the frames rules');

// Fingerprint: the same as Node's hash of the canonical story, and as Python writes it.
const canon = BF.canon(story.map(s => ({ number: s.number, title: s.title, text: s.text })));
eq(book.fingerprint, 'sha256:' + createHash('sha256').update(canon, 'utf8').digest('hex'), 'fingerprint (Node)');
try {
  const py = execFileSync('python3', ['-c', `import json,sys,hashlib
s=json.load(sys.stdin);core=[{"number":x["number"],"title":x["title"],"text":x["text"]} for x in s]
print("sha256:"+hashlib.sha256(json.dumps(core,sort_keys=True,separators=(",",":"),ensure_ascii=False).encode()).hexdigest())`],
  { input: JSON.stringify(story) }).toString().trim();
  eq(book.fingerprint, py, 'fingerprint (Python, as the spec)');
} catch (e) { if (e.code !== 'ENOENT') throw e; }

// A photo the pages use but the device and account no longer have: no file, and it says which.
await assert.rejects(BF.bookZip(rec, async name => name === 'p-kite22.jpg' ? null : store.get(name)), e => e.code === 'photo' && e.name_ === 'p-kite22.jpg');
n++;
// No photos at all: no covers entry, an empty photos map.
const bare = Own.newBook({ title: 'Blank', languages: ['en'], w: 148, h: 210 });
const b2 = JSON.parse(dec.decode(await (await readZip(new Blob([await BF.bookZip(bare, async () => null, NOW)]))).get('book.json')()));
eq(b2.pictures, { photos: {} }, 'no photos: no cover'); eq(b2.layout.page, { width_mm: 148, height_mm: 210 }, 'A5 portrait page');

// File name: the title in the first language, without characters a file name can't hold.
eq(BF.fileName(rec), 'Pip and the Kite.book.zip', 'file name');
eq(BF.fileName({ title: { en: 'a/b: c?' }, languages: ['en'] }), 'a b  c.book.zip', 'file name cleaned');
eq(BF.fileName({ title: { en: '' }, languages: ['en'] }), 'book.book.zip', 'no title');

console.log(`bookfile.test: ${n} passed`);
