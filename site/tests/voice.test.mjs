// node site/tests/voice.test.mjs — Tell the story (site/voice.js): sentences of a page, the timing from the reader's
// Next taps (and the estimate when taps are missing), which sentence is lit at a second, the sound format, word changes.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../voice.js', import.meta.url), 'utf8');
const V = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };

// sentences: pieces keep their spaces (joined = the paragraph), spaces-only pieces join the sentence before
const para = 'One night Pip heard a tiny sniff. A hedgehog sat alone under a fern.';
eq(V.sentences(para, 'en'), ['One night Pip heard a tiny sniff. ', 'A hedgehog sat alone under a fern.'], 'two English sentences');
eq(V.sentences(para, 'en').join(''), para, 'joined = the paragraph');
eq(V.sentences('从前，有一只小狐狸。它很勇敢！', 'zh'), ['从前，有一只小狐狸。', '它很勇敢！'], 'Chinese sentences');
eq(V.sentences('  ', 'en'), [], 'blank → none');
eq(V.sentences(para, 'en', undefined).length, 2, 'default Segmenter used');
eq(V.sentences(para, 'en', null), [para], 'no Segmenter → the whole paragraph');
eq(V.sentences(para, 'xx-bad-tag-!!'), [para], 'a language tag the Segmenter refuses → the whole paragraph');

// pageSentences: title first (p = -1), then paragraphs in order; another language has its own
const page = { title: { en: 'The Lost Hedgehog' }, text: { en: 'One night. A sniff.\n\n“Home,” she said.', zh: '一天晚上。' } };
eq(V.pageSentences(page, 'en'), [{ p: -1, s: 'The Lost Hedgehog' }, { p: 0, s: 'One night. ' }, { p: 0, s: 'A sniff.' }, { p: 1, s: '“Home,” she said.' }], 'title + 2 paragraphs');
eq(V.pageSentences(page, 'zh'), [{ p: 0, s: '一天晚上。' }], 'no title in that language');
eq(V.pageSentences(page, 'fr'), [], 'no words in that language');
eq(V.paragraphs('a\n\n\n b \n\nc'), ['a', 'b', 'c'], 'paragraphs as the reader shows them');

// fillMarks: all taps → as tapped; none → shared by length; some → the rest shared; bad taps dropped
eq(V.fillMarks([2, 5], [10, 10, 10], 9), [0, 2, 5], 'every tap kept');
eq(V.fillMarks([], [10, 30], 8), [0, 2], 'no taps: time shared by length');
eq(V.fillMarks([3], [10, 10, 10], 9), [0, 3, 6], 'last two share what is left after the tap');
eq(V.fillMarks([3, 2], [10, 10, 10], 9), [0, 3, 6], 'a tap before the one before is dropped, then estimated');
eq(V.fillMarks([20], [10, 10], 9), [0, 4.5], 'a tap past the end is dropped');
eq(V.fillMarks([1, 2, 3, 4], [5, 5], 9), [0, 1], 'extra taps ignored');
eq(V.fillMarks([], [], 9), [], 'no sentences');
eq(V.fillMarks([], [4, 4], NaN), [0, 0], 'no length known → no time to share, never NaN');
eq(V.fillMarks([], [0, 0], 4), [0, 2], 'empty sentences still get a share');

// sentenceAt
const st = [0, 2, 5];
eq([0, 1.9, 2, 4.99, 5, 99].map(t => V.sentenceAt(st, t)), [0, 0, 1, 1, 2, 2], 'lit sentence follows the clock');
eq(V.sentenceAt([0], 3), 0, 'one sentence');

// pickMime: MP4/AAC first (plays on every iPhone/iPad), else WebM, else the browser's own
eq(V.pickMime(m => m.startsWith('audio/mp4')), 'audio/mp4;codecs=mp4a.40.2', 'Safari: MP4 AAC');
eq(V.pickMime(m => m === 'audio/webm;codecs=opus'), 'audio/webm;codecs=opus', 'Firefox: WebM Opus');
eq(V.pickMime(() => false), '', 'nothing known → browser default');
eq(V.pickMime(() => { throw new Error('x'); }), '', 'a throwing check → browser default');

