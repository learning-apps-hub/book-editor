#!/usr/bin/env python3
"""eBooks' Layout settings option lists, read from its factory/web/app.js (stdin), written as JSON (argv[1]).

FONT_SETS (Fonts & colours sets), PAGES and SHEETS (page and booklet sheet sizes), PART_FONT (fonts of "Your own").
Run by sync_kit.sh. Stops when a list is not found or does not parse, so a changed eBooks app.js is noticed.
"""
import json, re, sys


def grab(src, name):
    m = re.search(r'^const ' + name + r' = (\[.*?\]);', src, re.M | re.S)
    if not m:
        sys.exit(f'sync_layout_options: const {name} not found in eBooks app.js')
    return m.group(1)


def js_list(text, env=None):
    for k, v in (env or {}).items():
        text = text.replace(k, json.dumps(v))
    text = re.sub(r"'((?:[^'\\]|\\.)*)'", lambda m: json.dumps(m.group(1).replace("\\'", "'")), text)
    try:
        return json.loads(text)
    except ValueError as e:
        sys.exit(f'sync_layout_options: cannot read {text[:60]}…: {e}')


src = sys.stdin.read()
pages = js_list(grab(src, 'PAGES'))
out = {
    'font_sets': js_list(grab(src, 'FONT_SETS')),
    'pages': [{'id': p[0], 'name': p[1], 'w': p[2], 'h': p[3]} for p in pages],
    'sheets': [{'id': p[0], 'name': p[1], 'w': p[2], 'h': p[3]} for p in js_list(grab(src, 'SHEETS'), {f'PAGES[{i}]': p for i, p in enumerate(pages)})],
    'part_fonts': [{'id': k, 'name': n} for k, n in js_list(grab(src, 'PART_FONT'))],
}
if not (out['font_sets'] and out['pages'] and out['sheets'] and out['part_fonts']):
    sys.exit('sync_layout_options: an empty list')
with open(sys.argv[1], 'w') as f:
    json.dump(out, f, ensure_ascii=False, indent=1)
    f.write('\n')
