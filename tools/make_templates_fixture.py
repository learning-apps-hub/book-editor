#!/usr/bin/env python3
"""The parity fixture for site/templates.js: eBooks' book_layout.py (and the series set-up in its app) run over
every template on made-up books.

Usage: <eBooks venv python> tools/make_templates_fixture.py <eBooks folder> [out.json]
Needs eBooks' venv (PIL, Playwright: book_layout.measure lays the text out in Chromium). Run by tools/sync_kit.sh;
site/tests/templates.test.mjs runs the same inputs through the JS port and compares. Made-up words only, no book
content. Default out: site/tests/fixtures/templates-parity.json.
"""
import json
import re
import sys
import tempfile
from pathlib import Path

from PIL import Image

EB = Path(sys.argv[1]).resolve()
HERE = Path(__file__).resolve().parent.parent
OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else HERE / 'site/tests/fixtures/templates-parity.json'
sys.path[:0] = [str(EB / 'books/tools'), str(EB / 'app')]
import book_layout as BL  # noqa: E402
from factory import newseries  # noqa: E402
from factory import languages as LG  # noqa: E402

base = json.loads((HERE / 'site/kit/base-look.json').read_text('utf-8'))
templates = json.loads((HERE / 'site/kit/templates.json').read_text('utf-8'))['templates']
# Settings no template has yet, so every branch of resolve and the page list is covered.
EXTRAS = [
    {'id': 'x-one-half', 'settings': {'arrangement': 'one_page', 'picture_size': 0.7, 'picture_sizes': {'2': 0.5, '3': 0.7, 'x': 1}}},
    {'id': 'x-one-fit', 'settings': {'page': {'w': 250, 'h': 180}, 'arrangement': 'one_page', 'picture_width': 'fit',
                                     'picture_size': 'big', 'picture_sizes': {'1': 0.6}}},
    {'id': 'x-separate', 'settings': {'language_pages': 'separate', 'body_pt': 16}},
    {'id': 'x-booklet-sep', 'settings': {'page': {'w': 297, 'h': 210}, 'arrangement': 'booklet', 'language_pages': 'separate'}},
    {'id': 'x-nomain', 'settings': {'arrangement': 'one_page', 'pictures': {'main': 'none'}, 'opening': ['belongs', 'x'],
                                    'closing': ['end']}},
    {'id': 'x-picture-page', 'settings': {'arrangement': 'picture_page', 'page': {'w': 200, 'h': 200},
                                          'theme': {'title': 'aa3300', 'body': 'nope', 'accent': '003366', 'font': 'andika'}}},
    {'id': 'x-old', 'settings': {'picture_style': 'lineart', 'small_pictures': False, 'covers': {'front': 'line', 'back': 'grey'},
                                 'languages': ['zh', 'en', 'xx'], 'formats': ['pptx', 'pdf']}},
    {'id': 'x-epub', 'settings': {'formats': ['epub'], 'language_pages': 'separate', 'page': {'w': 100, 'h': 100}}},
    {'id': 'x-parts', 'settings': {'parts': {'song': {'font': 'nunito', 'size_pt': 15, 'colour': 'aa3300', 'align': 'center',
                                                       'place': 'picture-top'}, 'body': {'size_pt': 99, 'align': 'justify', 'place': 'picture-bottom'},
                                              'Bad': {'colour': '123456'}, 'bad': 'x'}, 'title_pt': 20,
                                    'covers': {'name': True}}},
    {'id': 'x-over-parts', 'settings': {'arrangement': 'picture_text', 'pictures': {'main': 'colouring'},
                                        'parts': {'song': {'place': 'picture-top', 'font': 'andika'},
                                                  'body': {'place': 'picture-bottom', 'colour': '123456'}},
                                        'theme': {'font': 'nunito'}}},
    # no main pictures in a booklet: odd page counts, so The End gets blank pages after it
    {'id': 'x-booklet-nomain', 'settings': {'page': {'w': 297, 'h': 210}, 'arrangement': 'booklet', 'pictures': {'main': 'none'},
                                            'language_pages': 'separate'}},
    {'id': 'x-square', 'settings': {'page': {'w': 180, 'h': 180}, 'body_pt': 13}},
]

WORDS = ['moss', 'pebble', 'lantern', 'kettle', 'ribbon', 'meadow', 'button', 'puddle', 'cloud', 'teapot', 'acorn', 'feather']
HAN = '小石头在山坡上慢慢地滚着它看见一朵云和一只茶壶'


def text(code, n, long=False):
    k = 140 if long else 22
    if code == 'zh':
        return ''.join(HAN[(i * 7 + n) % len(HAN)] for i in range(k * 3)) + '。'
    return ' '.join(WORDS[(i * 5 + n) % len(WORDS)] for i in range(k)).capitalize() + '.'


