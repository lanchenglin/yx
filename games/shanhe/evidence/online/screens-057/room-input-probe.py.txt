"""Where the two labels of the room-code input stand in its box, read from the engine on a build.

A reading, not an acceptance run. One browser and a server of its own (a container with a new data directory: the lobby
needs an identity and nothing else — no room is made). The page is opened in the online mode, the network tab is tapped,
the labels of the input are read empty, a code is typed with the keyboard and they are read again; a picture is taken of
each. A label is read with its box as the engine leaves it: the centre of that box from the centre of the input, in design
units. What is found is said by centred_faults — a label shown more than one CSS pixel from the centre of the input, either
way — and kept in the receipt with the readings; the exit status is 0 when both readings were taken, whatever they say, 1
when one was not. The code typed is the sample of the page tests (UOVCRU): no room has it. Nothing is sent to the server
beyond what the page sends by itself when it connects.

From 053 it also reads, each in a picture of the input alone and by pixels (ink_of), where what is drawn in the input stands —
the placeholder while it is empty, the code the engine shows while it has the focus, the code after — and, while the
input has the focus, the input the engine itself shows over the canvas (its rect on the window, as the browser lays it
out), against the box of the input (html_input_faults). --dpr gives the window a device pixel ratio of 2 or 3.

From 054 the sample is typed in small letters, and what is drawn while it is typed is read for how wide and how high it is
(ink_span_of) with the text-transform of the engine's input: a code is to be seen in capitals while it is typed, as it is after
(capitals_faults; kept in the receipt under `capitals`, whatever it says). From 057 --code gives the six letters typed instead
of the sample, to read a letter whose shape hangs below the line, as the tail of a Q does in Arial; and where the letters stand
is read down of the line the full stems of the letters end on (ink_rows_of), which such a tail does not move.

Usage: python3 -I games/shanhe/test/room-input-probe.py --port 43154 --out <folder> [--viewport 360x640] [--mouse] [--dpr 1]
"""
import argparse
import json
import re
import sys
import time
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit
from PIL import Image
from playwright.sync_api import sync_playwright

PROBE = "() => globalThis.cc?.director?.getScene()?.getChildByName('Canvas')?.getComponent('ShanheGame')?.getSnapshot()"
# The input that is live and its two labels, each with the centre of its box from the centre of the input (design units:
# x to the right, y up). The labels are children of the input, whose anchor is its centre.
ROOM_LABELS = r"""() => {
    const boxes=[];
    (function walk(x){ if(x.name==='RoomCodeInput')boxes.push(x); for(const c of x.children)walk(c); })(cc.director.getScene());
    const node=boxes.find(n=>n.activeInHierarchy)||boxes[0]||null;
    if(!node)return null;
    const own=node.getComponent('cc.UITransform');
    return {box:[own.width,own.height],labels:node.getComponentsInChildren(cc.Label).map(l=>{
        const t=l.node.getComponent('cc.UITransform');
        return {name:l.node.name,text:l.string,active:l.node.activeInHierarchy,fontSize:l.fontSize,overflow:l.overflow,size:[t.width,t.height],
            verticalAlign:l.verticalAlign,horizontalAlign:l.horizontalAlign,lineHeight:l.lineHeight,
            off:[l.node.position.x-t.anchorX*t.width+t.width/2,l.node.position.y-t.anchorY*t.height+t.height/2]};
    })};
}"""
# From 053: where the live input is put (the centre of the input in the page's design coordinates, 780 by 1688, and its size
# there), and whether the page says it rights the input the engine shows over the canvas.
ROOM_INPUT = r"""() => {
    const boxes=[];
    (function walk(x){ if(x.name==='RoomCodeInput')boxes.push(x); for(const c of x.children)walk(c); })(cc.director.getScene());
    const node=boxes.find(n=>n.activeInHierarchy)||boxes[0]||null;
    const size=node?.getComponent('cc.UITransform')?.contentSize;
    return node && size ? {centre:[node.position.x+390,844-node.position.y],size:[size.width,size.height]} : null;
}"""
LIVE = r"""() => {
    const boxes=[];
    (function walk(x){ if(x.name==='RoomCodeInput')boxes.push(x); for(const c of x.children)walk(c); })(cc.director.getScene());
    const node=boxes.find(n=>n.activeInHierarchy)||null;
    return node ? {id:node.uuid,focused:['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)} : null;
}"""
SAMPLE = 'UOVCRU'