// textHash and takeFit
const h = V.textHash(page, 'en');
eq(/^[0-9a-f]{8}$/.test(h), true, 'eight hex digits');
eq(V.textHash(page, 'en'), h, 'same words → same hash');
eq(V.textHash({ ...page, title: { en: 'The Lost Hedgehog!' } }, 'en') !== h, true, 'title change → new hash');
const take = { hash: h, n: 4 };
eq(V.takeFit(take, page, 'en'), 'ok', 'unchanged');
eq(V.takeFit(take, { ...page, text: { en: 'One night. A snuffle.\n\n“Home,” she said.' } }, 'en'), 'moved', 'word changed, same count');
eq(V.takeFit(take, { ...page, text: { en: 'One night.\n\n“Home,” she said.' } }, 'en'), 'changed', 'sentence count changed');

// recordedCount: pages with words and no take are missing; pages without words in that language are neither
const story = [{ text: { en: 'a.' } }, { text: { en: 'b.' } }, { text: { zh: '丙。' } }, { text: { en: 'd.' } }];
eq(V.recordedCount({ 'en/1': {}, 'en/4': {}, 'zh/2': {} }, story, 'en'), { done: [1, 4], missing: [2] }, 'en: 2 of 3');
eq(V.recordedCount({}, story, 'zh'), { done: [], missing: [3] }, 'zh: 0 of 1');

// B8 …81f7: "Read the page titles" off → the title is not a sentence; a take remembers it (noTitle) for its hash and fit
eq(V.pageSentences(page, 'en', undefined, true), [{ p: 0, s: 'One night. ' }, { p: 0, s: 'A sniff.' }, { p: 1, s: '“Home,” she said.' }], 'noTitle: story only');
eq([V.hasTitle(page, 'en'), V.hasTitle(page, 'zh'), V.hasTitle({ title: { en: '  ' } }, 'en')], [true, false, false], 'hasTitle');
const hn = V.textHash(page, 'en', true);
eq(hn !== h, true, 'noTitle hash differs from the with-title hash');
eq(V.textHash({ ...page, title: { en: 'Another title' } }, 'en', true), hn, 'noTitle: a changed title is not a word change');
const takeN = { hash: hn, n: 3, noTitle: true };
eq(V.takeFit(takeN, page, 'en'), 'ok', 'noTitle take fits');
eq(V.takeFit(takeN, { ...page, title: { en: 'New' } }, 'en'), 'ok', 'noTitle take: title change ignored');
eq(V.takeFit(takeN, { ...page, text: { en: 'One night. A snuffle.\n\n“Home,” she said.' } }, 'en'), 'moved', 'noTitle take: same count → moved');
eq(V.takeFit({ ...takeN, noTitle: 'yes' }, page, 'en'), 'changed', 'noTitle not exactly true → counted with the title (3 ≠ 4)');
const story2 = [{ title: { en: 'Only a title' } }, { title: { en: 'T' }, text: { en: 'x.' } }];
eq(V.recordedCount({}, story2, 'en'), { done: [], missing: [1, 2] }, 'titles on: a title-only page is missing');
eq(V.recordedCount({}, story2, 'en', true), { done: [], missing: [2] }, 'titles off: a title-only page has nothing to record');

// B8 …811d (Larry C1): Listen times a take by its own titles rule, so the last real sentence stays lit to the end
const ntS = V.takeStarts({ ...takeN, marks: [2, 5], dur: 9 }, page, 'en');
eq(ntS, [0, 2, 5], 'noTitle take: one start per story sentence, no title start');
eq(V.sentenceAt(ntS, 8.9), 2, 'noTitle take: the last sentence is lit at the end of the audio');
const one = { title: { en: 'Pip' }, text: { en: 'A sniff.' } };
const st1 = V.takeStarts({ hash: V.textHash(one, 'en', true), n: 1, noTitle: true, marks: [], dur: 4 }, one, 'en');
eq([st1, V.sentenceAt(st1, 3.9)], [[0], 0], 'noTitle one-sentence page: lit for the whole take');
eq(V.takeStarts({ hash: h, n: 4, marks: [1, 2, 3], dur: 6 }, page, 'en'), [0, 1, 2, 3], 'with-title take: title start kept');
eq(V.takeStarts({ hash: 'x', n: 9, marks: [], dur: 6 }, page, 'en'), null, 'changed take: null (whole page lights)');
eq([V.clock(7), V.clock(161), V.clock(180)], ['0:07', '2:41', '3:00'], 'clock');
console.log(`voice.test: ${n} passed`);
