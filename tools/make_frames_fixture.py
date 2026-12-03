#!/usr/bin/env python3
"""The parity fixture for site/frames-page.js: eBooks' frames.py run over many inputs.

Usage: python3 tools/make_frames_fixture.py <eBooks books/tools dir> [out.json]
Default out: site/tests/fixtures/frames-parity.json. Run by tools/sync_kit.sh with each kit sync;
tests/frames.test.mjs runs the same inputs through the JS port and compares. Made-up words only.
"""
import json
import random
import sys
from pathlib import Path

tools = Path(sys.argv[1]).resolve()
sys.path.insert(0, str(tools))
import frames as F  # noqa: E402

OUT = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).resolve().parent.parent / 'site/tests/fixtures/frames-parity.json'
rnd = random.Random(20261203)
SP = F.spec({})
SIZES = [(s['w'], s['h']) for s in SP['sizes']] + [(123.4, 301), (100, 100), (320, 145.5)]


def err(fn):
    try:
        return {'ok': fn()}
    except F.FramesError as e:
        return {'error': str(e)}


out = {'kit': json.loads((tools / 'frames_cases.json').read_text())}

# Python's numbers
vals = [0.25, 0.75, 1.25, 2.5, 2.75, -0.25, -2.5, 10.125, 33.3333, 147.75, 0.1 + 0.2, 0.0625, 2.675, 1.0005,
        126.6665, -0.0004, 0.0, 999.9995, 1e-5, 123456.7, 1234567.0, 0.000123456, 5.5e-05]
vals += [round(rnd.uniform(-400, 400), rnd.randint(0, 6)) for _ in range(150)]
vals += [rnd.uniform(-400, 400) for _ in range(100)]
out['round'] = [[v, n, round(v, n)] for v in vals for n in (0, 1, 3)]
out['half'] = [[v, F.half(v)] for v in vals]
out['g'] = [[v, f'{v:g}'] for v in vals + [-0.0, 1e6, 999999.5, 100.0, 285.0, -100.0, 1266.667, 0.0001]]
out['escape'] = [[t, F.html.escape(t, quote=True)] for t in ['a & b', '<i>"x"</i>', "it's", '红球 & 🎈']]

# crop boxes
crops = []
for _ in range(200):
    w, h = rnd.choice([20, 47.5, 100, 190, 210, 303]), rnd.choice([20, 63, 120, 148, 297])
    iw, ih = rnd.choice([500, 1000, 1999, 2000, 3000, 4032]), rnd.choice([375, 500, 1500, 2000, 3024])
    fit = rnd.choice(F.FITS)
    crop = rnd.choice([None, {'cx': round(rnd.random(), 3), 'cy': round(rnd.random(), 3), 'zoom': rnd.choice([1, 1.5, 2.25, 4, 5])},
                       {'cx': 0, 'cy': 1}, {}])
    crops.append({'args': [w, h, iw, ih, fit, crop], 'box': list(F.crop_box(w, h, iw, ih, fit, crop))})
out['crop'] = crops

# clamp
cl = []
for _ in range(300):
    W, H = rnd.choice(SIZES)
    f = {'id': 'f1', 'kind': rnd.choice(F.KINDS), 'x': rnd.uniform(-30, W + 30), 'y': rnd.uniform(-30, H + 30),
         'w': rnd.choice([rnd.uniform(1, W + 40), 20.25, 19.75, W]), 'h': rnd.choice([rnd.uniform(1, H + 40), 20.75, H + 6])}
    cl.append({'args': [f, W, H], 'out': F.clamp(f, W, H, SP)})
out['clamp'] = cl

# pages
out['new_page'] = [{'args': [d['id'], W, H, d['role']], 'out': F.new_page(SP, d['id'], W, H, d['role'])}
                   for d in SP['designs'] for W, H in SIZES]
