// The layout kit in site/kit/ is eBooks' files as copied by tools/sync_kit.sh: fail when one was edited by hand.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const kit = join(dirname(fileURLToPath(import.meta.url)), '..', 'site', 'kit');
const want = JSON.parse(readFileSync(join(kit, 'KIT.json'), 'utf8'));
let bad = 0;
for (const [name, sha] of Object.entries(want.files)) {
  const got = createHash('sha256').update(readFileSync(join(kit, name))).digest('hex');
  if (got !== sha) { console.error(`kit/${name} differs from eBooks ${want.version}: re-run tools/sync_kit.sh, never edit the kit`); bad++; }
}
if (bad) process.exit(1);
console.log(`kit: ${Object.keys(want.files).length} files = eBooks ${want.version} (${want.commit})`);
