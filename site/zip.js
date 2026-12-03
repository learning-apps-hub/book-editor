// A small .zip writer, store only (no compression): for the Apple Books file (epub.js), whose pictures and voices are
// already packed. The first entry is written exactly as an ePUB needs its `mimetype`: stored, no extra field.
// Pure (tests: site/tests/zip.test.mjs, read back with unzip.js).

let TABLE = null;
/** CRC-32 (the zip one) of a Uint8Array. */
export function crc32(bytes) {
  if (!TABLE) {
    TABLE = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      TABLE[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const DOS_TIME = 0, DOS_DATE = (2026 - 1980) << 9 | 1 << 5 | 1;   // a fixed date: the same book gives the same bytes

/** [{ path, bytes: Uint8Array | string }] → the zip file as a Uint8Array. Names are UTF-8. */
export function zipStore(entries) {
  const enc = new TextEncoder(), files = entries.map(e => {
    const bytes = typeof e.bytes === 'string' ? enc.encode(e.bytes) : e.bytes;
    return { name: enc.encode(e.path), bytes, crc: crc32(bytes) };
  });
  let size = 22;
  for (const f of files) size += 30 + f.name.length + f.bytes.length + 46 + f.name.length;
  if (size > 0xffffffff || files.length > 0xffff) throw new Error('zip-too-big');
  const out = new Uint8Array(size), d = new DataView(out.buffer);
  let p = 0;
  const u16 = v => { d.setUint16(p, v, true); p += 2; }, u32 = v => { d.setUint32(p, v, true); p += 4; };
  const head = (f, central) => {
    u16(20); u16(f.name.length && /[^\x20-\x7e]/.test(new TextDecoder().decode(f.name)) ? 0x0800 : 0); u16(0);   // version, UTF-8 flag only when needed, stored
    u16(DOS_TIME); u16(DOS_DATE); u32(f.crc); u32(f.bytes.length); u32(f.bytes.length); u16(f.name.length); u16(0);
    if (central) { u16(0); u16(0); u16(0); u32(0); u32(f.at); }
    out.set(f.name, p); p += f.name.length;
  };
  for (const f of files) {
    f.at = p;
    u32(0x04034b50); head(f, false);
    out.set(f.bytes, p); p += f.bytes.length;
  }
  const cd = p;
  for (const f of files) { u32(0x02014b50); u16(20); head(f, true); }
  const cdSize = p - cd;
  u32(0x06054b50); u16(0); u16(0); u16(files.length); u16(files.length); u32(cdSize); u32(cd); u16(0);
  return out;
}