out['first_pages'] = [{'args': [sp, W, H, hb], 'out': F.first_pages(SP, sp, W, H, hb)}
                      for sp in ([], [1], [1, 2, 3, 4, 5], [3, 7, 12]) for W, H in SIZES for hb in (True, False)]
base = F.first_pages(SP, [1, 2, 3], 210, 210)
cases = [(base, [1, 2, 3, 4, 5], []), (base[1:], [1, 2, 3], []), (base[:-1], [1, 2, 3, 4], [4]),
         ([], [1, 2], []), ([base[2]], [1, 2, 3], [1]), (base, [1, 2, 3, 4, 5, 6, 7], [5, 6])]
out['complete'] = [{'args': [p, s, 210, 210, h], 'out': F.complete(json.loads(json.dumps(p)), s, SP, 210, 210, h)} for p, s, h in cases]
out['scale'] = [{'args': [base, 210, 210, W, H], 'out': F.scale(base, 210, 210, W, H, SP)} for W, H in SIZES]

# check_pages: good and bad
good = F.first_pages(SP, [1, 2], 148, 210)
good[1]['frames'][0].update(photo='p-7k2m.jpg', fit='contain', crop={'cx': 0.2, 'cy': 0.9, 'zoom': 2})
good[1]['frames'][1].update(text={'en': 'One\r\ntwo', 'zh': '红球'}, colour='#B03020', align='left')
good[2]['background'] = '#FFFAF2'


def bad(change):
    p = json.loads(json.dumps(good))
    change(p)
    return p


bads = [
    bad(lambda p: p[1].update(id='Page 1')), bad(lambda p: p[2].update(id=p[1]['id'])), bad(lambda p: p[1].update(role='middle')),
    bad(lambda p: p[1].update(background='red')), bad(lambda p: p[1].update(spread=-1)), bad(lambda p: p[1].update(spread=True)),
    bad(lambda p: p[1]['frames'].append({'id': 'f9', 'kind': 'video'})),
    bad(lambda p: p[1]['frames'][1].update(id='x1')), bad(lambda p: p[1]['frames'][1].update(id='f1')),
    bad(lambda p: p[1]['frames'][0].update(art='spread-1')), bad(lambda p: p[1]['frames'][0].update(photo='../a.jpg')),
    bad(lambda p: p[1]['frames'][0].update(fit='stretch')), bad(lambda p: p[1]['frames'][0].update(crop={'zoom': 5})),
    bad(lambda p: p[1]['frames'][0].update(crop={'cx': 'a'})), bad(lambda p: p[1]['frames'][0].update(x=True)),
    bad(lambda p: p[1]['frames'][1].update({'from': {'spread': 1, 'x': 2}})), bad(lambda p: p[1]['frames'][1].update(text={'EN': 'a'})),
    bad(lambda p: p[1]['frames'][1].update(text={'en': 'a' * 4001})), bad(lambda p: p[1]['frames'][1].update(colour='#12345')),
    bad(lambda p: p[1]['frames'][1].update(style='caption')), bad(lambda p: p[1]['frames'][1].update(align='justify')),
    bad(lambda p: p[1]['frames'].extend([{'id': f'f{i}', 'kind': 'photo', 'x': 0, 'y': 0, 'w': 30, 'h': 30} for i in range(5, 9)])),
    bad(lambda p: p[1]['frames'].extend([{'id': f'f{i}', 'kind': 'text', 'x': 0, 'y': 0, 'w': 30, 'h': 30} for i in range(5, 7)])),
    bad(lambda p: p.pop(0)), bad(lambda p: p.reverse()), bad(lambda p: p.insert(1, json.loads(json.dumps(p[0])) | {'id': 'pg-c2'})),
    [], [1], 'pages',
]
out['check_pages'] = [{'args': [good, 148, 210], 'res': err(lambda: F.check_pages(good, SP, 148, 210))}]
out['check_pages'] += [{'args': [b, 148, 210], 'res': err(lambda b=b: F.check_pages(b, SP, 148, 210))} for b in bads]
out['check_pages'] += [{'args': [good, W, H], 'res': err(lambda W=W, H=H: F.check_pages(good, SP, W, H))} for W, H in [(99, 210), (148, 321), (148.25, 210.75)]]
out['spec'] = [{'args': s, 'out': F.spec(s)} for s in [{}, {'frames': {'margin_mm': 15}}, {'frames': {'limits': {'photo': 2}}},
                                                         {'frames': {'nope': 1, 'bleed_mm': 0}}, {'frames': 'x'}, None]]