def centred_faults(labels, scale):
    """The labels of the room-code input that are shown and do not stand centred in its box: [the label's name, what it
    shows (its first twelve characters), how far in CSS pixels, x then y]. A label's `off` is the centre of its box from the
    centre of the input, in design units, as the engine leaves the label; `scale` is a design unit in CSS pixels. From 052:
    on the builds 012 to 051 the engine set the two labels at the top-left corner of the input, and a label left to the
    engine's default overflow took the size of its text there; from 052 the labels keep the box of the input and centre their
    text in it — the box the engine gives them is the input's, 2 narrower on the left and set 2 to the right: one design
    unit right of the centre. A label that is not shown is not read."""
    faults = []
    for label in labels or []:
        if not label['active']:
            continue
        css = [round(side * scale, 2) for side in label['off']]
        if abs(css[0]) > 1 or abs(css[1]) > 1:
            faults.append([label['name'], label['text'][:12], *css])
    return faults


# From 053: what is drawn in the room-code input is read from a picture of it, for the box of a label says nothing of where its
# text stands: until 052 the code typed stood at the top of the input while the box of its label, which both drivers read, was
# the box of the input (read by pixels on the 052 export: 34.8 design units above the middle). The drivers' self-check runs
# the three rules below on the readings they are known by.
INK_OFF = 2  # CSS pixels either way that what is drawn in the input may stand from its middle


def ink_pixels_of(pixels, width, box, ratio, inset=3):
    """The pixels of a picture of the room-code input that are ink, as ink_of and ink_span_of read them. `pixels` are the
    pixels of the picture in a row, each (red, green, blue), and `width` its width in pixels; `box` is the input in the
    picture, in CSS pixels (x, y, w, h), and `ratio` the pixels of the picture to a CSS pixel; `inset` CSS pixels of the edge
    of the input are left out, for its border and its rounded corners are not ink. The paper is the colour most of what is
    left has; a pixel a fifth darker than the paper is ink — the colour of the code and that of the placeholder both are,
    the shade of the border is not. None when nothing is left to read; nothing drawn when the list is empty."""
    x, y, w, h = box
    left, top, right, bottom = (int((side + (inset if at < 2 else -inset)) * ratio)
                                for at, side in enumerate((x, y, x + w, y + h)))  # the first two edges move in, the last two back
    tones = {}
    for row in range(top, bottom):
        for column in range(left, right):
            tone = pixels[row * width + column]
            tones[tone] = tones.get(tone, 0) + 1
    if not tones:
        return None
    paper = sum(max(tones, key=tones.get))
    return [(column, row) for row in range(top, bottom) for column in range(left, right)
            if sum(pixels[row * width + column]) < paper * 0.8]


def ink_rows_of(dark):
    """From 057: where the letters stand, down, of the pixels that are ink (ink_pixels_of): [the top, the bottom]. The top is
    the highest ink. The bottom is the lowest row a full stem ends on: a full stem is a column's unbroken run of ink that
    begins among the first quarter of the rows and is half the height of the ink at the least — the side of a B, the stem of a
    T, the left side of a Q. What hangs below the line is no stem: the tail of a Q in Arial begins low, and where it shares a
    column with the top of the letter, it is broken from it there. Where no column is a full stem — letters made of slopes
    alone, as A, V and X are —, the bottom is the lowest ink. Until 056 the smallest box around all the ink was taken: in the
    run 477 of 056 the tail of a Q drew the middle 2.1 CSS pixels down and the run stopped, the letters standing as in every
    other run. Tried on the thirty-two real pictures at hand when it was written (the runs 453, 454, 476, 477 and 478 of
    055 and 056, the probes 492 to 497 of 057): no reading is farther from the middle of the input than 0.78 CSS pixels,
    where the box drew 2.1 on seven of them (INK_OFF is 2). None when nothing is ink."""
    if not dark:
        return None
    rows = {}
    for column, row in dark:
        rows[column] = rows.get(column, set()) | {row}
    highest, lowest = min(min(ink) for ink in rows.values()), max(max(ink) for ink in rows.values())
    bottom = None
    for ink in rows.values():
        begin = None
        for row in range(highest, lowest + 2):
            if row in ink:
                if begin is None:
                    begin = row
            elif begin is not None:
                if begin - highest <= (lowest - highest + 1) / 4 and row - begin >= (lowest - highest + 1) / 2:
                    bottom = row - 1 if bottom is None else max(bottom, row - 1)
                begin = None          # the run is over: the next ink of the column is another run
    return [highest, lowest if bottom is None else bottom]
