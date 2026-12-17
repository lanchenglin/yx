"""Exercise the real Creator export using touch/mouse and read-only snapshots.

No injected resources, internal game actions, or fake victory states. Run with
an existing Playwright interpreter; serve only the exported web-mobile folder.
"""
import argparse
import json
import re
import time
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


# Makes the browser's own storage refuse every write while window.__refuseWrites is set, as a full disk or a
# private window does; the game's page is not touched, and a reload clears it.
FAILING_WRITES = """() => { const setItem = Storage.prototype.setItem; Storage.prototype.setItem = function (key, value) {
  if (window.__refuseWrites) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); return setItem.call(this, key, value); }; }"""
# The band that warns of a failed save: [text, fontSize, actualFontSize, the lines the engine broke the text into]
# of its label; a page without the band reads as an empty list.
BAND = r"""() => {
  const under = node => { for (let n = node; n; n = n.parent) if (n.name === 'SaveWarning') return true; return false; };
  return cc.director.getScene().getComponentsInChildren(cc.Label).filter(l => l.node.activeInHierarchy && l.string && under(l.node))
    .map(l => [l.string, l.fontSize, l.actualFontSize, l.textLayoutData ? l.textLayoutData.parsedString.slice() : []]);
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


# The band of a failed save, read once it is laid out; a page without it reads as an empty list.
def read_band(page, attempts=15):
    band = []
    for _ in range(attempts):
        band = read_in_two_frames(page, BAND)
        if band and all(drawn > 0 and lines for _, _, drawn, lines in band):
            break
        page.wait_for_timeout(100)
    return band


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


# The texts the page breaks itself at a mark (atMarks of the page; pages.test.mjs, "a sentence the rules write is broken
# after its mark"), read on a captured screen from the lines the engine keeps: the report of a battle in its dialog,
# an entry of the chronicle that tells of a battle or of a policy, and the index line of the archive editor. Every
# line but the last ends with a mark; a line the page measured is one line (a label the page broke has as many
# lines as it has paragraphs); the index line is two, the sentence of the limits alone on the second. As the 048
# build drew them: "…战利品已入" / "库，溢出不保留…" and "…未获得战利" / "品，可休养征兵后再战。".
# Each finding is [the text's first forty characters, the line that does not end with a mark, or what was counted].
AT_MARKS = re.compile(r'^(?:(?:攻克|未能攻克)|第\d+日 · (?:(?:攻克|未能攻克)|.+施行(?:民生|军备)政策))|上限为调试参数')
MARK_AT_END = re.compile(r'[。，；：、！？]$')
LIMITS = '上限为调试参数，非正式匹配标准'


def mark_faults(sizes):
    faults = []
    for text, _, _, lines, _ in sizes:
        if not AT_MARKS.search(text):
            continue
        if LIMITS in text:
            if len(lines) != 2 or lines[1] != LIMITS:
                faults.append([text[:40], f'{len(lines)} lines: ' + ' / '.join(lines)[-40:]])
        elif chr(10) in text and len(lines) != text.count(chr(10)) + 1:
            faults.append([text[:40], f'{len(lines)} lines for the {text.count(chr(10)) + 1} the page measured'])
        else:
            unmarked = [line for line in lines[:-1] if not MARK_AT_END.search(line)]
            if unmarked:
                faults.append([text[:40], unmarked[0][-12:]])
    return faults


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=43145)
    parser.add_argument('--out', type=Path, required=True)
    parser.add_argument('--full-campaign', action='store_true', help='Continue through all 42 sites using normal UI inputs')
    parser.add_argument('--viewport', default='390x844', help='CSS size of the touch viewport, WIDTHxHEIGHT (default 390x844)')
    args = parser.parse_args()
    dimensions = re.fullmatch(r'(\d+)x(\d+)', args.viewport)
    if not dimensions:
        parser.error('--viewport requires WIDTHxHEIGHT')
    viewport = {'width': int(dimensions[1]), 'height': int(dimensions[2])}
    args.out.mkdir(exist_ok=False, parents=True)
    origin = f'http://127.0.0.1:{args.port}'
    receipt = {'status': 'failed', 'checks': [], 'runtimeErrors': [], 'offOrigin': [], 'text': [], 'viewport': dict(viewport),
               'device': 'Chrome touch emulation, not physical phone', 'platform': 'web-mobile'}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', chromium_sandbox=True,
                                     args=['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        context = browser.new_context(viewport=viewport, device_scale_factor=1,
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
        def snapshot():
            return page.evaluate(PROBE)
        def wait(expression):
            page.wait_for_function(f'() => {{const s = ({PROBE})(); return s && ({expression});}}', timeout=60000)
        def check(name, condition):
            if not condition:
                raise AssertionError(name)
            receipt['checks'].append(name)
        def shot_on(on, name):
            # From 051 a notice the page is still showing is read here, waited out and kept in the entry: the picture is taken
            # at rest. Until 050 a notice (3.5 seconds after a purchase, 5 after a load) was in a picture by when the driver
            # got there: the full campaign's full-region-3, -5 and -6 differed between two runs in the strip of the notice
            # alone, and read 66 or 67 labels. A management screen has no clock (auto off), so the wait changes nothing else.
            # The notice is not drawn while a modal is open, the page is paused or a save is refused, and in a battle or with
            # auto on the wait would change the screen: none of these is waited for.
            notice = on.evaluate(f'() => {{const s = ({PROBE})(); return s && s.toast && !s.modal && !s.paused && !s.saveError && !s.auto && s.phase !== "battle" ? s.toast : null;}}')
            waited = 0
            if notice:
                started = time.monotonic()
                on.wait_for_function(f'() => {{const s = ({PROBE})(); return !!s && !s.toast;}}', timeout=20000)
                waited = round((time.monotonic() - started) * 1000)
            # Read back the size the engine drew each label at (TEXT_SIZES). A click can rebuild the
            # screen between two frames and a new label has no size until it is laid out, so the
            # reading is taken two frames on and again while it has no sized label; a screen without
            # one after every attempt is a failed read, not a clean screen.
            try:
                # From 056: the labels are read before the picture and again after it, and while the two readings differ the picture is
                # taken again, so that the picture and the receipt are of one moment. Until 055 the picture came first and the reading
                # two frames later: on a screen that changed in between the picture showed one moment and the receipt another.
                for taken in range(1, 4):
                    first, _ = read_label_sizes(on)
                    on.screenshot(path=str(args.out / f'{name}.png'))
                    sizes, reads = read_label_sizes(on)
                    if sizes == first:
                        break
                if not sizes:
                    raise AssertionError('no label was laid out when the sizes were read')
                if notice and any(s[0].replace('\n', '') == notice.replace('\n', '') for s in sizes):
                    raise AssertionError(f'the notice is still drawn on {name}: {notice}')
                alone, split, marks = wrapped_faults(sizes)
                elsewhere = mark_faults(sizes)
                entry = {'screen': name, 'labels': len(sizes), 'smallest': min(s[2] for s in sizes) if sizes else None,
                         'shrunk': [[s[0][:40], *s[1:3]] for s in sizes if s[2] < s[1]],
                         # From 050: what the page gave each label and the size the engine drew it at.
                         'texts': [[s[0], s[2]] for s in sizes]}
                if notice:
                    entry['notice'] = notice
                    entry['noticeWaitMs'] = waited
                if reads > 1:
                    entry['reads'] = reads
                if taken > 1:            # From 056: the labels changed across the picture, and it was taken again.
                    entry['retaken'] = taken
                if alone:
                    entry['alone'] = alone
                if split:
                    entry['split'] = split
                if marks:
                    entry['marks'] = marks
                if elsewhere:
                    entry['elsewhere'] = elsewhere
                receipt['text'].append(entry)
            except Exception as error:
                receipt['text'].append({'screen': name, 'unavailable': str(error)[:200]})
        def shot(name):
            shot_on(page, name)
        def place(page, x, y):
            # Design pixels (780x1688 from the top-left) to CSS pixels: SHOW_ALL scales the canvas
            # and centres it in the viewport, so a narrow viewport has side margins.
            box = page.locator('#GameCanvas').bounding_box()
            scale = min(box['width'] / 780, box['height'] / 1688)
            return (box['x'] + (box['width'] - 780 * scale) / 2 + x * scale,
                    box['y'] + (box['height'] - 1688 * scale) / 2 + y * scale)
        def tap(id, optional=False):
            state = snapshot()
            button = next((b for b in state['buttons'] if b['id'] == id and b['enabled']), None)
            if button is None:
                if optional:
                    return False
                raise AssertionError(f'Button unavailable: {id}; toast={state["toast"]}')
            page.touchscreen.tap(*place(page, button['x'], button['y']))
            page.wait_for_timeout(80)
            return True
        def days(count):
            for _ in range(count):
                tap('next-day')
        def upgrade(id):
            tap('tab:home')
            tap(f'building:{id}')
            before = snapshot()['buildings'][id]
            if not tap('build', optional=True):
                return False
            while snapshot()['construction']:
                days(1)
            check(f'build {id} level {before + 1}', snapshot()['buildings'][id] == before + 1)
            return True
        def fight(site):
            tap('tab:world')
            tap(f'site:{site}')
            tap('attack')
            wait("s.modal === 'result' || s.modal === 'victory'")
            result = snapshot()['lastBattle']
            shot('unification' if snapshot()['won'] else 'battle-win' if result['won'] else 'battle-loss')
            tap('close-result')
            return result
        try:
            page.goto(origin)
            wait("s.phase === 'playing'")
            shot('home-initial')
            check('fresh finite campaign', snapshot()['version'] == 2 and snapshot()['day'] == 1 and len(snapshot()['owned']) == 0)
            check('new save namespace and multiplayer honesty', snapshot()['saveKey'] == 'shanhe.profile.v1' and not snapshot()['multiplayerAvailable'])
            tap('tab:archives')
            check('archive hall locked until complete42', snapshot()['archiveCount'] == 0 and not any(b['id'] == 'archive-loadout' for b in snapshot()['buttons']))
            shot('empty-archive-hall')
            tap('archive-return')
            tap('tab:home')
            tap('ledger')
            shot('finite-ledger')
            tap('ledger:region:5')
            shot('locked-region-reserves')
            tap('close-ledger')
            reserves_before = snapshot()['reserveSummary']
            stock_before = snapshot()['resources']
            troops_before = snapshot()['army']
            days(1)
            after = snapshot()
            check('harvest consumes exactly finite accessible reserves', all(stock_before[k] + reserves_before[k] == after['resources'][k] + after['reserveSummary'][k] for k in stock_before))
            check('idle days do not consume soldiers or food upkeep', after['army'] == troops_before and after['resources']['food'] >= stock_before['food'])
            tap('help')
            shot('instructions')
            tap('close')
            upgrade('farm')
            shot('home-upgraded')
            tap('tab:army')
            initial_army = snapshot()['armySize']
            tap('recruit:militia')
            check('recruit spends resources and adds soldiers', snapshot()['armySize'] == initial_army + 5)
            shot('army')
            tap('tab:world')
            shot('world-initial')
            tap('region:5')
            shot('imperial-region')
            check('distant capital inaccessible', not next(b for b in snapshot()['buttons'] if b['id'] == 'attack')['enabled'])
            tap('region:0')
            tap('site:r1-bandit')
            tap('attack')
            wait("s.phase === 'battle'")
            tap('pause')
            before = snapshot()
            page.wait_for_timeout(2000)
            check('paused battle does not resolve', snapshot()['battles'] == before['battles'] and snapshot()['paused'])
            shot('paused')
            tap('resume')
            wait("s.modal === 'result'")
            battle = snapshot()['lastBattle']
            shot('first-battle')
            tap('close-result')
            check('first bandit battle won', battle['won'])
            check('occupation registered once', len(snapshot()['owned']) == 1 and snapshot()['battles'] == 1)
            stability = snapshot()['owned']['r1-bandit']
            tap('pacify')
            check('pacification raises stability', snapshot()['owned']['r1-bandit'] > stability)
            saved = snapshot()
            page.reload()
            wait("s.phase === 'playing'")
            check('reload preserves finite ledger and state', snapshot()['owned'] == saved['owned'] and snapshot()['resources'] == saved['resources'] and snapshot()['day'] == saved['day'] and snapshot()['ledger'] == saved['ledger'])
            # The browser refuses to write the save: the band says so at its written size, and its retry saves the
            # day that was not saved. Only the browser's own storage is made to refuse; nothing of the game is touched.
            # Read on the 047 build, in the one line the band had: 15.
            # From 055: the page breaks the message by its clauses, and the label's text carries the lines the page made. The band
            # says the message when its lines, joined, spell it; the lines are the page's, as many as the page made — the engine
            # did not break one of them again —, and the engine broke the whole message itself until 054.
            page.evaluate(FAILING_WRITES)
            page.evaluate('window.__refuseWrites = true')
            day = snapshot()['day']
            tap('next-day')
            wait('s.saveError')
            refused = read_band(page)
            check('a save the browser refuses is said in the band', len(refused) == 1 and refused[0][0].replace('\n', '') == snapshot()['saveError'] and '本机存储写入失败' in refused[0][0])
            check('the warning of a refused save is two lines at its written size', refused[0][2] >= refused[0][1] and len(refused[0][3]) == 2 == refused[0][0].count('\n') + 1)
            shot('save-refused')
            page.evaluate('window.__refuseWrites = false')
            tap('auto')
            wait('!s.saveError')
            check('the retry saves the day that was not saved', snapshot()['day'] == day + 1 and not snapshot()['saveError'])
            page.reload()
            wait("s.phase === 'playing'")
            check('the retried save holds after a reload', snapshot()['day'] == day + 1 and not snapshot()['saveError'])
            tap('auto')
            day = snapshot()['day']
            wait(f's.day > {day}')
            tap('pause')
            day = snapshot()['day']
            page.wait_for_timeout(3000)
            check('pause stops automatic day', snapshot()['day'] == day)
            tap('resume')
            tap('auto')
            check('auto can be disabled', not snapshot()['auto'])
            # Deliberately overextend without reinforcements; no state injection.
            fight('r1-village')
            fight('r1-raiders')
            loss = fight('r1-pass')
            check('overextended army loses without ending campaign', not loss['won'] and 'r1-pass' not in snapshot()['owned'] and snapshot()['armySize'] > 0)
            tap('tab:chronicle')
            shot('chronicle')
            tap('reset')
            day = snapshot()['day']
            tap('cancel')
            check('reset cancel preserves progress', snapshot()['day'] == day and len(snapshot()['owned']) >= 1)
            tap('rewind')
            before_rewind = snapshot()
            tap('cancel-rewind')
            check('rewind cancellation keeps resources', snapshot()['resources'] == before_rewind['resources'])
            tap('rewind')
            expected = snapshot()['checkpoint']['snapshot']
            shot('rewind-confirmation')
            tap('confirm-rewind')
            restored = snapshot()
            check('checkpoint restores full state without accumulated loot', restored['resources'] == expected['resources'] and restored['owned'] == expected['owned'] and restored['army'] == expected['army'] and restored['ledger'] == expected['ledger'])
            check('rewind counter increases', restored['rewinds'] == before_rewind['rewinds'] + 1)
            tap('reset')
            tap('confirm-reset')
            check('confirmed reset creates clean campaign', snapshot()['day'] == 1 and snapshot()['owned'] == {})
            page.reload()
            wait("s.phase === 'playing'")
            check('reset persisted', snapshot()['day'] == 1 and snapshot()['army']['militia'] == 12)
            # Real-input regional campaign: invest in production then recruit between fights.
            for building in ['farm', 'lumber', 'quarry', 'hall', 'market', 'homes', 'barracks', 'farm']:
                for _ in range(8):
                    if upgrade(building):
                        break
                    days(10)
            for site in ['r1-bandit', 'r1-village', 'r1-mine', 'r1-raiders', 'r1-pass', 'r1-city', 'r1-fort']:
                for attempt in range(10):
                    tap('tab:army')
                    while snapshot()['armySize'] < 35 and snapshot()['resources']['food'] >= 110:
                        if not tap('recruit:militia', optional=True):
                            break
                    result = fight(site)
                    if result['won']:
                        tap('pacify', optional=True)
                        break
                    days(12)
                    upgrade('homes')
                    upgrade('barracks')
                    upgrade('hall')
                    upgrade('farm')
                check(f'conquer {site} via touch', site in snapshot()['owned'])
            shot('first-region-conquered')
            check('seven sites do not unlock archive or multiplayer', not snapshot()['won'] and snapshot()['archiveCount'] == 0 and not snapshot()['multiplayerAvailable'])
            tap('tab:chronicle')
            tap('policy:0')
            tap('policy:military')
            shot('region-policy')
            tap('confirm-policy')
            check('city permits persistent regional policy', snapshot()['policies']['0'] == 'military')
            tap('policy:0')
            tap('policy:civil')
            check('policy cannot be swapped for free', not next(b for b in snapshot()['buttons'] if b['id'] == 'confirm-policy')['enabled'])
            tap('cancel-policy')
            page.reload()
            wait("s.phase === 'playing'")
            check('regional policy survives reload', snapshot()['policies']['0'] == 'military')
            tap('tab:world')
            tap('region:1')
            check('next region opens after city capture', next(b for b in snapshot()['buttons'] if b['id'] == 'attack')['enabled'])
            tap('tab:home')
            shot('home-regional-power')
            # Desktop uses same scene and isolated fresh storage.
            desktop = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='zh-CN', service_workers='block')
            desktop.route('**/*', route)
            desktop_page = desktop.new_page()
            desktop_page.on('pageerror', lambda e: receipt['runtimeErrors'].append(str(e)))
            desktop_page.add_init_script("if (!sessionStorage.getItem('legacy-fixture')) { localStorage.setItem('shanhe.campaign.v1', '{legacy-save-untouched'); sessionStorage.setItem('legacy-fixture', '1'); }")
            desktop_page.goto(origin)
            desktop_page.wait_for_function(PROBE, timeout=60000)
            check('legacy save detected without automatic migration', desktop_page.evaluate(PROBE)['legacyPresent'] and desktop_page.evaluate(PROBE)['version'] == 2)
            check('legacy raw bytes preserved', desktop_page.evaluate("localStorage.getItem('shanhe.campaign.v1')") == '{legacy-save-untouched')
            desktop_page.screenshot(path=str(args.out / 'desktop.png'))
            # Read-only canvas geometry; click real rendered navigation.
            box = desktop_page.locator('#GameCanvas').bounding_box()
            ds = desktop_page.evaluate(PROBE)
            target = next(b for b in ds['buttons'] if b['id'] == 'tab:world')
            scale = min(box['width'] / 780, box['height'] / 1688)
            desktop_page.mouse.click(box['x'] + (box['width'] - 780 * scale) / 2 + target['x'] * scale,
                                     box['y'] + (box['height'] - 1688 * scale) / 2 + target['y'] * scale)
            desktop_page.wait_for_function(f'() => ({PROBE})()?.tab === "world"')
            check('desktop mouse navigation works', True)
            desktop.close()
            # Storage fixtures test recovery only, never grant progress or victory.
            corrupt = browser.new_context(viewport=viewport, is_mobile=True, has_touch=True,
                                          locale='zh-CN', service_workers='block')
            corrupt.route('**/*', route)
            bad_page = corrupt.new_page()
            bad_page.on('pageerror', lambda e: receipt['runtimeErrors'].append(str(e)))
            bad_page.add_init_script("if (!sessionStorage.getItem('fixture')) { localStorage.setItem('shanhe.profile.v1', '{broken'); sessionStorage.setItem('fixture', '1'); }")
            bad_page.goto(origin)
            bad_page.wait_for_function(PROBE, timeout=60000)
            bad = bad_page.evaluate(PROBE)
            check('invalid save warns instead of overwriting', bool(bad['saveError']) and bad_page.evaluate("localStorage.getItem('shanhe.profile.v1')") == '{broken')
            # The band says it at its written size, on two lines (read on the 047 build: 15, on the one line of 44).
            # From 055: the lines are the page's, as many as the page made (see the refused save above).
            unreadable = read_band(bad_page)
            check('an unreadable save is said in the band at its written size', len(unreadable) == 1 and unreadable[0][2] >= unreadable[0][1] and len(unreadable[0][3]) == 2 == unreadable[0][0].count('\n') + 1)
            def bad_tap(id):
                current = bad_page.evaluate(PROBE)
                target = next(b for b in current['buttons'] if b['id'] == id and b['enabled'])
                bad_page.touchscreen.tap(*place(bad_page, target['x'], target['y']))
                bad_page.wait_for_timeout(100)
            bad_tap('next-day')
            check('temporary play preserves invalid original', bad_page.evaluate("localStorage.getItem('shanhe.profile.v1')") == '{broken')
            shot_on(bad_page, 'invalid-save')
            # With the key of a v1 save beside it, the sentence of the legacy save follows the warning: three lines.
            bad_page.evaluate("localStorage.setItem('shanhe.campaign.v1', '{}')")
            bad_page.reload()
            bad_page.wait_for_function(PROBE, timeout=60000)
            with_legacy = read_band(bad_page)
            legacy_state = bad_page.evaluate(PROBE)
            check('the sentence of a legacy save follows the warning, three lines at the written size',
                  bool(legacy_state['saveError']) and legacy_state['legacyPresent'] and len(with_legacy) == 1 and with_legacy[0][2] >= with_legacy[0][1]
                  and len(with_legacy[0][3]) == 3 == with_legacy[0][0].count('\n') + 1 and with_legacy[0][0].endswith('检测到旧版v1单机存档，已原样保留，不导入、不兑换档案。'))
            shot_on(bad_page, 'invalid-save-with-legacy')
            bad_tap('tab:chronicle')
            bad_tap('reset')
            bad_tap('confirm-reset')
            check('explicit reset backs up unreadable save', bad_page.evaluate("Object.keys(localStorage).some(k => k.startsWith('shanhe.profile.v1.backup.') && localStorage.getItem(k) === '{broken')"))
            check('reset after invalid save is playable and stored', bad_page.evaluate(PROBE)['day'] == 1 and not bad_page.evaluate(PROBE)['saveError'])
            corrupt.close()
            # Observe actual events: some headless Chrome versions acknowledge
            # CDP freeze without emitting freeze/visibilitychange. Do not count
            # an unavailable lifecycle simulation as a successful device test.
            page.evaluate("window.__lifecycleSeen = []; for (const type of ['freeze', 'visibilitychange']) document.addEventListener(type, () => window.__lifecycleSeen.push(type), {once:true})")
            tap('auto')
            cdp = context.new_cdp_session(page)
            cdp.send('Page.setWebLifecycleState', {'state': 'frozen'})
            page.wait_for_timeout(3000)
            cdp.send('Page.setWebLifecycleState', {'state': 'active'})
            page.wait_for_timeout(250)
            if page.evaluate('window.__lifecycleSeen.length'):
                check('background lifecycle pauses campaign', snapshot()['paused'])
                day = snapshot()['day']
                page.wait_for_timeout(2800)
                check('background resume has no catch-up days', snapshot()['day'] == day)
                tap('resume')
            else:
                receipt['skipped'] = ['Physical/background lifecycle: headless Chrome acknowledged CDP freeze but emitted neither freeze nor visibilitychange; needs headed browser or physical device.']
            tap('auto')
            if args.full_campaign:
                tap('tab:chronicle')
                tap('reset')
                tap('confirm-reset')
                def upgrade_to(id, level):
                    for _ in range(800):
                        if snapshot()['buildings'][id] >= level:
                            return
                        if not upgrade(id):
                            days(1)
                    raise AssertionError(f'Full campaign cannot afford {id} level {level}')
                def train_to(id, count):
                    tap('tab:army')
                    for _ in range(800):
                        if snapshot()['army'][id] >= count:
                            return
                        if not tap(f'recruit:{id}', optional=True):
                            days(1)
                    raise AssertionError(f'Full campaign cannot recruit {id} to {count}')
                def ratio(site, region):
                    tap('tab:world')
                    if snapshot()['region'] != region:
                        tap(f'region:{region}')
                    tap(f'site:{site}')
                    # Read the player's actual forecast labels, not a private rule call.
                    label = page.evaluate("() => cc.director.getScene().getComponentsInChildren(cc.Label).map(l => l.string).find(s => s.startsWith('我军 ') && s.includes('守军'))")
                    import re
                    numbers = re.findall(r'[0-9][0-9,]*', label)
                    return int(numbers[0].replace(',', '')) / int(numbers[1].replace(',', ''))
                def ready_food():
                    for _ in range(800):
                        if any(b['id'] == 'attack' and b['enabled'] for b in snapshot()['buttons']):
                            return
                        days(1)
                    raise AssertionError('Full campaign cannot provision march')
                def civil_policy(region):
                    tap('tab:chronicle')
                    tap(f'policy:{region}')
                    tap('policy:civil')
                    tap('confirm-policy')
                suffixes = ['bandit', 'village', 'mine', 'raiders', 'pass', 'city', 'fort']
                upgrade_to('farm', 2)
                upgrade_to('lumber', 2)
                for suffix in suffixes:
                    site = f'r1-{suffix}'
                    for _ in range(100):
                        if ratio(site, 0) >= 1.25:
                            break
                        train_to('militia', snapshot()['army']['militia'] + 5)
                    ready_food()
                    check(f'full route conquer {site}', fight(site)['won'])
                civil_policy(0)
                for id, level in [('warehouse', 1), ('hall', 2), ('farm', 3), ('lumber', 3), ('quarry', 3), ('mine', 2), ('market', 2), ('homes', 2), ('archery', 1), ('warehouse', 2), ('hall', 3), ('warehouse', 3), ('hall', 4), ('farm', 4), ('mine', 3), ('market', 3), ('homes', 4), ('workshop', 4), ('archery', 2)]:
                    upgrade_to(id, level)
                for region in range(1, 6):
                    for suffix in suffixes:
                        site = f'r{region + 1}-' + ('capital' if region == 5 and suffix == 'fort' else suffix)
                        train_to('archer', 18)
                        train_to('siege', 15 + region * 14)
                        for _ in range(100):
                            if ratio(site, region) >= 1.18:
                                break
                            train_to('siege', snapshot()['army']['siege'] + 5)
                        ready_food()
                        result = fight(site)
                        check(f'full route conquer {site}', result['won'])
                        if suffix == 'city':
                            civil_policy(region)
                    shot(f'full-region-{region + 1}')
                    print(f'Full campaign: {len(snapshot()["owned"])}/42 sites, day {snapshot()["day"]}', flush=True)
                check('all 42 conquered through real touch', snapshot()['won'] and len(snapshot()['owned']) == 42 and snapshot()['battles'] == 42)
                check('victory freezes economy and does not pretend multiplayer', not next(b for b in snapshot()['buttons'] if b['id'] == 'next-day')['enabled'] and not snapshot()['multiplayerAvailable'])
                completed = snapshot()
                shot('full-unified-world')
                notice = '四十二地已统一，经济已冻结；请到档案页查看成果与出征配置。'
                check('victory notice directs players to implemented archives',
                      notice in completed['logs'][-1] and '尚未实现' not in completed['logs'][-1])
                tap('tab:chronicle'); tap('chronicle:logs')
                # The page breaks a long entry of the chronicle at a mark (atMarks, from 049): the guidance after unification
                # is two lines there, broken after its first clause. The sentence is compared without the page's line breaks.
                labels = page.evaluate(r"() => cc.director.getScene().getComponentsInChildren(cc.Label).filter(l=>l.node.activeInHierarchy).map(l=>l.string.replaceAll('\n', ''))")
                check('chronicle displays current completion guidance', any(notice in label for label in labels))
                shot('completion-guidance')
                tap('tab:home')
                tap('ledger')
                shot('full-unified-ledger')
                tap('close-ledger')
                page.reload()
                wait("s.phase === 'won'")
                check('full victory persists with frozen final inventory', snapshot()['resources'] == completed['resources'] and snapshot()['ledger'] == completed['ledger'] and snapshot()['army'] == completed['army'])
                check('final battle seals exactly one local archive', snapshot()['archiveCount'] == 1 and snapshot()['archives'][0]['verification'] == 'local-unverified')
                archive_before = snapshot()['archives'][0]
                check('archive summary matches actual final resources and troops', archive_before['resources'] == completed['resources'] and archive_before['army'] == completed['army'])
                tap('tab:archives')
                shot('archive-hall-completed')
                tap('archive-loadout')
                check('empty expedition cannot be saved ready', not snapshot()['assessment']['ready'] and not next(b for b in snapshot()['buttons'] if b['id'] == 'save-loadout')['enabled'])
                tap('loadout:siege:plus')
                check('troops require minimum march food', not snapshot()['assessment']['ready'])
                tap('loadout:resources')
                tap('loadout:food:plus')
                check('owned troops and food make valid expedition', snapshot()['assessment']['ready'])
                tap('save-loadout')
                archive_id = snapshot()['selectedArchiveId']
                saved_draft = snapshot()['savedLoadouts'][archive_id]
                shot('saved-expedition')
                # Deliberately exceed the transport budget through allowed draft edits.
                for _ in range(16):
                    tap('loadout:food:plus')
                check('overbudget draft visibly cannot be saved ready', not snapshot()['assessment']['ready'] and not next(b for b in snapshot()['buttons'] if b['id'] == 'save-loadout')['enabled'])
                shot('overbudget-expedition')
                check('draft edits never spend archive inventory', snapshot()['archives'][0] == archive_before)
                page.reload()
                wait("s.phase === 'won'")
                check('saved draft survives refresh; unsaved overbudget changes do not', snapshot()['savedLoadouts'][archive_id] == saved_draft and snapshot()['archiveCount'] == 1)
                tap('tab:archives')
                tap('archive-loadout')
                check('reopened saved draft is ready', snapshot()['assessment']['ready'])
                tap('save-loadout')
                check('repeat save does not duplicate archive or spend resources', snapshot()['archiveCount'] == 1 and snapshot()['archives'][0] == archive_before)
                tap('archive-summary')
                tap('archive-new-campaign')
                tap('confirm-reset')
                check('new route preserves old archive and expedition', snapshot()['day'] == 1 and not snapshot()['won'] and snapshot()['archiveCount'] == 1 and snapshot()['savedLoadouts'][archive_id] == saved_draft)
                check('new route has independent identity', snapshot()['activeCampaignId'] != archive_before['campaignId'])
                tap('tab:archives')
                shot('archive-preserved-after-new-campaign')
                receipt['completedCampaign'] = {key: completed[key] for key in ['day', 'resources', 'army', 'owned', 'battles', 'won']}
                # Import compatibility fixture copies the ACTUAL played final v2
                # campaign, without editing it or using it as a victory shortcut.
                current_raw = page.evaluate("localStorage.getItem('shanhe.profile.v1')")
                active_final = page.evaluate('(raw) => JSON.stringify(JSON.parse(raw).archives[0].finalState)', current_raw)
                migrated = browser.new_context(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True, service_workers='block', locale='zh-CN')
                migrated.route('**/*', route)
                migration_page = migrated.new_page()
                migration_page.on('pageerror', lambda e: receipt['runtimeErrors'].append(str(e)))
                migration_page.add_init_script("if(!sessionStorage.getItem('migration')) { localStorage.setItem('shanhe.campaign.v2', " + json.dumps(active_final) + "); sessionStorage.setItem('migration','1'); }")
                migration_page.goto(origin)
                migration_page.wait_for_function(PROBE, timeout=60000)
                migrated_state = migration_page.evaluate(PROBE)
                check('completed v2 import creates one durable archive without replaying rewards', migrated_state['archiveCount'] == 1 and migrated_state['resources'] == completed['resources'] and migrated_state['battles'] == 42)
                check('v2 import leaves original raw bytes unchanged', migration_page.evaluate("localStorage.getItem('shanhe.campaign.v2')") == active_final)
                migration_page.reload()
                migration_page.wait_for_function(PROBE, timeout=60000)
                check('v2 import refresh does not duplicate archive', migration_page.evaluate(PROBE)['archiveCount'] == 1)
                migrated.close()
            check('every captured screen had its label sizes read', all('shrunk' in entry for entry in receipt['text']) and len(receipt['text']) > 25)
            check('a notice that was showing when a screen was captured is gone from the labels read on it, and what it said is kept',
                  all('noticeWaitMs' in entry and entry['notice'].replace('\n', '') not in [text.replace('\n', '') for text, _ in entry['texts']]
                      for entry in receipt['text'] if 'notice' in entry))
            check('no text is shrunk by its box on any captured screen', all(not entry['shrunk'] for entry in receipt['text']))
            check('no wrapped text leaves one word alone on its last line, breaks an amount or starts a line with a closing mark on any captured screen', all(not entry.get('alone') and not entry.get('split') and not entry.get('marks') for entry in receipt['text']))
            check('every sentence the page breaks at a mark is drawn on the lines the page measured, each line but the last ending with a mark, on every captured screen',
                  all(not entry.get('elsewhere') for entry in receipt['text']))
            check('no runtime errors', not receipt['runtimeErrors'])
            check('no external requests', not receipt['offOrigin'])
            receipt['status'] = 'passed'
            receipt['final'] = snapshot()
        except Exception as error:
            receipt['error'] = str(error)
            shot('failure')
            receipt['lastSnapshot'] = snapshot()
            raise
        finally:
            (args.out / 'receipt.json').write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + '\n')
            browser.close()
    print(json.dumps({'status': receipt['status'], 'checks': len(receipt['checks']), 'out': str(args.out)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
