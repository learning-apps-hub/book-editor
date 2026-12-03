// Tell the story: the microphone, the reader's own takes on this device, and the one player (voice.js has the pure parts).
//   takes  IndexedDB store "voice" (shelf.js, database version 2): key [bookId, lang, page] → { buf, mime, dur, marks, n, hash, at, up }
//          (plain bytes: Safari has lost Blobs inside IndexedDB; a take kept before v0.15.0 has { blob }, still read)
//   rec    one MediaRecorder take at a time, mono, 48 kbps, MP4/AAC where the browser can make it (plays on every iPhone/iPad)
//   player one <audio> element outside #app, so a re-render never stops it; a tap starts it once and iOS then lets it
//          play every next page by itself. Each take plays from a blob URL (no byte-range requests needed).

import { db, askToKeep } from './shelf.js';
import { pickMime, MAX_SECONDS } from './voice.js';

const asPromise = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const bookRange = id => IDBKeyRange.bound([id, '', 0], [id, '￿', Infinity]);

/** Every take of one book on this device: { 'lang/page': take }. */
export async function takes(id) {
  const d = await db(), s = d.transaction('voice').objectStore('voice');
  const [keys, vals] = await Promise.all([asPromise(s.getAllKeys(bookRange(id))), asPromise(s.getAll(bookRange(id)))]);
  return Object.fromEntries(keys.map((k, i) => [`${k[1]}/${k[2]}`, vals[i]]));
}
/** Keep one take. Resolves only once the device has committed it (the transaction completed); rejects otherwise
 *  (name 'Blocked' when another tab holds the older store). A take with a Blob is stored as plain bytes. */
export async function saveTake(id, lang, page, take) {
  if (take.blob && !take.buf) { take.buf = await take.blob.arrayBuffer(); delete take.blob; }   // before the transaction: it must not wait
  const d = await db();
  let tx;
  try { tx = d.transaction('voice', 'readwrite', { durability: 'strict' }); } catch { tx = d.transaction('voice', 'readwrite'); }
  const done = new Promise((res, rej) => {
    tx.oncomplete = () => res();
    tx.onerror = () => rej(tx.error);
    tx.onabort = () => rej(tx.error || Object.assign(new Error('aborted'), { name: 'AbortError' }));
  });
  tx.objectStore('voice').put(take, [id, lang, page]);
  await done;
  askToKeep();   // the first kept take: ask the browser not to clear this storage
}
/** The sound of a take on this device: bytes (from v0.15.0) or a Blob (kept before). */
export const takeBlob = take => take.blob || new Blob([take.buf], { type: take.mime || 'audio/mp4' });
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
/** Called inside the tap, before anything waits: a voice from the server is fetched first, and iOS only lets an element
 *  play later when a tap already started it once. A tenth of a second of silence (a WAV made here) does that. */
let silent = null, quiet = false;
/** True while the unlock silence is the source: its 'ended' / 'error' are not a take's. */
export const isSilent = () => quiet;
export function unlock() {
  const a = player();
  if (!a.paused) return;
  if (!silent) {
    const n = 800, b = new DataView(new ArrayBuffer(44 + n * 2)), w = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); b.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
    b.setUint32(24, 8000, true); b.setUint32(28, 16000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); w(36, 'data'); b.setUint32(40, n * 2, true);
    silent = new Blob([b.buffer], { type: 'audio/wav' });
  }
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(silent);
  a.src = url; quiet = true;
  a.play().catch(() => {});
}
/** Play a take from second `from`. Resolves when it starts; the caller listens for 'ended' / 'error' on player(). */
export async function play(blob, from = 0) {
  const a = player();
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(blob);
  a.src = url; quiet = false;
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
