// node site/tests/mp4flat.test.mjs — a recorder's fragmented MP4 rewritten as a plain one (site/mp4flat.js).
import assert from 'node:assert/strict';
import { boxes, flatMp4 } from '../mp4flat.js';

let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const cat = l => { const o = new Uint8Array(l.reduce((a, x) => a + x.length, 0)); let p = 0; for (const x of l) { o.set(x, p); p += x.length; } return o; };
const u32 = (...v) => { const o = new Uint8Array(v.length * 4), d = new DataView(o.buffer); v.forEach((x, i) => d.setUint32(i * 4, x)); return o; };
const box = (t, ...b) => { const body = cat(b), h = u32(8 + body.length); return cat([h, new TextEncoder().encode(t), body]); };
const txt = s => new TextEncoder().encode(s);

// A fragmented file like MediaRecorder's: lengths 0 in moov, defaults in trex, two moof + mdat pairs.
const SCALE = 48000;
const stsd = box('stsd', u32(0, 1), box('mp4a', new Uint8Array(28)));
const moov = box('moov', box('mvhd', u32(0, 0, 0, 1000, 0), new Uint8Array(80)),
  box('trak', box('tkhd', u32(3, 0, 0, 1, 0, 0), new Uint8Array(60)),
    box('mdia', box('mdhd', u32(0, 0, 0, SCALE, 0), new Uint8Array([0x55, 0xc4, 0, 0])), box('hdlr', u32(0, 0), txt('soun'), u32(0, 0, 0), new Uint8Array([0])),
      box('minf', box('smhd', u32(0, 0)), box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))),
        box('stbl', stsd, box('stts', u32(0, 0)), box('stsc', u32(0, 0)), box('stsz', u32(0, 0, 0)), box('stco', u32(0, 0)))))),
  box('mvex', box('trex', u32(0, 1, 1, 1024, 0, 0))));
const ftyp = box('ftyp', txt('iso6'), u32(0), txt('iso6mp41'));
const s1 = [txt('AAAAA'), txt('BBB'), txt('CCCCCCC')], s2 = [txt('DD'), txt('EEEE')];
function frag(samples, durs) {
  // trun: data-offset + sizes (+ durations); data offset counts from the moof's start (default-base-is-moof)
  const flags = 0x1 | 0x200 | (durs ? 0x100 : 0);
  const rows = samples.flatMap((s, i) => durs ? [durs[i], s.length] : [s.length]);
  const make = off => box('moof', box('mfhd', u32(0, 1)), box('traf', box('tfhd', u32(0x20000, 1)), box('tfdt', u32(0, 0)), box('trun', u32(flags, samples.length, off, ...rows))));
  const len = make(0).length, moof = make(len + 8);
  return cat([moof, box('mdat', ...samples)]);
}
const fragged = cat([ftyp, moov, frag(s1), frag(s2, [1024, 2048])]);
const out = flatMp4(fragged);
eq([out.flat, out.codec], [true, 'mp4a'], 'rewritten; AAC sample entry');
eq(out.dur, (1024 * 4 + 2048) / SCALE, 'length = all sample durations');
const top = boxes(out.bytes);
eq(top.map(b => b.type), ['ftyp', 'moov', 'mdat'], 'one moov, one mdat');
const B = out.bytes, D = new DataView(B.buffer, B.byteOffset);
const find = (list, path) => { let b = null; for (const t of path) { b = list.find(x => x.type === t); list = boxes(B, b.head, b.end); } return b; };
const stbl = find(top, ['moov', 'trak', 'mdia', 'minf', 'stbl']), st = boxes(B, stbl.head, stbl.end);
const get = t => st.find(x => x.type === t);
eq(st.map(x => x.type), ['stsd', 'stts', 'stsc', 'stsz', 'stco'], 'sample table');
const stsz = get('stsz'), sizes = Array.from({ length: D.getUint32(stsz.head + 8) }, (_, i) => D.getUint32(stsz.head + 12 + i * 4));
eq(sizes, [5, 3, 7, 2, 4], 'stsz = every sample');
const stts = get('stts');
eq([D.getUint32(stts.head + 4), D.getUint32(stts.head + 8), D.getUint32(stts.head + 12), D.getUint32(stts.head + 16), D.getUint32(stts.head + 20)], [2, 4, 1024, 1, 2048], 'stts runs');
const stco = get('stco'), off = D.getUint32(stco.head + 8);
eq(new TextDecoder().decode(B.subarray(off, off + 21)), 'AAAAABBBCCCCCCCDDEEEE', 'stco → the samples, in order');
eq(top[2].head, off, 'stco = start of the mdat payload');
const mdhd = find(top, ['moov', 'trak', 'mdia', 'mdhd']);
eq([D.getUint32(mdhd.head + 12), D.getUint32(mdhd.head + 16)], [SCALE, 1024 * 4 + 2048], 'mdhd: scale and real length');
const mvhd = find(top, ['moov', 'mvhd']);
eq(D.getUint32(mvhd.head + 16), 1024 * 4 + 2048, 'mvhd length');
eq(B.subarray(get('stsd').start, get('stsd').end), stsd, 'stsd copied as it is');
eq(new TextDecoder().decode(B.subarray(8, 12)), 'M4A ', 'ftyp M4A');

// already plain: passes through with its length
const plain = flatMp4(out.bytes);
eq([plain.flat, plain.bytes === out.bytes, plain.dur, plain.codec], [false, true, out.dur, 'mp4a'], 'plain file passes through');
// cut off mid-sample: the whole samples only
const cut = flatMp4(fragged.subarray(0, fragged.length - 3));
eq(cut.flat && cut.dur, (1024 * 3 + 1024) / SCALE, 'cut-off take: whole samples kept');
// rubbish and WebM: the input, unchanged
const junk = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]);
eq(flatMp4(junk), { bytes: junk, dur: 0, codec: '', flat: false }, 'rubbish → input');
const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0]);
eq(flatMp4(webm).flat, false, 'WebM → input');

console.log(`mp4flat: ${n} passed`);
