// Display languages (audit F12): no string may stay in English by mistake, and every {placeholder} survives translation.
// i18n.js is an ES module that only exports data, so it is loaded from a copy with a .mjs name.
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const dir = await mkdtemp(join(tmpdir(), 'be-i18n-'));
await writeFile(join(dir, 'i18n.mjs'), await readFile(new URL('../i18n.js', import.meta.url), 'utf8'));
const { UI } = await import(join(dir, 'i18n.mjs'));
let pass = 0;
// The same word in that language (or a name): allowed to equal English.
const SAME = { all: ['loginGoogle'], fr: ['mkPages1', 'mkPagesN', 'pageN', 'page_a4p', 'roleAdmin', 'versionN', 'rdVcPause'], de: ['layout', 'psLayout', 'page_43', 'roleAdmin', 'versionN', 'rdVcPause'],
  es: ['roleAdmin'], pl: ['page_43'] };
const holes = s => (String(s).match(/\{[a-z]+\}/g) || []).sort();
const en = UI.en, codes = Object.keys(UI).filter(c => c !== 'en');
assert.equal(codes.length, 7, 'seven languages besides English'); pass++;
for (const c of codes) {
  const left = Object.keys(en).filter(k => typeof en[k] === 'string' && UI[c][k] === en[k] && /[a-z]{3}/i.test(en[k])
    && !(SAME.all.includes(k) || (SAME[c] || []).includes(k)) && !/^(TV|PDF|OK)\b/.test(en[k]) && k !== 'name');
  assert.deepEqual(left, [], `${c}: still in English`); pass++;
  const bad = Object.keys(en).filter(k => typeof en[k] === 'string' && typeof UI[c][k] === 'string' && holes(en[k]).join() !== holes(UI[c][k]).join());
  assert.deepEqual(bad, [], `${c}: placeholders differ`); pass++;
}
console.log(`i18n.test: ${pass} passed`);
