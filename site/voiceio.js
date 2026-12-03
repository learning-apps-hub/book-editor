// Tell the story: the microphone, the reader's own takes on this device, and the one player (voice.js has the pure parts).
//   takes  IndexedDB store "voice" (shelf.js, database version 2): key [bookId, lang, page] → { blob, mime, dur, marks, n, hash, at, up }
//   rec    one MediaRecorder take at a time, mono, 48 kbps, MP4/AAC where the browser can make it (plays on every iPhone/iPad)
//   player one <audio> element outside #app, so a re-render never stops it; a tap starts it once and iOS then lets it
//          play every next page by itself. Each take plays from a blob URL (no byte-range requests needed).

import { db } from './shelf.js';
import { pickMime, MAX_SECONDS } from './voice.js';

const asPromise = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const bookRange = id => IDBKeyRange.bound([id, '', 0], [id, '￿', Infinity]);

/** Every take of one book on this device: { 'lang/page': take }. */
export async function takes(id) {
  const d = await db(), s = d.transaction('voice').objectStore('voice');
  const [keys, vals] = await Promise.all([asPromise(s.getAllKeys(bookRange(id))), asPromise(s.getAll(bookRange(id)))]);
  return Object.fromEntries(keys.map((k, i) => [`${k[1]}/${k[2]}`, vals[i]]));
}
export async function saveTake(id, lang, page, take) {
  const d = await db();
  await asPromise(d.transaction('voice', 'readwrite').objectStore('voice').put(take, [id, lang, page]));
}
export async function dropTake(id, lang, page) {
  const d = await db();
  await asPromise(d.transaction('voice', 'readwrite').objectStore('voice').delete([id, lang, page]));
}

/** Why recording cannot start here: '' (it can) | 'rdVcNoMic' (the browser has no recorder). */
export const support = () => (navigator.mediaDevices?.getUserMedia && self.MediaRecorder ? '' : 'rdVcNoMic');

// ---- Microphone: opened on the first Record tap, kept while record mode is on (no second question), closed after ----
let stream = null;
export async function openMic() {
  if (stream?.active) return stream;
  stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  return stream;
}
export function closeMic() {
  stream?.getTracks().forEach(t => t.stop());
  stream = null;
}

/** One take. start() → stop() gives { blob, mime, dur }; cancel() throws it away. onLimit runs when 3 minutes are up. */
export function recorder(onLimit) {
  let mr = null, chunks = [], t0 = 0, timer = null, done = null;
  return {
    get started() { return t0; },
    elapsed: () => (t0 ? (performance.now() - t0) / 1000 : 0),
    async start() {
      const s = await openMic(), mime = pickMime(m => MediaRecorder.isTypeSupported(m));
      mr = new MediaRecorder(s, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 48000 });
      chunks = [];
      mr.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
      done = new Promise(res => { mr.onstop = res; });
      mr.start(1000);
      t0 = performance.now();
      timer = setTimeout(() => onLimit?.(), MAX_SECONDS * 1000);
    },
    async stop() {
      clearTimeout(timer);
      if (!mr) return null;
      const dur = Math.min(MAX_SECONDS, this.elapsed());
      if (mr.state !== 'inactive') mr.stop();
      await done;
      const mime = (mr.mimeType || chunks[0]?.type || 'audio/webm').split(';')[0];
      const blob = new Blob(chunks, { type: mime });
      mr = null; t0 = 0;
      return blob.size ? { blob, mime, dur } : null;
    },
    cancel() {
      clearTimeout(timer);
      if (mr && mr.state !== 'inactive') { mr.ondataavailable = null; mr.stop(); }
      mr = null; t0 = 0; chunks = [];
    },
  };
}

// ---- Player ----
let audio = null, url = '';
export function player() {
  if (!audio) {
    audio = document.createElement('audio');
    audio.preload = 'auto';
    audio.setAttribute('playsinline', '');
    audio.hidden = true;
    document.body.append(audio);
  }
  return audio;
}
/** Play a take from second `from`. Resolves when it starts; the caller listens for 'ended' / 'error' on player(). */
export async function play(blob, from = 0) {
  const a = player();
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(blob);
  a.src = url;
  if (from > 0) {
    await new Promise(res => { a.addEventListener('loadedmetadata', res, { once: true }); a.addEventListener('error', res, { once: true }); });
    try { a.currentTime = from; } catch { /* not seekable yet: start from 0 */ }
  }
  await a.play();
}
export function stopPlay() {
  if (!audio) return;
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  if (url) { URL.revokeObjectURL(url); url = ''; }
}

// ---- Keep the screen on while recording or listening, where the browser can ----
let lock = null;
export async function keepAwake(on) {
  try {
    if (on && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener?.('release', () => { lock = null; }); }
    else if (!on && lock) { await lock.release(); lock = null; }
  } catch { lock = null; }
}