def ink_of(pixels, width, box, ratio, inset=3):
    """Where what is drawn in the room-code input stands, read from a picture of it: from the middle of the pixels darker
    than the paper of the input, in CSS pixels (x to the right, y downwards) — across, the middle of the smallest box
    around them; down, from 057, the highest ink and the line the full stems end on (ink_rows_of), which a tail below the line
    does not move.
    `pixels` are the pixels of the picture in a row, each (red, green, blue), and `width` its width in pixels; `box` is the
    input in the picture, in CSS pixels (x, y, w, h), and `ratio` the pixels of the picture to a CSS pixel; `inset` CSS pixels
    of the edge of the input are left out, for its border and its rounded corners are not ink. The paper is the colour most
    of what is left has; a pixel a fifth darker than the paper is ink — the colour of the code and that of the placeholder
    both are, the shade of the border is not. None when nothing is drawn there. From 054 the pixels are read by
    ink_pixels_of, which ink_span_of reads the same way."""
    x, y, w, h = box
    dark = ink_pixels_of(pixels, width, box, ratio, inset)
    if not dark:
        return None
    xs = [column for column, _ in dark]
    top, bottom = ink_rows_of(dark)
    return [round((min(xs) + max(xs) + 1) / 2 / ratio - x - w / 2, 2), round((top + bottom + 1) / 2 / ratio - y - h / 2, 2)]


def ink_span_of(pixels, width, box, ratio, inset=3):
    """From 054: how wide and how high what is drawn in the room-code input is, read from a picture of it, [width, height]
    in CSS pixels: across, the smallest box around the pixels that are ink (ink_pixels_of); down, from 057, from the
    highest ink to the line the full stems end on (ink_rows_of), for a tail below the line made a code higher while it was
    typed than after, by more
    than the two CSS pixels capitals_faults allows. What ink_of takes, it takes. None when nothing is drawn there."""
    dark = ink_pixels_of(pixels, width, box, ratio, inset)
    if not dark:
        return None
    xs = [column for column, _ in dark]
    top, bottom = ink_rows_of(dark)
    return [round((max(xs) - min(xs) + 1) / ratio, 2), round((bottom - top + 1) / ratio, 2)]


# A code seen in capitals while it is typed may stand two CSS pixels from what is drawn after: what the engine's own input
# draws and what the page's label draws are rounded not quite alike (read on the pictures of 053, the probe typing capitals:
# one CSS pixel in width at 1280x900, one in height at 360x640, a third at 360x800 at 3). Small letters drawn for capitals are
# seven CSS pixels narrower at 360x640 and nine at 1280x900.
CAPITAL_OFF = 2


def capitals_faults(shown, typed, transform):
    """From 054: a code typed in small letters is to be seen in capitals while it is typed, as it is once the input has lost
    the focus. `shown` and `typed` are what ink_span_of read — the width and the height of what is drawn in the input while
    a code is typed and after —, and `transform` the text-transform of the input the engine shows meanwhile, as the browser
    computes it. Found: that input not set to capitals; what is drawn while the code is typed wider or higher than what is
    drawn after by more than CAPITAL_OFF CSS pixels, either way — [how much, width then height] —; nothing drawn in either.
    "bjyelu" was 41.06 CSS pixels wide at 360x640 while it was typed on the 053 build, "BJYELU" 48.07 after."""
    if transform != 'uppercase':
        return ["the engine's input draws what is typed"]
    if shown is None:
        return ['nothing is drawn in the input while a code is typed']
    if typed is None:
        return ['nothing is drawn in the input after']
    if abs(shown[0] - typed[0]) > CAPITAL_OFF or abs(shown[1] - typed[1]) > CAPITAL_OFF:
        return [[round(shown[0] - typed[0], 2), round(shown[1] - typed[1], 2)]]
    return []


