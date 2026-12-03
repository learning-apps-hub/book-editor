// frames-page.js = eBooks' frames.py: every case in fixtures/frames-parity.json (made by tools/make_frames_fixture.py
// from eBooks' frames.py at the kit's version) gives the same answer here.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../frames-page.js', import.meta.url), 'utf8');
const F = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
const fx = JSON.parse(await readFile(new URL('./fixtures/frames-parity.json', import.meta.url), 'utf8'));
const template = JSON.parse(await readFile(new URL('../kit/template-own.json', import.meta.url), 'utf8'));
F.setBuiltIn(template);
const SP = F.spec({});
let n = 0;
const eq = (got, want, what) => { assert.deepEqual(got, want, what); n++; };
const same = (got, want, what) => { assert.ok(Object.is(got, want) || (got === want), `${what}: ${got} != ${want}`); n++; };

for (const [v, d, want] of fx.round) same(F.pyRound(v, d), want, `round(${v}, ${d})`);
for (const [v, want] of fx.half) same(F.half(v), want, `half(${v})`);
for (const [v, want] of fx.g) eq(F.gfmt(v), want, `${v}:g`);
for (const [t, want] of fx.escape) eq(F.escape(t), want, `escape ${t}`);

for (const c of fx.kit.crop) eq(F.cropBox(...c.frame_mm, ...c.picture_px, c.fit, c.crop), c.box_mm, `kit crop ${JSON.stringify(c)}`);
for (const c of fx.crop) eq(F.cropBox(...c.args), c.box, `crop ${JSON.stringify(c.args)}`);
for (const c of fx.clamp) eq(F.clamp(c.args[0], c.args[1], c.args[2], SP), c.out, `clamp ${JSON.stringify(c.args)}`);

for (const c of fx.new_page) eq(F.newPage(SP, c.args[0], c.args[1], c.args[2], c.args[3]), c.out, `new_page ${c.args}`);
for (const c of fx.first_pages) eq(F.firstPages(SP, ...c.args), c.out, `first_pages ${JSON.stringify(c.args)}`);
for (const c of fx.complete) eq(F.complete(structuredClone(c.args[0]), c.args[1], SP, c.args[2], c.args[3], c.args[4]), c.out, 'complete');
for (const c of fx.scale) eq(F.scale(c.args[0], c.args[1], c.args[2], c.args[3], c.args[4], SP), c.out, `scale ${c.args.slice(1)}`);
for (const c of fx.spec) eq(F.spec(c.args), c.out, `spec ${JSON.stringify(c.args)}`);
eq(F.empty(fx.empty.args), fx.empty.out, 'empty');

const res = fn => { try { return { ok: fn() }; } catch (e) { if (!(e instanceof F.FramesError)) throw e; return { error: e.message }; } };
fx.check_pages.forEach((c, i) => eq(res(() => F.checkPages(c.args[0], SP, c.args[1], c.args[2])), c.res, `check_pages #${i}`));
fx.check_spec.forEach((c, i) => eq(res(() => F.checkSpec(c.args)), c.res, `check_spec #${i}`));

// Markup: Python prints a float size as 21.0 where JS prints 21; the page is the same.
const h = fx.page_html;
const pyNum = s => s.replace(/(\d)\.0(pt|;|")/g, '$1$2');
for (const c of h.cases) {
  const ctx = { langs: c.langs, sizes: c.sizes, colours: h.colours, lineHeight: l => h.line_height[l.script],
    picture: f => h.pictures[f.photo || f.art || ''] || null, words: (f, code) => F.wordsFor(f, code, h.spreads, h.title) };
  c.pages.forEach((p, i) => eq(pyNum(F.pageHtml(p, ctx)), pyNum(c.html[i]), `page_html ${c.langs.map(l => l.code)} ${JSON.stringify(c.sizes)} page ${i}`));
}

console.log(`frames-page.js: ${n} checks passed (parity with eBooks frames.py)`);
