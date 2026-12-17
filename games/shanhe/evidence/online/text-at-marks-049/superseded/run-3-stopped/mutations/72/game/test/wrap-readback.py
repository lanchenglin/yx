"""Read back on a build where the engine breaks the lines of given texts, and set it against the estimate.

The texts, the size the estimate draws each at and the lines the estimate makes of them come from
wrap-readback.mjs. Each is given to the engine of the running build as the page gives its texts (the page's own
text(), in its box), and two things are read from the label once it is laid out: the size it is drawn at
(actualFontSize) and the lines the engine broke it into (the label's textLayoutData, where the engine keeps
them). A text of several paragraphs is read a second time, a label a paragraph, to know which line ends a
paragraph.

A text that comes with `marks` ([the size, the width]) is one the page breaks at a mark (atMarks of the page, from
049): it is handed to the page's own atMarks on the build first, as the page breaks it where it draws it, and what
became of it is read — the lines it was drawn on, and the first of them ending with a mark. One whose first line does
not end with a mark is in `unmarked`; one the page broke and the engine wrapped again in `recut`. A text a player can
meet carries `met` in the reading, and of the findings the last line says how many are such.

Opens the local practice of an origin (no identity, no server request); the labels are temporary nodes under
the page's canvas and are destroyed. It changes nothing of the game and is a reading, not a test.

Read in the font the browser draws the page in, which the tool measures on the page first and holds against
the widths the estimate has for that font (--font, the first of text-fit.mjs's FONTS by default): a browser
that draws in another font stops the reading. Of tools/yx/playtest, wsl-device-fonts.conf makes it Noto Sans
SC, the font of the Windows machine the game is played on; wsl-windows-fonts.conf Arial — with another font
than a browser set to English there for four signs (✓ ★ ◆ ◇), which --astray names to let pass: their widths
as measured are written into the reading.

Usage: wrap-readback.py --port 43150 boxes.json reading.json [--font "Noto Sans SC"] [--astray "✓★◆◇"]
"""
import argparse
import hashlib
import json
import re
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

PROBE = "() => globalThis.cc?.director?.getScene()?.getChildByName('Canvas')?.getComponent('ShanheGame')?.getSnapshot()"
# The page's own text() in each box (SHRINK, wrapped): the size and the lines are read from what it returns.
# A text that comes with `marks` ([the size, the width]) is broken by the page's own atMarks first, as the page
# breaks it where it draws it (a build without atMarks, the one before the fix, is given the text as it is); what
# the page gave the engine is kept in window.__given and read with the lines.
OWN = """items => { const page = cc.director.getScene().getChildByName('Canvas').getComponent('ShanheGame');
  cc.director.getScene().getChildByName('Canvas').getChildByName('Probe')?.destroy();
  const root = new cc.Node('Probe'); page.node.addChild(root);
  window.__given = items.map(([text, , , , marks]) => marks && page.atMarks ? page.atMarks(text, marks[0], marks[1]) : text);
  window.__readback = window.__given.map((given, index) => { const [, size, width, height] = items[index]; const l = page.text(given, 48, 200, size, '#6b6b60', width, 'left', height);
    l.node.removeFromParent(); root.addChild(l.node); l.horizontalAlign = cc.Label.HorizontalAlign.LEFT; l.verticalAlign = cc.Label.VerticalAlign.TOP; return l; });
  return items.length; }"""
# A paragraph at the size the whole text is drawn at, in a box of the same width that grows with its lines: the
# lines of that paragraph alone.
PARAGRAPH = """items => { const canvas = cc.director.getScene().getChildByName('Canvas'); canvas.getChildByName('Probe')?.destroy();
  const root = new cc.Node('Probe'); canvas.addChild(root); root.addComponent('cc.UITransform').setContentSize(780, 1688);
  for (const [index, item] of items.entries()) {
    const n = new cc.Node('T' + index); root.addChild(n); n.layer = canvas.layer;
    n.addComponent('cc.UITransform').setContentSize(item.width, item.line);
    const l = n.addComponent(cc.Label); l.string = item.text; l.fontSize = item.size; l.lineHeight = item.line;
    l.fontFamily = 'sans-serif'; l.useSystemFont = true;
    l.horizontalAlign = cc.Label.HorizontalAlign.LEFT; l.verticalAlign = cc.Label.VerticalAlign.TOP;
    l.overflow = cc.Label.Overflow.RESIZE_HEIGHT; l.enableWrapText = true;
  }
  window.__paragraphs = root.children.map(n => n.getComponent(cc.Label));
  return items.length; }"""