def ink_faults(centre, drawn):
    """What is drawn in the room-code input must stand in the middle of it: `centre` is what ink_of read — x and y from the
    middle of the input, in CSS pixels — or None when nothing was; `drawn` says whether anything should be (the placeholder
    when the input is empty, the code after; nothing is shown of the placeholder while a code is typed). Found: nothing where
    something should be, or more than INK_OFF CSS pixels from the middle, either way — [how far, x then y]."""
    if centre is None:
        return [] if not drawn else ['nothing is drawn in the input']
    if abs(centre[0]) > INK_OFF or abs(centre[1]) > INK_OFF:
        return [[centre[0], centre[1]]]
    return []


# The input the engine itself shows over the canvas while the room-code input has the focus: the element that has the focus
# (the engine gives it the class cocosEditBox), its rect on the window in CSS pixels as the browser lays it out, and what the
# engine wrote on it. From 053.
HTML_INPUT = r"""() => {
    const el=document.activeElement, shown=!!el && el.classList.contains('cocosEditBox') && getComputedStyle(el).display!=='none';
    if(!shown)return {shown:false, focused:['INPUT','TEXTAREA'].includes(el && el.tagName), scroll:[window.scrollX,window.scrollY]};
    const r=el.getBoundingClientRect(), s=getComputedStyle(el);
    return {shown:true, focused:true, rect:[r.left,r.top,r.width,r.height], transform:s.transform, left:s.left, fontSize:s.fontSize,
        fontFamily:s.fontFamily, color:s.color, textAlign:s.textAlign, textTransform:s.textTransform, letters:el.value.length, scroll:[window.scrollX,window.scrollY]};
}"""


def box_on_window(canvas, scale, centre, size):
    """The box of the room-code input on the window, in CSS pixels: from where the page puts it (the centre of the input in
    the page's design coordinates, 780 by 1688, and its size there), the bounds of the canvas and a design unit in CSS pixels
    — the page is drawn SHOW_ALL, centred in the canvas."""
    return [canvas['x'] + (canvas['width'] - 780 * scale) / 2 + (centre[0] - size[0] / 2) * scale,
            canvas['y'] + (canvas['height'] - 1688 * scale) / 2 + (centre[1] - size[1] / 2) * scale, size[0] * scale, size[1] * scale]


def html_input_faults(element, box):
    """The input the engine itself shows over the canvas while the room-code input has the focus, against the box of the input
    on the window, both in CSS pixels (`element` is what HTML_INPUT read; `box` what box_on_window gives). Found: no such
    element shown while the input has the focus; its left or top edge more than a CSS pixel and a half from the box's (from
    053 the page sets it one design unit to the right, where the engine's labels have their text: half a CSS pixel at most);
    its size more than a CSS pixel from the box's; the window scrolled — [how far, x then y]. From 053: the engine places the
    element by a matrix in which the centre of the view is added unscaled, so it lay 184 and 394 CSS pixels off at 1280x900
    and outside a 360-wide window, which the browser then scrolled to (read on the 052 export); the page rights the matrix."""
    if not element or not element.get('shown'):
        return ['the engine shows no input of its own over the room-code input']
    found = []
    (x, y, w, h), (bx, by, bw, bh) = element['rect'], box
    if abs(x - bx) > 1.5 or abs(y - by) > 1.5:
        found.append([round(x - bx, 2), round(y - by, 2)])
    if abs(w - bw) > 1 or abs(h - bh) > 1:
        found.append([round(w - bw, 2), round(h - bh, 2)])
    if any(element.get('scroll') or (0, 0)):
        found.append(['scrolled', list(element['scroll'])])
    return found


