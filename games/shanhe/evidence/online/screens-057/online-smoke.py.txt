"""Two isolated real browser players. Every progression/combat action uses UI input.
Never uploads campaign state, injects resources, or calls game mutation functions.

From 053 the room-code input is read three more ways: what is drawn in it, from a picture of it (ink_of, asked empty,
while a code is being typed and after); the input the engine itself shows over the canvas while the input has the
focus, which must lie on the box (html_input_faults); and whether the page says it rights that input (htmlInputRighted
of the snapshot). Until 052 the code typed stood at the top of the input while the labels were read centred, and the
engine's input lay off the box. The pictures of the input alone are kept in room-input/ of the run's folder.
From 054 the code is typed in small letters and is to be seen in capitals while it is typed, as it is after: what is drawn in
the input is read for how wide and how high it is (ink_span_of) while the code is typed and after, with the text-transform of
the engine's input, and judged (capitals_faults); the reading is kept in the receipt under `capitals`.
From 057 where the letters stand in the input is read down of the highest ink and the line the full stems of the letters end on
(ink_rows_of): until 056 the smallest box around the ink took in the tail of a Q, and the run 477 of 056 stopped on a code that stood
as every other. With --waiting-room-ended (and --full) a room nobody joined is left for longer than the grace, and the page is read on
what it says of a room that ended before a match began.
"""
import argparse
import json
import re
import time
from io import BytesIO
from pathlib import Path
from urllib.parse import urlsplit
from PIL import Image
from playwright.sync_api import sync_playwright

# [text, fontSize, actualFontSize, the lines the engine broke the text into, the width of each line without
# its closing marks as the page measures it in the label's own font] of every label on screen; SHRINK mode
# draws a label whose lines do not fit its box at a smaller actualFontSize than the one written in the source.
TEXT_SIZES = r"""() => {
  const context = document.createElement('canvas').getContext('2d'), closing = /[!,.:;'}\]%\?>、‘“》？。，！]+$/;
  return cc.director.getScene().getComponentsInChildren(cc.Label).filter(l => l.node.activeInHierarchy && l.string && l.actualFontSize > 0).map(l => {
    context.font = `${l.isBold ? 'bold ' : ''}${l.actualFontSize}px ${l.fontFamily}`;
    const lines = l.textLayoutData ? l.textLayoutData.parsedString : [];
    return [l.string, l.fontSize, l.actualFontSize, lines, lines.map(line => context.measureText(line.replace(closing, '').trim()).width)];
  });
}"""
PROBE = "() => globalThis.cc?.director?.getScene()?.getChildByName('Canvas')?.getComponent('ShanheGame')?.getSnapshot()"
# The names the map gives the places of the shared battlefield (the client's own list), so that
# what a squad button says can be compared with what the authority says about that squad.
PLACES = {'home-a': '西本营', 'food-a': '西稻原', 'iron-a': '西铁谷', 'pass-a': '西石门关', 'ford-a': '西芦苇渡', 'tower-a': '西望山台', 'camp-a': '西前营',
          'home-b': '东本营', 'food-b': '东稻原', 'iron-b': '东铁谷', 'pass-b': '东石门关', 'ford-b': '东芦苇渡', 'tower-b': '东望山台', 'camp-b': '东前营',
          'center': '山河中城'}
# A squad or a side written as the rules keep it ("a1前往…", "a占领…"), which a player should never read.
BARE_CODE = re.compile(r'(?<![A-Za-z])[ab][123](?![0-9])|(?:^|· )[ab]占领|[ab]（')
# What the page says while the server has not heard from the other side for some seconds.
NOTICE = '对手连接中断：宽限内不回来，本战判你获胜。'
# A redrawn UI tree is retired at the end of the next frame and stays attached (inactive)
# until then, so the scene can hold two code boxes. Only the active box is the live control.
# The strength lines the map draws under its places, with the size the engine kept for each. A line
# the engine has not drawn yet has no size, so it is not among them until it has been drawn.
STRENGTH_LINES = """() => cc.director.getScene().getComponentsInChildren(cc.Label)
                .filter(l=>l.node.activeInHierarchy && l.actualFontSize>0 && /^(我|敌)\\d+(\\/(我|敌)\\d+)*$/.test(l.string))
                .map(l=>({text:l.string,fontSize:l.fontSize,actualFontSize:l.actualFontSize,x:l.node.position.x+390,y:844-l.node.position.y}))"""
LIVE_BOX = """const boxes=[];
                (function walk(x){ if(x.name==='RoomCodeInput')boxes.push(x); for(const c of x.children)walk(c); })(cc.director.getScene());
                const node=boxes.find(n=>n.activeInHierarchy)||boxes[0]||null;"""
# Observational only: the most recent input events the document actually received, so a
# failed run can show whether a tap arrived (touchstart/touchend, cancel, or nothing).
# It never calls game code and is only read when a run fails.
INPUT_LOG = """() => {
  const log=[];window.__shanheInputLog=log;
  const push=(type,e)=>{const t=e.changedTouches&&e.changedTouches[0];
    log.push({type,t:Math.round(performance.now()),x:Math.round(t?t.clientX:e.clientX||0),y:Math.round(t?t.clientY:e.clientY||0),
      points:e.touches?e.touches.length:null,target:e.target&&e.target.id||null});
    if(log.length>80)log.splice(0,log.length-80);};
  for(const type of ['touchstart','touchend','touchcancel','touchmove','mousedown','mouseup','pointercancel','contextmenu'])
    window.addEventListener(type,e=>push(type,e),{capture:true,passive:true});
  document.addEventListener('visibilitychange',()=>push(document.visibilityState,{}),true);
}"""


# The client redraws on every poll, about once a second, and a new label has no size until the
# engine has drawn the next frame, so what depends on the drawing is read in the second animation
# frame from now, in the same request as the wait: a reading asked for after the wait can fall
# between a redraw and the frame that draws it (run 200 read no sized label on a complete screen).
def read_in_two_frames(page, expression):
    return page.evaluate(f'() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(({expression})()))))')


# The sizes the engine drew the labels at (TEXT_SIZES), and how many readings it took. One without
# any sized label is taken again, at most `attempts` times in all; a screen that has none by then
# is reported as unread, which fails the run.
def read_label_sizes(page, attempts=15):
    sizes=[]
    for reads in range(1,attempts+1):
        sizes=read_in_two_frames(page,TEXT_SIZES)
        if sizes:break
    return sizes,reads


CLOSING = re.compile(r"[!,.:;'}\]%\?>、‘“》？。，！]+$")
WORD = re.compile(r"[\dA-Za-z,.]+|\S")
LINE_START = re.compile(r"^[；：）】”’〕〉」』]")


