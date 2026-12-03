"""Regenerate the offline UI font from a local Noto Sans SC variable TTF. Requires fontTools."""
import argparse
from pathlib import Path
import string

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

ap = argparse.ArgumentParser(description=__doc__)
ap.add_argument('--source', required=True, type=Path, help='unmodified Noto Sans SC variable TTF')
ap.add_argument('--out', required=True, type=Path, help='new output file, never an existing font')
args = ap.parse_args()
if args.out.exists():
    ap.error('Choose a new output path; compare the result before replacing a checked-in font')
root = Path(__file__).resolve().parents[2] / 'games/sunpatch'
text = string.printable + ''.join(p.read_text() for p in (root/'assets').glob('*.ts'))
font = TTFont(args.source)
if font['name'].getDebugName(1) != 'Noto Sans SC':
    ap.error('Expected Noto Sans SC; this script does not license other fonts')
opts = subset.Options()
opts.name_IDs = ['*']
opts.layout_features = []
sub = subset.Subsetter(options=opts)
sub.populate(text=text)
sub.subset(font)
font = instantiateVariableFont(font, {'wght':510}, inplace=True)
names = {1:'Sunpatch Type', 2:'Regular', 3:'SunpatchType-Regular', 4:'Sunpatch Type Regular',
         6:'SunpatchType-Regular', 16:'Sunpatch Type', 17:'Regular'}
for rec in font['name'].names:
    if rec.nameID in names:
        rec.string = names[rec.nameID].encode(rec.getEncoding())
font['name'].setName((root/'FONT-LICENSE.txt').read_text(), 13, 3, 1, 1033)
font.save(args.out)
missing = {ord(c) for c in text if '一' <= c <= '鿿'} - set(font.getBestCmap())
if missing:
    raise RuntimeError(f'Missing {len(missing)} Chinese glyphs')
print(f'Wrote {args.out.stat().st_size} bytes; all UI Chinese glyphs covered')