def in_two_frames(page, expression):
    """A reading in the second animation frame from now: the client redraws on every poll, and a label has no size until the
    engine has drawn the frame after it."""
    # What the reading throws is returned as its `error`, for a promise that never settles is a reading that never ends (the first
    # reading of the 051 export stopped on a class the build does not export).
    return page.evaluate(f'() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => {{ '
                         f'try {{ done((({expression})())); }} catch (error) {{ done({{error: String(error)}}); }} }})))')


def step(name):
    """What the reading has done so far, said at once on its standard error: where it stopped is then known without a receipt."""
    print(time.strftime('%H:%M:%S'), name, file=sys.stderr, flush=True)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--port', type=int, required=True, help='the port of a server of its own for this reading')
    p.add_argument('--out', type=Path, required=True)
    p.add_argument('--viewport', default='360x640', help='CSS viewport WIDTHxHEIGHT; inputs map through the real canvas bounds')
    p.add_argument('--mouse', action='store_true', help='Use desktop mouse input instead of mobile touch')
    p.add_argument('--dpr', type=int, default=1, help='device pixel ratio of the window: 1, 2 or 3 (the engine keeps to 2 at 3)')
    # From 057: the letters typed, instead of the sample of the page tests — six letters, to read a code with a letter whose shape
    # hangs below the line, as the tail of a Q does in Arial (the server makes a code of six capitals out of twenty-six).
    global SAMPLE  # From 057: said before the name is used, as Python asks
    p.add_argument('--code', default=SAMPLE, help='the six letters typed instead of the sample (UOVCRU)')
    args = p.parse_args()
    if not re.fullmatch(r'[A-Za-z]{6}', args.code):
        p.error('--code requires six letters')
    SAMPLE = args.code.upper()
    if args.dpr not in (1, 2, 3):
        p.error('--dpr must be 1, 2 or 3')
    dimensions = re.fullmatch(r'(\d+)x(\d+)', args.viewport)
    if not dimensions:
        p.error('--viewport requires WIDTHxHEIGHT')
    width, height = map(int, dimensions.groups())
    origin = f'http://127.0.0.1:{args.port}'
    args.out.mkdir(parents=True, exist_ok=False)
    report = {'status': 'failed', 'readings': [], 'pictures': [], 'errors': [], 'offOrigin': [], 'viewport': {'width': width, 'height': height},
              'dpr': args.dpr, 'ink': [], 'htmlInput': [],
              'input': 'real browser ' + ('mouse' if args.mouse else 'touch') + '/keyboard only', 'physicalDevice': False,
              'typed': {'letters': len(SAMPLE), 'code': SAMPLE, 'aRoomHasIt': False}}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', chromium_sandbox=True,
                                     args=['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = browser.new_context(viewport={'width': width, 'height': height}, is_mobile=not args.mouse, has_touch=not args.mouse, locale='zh-CN',
                                  service_workers='block', device_scale_factor=args.dpr)

        def guard(route):
            u = urlsplit(route.request.url)
            if (u.scheme == 'http' and u.netloc == urlsplit(origin).netloc) or u.scheme in ('data', 'blob'):
                route.continue_()
            else:
                report['offOrigin'].append(route.request.url)
                route.abort()
        ctx.route('**/*', guard)
        page = ctx.new_page()
        page.on('pageerror', lambda error: report['errors'].append(str(error)))
        page.on('console', lambda message: report['errors'].append(message.text) if message.type == 'error' else None)
        try:
            step('browser open')
            page.goto(origin + '/?mode=online')
            step('page loaded')
            page.wait_for_function(f'() => {{const s=({PROBE})(); return s && s.online && !s.netBusy;}}', timeout=60000)
            step('online')
            canvas = page.locator('#GameCanvas').bounding_box()
            scale = min(canvas['width'] / 780, canvas['height'] / 1688)
            report['scale'] = round(scale, 4)
            tab = next(b for b in page.evaluate(PROBE)['buttons'] if b['id'] == 'tab:network' and b['enabled'])
            px = canvas['x'] + (canvas['width'] - 780 * scale) / 2 + tab['x'] * scale
            py = canvas['y'] + (canvas['height'] - 1688 * scale) / 2 + tab['y'] * scale
            if args.mouse:
                page.mouse.click(px, py)
            else:
                page.touchscreen.tap(px, py)
            page.wait_for_function("() => {const boxes=[];(function walk(x){if(x.name==='RoomCodeInput')boxes.push(x);for(const c of x.children)walk(c);})(cc.director.getScene());"
                                   "return boxes.some(n=>n.activeInHierarchy);}", timeout=20000)
            step('the input is on the page')

            def ink(stage, drawn):
                # From 053: a picture of the input alone (every pixel of the device), kept with the reading, and where what is drawn
                # in it stands; judged by ink_faults, and kept whatever it says.
                where = in_two_frames(page, ROOM_INPUT)
                if not isinstance(where, dict) or 'error' in where or not where:
                    raise AssertionError(f'the input was not read ({stage}): {str(where)[:200]}')
                now = page.locator('#GameCanvas').bounding_box()  # as the canvas lies now, for the window may have been scrolled
                box = box_on_window(now, scale, where['centre'], where['size'])
                png = page.screenshot(clip={'x': box[0], 'y': box[1], 'width': box[2], 'height': box[3]})
                (args.out / f'room-input-{stage}-box.png').write_bytes(png)
                image = Image.open(BytesIO(png)); image.load()
                centre = ink_of(list(image.convert('RGB').getdata()), image.width, [0, 0, box[2], box[3]], image.width / box[2])
                # From 054: how wide and how high what is drawn is, read from the same picture.
                span = ink_span_of(list(image.convert('RGB').getdata()), image.width, [0, 0, box[2], box[3]], image.width / box[2])
                found = ink_faults(centre, drawn)
                report['ink'].append({'stage': stage, 'box': [round(side, 2) for side in box], 'centre': centre, 'span': span, 'faults': found,
                                      'picture': f'room-input-{stage}-box.png', 'pixels': [image.width, image.height],
                                      'canvas': [round(side, 2) for side in (now['x'], now['y'], now['width'], now['height'])],
                                      'scroll': page.evaluate('() => [window.scrollX, window.scrollY]')})
                report['pictures'].append(f'room-input-{stage}-box.png')
                return centre
            def html(stage):
                # From 053: while the input has the focus, the input the engine itself shows over the canvas: where it lies on the window
                # against the box of the input, judged by html_input_faults and kept whatever it says.
                shown = in_two_frames(page, HTML_INPUT)
                if not isinstance(shown, dict) or 'error' in shown:
                    raise AssertionError(f'the input of the engine was not read ({stage}): {str(shown)[:200]}')
                where = in_two_frames(page, ROOM_INPUT)
                now = page.locator('#GameCanvas').bounding_box()
                box = box_on_window(now, scale, where['centre'], where['size'])
                found = html_input_faults(shown, box)
                report['htmlInput'].append({'stage': stage, **{key: shown.get(key) for key in ('shown', 'focused', 'rect', 'transform', 'left', 'fontSize', 'fontFamily',
                                                             'color', 'textAlign', 'textTransform', 'letters', 'scroll')},
                                           'box': [round(side, 2) for side in box], 'faults': found,
                                           'canvas': [round(side, 2) for side in (now['x'], now['y'], now['width'], now['height'])]})
            def read(stage, name):
                reading = in_two_frames(page, ROOM_LABELS)
                if isinstance(reading, dict) and 'error' in reading:
                    raise AssertionError(f'the labels were not read ({stage}): {reading["error"][:200]}')
                if not reading or len(reading['labels']) != 2:
                    raise AssertionError(f'the input and its two labels were not read ({stage})')
                faults = centred_faults(reading['labels'], scale)
                step('read ' + stage)
                page.screenshot(path=str(args.out / f'{name}.png'))
                step('picture ' + stage)
                report['pictures'].append(f'{name}.png')
                # The placeholder is kept as it reads; of the code only how many letters it has.
                report['readings'].append({'stage': stage, 'box': reading['box'], 'faults': faults,
                                           # From 053: what the labels hold — the alignment the engine left them.
                                           'held': [{key: label.get(key) for key in ('verticalAlign', 'horizontalAlign', 'overflow', 'lineHeight', 'fontSize')}
                                                    for label in reading['labels']],
                                           'labels': [{**label, 'text': label['text'] if label['name'] == 'Placeholder' else '', 'letters': len(label['text'])}
                                                      for label in reading['labels']]})

            def live():
                return in_two_frames(page, LIVE)

            read('empty', 'room-input-empty')
            ink('empty', True)
            report['htmlInputRighted'] = page.evaluate(PROBE).get('htmlInputRighted')
            # The centre of the input (44, 850, 692 by 120 in design units) takes real focus; the keyboard types the sample.
            fx = canvas['x'] + (canvas['width'] - 780 * scale) / 2 + 390 * scale
            fy = canvas['y'] + (canvas['height'] - 1688 * scale) / 2 + 910 * scale
            if args.mouse:
                page.mouse.click(fx, fy)
            else:
                page.touchscreen.tap(fx, fy)
            page.wait_for_function("() => ['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)", timeout=5000)
            before = live()
            if not before or 'error' in before:
                raise AssertionError('the input that owns the focus was not read')
            html('focused')
            ink('focused', False)
            # From 054: in small letters — the code is to be seen in capitals while it is typed, as the label shows it after.
            page.keyboard.insert_text(SAMPLE.lower())
            html('typing')
            ink('typing', True)
            page.keyboard.press('Tab')
            # The page rebuilds its input when the editing ends: the reading waits for the new one and for the frame that draws it.
            page.wait_for_function("""old => {
                const boxes=[];
                (function walk(x){ if(x.name==='RoomCodeInput')boxes.push(x); for(const c of x.children)walk(c); })(cc.director.getScene());
                const node=boxes.find(n=>n.activeInHierarchy)||null;
                return node && node.uuid!==old && !['INPUT','TEXTAREA'].includes(document.activeElement?.tagName);
            }""", arg=before['id'], timeout=5000)
            page.wait_for_timeout(150)
            read('typed', 'room-input-filled')
            ink('typed', True)
            # From 054: what was drawn while the code was typed against what is drawn after, with the text-transform of the input the
            # engine showed meanwhile — judged by capitals_faults and kept whatever it says; the exit status is not changed by it.
            read = {reading['stage']: reading for reading in report['ink']}
            while_typing = [reading for reading in report['htmlInput'] if reading['stage'] == 'typing']
            report['capitals'] = {'typing': read['typing']['span'], 'typed': read['typed']['span'],
                                  'textTransform': while_typing[0].get('textTransform') if while_typing else None}
            report['capitals']['faults'] = capitals_faults(report['capitals']['typing'], report['capitals']['typed'], report['capitals']['textTransform'])
            step('typed')
            shown = [label for reading in report['readings'] if reading['stage'] == 'typed' for label in reading['labels'] if label['active']]
            if len(shown) != 1 or shown[0]['name'] != 'Value' or shown[0]['letters'] != len(SAMPLE):
                raise AssertionError('the code typed is not what the label shows')
            report['centred'] = not any(reading['faults'] for reading in report['readings'])
            report['status'] = 'read'
        except Exception as error:
            report['failure'] = str(error)[:400]
        finally:
            step('closing the browser')
            ctx.close()
            browser.close()
            step('browser closed')
    report['checkedAt'] = time.strftime('%Y-%m-%d %H:%M:%S')
    (args.out / 'receipt.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'status': report['status'], 'centred': report.get('centred'), 'readings': len(report['readings']),
                      'faults': [reading['faults'] for reading in report['readings']],
                      'ink': [[reading['stage'], reading['centre']] for reading in report['ink']],
                      'htmlInput': [[reading['stage'], reading['faults']] for reading in report['htmlInput']],
                      'capitals': report.get('capitals'),
                      'failure': report.get('failure', '')}, ensure_ascii=False))
    return 0 if report['status'] == 'read' else 1


if __name__ == '__main__':
    sys.exit(main())