out['check_spec'] = [{'args': s, 'res': err(lambda s=s: F.check_spec(s))} for s in [
    {'margin_mm': 12}, {'margin_mm': 41}, {'nope': 1}, {'designs': []}, {'designs': [{'id': 'A', 'role': 'inside', 'frames': []}]},
    {'designs': [{'id': 'a', 'role': 'inside', 'frames': [{'kind': 'photo', 'x': 0, 'y': 0, 'w': 1.2, 'h': 1}]}]},
    {'designs': [{'id': 'a', 'role': 'inside', 'frames': [{'kind': 'text', 'x': 0, 'y': 0, 'w': 1, 'h': 1}]}]}, 'x']]
out['empty'] = {'args': good, 'out': F.empty(good)}

# page markup
spreads = [{'number': n, 'title': {'en': f'Part {n}', 'zh': f'第{n}部分'}, 'text': {'en': f"Line one of {n}.\nIt's <two> & more", 'zh': '一个红球滚下山坡。'}}
           for n in (1, 2, 3)]
title = {'en': 'The Red Ball', 'zh': '红球'}
pics = {'cover': ['pictures/cover.png', 3000, 2000], 'spread-01': ['pictures/spread-01.png', 2000, 3000],
        'spread-02': ['pictures/spread-02.png', 1999, 1501], 'p-7k2m.jpg': ['photos/p-7k2m.jpg?v=1&x="2"', 4032, 3024]}
langs = [{'code': 'en', 'script': 'latin'}, {'code': 'zh', 'script': 'han'}]
LH = {'latin': 1.45, 'han': 1.6}


def ctx(lg, sizes):
    return {'langs': lg, 'sizes': sizes, 'colours': {'title': '2B2B2B', 'body': '333333'}, 'line_height': lambda l: LH[l['script']],
            'picture': lambda f: pics.get(f.get('photo') or f.get('art') or ''), 'words': lambda f, c: F.words_for(f, c, spreads, title)}


pages = F.first_pages(SP, [1, 2, 3], 210, 210)
pages[1]['frames'][0]['crop'] = {'cx': 0.3, 'cy': 0.1, 'zoom': 2.5}
pages[2]['frames'][0].update(photo='p-7k2m.jpg', fit='contain')
pages[2]['frames'][1]['text'] = {'en': 'Her own <words> & "more"'}
pages[3]['frames'].reverse()
pages.append(F.new_page(SP, 'photo-full', 210, 210, 'inside', spread=2, art='spread-02', words={'spread': 2}, pid='pg-x'))
pages.append(F.new_page(SP, 'two-photos', 210, 210, 'inside', pid='pg-y'))
pages[-1]['background'] = '#FFFAF2'
html_cases = []
for lg in (langs, langs[:1], langs[1:], []):
    for sizes in ({'title': 28, 'body': 16}, {'title': 20, 'body': 18.5}):
        html_cases.append({'langs': lg, 'sizes': sizes, 'pages': pages,
                           'html': [F.page_html(p, ctx(lg, sizes)) for p in pages]})
out['page_html'] = {'spreads': spreads, 'title': title, 'pictures': pics, 'line_height': LH,
                    'colours': {'title': '2B2B2B', 'body': '333333'}, 'cases': html_cases}

OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')) + '\n')
print(f'{OUT}: {OUT.stat().st_size:,} bytes')
