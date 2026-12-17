"""The notice for a window too small for the game sheet, on the real Creator export.

The campaign is one 780x1688 sheet that the engine fits to the window. The window is resized
while the game is open (a phone turned sideways, a split screen, a short desktop window) and
opened in a few more, with real touch input and read-only snapshots only. Run with an
existing Playwright interpreter; serve only the exported web-mobile folder.
"""
import argparse
import json
import re
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

PROBE = "() => globalThis.cc?.director?.getScene()?.getChildByName('Canvas')?.getComponent('ShanheGame')?.getSnapshot()"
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
# CSS pixels per design pixel, as the engine draws the sheet now: its scale over the pixel ratio it keeps.
SHEET_SCALE = "() => cc.view.getScaleX() / cc.screen.devicePixelRatio"
# [text, fontSize, actualFontSize] of the notice's own labels, under the live node of that name; the
# page it covers is still on screen beneath it and its small labels are not what must be read here.
NOTICE_SIZES = """() => {
  const find = node => node.name === 'WindowNotice' && node.activeInHierarchy ? node : node.children.map(find).find(Boolean);
  const layer = find(cc.director.getScene());
  return layer ? layer.getComponentsInChildren(cc.Label).filter(l => l.node.activeInHierarchy && l.string).map(l => [l.string, l.fontSize, l.actualFontSize]) : [];
}"""


# A click rebuilds the screen and a new label has no size until the engine has drawn the next
# frame, so what depends on the drawing is read in the second animation frame from now, in the
# same request as the wait: a reading asked for after the wait can fall between a rebuild and the
# frame that draws it.
def read_in_two_frames(page, expression):
    return page.evaluate(f'() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => done(({expression})()))))')


