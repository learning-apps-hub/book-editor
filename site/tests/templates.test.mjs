// templates.js = eBooks' book_layout.py: every case in fixtures/templates-parity.json (made by
// tools/make_templates_fixture.py from eBooks' code at the kit's version) gives the same look, page list and small
// picture places, stylesheet and page markup here. Part by part: series look → resolve → pages → vignettes → css → markup.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const load = async f => `data:text/javascript;base64,${Buffer.from(await readFile(new URL(f, import.meta.url), 'utf8')).toString('base64')}`;
// templates.js imports frames-page.js: load both from source so the test needs no server.
const framesUrl = await load('../frames-page.js');
const src = (await readFile(new URL('../templates.js', import.meta.url), 'utf8')).replace("'./frames-page.js'", `'${framesUrl}'`);
const T = await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
const fx = JSON.parse(await readFile(new URL('./fixtures/templates-parity.json', import.meta.url), 'utf8'));
const base = JSON.parse(await readFile(new URL('../kit/base-look.json', import.meta.url), 'utf8'));
const kitTemplates = JSON.parse(await readFile(new URL('../kit/templates.json', import.meta.url), 'utf8')).templates;

let n = 0;
// Python prints a whole float as 193.0 where JS prints 193; the page is the same.
const py = t => t.replace(/(\d+)\.0(?=mm|pt|\b)/g, '$1');
const eq = (got, want, what) => { assert.deepEqual(got, want, what); n++; };
// Python leaves None out of nothing; the fixture drops None values, so drop null/undefined here too.
const bare = o => Array.isArray(o) ? o.map(bare) : o && typeof o === 'object'
  ? Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, bare(v)])) : o;

eq(fx.base, base, 'fixture made from this kit\'s base-look.json');
const ids = new Set(kitTemplates.map(t => t.id));
const byCode = Object.fromEntries(fx.catalog.map(l => [l.code, l]));
const books = Object.fromEntries(fx.books.map(b => [b.name, b]));
for (const b of fx.books) eq(T.seriesLook(base, b.codes.map(c => byCode[c])), b.series, `series look ${b.name}`);
assert.ok(kitTemplates.every(t => fx.cases.some(c => c.template === t.id)), 'every kit template has cases');

for (const c of fx.cases) {
  const what = `${c.book} × ${c.template}`;
  const b = books[c.book];
  if (ids.has(c.template)) eq(kitTemplates.find(t => t.id === c.template).settings, c.settings, `${what}: settings = kit`);
  const ratio = T.artRatio(b);
  eq(ratio, c.art_ratio, `${what}: art ratio`);
  const s = T.look(b.own ? T.merge(b.series, b.own) : b.series, { settings: c.settings }, ratio);
  eq(s, c.s, `${what}: look`);
  const { pages, missing, misfit } = T.pages(s, b);
  eq(missing, c.missing, `${what}: missing`);
  eq(misfit, c.misfit, `${what}: misfit`);
  eq(T.toMeasure(s, pages), c.need.map(x => ({ spread: x.spread, lang: x.lang })), `${what}: boxes to measure`);
  const placed = T.placeVignettes(s, pages, c.need);
  eq(placed, c.vignettes, `${what}: small pictures`);
  eq(bare(pages), c.pages, `${what}: pages`);
  eq(py(T.css(s, f => `font:${f}`)), py(c.css), `${what}: css`);
  const bk = { spreads: b.spreads, title: b.title, childName: b.child_name };
  pages.forEach((p, i) => eq(py(T.pageMarkup(s, bk, p, a => `img:${a}`)), py(c.markup[i]), `${what}: page ${i} (${p.kind}) markup`));
}
console.log(`templates.js: ${n} checks passed (${fx.cases.length} cases, parity with eBooks book_layout.py)`);