# The width of each character of the font's table in the page's own font, measured as the engine measures.
MEASURE = """chars => { const c = document.createElement('canvas').getContext('2d'); c.font = '1000px sans-serif'; const o = {};
  for (const ch of chars) o[ch] = Math.round(c.measureText(ch).width) / 1000; return o; }"""
READ = "() => (window.__readback || []).map(l => [l.actualFontSize, l.textLayoutData ? l.textLayoutData.parsedString.slice() : [], l.string])"
PARAGRAPH_LINES = "() => (window.__paragraphs || []).map(l => l.actualFontSize > 0 && l.textLayoutData ? l.textLayoutData.parsedString.slice() : null)"
DESTROY = "() => { cc.director.getScene().getChildByName('Canvas').getChildByName('Probe')?.destroy(); window.__readback = []; window.__paragraphs = []; window.__given = []; return true; }"
BATCH = 60
CLOSING = re.compile(r"[!,.:;'}\]%\?>、‘“》？。，！]+$")
WORD = re.compile(r"[\dA-Za-z,.]+|\S")
LINE_START = re.compile(r"^[；：）】”’〕〉」』]")
MARK_AT_END = re.compile(r"[。，；：、！？]$")


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--port', type=int, required=True)
    parser.add_argument('boxes', type=Path)
    parser.add_argument('out', type=Path)
    parser.add_argument('--font', help='the font to read in: a name of text-fit.mjs\'s FONTS (the first by default)')
    parser.add_argument('--astray', default='', help='characters the browser may draw with another width than the font\'s table says')
    args = parser.parse_args()
    source = json.loads(args.boxes.read_text(encoding='utf-8'))
    font = args.font or next(iter(source['fonts']))
    assert font in source['fonts'], (font, list(source['fonts']))
    widths, items = source['fonts'][font], source['boxes']
    em = lambda char: widths.get(char, 1)
    origin = f'http://127.0.0.1:{args.port}'
    script = urllib.request.urlopen(f'{origin}/assets/main/index.js', timeout=20).read()
    result = {'origin': origin, 'scriptSha256': hashlib.sha256(script).hexdigest(), 'font': font, 'texts': len(items), 'paragraphs': 0, 'lines': 0,
              'drawnDiffer': [], 'linesDiffer': [], 'orphans': [], 'marks': [], 'shrunk': [], 'unmarked': [], 'recut': [], 'detail': []}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', chromium_sandbox=True, args=['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        context = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, is_mobile=True, has_touch=True, locale='zh-CN', service_workers='block')
        page = context.new_page()
        page.goto(origin + '/')
        page.wait_for_function(f'() => !!(({PROBE})())', timeout=60000)
        # The browser draws in the font of the reading, or the reading says nothing.
        measured = page.evaluate(MEASURE, sorted(widths))
        astray = {char: (widths[char], measured[char]) for char in widths if abs(widths[char] - measured[char]) > 0.0015}
        result['fontMeasuredOnPage'] = {'characters': len(widths), 'astray': astray}
        other = {char: value for char, value in astray.items() if char not in args.astray}
        assert not other, f'the browser does not draw the page in {font}: {list(other.items())[:6]} — is FONTCONFIG_FILE the file of this font?'

        def settle(read, ready):
            # Read again and again until what is read is laid out (a new label has no size until the engine has drawn it).
            for _ in range(40):
                page.wait_for_timeout(120)
                reading = page.evaluate(read)
                if reading and ready(reading): return reading
            raise AssertionError('labels were never laid out')

        def whole(part):
            # [the size it is drawn at, the lines the engine made, what the page gave it] of each [text, size, width,
            # height, marks].
            page.evaluate(OWN, [[item['text'], item['size'], item['width'], item['height'], item.get('marks')] for item in part])
            reading = settle(READ, lambda r: len(r) == len(part) and all(drawn > 0 and lines for drawn, lines, _ in r))
            page.evaluate(DESTROY)
            return reading

        def laid_alone(part):
            # The lines of each paragraph laid out alone at the given size in a box of the given width.
            page.evaluate(PARAGRAPH, part)
            reading = settle(PARAGRAPH_LINES, lambda r: len(r) == len(part) and all(lines for lines in r))
            page.evaluate(DESTROY)
            return reading

        for start in range(0, len(items), BATCH):
            part = items[start:start + BATCH]
            readings = whole(part)
            given = [found[2] for found in readings]
            alone = [None] * len(part)
            many = [index for index in range(len(part)) if '\n' in given[index]]
            if many:
                found = laid_alone([{'text': paragraph, 'size': readings[index][0], 'line': part[index]['lineHeight'], 'width': part[index]['width']}
                                    for index in many for paragraph in given[index].split('\n')])
                at = 0
                for index in many:
                    count = len(given[index].split('\n'))
                    alone[index] = found[at:at + count]; at += count
            for item, (drawn, flat, given), per_paragraph in zip(part, readings, alone):
                size = item['size']
                result['paragraphs'] += len(given.split('\n')); result['lines'] += len(flat)
                estimate = item[font]
                record = {'text': item['text'], 'where': item['where'], 'box': f"{item['width']}x{item['height']}, {size} written, line height {item['lineHeight']}",
                          'drawn': drawn, 'estimatedDrawn': None if item.get('marks') else estimate['drawn'],
                          'estimated': None if item.get('marks') else [line for lines in estimate['estimated'] for line in lines], 'real': flat, 'met': bool(item.get('met'))}
                result['detail'].append(record)
                if item.get('marks'):
                    # What became of a text the page breaks at a mark. Its first line ends with one: broken by the page,
                    # each line the page measured stays one line; left to the engine — it fits a line, or no mark has
                    # room —, it breaks after a mark as the engine is given to do there. The estimate is not asked: it
                    # was made of the text before the page broke it.
                    record['given'] = given
                    if len(flat) > 1 and not MARK_AT_END.search(flat[0]): result['unmarked'].append(record)
                    if '\n' in given and flat != given.split('\n'): result['recut'].append(record)
                else:
                    if drawn != estimate['drawn']: result['drawnDiffer'].append(record)
                    if flat != record['estimated']: result['linesDiffer'].append(record)
                if drawn < size: result['shrunk'].append(record)
                for lines in (per_paragraph if per_paragraph is not None else [flat]):
                    # The rule of pages.test.mjs: two words at least on a wrapped paragraph's last line — an amount is
                    # one word — and two em at least; and no line begun with a closing mark the engine does not carry
                    # down.
                    last = CLOSING.sub('', lines[-1]).strip()
                    if len(lines) > 1 and (len(WORD.findall(last)) < 2 or sum(em(c) for c in last) * drawn < drawn * 2 - 0.01):
                        result['orphans'].append({**record, 'lastLine': lines[-1]})
                    for line in lines[1:]:
                        if LINE_START.match(line):
                            result['marks'].append({**record, 'line': line})
            print(f'{start + len(part)}/{len(items)} read', flush=True)
        browser.close()
    met = lambda found: sum(record.get('met', False) for record in found)
    args.out.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f"{result['texts']} texts, {result['paragraphs']} paragraphs, {result['lines']} lines read on {origin} in {font}: drawn at another size than the estimate in "
          f"{len(result['drawnDiffer'])}, broken elsewhere in {len(result['linesDiffer'])}, shrunk below the written size in {len(result['shrunk'])}, "
          f"one word alone on the last line of a paragraph in {len(result['orphans'])} ({met(result['orphans'])} a player can meet), "
          f"a line begun with a closing mark in {len(result['marks'])} ({met(result['marks'])} a player can meet); "
          f"of the {sum('given' in record for record in result['detail'])} texts the page breaks at a mark, "
          f"{sum(chr(10) in record['given'] for record in result['detail'] if 'given' in record)} broken by the page, "
          f"{len(result['unmarked'])} drawn with a first line that does not end with a mark ({met(result['unmarked'])} a player can meet), "
          f"{len(result['recut'])} broken by the page and wrapped again by the engine")


if __name__ == '__main__':
    main()
