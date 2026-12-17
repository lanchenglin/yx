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
not end with a mark is in `unmarked`; one the page broke and the engine wrapped again in `recut`. From 050 a line that
begins with the digits of an amount whose measure ("缺", "库存", …) ends the line before is in `amounts`, as the 049 build
drew the note of the home card ("… 可采0，缺" / "2000。…"); from 054 a line that begins with the word that follows an amount the
line before ends with ("…创建或加入6" / "位码房间，…") is in `amounts` too. A text a player can
meet carries `met` in the reading, and of the findings the last line says how many are such.

From 050 the tool asks itself first: a text known to be broken by the page's atMarks (the canary, a case of the rule
of pages.test.mjs) is read through the road of every text of the list and must come back in the two lines the page makes of
it, or the reading stops before any text is read; `canary` in the reading says what came back. A build without atMarks
(before 049) does not pass it.

From 055: a text that comes with `clauses` ([the size, the width, the lines its box holds]) is broken by the page's own byClauses
on the build — atMarks, else its clauses —, as the page gives it where it draws it: the messages of the storage. The reminder of
its band and of its panel of orders comes with `reminder` (the width), for the page's own reminder(). Each is read as a text the
page breaks itself: `unmarked` where the page left it to the engine and the first line does not end with a mark, `recut` where
the engine wrapped a line the page made. Two more canaries are read first — a notice the page breaks after its prefix, and the
reminder of the full library in its band in three lines —, and `canaryByClauses` says what came back. A build without byClauses and
reminder (before 055) does not pass them.

