"""The home-screen icons of the web page, made from the page's tab icon (favicon.svg), and a check that the files are
what this makes.

The tab icon is the red seal of the game's header with the strokes of 山, drawn as four rounded bars (favicon.svg). A
browser that is asked to add the page to a home screen or an application list takes the icon from links in the page, and
it wants pictures, not the SVG:

  apple-touch-icon.png    180 by 180, opaque, the seal's red over the whole square: iOS rounds the corners itself, and
                          would show anything transparent as black.
  icon-192.png, icon-512.png
                          the seal as the tab shows it — the rounded square on nothing —, for the web app manifest
                          (Chrome asks for a 192 and a 512 one).
  icon-maskable-512.png   the red over the whole square with the strokes at 60 per cent of their size about the centre:
                          an Android launcher cuts its own shape out of a "maskable" icon and may drop what lies outside
                          a circle of 66 in 108; the strokes as drawn would lose their corners.

Nothing is drawn by hand here: the seal's size, its corner radius and its colour, the strokes' places and their colour are
read from the SVG, so a change to the tab icon reaches the home-screen icons, and --check says when it has not.

    <interpreter with Pillow> -I make-icons.py            writes the four files beside the SVG
    <interpreter with Pillow> -I make-icons.py --check    writes nothing; exits 1 when a file is missing or is not byte
                                                          for byte what this would write

The pictures are made the same way every time (masks at eight times the size, brought down by averaging, composited with
Pillow's alpha_composite), so the check is a comparison of bytes.
"""
import hashlib
import io
import re
import sys
from pathlib import Path

from PIL import Image, ImageDraw

SCALE = 8        # the masks are drawn at this multiple of the size of the picture, then averaged down
MASKABLE = 0.6   # the strokes of the maskable icon, as a share of their size, about the centre of the seal
# [file, size, the seal's red over the whole square, the strokes as a share of their size]
ICONS = (('apple-touch-icon.png', 180, True, 1.0), ('icon-192.png', 192, False, 1.0), ('icon-512.png', 512, False, 1.0),
         ('icon-maskable-512.png', 512, True, MASKABLE))


def shapes(svg):
    # What the tab icon draws: the side of its box, the seal (its corner radius and colour), the strokes (x, y, width, height,
    # corner radius) and their colour.
    box = re.search(r'viewBox="0 0 (\d+) (\d+)"', svg)
    seal = re.search(r'<rect width="(\d+)" height="(\d+)" rx="(\d+)" fill="(#[0-9a-f]{6})"/>', svg)
    group = re.search(r'<g fill="(#[0-9a-f]{6})">(.*?)</g>', svg, re.S)
    assert box and seal and group, 'the tab icon is not the seal with its strokes'
    strokes = [tuple(int(number) for number in found) for found in re.findall(r'<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" rx="(\d+)"/>', group.group(2))]
    side = int(box.group(1))
    assert side == int(box.group(2)) == int(seal.group(1)) == int(seal.group(2)) and len(strokes) == 4, (side, len(strokes))
    return side, int(seal.group(3)), seal.group(4), strokes, group.group(1)


def colour(word):
    assert re.fullmatch(r'#[0-9a-f]{6}', word), word
    return tuple(int(word[at:at + 2], 16) for at in (1, 3, 5))


def bar(draw, x, y, width, height, radius, unit, centre=None, factor=1.0):
    # A bar of the icon in a mask `unit` pixels to the unit, whole at factor 1, or of that share of its size about `centre`.
    left, top, right, bottom = x, y, x + width, y + height
    if centre is not None:
        left, top = centre + (left - centre) * factor, centre + (top - centre) * factor
        right, bottom = centre + (right - centre) * factor, centre + (bottom - centre) * factor
    draw.rounded_rectangle([round(left * unit), round(top * unit), round(right * unit) - 1, round(bottom * unit) - 1],
                           radius=max(1, round(radius * unit * factor)), fill=255)


def picture(svg, size, whole, factor):
    # One icon as a picture: the seal's colour where the seal is, the strokes' colour where the strokes are, nothing elsewhere.
    side, corner, seal_colour, strokes, stroke_colour = shapes(svg)
    big = size * SCALE
    unit = big / side
    seal = Image.new('L', (big, big), 0)
    drawing = ImageDraw.Draw(seal)
    if whole:
        drawing.rectangle([0, 0, big - 1, big - 1], fill=255)
    else:
        drawing.rounded_rectangle([0, 0, big - 1, big - 1], radius=round(corner * unit), fill=255)
    marks = Image.new('L', (big, big), 0)
    for stroke in strokes:
        bar(ImageDraw.Draw(marks), *stroke, unit, centre=None if factor == 1.0 else side / 2, factor=factor)
    page = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    for mask, tint in ((seal, seal_colour), (marks, stroke_colour)):
        layer = Image.new('RGBA', (size, size), colour(tint) + (255,))
        layer.putalpha(mask.resize((size, size), Image.BOX))
        page = Image.alpha_composite(page, layer)
    return page


def encoded(svg, size, whole, factor):
    out = io.BytesIO()
    picture(svg, size, whole, factor).save(out, format='PNG', compress_level=9)
    return out.getvalue()


def main(argv):
    assert len(argv) <= 2 and (not argv or argv == ['--check']), 'usage: make-icons.py [--check]'
    here = Path(sys.argv[0]).resolve().parent / 'web-mobile'  # the script as it was called, not __file__: the drivers' self-check reads this file like a driver and knows no __file__
    svg = (here / 'favicon.svg').read_text(encoding='utf-8')
    check = argv == ['--check']
    differ = 0
    for name, size, whole, factor in ICONS:
        made = encoded(svg, size, whole, factor)
        path = here / name
        if check:
            same = path.is_file() and path.read_bytes() == made
            differ += not same
            print(f'{name}: {"the file is what this makes" if same else "the file is not what this makes"} ({size}x{size}, sha256 {hashlib.sha256(made).hexdigest()[:16]}…)')
        else:
            path.write_bytes(made)
            print(f'{name}: written ({size}x{size}, {len(made)} bytes)')
    if check and differ:
        print(f'{differ} of {len(ICONS)} icons are not what favicon.svg makes: run make-icons.py without --check')
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
