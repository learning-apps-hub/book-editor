// Plain MP4 from a recorder's fragmented MP4, for the Apple Books file (epub.js). Pure (tests: site/tests/mp4flat.test.mjs).
//
// Safari's and Chrome's MediaRecorder write a fragmented MP4: ftyp, a moov with no lengths in it, then moof + mdat
// pairs. A browser plays that; Apple Books' Read Aloud has to jump to a sentence's clipBegin, so the export rewrites each
// take as one plain file: ftyp, a moov with real lengths and a full sample table (stts, stsc, stsz, stco), one mdat.
// The sound itself is copied as it is: nothing is decoded or re-encoded. One sound track only. The edit list (a few
// hundredths of a second of encoder lead-in) is left out.
//
// flatMp4(bytes) → { bytes, dur, codec, flat }
//   bytes  the plain file; the input itself when it was already plain or could not be read
//   dur    length in seconds from the file (0 when unknown)
//   codec  the sample entry: 'mp4a' (AAC: Apple Books plays it), 'Opus', … ('' when unknown)
//   flat   true when the file was rewritten

const str = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

/** Boxes in bytes[from..to): [{ type, start, head, end }] (head = where the payload starts). Stops at the first bad box. */
export function boxes(b, from = 0, to = b.length) {
  const d = new DataView(b.buffer, b.byteOffset, b.byteLength), out = [];
  let p = from;
  while (p + 8 <= to) {
    let size = d.getUint32(p), head = 8;
    if (size === 1) {
      if (p + 16 > to) break;
      size = d.getUint32(p + 8) * 2 ** 32 + d.getUint32(p + 12); head = 16;
    } else if (size === 0) size = to - p;
    if (size < head) break;
    const end = Math.min(p + size, to);                // a recording cut off mid-box: keep what is there
    out.push({ type: str(b, p + 4), start: p, head: p + head, end, cut: p + size > to });
    p += size;
  }
  return out;
}
const kids = (b, box, skip = 0) => boxes(b, box.head + skip, box.end);
const find = (b, list, path) => {
  let box = null;
  for (const t of path) { box = list.find(x => x.type === t); if (!box) return null; list = kids(b, box); }
  return box;
};

function codecOf(b, stsd) {
  if (!stsd || stsd.head + 16 > stsd.end) return '';
  return str(b, stsd.head + 12);                       // version/flags, entry count, then the first entry's size + type
}

/** Timescale and duration of mdhd. */
function mdhdOf(b, d, box) {
  const v = b[box.head], o = box.head + 4;
  return v === 1 ? { scale: d.getUint32(o + 16), dur: d.getUint32(o + 20) * 2 ** 32 + d.getUint32(o + 24) }
    : { scale: d.getUint32(o + 8), dur: d.getUint32(o + 12) };
}

