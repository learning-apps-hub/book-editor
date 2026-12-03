"""eBooks' part fonts (Nunito, Andika: fontsource latin + latin-ext, weight 400) as TrueType for Book Editor.

The browser and pdf.js must use the very same file: pdf.js cuts fonts with HarfBuzz, which cannot read WOFF2, so each
file is only unpacked (no glyph changed) into site/fonts/<name>.ttf. Run by tools/sync_kit.sh with eBooks' venv
(fontTools + brotli). Usage: make_part_fonts.py <eBooks books/tools/fonts folder> <site/fonts folder>
"""
import sys
from pathlib import Path
from fontTools.ttLib import TTFont

NAMES = [f'{fam}-{sub}-400-normal' for fam in ('nunito', 'andika') for sub in ('latin', 'latin-ext')]

src, out = Path(sys.argv[1]), Path(sys.argv[2])
for name in NAMES:
    font = TTFont(src / f'{name}.woff2')
    font.flavor = None
    font.save(out / f'{name}.ttf', reorderTables=True)
    print(f'{name}.ttf', (out / f'{name}.ttf').stat().st_size)