# The sizes the engine drew the labels at (TEXT_SIZES), and how many readings it took. One without
# any sized label is taken again, at most `attempts` times in all; a screen that has none by then
# is reported as unread, which fails the run.
def read_label_sizes(page, attempts=15):
    sizes = []
    for reads in range(1, attempts + 1):
        sizes = read_in_two_frames(page, TEXT_SIZES)
        if sizes:
            break
    return sizes, reads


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


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=43146)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(exist_ok=False, parents=True)
    origin = f'http://127.0.0.1:{args.port}'
    receipt = {'status': 'failed', 'checks': [], 'runtimeErrors': [], 'offOrigin': [], 'text': [], 'window': [],
               'device': 'Chrome touch emulation, not a physical phone', 'platform': 'web-mobile'}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', chromium_sandbox=True,
                                     args=['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])

        def open_game(width, height, dpr=1):
            context = browser.new_context(viewport={'width': width, 'height': height}, device_scale_factor=dpr,
                                          is_mobile=True, has_touch=True, locale='zh-CN', service_workers='block')

            def route(request):
                url = urlsplit(request.request.url)
                if (url.scheme == 'http' and url.netloc == urlsplit(origin).netloc) or url.scheme in ('data', 'blob'):
                    request.continue_()
                else:
                    receipt['offOrigin'].append(request.request.url)
                    request.abort()
            context.route('**/*', route)
            page = context.new_page()
            page.on('pageerror', lambda e: receipt['runtimeErrors'].append(str(e)))
            page.on('console', lambda m: receipt['runtimeErrors'].append(m.text) if m.type == 'error' else None)
            page.goto(origin)
            wait(page, "s.phase === 'playing'")
            page.wait_for_timeout(300)
            record(page, f'opened {width}x{height}' + (f' at {dpr}x' if dpr != 1 else ''))
            return context, page

        def snap(page):
            return page.evaluate(PROBE)

        def wait(page, expression, timeout=60000):
            page.wait_for_function(f'() => {{const s = ({PROBE})(); return s && ({expression});}}', timeout=timeout)

        def check(name, condition):
            if not condition:
                raise AssertionError(name)
            receipt['checks'].append(name)

        def notice(page):
            return any(b['id'] == 'window-notice' for b in snap(page)['buttons'])

        def campaign(page):
            state = snap(page)
            return {key: state[key] for key in ('day', 'resources', 'tab', 'selected', 'paused', 'modal', 'toast')}

        def record(page, step):
            # How large the sheet is drawn, in CSS pixels, and what the game says about it.
            scale = page.evaluate(SHEET_SCALE)
            receipt['window'].append({'step': step, 'sheetCss': [round(780 * scale), round(1688 * scale)],
                                      'cssPerDesignPixel': round(scale, 4), **snap(page)['window']})

        def resize(page, width, height):
            page.set_viewport_size({'width': width, 'height': height})
            page.wait_for_timeout(300)
            record(page, f'{width}x{height}')

        def place(page, x, y):
            # Design pixels (780x1688 from the top-left) to CSS pixels: SHOW_ALL scales the canvas
            # and centres it in the viewport, whatever size the viewport has now.
            box = page.locator('#GameCanvas').bounding_box()
            scale = min(box['width'] / 780, box['height'] / 1688)
            return (box['x'] + (box['width'] - 780 * scale) / 2 + x * scale,
                    box['y'] + (box['height'] - 1688 * scale) / 2 + y * scale)

        def tap_at(page, button):
            page.touchscreen.tap(*place(page, button['x'], button['y']))
            page.wait_for_timeout(150)

        def tap(page, id):
            button = next((b for b in snap(page)['buttons'] if b['id'] == id and b['enabled']), None)
            if button is None:
                raise AssertionError(f'Button unavailable: {id}')
            tap_at(page, button)

        def shot(page, name):
            # Read back the size the engine drew each label at, and the scale of the sheet, so the
            # receipt says how large the type is in CSS pixels. A new label has no size until it is
            # laid out, so the reading is taken two frames on and again while it has no sized label;
            # a screen without one after every attempt is a failed read.
            try:
                # From 056: the labels are read before the picture and again after it, and while the two readings differ the picture is
                # taken again, so that the picture and the receipt are of one moment. Until 055 the picture came first and the reading
                # two frames later: on a screen that changed in between the picture showed one moment and the receipt another.
                for taken in range(1, 4):
                    first, _ = read_label_sizes(page)
                    page.screenshot(path=str(args.out / f'{name}.png'))
                    sizes, reads = read_label_sizes(page)
                    if sizes == first:
                        break
                if not sizes:
                    raise AssertionError('no label was laid out when the sizes were read')
                scale = page.evaluate(SHEET_SCALE)
                entry = {'screen': name, 'labels': len(sizes), 'smallest': min(s[2] for s in sizes),
                         'smallestCss': round(min(s[2] for s in sizes) * scale, 2),
                         'shrunk': [[s[0][:40], *s[1:3]] for s in sizes if s[2] < s[1]],
                         # From 050: what the page gave each label and the size the engine drew it at.
                         'texts': [[s[0], s[2]] for s in sizes]}
                if reads > 1:
                    entry['reads'] = reads
                if taken > 1:            # From 056: the labels changed across the picture, and it was taken again.
                    entry['retaken'] = taken
                alone, split, marks = wrapped_faults(sizes)
                if alone:
                    entry['alone'] = alone
                if split:
                    entry['split'] = split
                if marks:
                    entry['marks'] = marks
                receipt['text'].append(entry)
            except Exception as error:
                receipt['text'].append({'screen': name, 'unavailable': str(error)[:200]})

        try:
            context, page = open_game(390, 844)
            state = snap(page)
            check('the campaign opens uncovered in an ordinary phone window',
                  state['window'] == {'small': False, 'dismissed': False} and not notice(page))
            covered = {b['id']: b for b in state['buttons'] if b['id'] in ('next-day', 'tab:world', 'tab:army', 'tab:chronicle')}
            tap(page, 'next-day')
            check('an ordinary window plays as before', snap(page)['day'] == 2)
            shot(page, 'portrait')

            # The phone turned sideways while the game is open.
            resize(page, 844, 390)
            check('turning the phone sideways brings the notice', snap(page)['window']['small'] is True and notice(page))
            shot(page, 'sideways-notice')
            # How large the notice's own lines are on this window, in CSS pixels.
            page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
            lines = [[text, round(actual * page.evaluate(SHEET_SCALE), 2)] for text, _, actual in page.evaluate(NOTICE_SIZES)]
            receipt['noticeLines'] = {'window': '844x390', 'lines': lines}
            check('the notice can be read sideways: each of its lines is at least 12 CSS pixels', len(lines) == 5 and all(css >= 12 for _, css in lines))
            kept = campaign(page)
            for id, button in covered.items():
                tap_at(page, button)
            check('the notice covers the campaign: touches where the day button and the tabs were do nothing', campaign(page) == kept)
            tap(page, 'window-continue')
            check('going on takes the notice away and leaves the window as it is',
                  snap(page)['window'] == {'small': True, 'dismissed': True} and not notice(page))
            shot(page, 'sideways-after-going-on')
            tap(page, 'next-day')
            check('the campaign answers again once the player has gone on', snap(page)['day'] == kept['day'] + 1 and campaign(page)['tab'] == kept['tab'])

            resize(page, 390, 844)
            check('turning the phone back takes the notice away by itself', snap(page)['window'] == {'small': False, 'dismissed': False})
            resize(page, 844, 390)
            check('going on lasted only until the window had been large enough', notice(page) and snap(page)['window'] == {'small': True, 'dismissed': False})

            resize(page, 320, 568)
            check('the smallest portrait phone window shows no notice', snap(page)['window']['small'] is False and not notice(page))
            tap(page, 'next-day')
            check('the smallest portrait phone window still plays', snap(page)['day'] == kept['day'] + 2)
            shot(page, 'small-phone')
            resize(page, 390, 422)
            check('a split screen shows the notice', notice(page))
            shot(page, 'split-screen-notice')
            resize(page, 1280, 450)
            check('a short desktop window shows the notice', notice(page))
            shot(page, 'short-window-notice')
            resize(page, 1280, 600)
            check('a short but usable desktop window shows no notice', not notice(page) and snap(page)['window'] == {'small': False, 'dismissed': False})
            context.close()

            # A phone that draws three device pixels per CSS pixel, opened sideways: the notice is
            # there at once, measured in CSS pixels and not in device pixels.
            context, page = open_game(844, 390, dpr=3)
            check('a dense phone opened sideways shows the notice at once', snap(page)['window']['small'] is True and notice(page))
            shot(page, 'dense-sideways-opened')
            context.close()
            context, page = open_game(390, 844, dpr=3)
            check('a dense phone opened upright shows no notice', snap(page)['window'] == {'small': False, 'dismissed': False})
            context.close()

            check('every captured screen had its label sizes read', all('unavailable' not in t for t in receipt['text']) and len(receipt['text']) >= 7)
            check('no text is shrunk by its box on any captured screen', all(not t.get('shrunk') for t in receipt['text']))
            check('no wrapped text leaves one word alone on its last line, breaks an amount or starts a line with a closing mark on any captured screen', all(not t.get('alone') and not t.get('split') and not t.get('marks') for t in receipt['text']))
            check('no runtime errors', not receipt['runtimeErrors'])
            check('no external requests', not receipt['offOrigin'])
            receipt['status'] = 'passed'
        except Exception as error:
            receipt['error'] = str(error)
            try:
                shot(page, 'failure')
                receipt['lastWindow'] = snap(page)['window']
            except Exception:
                pass
        finally:
            (args.out / 'receipt.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
            browser.close()
    print(json.dumps({'status': receipt['status'], 'checks': len(receipt['checks']), 'error': receipt.get('error'), 'out': str(args.out)}, ensure_ascii=False))
    # From 054: the exit status says how the run ended, as the receipts do — until 053 a run that failed left 0, and a script that ran
    # one driver after another went on.
    raise SystemExit(0 if receipt['status'] == 'passed' else 1)


if __name__ == '__main__':
    main()
