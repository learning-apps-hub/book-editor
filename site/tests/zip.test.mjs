// node site/tests/zip.test.mjs — the store-only zip writer (site/zip.js) for the Apple Books file, read back by unzip.js.
import assert from 'node:assert/strict';
import { crc32, zipStore } from '../zip.js';
import { readZip } from '../unzip.js';

let n = 0; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const enc = new TextEncoder(), dec = new TextDecoder();

eq(crc32(enc.encode('123456789')), 0xcbf43926, 'CRC-32 check value');
eq(crc32(new Uint8Array(0)), 0, 'CRC-32 of nothing');

const pic = Uint8Array.from({ length: 5000 }, (_, i) => (i * 7) & 0xff);
const z = zipStore([{ path: 'mimetype', bytes: 'application/epub+zip' }, { path: 'OEBPS/book.opf', bytes: '<package/>' },
  { path: 'OEBPS/img/页.png', bytes: pic }]);
// mimetype: the first entry, stored, no extra field, its name and content at the fixed places an ePUB reader looks
eq(dec.decode(z.subarray(30, 38)), 'mimetype', 'mimetype name at 30');
eq(dec.decode(z.subarray(38, 58)), 'application/epub+zip', 'mimetype content at 38');
const d = new DataView(z.buffer);
eq([d.getUint32(0, true), d.getUint16(8, true), d.getUint16(28, true)], [0x04034b50, 0, 0], 'local header, stored, no extra');
eq(d.getUint16(6, true), 0, 'plain ASCII name: no flags');
const files = await readZip(new Blob([z]));
eq([...files.keys()], ['mimetype', 'OEBPS/book.opf', 'OEBPS/img/页.png'], 'round trip: names in order, UTF-8 kept');
eq(dec.decode(await files.get('OEBPS/book.opf')()), '<package/>', 'text back');
eq(await files.get('OEBPS/img/页.png')(), pic, 'bytes back');
eq(zipStore([{ path: 'a', bytes: 'x' }]), zipStore([{ path: 'a', bytes: 'x' }]), 'same input → same bytes');

console.log(`zip: ${n} passed`);