def book_spec(name, codes, n, ratio, vignettes, back, parts=(), long=(), main=(), lineart=(), child=None, own=None):
    spreads = []
    for i in range(1, n + 1):
        sp = {'number': i, 'title': {c: f'{c.upper()} part {i}' for c in codes},
              'text': {c: text(c, i, i in long) for c in codes}}
        if i in parts:
            # split at a word, so the parts still add up to the text and eBooks prints them
            cut = {c: sp['text'][c].index(' ', 25) for c in codes}
            sp['parts'] = [{'part': 'song', 'text': {c: sp['text'][c][:cut[c]] for c in codes}},
                           {'part': 'body', 'text': {c: sp['text'][c][cut[c] + 1:] for c in codes}}]
        spreads.append(sp)
    art = {'cover.png': (300, 424)}
    for i in range(1, n + 1):
        art[f'main-{i:02d}.png' if i in main else f'spread-{i:02d}.png'] = ratio
    for i in vignettes:
        art[f'vignette-{i:02d}.png'] = (200, 160)
    for i in lineart:
        art[f'lineart/spread-{i:02d}.png'] = ratio
    if back:
        art['back-cover.png'] = back
        art['lineart/back-cover.png'] = back
    art['lineart/cover.png'] = (300, 424)
    title = {c: f'{c.upper()} <{name}> & "book"' for c in codes}
    if name == 'c':
        title = {}          # no title: the cover and title page print no lines
    return {'name': name, 'codes': codes, 'title': title, 'spreads': spreads, 'art': art, 'child': child, 'own': own}


BOOKS = [
    book_spec('a', ['en', 'zh', 'pl'], 4, (300, 400), [1, 3], (210, 297), lineart=[1]),
    book_spec('b', ['en', 'fr'], 3, (400, 300), [1, 2], None, parts=[2], main=[3], child='Mo & "Li"'),
    book_spec('c', ['zh'], 2, (300, 300), [1, 2], (400, 200), long=[1]),
    # Three Latin columns with the same words: equal room, so the middle column takes the small picture.
    # ... and its own layout.json over the series (labels shown, a heading left, pages not plain white).
    book_spec('d', ['en', 'fr', 'de'], 3, (300, 400), [1, 2], (297, 420),
              own={'template': {'right_page': {'show_labels': True, 'heading_align': 'left', 'plain_white': False}},
                   'sizes_pt': {'label': 11}}),
]


def logical(p):
    """A prepared picture's path → the logical name Book Editor uses (spread-01, cover, back-cover, vignette-01)."""
    stem = Path(str(p)).stem
    stem = re.sub(r'-(colour|line|grey|placeholder)$', '', stem)
    return re.sub(r'-\d+x\d+$', '', stem)


def page_out(p):
    out = {}
    for k, v in p.items():
        if k == 's' or v is None:
            continue
        out[k] = logical(v) if k in ('art', 'vignette') else v
    return out


def series_for(b):
    d = newseries.series_data(EB / 'books', 'Look ' + b['name'], b['codes'], 'cinderella-portrait', None, catalog=LG.BUILTIN)
    for k in ('series', 'name', 'fonts', 'notes'):
        d.pop(k)
    return strip(d)


def strip(o):
    """As tools/sync_templates.py: the prose fields of a look are not in the kit."""
    return {k: strip(v) for k, v in o.items() if k not in ('content', 'notes', 'vignette_style', 'approved_layout')} \
        if isinstance(o, dict) else o


measured = []
real_measure = BL.measure


def recording(b, pages):
    out = real_measure(b, pages)
    measured.append([{k: x[k] for k in ('spread', 'lang', 'need_mm')} for x in out])
    return out


BL.measure = recording

out = {'base': base, 'catalog': LG.BUILTIN, 'books': [], 'cases': []}
with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    for b in BOOKS:
        series = series_for(b)
        sdir = root / 'series' / f'look-{b["name"]}'
        sdir.mkdir(parents=True)
        (sdir / 'series.json').write_text(json.dumps(series, ensure_ascii=False), 'utf-8')
        bd = root / b['name']
        (bd / 'source/layouts').mkdir(parents=True)
        (bd / 'artwork/lineart').mkdir(parents=True)
        (bd / 'source/page-text.json').write_text(json.dumps(b['spreads'], ensure_ascii=False), 'utf-8')
        if b['own']:
            (bd / 'source/layout.json').write_text(json.dumps(b['own']), 'utf-8')
        meta = {'title': b['title']} | ({'child_name': b['child']} if b['child'] else {})
        (bd / 'source/book.json').write_text(json.dumps(meta, ensure_ascii=False), 'utf-8')
        for f, (w, h) in b['art'].items():
            Image.new('RGB', (w, h), (200, 180, 160)).save(bd / 'artwork' / f)
        art = {re.sub(r'\.png$', '', f): list(wh) for f, wh in b['art'].items()}
        out['books'].append({'name': b['name'], 'codes': b['codes'], 'title': b['title'], 'child_name': b['child'], 'own': b['own'], 'spreads': b['spreads'],
                             'art': art, 'series': series})
        for t in templates + EXTRAS:
            (bd / 'source/layouts' / f'{t["id"]}.json').write_text(
                json.dumps({'name': t['id'], 'template': t['id'], 'settings': t['settings']}), 'utf-8')
            measured.clear()
            book = BL.Book(root, b['name'], series=f'look-{b["name"]}', layout=t['id'])
            out['cases'].append({'book': b['name'], 'template': t['id'], 'settings': t['settings'],
                                 'art_ratio': book._art_ratio(), 's': book.s,
                                 'pages': [page_out(p) for p in book.pages], 'missing': book.missing,
                                 'misfit': book.misfit, 'need': measured[0] if measured else [],
                                 'vignettes': {str(k): v for k, v in book.vignettes.items()},
                                 'css': book.css(lambda f: 'font:' + f),
                                 'markup': [book.page_markup(p, lambda path: 'img:' + logical(path)) for p in book.pages]})

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n')
print(f'{OUT}: {OUT.stat().st_size:,} bytes, {len(out["cases"])} cases')
