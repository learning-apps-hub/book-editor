// Tell the story (job 3, v0.13.0 B6): a reader records their own voice reading a book, page by page; Listen plays it
// back with the sentence being read lit up. No machine voices, no AI: the reader taps Next after each lit sentence while
// recording, and those taps are the timing. Pure functions only (tests: site/tests/voice.test.mjs); the microphone,
// the device store and the player are in voiceio.js, state and screens in app.js and read.js.
//
// A page's sentences, in one language: its title (when it has one) is sentence 0, then each paragraph split into sentences.
// A take's marks[i] = the second at which sentence i + 1 starts (sentence 0 starts at 0). Fewer marks than sentences − 1
// (taps forgotten) → the rest of the time is shared out by sentence length.

export const MAX_SECONDS = 180;           // a take stops by itself at 3 minutes and is kept up to there
export const MIMES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];

/** Paragraphs of a page's words, the same split the reader shows (blank line between paragraphs). */
export const paragraphs = t => String(t || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);

/** One paragraph split into sentences. Each piece keeps its own spaces, so joining them gives the paragraph back. */
export function sentences(text, lang, Seg = globalThis.Intl?.Segmenter) {
  const t = String(text || '');
  if (!t.trim()) return [];
  if (!Seg) return [t];
  let parts;
  try { parts = [...new Seg(lang || undefined, { granularity: 'sentence' }).segment(t)].map(s => s.segment); } catch { return [t]; }
  const out = [];
  for (const p of parts) {
    if (!p.trim() && out.length) out[out.length - 1] += p;     // spaces only: stay with the sentence before
    else if (!p.trim()) continue;
    else out.push(p);
  }
  return out.length ? out : [t];
}

/** Every sentence of a page in one language: [{ p, s }] with p = -1 for the title, else the paragraph number.
 *  noTitle (B8 …81f7, "Read the page titles" off, or a take recorded that way): the title is not a sentence. */
export function pageSentences(page, lang, Seg, noTitle = false) {
  const out = [], title = page?.title?.[lang];
  if (!noTitle && hasTitle(page, lang)) out.push({ p: -1, s: String(title) });
  paragraphs(page?.text?.[lang]).forEach((para, p) => sentences(para, lang, Seg).forEach(s => out.push({ p, s })));
  return out;
}

/** Does the page have a title in this language? */
export const hasTitle = (page, lang) => !!String(page?.title?.[lang] ?? '').trim();

/** Start second of every sentence (length n = lens.length). Taps that came out of order or past the end are dropped. */
export function fillMarks(marks, lens, dur) {
  const n = lens.length;
  if (!n) return [];
  const starts = [0];
  for (const m of (marks || []).slice(0, n - 1)) {
    if (!(m > starts[starts.length - 1]) || !(m < dur)) break;
    starts.push(m);
  }
  const k = starts.length;                      // sentences k..n-1 still need a start
  if (k < n) {
    const from = starts[k - 1], weight = i => Math.max(1, lens[i]);
    let total = 0;
    for (let i = k - 1; i < n; i++) total += weight(i);
    let t = from;
    const left = dur > from ? dur - from : 0;
    for (let i = k - 1; i < n - 1; i++) { t += left * weight(i) / total; starts.push(t); }
  }
  return starts;
}

/** Which sentence is being read at second t. */
export function sentenceAt(starts, t) {
  let i = 0;
  while (i + 1 < starts.length && starts[i + 1] <= t) i++;
  return i;
}

/** The sound format to record in: the first of MIMES the browser can make ('' = let the browser pick). */
export const pickMime = isSupported => MIMES.find(m => { try { return isSupported(m); } catch { return false; } }) || '';

/** A short fingerprint of a page's words in one language (title + text; text only for a take without the title), to notice
 *  words changed after recording. */
export function textHash(page, lang, noTitle = false) {
  const s = `${noTitle ? '' : page?.title?.[lang] || ''}\n${page?.text?.[lang] || ''}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** How a take lines up with the page's words now: 'ok' | 'moved' (same sentence count, words changed: marks still used)
 *  | 'changed' (count differs: the whole page lights while it plays). */
export function takeFit(take, page, lang) {
  const nt = take.noTitle === true;
  if (take.hash === textHash(page, lang, nt)) return 'ok';
  return take.n === pageSentences(page, lang, undefined, nt).length ? 'moved' : 'changed';
}

/** Where each sentence of a take starts, in seconds, on the page as it is now: the take's own titles rule picks the
 *  sentences (a noTitle take has no title sentence). null when the words changed so much that the whole page lights. */
export function takeStarts(take, page, lang) {
  if (takeFit(take, page, lang) === 'changed') return null;
  const sent = pageSentences(page, lang, undefined, take.noTitle === true);
  return fillMarks(take.marks || [], sent.map(x => x.s.length), take.dur);
}

/** Recorded pages of a book in one language: { done: [page numbers], missing: [page numbers that have words to record] }.
 *  noTitle: the titles switch is off, so a page with only a title has nothing to record. */
export function recordedCount(takes, story, lang, noTitle = false) {
  const done = [], missing = [];
  story.forEach((s, i) => {
    const n = i + 1;
    if (takes[`${lang}/${n}`]) done.push(n);
    else if (pageSentences(s, lang, undefined, noTitle).length) missing.push(n);
  });
  return { done, missing };
}

/** Clock text for a take: 0:07, 2:41. */
export const clock = sec => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
