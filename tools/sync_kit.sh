#!/usr/bin/env bash
# Copy eBooks' layout kit into site/kit/ verbatim (Standing rule: never edit the kit by hand; re-run on each eBooks
# layout release), write the own template, KIT.json, and the frames parity fixture, then run the frames tests.
# Usage: tools/sync_kit.sh [<eBooks folder>] [<release tag>]   (defaults: the eBooks checkout beside this app's project
# folder; its newest v* tag). frames.js comes from the tag in eBooks' app repo; books/tools (patched at each eBooks
# release, no tags) from its committed tree, refused while it has changes.
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
eb="${1:-$here/../../eBooks}"
eb="$(cd "$eb" && pwd)"
tools="$eb/books/tools"
version="${2:-$(git -C "$eb/app" tag --list 'v*' --sort=-v:refname | head -1)}"
[ -n "$version" ] || { echo "no eBooks release tag" >&2; exit 1; }
if [ -n "$(git -C "$eb/books" status --porcelain -- tools templates)" ]; then echo "eBooks books/tools or templates has uncommitted changes: sync refused" >&2; exit 1; fi
commit="app $(git -C "$eb/app" rev-parse --short "$version^{commit}"), books $(git -C "$eb/books" rev-parse --short HEAD)"
kit="$here/site/kit"
mkdir -p "$kit"
git -C "$eb/app" show "$version:factory/web/frames.js" > "$kit/frames.js"
for f in frames.css frames_fit.js frames_cases.json; do
  [ -f "$tools/$f" ] || { echo "missing: $tools/$f" >&2; exit 1; }
  cp "$tools/$f" "$kit/"
done
python3 -B "$tools/frames.py" --template > "$kit/template-own.json"
python3 -B "$here/tools/sync_templates.py" "$eb/books/templates" "$kit"
git -C "$eb/app" show "$version:factory/web/app.js" | python3 -B "$here/tools/sync_layout_options.py" "$kit/layout-options.json"
(cd "$kit" && python3 - "$version" "$commit" <<'PY'
import hashlib, json, sys
from pathlib import Path
names = ['frames.js', 'frames.css', 'frames_fit.js', 'frames_cases.json', 'template-own.json', 'base-look.json', 'templates.json', 'layout-options.json']
files = {n: hashlib.sha256(Path(n).read_bytes()).hexdigest() for n in names}
Path('KIT.json').write_text(json.dumps({'from': 'eBooks', 'version': sys.argv[1], 'commit': sys.argv[2], 'files': files}, indent=1) + '\n')
PY
)
python3 -B "$here/tools/make_frames_fixture.py" "$tools"
"$eb/.venv/bin/python" -B "$here/tools/make_templates_fixture.py" "$eb"
"$eb/.venv/bin/python" -B "$here/tools/make_part_fonts.py" "$tools/fonts" "$here/site/fonts"
node "$here/tools/check_kit.mjs"
node "$here/site/tests/frames.test.mjs"
node "$here/site/tests/templates.test.mjs"
echo "kit synced from eBooks $version ($commit)"