export function flatMp4(input) {
  const b = input instanceof Uint8Array ? input : new Uint8Array(input);
  const asIs = (dur = 0, codec = '') => ({ bytes: b, dur, codec, flat: false });
  try {
    const d = new DataView(b.buffer, b.byteOffset, b.byteLength), top = boxes(b);
    if (top[0]?.type !== 'ftyp') return asIs();
    const moov = top.find(x => x.type === 'moov');
    if (!moov) return asIs();
    const mk = kids(b, moov), traks = mk.filter(x => x.type === 'trak');
    if (traks.length !== 1) return asIs();
    const trak = traks[0], tk = kids(b, trak);
    const mdia = tk.find(x => x.type === 'mdia'), mdiaK = mdia ? kids(b, mdia) : [];
    const mdhd = mdiaK.find(x => x.type === 'mdhd'), hdlr = mdiaK.find(x => x.type === 'hdlr');
    const stbl = find(b, mdiaK, ['minf', 'stbl']), stsd = stbl && kids(b, stbl).find(x => x.type === 'stsd');
    if (!mdhd || !hdlr || !stsd) return asIs();
    const codec = codecOf(b, stsd), { scale, dur: mdur } = mdhdOf(b, d, mdhd);
    if (!scale) return asIs(0, codec);
    const moofs = top.filter(x => x.type === 'moof');
    if (!moofs.length) return asIs(mdur / scale, codec);                       // already plain

    // Defaults from trex (moov/mvex), then per fragment from tfhd.
    let trexDur = 0, trexSize = 0;
    const trex = find(b, mk, ['mvex', 'trex']);
    if (trex) { trexDur = d.getUint32(trex.head + 12); trexSize = d.getUint32(trex.head + 16); }
    const sizes = [], durs = [], parts = [];
    for (const moof of moofs) {
      for (const traf of kids(b, moof).filter(x => x.type === 'traf')) {
        const tf = kids(b, traf), tfhd = tf.find(x => x.type === 'tfhd');
        if (!tfhd) continue;
        const fl = d.getUint32(tfhd.head) & 0xffffff;
        let o = tfhd.head + 8, base = moof.start, defDur = trexDur, defSize = trexSize;
        if (fl & 0x1) { base = d.getUint32(o) * 2 ** 32 + d.getUint32(o + 4); o += 8; }
        if (fl & 0x2) o += 4;
        if (fl & 0x8) { defDur = d.getUint32(o); o += 4; }
        if (fl & 0x10) { defSize = d.getUint32(o); o += 4; }
        let next = base;                                                         // a second trun goes on where the first ended
        for (const trun of tf.filter(x => x.type === 'trun')) {
          const tfl = d.getUint32(trun.head) & 0xffffff, n = d.getUint32(trun.head + 4);
          let q = trun.head + 8, at = next;
          if (tfl & 0x1) { at = base + d.getInt32(q); q += 4; }
          if (tfl & 0x4) q += 4;
          for (let i = 0; i < n && q <= trun.end; i++) {
            let sd = defDur, ss = defSize;
            if (tfl & 0x100) { sd = d.getUint32(q); q += 4; }
            if (tfl & 0x200) { ss = d.getUint32(q); q += 4; }
            if (tfl & 0x400) q += 4;
            if (tfl & 0x800) q += 4;
            if (at + ss > b.length) break;                                       // cut off: keep the whole samples only
            sizes.push(ss); durs.push(sd); parts.push([at, ss]); at += ss;
          }
          next = at;
        }
      }
    }
    const total = durs.reduce((a, x) => a + x, 0);
    if (!sizes.length || !total) return asIs(mdur / scale, codec);

    // Write the plain file.
    const box = (type, ...body) => { const len = 8 + body.reduce((a, x) => a + x.length, 0), h = new Uint8Array(8);
      new DataView(h.buffer).setUint32(0, len); for (let i = 0; i < 4; i++) h[4 + i] = type.charCodeAt(i); return cat([h, ...body]); };
    const u32s = (...v) => { const o = new Uint8Array(v.length * 4), dv = new DataView(o.buffer); v.forEach((x, i) => dv.setUint32(i * 4, x)); return o; };
    const u16s = (...v) => { const o = new Uint8Array(v.length * 2), dv = new DataView(o.buffer); v.forEach((x, i) => dv.setUint16(i * 2, x)); return o; };
    const raw = x => b.subarray(x.start, x.end);
    const matrix = u32s(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
    const ftyp = box('ftyp', new Uint8Array([...'M4A '].map(c => c.charCodeAt(0))), u32s(0), new Uint8Array([...'M4A mp42isom'].map(c => c.charCodeAt(0))));
    const mvhd = box('mvhd', u32s(0, 0, 0, scale, total, 0x10000), u16s(0x100, 0), u32s(0, 0), matrix, u32s(0, 0, 0, 0, 0, 0, 2));
    const tkhd = box('tkhd', u32s(3, 0, 0, 1, 0, total, 0, 0), u16s(0, 0, 0x100, 0), matrix, u32s(0, 0));
    const lang = b.subarray(mdhd.head + (b[mdhd.head] === 1 ? 32 : 20), mdhd.head + (b[mdhd.head] === 1 ? 34 : 22));
    const mdhdN = box('mdhd', u32s(0, 0, 0, scale, total), lang, u16s(0));
    const runs = [];
    for (const x of durs) { const r = runs[runs.length - 1]; if (r && r[1] === x) r[0]++; else runs.push([1, x]); }
    const stts = box('stts', u32s(0, runs.length, ...runs.flat()));
    const stsc = box('stsc', u32s(0, 1, 1, sizes.length, 1));
    const stsz = box('stsz', u32s(0, 0, sizes.length, ...sizes));
    const minfOld = mdiaK.find(x => x.type === 'minf'), minfK = kids(b, minfOld);
    const smhd = minfK.find(x => x.type === 'smhd'), dinf = minfK.find(x => x.type === 'dinf');
    const smhdN = smhd ? raw(smhd) : box('smhd', u32s(0, 0));
    const dinfN = dinf ? raw(dinf) : box('dinf', box('dref', u32s(0, 1), box('url ', u32s(1))));
    const mdatLen = 8 + sizes.reduce((a, x) => a + x, 0);
    // stco needs the mdat's place, which needs the moov's length: build with 0, then set it.
    const build = off => {
      const stbl2 = box('stbl', raw(stsd), stts, stsc, stsz, box('stco', u32s(0, 1, off)));
      const moov2 = box('moov', mvhd, box('trak', tkhd, box('mdia', mdhdN, raw(hdlr), box('minf', smhdN, dinfN, stbl2))));
      return moov2;
    };
    const moovLen = build(0).length, moovN = build(ftyp.length + moovLen + 8);
    if (mdatLen > 0xffffffff) return asIs(mdur / scale, codec);
    const out = new Uint8Array(ftyp.length + moovN.length + mdatLen);
    let p = 0;
    out.set(ftyp, p); p += ftyp.length;
    out.set(moovN, p); p += moovN.length;
    new DataView(out.buffer).setUint32(p, mdatLen); out.set([0x6d, 0x64, 0x61, 0x74], p + 4); p += 8;
    for (const [at, n] of parts) { out.set(b.subarray(at, at + n), p); p += n; }
    return { bytes: out, dur: total / scale, codec, flat: true };
  } catch { return asIs(); }
}

function cat(list) {
  const out = new Uint8Array(list.reduce((a, x) => a + x.length, 0));
  let p = 0;
  for (const x of list) { out.set(x, p); p += x.length; }
  return out;
}