From 056: a text that comes with `note` (true) is the reason under the button of the server campaign, in the box the page gives it
there (684 by 110, 24 written); it is broken by the page's own connectNote on the build — by its clauses at 25 where two or three
lines fit the box, else as it came for the engine's filling — and read as a text the page breaks itself. One more canary is read
first — the reminder of the full library in that box, three lines at 25 —, and `canaryNote` says what came back. A build without
connectNote (before 056) does not pass it.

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
# the page gave the engine is kept in window.__given and read with the lines. From 055: one that comes with `clauses`
# ([the size, the width, the lines its box holds]) by the page's own byClauses, and one that comes with `reminder`
# (the width) by the page's own reminder. From 056: one that comes with `note` (true) by the page's own connectNote.
OWN = """items => { const page = cc.director.getScene().getChildByName('Canvas').getComponent('ShanheGame');
  cc.director.getScene().getChildByName('Canvas').getChildByName('Probe')?.destroy();
  const root = new cc.Node('Probe'); page.node.addChild(root);
  const give = ([text, , , , marks, clauses, reminder, note]) => marks && page.atMarks ? page.atMarks(text, marks[0], marks[1])
    : clauses && page.byClauses ? page.byClauses(text, clauses[0], clauses[1], clauses[2]) : reminder && page.reminder ? page.reminder(text, reminder) : note && page.connectNote ? page.connectNote(text) : text;
  window.__given = items.map(give);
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
# A line ending with the word that measures an amount and no amount (from 050). Not MEASURE: that is the tool's
# own script that measures the font on the page.
MEASURE_END = re.compile(r"(?:缺|库存|可采|战力|损失|上限|现有)$")
MARK_AT_END = re.compile(r"[。，；：、！？]$")

# The canary of the tool (from 050): a text the page breaks at a mark — a case of the rule as pages.test.mjs reads it, 10
# written and 150 wide — and the two lines the page must make of it. It is read through the road of every text of the list
# before any of them is; not coming back in these lines, the reading stops. Until 049 the tool handed the size where the
# marks should be, the page was asked with nothing, and the first reading on the 049 build said the fix had changed nothing.
CANARY = '一二三四五六，一二三四五六七八九十。'
CANARY_LINES = ['一二三四五六，', '一二三四五六七八九十。']
# The canaries of the wrap by clauses (from 055), through the same roads as the texts of their kind: a notice of the storage that
# atMarks breaks after its prefix, given to byClauses in the band of the notice (684 wide at 23, two lines); and the reminder of the
# full library given to reminder() in its band (508 wide at 25), three lines drawn at 25.
CLAUSE_CANARY = '新建战役已取消，原档案与当前进度未更改：档案存在非有限数字。'
CLAUSE_LINES = ['新建战役已取消，原档案与当前进度未更改：', '档案存在非有限数字。']
REMINDER_CANARY = '本机联机身份容量已满，暂不能创建新身份。已有身份请保留原浏览器数据后连接。也可返回家园进行本地练习。'
REMINDER_LINES = ['本机联机身份容量已满，暂不能创建新身份。', '已有身份请保留原浏览器数据后连接。', '也可返回家园进行本地练习。']
# The canary of the reason under the button (from 056): the reminder of the full library in the box the page gives it there (684 by 110,
# 24 written, line height 34), through the page's own connectNote: the same three lines of its clauses, drawn at 25.
NOTE_CANARY, NOTE_LINES = REMINDER_CANARY, REMINDER_LINES
BROKEN = ('marks', 'clauses', 'reminder', 'note')  # the ways a text of the list is broken by the page itself on the build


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
              'drawnDiffer': [], 'linesDiffer': [], 'orphans': [], 'marks': [], 'shrunk': [], 'unmarked': [], 'recut': [], 'amounts': [], 'detail': []}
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
            # height, marks, clauses, reminder, note].
            page.evaluate(OWN, [[item['text'], item['size'], item['width'], item['height']] + [item.get(way) for way in BROKEN] for item in part])
            reading = settle(READ, lambda r: len(r) == len(part) and all(drawn > 0 and lines for drawn, lines, _ in r))
            page.evaluate(DESTROY)
            return reading

        # The tool is asked first: see the canary at the head of the file.
        canary = whole([{'text': CANARY, 'size': 10, 'width': 150, 'height': 30, 'where': 'the canary of the tool', 'marks': [10, 150]}])[0]
        assert canary[2] == '\n'.join(CANARY_LINES) and canary[1] == CANARY_LINES, (
            f'the tool does not hand its marks to the page, or the page does not break at a mark as the rule says: asked {CANARY} with the marks '
            f'[10, 150], the page was given {canary[2]!r} and drew {canary[1]}')
        result['canary'] = {'asked': CANARY, 'marks': [10, 150], 'given': canary[2], 'drawn': canary[0], 'lines': canary[1]}
        print(f"the tool's canary: {CANARY} with the marks [10, 150] came back as {' / '.join(canary[1])}, drawn at {canary[0]}", flush=True)
        # From 055: the canaries of the wrap by clauses, read the same way before any text of the list is.
        by_clauses = whole([{'text': CLAUSE_CANARY, 'size': 23, 'width': 684, 'height': 56, 'lineHeight': 28, 'where': 'the canary of the tool', 'clauses': [23, 684, 2]},
                            {'text': REMINDER_CANARY, 'size': 25, 'width': 508, 'height': 112, 'lineHeight': 35, 'where': 'the canary of the tool', 'reminder': 508}])
        assert [found[2] for found in by_clauses] == ['\n'.join(CLAUSE_LINES), '\n'.join(REMINDER_LINES)] and [found[1] for found in by_clauses] == [CLAUSE_LINES, REMINDER_LINES] and by_clauses[1][0] == 25, (
            f'the tool does not hand its texts to the page, or the page does not break them by its clauses: asked {CLAUSE_CANARY} with the clauses [23, 684, 2], '
            f'the page was given {by_clauses[0][2]!r} and drew {by_clauses[0][1]}; asked {REMINDER_CANARY} of reminder() in 508, the page was given {by_clauses[1][2]!r} and drew {by_clauses[1][1]} at {by_clauses[1][0]}')
        result['canaryByClauses'] = [{'asked': CLAUSE_CANARY, 'clauses': [23, 684, 2], 'given': by_clauses[0][2], 'drawn': by_clauses[0][0], 'lines': by_clauses[0][1]},
                                     {'asked': REMINDER_CANARY, 'reminder': 508, 'given': by_clauses[1][2], 'drawn': by_clauses[1][0], 'lines': by_clauses[1][1]}]
        print(f"the tool's canaries of 055: the notice came back as {' / '.join(by_clauses[0][1])}, the reminder as {' / '.join(by_clauses[1][1])}, drawn at {by_clauses[0][0]} and {by_clauses[1][0]}", flush=True)
        # From 056: the canary of the reason under the button of the server campaign, read the same way before any text of the list is.
        note_canary = whole([{'text': NOTE_CANARY, 'size': 24, 'width': 684, 'height': 110, 'lineHeight': 34, 'where': 'the canary of the tool', 'note': True}])[0]
        assert note_canary[2] == '\n'.join(NOTE_LINES) and note_canary[1] == NOTE_LINES and note_canary[0] == 25, (
            f'the tool does not hand its text to the page, or the page does not break the reason under its button by its clauses: asked {NOTE_CANARY} of connectNote() '
            f'in 684 by 110 at 24, the page was given {note_canary[2]!r} and drew {note_canary[1]} at {note_canary[0]}')
        result['canaryNote'] = {'asked': NOTE_CANARY, 'box': '684x110, 24 written, line height 34', 'given': note_canary[2], 'drawn': note_canary[0], 'lines': note_canary[1]}
        print(f"the tool's canary of 056: the reason under the button came back as {' / '.join(note_canary[1])}, drawn at {note_canary[0]}", flush=True)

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
                broken = [way for way in BROKEN if item.get(way)]
                record = {'text': item['text'], 'where': item['where'], 'box': f"{item['width']}x{item['height']}, {size} written, line height {item['lineHeight']}",
                          'drawn': drawn, 'estimatedDrawn': None if broken else estimate['drawn'],
                          'estimated': None if broken else [line for lines in estimate['estimated'] for line in lines], 'real': flat, 'met': bool(item.get('met'))}
                result['detail'].append(record)
                if broken:
                    # What became of a text the page breaks itself (at a mark, by its clauses, by reminder(), by connectNote()). Its first line
                    # ends with a mark: broken by the page, each line the page measured stays one line; left to the engine — it
                    # fits a line, no mark has room and its clauses do not fit the box —, it breaks as the engine is given to
                    # do there. The estimate is not asked: it was made of the text before the page broke it.
                    record['given'] = given
                    if broken != ['marks']: record['brokenBy'] = broken[0]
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
                    for at, line in enumerate(lines[1:], 1):
                        if LINE_START.match(line):
                            result['marks'].append({**record, 'line': line})
                        # From 050: an amount pushed off the word that measures it ("… 可采0，缺" / "2000。…"), as the 049 build
                        # drew the note of the home card; it passed every rule the tool had.
                        elif MEASURE_END.search(lines[at - 1]) and re.match(r'\d', line):
                            result['amounts'].append({**record, 'line': line})
                        # From 054: an amount left at the end of a line, the word that follows it on the next, as the 053 build drew the
                        # first tip of the battlefield help ("…创建或加入6" / "位码房间，…").
                        elif re.search(r'\d$', lines[at - 1]) and re.match(r'[一-鿿]', line):
                            result['amounts'].append({**record, 'line': line, 'after': lines[at - 1][-12:]})
            print(f'{start + len(part)}/{len(items)} read', flush=True)
        browser.close()
    met = lambda found: sum(record.get('met', False) for record in found)
    args.out.write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f"{result['texts']} texts, {result['paragraphs']} paragraphs, {result['lines']} lines read on {origin} in {font}: drawn at another size than the estimate in "
          f"{len(result['drawnDiffer'])}, broken elsewhere in {len(result['linesDiffer'])}, shrunk below the written size in {len(result['shrunk'])}, "
          f"one word alone on the last line of a paragraph in {len(result['orphans'])} ({met(result['orphans'])} a player can meet), "
          f"a line begun with a closing mark in {len(result['marks'])} ({met(result['marks'])} a player can meet); "
          f"of the {sum('given' in record for record in result['detail'])} texts the page breaks itself ({sum(record.get('brokenBy') == 'clauses' for record in result['detail'])} by its clauses, {sum(record.get('brokenBy') == 'reminder' for record in result['detail'])} by reminder, {sum(record.get('brokenBy') == 'note' for record in result['detail'])} by connectNote), "
          f"{sum(chr(10) in record['given'] for record in result['detail'] if 'given' in record)} broken by the page, "
          f"{len(result['unmarked'])} drawn with a first line that does not end with a mark ({met(result['unmarked'])} a player can meet), "
          f"{len(result['recut'])} broken by the page and wrapped again by the engine, "
          f"an amount off its measure or off what follows in {len(result['amounts'])} ({met(result['amounts'])} a player can meet)")


if __name__ == '__main__':
    main()