def wrapped_faults(sizes):
    # What the engine's own line breaking did to the wrapped labels of a screen, by the rule the page tests hold
    # (pages.test.mjs, "no wrapped text leaves one character alone on its last line"), read from the lines the
    # engine keeps and the widths the page measures for them (the fourth and the fifth of each reading). A
    # paragraph of two lines or more keeps two words at least on its last line — an amount is one word — and two
    # em at least; no amount is broken between two of its lines, at its thousands separator
    # or its dot, where the engine takes a run of digits for one word and any other character for another; and no
    # line begins with a closing mark the engine does not carry down ("；", "：", …). The lines spell the label's
    # string without its line breaks, which is how the last line of a paragraph is told from a line break inside
    # one; a label whose lines spell something else is not read.
    # Each finding is [the text's first forty characters, the line, and for a broken amount the start of the next].
    alone, split, marks = [], [], []
    for text, _, size, lines, widths in sizes:
        paragraphs, current, at = [], [], 0  # the places of the lines of each paragraph; where the text is spelled to
        for index, line in enumerate(lines):
            current.append(index)
            for char in line:
                if char.isspace():
                    continue
                while text[at:at + 1].isspace():
                    at += 1
                if text[at:at + 1] != char:
                    current = None
                    break
                at += 1
            if current is None:
                break
            while text[at:at + 1].isspace() and text[at] != '\n':
                at += 1
            if text[at:at + 1] == '\n':
                paragraphs.append(current)
                current = []
        if current is None:
            continue
        paragraphs.append(current)
        for group in paragraphs:
            if len(group) < 2:
                continue
            last = CLOSING.sub('', lines[group[-1]]).strip()
            if len(WORD.findall(last)) < 2 or widths[group[-1]] < 2 * size - 0.01:
                alone.append([text[:40], lines[group[-1]]])
            for index in group[1:]:
                if LINE_START.match(lines[index]):
                    marks.append([text[:40], lines[index][:12]])
            for index in group[:-1]:
                if re.search(r'[\d,.]$', lines[index]) and re.match(r'[\d,]', lines[index + 1]):
                    split.append([text[:40], lines[index][-12:], lines[index + 1][:12]])
                # From 050: an amount pushed off the word that measures it — a line ending with "缺", "库存", "可采",
                # "战力", "损失", "上限" or "现有" and no amount, the digits of it at the start of the next —, as the
                # 049 build drew the note of the home card ("… 可采0，缺" / "2000。…"). Asked of the drivers' self-check.
                elif re.search(r'(?:缺|库存|可采|战力|损失|上限|现有)$', lines[index]) and re.match(r'\d', lines[index + 1]):
                    split.append([text[:40], lines[index][-12:], lines[index + 1][:12]])
                # From 054: an amount left at the end of a line, the word that follows it on the next — the engine takes a run of
                # digits for one word and the character after it for another, so the 053 build drew "…创建或加入6" / "位码房间，…",
                # "…记录下完成42" / "点，…" and "…日耗，占1" / "军额，…". Read where a line ends with a digit and the next begins
                # with an ideograph. Asked of the drivers' self-check.
                elif re.search(r'\d$', lines[index]) and re.match(r'[一-鿿]', lines[index + 1]):
                    split.append([text[:40], lines[index][-12:], lines[index + 1][:12]])
    return alone, split, marks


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
# From 057: down, where the letters stand is read of the line the full stems of the letters end on (ink_rows_of): the tail of a Q in Arial hangs below the
# line, and the smallest box around all the ink read it 2.1 CSS pixels under the middle in the run 477 of 056 (the letters stood as in
# every other run), past INK_OFF.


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


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--port', type=int, default=43146)
    p.add_argument('--fault-port', type=int, help='Separate same-build loopback authority for disposable identity/network-storage fixtures; never receives resumed identities')
    p.add_argument('--out', type=Path, required=True)
    p.add_argument('--full', action='store_true')
    p.add_argument('--viewport', default='390x844', help='CSS viewport WIDTHxHEIGHT; inputs map through the real canvas bounds')
    p.add_argument('--mouse', action='store_true', help='Use desktop mouse input instead of mobile touch')
    p.add_argument('--resume-contexts', type=Path, help='Reuse only test-owned browser states from a prior run; no server-data reads')
    p.add_argument('--natural-victory', action='store_true', help='Play another actual-input match through a home siege without surrender')
    p.add_argument('--waiting-room-ended', action='store_true', help='With full, leave a room nobody joined for longer than the grace and read what the page says of it (about 80 seconds)')
    p.add_argument('--score-victory', action='store_true', help='With full, hold the center to a natural 100-point win at real server speed (about18 minutes)')
    p.add_argument('--supply-cutoff', action='store_true', help='With full, play an additional actual-input match cutting and recapturing a frontline supply route')
    p.add_argument('--supply-detour', action='store_true', help='With supply-cutoff, reconnect via a southern friendly route while the original pass stays enemy-held')
    p.add_argument('--retreat-upkeep', action='store_true', help='With full, reverse a supplied march across an economy tick and verify actual food spending')
    p.add_argument('--recruit-controls', action='store_true', help='With full, verify locked cavalry and actual one-soldier rebuilding after defeat')
    p.add_argument('--ready-lock', action='store_true', help='With full, verify archive editor locks after readiness and unlocks after cancellation or match end')
    p.add_argument('--archive-feedback', action='store_true', help='With full, check unobstructed archive save notices and real lost-reply recovery')
    p.add_argument('--pending-recruit-selection', action='store_true', help='With full, change recruit quantity while a committed five-unit order awaits confirmation')
    p.add_argument('--network-faults', action='store_true', help='Real UI with transport-only lost response/503 and same-context first-connect checks')
    p.add_argument('--identity-storage-fault', action='store_true', help='Disposable browser context silently drops only new identity writes; no campaign or bearer is injected')
    p.add_argument('--capacity-rejection', action='store_true', help='Verify an already-full main authority rejects a fresh identity clearly; no filling, resetting or retry loop')
    p.add_argument('--journal-storage-fault', action='store_true', help='With network-faults, silently drop acknowledgement cleanup in the disposable test session and recover after reload')
    p.add_argument('--retain-ended-room', action='store_true', help='Keep final test-owned ended room for a later real restart check')
    p.add_argument('--verify-ended-room', action='store_true', help='After external server restart, verify persisted terminal result through the UI')
    p.add_argument('--navigation-checks', type=int, default=0, help='0–20 sequential public-page loads/reloads, no automatic retries or new server identities')
    p.add_argument('--input-commit-probe', type=int, default=0, help='Diagnostic: paste N room codes and count reads that precede the committed text')
    p.add_argument('--redraw-window-probe', type=int, default=0, help='Diagnostic: measure the retired-UI window after N click-triggered redraws')
    args = p.parse_args()
    dimensions=re.fullmatch(r'(\d+)x(\d+)',args.viewport)
    if not dimensions:p.error('--viewport requires WIDTHxHEIGHT')
    width,height=map(int,dimensions.groups())
    if not 280<=width<=2560 or not 480<=height<=1600:p.error('viewport outside supported test range')
    if not 0<=args.navigation_checks<=20:p.error('--navigation-checks must be between 0 and 20')
    if not 0<=args.input_commit_probe<=2000:p.error('--input-commit-probe must be between 0 and 2000')
    if not 0<=args.redraw_window_probe<=60:p.error('--redraw-window-probe must be between 0 and 60')
    if args.journal_storage_fault and not args.network_faults:p.error('--journal-storage-fault requires --network-faults')
    if args.supply_cutoff and not args.full:p.error('--supply-cutoff requires --full')
    if args.score_victory and not args.full:p.error('--score-victory requires --full')
    if args.waiting_room_ended and not args.full:p.error('--waiting-room-ended requires --full')
    if args.score_victory and args.retain_ended_room:p.error('--score-victory does not support --retain-ended-room; restart fixture expects home victory')
    if args.retreat_upkeep and not args.full:p.error('--retreat-upkeep requires --full')
    if args.recruit_controls and not args.full:p.error('--recruit-controls requires --full')
    if args.ready_lock and not args.full:p.error('--ready-lock requires --full')
    if args.archive_feedback and not args.full:p.error('--archive-feedback requires --full')
    if args.pending_recruit_selection and not args.full:p.error('--pending-recruit-selection requires --full')
    if args.supply_detour and not args.supply_cutoff:p.error('--supply-detour requires --supply-cutoff')
    if args.fault_port is not None:
        if not 1024<=args.fault_port<=65535 or args.fault_port==args.port:p.error('--fault-port must be a different unprivileged loopback port')
        if not (args.network_faults or args.identity_storage_fault):p.error('--fault-port requires a disposable fault scenario')
    args.out.mkdir(parents=True, exist_ok=False)
    main_origin = f'http://127.0.0.1:{args.port}'
    fault_origin = f'http://127.0.0.1:{args.fault_port}' if args.fault_port else main_origin
    origin = main_origin
    report = {'status':'failed','checks':[],'errors':[],'offOrigin':[],'text':[], 'identity':'localhost-demo',
        'input':'real browser '+('mouse' if args.mouse else 'touch')+'/keyboard only',
        'viewport':{'width':width,'height':height},'physicalDevice':False}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', chromium_sandbox=True,
            args=['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
        def check(name, ok):
            if not ok: raise AssertionError(name)
            report['checks'].append(name)
        def context(index, fresh=False):
            context_origin = origin  # pin one origin per context, even when fixture routing changes later
            options = {}
            if args.resume_contexts and not fresh:
                assert context_origin==main_origin,'resumed identities must never reach the disposable authority'
                options['storage_state'] = str(args.resume_contexts / f'player-{index}.json')
            ctx = browser.new_context(viewport={'width':width,'height':height}, is_mobile=not args.mouse, has_touch=not args.mouse, locale='zh-CN', service_workers='block', **options)
            ctx.add_init_script('('+INPUT_LOG+')()')
            def guard(route):
                u = urlsplit(route.request.url)
                if (u.scheme == 'http' and u.netloc == urlsplit(context_origin).netloc) or u.scheme in ('data','blob'): route.continue_()
                else: report['offOrigin'].append(route.request.url); route.abort()
            ctx.route('**/*', guard)
            def document_response(response):
                if response.request.resource_type=='document' and response.status>=400:
                    # Only public document failures, never API bodies/headers or tokens.
                    item={'path':urlsplit(response.url).path,'status':response.status,
                        'contentType':response.headers.get('content-type',''),
                        'connection':response.headers.get('connection','')}
                    try:item['body']=response.text()[:512]
                    except Exception:item['body']='unavailable'
                    report.setdefault('documentErrors',[]).append(item)
            ctx.on('response',document_response)
            return ctx
        input_times=[]
        def snap(page): return page.evaluate(PROBE)
        def wait(page, expression, timeout=60000): page.wait_for_function(f'() => {{const s=({PROBE})(); return s && ({expression});}}', timeout=timeout)
        def shot(page, name):
            # Read back the size the engine drew each label at (TEXT_SIZES). A click can rebuild the
            # screen between two frames and a new label has no size until it is laid out, so the
            # reading is taken two frames on and again while it has no sized label; a screen without
            # one after every attempt is a failed read, not a clean screen.
            try:
                # From 056: the labels are read before the picture and again after it, and while the two readings differ the picture is
                # taken again, so that the picture and the receipt are of one moment. Until 055 the picture came first and the reading
                # two frames later: on a screen that changed in between the picture showed one moment and the receipt another.
                for taken in range(1,4):
                    first,_=read_label_sizes(page)
                    page.screenshot(path=str(args.out/f'{name}.png'))
                    sizes,reads=read_label_sizes(page)
                    if sizes==first:break
                if not sizes:raise AssertionError('no label was laid out when the sizes were read')
                alone,split,marks=wrapped_faults(sizes)
                entry={'screen':name,'labels':len(sizes),'smallest':min(s[2] for s in sizes) if sizes else None,
                    'shrunk':[[s[0][:40],*s[1:3]] for s in sizes if s[2]<s[1]],
                    # From 050: what the page gave each label and the size the engine drew it at.
                    'texts':[[s[0],s[2]] for s in sizes]}
                if reads>1:entry['reads']=reads
                if taken>1:entry['retaken']=taken    # From 056: the labels changed across the picture, and it was taken again.
                if alone:entry['alone']=alone
                if split:entry['split']=split
                if marks:entry['marks']=marks
                report['text'].append(entry)
            except Exception as error:report['text'].append({'screen':name,'unavailable':str(error)[:200]})
        def room_labels(page):
            return page.evaluate("""() => {
                """+LIVE_BOX+"""
                // From 052: where the label stands — the centre of its box from the centre of the input, in design units (x right, y up).
                return node ? node.getComponentsInChildren(cc.Label).map(l=>{
                    const t=l.node.getComponent('cc.UITransform');
                    return {name:l.node.name,text:l.string,active:l.node.activeInHierarchy,
                        off:[l.node.position.x-t.anchorX*t.width+t.width/2,l.node.position.y-t.anchorY*t.height+t.height/2]};}) : [];
            }""")
        def css_scale(page):
            # From 052: a design unit in CSS pixels on this page.
            box=page.locator('#GameCanvas').bounding_box()
            return min(box['width']/780,box['height']/1688)
        def room_input_centred(page,stage):
            # From 052: the two labels of the input are read for where they stand in its box; those shown must stand centred in
            # it, one CSS pixel either way. From 012 to 051 the engine set them at the top-left corner of the input, a label left
            # to its default overflow taking the size of its text there (room-input-probe.py read it on the 051 export: the code
            # 106 pixels to the left of the centre and 13 above it, at 360 wide). The code is not written out: its length is.
            read=room_labels(page)
            faults=centred_faults(read,css_scale(page))
            report.setdefault('roomInput',[]).append({'stage':stage,'faults':faults,'labels':[
                {**l,'text':l['text'] if l['name']=='Placeholder' else str(len(l['text']))+' letters'} for l in read]})
            check('room input labels stand centred in its box ('+stage+')',not faults)
        def input_on_window(page):
            # From 053: the box of the input on the window, in CSS pixels, as the page is drawn now.
            bounds=room_input_state(page)['bounds'];assert bounds,'the input is not on the page'
            canvas=page.locator('#GameCanvas').bounding_box();assert canvas
            return box_on_window(canvas,css_scale(page),[bounds['x'],bounds['y']],[bounds['w'],bounds['h']])
        def input_picture(page,stage):
            # From 053: a picture of the input alone (every pixel of the device), kept in the folder of the run, and where
            # what is drawn in it stands.
            box=input_on_window(page)
            png=page.screenshot(clip={'x':box[0],'y':box[1],'width':box[2],'height':box[3]})
            (args.out/'room-input').mkdir(exist_ok=True)
            (args.out/'room-input'/f'{stage}.png').write_bytes(png)
            image=Image.open(BytesIO(png));image.load()
            centre=ink_of(list(image.convert('RGB').getdata()),image.width,[0,0,box[2],box[3]],image.width/box[2])
            # From 054: how wide and how high what is drawn is, read from the same picture.
            span=ink_span_of(list(image.convert('RGB').getdata()),image.width,[0,0,box[2],box[3]],image.width/box[2])
            return box,centre,span
        def room_input_ink(page,stage,drawn=True):
            # From 053: what is drawn in the input — the placeholder while it is empty, the code after — must stand in its middle.
            box,centre,span=input_picture(page,stage)
            found=ink_faults(centre,drawn)
            report.setdefault('roomInputInk',[]).append({'stage':stage,'box':[round(side,2) for side in box],'centre':centre,'span':span,'faults':found})
            check('what is drawn in the room-code input stands in its middle ('+stage+')',not found)
        def html_input_on_the_box(page):
            # From 053: while the input has the focus the engine shows an input of its own over the canvas; it must lie on the box.
            shown=read_in_two_frames(page,HTML_INPUT)
            box=input_on_window(page)
            found=html_input_faults(shown,box)
            report.setdefault('htmlInput',[]).append({**{key:shown.get(key) for key in ('rect','transform','left','fontSize','fontFamily','color','textAlign','textTransform','letters','scroll')},
                'box':[round(side,2) for side in box],'faults':found})
            check("the engine's own input lies on the room-code input while it has the focus",not found)
        def room_input_state(page):
            return page.evaluate("""() => {
                """+LIVE_BOX+"""
                const size=node?.getComponent('cc.UITransform')?.contentSize;
                return {nodeId:node?.uuid || null,
                    value:node?.getComponentsInChildren(cc.Label).find(l=>l.node.name==='Value')?.string ?? null,
                    bounds:node && size ? {id:'room-code-input',x:node.position.x+390,y:844-node.position.y,w:size.width,h:size.height}:null,
                    focused:['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)};
            }""")
        def point(page,x,y):
            box=page.locator('#GameCanvas').bounding_box()
            if not box:raise AssertionError('game canvas is not visible')
            scale=min(box['width']/780,box['height']/1688)
            px=box['x']+(box['width']-780*scale)/2+x*scale
            py=box['y']+(box['height']-1688*scale)/2+y*scale
            if not (0<=px<=width and 0<=py<=height):raise AssertionError(f'control outside viewport: {px},{py}')
            started=time.monotonic()
            if args.mouse:page.mouse.click(px,py)
            else:page.touchscreen.tap(px,py)
            input_times.append(time.monotonic()-started)
        def tap(page, id, optional=False):
            wait(page, '!s.netBusy')
            observed=snap(page)
            button = next((b for b in observed['buttons'] if b['id']==id and b['enabled']), None)
            if not button:
                if optional: return False
                report['unavailableControl']={'id':id,'tab':observed['tab'],
                    'modal':observed['modal'],'netBusy':observed['netBusy'],
                    'netError':observed['netError'],'toast':observed['toast'],
                    'button':next((b for b in observed['buttons'] if b['id']==id),None)}
                raise AssertionError(f'{id} unavailable: {observed["toast"]} / {observed["netError"]}')
            point(page,button['x'],button['y'])
            page.wait_for_timeout(90)
            wait(page,'!s.netBusy')
            if snap(page)['netError']: raise AssertionError(snap(page)['netError'])
            return True
        def map_hit_checks(page):
            before=snap(page)
            nodes=[b for b in before['buttons'] if b['id'].startswith('battle-node:')]
            assert len(nodes)==15
            box=page.locator('#GameCanvas').bounding_box()
            scale=min(box['width']/780,box['height']/1688)
            minimum=min(min(n['w'],n['h'])*scale for n in nodes)
            check('map targets meet 44 CSS pixels at this viewport',minimum>=44)
            for n in nodes:
                for other in before['buttons']:
                    if n['id']==other['id']:continue
                    overlap_x=(n['w']+other['w'])/2-abs(n['x']-other['x'])
                    overlap_y=(n['h']+other['h'])/2-abs(n['y']-other['y'])
                    assert overlap_x<=0 or overlap_y<=0,(n['id'],other['id'])
            check('map hit regions do not overlap other controls',True)
            taps=0
            for n in nodes:
                dx,dy=n['w']/2-2,n['h']/2-2
                for ox,oy in [(0,0),(-dx,-dy),(dx,-dy),(-dx,dy),(dx,dy)]:
                    point(page,n['x']+ox,n['y']+oy)
                    page.wait_for_timeout(90)
                    actual=snap(page)
                    assert actual['battleSelection']['nodeId']==n['id'].split(':',1)[1],n['id']
                    assert actual['server']['revision']==before['server']['revision']
                    assert not actual['netError']
                    taps+=1
            check('all 15 map centers and corners select only the intended node',taps==75)
            report['mapTargets']={'count':len(nodes),'minimumCssSize':round(minimum,2),'actualInputChecks':taps,'overlaps':0}
            tap(page,'battle-node:center')
            shot(page,'map-targets-verified')
        def room_target_sizes(page,name,ids,include_input=False,kind='room'):
            current=snap(page);controls=current['buttons'][:]
            if include_input:
                bounds=room_input_state(page)['bounds'];assert bounds
                controls.append(bounds);ids=ids|{'room-code-input'}
            targets=[b for b in controls if b['id'] in ids]
            assert ids=={b['id'] for b in targets}
            box=page.locator('#GameCanvas').bounding_box()
            scale=min(box['width']/780,box['height']/1688)
            for target in targets:
                assert min(target['w'],target['h'])*scale>=44,target['id']
                for other in controls:
                    if target['id']==other['id']:continue
                    assert ((target['w']+other['w'])/2<=abs(target['x']-other['x']) or
                            (target['h']+other['h'])/2<=abs(target['y']-other['y'])),(target['id'],other['id'])
            check(name+f' {kind} targets meet44 CSS pixels without overlap',True)
            report.setdefault(kind+'Targets',[]).append({'stage':name,'count':len(targets),
                'minimumCssSize':round(min(min(b['w'],b['h'])*scale for b in targets),2)})
        def room_input_hits(page):
            before=snap(page);target=room_input_state(page)['bounds'];assert target
            dx,dy=target['w']/2-4,target['h']/2-4
            for ox,oy in ((0,0),(-dx,-dy),(dx,-dy),(-dx,dy),(dx,dy)):
                point(page,target['x']+ox,target['y']+oy)
                page.wait_for_function("() => ['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)",timeout=3000)
                end_room_input(page)
                assert snap(page)['server']['revision']==before['server']['revision']
            check('room input center and four corners accept real focus without sending commands',True)
        def focus_input(page):
            page.wait_for_function("() => ['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)",timeout=3000)
        def archive_target_checks(page):
            # Real bounds of the archive controls on both editor pages and the summary
            # view, plus corner hits on the siege stepper: five up (start+25), five down
            # (back to start). The draft is left exactly as saved and nothing here sends
            # a command. Expectations derive from the observed starting amount.
            shared={'archive-prev','archive-summary','archive-loadout','archive-next','loadout:army','loadout:resources','save-loadout','loadout-to-room'}
            before=snap(page);assert before['server']['room'] is None
            room_target_sizes(page,'archive supplies',shared|{f'loadout:{key}:{sign}'
                for key in ('food','wood','stone','iron','gold') for sign in ('minus','plus')},kind='archive')
            shot(page,'archive-supplies-large-targets')
            tap(page,'loadout:army')
            room_target_sizes(page,'archive troops',shared|{f'loadout:{unit}:{sign}'
                for unit in ('militia','archer','cavalry','siege') for sign in ('minus','plus')},kind='archive')
            shot(page,'archive-troops-large-targets')
            start=snap(page)['draft']['army']['siege']
            for sign,expected in (('plus',lambda n:start+5*n),('minus',lambda n:start+25-5*n)):
                button=next(b for b in snap(page)['buttons'] if b['id']=='loadout:siege:'+sign)
                dx,dy=button['w']/2-4,button['h']/2-4
                taps=0
                for ox,oy in ((0,0),(-dx,-dy),(dx,-dy),(-dx,dy),(dx,dy)):
                    started=len(input_times);point(page,button['x']+ox,button['y']+oy);page.wait_for_timeout(90);taps+=1
                    observed=snap(page)['draft']['army']['siege']
                    assert observed==expected(taps),('siege',sign,ox,oy,{'expected':expected(taps),'observed':observed,
                        'callMs':round(input_times[started]*1000,1),'input':page.evaluate('() => (window.__shanheInputLog || []).slice(-6)')})
                check(f'siege {sign} center and four corners each change exactly five',taps==5)
            after=snap(page)
            check('archive corner hits leave the saved draft and server revision unchanged',
                after['draft']==before['draft'] and after['server']['revision']==before['server']['revision'] and not after['netError'])
            tap(page,'archive-summary')
            room_target_sizes(page,'archive summary',{'archive-prev','archive-summary','archive-loadout','archive-next',
                'archive-start-loadout','archive-new-campaign'},kind='archive')
            shot(page,'archive-summary-large-targets')
            tap(page,'archive-loadout');tap(page,'loadout:resources')
        def frame_time_ms(page, frames=40):
            return page.evaluate("""async frames => {
                const gaps=[];let last=performance.now();
                await new Promise(done=>{function step(now){gaps.push(now-last);last=now;
                    if(gaps.length>=frames)done();else requestAnimationFrame(step);}requestAnimationFrame(step);});
                gaps.sort((a,b)=>a-b);
                return {median:Math.round(gaps[Math.floor(frames/2)]*10)/10,max:Math.round(gaps[frames-1]*10)/10};
            }""",frames)
        def input_commit_probe(page, iterations):
            # Harness diagnostic, not a game check. CDP Input.insertText returns before the
            # renderer acknowledges the text, so a read issued immediately afterwards can
            # still observe the previous value. No code text is retained.
            tap(page,'tab:network');assert snap(page)['server']['room'] is None
            point(page,390,910);focus_input(page)
            result={'iterations':iterations,'immediateLabelMismatch':0,'immediateDomMismatch':0,
                'labelBehindDom':0,'unsettled':0,'settleMs':[],'frames':frame_time_ms(page)}
            for i in range(iterations):
                code=''.join(chr(65+(i//(26**k))%26) for k in (5,4,3,2,1,0))
                page.keyboard.press('Control+A');page.keyboard.insert_text(code)
                state=page.evaluate("""expected => {
                    """+LIVE_BOX+"""
                    const label=node?.getComponentsInChildren(cc.Label).find(l=>l.node.name==='Value')?.string ?? null;
                    const active=document.activeElement;
                    return {label:label===expected,dom:active?.value===expected,
                        focused:['INPUT','TEXTAREA'].includes(active?.tagName)};
                }""",code)
                result['immediateLabelMismatch']+=not state['label'];result['immediateDomMismatch']+=not state['dom']
                result['labelBehindDom']+=state['dom'] and not state['label']
                assert state['focused'],'room input lost focus although no redraw was allowed'
                if not state['label'] or not state['dom']:
                    started=time.perf_counter()
                    try:
                        page.wait_for_function("expected => document.activeElement?.value===expected",arg=code,timeout=3000)
                        result['settleMs'].append(round((time.perf_counter()-started)*1000,1))
                    except Exception:result['unsettled']+=1
            page.keyboard.press('Tab')
            wait(page,"!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)")
            report['inputCommitProbe']=result
        def redraw_window_probe(page, iterations):
            # Diagnostic with real mouse input. Re-selecting the current tab redraws the
            # same page. Measures how long the retired tree (inactive, pending destruction)
            # stays attached, and whether a depth-first search returns its code box.
            tap(page,'tab:network');assert snap(page)['server']['room'] is None
            result={'iterations':iterations,'frames':frame_time_ms(page),'window':[],
                'retiredReadFirst':0,'typedCodeInRetired':0,'typedCodeInLive':0,'singleBox':0}
            for i in range(iterations):
                page.wait_for_timeout(200)
                tab=next(x for x in snap(page)['buttons'] if x['id']=='tab:network')
                previous=room_input_state(page)['nodeId']
                point(page,tab['x'],tab['y'])
                if i%2==0:
                    result['window'].append(page.evaluate("""previous => new Promise(done => {
                        const started=performance.now();
                        const boxes=()=>{const all=[];(function walk(x){if(x.name==='RoomCodeInput')all.push(x);
                            for(const c of x.children)walk(c);})(cc.director.getScene());return all;};
                        const first=boxes();
                        const firstState={count:first.length,liveChanged:first.some(n=>n.activeInHierarchy&&n.uuid!==previous)};
                        (function step(){const now=boxes();const ms=Math.round(performance.now()-started);
                            const settled=now.length===1&&now[0].uuid!==previous;
                            if(settled||ms>2000)done({...firstState,settled,settledMs:ms});else requestAnimationFrame(step);})();
                    })""",previous))
                    continue
                code=''.join(chr(65+(i//(26**k))%26) for k in (5,4,3,2,1,0))
                point(page,390,910);focus_input(page)
                page.keyboard.press('Control+A');page.keyboard.insert_text(code)
                state=page.evaluate("""expected => {
                    function first(n){ if(n.name==='RoomCodeInput')return n;
                        for(const c of n.children){const r=first(c);if(r)return r;} }
                    function live(n){ if(n.name==='RoomCodeInput'&&n.activeInHierarchy)return n;
                        for(const c of n.children){const r=live(c);if(r)return r;} }
                    const value=node=>node?.getComponentsInChildren(cc.Label).find(l=>l.node.name==='Value')?.string ?? null;
                    const a=first(cc.director.getScene()),b=live(cc.director.getScene());
                    return {retiredReadFirst:!!a&&!!b&&a.uuid!==b.uuid,singleBox:a===b,
                        retired:value(a)===expected,live:value(b)===expected};
                }""",code)
                result['retiredReadFirst']+=state['retiredReadFirst'];result['singleBox']+=state['singleBox']
                result['typedCodeInRetired']+=state['retired'];result['typedCodeInLive']+=state['live']
                page.keyboard.press('Tab')
                wait(page,"!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)")
                page.wait_for_timeout(150)
            report['redrawWindowProbe']=result
        def command_sizes(page, panel=False):
            buttons=snap(page)['buttons']
            ids={'battle-unit','battle-recruit-count','battle-split','battle-merge','battle-recruit','battle-surrender','close-battle-orders'} if panel else {'battle-move','battle-orders'}
            targets=[b for b in buttons if b['id'] in ids or (not panel and b['id'].startswith('squad:'))]
            assert ids.issubset({b['id'] for b in targets})
            box=page.locator('#GameCanvas').bounding_box()
            scale=min(box['width']/780,box['height']/1688)
            for target in targets:
                assert min(target['w'],target['h'])*scale>=44,target['id']
                for other in buttons:
                    if target['id']==other['id']:continue
                    assert ((target['w']+other['w'])/2<=abs(target['x']-other['x']) or
                            (target['h']+other['h'])/2<=abs(target['y']-other['y'])),(target['id'],other['id'])
            check(('panel' if panel else 'main battle')+' command targets meet 44 CSS pixels without overlap',True)
        def retry_target(page,name):
            # Wherever a page puts the network retry (in its band, or as the second action of an
            # archive view), it must be a real 44 CSS pixel target that shares pixels with nothing.
            current=snap(page);buttons=current['buttons']
            assert current['netError'] and any(b['id']=='network-retry' for b in buttons),name
            retry=next(b for b in buttons if b['id']=='network-retry')
            box=page.locator('#GameCanvas').bounding_box()
            scale=min(box['width']/780,box['height']/1688)
            assert min(retry['w'],retry['h'])*scale>=44,(name,retry['w'],retry['h'])
            for other in buttons:
                if other['id']=='network-retry':continue
                assert ((retry['w']+other['w'])/2<=abs(retry['x']-other['x']) or
                        (retry['h']+other['h'])/2<=abs(retry['y']-other['y'])),(name,other['id'])
            check(name+' retry target meets 44 CSS pixels without overlap',True)
        def squad_details(page, name):
            current=snap(page)
            battle=current['server']['room']['battle']
            squad=next(q for q in battle['squads'] if q['id']==current['battleSelection']['squadId'] and q['side']==battle['side'])
            units=squad['units']
            expected=f"乡勇 {units['militia']} · 弓手 {units['archer']}\n骑兵 {units['cavalry']} · 攻城车 {units['siege']}"
            labels=page.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy).map(l=>l.string)")
            check(name+' selected squad composition matches authoritative own view',expected in labels)
            check(name+' squad position and supply are displayed',
                any(('行军：' if squad['moving'] else '驻地：') in s and
                    ('补给畅通' if squad['supplied'] else '补给中断') in s for s in labels))
        def strength_line(page,node_id):
            # The line the map draws under a place, read from the live scene: its text and the
            # size the engine kept (a size in the source is only a ceiling). The line is read two
            # frames on and again while none hangs in its place, at most fifteen times.
            control=next(b for b in snap(page)['buttons'] if b['id']==f'battle-node:{node_id}')
            for attempt in range(15):
                lines=read_in_two_frames(page,STRENGTH_LINES)
                # The line hangs 49 design pixels below the centre of the place's hit region (three under the name plate;
                # it hung at 47 up to 045). It is looked for within one pixel, so that a line hanging where it did
                # is not taken for one hanging where it should.
                near=[l for l in lines if abs(l['x']-control['x'])<=4 and abs(l['y']-(control['y']+49))<=1]
                if len(near)==1:break
            return near[0] if len(near)==1 else {'text':None,'seen':lines}
        def squad_button_text(squad):
            # What a squad's button must say: its name and strength, then where it stands or marches.
            heading=squad['moving']['to'] if squad['moving'] else squad['nodeId']
            return f"{squad['id'].upper()} · {sum(squad['units'].values())}兵\n{'往' if squad['moving'] else '在'}{PLACES[heading]}"
        def button_label(page,control_id):
            # The text drawn inside a control, read from the live scene (the snapshot carries ids, not labels).
            page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
            c=next(b for b in snap(page)['buttons'] if b['id']==control_id)
            labels=page.evaluate("""() => cc.director.getScene().getComponentsInChildren(cc.Label)
                .filter(l=>l.node.activeInHierarchy&&l.string)
                .map(l=>({text:l.string,x:l.node.position.x+390,y:844-l.node.position.y}))""")
            return [l['text'] for l in labels if abs(l['x']-c['x'])<=c['w']/2 and abs(l['y']-c['y'])<=c['h']/2]
        def page_labels(page):
            # Every text on screen, read from the live scene.
            return page.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy).map(l=>l.string)")
        def verdict(page):
            # The result panel as this side reads it: its title, then the line under it.
            labels=page_labels(page)
            title=next((s for s in labels if s in ('此战告捷','整军再来','此战平局')),None)
            line=next((s.split('\n')[0] for s in labels if '原统一档案与物资没有被消耗' in s),None)
            return title,line
        def open_orders(page):
            before=snap(page)
            tap(page,'battle-orders')
            after=snap(page)
            assert after['modal']=='battle-orders'
            assert before['server']['revision']==after['server']['revision']
            # Opening the panel selects nothing. A squad the authority has just lost cannot stay
            # selected: the page then selects the first own squad, or none (run 141: b1 was wiped
            # out at the centre in the hundred milliseconds the panel took to open).
            battle=after['server']['room']['battle'];own=[q['id'] for q in battle['squads'] if q['side']==after['server']['room']['side']]
            expected=dict(before['battleSelection'])
            if expected['squadId'] not in own:expected['squadId']=own[0] if own else ''
            assert expected==after['battleSelection'],(before['battleSelection'],after['battleSelection'],own)
        def end_room_input(page):
            before=room_input_state(page)
            assert before['nodeId'] and before['focused'],'room input must own focus before Tab'
            page.keyboard.press('Tab')
            page.wait_for_function("""old => {
                """+LIVE_BOX+"""
                return node && node.uuid!==old && !['INPUT','TEXTAREA'].includes(document.activeElement?.tagName);
            }""",arg=before['nodeId'],timeout=5000)
            # Observe the scheduled redraw, not a fixed delay or a forced blur.
            # A wrong button state still fails; do not wait until it becomes enabled.
            # Both reads resolve the active box: a retired tree stays attached until the
            # end of its frame, and its stale text must not stand in for the typed code.
            after=room_input_state(page)
            button=next(b for b in snap(page)['buttons'] if b['id']=='room-join')
            expected=bool(re.fullmatch('[A-Z]{6}',before['value'].strip().upper()))
            if after['value']!=before['value'].upper():
                # Lengths and flags only; the room code itself is never written out.
                report['roomInputMismatch']={'beforeLength':len(before['value'] or ''),'afterLength':len(after['value'] or ''),
                    'sameIgnoringCase':(before['value'] or '').upper()==(after['value'] or '').upper()}
                shot(page,'room-input-mismatch')
            assert after['value']==before['value'].upper(),'room code changed during redraw'
            assert button['enabled']==expected,'room join state disagrees with the entered code'
            report.setdefault('roomInputRedraws',[]).append({
                'nodeReplaced':after['nodeId']!=before['nodeId'],
                'textPreserved':after['value']==before['value'].upper(),
                'expectedJoinEnabled':expected,'actualJoinEnabled':button['enabled'],
                'focusedAfter':after['focused']})
            check('ending room input does not refocus replacement',not after['focused'])
        def disabled(page, id, name):
            before=snap(page)
            button=next(b for b in before['buttons'] if b['id']==id)
            check(name+' disabled',not button['enabled'])
            point(page,button['x'],button['y'])
            page.wait_for_timeout(180)
            check(name+' sends no command',snap(page)['server']['revision']==before['server']['revision'] and not snap(page)['netError'])
        def days(page, count=1):
            for _ in range(count): tap(page,'next-day')
        def upgrade(page, id, target):
            for _ in range(900):
                s=snap(page)
                if s['buildings'][id]>=target:return
                tap(page,'tab:home');tap(page,f'building:{id}')
                if tap(page,'build',True):
                    while snap(page)['construction']:days(page)
                else:days(page)
            raise AssertionError('upgrade stalled '+id)
        def train(page,id,target):
            tap(page,'tab:army')
            for _ in range(900):
                if snap(page)['army'][id]>=target:return
                if not tap(page,f'recruit:{id}',True):days(page)
            raise AssertionError('training stalled '+id)
        def ratio(page,site,region):
            tap(page,'tab:world')
            if snap(page)['region']!=region:tap(page,f'region:{region}')
            tap(page,f'site:{site}')
            text=page.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).map(l=>l.string).find(t=>t.startsWith('我军 ')&&t.includes('守军'))")
            nums=re.findall(r'[0-9][0-9,]*',text)
            return int(nums[0].replace(',',''))/int(nums[1].replace(',',''))
        def fight(page,site):
            for _ in range(800):
                if tap(page,'attack',True):break
                days(page)
            wait(page,"s.modal==='result'||s.modal==='victory'")
            check('server campaign victory '+site,snap(page)['lastBattle']['won'])
            tap(page,'close-result')
        def policy(page,region):
            tap(page,'tab:chronicle');tap(page,f'policy:{region}');tap(page,'policy:civil');tap(page,'confirm-policy')
        def campaign(page,name):
            upgrade(page,'farm',2);upgrade(page,'lumber',2)
            suffixes=['bandit','village','mine','raiders','pass','city','fort']
            for suffix in suffixes:
                site=f'r1-{suffix}'
                for _ in range(100):
                    if ratio(page,site,0)>=1.25:break
                    train(page,'militia',snap(page)['army']['militia']+5)
                fight(page,site)
            policy(page,0)
            for id,level in [('warehouse',1),('hall',2),('farm',3),('lumber',3),('quarry',3),('mine',2),('market',2),('homes',2),('archery',1),('warehouse',2),('hall',3),('warehouse',3),('hall',4),('farm',4),('mine',3),('market',3),('homes',4),('workshop',4),('archery',2)]:upgrade(page,id,level)
            for region in range(1,6):
                for suffix in suffixes:
                    site=f'r{region+1}-'+('capital' if region==5 and suffix=='fort' else suffix)
                    train(page,'archer',18);train(page,'siege',15+region*14)
                    for _ in range(100):
                        if ratio(page,site,region)>=1.18:break
                        train(page,'siege',snap(page)['army']['siege']+5)
                    fight(page,site)
                    if suffix=='city':policy(page,region)
                print(name, 'server campaign',len(snap(page)['owned']),'/42',flush=True)
            check(name+' server-owned archive',snap(page)['archiveCount']==1 and snap(page)['won'] and len(snap(page)['owned'])==42)
            shot(page,name+'-unified')
        def archive_feedback_geometry(page,name):
            current=snap(page)
            assert current['tab']=='archives' and not current['modal']
            feedback=page.evaluate("""() => {
                const labels=cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy);
                const boxes=labels.map(l=>{
                    const size=l.node.getComponent('cc.UITransform').contentSize;
                    return {text:l.string,layer:l.node.parent.name,x:l.node.position.x+390,
                        y:844-l.node.position.y,w:size.width,h:size.height};
                });
                return {messages:boxes.filter(b=>['Notice','NetworkError','SaveWarning'].includes(b.layer)),
                    guidance:boxes.filter(b=>b.layer==='Page' && (b.text.includes('编队已锁定') || b.text.includes('配置符合本地预算') || b.text.includes('超过上限')))};
            }""")
            assert feedback['messages'],name+' feedback must actually be visible'
            def overlaps(a,b):return (abs(a['x']-b['x'])*2<a['w']+b['w'] and abs(a['y']-b['y'])*2<a['h']+b['h'])
            # Bound the full painted surfaces around the observed text, not just glyphs.
            surfaces=[]
            for msg in feedback['messages']:
                surface=dict(msg)
                if msg['layer']=='Notice':surface.update(x=390,y=msg['y'],w=716,h=68)
                # Archive views carry the network reminder as a text band; its retry is the page's second action.
                elif msg['layer']=='NetworkError':surface.update(x=390,y=msg['y'],w=740,h=68)
                else:surface.update(x=390,y=msg['y']+1,w=740,h=58)
                surfaces.append((msg['layer'],surface))
                for guidance in feedback['guidance']:assert not overlaps(surface,guidance),(name,'guidance')
            box=page.locator('#GameCanvas').bounding_box();scale=min(box['width']/780,box['height']/1688)
            for button in current['buttons']:
                for layer,surface in surfaces:assert not overlaps(surface,button),(name,layer,button['id'])
                if button['id']=='network-retry':assert min(button['w'],button['h'])*scale>=44,(name,'retry',button['w'],button['h'])
            check(name+' archive feedback leaves controls and guidance unobstructed',True)
            report.setdefault('archiveFeedback',[]).append({'stage':name,
                'layers':sorted(set(m['layer'] for m in feedback['messages'])),'overlaps':0})
        def archive_save_reply_loss(page):
            before=snap(page);bodies=[]
            def fault(route):
                bodies.append(route.request.post_data)
                body=json.loads(route.request.post_data);assert body['command']['type']=='loadout'
                if len(bodies)==1:
                    actual=route.fetch().json();assert actual['ok'];route.abort('internetdisconnected')
                else:route.continue_()
            page.context.route(origin+'/api/action',fault)
            try:
                button=next(b for b in before['buttons'] if b['id']=='save-loadout')
                point(page,button['x'],button['y']);wait(page,'!s.netBusy && !!s.netError')
                page.wait_for_timeout(1600)
                archive_feedback_geometry(page,'lost-save-reply')
                check('archive pending save keeps visible retry after polling',len(bodies)==1 and bool(snap(page)['netError']) and any(b['id']=='network-retry' for b in snap(page)['buttons']))
                retry_target(page,'archive editor reminder')
                check('archive room shortcut yields to the retry while the reply is unknown',
                    not any(b['id']=='loadout-to-room' for b in snap(page)['buttons']))
                shot(page,'archive-save-unknown')
                def quiet(control):  # local navigation while the reminder is displayed
                    button=next(b for b in snap(page)['buttons'] if b['id']==control)
                    point(page,button['x'],button['y']);page.wait_for_timeout(120)
                quiet('archive-summary')
                check('archive summary keeps the same reminder and swaps its second action for the retry',
                    bool(snap(page)['netError']) and not any(b['id']=='archive-new-campaign' for b in snap(page)['buttons']))
                retry_target(page,'archive summary reminder');shot(page,'archive-summary-reminder')
                quiet('archive-loadout');retry_target(page,'archive editor reminder again')
                tap(page,'network-retry');after=snap(page)
                check('archive room shortcut returns once the reply is confirmed',
                    any(b['id']=='loadout-to-room' for b in after['buttons']) and not any(b['id']=='network-retry' for b in after['buttons']))
                check('archive retry reuses exact saved body with one revision',len(bodies)==2 and len(set(bodies))==1 and after['server']['revision']==before['server']['revision']+1)
                check('archive save recovery preserves original archive and configuration',after['archives']==before['archives'] and after['savedLoadouts']==before['savedLoadouts'])
                archive_feedback_geometry(page,'confirmed-save-reply');shot(page,'archive-save-confirmed')
            finally:page.context.unroute(origin+'/api/action',fault)
        def loadout(page, army=None, resources=None):
            if army is None:army={'militia':0,'archer':15,'cavalry':0,'siege':30}
            if resources is None:resources={'food':200,'wood':50,'stone':0,'iron':0,'gold':50}
            tap(page,'tab:archives');tap(page,'archive-loadout');tap(page,'loadout:army')
            for unit,target in army.items():
                for _ in range(100):
                    count=snap(page)['draft']['army'][unit]
                    if count==target:break
                    tap(page,f'loadout:{unit}:'+('plus' if count<target else 'minus'))
            tap(page,'loadout:resources')
            for resource,target in resources.items():
                for _ in range(200):
                    count=snap(page)['draft']['resources'][resource]
                    if count==target:break
                    tap(page,f'loadout:{resource}:'+('plus' if count<target else 'minus'))
            check('server expedition is within limits',snap(page)['assessment']['ready'])
            tap(page,'save-loadout')
        def move(page,node):
            side=snap(page)['server']['room']['side']
            tap(page,f'battle-node:{node}');tap(page,'battle-move')
            wait(page,f"s.server.room.battle.squads.some(q=>q.side==='{side}'&&q.nodeId==='{node}'&&!q.moving)",45000)
        def locked_editor(page,name):
            tap(page,'tab:archives');tap(page,'archive-loadout');tap(page,'loadout:army')
            before=snap(page)
            labels=page.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy).map(l=>l.string)")
            check(name+' archive editor explains room lock',any('编队已锁定' in s for s in labels))
            disabled(page,'loadout:archer:plus',name+' locked troop increase')
            disabled(page,'loadout:archer:minus',name+' locked troop decrease')
            disabled(page,'save-loadout',name+' locked save')
            tap(page,'loadout:resources')
            disabled(page,'loadout:food:plus',name+' locked food increase')
            disabled(page,'loadout:food:minus',name+' locked food decrease')
            after=snap(page)
            check(name+' disabled editing preserves draft saved loadouts and archives',
                after['draft']==before['draft'] and after['savedLoadouts']==before['savedLoadouts'] and after['archives']==before['archives'])
            shot(page,name+'-loadout-locked')
            tap(page,'loadout-to-room')
        def ready_lock_before_start(a,b):
            before=snap(a);archive_id=before['selectedArchiveId'];saved=before['savedLoadouts'][archive_id]
            tap(a,'room-ready')
            wait(a,"s.server.room?.phase==='waiting' && s.server.room.players.find(p=>p.side==='a').ready")
            locked_editor(a,'prepared')
            tap(a,'room-ready')
            wait(a,"s.server.room?.phase==='waiting' && !s.server.room.players.find(p=>p.side==='a').ready")
            tap(a,'tab:archives');tap(a,'archive-loadout');tap(a,'loadout:resources')
            check('cancel readiness unlocks draft changes and save',all(next(b for b in snap(a)['buttons'] if b['id']==id)['enabled'] for id in ('loadout:food:plus','loadout:food:minus','save-loadout')))
            before_edit=snap(a);tap(a,'loadout:food:plus')
            check('unlocked draft edit remains local until save',snap(a)['draft']['resources']['food']==saved['resources']['food']+50 and snap(a)['server']['revision']==before_edit['server']['revision'])
            tap(a,'save-loadout')
            check('unready room accepts edited expedition',snap(a)['savedLoadouts'][archive_id]['resources']['food']==saved['resources']['food']+50 and not next(p for p in snap(a)['server']['room']['players'] if p['side']=='a')['ready'])
            if args.archive_feedback:archive_feedback_geometry(a,'unready-saved')
            shot(a,'unready-loadout-editable')
            tap(a,'loadout:food:minus');tap(a,'save-loadout')
            check('restored loadout matches precheck without spending original archive',snap(a)['savedLoadouts'][archive_id]==saved and snap(a)['archives']==before['archives'])
            tap(a,'loadout-to-room');tap(a,'room-ready')
            wait(b,"s.server.room.players.find(p=>p.side==='a').ready")
            tap(b,'tab:archives');tap(b,'archive-loadout');tap(b,'loadout:army')
            check('opponent readiness does not lock our unready editor',next(x for x in snap(b)['buttons'] if x['id']=='loadout:archer:plus')['enabled'] and next(x for x in snap(b)['buttons'] if x['id']=='save-loadout')['enabled'])
            tap(b,'loadout-to-room')
        def ended_editor(page):
            tap(page,'tab:archives');tap(page,'archive-loadout');tap(page,'loadout:army')
            before=snap(page)
            check('ended room unlocks archive editing without leaving first',next(x for x in before['buttons'] if x['id']=='loadout:archer:plus')['enabled'] and next(x for x in before['buttons'] if x['id']=='save-loadout')['enabled'])
            tap(page,'save-loadout');after=snap(page)
            check('ended room save succeeds without modifying archived resources',after['server']['revision']==before['server']['revision']+1 and after['savedLoadouts']==before['savedLoadouts'] and after['archives']==before['archives'])
            if args.archive_feedback:archive_feedback_geometry(page,'ended-saved')
            shot(page,'ended-loadout-editable');tap(page,'loadout-to-room')
        def waiting_room_ended(page, context):
            # From 057: a room that ends before a match begins — here its only player is not heard from for longer than the grace — has
            # neither a battle nor a result, and the page says that none began. Until 056 it spoke of a match cut short: the run 478 of
            # 056 read that on the lobby page of a player whose room had ended while they waited in it alone. The page is taken offline
            # for 76 seconds, longer than the five seconds before the grace and the minute of it, and is heard again before anything is read.
            tap(page,'tab:network')
            check('the player is in the lobby before the room is made',snap(page)['server']['room'] is None)
            tap(page,'room-create');wait(page,"s.server.room?.phase==='waiting'")
            code=snap(page)['server']['room']['code']
            context.set_offline(True)
            try:
                page.wait_for_timeout(76000)
            finally:context.set_offline(False)
            wait(page,"!s.netError && s.server.room?.phase==='ended'",90000)
            room=snap(page)['server']['room']
            check('a room left before a match began has neither a battle nor a result',
                room['code']==code and room.get('reason')=='both-disconnected' and room['battle'] is None and room.get('result') is None)
            labels=page_labels(page)
            check('the page says of it that no match began',
                '房间已结束：双方都断开了连接\n没有开过对局，不判胜负。' in labels)
            check('and not that a match was cut short',
                not any('对局已中断' in s or '对局中止' in s or '没有可恢复的终局记录' in s for s in labels))
            shot(page,'waiting-room-ended')
            report['waitingRoomEnded']={'code':code,'reason':room.get('reason'),'offlineMs':76000,
                'note':'the only player of a waiting room was not heard from past the grace; the room ended with no match begun'}
            tap(page,'room-leave');wait(page,'s.server.room===null')
            check('leaving it comes back to the lobby',
                next(x for x in snap(page)['buttons'] if x['id']=='room-create')['enabled'])
        def score_victory_match(a,b,originals):
            # No test clock, injected owner, score or winner. The ordinary server
            # runs for approximately18 minutes while both browsers keep polling.
            army={'militia':0,'archer':10,'cavalry':0,'siege':0}
            resources={'food':600,'wood':0,'stone':0,'iron':0,'gold':0}
            loadout(a,army,resources);loadout(b,army,resources)
            tap(a,'tab:network');tap(a,'room-create');wait(a,"s.server.room?.phase==='waiting'")
            code=snap(a)['server']['room']['code']
            tap(b,'tab:network');point(b,390,910);focus_input(b);b.keyboard.press('Control+A');b.keyboard.insert_text(code);end_room_input(b)
            tap(b,'room-join');tap(a,'room-ready');tap(b,'room-ready')
            wait(a,"s.server.room?.phase==='playing'");wait(b,"s.server.room?.phase==='playing'")
            for node in ('food-a','pass-a','camp-a','center'):move(a,node)
            arrived=snap(a)['server']['room']['battle']
            check('score scenario captures center via normal supplied route',
                next(n for n in arrived['nodes'] if n['id']=='center')['owner']=='a' and
                any(q['side']=='a' and q['nodeId']=='center' and q['supplied'] for q in arrived['squads']))
            entry=arrived['scores']['a']
            check('taking center gives no immediate winning score',entry<5 and arrived['status']=='playing')
            open_orders(a)
            wait(a,"s.server.room.battle.scores.a>=1",45000)
            check('score advances while command panel stays open',snap(a)['modal']=='battle-orders')
            shot(a,'score-first-point-panel')
            tap(a,'close-battle-orders')
            wait(a,"s.server.room.battle.scores.a>=50 || s.server.room.phase==='ended'",650000)
            mid=snap(a)['server']['room']['battle']
            check('halfway score is authoritative and match still playing',mid['status']=='playing' and 50<=mid['scores']['a']<55 and mid['scores']['b']==0)
            wait(b,"s.server.room.battle.scores.a>=50",10000)
            shot(a,'score-halfway-a');shot(b,'score-halfway-b')
            player=snap(a)['server']['playerId']
            a.reload();wait(a,"s.online && !s.netBusy && s.server.room?.phase==='playing'")
            reloaded=snap(a)
            check('reload preserves identity room and accumulated score',reloaded['server']['playerId']==player and
                reloaded['server']['room']['code']==code and reloaded['server']['room']['battle']['scores']['a']>=mid['scores']['a'])
            wait(a,"s.server.room.battle.scores.a>=99 || s.server.room.phase==='ended'",650000)
            near=snap(a)['server']['room']['battle']
            check('ninety nine points has not ended the match',near['status']=='playing' and near['scores']=={'a':99,'b':0})
            open_orders(a);shot(a,'score-near-victory-panel')
            wait(a,"s.server.room?.phase==='ended'",30000);wait(b,"s.server.room?.phase==='ended'",10000)
            av=snap(a);bv=snap(b);battle=av['server']['room']['battle'];other=bv['server']['room']['battle']
            check('one hundred points naturally ends without siege surrender or elimination',
                battle['reason']=='score' and battle['winner']=='a' and battle['scores']=={'a':100,'b':0})
            check('both clients agree on natural score winner and scores',other['reason']=='score' and other['winner']=='a' and other['scores']==battle['scores'])
            check('natural score ending closes the open command panel',av['modal']=='')
            check('both home walls and armies survive score victory',
                next(n for n in battle['nodes'] if n['id']=='home-a')['homeHp']==100 and
                next(n for n in other['nodes'] if n['id']=='home-b')['homeHp']==100 and
                sum(sum(q['units'].values()) for q in battle['squads'] if q['side']=='a')==10 and
                sum(sum(q['units'].values()) for q in other['squads'] if q['side']=='b')==10)
            # The reason is told to each side: the one whose points reached the target, and the other.
            report['scoreVerdict']={side:verdict(page) for side,page in (('a',a),('b',b))}
            check('score verdict text agrees for 此战告捷',verdict(a)==('此战告捷','据点积分达标'))
            check('score verdict text agrees for 整军再来',verdict(b)==('整军再来','对方据点积分达标'))
            check('natural score victory preserves both original archives',av['archives']==originals[0] and bv['archives']==originals[1])
            shot(a,'score-victory-a');shot(b,'score-victory-b')
            report['scoreMatch']={'arrivalTick':arrived['tick'],'halfwayTick':mid['tick'],'nearVictoryTick':near['tick'],
                'finalTick':battle['tick'],'winner':'a','reason':'score','scores':battle['scores'],
                'note':'uncontested real-time center control with midmatch reload; mechanism test, not competitive pacing'}
            tap(a,'room-leave');tap(b,'room-leave')
        def recruit_controls_match(a,b,originals):
            # Earned archives only. Extra food absorbs real input time; silver10
            # after the initial five recruits still makes five impossible.
            loadout(a,{'militia':0,'archer':5,'cavalry':0,'siege':0},
                {'food':150,'wood':50,'stone':0,'iron':50,'gold':50})
            loadout(b,{'militia':0,'archer':0,'cavalry':0,'siege':40},
                {'food':100,'wood':0,'stone':0,'iron':0,'gold':0})
            tap(a,'tab:network');tap(a,'room-create');wait(a,"s.server.room?.phase==='waiting'")
            code=snap(a)['server']['room']['code']
            tap(b,'tab:network');point(b,390,910);focus_input(b);b.keyboard.press('Control+A');b.keyboard.insert_text(code);end_room_input(b)
            tap(b,'room-join');tap(a,'room-ready');tap(b,'room-ready')
            wait(a,"s.server.room?.phase==='playing'");wait(b,"s.server.room?.phase==='playing'")
            tap(a,'battle-node:home-a');open_orders(a);command_sizes(a,panel=True)
            # Select cavalry and one recruit using actual controls, not snapshot mutation.
            for _ in range(4):
                if snap(a)['battleSelection']['unit']=='cavalry':break
                tap(a,'battle-unit')
            if snap(a)['battleSelection']['recruitCount']!=1:tap(a,'battle-recruit-count')
            before=snap(a);v=before['server']['room']['battle']
            check('locked cavalry is affordable but absent from own expedition technology',
                v['resources']['food']>=35 and v['resources']['iron']>=15 and v['resources']['gold']>=25
                and 'cavalry' not in v['unlockedUnits'])
            labels=a.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy).map(l=>l.string)")
            check('locked cavalry explains missing technology','兵种尚未解锁' in labels)
            disabled(a,'battle-recruit','locked cavalry recruitment')
            after=snap(a)['server']['room']['battle']
            check('locked recruitment spends no iron or silver',all(after['resources'][k]==v['resources'][k] for k in ('iron','gold')))
            shot(a,'locked-cavalry-panel')
            for _ in range(4):
                if snap(a)['battleSelection']['unit']=='militia':break
                tap(a,'battle-unit')
            tap(a,'battle-recruit-count')
            check('recruit amount returns to five without sending command',
                snap(a)['battleSelection']['recruitCount']==5 and snap(a)['server']['revision']==before['server']['revision'])
            tap(a,'battle-recruit');tap(a,'battle-merge');tap(a,'close-battle-orders')
            for node in ('iron-a','ford-a'):move(a,node)
            for node in ('iron-b','ford-b','ford-a'):move(b,node)
            wait(a,"!s.server.room.battle.squads.some(q=>q.side==='a')")
            lost=snap(a)['server']['room']['battle']
            check('normal enemy combat wipes own army but affordable rebuilding keeps match active',
                lost['status']=='playing' and lost['resources']['gold']==10 and lost['resources']['food']>=15)
            tap(a,'battle-node:home-a');open_orders(a)
            disabled(a,'battle-recruit','unaffordable five after army defeat')
            before=snap(a);tap(a,'battle-recruit-count')
            check('one recruit selection preserves command revision',
                snap(a)['server']['revision']==before['server']['revision'] and snap(a)['battleSelection']['recruitCount']==1)
            labels=a.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy).map(l=>l.string)")
            check('one soldier exact cost is visible','补充1乡勇：粮15  木5  银8' in labels)
            check('one affordable recruit is enabled without an existing squad',next(x for x in snap(a)['buttons'] if x['id']=='battle-recruit')['enabled'])
            shot(a,'single-rebuild-ready')
            before=snap(a);tap(a,'battle-recruit');after=snap(a);av=after['server']['room']['battle']
            own=[q for q in av['squads'] if q['side']=='a']
            check('actual one-soldier rebuild creates one home squad',len(own)==1 and own[0]['nodeId']=='home-a' and own[0]['units']['militia']==1 and sum(own[0]['units'].values())==1)
            check('one-soldier rebuild spends one command and exact wood silver',
                after['server']['revision']==before['server']['revision']+1 and
                before['server']['room']['battle']['resources']['wood']-av['resources']['wood']==5 and
                before['server']['room']['battle']['resources']['gold']-av['resources']['gold']==8)
            shot(a,'single-rebuild-completed')
            report['recruitControls']={'wipedAtTick':lost['tick'],'rebuiltAtTick':av['tick'],
                'silverBefore':before['server']['room']['battle']['resources']['gold'],'silverAfter':av['resources']['gold'],
                'rebuiltTroops':1,'note':'actual-input defeat and one-soldier rebuilding; not a balance test'}
            tap(a,'battle-recruit-count')  # restore default for later scenarios
            tap(a,'close-battle-orders');open_orders(b);tap(b,'battle-surrender');tap(b,'confirm-surrender')
            wait(a,"s.server.room?.phase==='ended'")
            check('recruit controls test preserves both original archives',snap(a)['archives']==originals[0] and snap(b)['archives']==originals[1])
            tap(a,'room-leave');tap(b,'room-leave')
            loadout(a);loadout(b)
        def retreat_upkeep(page):
            # No captured food nodes or recruitment yet. Align by read-only ticks,
            # then issue actual input; verify that reversal is still in flight at
            # the economy boundary rather than accepting a stationary-home pass.
            wait(page,"s.server.room.battle.tick%10===1")
            before=snap(page)['server']['room']['battle']
            assert all(n['owner']!='a' for n in before['nodes'] if n['id']!='home-a')
            mouths=sum(sum(q['units'].values()) for q in before['squads'] if q['side']=='a')
            cost=(mouths+39)//40
            tap(page,'battle-node:food-a');tap(page,'battle-move')
            marched=snap(page)['server']['room']['battle']
            target_tick=(marched['tick']//10+1)*10
            assert target_tick-marched['tick']>=7,'missed intended economy window; do not fake timing'
            wait(page,f"s.server.room.battle.tick>={target_tick-2}")
            tap(page,'battle-node:home-a');tap(page,'battle-move')
            returning=snap(page)['server']['room']['battle']
            squad=next(q for q in returning['squads'] if q['side']=='a')
            assert returning['tick']<target_tick and squad['moving']['to']=='home-a'
            wait(page,f"s.server.room.battle.tick>={target_tick}")
            after=snap(page)['server']['room']['battle']
            squad=next(q for q in after['squads'] if q['side']=='a')
            check('retreat crosses food tick with last-visited home still supplied',
                after['tick']<target_tick+3 and squad['nodeId']=='home-a' and squad['supplied'] and
                squad['moving'] is not None and squad['moving']['from']=='food-a' and squad['moving']['to']=='home-a')
            check('supplied retreat pays exactly one economy interval of food',
                before['resources']['food']-after['resources']['food']==cost)
            shot(page,'retreat-food-tick')
            report['retreatUpkeep']={'beforeTick':before['tick'],'reversalTick':returning['tick'],
                'afterTick':after['tick'],'troops':mouths,'foodBefore':before['resources']['food'],
                'foodAfter':after['resources']['food'],'expectedCost':cost,'inFlightAtCheck':True}
            wait(page,"s.server.room.battle.squads.some(q=>q.side==='a'&&!q.moving&&q.nodeId==='home-a')")
        def supply_cutoff_match(a,b,originals):
            # Both sides use their normally earned/saved loadouts. Enemy captures
            # the unoccupied rear pass via the north; no state injection or combat
            # fixture. A later reclaims the pass or captures a southern detour.
            tap(a,'tab:network');tap(a,'room-create');wait(a,"s.server.room?.phase==='waiting'")
            code=snap(a)['server']['room']['code']
            tap(b,'tab:network');point(b,390,910);focus_input(b);b.keyboard.press('Control+A');b.keyboard.insert_text(code);end_room_input(b)
            tap(b,'room-join');tap(a,'room-ready');tap(b,'room-ready')
            wait(a,"s.server.room?.phase==='playing'");wait(b,"s.server.room?.phase==='playing'")
            for node in ('food-a','pass-a','camp-a'):move(a,node)
            for node in ('food-b','pass-b','tower-b','tower-a','pass-a'):move(b,node)
            wait(a,"s.server.room.battle.nodes.some(n=>n.id==='pass-a'&&n.owner==='b') && s.server.room.battle.squads.some(q=>q.side==='a'&&!q.supplied)")
            cut=snap(a)['server']['room']['battle']
            own=lambda battle:next(q for q in battle['squads'] if q['side']=='a')
            troops=lambda battle:sum(own(battle)['units'].values())
            check('enemy rear-pass capture cuts a fed frontline squad',
                cut['resources']['food']>75 and own(cut)['nodeId']=='camp-a' and not own(cut)['supplied'])
            check('real cutoff emits the supply warning',any('补给中断' in line for line in cut['events']))
            open_orders(a);squad_details(a,'supply cutoff')
            labels=a.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy).map(l=>l.string)")
            check('command panel reports actual cutoff',any('补给中断 · 尽快连通粮道' in line for line in labels))
            before=snap(a)
            check('disconnected camp explains missing supply road','未连通己方粮道' in labels)
            disabled(a,'battle-recruit','disconnected owned camp recruitment')
            after=snap(a)
            check('disabled disconnected recruitment spends no wood or silver',
                all(before['server']['room']['battle']['resources'][key]==after['server']['room']['battle']['resources'][key] for key in ('wood','gold')))
            shot(a,'supply-cutoff-panel');tap(a,'close-battle-orders')
            move(b,'tower-a')  # vacate the captured pass; do not attack A's camp
            wait(a,f"s.server.room.battle.tick>={cut['tick']+35}")
            attrition=snap(a)['server']['room']['battle']
            check('sustained real cutoff causes attrition without a battle',
                not own(attrition)['supplied'] and troops(attrition)<troops(cut) and
                not any('交锋' in line for line in attrition['events']))
            shot(a,'supply-cutoff-attrition')
            if args.supply_detour:
                move(a,'ford-a')
                partial=snap(a)['server']['room']['battle']
                check('one isolated detour node does not falsely restore supply',not own(partial)['supplied'])
                move(a,'iron-a')
                restored=snap(a)['server']['room']['battle']
                # The original pass remains enemy-held; use its owner's public
                # view to confirm that fact if it left A's current vision.
                blocked_pass=next(n for n in snap(b)['server']['room']['battle']['nodes'] if n['id']=='pass-a')
                check('southern detour restores supply without recapturing the cut pass',
                    own(restored)['supplied'] and restored['resources']['food']>0 and blocked_pass['owner']=='b')
                check('detour owns both southern links and frontline camp',
                    all(next(n for n in restored['nodes'] if n['id']==node)['owner']=='a' for node in ('iron-a','ford-a','camp-a')))
                tap(a,'battle-node:camp-a');open_orders(a)
                check('reconnected camp can be selected while own squad is elsewhere',
                    snap(a)['battleSelection']['nodeId']=='camp-a' and own(snap(a)['server']['room']['battle'])['nodeId']=='iron-a' and
                    next(x for x in snap(a)['buttons'] if x['id']=='battle-recruit')['enabled'])
                shot(a,'supply-detour-camp-enabled');tap(a,'close-battle-orders')
                for node in ('ford-a','camp-a'):move(a,node)
                final=snap(a)['server']['room']['battle']
                check('return through detour keeps the frontline squad supplied',own(final)['supplied'] and own(final)['nodeId']=='camp-a')
                open_orders(a);squad_details(a,'detour restored');shot(a,'supply-detour-restored')
            else:
                move(a,'pass-a')
                restored=snap(a)['server']['room']['battle']
                check('recapturing rear pass restores supply with food remaining',
                    own(restored)['supplied'] and restored['resources']['food']>0 and
                    next(n for n in restored['nodes'] if n['id']=='pass-a')['owner']=='a')
                open_orders(a);squad_details(a,'supply restored');shot(a,'supply-restored-panel');tap(a,'close-battle-orders')
                move(a,'camp-a');open_orders(a)
            tap(a,'battle-recruit')
            check('reconnected frontline camp can recruit normally',len([q for q in snap(a)['server']['room']['battle']['squads'] if q['side']=='a'])==2)
            report['supplyMatch']={'cutObservedTick':cut['tick'],'attritionObservedTick':attrition['tick'],
                'restoredTick':restored['tick'],'troopsAtCut':troops(cut),'troopsAfterAttrition':troops(attrition),
                'troopsAtRecovery':troops(restored),
                **({'recovery':'southern-detour-original-pass-enemy','note':'real input capture, cutoff attrition and alternative-route recovery; not a balance test'}
                   if args.supply_detour else {'note':'real input capture, disconnected-camp disabled guard, attrition and recapture; not a balance test'})}
            tap(a,'close-battle-orders');open_orders(b);tap(b,'battle-surrender');tap(b,'confirm-surrender')
            wait(a,"s.server.room.battle.status==='ended'")
            check('supply-cutoff test preserves original archives',snap(a)['archives']==originals[0] and snap(b)['archives']==originals[1])
            tap(a,'room-leave');tap(b,'room-leave')
        def recruit_reply_loss(page):
            before=snap(page)
            bodies=[]
            def fault(route):
                bodies.append(route.request.post_data)
                body=json.loads(route.request.post_data)
                assert body['command']['type']=='battle' and body['command']['order']['type']=='recruit'
                if len(bodies)==1:
                    actual=route.fetch().json()
                    assert actual['ok']
                    route.abort('internetdisconnected')  # real recruitment committed; response lost
                else:route.continue_()
            page.context.route(origin+'/api/action',fault)
            try:
                button=next(b for b in before['buttons'] if b['id']=='battle-recruit')
                point(page,button['x'],button['y'])
                wait(page,'!s.netBusy && !!s.netError')
                page.wait_for_timeout(1600)
                check('committed recruitment keeps panel retry after successful polling',
                    snap(page)['modal']=='battle-orders' and bool(snap(page)['netError']) and
                    any(b['id']=='network-retry' for b in snap(page)['buttons']))
                retry=next(b for b in snap(page)['buttons'] if b['id']=='network-retry')
                box=page.locator('#GameCanvas').bounding_box()
                scale=min(box['width']/780,box['height']/1688)
                check('panel retry target meets 44 CSS pixels',min(retry['w'],retry['h'])*scale>=44)
                command_sizes(page,panel=True)  # also checks no overlap with the retry button
                shot(page,'recruitment-unknown-panel')
                # Local navigation must remain usable while the known pending error
                # is displayed, so do not use tap()'s normal no-error postcondition.
                for control in ('close-battle-orders','battle-orders'):
                    button=next(b for b in snap(page)['buttons'] if b['id']==control)
                    point(page,button['x'],button['y']);page.wait_for_timeout(100)
                    check('pending recruitment survives '+control,
                        bool(snap(page)['netError']) and len(bodies)==1 and
                        snap(page)['modal']==('' if control=='close-battle-orders' else 'battle-orders'))
                    if control=='close-battle-orders':
                        # The battlefield keeps both orders above the reminder band, which carries its own full-height retry.
                        retry_target(page,'battlefield reminder');command_sizes(page);shot(page,'battlefield-reminder')
                    else:retry_target(page,'panel reminder');command_sizes(page,panel=True)
                check('reopening panel does not automatically resubmit recruitment',len(bodies)==1 and bool(snap(page)['netError']))
                if args.pending_recruit_selection:
                    current=snap(page)
                    button=next(b for b in current['buttons'] if b['id']=='battle-recruit-count')
                    point(page,button['x'],button['y']);page.wait_for_timeout(100)
                    changed=snap(page)
                    check('quantity switch remains local while old recruitment awaits confirmation',
                        changed['battleSelection']['recruitCount']==1 and bool(changed['netError']) and
                        changed['server']['revision']==current['server']['revision'] and len(bodies)==1)
                    labels=page.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy).map(l=>l.string)")
                    check('pending quantity switch shows one-unit cost without hiding retry',
                        '补充1乡勇：粮15  木5  银8' in labels and any(b['id']=='network-retry' for b in changed['buttons']))
                    button=next(b for b in changed['buttons'] if b['id']=='battle-recruit')
                    check('different one-unit request would be affordable',button['enabled'])
                    point(page,button['x'],button['y']);page.wait_for_timeout(100);wait(page,'!s.netBusy')
                    blocked=snap(page)
                    check('pending old recruitment blocks the new quantity without another HTTP action',
                        len(bodies)==1 and bool(blocked['netError']) and blocked['server']['revision']==changed['server']['revision'])
                    shot(page,'pending-quantity-blocked')
                tap(page,'network-retry')
                after=snap(page)
                check('panel retry reuses exact committed recruitment body',len(bodies)==2 and len(set(bodies))==1 and not after['netError'])
                check('replayed recruitment consumes only one command revision',after['server']['revision']==before['server']['revision']+1)
                def militia(s):return sum(q['units']['militia'] for q in s['server']['room']['battle']['squads'] if q['side']=='a')
                check('replayed recruitment adds only five militia',militia(after)-militia(before)==5)
                if args.pending_recruit_selection:
                    original_order=json.loads(bodies[0])['command']['order']
                    check('retry confirms original five while UI still selects one',
                        original_order['count']==5 and after['battleSelection']['recruitCount']==1 and
                        before['server']['room']['battle']['resources']['wood']-after['server']['room']['battle']['resources']['wood']==25 and
                        before['server']['room']['battle']['resources']['gold']-after['server']['room']['battle']['resources']['gold']==40)
                    shot(page,'pending-quantity-confirmed')
                    report['pendingRecruitSelection']={'originalCount':5,'selectedCountAtRetry':1,
                        'requests':len(bodies),'sameBody':len(set(bodies))==1,
                        'revisionDelta':after['server']['revision']-before['server']['revision'],
                        'addedMilitia':militia(after)-militia(before),'woodCost':25,'silverCost':40}
                    tap(page,'battle-recruit-count')  # restore five for the unchanged base scenario
                shot(page,'recruitment-retry-confirmed')
            finally:page.context.unroute(origin+'/api/action',fault)
        def opponent_away_in_room(a,b):
            # The other side is not heard for some seconds while both wait in the room. The row of that
            # side says so on the page that stayed, and says what it prepared again once it is back.
            # The sentence of the map belongs to a match: it is not said in the room.
            heard="s.server.room.players.find(p=>p.side!==s.server.room.side).connected"
            row=lambda:next((s for s in page_labels(a) if s.startswith('对手 · ')),None)
            wait(a,"s.server.room.players.length===2")
            check('the waiting room says both sides before any is away',row()=='对手 · 等待准备')
            contexts[1].set_offline(True)
            try:
                wait(a,heard+"===false",20000)
                check('the waiting room says the other side is away',row()=='对手 · 连接中断' and NOTICE not in page_labels(a))
                shot(a,'opponent-away-room')
            finally:contexts[1].set_offline(False)
            wait(b,"!s.netError && s.server.room.players.find(p=>p.side==='b').connected")
            wait(a,heard)
            check('the waiting room row returns when the other side is back',row()=='对手 · 等待准备')
        def no_frames_in_room(a,b):
            # The page of the other side gets no frame for a while, as a tab in the background or a window
            # another one covers gets none: its engine is paused, so its update() is not called. A plain browser
            # timer still runs there. The server goes on hearing that page and it goes on receiving: it sees our
            # side prepare and unprepare meanwhile, and it draws the room again once its frames are back.
            other=lambda:next(p for p in snap(a)['server']['room']['players'] if p['side']=='b')
            rows=lambda page:sorted(s for s in page_labels(page) if s.startswith(('你 · ','对手 · ')))
            both=['你 · 等待准备','对手 · 等待准备']
            b.evaluate('() => cc.director.pause()')
            try:
                a.wait_for_timeout(12000)
                paused=b.evaluate('() => cc.director.isPaused()')
                report['noFrames']={'paused':paused,'seconds':12,'heard':bool(other().get('connected')),'row':next((s for s in page_labels(a) if s.startswith('对手 · ')),None)}
                check('a page without frames is still heard by the server',other()['connected'] and rows(a)==both)
                tap(a,'room-ready');wait(b,"s.server.room.players.find(p=>p.side==='a').ready",6000)
                report['noFrames']['preparedSeen']=next(p for p in snap(b)['server']['room']['players'] if p['side']=='a')['ready']
                check('a page without frames still receives the view',next(p for p in snap(b)['server']['room']['players'] if p['side']=='a')['ready'] is True)
                tap(a,'room-ready');wait(b,"!s.server.room.players.find(p=>p.side==='a').ready",6000)
            finally:b.evaluate('() => cc.director.resume()')
            wait(a,"!s.netBusy")
            for _ in range(20):
                if rows(b)==both:break
                b.wait_for_timeout(500)
            check('a page draws the room again once its frames are back',paused is True and b.evaluate('() => cc.director.isPaused()') is False and rows(b)==both)
            shot(b,'frames-back-room')
        def given_back():
            # The race of two tabs opening together, held still: the second tab reads nothing where
            # the first tab's identity is stored until its own request has been answered (a tab sees
            # another tab's write a few milliseconds late, later than the lock it waited for). What
            # it does then is the game's own, on the disposable authority. The bearer of the
            # identity given back stays inside that page; only statuses come out of it.
            FULL="new Response(JSON.stringify({ok:false,message:'Local session capacity reached'}),{status:503,headers:{'Content-Type':'application/json'}})"
            def opens_late(second,full):
                second.add_init_script("""(() => {
                    const KEY='shanhe.server-session.v1',trace=window.__givenBack={posts:0,created:null,givesBack:0,givenBack:null,askedAgain:null};
                    let late=true;
                    const read=Storage.prototype.getItem;
                    Storage.prototype.getItem=function(key){return key===KEY&&late?null:read.call(this,key);};
                    const send=window.fetch;
                    window.fetch=async(input,options)=>{
                        const path=new URL(typeof input==='string'?input:input.url,location.origin).pathname,method=options&&options.method||'GET';
                        if(path!=='/api/session')return send(input,options);
                        if(method==='DELETE'){
                            trace.givesBack++;
                            const answer=await send(input,options);
                            trace.givenBack=answer.status;
                            trace.askedAgain=(await send('/api/state',{headers:{Authorization:options.headers.Authorization}})).status;
                            return answer;
                        }
                        trace.posts++;
                        const answer="""+ (FULL if full else 'await send(input,options)') + """;
                        trace.created=answer.status;
                        late=false;
                        return answer;
                    };
                })();""")
            for full in (False,True):
                ctx=context(0,fresh=True)
                first=ctx.new_page();second=None
                first.on('pageerror',lambda error:report['errors'].append(str(error)))
                try:
                    first.goto(origin+'/?mode=online');wait(first,'s.online && !s.netBusy')
                    # The second tab is opened only now. A tab left blank while another tab of the same
                    # context loads keeps that page from arriving (measured with a probe, run 224).
                    second=ctx.new_page()
                    second.on('pageerror',lambda error:report['errors'].append(str(error)))
                    opens_late(second,full)
                    second.goto(origin+'/?mode=online');wait(second,'s.online && !s.netBusy')
                    trace=second.evaluate('() => window.__givenBack')
                    same=snap(first)['server']['playerId']==snap(second)['server']['playerId']
                    report.setdefault('givenBack',[]).append({'placesFull':full,**trace,'samePlayer':same,'netError':snap(second)['netError']})
                    if not full:
                        check('a tab that created an identity it did not keep gives it back',
                            trace['posts']==1 and trace['created']==201 and trace['givesBack']==1 and trace['givenBack']==200)
                        check('an identity given back no longer opens on the server',trace['askedAgain']==401)
                        shot(second,'given-back-second-tab')
                    else:
                        check('a creation refused because the places are full is no error when the other tab stored an identity',
                            trace['posts']==1 and trace['created']==503 and trace['givesBack']==0 and not snap(second)['netError'])
                        shot(second,'shared-when-full-second-tab')
                    check('both tabs use the identity the first tab stored'+(' (places full)' if full else ''),same and not snap(second)['netError'])
                except Exception:
                    shot(second or first,'given-back-failure-'+str(full));raise
                finally:ctx.close()
        def capacity_rejection():
            assert origin==main_origin
            ctx=context(0,fresh=True);page=ctx.new_page();paths=[];statuses=[]
            ctx.on('request',lambda req:paths.append(urlsplit(req.url).path) if urlsplit(req.url).path.startswith('/api/') else None)
            ctx.on('response',lambda res:statuses.append(res.status) if res.url==origin+'/api/session' else None)
            page.on('pageerror',lambda error:report['errors'].append(str(error)))
            try:
                page.goto(origin+'/?mode=online')
                wait(page,"!s.netBusy && (!!s.netError || s.online)")
                current=snap(page)
                check('full main authority explains identity capacity without entering campaign',
                    not current['online'] and current['server'] is None and '联机身份容量已满' in current['netError'] and '保留原浏览器数据' in current['netError'])
                check('capacity rejection sends only one session request and stores no bearer',
                    paths==['/api/session'] and statuses==[503] and page.evaluate("() => localStorage.getItem('shanhe.server-session.v1')===null"))
                labels=page.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy).map(l=>l.string)")
                # From 055: the page breaks the reminder of the full library by its clauses, and the label's text carries the lines
                # the page made; the guidance is rendered when a label says it, whatever the lines it is broken into.
                check('capacity guidance is actually rendered',current['netError'] in [s.replace('\n','') for s in labels])
                shot(page,'session-capacity-rejected')
                button=next(b for b in current['buttons'] if b['id']=='tab:home')
                point(page,button['x'],button['y']);page.wait_for_timeout(100)
                local=snap(page)
                check('local practice remains accessible after capacity rejection',local['tab']=='home' and not local['online'] and local['server'] is None
                    and local['netError']==current['netError'] and paths==['/api/session'])
                report['capacityRejection']={'status':503,'sessionRequests':1,'tokenStored':False,'localPractice':True,
                    'note':'real already-full main authority; no injected response or capacity change'}
            finally:ctx.close()
        def identity_storage_fault():
            ctx=context(0,fresh=True)
            # Failure simulation only. Never inject bearer, identity, resources,
            # progression or victory; discard this entire context afterwards.
            ctx.add_init_script("""(() => {
                const original=Storage.prototype.setItem;
                Storage.prototype.setItem=function(key,value) {
                    if(this===window.localStorage && key==='shanhe.server-session.v1')return;
                    return original.call(this,key,value);
                };
            })();""")
            page=ctx.new_page();paths=[]
            ctx.on('request',lambda request:paths.append(urlsplit(request.url).path)
                if urlsplit(request.url).path.startswith('/api/') else None)
            page.on('pageerror',lambda error:report['errors'].append(str(error)))
            try:
                page.goto(origin+'/?mode=online')
                wait(page,"!s.netBusy && !!s.netError")
                current=snap(page)
                room_target_sizes(page,'connect',{'connect-online','battle-help'})
                check('silent identity write failure stays outside online campaign',
                    not current['online'] and current['server'] is None and '身份无法确认保存' in current['netError'])
                check('unsaved identity never fetches campaign or sends actions',
                    paths==['/api/session'])
                check('failed identity write leaves no browser token',
                    page.evaluate("() => localStorage.getItem('shanhe.server-session.v1')===null"))
                shot(page,'identity-write-rejected')
                button=next(b for b in current['buttons'] if b['id']=='tab:home')
                point(page,button['x'],button['y']);page.wait_for_timeout(100)
                check('local practice remains available after rejected online identity',
                    snap(page)['tab']=='home' and not snap(page)['online'])
                report['identityStorageFault']={'paths':list(paths),'tokenPresent':False,'online':False,'fixture':'discard new identity writes in disposable context'}
            finally:ctx.close()
        def network_faults():
            # Disposable anonymous context; no campaign state or credentials are injected.
            ctx=context(0, fresh=True)
            p,q=ctx.new_page(),ctx.new_page()
            for page in (p,q):
                page.on('pageerror',lambda error:report['errors'].append(str(error)))
            session_calls=[];session_responses=[]
            def record(request):
                if request.url==origin+'/api/session':
                    session_calls.append({'method':request.method,'tab':0 if request.frame.page==p else 1})
            def record_response(response):
                if response.url==origin+'/api/session':
                    item={'status':response.status,'method':response.request.method,'tab':0 if response.request.frame.page==p else 1}
                    if response.status>=400:
                        # Only classify a fixed public error; never record a response
                        # body (successful responses contain bearer credentials).
                        try:item['capacityRejected']=response.json().get('message')=='Local session capacity reached'
                        except Exception:item['capacityRejected']=False
                    session_responses.append(item)
            ctx.on('request',record);ctx.on('response',record_response)
            try:
                p.goto(origin+'/?mode=online',wait_until='commit')
                q.goto(origin+'/?mode=online',wait_until='commit')
                try:
                    for page in (p,q):wait(page,'s.online && !s.netBusy')
                except Exception:
                    tabs=[]
                    for index,page in enumerate((p,q)):
                        try:
                            current=snap(page)
                            tabs.append({'online':current['online'],'netBusy':current['netBusy'],
                                'netError':current['netError'],'revision':current['server']['revision'] if current['server'] else None,
                                'webLocks':page.evaluate('() => !!navigator.locks'),
                                'storedTokenPresent':page.evaluate("() => !!localStorage.getItem('shanhe.server-session.v1')")})
                            shot(page,'first-identity-failure-'+str(index))
                        except Exception:tabs.append({'diagnosticUnavailable':True})
                    report['firstIdentityDiagnostic']={'sessionRequests':list(session_calls),
                        'sessionResponses':list(session_responses),'samePlayer':None,'tabs':tabs,'stage':'connect-wait'}
                    raise
                identity=snap(p)['server']['playerId']
                # Safe diagnostics only: no response bodies, bearer, storage values
                # or API headers are copied to the report.
                report['firstIdentityDiagnostic']={
                    'sessionRequests':list(session_calls),'sessionResponses':list(session_responses),
                    'samePlayer':identity==snap(q)['server']['playerId'],
                    'tabs':[{'online':snap(page)['online'],'netError':snap(page)['netError'],
                        'revision':snap(page)['server']['revision'],
                        'webLocks':page.evaluate("() => !!navigator.locks"),
                        'storedTokenPresent':page.evaluate("() => !!localStorage.getItem('shanhe.server-session.v1')")}
                        for page in (p,q)]}
                # Two tabs that open together may each create an identity: a tab sees what another
                # tab stores a few milliseconds late, later than the lock it waited for. The tab
                # that then finds the other's identity gives its own back, so that one remains.
                creations=[call for call in session_calls if call['method']=='POST']
                given=[item for item in session_responses if item['method']=='DELETE' and item['status']==200]
                report['firstIdentityDiagnostic']['givenBack']=len(creations)==2 and len(given)==1
                check('simultaneous ordinary tabs share one created identity',
                    report['firstIdentityDiagnostic']['samePlayer'] and (len(creations)==1 or report['firstIdentityDiagnostic']['givenBack']))
                days(p)
                wait(q,'s.day===2')
                p.reload();wait(p,'s.online && !s.netBusy')
                check('shared identity and progression survive reload',snap(p)['server']['playerId']==identity and snap(p)['day']==2)
                q.close()
                tap(p,'tab:archives')
                labels=p.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).map(l=>l.string)")
                check('online empty archive explains future server eligibility',
                    any('完成这场服务器成长后' in s for s in labels) and
                    not any('本机档案未经服务器认证，当前不能参加联机' in s for s in labels))
                shot(p,'online-empty-archive');tap(p,'tab:home')
                bodies=[]; committed={}
                def fault(route):
                    bodies.append(route.request.post_data)
                    if len(bodies)==1:
                        actual=route.fetch()
                        committed.update(actual.json())
                        assert committed['ok']
                        route.abort('failed')  # command committed; only its response is lost
                    elif len(bodies)==2:
                        route.fulfill(status=503,content_type='application/json',body=json.dumps({
                            'ok':False,'message':'Injected transient transport failure','state':committed['state']}))
                    else:route.continue_()
                ctx.route(origin+'/api/action',fault)
                button=next(b for b in snap(p)['buttons'] if b['id']=='next-day')
                point(p,button['x'],button['y'])
                wait(p,'!s.netBusy && !!s.netError')
                p.wait_for_timeout(1600)  # successful polling must not hide unresolved command
                check('pending retry remains visible after a successful poll',
                    any(b['id']=='network-retry' for b in snap(p)['buttons']) and bool(snap(p)['netError']))
                retry_target(p,'campaign page reminder')
                button=next(b for b in snap(p)['buttons'] if b['id']=='network-retry')
                point(p,button['x'],button['y'])
                wait(p,'!s.netBusy && !!s.netError')
                check('temporary 503 remains uncertain in actual UI',len(bodies)==2 and '结果未知' in snap(p)['netError'])
                shot(p,'uncertain-action-after-503')
                p.reload();wait(p,'s.online && !s.netBusy && !!s.netError')
                check('page reload restores pending command without executing it',
                    len(bodies)==2 and snap(p)['day']==3 and snap(p)['server']['playerId']==identity and
                    any(b['id']=='network-retry' for b in snap(p)['buttons']))
                shot(p,'uncertain-action-restored')
                if args.journal_storage_fault:
                    # Simulate only silent cleanup loss, in this disposable page.
                    # No pending payload or bearer is read, returned or replaced.
                    p.evaluate("""() => {
                        const original=Storage.prototype.setItem;
                        Storage.prototype.setItem=function(key,value) {
                            if(this===window.sessionStorage && key==='shanhe.pending-action.v1' && value==='')return;
                            return original.call(this,key,value);
                        };
                    }""")
                    button=next(b for b in snap(p)['buttons'] if b['id']=='network-retry')
                    point(p,button['x'],button['y']);wait(p,'!s.netBusy && !!s.netError')
                    check('silent acknowledgement cleanup retains pending retry',
                        len(bodies)==3 and '安全保存' in snap(p)['netError'] and snap(p)['day']==3)
                    # A different attempted action must not escape while cleanup
                    # is unresolved, even though the old command was committed.
                    button=next(b for b in snap(p)['buttons'] if b['id']=='next-day')
                    point(p,button['x'],button['y']);wait(p,'!s.netBusy && !!s.netError')
                    check('unresolved cleanup blocks new commands',len(bodies)==3 and snap(p)['day']==3)
                    shot(p,'pending-cleanup-rejected')
                    # Reload discards this page-only fault, not the real journal.
                    p.reload();wait(p,'s.online && !s.netBusy && !!s.netError')
                    check('failed cleanup restores original pending record without auto send',
                        len(bodies)==3 and snap(p)['day']==3)
                    shot(p,'pending-cleanup-restored')
                tap(p,'network-retry')
                expected_bodies=4 if args.journal_storage_fault else 3
                check('recovery retries the same body without duplicate campaign action',
                    len(bodies)==expected_bodies and len(set(bodies))==1 and snap(p)['day']==3 and not snap(p)['netError'])
                shot(p,'uncertain-action-recovered')
                p.reload();wait(p,'s.online && !s.netBusy')
                check('acknowledged pending record stays cleared after reload',
                    len(bodies)==expected_bodies and snap(p)['day']==3 and not snap(p)['netError'])
            finally:ctx.close()
        pages=[]
        try:
            contexts=[context(0),context(1)]
            for index in range(args.navigation_checks):
                # Low-volume sequential diagnostics, not a load benchmark. Public
                # local mode avoids creating accounts or touching earned archives.
                navigation=context(0,fresh=True)
                probe=navigation.new_page()
                probe.on('pageerror',lambda error:report['errors'].append(str(error)))
                try:
                    result=probe.goto(origin+'/',timeout=30000)
                    check(f'public navigation {index+1} HTTP200',result.status==200)
                    wait(probe,'s.tab===\"home\"')
                    tap(probe,'help');wait(probe,'s.modal===\"help\"');tap(probe,'close')
                    result=probe.reload(timeout=30000)
                    check(f'public reload {index+1} HTTP200',result.status==200)
                    wait(probe,'s.tab===\"home\"')
                except Exception:
                    shot(probe,f'navigation-failure-{index+1}')
                    raise
                finally:navigation.close()
            if args.capacity_rejection:capacity_rejection()
            try:
                origin=fault_origin
                if args.identity_storage_fault:identity_storage_fault()
                if args.network_faults:network_faults()
                if args.network_faults:given_back()
            finally:origin=main_origin
            if args.fault_port:
                report['faultAuthority']={'isolated':True,'port':args.fault_port,'mainPort':args.port,
                    'resumedIdentitiesUsed':False,'note':'same build, disposable fresh identity/storage fixtures only; one pinned origin per context'}
            for i,ctx in enumerate(contexts):
                page=ctx.new_page();pages.append(page)
                page.on('pageerror',lambda error:report['errors'].append(str(error)))
                page.on('console',lambda message:report['errors'].append(message.text) if message.type=='error' and 'net::ERR_INTERNET_DISCONNECTED' not in message.text else None)
                page.goto(origin+'/?mode=online');wait(page,'s.online && !s.netBusy')
                shot(page,f'player-{i}-connected')
            a,b=pages
            check('isolated server player identities',snap(a)['server']['playerId']!=snap(b)['server']['playerId'])
            if args.verify_ended_room:
                for i,page in enumerate(pages):
                    room=snap(page)['server']['room']
                    check('restart retains finalized winner for player '+str(i),
                        room is not None and room['phase']=='ended' and room['battle'] is None and
                        room.get('result')=={'winner':'a','reason':'home'})
                    labels=page.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).map(l=>l.string)")
                    expected='此战告捷' if room['side']=='a' else '整军再来'
                    check('restart renders stored verdict rather than interruption '+str(i),
                        expected in labels and any('已恢复服务器保存的终局结果' in s for s in labels))
                    shot(page,'restored-result-'+str(i))
            if not args.resume_contexts:
                tap(a,'tab:home');tap(a,'building:farm');tap(a,'build');days(a)
                check('server processes construction',snap(a)['buildings']['farm']==2)
                check('other player resources independent',snap(b)['buildings']['farm']==1)
                before=snap(a);a.reload();wait(a,'s.online && !s.netBusy')
                check('server campaign and identity survive browser reload',snap(a)['day']==before['day'] and snap(a)['server']['playerId']==before['server']['playerId'])
                tap(a,'tab:network');shot(a,'room-gated')
                check('unfinished campaign cannot create room',not next(x for x in snap(a)['buttons'] if x['id']=='room-create')['enabled'])
            else:
                for page in pages:
                    check('resumed test player retains earned42 archive',snap(page)['won'] and snap(page)['archiveCount']==1)
                    if snap(page)['server']['room']:
                        if snap(page)['server']['room']['phase']=='playing':
                            open_orders(page);tap(page,'battle-surrender');tap(page,'confirm-surrender')
                        tap(page,'room-leave')
            if args.input_commit_probe:input_commit_probe(b,args.input_commit_probe)
            if args.redraw_window_probe:redraw_window_probe(b,args.redraw_window_probe)
            if args.full:
                if not args.resume_contexts:
                    campaign(a,'player-a');campaign(b,'player-b')
                loadout(a);loadout(b)
                archive_target_checks(b)
                if args.archive_feedback:archive_save_reply_loss(a)
                originals=[snap(a)['archives'],snap(b)['archives']]
                tap(a,'tab:network');tap(a,'room-create');wait(a,"s.server.room?.phase==='waiting'")
                code=snap(a)['server']['room']['code'];shot(a,'room-waiting')
                room_target_sizes(a,'waiting',{'room-ready','room-leave','battle-help'})
                tap(b,'tab:network')
                room_target_sizes(b,'lobby',{'room-create','room-join','room-configure','battle-help'},include_input=True)
                room_input_hits(b)
                labels=room_labels(b)
                check('room input owns only two configured labels',len(labels)==2 and {l['name'] for l in labels}=={'Value','Placeholder'})
                check('empty room input shows one intended placeholder',
                    [l['text'] for l in labels if l['active']]==['点击输入6位房间码'])
                room_input_centred(b,'empty')
                room_input_ink(b,'empty')
                disabled(b,'room-join','empty room code')
                shot(b,'room-input-empty')
                # Native input receives real touchscreen focus + keyboard text.
                point(b,390,910);focus_input(b)
                b.keyboard.insert_text(code[:3]);end_room_input(b)
                disabled(b,'room-join','incomplete room code')
                point(b,390,910);focus_input(b);b.keyboard.press('Control+A')
                b.keyboard.insert_text('12AB!?');end_room_input(b)
                disabled(b,'room-join','nonletter room code')
                point(b,390,910);focus_input(b);b.keyboard.press('Control+A')
                b.keyboard.insert_text(code.lower())
                # From 053: read while the input still has the focus — the engine's own input on the box, and the code being typed in the middle —
                # then after, from the label. The page does not redraw while a code is being typed (editingCode).
                html_input_on_the_box(b);room_input_ink(b,'typing')
                # The page says it rights the input the engine shows over the canvas (rightHtmlInputsOfTheEngine, made when it loads).
                check('the page rights the input the engine shows over the room-code input',snap(b)['htmlInputRighted'] is True)
                end_room_input(b)
                tap(b,'battle-help');tap(b,'close-battle-help')
                labels=room_labels(b)
                check('room code survives redraw without ghost labels',len(labels)==2 and [l['text'] for l in labels if l['active']]==[code])
                room_input_centred(b,'typed')
                room_input_ink(b,'typed')
                # From 054: the code was typed in small letters; it is to be seen in capitals while it is typed, as it is after — what is
                # drawn in the input while it is typed against what is drawn after, and the text-transform of the input the engine shows
                # meanwhile —, judged by capitals_faults and kept whatever it says.
                inks={entry['stage']:entry for entry in report['roomInputInk']}
                found=capitals_faults(inks['typing']['span'],inks['typed']['span'],report['htmlInput'][-1].get('textTransform'))
                report['capitals']={'typing':inks['typing']['span'],'typed':inks['typed']['span'],'textTransform':report['htmlInput'][-1].get('textTransform'),'faults':found}
                check('the code shows in capitals while it is typed',not found)
                shot(b,'room-input-filled')
                tap(b,'room-join');wait(b,"s.server.room?.phase==='waiting'")
                check('room joins correct code',snap(b)['server']['room']['code']==code)
                opponent_away_in_room(a,b)
                no_frames_in_room(a,b)
                if args.ready_lock:ready_lock_before_start(a,b)
                else:tap(a,'room-ready')
                tap(b,'room-ready')
                wait(a,"s.server.room?.phase==='playing'");wait(b,"s.server.room?.phase==='playing'")
                if args.ready_lock:locked_editor(a,'playing')
                shot(a,'battle-a-start');shot(b,'battle-b-start')
                for page in (a,b):
                    labels=page.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy).map(l=>l.string)")
                    check('initial home status shows own HP without declaring unseen area safe',
                        '本营城防 100 · 当前视野未见近营敌军' in labels)
                help_tick=snap(a)['server']['room']['battle']['tick']
                tap(a,'battle-help')
                help_labels=[]
                for help_page in range(3):
                    labels=a.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy).map(l=>l.string)")
                    help_labels.extend(labels)
                    check('help page indicator '+str(help_page+1),f'{help_page+1} / 3' in labels)
                    check('help page boundaries '+str(help_page+1),
                        next(b for b in snap(a)['buttons'] if b['id']=='battle-help-prev')['enabled']==(help_page>0) and
                        next(b for b in snap(a)['buttons'] if b['id']=='battle-help-next')['enabled']==(help_page<2))
                    shot(a,'battle-help-'+str(help_page+1))
                    if help_page<2:tap(a,'battle-help-next')
                check('battle help explains supply, score and no-pause rules',
                    any('持续30秒开始损耗' in s for s in help_labels) and
                    any('达到100分' in s for s in help_labels) and
                    any('不会因帮助' in s for s in help_labels))
                tap(a,'battle-help-prev')
                a.wait_for_timeout(2200)
                check('battle continues while help is open',snap(a)['server']['room']['battle']['tick']>help_tick and snap(a)['modal']=='battle-help')
                shot(a,'battle-help');tap(a,'close-battle-help')
                check('enemy initial armies hidden from both views',all(q['side']=='a' for q in snap(a)['server']['room']['battle']['squads']) and all(q['side']=='b' for q in snap(b)['server']['room']['battle']['squads']))
                map_hit_checks(a)
                command_sizes(a)
                tap(a,'battle-node:home-a')
                disabled(a,'battle-move','already at target')
                open_orders(a);command_sizes(a,panel=True)
                orders_tick=snap(a)['server']['room']['battle']['tick']
                a.wait_for_timeout(2200)
                check('command panel keeps battle ticking and preserves map selection',
                    snap(a)['modal']=='battle-orders' and snap(a)['server']['room']['battle']['tick']>orders_tick and
                    snap(a)['battleSelection']['nodeId']=='home-a')
                squad_details(a,'initial')
                shot(a,'large-command-panel')
                disabled(a,'battle-merge','no second stationary squad')
                disabled(a,'battle-split','selected militia unavailable')
                tap(a,'close-battle-orders');tap(a,'battle-node:center')
                disabled(a,'battle-move','non-adjacent destination')
                open_orders(a)
                disabled(a,'battle-recruit','recruiting outside a camp')
                shot(a,'invalid-orders-explained')
                tap(a,'close-battle-orders');tap(a,'battle-node:camp-b');open_orders(a)
                disabled(a,'battle-recruit','recruiting at an unowned camp')
                tap(a,'close-battle-orders');tap(a,'battle-node:home-a');open_orders(a)
                tap(a,'battle-unit')  # militia -> archer
                disabled(a,'battle-recruit','insufficient wood and silver for archers')
                tap(a,'battle-split')
                check('real split creates a second squad',len([q for q in snap(a)['server']['room']['battle']['squads'] if q['side']=='a'])==2)
                squad_details(a,'after split original')
                tap(a,'close-battle-orders');tap(a,'squad:a2');open_orders(a)
                squad_details(a,'selected detached squad');shot(a,'detached-squad-details')
                tap(a,'battle-merge')
                check('real merge restores one squad',len([q for q in snap(a)['server']['room']['battle']['squads'] if q['side']=='a'])==1)
                squad_details(a,'after merge selection fallback')
                # Three squads in one place. The map names one figure a side there — every squad
                # standing in the place added up — at full size, however many squads share it.
                tap(a,'battle-split');tap(a,'battle-split')
                stacked=[q for q in snap(a)['server']['room']['battle']['squads'] if q['side']=='a']
                check('a third squad can stand in the same place',sorted(q['id'] for q in stacked)==['a1','a2','a3'] and
                    all(q['nodeId']=='home-a' and not q['moving'] for q in stacked))
                tap(a,'close-battle-orders')
                line=strength_line(a,'home-a');total=sum(sum(q['units'].values()) for q in stacked)
                # The reading goes into the report first, so a failed check still says what was read.
                report['stackedSquads']={'squads':{q['id']:sum(q['units'].values()) for q in stacked},'line':line}
                check('squads stacked in one place are one figure a side at full size',
                    line['text']==f'我{total}' and line['fontSize']==22 and line['actualFontSize']==22)
                shot(a,'three-squads-one-place')
                # What each button says is read from the live scene and compared with the authority.
                written={q['id']:button_label(a,f"squad:{q['id']}") for q in stacked}
                report['squadButtons']=written
                check('each squad button names its strength and the place it stands in',
                    written=={q['id']:[squad_button_text(q)] for q in stacked})
                for other in ('a2','a3'):
                    tap(a,f'squad:{other}');open_orders(a);tap(a,'battle-merge');tap(a,'close-battle-orders')
                merged=[q for q in snap(a)['server']['room']['battle']['squads'] if q['side']=='a']
                check('the stacked squads merge back into the first squad',len(merged)==1 and merged[0]['id']=='a1' and
                    sum(merged[0]['units'].values())==total)
                open_orders(a);squad_details(a,'after the stacked squads merge')
                tap(a,'close-battle-orders')
                # Reverse an in-flight order to retreat to its starting node.
                tap(a,'battle-node:food-a');tap(a,'battle-move')
                wait(a,"s.server.room.battle.squads.some(q=>q.side==='a'&&q.moving)")
                on_the_march=next(q for q in snap(a)['server']['room']['battle']['squads'] if q['side']=='a' and q['moving'])
                check('a marching squad names its destination on its button',button_label(a,f"squad:{on_the_march['id']}")==[squad_button_text(on_the_march)])
                check('the answer to a march order names the squad as its button does',
                    f"{on_the_march['id'].upper()}前往{PLACES[on_the_march['moving']['to']]}。" in page_labels(a))
                disabled(a,'battle-move','already marching to target')
                open_orders(a);disabled(a,'battle-split','split while marching')
                squad_details(a,'marching');shot(a,'marching-squad-details');tap(a,'close-battle-orders')
                tap(a,'battle-node:home-a');tap(a,'battle-move')
                wait(a,"s.server.room.battle.squads.some(q=>q.side==='a'&&q.nodeId==='home-a'&&!q.moving)",45000)
                check('real retreat returns safely to source',True)
                if args.retreat_upkeep:retreat_upkeep(a)
                for node in ['food-a','pass-a','camp-a']:
                    move(a,node)
                    settled=snap(a)['server']['room']['battle']
                    check('connected capture has no false supply warning '+node,
                        all(q['supplied'] for q in settled['squads'] if q['side']=='a') and
                        not any('补给中断' in line for line in settled['events']))
                standing=next(q for q in snap(a)['server']['room']['battle']['squads'] if q['side']=='a')
                check('a standing squad names its place on its button',button_label(a,f"squad:{standing['id']}")==[squad_button_text(standing)])
                lines=snap(a)['server']['room']['battle']['events'];their_lines=snap(b)['server']['room']['battle']['events']
                report['battleLog']={'a':lines[-6:],'b':their_lines[-3:]}
                check('the log names an arrival as its button names the squad',
                    any(re.fullmatch(r'\d+秒 · A1抵达西前营。',line) for line in lines))
                check('no line of either log, nor the line on the map, shows a squad or a side by its code',
                    all(not BARE_CODE.search(line) for line in lines+their_lines) and any('我方占领' in line for line in lines) and
                    all(not BARE_CODE.search(s) for s in page_labels(a) if re.match(r'\d+秒 · ',s)))
                shot(a,'connected-capture-supplied')
                open_orders(a)
                for _ in range(3):tap(a,'battle-unit')  # archer -> cavalry -> siege -> militia
                labels=a.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).map(l=>l.string)")
                check('militia recruitment shows exact five-unit cost',any(s=='补充5乡勇：粮75  木25  银40' for s in labels))
                shot(a,'recruitment-cost-preview')
                before_recruit=snap(a)['server']['room']['battle']['resources']
                if args.network_faults or args.pending_recruit_selection:recruit_reply_loss(a)
                else:tap(a,'battle-recruit')
                after_recruit=snap(a)['server']['room']['battle']['resources']
                check('recruitment deducts displayed wood and silver cost',
                    before_recruit['wood']-after_recruit['wood']==25 and before_recruit['gold']-after_recruit['gold']==40)
                check('supplied front camp recruits using battle resources',len([q for q in snap(a)['server']['room']['battle']['squads'] if q['side']=='a'])==2)
                disabled(a,'battle-recruit','second recruitment exceeds remaining silver')
                tap(a,'battle-merge');tap(a,'close-battle-orders')
                move(a,'center')
                for node in ['food-b','pass-b','camp-b']:move(b,node)
                move(b,'center')
                contexts[1].set_offline(True)
                a.wait_for_timeout(7200)
                check('other player sees disconnect',not next(p for p in snap(a)['server']['room']['players'] if p['side']=='b')['connected'])
                # The page that stayed says so under the map (instead of the latest event), and on the
                # line of the orders panel; both are the latest event again once the other side is back.
                latest=lambda:snap(a)['server']['room']['battle']['events'][-1]
                check('the map says the other side is away',NOTICE in page_labels(a) and latest() not in page_labels(a))
                shot(a,'opponent-away-map')
                open_orders(a)
                check('the orders panel says the other side is away',NOTICE in page_labels(a))
                shot(a,'opponent-away-orders')
                tap(a,'close-battle-orders')
                contexts[1].set_offline(False)
                wait(b,"!s.netError && s.server.room.players.find(p=>p.side==='b').connected")
                check('brief network loss recovers without replacing player',snap(b)['server']['room']['code']==code)
                wait(a,"s.server.room.players.find(p=>p.side==='b').connected")
                # The line follows the page's own next poll, and a new event may land between two readings.
                for _ in range(20):
                    if NOTICE not in page_labels(a) and latest() in page_labels(a):break
                    a.wait_for_timeout(500)
                check('the map goes back to the latest event once the other side is back',NOTICE not in page_labels(a) and latest() in page_labels(a))
                wait(a,"s.server.room.battle.events.length>0")
                shot(a,'battle-contact-a');shot(b,'battle-contact-b')
                check('visible opposing squads appear on contact',any(q['side']=='b' for q in snap(a)['server']['room']['battle']['squads']))
                tick=snap(a)['server']['room']['battle']['tick']
                tap(a,'pause');a.wait_for_timeout(2500)
                check('shared battle keeps advancing while local menu open',snap(a)['server']['room']['battle']['tick']>tick)
                tap(a,'resume')
                b.reload();wait(b,'s.online && !s.netBusy && s.server.room !== null')
                check('refresh resumes same room',snap(b)['server']['room']['code']==code)
                open_orders(a);open_orders(b)
                tap(b,'battle-surrender');tap(b,'cancel-surrender')
                check('cancelled surrender preserves active match',snap(b)['server']['room']['battle']['status']=='playing')
                open_orders(b);tap(b,'battle-surrender');tap(b,'confirm-surrender')
                wait(a,"s.server.room.battle.status==='ended'");wait(b,"s.server.room.battle.status==='ended'")
                check('terminal state closes stale command panel',snap(a)['modal']=='' and not any(x['id']=='battle-recruit' for x in snap(a)['buttons']))
                room_target_sizes(a,'result',{'room-leave','battle-help'})
                check('both clients see one authoritative winner',snap(a)['server']['room']['battle']['winner']=='a' and snap(b)['server']['room']['battle']['winner']=='a')
                check('battle does not consume original archives',snap(a)['archives']==originals[0] and snap(b)['archives']==originals[1])
                check('the winner reads that the other side gave up',verdict(a)==('此战告捷','对方认输撤军'))
                check('the side that gave up reads it as its own',verdict(b)==('整军再来','你已认输撤军'))
                shot(a,'battle-result-a');shot(b,'battle-result-b')
                if args.ready_lock:ended_editor(a)
                tap(a,'room-leave');tap(b,'room-leave')
                check('both return to lobby',snap(a)['server']['room'] is None and snap(b)['server']['room'] is None)
                if args.supply_cutoff:supply_cutoff_match(a,b,originals)
                if args.recruit_controls:recruit_controls_match(a,b,originals)
                if args.natural_victory:
                    # A deliberately asymmetric matchup validates natural defeat,
                    # NOT a claim of balanced players or a competitive benchmark.
                    tap(b,'tab:archives');tap(b,'archive-loadout');tap(b,'loadout:army')
                    for _ in range(6):tap(b,'loadout:siege:minus')
                    for _ in range(3):tap(b,'loadout:archer:minus')
                    tap(b,'loadout:militia:plus');tap(b,'save-loadout')
                    tap(a,'tab:network');tap(a,'room-create');wait(a,"s.server.room?.phase==='waiting'")
                    code=snap(a)['server']['room']['code']
                    tap(b,'tab:network');point(b,390,910);focus_input(b);b.keyboard.press('Control+A');b.keyboard.insert_text(code);end_room_input(b)
                    tap(b,'room-join');tap(a,'room-ready');tap(b,'room-ready')
                    wait(a,"s.server.room?.phase==='playing'");wait(b,"s.server.room?.phase==='playing'")
                    # The window is made too small for one player during the match: a phone turned
                    # sideways on a touch run, a short window on a desktop run. The notice covers the
                    # battlefield, the shared battle goes on, and the player is back in step after.
                    tick=snap(b)['server']['room']['battle']['tick']
                    a.set_viewport_size({'width':1280,'height':450} if args.mouse else {'width':height,'height':width})
                    wait(a,'s.window && s.window.small')
                    check('a window too small during a match is covered by the notice',any(button['id']=='window-notice' for button in snap(a)['buttons']))
                    shot(a,'window-notice-during-match')
                    wait(b,'s.server.room.battle.tick > '+str(tick))
                    check('the shared battle is not paused by the notice',snap(a)['paused'] is False and snap(a)['server']['room']['battle']['status']=='playing')
                    a.set_viewport_size({'width':width,'height':height})
                    wait(a,'!s.window.small')
                    check('the window restored shows the battlefield again, in step with the authority',
                        not any(button['id']=='window-notice' for button in snap(a)['buttons']) and snap(a)['server']['room']['battle']['tick']>=snap(b)['server']['room']['battle']['tick']-1 and not snap(a)['netError'])
                    report['windowNotice']={'window':'1280x450' if args.mouse else f'{height}x{width}','tickBefore':tick,'tickAfter':snap(b)['server']['room']['battle']['tick'],
                        'note':'resized while the match ran; no order was sent meanwhile'}
                    # A surviving flank garrison keeps the home siege from being
                    # preempted by the separate total-elimination victory rule.
                    move(b,'iron-b')
                    for node in ['food-a','pass-a','camp-a','center','camp-b','pass-b','food-b']:move(a,node)
                    wait(b,"s.server.room.battle.squads.some(q=>q.side==='a'&&!q.moving&&q.nodeId==='food-b')")
                    labels=b.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy).map(l=>l.string)")
                    check('real visible home approach warns without selecting own home',
                        snap(b)['battleSelection']['nodeId']=='iron-b' and '本营城防 100 · 已见近营敌军' in labels)
                    shot(b,'home-threat-map')
                    open_orders(b)
                    labels=b.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy).map(l=>l.string)")
                    check('home threat remains readable inside command panel',
                        any(s.startswith('战斗持续推进。') and '本营城防 100 · 已见近营敌军' in s for s in labels))
                    shot(b,'home-threat-panel')
                    tap(b,'close-battle-orders')
                    tap(a,'battle-node:home-b');tap(a,'battle-move')
                    wait(a,"s.server.room.battle.status==='ended'",120000)
                    wait(b,"s.server.room.battle.status==='ended'",30000)
                    battle=snap(a)['server']['room']['battle']
                    check('natural home siege ends without surrender',battle['winner']=='a' and battle['reason']=='home')
                    check('both clients agree on natural home victory',snap(b)['server']['room']['battle']['winner']=='a')
                    labels=b.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy).map(l=>l.string)")
                    check('destroyed home status matches authoritative result','本营城防 0 · 本营已失守' in labels)
                    check('the winner reads that the enemy home was broken',verdict(a)==('此战告捷','攻破敌方大本营'))
                    check('the side whose home fell reads it as its own',verdict(b)==('整军再来','大本营被攻破'))
                    check('natural battle leaves original archives intact',snap(a)['archives']==originals[0] and snap(b)['archives']==originals[1])
                    shot(a,'natural-home-victory-a');shot(b,'natural-home-victory-b')
                    report['naturalMatch']={'reason':battle['reason'],'winner':battle['winner'],'tick':battle['tick'],'note':'asymmetric strong expedition versus small garrison, real inputs, no surrender'}
                    if not args.retain_ended_room:tap(a,'room-leave');tap(b,'room-leave')
                if args.waiting_room_ended:waiting_room_ended(a,contexts[0])
                if args.score_victory:score_victory_match(a,b,originals)
            if args.full and not (args.verify_ended_room or args.retain_ended_room):
                ending=['player-0-connected','player-1-connected','map-targets-verified','room-waiting','room-input-empty','room-input-filled','battle-a-start','battle-b-start','battle-help',
                    'large-command-panel','invalid-orders-explained','detached-squad-details','three-squads-one-place','marching-squad-details','connected-capture-supplied','recruitment-cost-preview',
                    'battle-contact-a','battle-contact-b','battle-result-a','battle-result-b','archive-supplies-large-targets','archive-troops-large-targets','archive-summary-large-targets',
                    'opponent-away-room','opponent-away-map','opponent-away-orders','frames-back-room']
                for flag,names in (('natural_victory',('window-notice-during-match','home-threat-map','home-threat-panel','natural-home-victory-a','natural-home-victory-b')),
                    ('score_victory',('score-first-point-panel','score-halfway-a','score-halfway-b','score-near-victory-panel','score-victory-a','score-victory-b')),
                    ('capacity_rejection',('session-capacity-rejected',)),('identity_storage_fault',('identity-write-rejected',)),
                    ('network_faults',('online-empty-archive','uncertain-action-after-503','uncertain-action-recovered','uncertain-action-restored','given-back-second-tab','shared-when-full-second-tab')),
                    ('journal_storage_fault',('pending-cleanup-rejected','pending-cleanup-restored')),
                    ('ready_lock',('prepared-loadout-locked','unready-loadout-editable','playing-loadout-locked','ended-loadout-editable')),
                    ('archive_feedback',('archive-save-unknown','archive-summary-reminder','archive-save-confirmed')),('retreat_upkeep',('retreat-food-tick',)),
                    ('recruit_controls',('locked-cavalry-panel','single-rebuild-ready','single-rebuild-completed')),
                    ('pending_recruit_selection',('recruitment-unknown-panel','recruitment-retry-confirmed','pending-quantity-blocked','pending-quantity-confirmed')),
                    ('supply_cutoff',('supply-cutoff-panel','supply-cutoff-attrition')),('supply_detour',('supply-detour-camp-enabled','supply-detour-restored')),
                    ('waiting_room_ended',('waiting-room-ended',))):
                    if getattr(args,flag):ending+=list(names)
                if args.full and args.network_faults:ending+=['recruitment-unknown-panel','recruitment-retry-confirmed']
                captured={entry['screen'] for entry in report['text']}
                check('every captured screen had its label sizes read',all('shrunk' in entry for entry in report['text']) and not [name for name in ending if name not in captured])
            else:check('every captured screen had its label sizes read',all('shrunk' in entry for entry in report['text']) and len(report['text'])>40)
            check('no text is shrunk by its box on any captured screen',all(not entry['shrunk'] for entry in report['text']))
            check('no wrapped text leaves one word alone on its last line, breaks an amount or starts a line with a closing mark on any captured screen',all(not entry.get('alone') and not entry.get('split') and not entry.get('marks') for entry in report['text']))
            check('no runtime errors',not report['errors']);check('no external requests',not report['offOrigin'])
            report['status']='passed'
            report['players']=[{'playerId':snap(page)['server']['playerId'],'sites':len(snap(page)['owned']),'day':snap(page)['day'],'archives':snap(page)['archiveCount']} for page in pages]
        except Exception as error:
            report['failure']=str(error)
            for i,page in enumerate(pages):
                try:shot(page,f'failure-{i}');report[f'snapshot{i}']=snap(page)
                except Exception:pass
                try:
                    delivered=page.evaluate('() => window.__shanheInputLog || null')
                    report[f'inputLog{i}']=delivered[-30:] if delivered else delivered
                except Exception:pass
            raise
        finally:
            # Test-created anonymous credentials stay private outside repository/evidence.
            private = args.out / 'private-contexts'; private.mkdir(mode=0o700,exist_ok=True)
            for index,ctx in enumerate(contexts):
                saved = private/f'player-{index}.json'
                ctx.storage_state(path=str(saved)); saved.chmod(0o600)
            ordered=sorted(round(t*1000,1) for t in input_times)
            report['inputTiming']={'count':len(ordered),'medianMs':ordered[len(ordered)//2] if ordered else None,
                'p95Ms':ordered[int(len(ordered)*.95)] if ordered else None,'maxMs':ordered[-1] if ordered else None,
                'over500ms':sum(1 for t in ordered if t>500)}  # real click/tap call durations; machine load, not game latency
            (args.out/'receipt.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
            browser.close()
    print(json.dumps({'status':report['status'],'checks':len(report['checks'])}))


if __name__=='__main__':main()
