#!/usr/bin/env python3
"""Write site/kit/base-look.json and site/kit/templates.json from eBooks' books/templates (B10, run by sync_kit.sh).

Usage: python3 tools/sync_templates.py <eBooks books/templates dir> <site/kit dir>
base-look = eBooks' default series look (cinderella-portrait.json); templates = layouts.json's templates as
{id, name, series, settings}, without the Kindle EPUB and the empty Custom one. Prose fields and the sample story
text are left out (the repo is public and holds no book content).
"""
import json
import sys
from pathlib import Path

src, kit = Path(sys.argv[1]), Path(sys.argv[2])
PROSE = {'content', 'notes', 'vignette_style', 'approved_layout'}
SKIP = {'kindle', 'custom'}


def strip(o):
    return {k: strip(v) for k, v in o.items() if k not in PROSE} if isinstance(o, dict) else o


look = strip(json.loads((src / 'cinderella-portrait.json').read_text('utf-8')))
(kit / 'base-look.json').write_text(json.dumps(look, ensure_ascii=False, indent=1) + '\n', 'utf-8')
keep = [{k: t[k] for k in ('id', 'name', 'series', 'settings') if k in t}
        for t in json.loads((src / 'layouts.json').read_text('utf-8'))['templates'] if t['id'] not in SKIP]
(kit / 'templates.json').write_text(json.dumps({'templates': keep}, ensure_ascii=False, indent=1) + '\n', 'utf-8')
print(f'base-look.json, templates.json: {len(keep)} templates')
