"""Static check for the browser drivers, standard library only.

A browser acceptance run takes about 25 minutes and Python only notices a missing helper
name when the flow reaches it. This reports every name a driver loads that is defined
nowhere in its file (imports, defs, parameters, assignments, comprehension targets or
builtins), and every call to a function of the same file that passes more positional
arguments than its definitions take (run 184 stopped on such a call), so an edit that
drops or misuses a helper fails here instead of minutes into a run.

From 047 the drivers read the lines the engine breaks a label into on every screen they capture and judge them
(wrapped_faults); that rule is run here on the lines it is known by, and a driver that keeps it must read
each of them as written. From 049 the local driver also reads the texts the page breaks at a mark (mark_faults),
the same way. From 050 each driver also reads an amount pushed off the word that measures it; the readback tool
(wrap-readback.py) is read for its names and calls like a driver; and what each tool's source must keep is asked
of the source (KEPT): no run shorter than a whole one would tell. From 051 the local driver waits a notice out before it takes
a picture and keeps what it said; the shell driver reads the web app manifest and every home-screen picture, which
make-icons.py makes from the tab icon (read for its names and calls like a driver, from its folder beside the template). From 052 the online driver and the reading of the input (room-input-probe.py, a driver of
its own) read where the two labels of the room-code input stand in its box and judge them (centred_faults); that rule is run
here on the readings it is known by. From 053 both read what is drawn in the input from a picture of it (ink_of) and judge it
(ink_faults), and read the input the engine itself shows over the canvas while the input has the focus and judge it against
the box (html_input_faults); the three are run here on the readings they are known by, among them the readings of the 052 export.
From 054 both read how wide and how high what is drawn is (ink_span_of) and judge a code typed in small letters against what is
shown after (capitals_faults), run here on the readings of 053; the rule of a wrapped text reads an amount off what follows, on the
lines the 053 build drew; the self-check says a driver that is not there in one line.
From 055 the readback tool hands the texts the page breaks by its clauses and the reminder of its band and of the panel of orders to
the page's own on the build, and asks itself first of them; the five lines it does that with, and its two findings of such a text, are kept in its source.
From 056 the readback tool hands the reason under the button of the server campaign to the page's own connectNote on the build and asks itself first
of it (the two lines it does that with are kept); and the three drivers that read labels read them before the picture and again after it, and take the
picture again where the two readings differ — the three lines each does that with are kept in its source.
From 057 the two drivers that read the room-code input read where the letters stand down of the highest ink and the line the
full stems of the letters end on, not of the smallest box around the ink (ink_rows_of), which the tail of a Q does not move;
nine pictures of letters made here — apart, a Q as Arial draws it last and first, six Q's, letters with an arm, letters made
of slopes alone, a tail as long as a letter, a Q at three pixels of the device, letters round as O —
are read by ink_of and ink_span_of as written, and the line each driver does it with is kept in its source; and a driver that parses
but does not compile is said so: the probe of the first trial of 057 stopped on a name said to be global after it was used.

Usage: python3 -I games/shanhe/test/driver-check.py [driver ...]
Exit status 1 when a driver has an undefined name, does not parse or does not compile.
"""
import ast
import builtins
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULTS = ('browser-smoke.py', 'online-smoke.py', 'window-smoke.py', 'room-input-probe.py', 'shell-smoke.py', 'wrap-readback.py',
            '../web-template/make-icons.py')


def defined_names(tree: ast.AST) -> set[str]:
    names = set(dir(builtins))
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            names.add(node.name)
        elif isinstance(node, ast.arg):
            names.add(node.arg)
        elif isinstance(node, ast.Import):
            names.update((alias.asname or alias.name).split('.')[0] for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            names.update(alias.asname or alias.name for alias in node.names)
        elif isinstance(node, ast.Name) and isinstance(node.ctx, (ast.Store, ast.Del)):
            names.add(node.id)
        elif isinstance(node, ast.ExceptHandler) and node.name:
            names.add(node.name)
        elif isinstance(node, (ast.Global, ast.Nonlocal)):
            names.update(node.names)
        elif isinstance(node, ast.comprehension):
            names.update(target.id for target in ast.walk(node.target) if isinstance(target, ast.Name))
    return names


def undefined_names(source: str) -> list[tuple[str, int]]:
    tree = ast.parse(source)
    names = defined_names(tree)
    return sorted({(node.id, node.lineno) for node in ast.walk(tree)
                   if isinstance(node, ast.Name) and isinstance(node.ctx, ast.Load) and node.id not in names})


def argument_count_faults(source: str) -> list[tuple[str, int, str]]:
    """Calls by bare name to a function of this file whose arguments fit none of its definitions."""
    tree = ast.parse(source)
    signatures: dict[str, list[tuple[int, bool, int]]] = {}
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            positional = len(node.args.posonlyargs) + len(node.args.args)
            signatures.setdefault(node.name, []).append((positional, node.args.vararg is not None, positional - len(node.args.defaults)))
    faults = []
    for node in ast.walk(tree):
        if not (isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id in signatures):
            continue
        if any(isinstance(argument, ast.Starred) for argument in node.args):
            continue  # a splat can stand for any number
        given, named = len(node.args), len(node.keywords)
        fits = any((variadic or positional >= given) and (any(keyword.arg is None for keyword in node.keywords) or given + named >= required)
                   for positional, variadic, required in signatures[node.func.id])
        if not fits:
            shapes = ', '.join(f'{positional} positional' + ('*' if variadic else '') for positional, variadic, _ in signatures[node.func.id])
            faults.append((f'{node.func.id}() is called with {given} positional argument(s); it takes {shapes}', node.lineno, node.func.id))
    return sorted(set(faults))


# The rule of a wrapped paragraph's lines (wrapped_faults of the drivers; pages.test.mjs, "no wrapped text leaves
# one character alone on its last line") on the lines it is known by: the reports, the note and the descriptions
# the 046 build showed, and the endings the page tests read. Each case is [what it shows, a reading as the drivers'
# TEXT_SIZES gives it (the label's string, its written size, its drawn size, the lines the engine keeps, the width
# of each line without its closing marks, as the page tests measure it in Noto Sans SC on 2026-12-05), what is
# found: [lone last lines, broken amounts, lines begun with a closing mark]].
LOOT = '缴获：粮食 100 · 木材 70 · 石料 40 · 铁锭 10 · 银两 65'
NOTE = '苍山重关：石铁采集更快；骑兵减弱20%，器械攻坚提高15%。'
CAPITAL = '玄京重防：银税征收更快，城防提高10%；须占全部42点。'
CUT = '缴获：粮食 150 · 木材 100 · 石料 25\n铁锭 12 · 银两 125'
BROKEN = '缴获：粮食 1,000 · 木材 2,000 · 石料 3,000 · 铁锭 4,000 · 银两 5,000'
DECIMAL = '一二三四五六1.5倍'
CIVIL = '民生：本州粮税收集速度+50%，其他采集+25%；青岚政策亦影响家园。不增加储量或仓容。'
SPENT = '木材来源不足：库存0、可采0，缺3750；石料来源不足：库存0、可采0，缺3000；铁锭来源不足：库存0、可采0，缺2000；银两来源不足：库存0、可采0，缺2500；\n未占领储备不计入，可回退检查点。'
lone = lambda text, line: [text[:40], line]
cut = lambda text, end, start: [text[:40], end[-12:], start[:12]]
mark = lambda text, line: [text[:40], line[:12]]
found = lambda alone=[], broken=[], marks=[]: [alone, broken, marks]
# From 050: the note of the home card with four resources short and a reason before them, as the 049 build drew it (the
# reading of 049, "home when the reserves are spent") — "缺" at the end of a line, the amount on the next —, and as the
# page lists it from 050, where nothing is found. The lines spell the label's string without its line breaks.
MERGED = ('需要议事厅4级。木材来源不足，库存0、可采0，缺3750。石料来源不足，库存0、可采0，缺3000。铁锭来源不足，库存0、可采0，缺2000。'
          '银两来源不足，库存0、可采0，缺2500。\n未占领储备不计入，可回退检查点。')
MERGED_LINES = ['需要议事厅4级。木材来源不足，库存0、可采0，缺3750。石料来源不', '足，库存0、可采0，缺3000。铁锭来源不足，库存0、可采0，缺',
                '2000。银两来源不足，库存0、可采0，缺2500。', '未占领储备不计入，可回退检查点。']
LISTED = '需要议事厅4级。\n来源不足：木材缺3750、石料缺3000；\n铁锭缺2000、银两缺2500；\n库存加可采仍不够；未占领储备不计入，可回退检查点。'
# From 063: the same note as the rules write it from 062, its amounts with their separator — as the page lists it, nothing is found —;
# and a sentence of the home card with an amount of five digits as the engine would fill it: pushed off “可采”, and cut at its separator.
GROUPED = LISTED.replace('缺3750', '缺3,750').replace('缺3000', '缺3,000').replace('缺2000', '缺2,000').replace('缺2500', '缺2,500')
GROUPED_LINE = '木材库存不足：需405，现有96，可采17,944；'
# From 054: an amount left at the end of a line and the word that follows it on the next — the engine takes a run of digits for one
# word and the character after it for another —, as the 053 build drew three texts (in the reading of the readback tool on that build,
# and on the pictures of 052) and as the page gives them from 054: the first tip of the battlefield help (six written in a digit, then
# in a word), the card of the identity (two characters more before the amount), the note of the 攻城车 (broken by the page after its
# mark). The width of each line without its closing marks, as the page measures it in Noto Sans SC on 2026-12-06.
TIP = '服务器成长完成42点后，到档案选择兵员和补给并保存。创建或加入6位码房间，双方准备开战。'
SIX = TIP.replace('加入6', '加入六')
CARD = '联机成长与本地练习分开：必须在服务器记录下完成42点，再用自己的远征档案参战。'
FIRST = CARD.replace('必须在服务器', '必须先在服务器')
CART = '需攻城工坊；无驻军日耗，占1军额，城防额外战力30。'
CUT_CART = CART.replace('日耗，占1', '日耗，\n占1')


RULE_CASES = [
    ['the report of run 275: the last amount alone on the second line',
     [LOOT, 23, 24, ['缴获：粮食 100 · 木材 70 · 石料 40 · 铁锭 10 · 银两', '65'], [592.39, 26.64]], found([lone(LOOT, '65')])],
    ['the same, with the space the engine keeps at the end of the first line',
     [LOOT, 23, 24, ['缴获：粮食 100 · 木材 70 · 石料 40 · 铁锭 10 · 银两 ', '65'], [597.77, 26.64]], found([lone(LOOT, '65')])],
    ['the region note of run 278: the last line “15%。” is one word, and under two em once its closing marks are gone',
     [NOTE, 20, 20, ['苍山重关：石铁采集更快；骑', '兵减弱20%，器械攻坚提高', '15%。'], [260, 240.62, 22.2]], found([lone(NOTE, '15%。')])],
    # From 054: “42” at the end of the second line and “点。” on the next is read too (an amount off what follows).
    ['the capital as it was to 045',
     [CAPITAL, 20, 20, ['玄京重防：银税征收更快，城', '防提高10%；须占全部42', '点。'], [260, 222.82, 20]],
     found([lone(CAPITAL, '点。')], [cut(CAPITAL, '防提高10%；须占全部42', '点。')])],
    ['two characters kept', ['一二三四五六七八九十乙', 20, 20, ['一二三四五六七八九', '十乙'], [180, 40]], found()],
    ['a number and its unit kept', ['一二三四五六七八九45人', 20, 20, ['一二三四五六七八九', '45人'], [180, 42.2]], found()],
    ['two words under two em', ['一二三四五六七八九第5', 20, 20, ['一二三四五六七八九', '第5'], [180, 31.1]], found([lone('一二三四五六七八九第5', '第5')])],
    ['an amount alone, however wide', ['一二三四五六七八九1,652', 20, 20, ['一二三四五六七八九', '1,652'], [180, 49.96]], found([lone('一二三四五六七八九1,652', '1,652')])],
    ['an amount of four digits and a full stop, two em and a fifth wide: the stop is not a word',
     ['一二三四五六七八九7048。', 20, 20, ['一二三四五六七八九', '7048。'], [180, 44.4]], found([lone('一二三四五六七八九7048。', '7048。')])],
    ['two lines of two paragraphs are not a wrapped paragraph',
     ['每队5名：粮食 45 · 木材 35\n铁锭 15 · 银两 25', 20, 21, ['每队5名：粮食 45 · 木材 35', '铁锭 15 · 银两 25'], [253.42, 162.32]], found()],
    ['the loot on two lines cut after a separator', [CUT, 23, 24, CUT.split('\n'), [408.19, 208.1]], found()],
    ['a second paragraph that wraps: its last line is read by itself',
     ['甲\n一二三四五六七八九十乙', 20, 20, ['甲', '一二三四五六七八九十', '乙'], [20, 200, 20]], found([lone('甲\n一二三四五六七八九十乙', '乙')])],
    ['an amount broken at its separator: broken, and its end alone',
     [BROKEN, 23, 24, ['缴获：粮食 1,000 · 木材 2,000 · 石料 3,000 · 铁锭 4,000 · 银两 5,', '000'], [731.02, 39.96]],
     found([lone(BROKEN, '000')], [cut(BROKEN, '缴获：粮食 1,000 · 木材 2,000 · 石料 3,000 · 铁锭 4,000 · 银两 5,', '000')])],
    ['a decimal broken at its dot: broken, and under two em',
     [DECIMAL, 20, 20, ['一二三四五六1.', '5倍'], [131.1, 31.1]], found([lone(DECIMAL, '5倍')], [cut(DECIMAL, '一二三四五六1.', '5倍')])],
    ['a number at the start of the second line after a space is not a broken amount',
     ['一二三四五六第3日 16队', 20, 20, ['一二三四五六第3日 ', ' 16队'], [175.58, 46.68]], found()],
    ['nor when the engine leaves the space out of the end of the first line',
     ['一二三四五六第3日 16队', 20, 20, ['一二三四五六第3日', '16队'], [171.1, 42.2]], found()],
    ['lines that spell something else are not read', [LOOT, 23, 24, ['别的文字', '65'], [96, 26.64]], found()],
    ['a line begun with a semicolon: the engine carries no “；” down',
     [CIVIL, 27, 28, ['民生：本州粮税收集速度+50%，其他采集+25%', '；青岚政策亦影响家园。不增加储量或仓容。'], [567.03, 532]],
     found(marks=[mark(CIVIL, '；青岚政策亦影响家园。不增加储量或仓容。')])],
    ['a line begun with a colon, and the hint of another paragraph after it',
     [SPENT, 22, 22, ['木材来源不足：库存0、可采0，缺3750；石料来源不足：库存0、可采', '0，缺3000；铁锭来源不足：库存0、可采0，缺2000；银两来源不足', '：库存0、可采0，缺2500；', '未占领储备不计入，可回退检查点。'], [679.47, 662.31, 271.26, 330]],
     # From 050 the amount pushed off “可采” on the second line is read too.
     found(broken=[cut(SPENT, '木材来源不足：库存0、可采0，缺3750；石料来源不足：库存0、可采', '0，缺3000；铁锭来源不足，库存0、可采0，缺2000；银两来源不足')],
           marks=[mark(SPENT, '：库存0、可采0，缺2500；')])],
    ['the message of the civil policy as 047 first worded it, read on the engine of the first 047 build',
     ['青岚州施行民生政策。民生：本州粮税收集+50%，其他采集+25%；青岚政策亦影响家园。不增加储量或仓容。', 23, 23, ['青岚州施行民生政策。民生：本州粮税收集+50%，其他采集+25%', '；青岚政策亦影响家园。不增加储量或仓容。'], [670.96, 437]],
     found(marks=[mark('青岚州施行民生政策。民生：本州粮税收集+50%，其他采集+25%；青岚政策亦影响家园。不增加储量或仓容。', '；青岚政策亦影响家园。不增加储量或仓容。')])],
    ['a line begun with a full stop is never drawn: the engine carries it down', ['一二三四五。六七八', 20, 20, ['一二三四', '五。六七八'], [80, 100]], found()],
    ['the note of four resources short as the 049 build drew it: an amount pushed off the word that measures it',
     [MERGED, 22, 22, MERGED_LINES, [679.47, 625.68, 452.1, 330]],
     found(broken=[cut(MERGED, '足，库存0、可采0，缺3000。铁锭来源不足，库存0、可采0，缺', '2000。银两来源不足，库存0、可采0，缺2500。')])],
    ['the same note as the page lists it from 050', [LISTED, 22, 22, LISTED.split('\n'), [144.21, 383.68, 273.68, 528]], found()],
    ['the same note as the rules write it from 062, its amounts with their separator, as the page lists it',
     [GROUPED, 22, 22, GROUPED.split('\n'), [144.21, 395.91, 285.91, 528]], found()],
    ['an amount with its separator pushed off “可采”', [GROUPED_LINE, 22, 22, ['木材库存不足：需405，现有96，可采', '17,944；'], [369.05, 89.17]],
     found(broken=[cut(GROUPED_LINE, '木材库存不足：需405，现有96，可采', '17,944；')])],
    ['an amount cut at its separator: broken (its end, 58.6 wide, is not under two em)', [GROUPED_LINE, 22, 22, ['木材库存不足：需405，现有96，可采17,', '944；'], [393.47, 58.63]],
     found(broken=[cut(GROUPED_LINE, '木材库存不足：需405，现有96，可采17,', '944；')])],
    # From 054: an amount off what follows.
    ['the first tip of the battlefield help as the 053 build drew it: “创建或加入6” / “位码房间，…”',
     [TIP, 38, 39, ['服务器成长完成42点后，到档案选', '择兵员和补给并保存。创建或加入6', '位码房间，双方准备开战。'], [589.29, 606.65, 429]],
     found(broken=[cut(TIP, '择兵员和补给并保存。创建或加入6', '位码房间，双方准备开战。')])],
    ['the same tip as the page words it from 054, “六位码”',
     [SIX, 38, 39, ['服务器成长完成42点后，到档案选', '择兵员和补给并保存。创建或加入', '六位码房间，双方准备开战。'], [589.29, 585, 468]], found()],
    ['the card of the identity as the 053 build drew it: “完成42” / “点，…”',
     [CARD, 26, 27, ['联机成长与本地练习分开：必须在服务器记录下完成42', '点，再用自己的远征档案参战。'], [650.97, 351]],
     found(broken=[cut(CARD, '联机成长与本地练习分开：必须在服务器记录下完成42', '点，再用自己的远征档案参战。')])],
    ['the same card as the page words it from 054: the amount begins the second line with its word',
     [FIRST, 26, 27, ['联机成长与本地练习分开：必须先在服务器记录下完成', '42点，再用自己的远征档案参战。'], [648, 380.97]], found()],
    ['the note of the 攻城车 as the 053 build drew it: “占1” / “军额，…”',
     [CART, 22, 22, ['需攻城工坊；无驻军日耗，占1', '军额，城防额外战力30。'], [298.21, 222.42]],
     found(broken=[cut(CART, '需攻城工坊；无驻军日耗，占1', '军额，城防额外战力30。')])],
    ['the same note as the page breaks it from 054, after its mark', [CUT_CART, 22, 22, CUT_CART.split('\n'), [242, 256.63]], found()],
    ['an amount with its word on the last line is whole', ['一二三四五六七八九6位码', 20, 20, ['一二三四五六七八九', '6位码'], [180, 51.1]], found()],
    ['a line ending with an amount and the next beginning with a separator is not read',
     ['一二三四五六78·粮食', 20, 20, ['一二三四五六78', '·粮食'], [142.2, 60]], found()],
]


# The rule of the texts the page breaks at a mark (mark_faults of the local driver; pages.test.mjs, "a sentence the
# rules write is broken after its mark") on the lines it is known by: the two reports of the 048 campaign run and the
# index line as the 048 build drew them; the same as the page draws them; an entry of the military policy left to the
# engine behind a day of four digits and behind one of five; a line the page measured that the engine wrapped all the
# same; a text of another kind. Each case is [what it shows, a reading as TEXT_SIZES gives it (the label's string, its
# written size, its drawn size, the lines the engine keeps, the width of each line without its closing marks, as the
# page tests measure it in Noto Sans SC on 2026-12-05), what is found: [the text's first forty characters, the line
# that does not end with a mark (its last twelve characters), or what was counted]].
WON = '攻克玄京城，战力7128对5766，损失10。战利品已入库，溢出不保留；请安抚属地。'
LOST = '未能攻克岚口关，战力110对119，损失5。未获得战利品，可休养征兵后再战。'
MILITARY = '第{}日 · 青岚州施行军备政策。军备：全军基础战力+4%，六州最多24%；不发放物资，不增加军额或仓容。'
INDEX = '第 {} / {} 份 · 第162日统一 · 基础战力 5497'
NOW = WON.replace('。战利品', '。\n战利品')
ONE_LINE = INDEX.format(1, 1) + ' · 上限为调试参数，非正式匹配标准'
TWO_LINES = INDEX.format(10, 10) + '\n上限为调试参数，非正式匹配标准'
unmarked = lambda text, line: [text[:40], line[-12:]]
MARK_CASES = [
    ['the won report of run 301 as the 048 build drew it: “已入” / “库”',
     [WON, 25, 25, ['攻克玄京城，战力7128对5766，损失10。战利品已入', '库，溢出不保留；请安抚属地。'], [588.75, 325]], [unmarked(WON, '攻克玄京城，战力7128对5766，损失10。战利品已入')]],
    ['the lost report of run 301 as the 048 build drew it: “战利” / “品”',
     [LOST, 25, 25, ['未能攻克岚口关，战力110对119，损失5。未获得战利', '品，可休养征兵后再战。'], [597.13, 250]], [unmarked(LOST, '未能攻克岚口关，战力110对119，损失5。未获得战利')]],
    ['the won report as the page breaks it', [NOW, 25, 25, ['攻克玄京城，战力7128对5766，损失10。', '战利品已入库，溢出不保留；请安抚属地。'], [438.75, 450]], []],
    ['a line the page measured that the engine wrapped all the same',
     [NOW, 25, 25, ['攻克玄京城，战力7128对5766，', '损失10。', '战利品已入库，溢出不保留；请安抚属地。'], [336, 77.75, 450]], [[NOW[:40], '3 lines for the 2 the page measured']]],
    ['an entry of the military policy left to the engine behind a day of four digits',
     [MILITARY.format(1000), 24, 24, ['第1000日 · 青岚州施行军备政策。军备：全军基础战力+4%，', '六州最多24%；不发放物资，不增加军额或仓容。'], [618.67, 504.74]], []],
    ['the same behind a day of five digits, as the 048 build drew it: “+4” / “%”',
     [MILITARY.format(12345), 24, 24, ['第12345日 · 青岚州施行军备政策。军备：全军基础战力+4', '%，六州最多24%；不发放物资，不增加军额或仓容。'], [631.99, 550.85]],
     [unmarked(MILITARY.format(12345), '第12345日 · 青岚州施行军备政策。军备：全军基础战力+4')]],
    ['the index line as the 048 build drew it: one line', [ONE_LINE, 19, 19, [ONE_LINE], [681.17]], [[ONE_LINE[:40], '1 lines: ' + ONE_LINE[-40:]]]],
    ['the index line with the sentence of the limits wrapping on its own',
     [TWO_LINES, 19, 19, [INDEX.format(10, 10), '上限为调试参数，非正式', '匹配标准'], [389.75, 200]],
     [[TWO_LINES[:40], '3 lines: ' + ' / '.join([INDEX.format(10, 10), '上限为调试参数，非正式', '匹配标准'])[-40:]]]],
    ['the index line as the page draws it', [TWO_LINES, 19, 19, TWO_LINES.split('\n'), [389.75, 285]], []],
    ['a text of another kind is not read', [LOOT, 23, 24, ['缴获：粮食 100 · 木材 70 · 石料 40 · 铁锭 10 · 银两', '65'], [592.39, 26.64]], []],
]


def mark_faults_of(source: str) -> list[str]:
    """mark_faults of a driver on MARK_CASES; nothing where it reads each as written, or keeps no such rule."""
    tree = ast.parse(source)
    kept = [node for node in tree.body if (isinstance(node, ast.FunctionDef) and node.name == 'mark_faults')
            or (isinstance(node, ast.Assign) and any(isinstance(target, ast.Name) and target.id in ('AT_MARKS', 'MARK_AT_END', 'LIMITS') for target in node.targets))]
    if not kept:
        return []
    space = {'re': re}
    exec(compile(ast.Module(body=kept, type_ignores=[]), '<marks>', 'exec'), space)
    if 'mark_faults' not in space:
        return []  # as above
    faults = []
    for what, reading, expected in MARK_CASES:
        read = list(space['mark_faults']([reading]))
        if read != expected:
            faults.append(f'mark_faults reads "{what}" as {read}, not as {expected}')
    return faults


def rule_faults(source: str) -> list[str]:
    """wrapped_faults of a driver on RULE_CASES; nothing where it reads each as written, or keeps no such rule."""
    tree = ast.parse(source)
    kept = [node for node in tree.body if (isinstance(node, ast.FunctionDef) and node.name == 'wrapped_faults')
            or (isinstance(node, ast.Assign) and any(isinstance(target, ast.Name) and target.id in ('CLOSING', 'WORD', 'LINE_START') for target in node.targets))]
    if not kept:
        return []
    space = {'re': re}
    exec(compile(ast.Module(body=kept, type_ignores=[]), '<rule>', 'exec'), space)
    if 'wrapped_faults' not in space:
        return []  # from 050 the readback tool is read here too: it keeps the marks of the rule, not the rule
    faults = []
    for what, reading, expected in RULE_CASES:
        read = list(space['wrapped_faults']([reading]))
        if read != expected:
            faults.append(f'wrapped_faults reads "{what}" as {read}, not as {expected}')
    return faults


# The rule of the labels of the room-code input (centred_faults of the online driver and of room-input-probe.py) on the
# readings it is known by: the label's name, what it shows, whether it is shown, and the centre of its box from the centre
# of the input in design units (x right, y up); the scale is a design unit in CSS pixels at 360 wide, where the 051 export
# was read by room-input-probe.py on 2026-12-06. Each case is [what it shows, the labels as read, the scale, what is found].
SCALE = 0.3791
code = lambda name, text, shown, off: {'name': name, 'text': text, 'active': shown, 'off': off}
kept = [code('Value', 'UOVCRU', True, [1, 0]), code('Placeholder', '点击输入6位房间码', False, [1, 0])]
CENTRE_CASES = [
    ['as the page keeps them from 052: the box of the input, which the engine sets 2 to the right of one 2 narrower', kept, SCALE, []],
    ['the code as the 051 export left it, read by the probe: the size of its text at the top-left corner of the input',
     [code('Value', 'UOVCRU', True, [-279.94, 34.8]), kept[1]], SCALE,
     [['Value', 'UOVCRU', round(-279.94 * SCALE, 2), round(34.8 * SCALE, 2)]]],
    ['the placeholder as the 051 export left it, read by the probe',
     [code('Value', '', False, [1, 0]), code('Placeholder', '点击输入6位房间码', True, [-228.51, 34.8])], SCALE,
     [['Placeholder', '点击输入6位房间码', round(-228.51 * SCALE, 2), round(34.8 * SCALE, 2)]]],
    ['one design unit and a half off: under one CSS pixel at 360 wide', [code('Value', 'UOVCRU', True, [1.5, 0])], SCALE, []],
    ['two CSS pixels off is found', [code('Value', 'UOVCRU', True, [5.3, 0])], SCALE, [['Value', 'UOVCRU', round(5.3 * SCALE, 2), 0.0]]],
    ['off upwards, at 390 wide', [code('Value', 'UOVCRU', True, [0, -12])], 0.5, [['Value', 'UOVCRU', 0.0, -6.0]]],
    ['a label that is not shown is not read, wherever it stands', [code('Value', 'UOVCRU', False, [-279.94, 34.8])], SCALE, []],
    ['nothing read', None, SCALE, []],
]


def centre_faults_of(source: str) -> list[str]:
    """centred_faults of a driver on CENTRE_CASES; nothing where it reads each as written, or keeps no such rule."""
    tree = ast.parse(source)
    kept = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'centred_faults']
    if not kept:
        return []
    space = {}
    exec(compile(ast.Module(body=kept, type_ignores=[]), '<centre>', 'exec'), space)
    faults = []
    for what, reading, scale, expected in CENTRE_CASES:
        read = list(space['centred_faults'](reading, scale))
        if read != expected:
            faults.append(f'centred_faults reads "{what}" as {read}, not as {expected}')
    return faults


# From 053. What is drawn in the room-code input, judged (ink_faults): `centre` is what ink_of read — x and y from the middle
# of the input, in CSS pixels — or None when nothing was; the second saying says whether anything should be drawn; then what is
# found. The first seven are ink_of on the pictures of the 052 export that its evidence keeps (ink/readings/<run>/*.png): where the
# labels' boxes were read centred, the code typed stood 16 CSS pixels above the middle at 360x640, 23 at 1280x900 and 19 at 360x800
# at 3; while a code was typed nothing was drawn in the box, the engine's own input lying elsewhere.
INK_CASES = [
    ['the placeholder of the empty input, 360x640', [0.5, -0.02], True, []],
    ['the code in the middle, as the 052 export drew it with its label set to the middle by hand (360x800 at 3)', [0.33, 0.04], True, []],
    ['the code the engine shows while the input has the focus, its input righted by hand on the 052 export (1280x900)', [2.0, 0.31], True, []],
    ['the code at the top as the 052 export drew it, 360x640: 16 CSS pixels above the middle', [0.5, -16.02], True, [[0.5, -16.02]]],
    ['the code at the top as the 052 export drew it, 1280x900', [0.5, -23.19], True, [[0.5, -23.19]]],
    ['the code at the top as the 052 export drew it, 360x800 at 3', [0.33, -19.46], True, [[0.33, -19.46]]],
    ['nothing drawn in the box while a code is typed, as the 052 export left it at 1280x900', None, True, ['nothing is drawn in the input']],
    ['nothing drawn, nothing to be drawn: no placeholder is shown while a code is typed', None, False, []],
    ['two CSS pixels either way is not found', [2, -2], True, []],
    ['three CSS pixels off is found, either way', [-3, 0.25], True, [[-3, 0.25]]],
]


def picture(width, height, paper=(255, 250, 240), blocks=()):
    """The pixels of a picture of the input for the cases of ink_of: the paper, and blocks of another tone (x, y, w, h in pixels)."""
    rows = [[paper] * width for _ in range(height)]
    for x, y, w, h, tone in blocks:
        for row in range(y, y + h):
            for column in range(x, x + w):
                rows[row][column] = tone
    return [tone for row in rows for tone in row]


# ink_of on pictures made here: the paper of the input (fffaf0), the colour of the code (263c35) and that of the placeholder
# (697568), the shade of the border of the input (f1ebdd), at one and at three pixels of the device to a CSS pixel.
INK_OF_CASES = [
    ['the paper alone: nothing is drawn', picture(100, 40), 100, [0, 0, 100, 40], 1, 3, None],
    ['the border of the input, a shade a little darker than the paper, is not ink', picture(100, 40, blocks=[(0, 0, 100, 1, (241, 235, 221)), (0, 39, 100, 1, (241, 235, 221)), (0, 0, 1, 40, (241, 235, 221)), (99, 0, 1, 40, (241, 235, 221))]),
     100, [0, 0, 100, 40], 1, 3, None],
    ['a line of the colour of the code in the middle', picture(100, 40, blocks=[(40, 15, 20, 10, (38, 60, 53))]), 100, [0, 0, 100, 40], 1, 3, [0.0, 0.0]],
    ['the same at the top, as the 052 export drew the code typed', picture(100, 40, blocks=[(40, 4, 20, 10, (38, 60, 53))]), 100, [0, 0, 100, 40], 1, 3, [0.0, -11.0]],
    ['on the left, as the 051 export drew it', picture(100, 40, blocks=[(4, 15, 20, 10, (38, 60, 53))]), 100, [0, 0, 100, 40], 1, 3, [-36.0, 0.0]],
    ['the colour of the placeholder is ink too', picture(100, 40, blocks=[(40, 15, 20, 10, (105, 117, 104))]), 100, [0, 0, 100, 40], 1, 3, [0.0, 0.0]],
    ['a fifth darker than the paper is ink; a shade between it and the paper is not',
     picture(100, 40, blocks=[(10, 15, 10, 10, (205, 200, 190)), (70, 15, 10, 10, (205, 205, 195))]), 100, [0, 0, 100, 40], 1, 3, [-35.0, 0.0]],
    ['three pixels of the device to a CSS pixel: read in CSS pixels all the same', picture(300, 120, blocks=[(120, 45, 60, 30, (38, 60, 53))]), 300, [0, 0, 100, 40], 3, 3, [0.0, 0.0]],
    ['at three, at the top', picture(300, 120, blocks=[(120, 12, 60, 30, (38, 60, 53))]), 300, [0, 0, 100, 40], 3, 3, [0.0, -11.0]],
    ['the picture of the input set in a larger picture: read from the input, not from the picture', picture(120, 60, paper=(221, 221, 210), blocks=[(10, 10, 100, 40, (255, 250, 240)), (50, 25, 20, 10, (38, 60, 53))]), 120, [10, 10, 100, 40], 1, 3, [0.0, 0.0]],
]
INK_OF_CASES.append(['ink within the three CSS pixels of the edge of the input is not read',
                     picture(100, 40, blocks=[(0, 10, 2, 20, (38, 60, 53))]), 100, [0, 0, 100, 40], 1, 3, None])


# From 057. Letters made here for the line the letters stand on (ink_rows_of): six letters 8 by 13 pixels, 4 columns apart, from row
# 14 to row 26, in the middle of an input 41 high, and what else is said of each. The smallest box around the ink, read until 056,
# took in what one letter had below the line: the tail of a Q, three of the sixteen rows of the letter, drew the middle 1.5 CSS
# pixels down and the code 16 high — 2.1 down in the run 477 of 056, past INK_OFF —, and a tail as long as a letter 6.5 down.
# The reading of 057 takes the lowest row a full stem ends on: of a line of Q's and of a line of letters round as O it reads a
# CSS pixel high, for the sides of a round letter end two rows above its foot; of letters apart, of letters with an arm, of
# letters made of slopes alone (where no column is a full stem and the lowest ink is taken) and of a tail hanging from the foot
# of a letter it reads what is written here.
CODE = (38, 60, 53)
ARIAL_Q = ('...#####...', '..#######..', '.##.....##.', '###.....###', *['##.......##'] * 5, '.##.....###', '.##.....##.',
           '..#######..', '...#####...', '.....##....', '.....###...', '......#####')  # as the export of the trial of 057 drew it (the probe 493)
ARIAL_O = ARIAL_Q[:13]  # the same letter without its tail


def drawn(shape, x, y, scale=1):
    """A letter drawn as rows of # and ., as the blocks of a picture, its corner at (x, y) and every pixel `scale` by `scale`."""
    return [(x + scale * run.start(), y + scale * row, scale * len(run.group()), scale, CODE)
            for row, line in enumerate(shape) for run in re.finditer(r'#+', line)]


letters = lambda *others: [(16 + 12 * at, 14, 8, 13, CODE) for at in range(6)] + list(others)
INK_OF_CASES += [
    ['six letters apart', picture(100, 41, blocks=letters()), 100, [0, 0, 100, 41], 1, 3, [0.0, 0.0]],
    ['a Q as Arial draws it, last of six letters: its tail below the line is not of the line',
     picture(100, 41, blocks=letters()[:5] + drawn(ARIAL_Q, 76, 14)), 100, [0, 0, 100, 41], 1, 3, [1.5, 0.0]],
    ['a Q as Arial draws it, first of six letters',
     picture(100, 41, blocks=drawn(ARIAL_Q, 16, 14) + [(28 + 12 * at, 14, 8, 13, CODE) for at in range(5)]), 100, [0, 0, 100, 41], 1, 3, [0.0, 0.0]],
    ["six Q's as Arial draws them, apart: their sides end two rows above their feet, and the line is read a pixel high",
     picture(100, 41, blocks=[block for at in range(6) for block in drawn(ARIAL_Q, 16 + 12 * at, 14)]), 100, [0, 0, 100, 41], 1, 3, [1.5, -1.0]],
    ['six letters with an arm, as T is drawn: most of their columns end on the arm; the stem is the full stem',
     picture(100, 41, blocks=[block for at in range(6) for block in ((16 + 12 * at, 14, 8, 2, CODE), (19 + 12 * at, 16, 2, 11, CODE))]),
     100, [0, 0, 100, 41], 1, 3, [0.0, 0.0]],
    ['six letters made of slopes alone, as X is drawn: no column is a full stem, and the lowest ink is taken',
     picture(100, 41, blocks=[(16 + 12 * at + step, row, 1, 1, CODE) for at in range(6) for step in range(8) for row in (14 + step, 26 - step)]),
     100, [0, 0, 100, 41], 1, 3, [0.0, 0.0]],
    ['a tail as long as a letter hanging from the foot of the last letter: no capital has one; a run that begins below the first quarter of the rows is no full stem',
     picture(100, 45, blocks=[(16 + 12 * at, 16, 8, 13, CODE) for at in range(6)] + [(84, 29, 2, 13, CODE)]), 100, [0, 0, 100, 45], 1, 3, [1.0, 0.0]],
    ['a Q as Arial draws it, last of six letters, at three pixels of the device to a CSS pixel',
     picture(300, 123, blocks=[(48 + 36 * at, 42, 24, 39, CODE) for at in range(5)] + drawn(ARIAL_Q, 228, 42, 3)), 300, [0, 0, 100, 41], 3, 3, [1.5, 0.0]],
    ["six letters round at the top and at the foot, as O is drawn, apart: read a pixel high, as the Q's are",
     picture(100, 41, blocks=[block for at in range(6) for block in drawn(ARIAL_O, 16 + 12 * at, 14)]), 100, [0, 0, 100, 41], 1, 3, [1.5, -1.0]],
]
# From 054. The same pictures by ink_span_of: across, the smallest box around the ink; down, from 057, from the highest ink to the
# line the full stems end on; [width, height] in CSS pixels; None where ink_of reads nothing. Asked with ink_of, that the two read one
# definition of the ink (ink_pixels_of): one reading nothing where the other reads ink is found, and the other way about.
INK_SPANS = [None, None, [20.0, 10.0], [20.0, 10.0], [20.0, 10.0], [20.0, 10.0], [10.0, 10.0], [20.0, 10.0], [20.0, 10.0], [20.0, 10.0], None]
INK_SPANS += [[68.0, 13.0], [71.0, 13.0], [68.0, 13.0], [71.0, 11.0], [68.0, 13.0], [68.0, 13.0], [70.0, 13.0], [71.0, 13.0], [71.0, 11.0]]


def ink_faults_of(source: str) -> list[str]:
    """ink_faults and ink_of of a driver on INK_CASES and INK_OF_CASES, and from 054 ink_span_of on the same pictures; nothing where
    it keeps neither."""
    tree = ast.parse(source)
    kept = [node for node in tree.body if (isinstance(node, ast.FunctionDef) and node.name in ('ink_faults', 'ink_of', 'ink_pixels_of', 'ink_span_of', 'ink_rows_of'))
            or (isinstance(node, ast.Assign) and any(isinstance(target, ast.Name) and target.id == 'INK_OFF' for target in node.targets))]
    if not kept:
        return []
    space = {}
    exec(compile(ast.Module(body=kept, type_ignores=[]), '<ink>', 'exec'), space)
    if 'ink_faults' not in space or 'ink_of' not in space:
        return []  # both or nothing: a driver that keeps one of them is asked of it by its source
    faults = []
    for what, centre, drawn, expected in INK_CASES:
        read = list(space['ink_faults'](centre, drawn))
        if read != expected:
            faults.append(f'ink_faults reads "{what}" as {read}, not as {expected}')
    for what, pixels, width, box, ratio, inset, expected in INK_OF_CASES:
        read = space['ink_of'](pixels, width, box, ratio, inset)
        if read != expected:
            faults.append(f'ink_of reads "{what}" as {read}, not as {expected}')
    # From 054: the same pictures by ink_span_of, where the driver keeps it.
    if 'ink_span_of' in space:
        if len(INK_OF_CASES) != len(INK_SPANS):
            return ['INK_SPANS has not a reading for each picture of INK_OF_CASES']
        for (what, pixels, width, box, ratio, inset, _), span in zip(INK_OF_CASES, INK_SPANS):
            read = space['ink_span_of'](pixels, width, box, ratio, inset)
            if read != span:
                faults.append(f'ink_span_of reads "{what}" as {read}, not as {span}')
    return faults


# From 053. The input the engine itself shows over the canvas while the room-code input has the focus, against the box of the input
# on the window, both in CSS pixels; then what is found. The first four are the readings of the 052 export
# (evidence/online/players-eye-052/ink/ink-readings.json): the boxes are the input at its place (44, 850, 692 by 120) at each window.
BOX_1280, BOX_360, BOX_PHONE = [455.46, 453.2, 368.96, 63.98], [48.68, 322.28, 262.37, 45.5], [20.31, 402.73, 319.38, 55.38]
shown = lambda rect, scroll=(0, 0): {'shown': True, 'rect': list(rect), 'scroll': list(scroll)}
HTML_CASES = [
    ['as the engine left it at 1280x900: 184 to the right and 394 above the box', shown([639.52, 59.2, 368.96, 63.98]), BOX_1280, [[184.06, -394.0]]],
    ['as the engine left it at 360x640: outside the window, which was scrolled 195 to it', shown([97.82, -201.73, 262.37, 45.5], (195, 0)), BOX_360,
     [[49.14, -524.01], ['scrolled', [195, 0]]]],
    ['as the engine left it at 360x800 at 3: outside the window, scrolled 192 to it', shown([40.31, -51.73, 319.38, 55.38], (192, 0)), BOX_PHONE,
     [[20.0, -454.46], ['scrolled', [192, 0]]]],
    ['righted by hand on the 052 export at 360x640: on the box but for the engine\'s 2 CSS pixels on the left', shown([50.68, 322.28, 262.37, 45.5]), BOX_360,
     [[2.0, 0.0]]],
    ['as the page places it from 053: one design unit to the right, under a CSS pixel and a half', shown([49.07, 322.28, 262.37, 45.5]), BOX_360, []],
    ['at 1280x900 from 053', shown([455.99, 453.2, 368.96, 63.98]), BOX_1280, []],
    ['no input of the engine shown while the room-code input has the focus', {'shown': False}, BOX_360, ['the engine shows no input of its own over the room-code input']],
    ['nothing read', None, BOX_360, ['the engine shows no input of its own over the room-code input']],
    ['two CSS pixels below the top of the box is found', shown([49.07, 324.3, 262.37, 45.5]), BOX_360, [[0.39, 2.02]]],
    ['a size more than a CSS pixel from the box\'s is found', shown([49.07, 322.28, 260.0, 45.5]), BOX_360, [[-2.37, 0.0]]],
    ['scrolled though it lies on the box', shown([49.07, 322.28, 262.37, 45.5], (0, 12)), BOX_360, [['scrolled', [0, 12]]]],
]


def html_faults_of(source: str) -> list[str]:
    """html_input_faults of a driver on HTML_CASES; nothing where it keeps no such rule."""
    tree = ast.parse(source)
    kept = [node for node in tree.body if isinstance(node, ast.FunctionDef) and node.name == 'html_input_faults']
    if not kept:
        return []
    space = {}
    exec(compile(ast.Module(body=kept, type_ignores=[]), '<html>', 'exec'), space)
    faults = []
    for what, element, box, expected in HTML_CASES:
        read = list(space['html_input_faults'](element, box))
        if read != expected:
            faults.append(f'html_input_faults reads "{what}" as {read}, not as {expected}')
    return faults


# From 054. A code typed in small letters, judged (capitals_faults): what ink_span_of read while it was typed and after — the width
# and the height of what is drawn, in CSS pixels —, and the text-transform of the input the engine shows meanwhile, as the browser
# computes it; then what is found. The first two are the readings of the online driver on the 053 build (runs 406 and 407,
# input-alone-*.png): the code typed in small letters was shown in small letters while it was typed, 7.01 CSS pixels narrower at
# 360x640 and 9.03 at 1280x900, and in capitals after. The next three are the readings of the probe on the same build, which typed
# capitals: they say how far the engine's input and the page's label stand apart when both show the same letters — a CSS pixel in
# width at 1280x900, one in height at 360x640, a third at 360x800 at 3 —, and that the input was not set to capitals there.
SMALL, LARGE = 'none', 'uppercase'
DRAWN_AS_TYPED = "the engine's input draws what is typed"
CAPITAL_CASES = [
    ['the code typed in small letters on the 053 build at 360x640: 41.06 CSS pixels wide while it was typed, 48.07 after; the input not set to capitals',
     [41.06, 10.01], [48.07, 10.01], SMALL, [DRAWN_AS_TYPED]],
    ['the same at 1280x900: 55.14 wide and 14.04 high while it was typed, 64.17 and 13.03 after',
     [55.14, 14.04], [64.17, 13.03], SMALL, [DRAWN_AS_TYPED]],
    ['capitals typed on the 053 build at 360x640, read by the probe: the input was not set to capitals',
     [47.07, 9.01], [47.07, 10.01], SMALL, [DRAWN_AS_TYPED]],
    ['the same at 1280x900', [66.17, 13.03], [65.17, 13.03], SMALL, [DRAWN_AS_TYPED]],
    ['the same at 360x800 at 3', [56.73, 11.35], [56.73, 11.68], SMALL, [DRAWN_AS_TYPED]],
    ['the reading of the probe at 360x640 with the input set to capitals, as the page sets it from 054: nothing found',
     [47.07, 9.01], [47.07, 10.01], LARGE, []],
    ['at 1280x900: a CSS pixel wider while it is typed is not found', [66.17, 13.03], [65.17, 13.03], LARGE, []],
    ['at 360x800 at 3', [56.73, 11.35], [56.73, 11.68], LARGE, []],
    ['the input set to capitals and the small letters drawn all the same, 360x640: seven CSS pixels narrower',
     [41.06, 10.01], [48.07, 10.01], LARGE, [[-7.01, 0.0]]],
    ['the same at 1280x900', [55.14, 14.04], [64.17, 13.03], LARGE, [[-9.03, 1.01]]],
    ['three CSS pixels higher while it is typed is found', [47.07, 13.01], [47.07, 10.01], LARGE, [[0.0, 3.0]]],
    ['two CSS pixels either way is not found', [45.07, 8.01], [47.07, 10.01], LARGE, []],
    ['nothing drawn while a code is typed', None, [47.07, 10.01], LARGE, ['nothing is drawn in the input while a code is typed']],
    ['nothing drawn after', [47.07, 9.01], None, LARGE, ['nothing is drawn in the input after']],
    ['the text-transform of the input not read', [47.07, 9.01], [47.07, 10.01], None, [DRAWN_AS_TYPED]],
]




def capitals_faults_of(source: str) -> list[str]:
    """capitals_faults of a driver on CAPITAL_CASES; nothing where it keeps no such rule."""
    tree = ast.parse(source)
    kept = [node for node in tree.body if (isinstance(node, ast.FunctionDef) and node.name == 'capitals_faults')
            or (isinstance(node, ast.Assign) and any(isinstance(target, ast.Name) and target.id == 'CAPITAL_OFF' for target in node.targets))]
    if not kept:
        return []
    space = {}
    exec(compile(ast.Module(body=kept, type_ignores=[]), '<capitals>', 'exec'), space)
    faults = []
    for what, shown, typed, transform, expected in CAPITAL_CASES:
        read = list(space['capitals_faults'](shown, typed, transform))
        if read != expected:
            faults.append(f'capitals_faults reads "{what}" as {read}, not as {expected}')
    return faults


# From 050, asked of the source of each tool, as no run shorter than a whole one tells: the entry of a screen keeps
# what the page gave each label and the size the engine drew it at (the three drivers that read labels; until 049 two
# versions could be compared label by label only by their pictures); the page of the tab icon is of the server's own
# origin and its image is decoded before the picture is taken (the shell driver: a page written without an origin has
# its image stopped by the browser on the game server, and the picture was an empty frame); the readback tool asks
# itself first and keeps the rule of an amount pushed off its measure. From 051, asked the same way: the local driver waits a
# notice out before a picture and keeps what it said; the shell driver fetches the web app manifest and decodes every home-screen
# picture before it reads it.
AMOUNT_FOLLOWS = ("elif re.search(r'\\d$', lines[index]) and re.match(r'[一-鿿]', lines[index + 1]):", 'the driver keeps no rule of an amount off what follows')
KEPT = {
    # From 054: the three drivers that keep the rule of a wrapped text keep the rule of an amount off what follows.
    'browser-smoke.py': [AMOUNT_FOLLOWS,
                        ("'texts': [[s[0], s[2]] for s in sizes]", 'the entry of a screen does not keep what each label says and the size it was drawn at'),
                        ("on.wait_for_function(f'() => {{const s = ({PROBE})(); return !!s && !s.toast;}}', timeout=20000)",
                         'a notice still showing is not waited out before the picture is taken'),
                        ("entry['notice'] = notice", 'what the notice said is not kept in the entry of its screen'),
                        ("!s.saveError && !s.auto && s.phase !== \"battle\" ? s.toast : null",
                         'a notice is waited for in a battle or with auto on, where the page changes while the driver waits'),
                        ("if notice and any(s[0].replace('\\n', '') == notice.replace('\\n', '') for s in sizes):",
                         'a notice still drawn when the labels of its screen are read is not refused'),
                        ("'noticeWaitMs' in entry and entry['notice'].replace('\\n', '') not in [text.replace('\\n', '') for text, _ in entry['texts']]",
                         'the run does not end with every screen that had a notice read without it'),
                        # From 056: the labels are read before the picture, and the picture is taken again where they changed across it.
                        ('first, _ = read_label_sizes(on)', 'the labels are not read before the picture: the picture can be of another moment than the receipt'),
                        ('if sizes == first:', 'the picture is not taken again where the labels changed across it'),
                        ("entry['retaken'] = taken", 'a screen taken again is not said in the receipt of it')],
    'window-smoke.py': [("'texts': [[s[0], s[2]] for s in sizes]", 'the entry of a screen does not keep what each label says and the size it was drawn at'),
                        # From 054: the exit status of the run, and the rule of an amount off what follows.
                        ("raise SystemExit(0 if receipt['status'] == 'passed' else 1)", 'a run that failed leaves the exit status 0'),
                        AMOUNT_FOLLOWS,
                        # From 056: the labels are read before the picture, and the picture is taken again where they changed across it.
                        ('first, _ = read_label_sizes(page)', 'the labels are not read before the picture: the picture can be of another moment than the receipt'),
                        ('if sizes == first:', 'the picture is not taken again where the labels changed across it'),
                        ("entry['retaken'] = taken", 'a screen taken again is not said in the receipt of it')],
    # From 052: the labels of the room-code input are read for where they stand, and that is asked of the run; the reading of the
    # probe is judged by the same rule.
    'online-smoke.py': [("'texts':[[s[0],s[2]] for s in sizes]", 'the entry of a screen does not keep what each label says and the size it was drawn at'),
                        ("off:[l.node.position.x-t.anchorX*t.width+t.width/2,l.node.position.y-t.anchorY*t.height+t.height/2]",
                         'the labels of the room-code input are not read for where they stand'),
                        ("check('room input labels stand centred in its box ('+stage+')',not faults)",
                         'where the labels of the room-code input stand is not asked'),
                        # From 053: what is drawn in the input is read from a picture of it and asked, three times; the input the engine shows
                        # over the canvas while the input has the focus is read against the box and asked; the snapshot is asked for the righter.
                        ("centre=ink_of(list(image.convert('RGB').getdata()),image.width,[0,0,box[2],box[3]],image.width/box[2])",
                         'what is drawn in the room-code input is not read from a picture of it'),
                        ("found=ink_faults(centre,drawn)", 'what is drawn in the room-code input is not judged by ink_faults'),
                        ("check('what is drawn in the room-code input stands in its middle ('+stage+')',not found)",
                         'where what is drawn in the room-code input stands is not asked'),
                        ("found=html_input_faults(shown,box)", 'the input the engine shows over the canvas is not judged against the box'),
                        ("check(\"the engine's own input lies on the room-code input while it has the focus\",not found)",
                         'whether the input the engine shows over the canvas lies on the box is not asked'),
                        ("check('the page rights the input the engine shows over the room-code input',snap(b)['htmlInputRighted'] is True)",
                         'the snapshot is not asked whether the page rights the input the engine shows'),
                        # From 054: the code typed in small letters is to be seen in capitals while it is typed: the text-transform of the
                        # engine's input is read, the span of the ink with it, both judged and asked; and an amount off what follows is read.
                        ("textTransform:s.textTransform", 'the input the engine shows over the canvas is not read for its text-transform'),
                        ("'fontSize','fontFamily','color','textAlign','textTransform','letters','scroll')},", 'the text-transform of the engine’s input is not kept with the reading'),
                        ("span=ink_span_of(list(image.convert('RGB').getdata()),image.width,[0,0,box[2],box[3]],image.width/box[2])",
                         'how wide and how high what is drawn in the room-code input is, is not read from a picture of it'),
                        ("'span':span,'faults':found", 'how wide and how high what is drawn in the room-code input is, is not kept'),
                        ("found=capitals_faults(inks['typing']['span'],inks['typed']['span'],report['htmlInput'][-1].get('textTransform'))",
                         'whether the code shows in capitals while it is typed is not judged'),
                        ("check('the code shows in capitals while it is typed',not found)", 'whether the code shows in capitals while it is typed is not asked'),
                        AMOUNT_FOLLOWS,
                        # From 056: the labels are read before the picture, and the picture is taken again where they changed across it.
                        ('first,_=read_label_sizes(page)', 'the labels are not read before the picture: the picture can be of another moment than the receipt'),
                        ('if sizes==first:break', 'the picture is not taken again where the labels changed across it'),
                        ("entry['retaken']=taken", 'a screen taken again is not said in the receipt of it'),
                        # From 057: down, where the letters stand is read of the highest ink and the line the full stems end on, not of the
                        # smallest box around the ink.
                        ('top, bottom = ink_rows_of(dark)', 'where the letters stand is not read of the highest ink and the line the full stems end on: a tail below the line moves it'),
                        ("check('the page says of it that no match began',\n"
                         "                '房间已结束：双方都断开了连接\\n没有开过对局，不判胜负。' in labels)", 'what the page says of a room that ended before a match began is not asked'),
                        ("check('and not that a match was cut short',\n"
                         "                not any('对局已中断' in s or '对局中止' in s or '没有可恢复的终局记录' in s for s in labels))", 'the page is not asked to say nothing of a match cut short on a room that ended before a match')],
    # From 053: the probe reads what is drawn and the input of the engine, judges both, and keeps the alignment of the labels.
    'room-input-probe.py': [("faults = centred_faults(reading['labels'], scale)", 'the reading of the probe is not judged by centred_faults'),
                           ("centre = ink_of(list(image.convert('RGB').getdata()), image.width, [0, 0, box[2], box[3]], image.width / box[2])",
                            'what is drawn in the room-code input is not read from a picture of it'),
                           ('found = ink_faults(centre, drawn)', 'what is drawn in the room-code input is not judged by ink_faults'),
                           ('found = html_input_faults(shown, box)', 'the input the engine shows over the canvas is not judged against the box'),
                           ("report['htmlInputRighted'] = page.evaluate(PROBE).get('htmlInputRighted')", 'the probe does not keep whether the page rights the input of the engine'),
                           ('verticalAlign:l.verticalAlign,horizontalAlign:l.horizontalAlign,lineHeight:l.lineHeight,',
                            'the labels of the input are not read for the alignment the engine left them'),
                           ("device_scale_factor=args.dpr", 'the window has no device pixel ratio of its own'),
                           # From 054.
                           ("textTransform:s.textTransform", 'the input the engine shows over the canvas is not read for its text-transform'),
                           ("'color', 'textAlign', 'textTransform', 'letters', 'scroll')},", 'the text-transform of the engine’s input is not kept with the reading'),
                           ("span = ink_span_of(list(image.convert('RGB').getdata()), image.width, [0, 0, box[2], box[3]], image.width / box[2])",
                            'how wide and how high what is drawn in the room-code input is, is not read from a picture of it'),
                           ("'span': span, 'faults': found", 'how wide and how high what is drawn in the room-code input is, is not kept'),
                           ('page.keyboard.insert_text(SAMPLE.lower())', 'the sample is not typed in small letters: capitals are not told from what is typed'),
                           ("report['capitals']['faults'] = capitals_faults(report['capitals']['typing'], report['capitals']['typed'], report['capitals']['textTransform'])",
                            'whether the code shows in capitals while it is typed is not judged'),
                           # From 057.
                           ('top, bottom = ink_rows_of(dark)', 'where the letters stand is not read of the highest ink and the line the full stems end on: a tail below the line moves it')],
    'shell-smoke.py': [("icon_page.route('**/__icon-of-the-shell-driver'", "the page of the tab icon is not of the server's own origin"),
                       ('await document.querySelector("img").decode()', 'the picture of the tab icon is not taken after the image is decoded'),
                       ("const reply = await fetch(link('manifest').href);", 'the web app manifest is not fetched'),
                       ('await image.decode();', 'a home-screen picture is not decoded before it is read'),
                       ("pictures.push({ kind: one.kind", 'what the home-screen pictures show is not kept'),
                       # From 054: the exit status of the run.
                       ("raise SystemExit(0 if receipt['status'] == 'passed' else 1)", 'a run that failed leaves the exit status 0')],
    # From 056: by the canary it asks first, not by the end of a name — the tool has note_canary = whole( as well.
    'wrap-readback.py': [("canary = whole([{'text': CANARY, 'size': 10, 'width': 150, 'height': 30", 'the readback tool does not ask itself first'),
                         ("result['amounts'].append({**record, 'line': line})", 'the readback tool keeps no rule of an amount pushed off its measure'),
                         # From 054.
                         ("elif re.search(r'\\d$', lines[at - 1]) and re.match(r'[一-鿿]', line):", 'the readback tool keeps no rule of an amount off what follows'),
                         # From 055: the texts the page breaks by its clauses and the reminder are handed to the page's own.
                         ('by_clauses = whole(', 'the readback tool does not ask itself first of the wrap by clauses'),
                         (': clauses && page.byClauses ? page.byClauses(text, clauses[0], clauses[1], clauses[2])', 'the readback tool does not hand a text to the page’s byClauses'),
                         (': reminder && page.reminder ? page.reminder(text, reminder)', 'the readback tool does not hand the reminder to the page’s reminder'),
                         ("if len(flat) > 1 and not MARK_AT_END.search(flat[0]): result['unmarked'].append(record)", 'the readback tool does not say of a text the page left to the engine that its first line does not end with a mark'),
                         (r"if '\n' in given and flat != given.split('\n'): result['recut'].append(record)", 'the readback tool does not say of a line the page made that the engine wrapped it again'),
                         # From 056: the reason under the button of the server campaign is handed to the page's own connectNote.
                         ('note_canary = whole(', 'the readback tool does not ask itself first of the reason under the button of the server campaign'),
                         (': note && page.connectNote ? page.connectNote(text) : text', 'the readback tool does not hand the reason under the button to the page’s connectNote')],
}


def main() -> int:
    drivers = [Path(argument) for argument in sys.argv[1:]] or [HERE / name for name in DEFAULTS]
    failed = False
    for driver in drivers:
        # From 054: a driver that is not there is said in one line and fails the check, where it stopped on a traceback.
        if not driver.is_file():
            print(f'{driver.name}: there is no such file ({driver})')
            failed = True
            continue
        try:
            missing = undefined_names(driver.read_text(encoding='utf-8'))
        except SyntaxError as error:
            print(f'{driver.name}: does not parse: {error}')
            failed = True
            continue
        # From 057: parsed is not compiled. A name used before it is said to be global is parsed and is not compiled, and the probe
        # of the first trial of 057 stopped on it.
        try:
            compile(driver.read_text(encoding='utf-8'), driver.name, 'exec')
        except SyntaxError as error:
            print(f'{driver.name}: does not compile: {error}')
            failed = True
            continue
        for name, line in missing:
            print(f'{driver.name}:{line}: {name} is loaded but never defined in this file')
            failed = True
        try:
            misused = argument_count_faults(driver.read_text(encoding='utf-8'))
        except SyntaxError:
            misused = []
        for message, line, _ in misused:
            print(f'{driver.name}:{line}: {message}')
            failed = True
        rule = rule_faults(driver.read_text(encoding='utf-8'))
        for message in rule:
            print(f'{driver.name}: {message}')
            failed = True
        marks = mark_faults_of(driver.read_text(encoding='utf-8'))
        for message in marks:
            print(f'{driver.name}: {message}')
            failed = True
        centres = centre_faults_of(driver.read_text(encoding='utf-8'))
        for message in centres:
            print(f'{driver.name}: {message}')
            failed = True
        # From 053.
        ink = ink_faults_of(driver.read_text(encoding='utf-8'))
        for message in ink:
            print(f'{driver.name}: {message}')
            failed = True
        html = html_faults_of(driver.read_text(encoding='utf-8'))
        for message in html:
            print(f'{driver.name}: {message}')
            failed = True
        # From 054.
        capitals = capitals_faults_of(driver.read_text(encoding='utf-8'))
        for message in capitals:
            print(f'{driver.name}: {message}')
            failed = True
        kept = [said for there, said in KEPT.get(driver.name, []) if there not in driver.read_text(encoding='utf-8')]
        for message in kept:
            print(f'{driver.name}: {message}')
            failed = True
        if not missing and not misused and not rule and not marks and not centres and not ink and not html and not capitals and not kept:
            print(f'{driver.name}: every loaded name is defined and every call to a function of this file fits its definition'
                  + (f'; wrapped_faults reads the {len(RULE_CASES)} lines it is known by as written' if 'wrapped_faults' in driver.read_text(encoding='utf-8') else '')
                  + (f'; mark_faults reads the {len(MARK_CASES)} lines it is known by as written' if 'mark_faults' in driver.read_text(encoding='utf-8') else '')
                  + (f'; centred_faults reads the {len(CENTRE_CASES)} lines it is known by as written' if 'centred_faults' in driver.read_text(encoding='utf-8') else '')
                  + (f'; ink_faults reads the {len(INK_CASES)} lines and ink_of the {len(INK_OF_CASES)} pictures they are known by as written' if 'ink_of' in driver.read_text(encoding='utf-8') else '')
                  # From 054.
                  + (f'; ink_span_of reads the {len(INK_OF_CASES)} pictures ink_of is known by as written' if 'ink_span_of' in driver.read_text(encoding='utf-8') else '')
                  + (f'; capitals_faults reads the {len(CAPITAL_CASES)} readings it is known by as written' if 'capitals_faults' in driver.read_text(encoding='utf-8') else '')
                  + (f'; html_input_faults reads the {len(HTML_CASES)} lines it is known by as written' if 'html_input_faults' in driver.read_text(encoding='utf-8') else '')
                  + (f'; keeps the {len(KEPT[driver.name])} thing{"s" if len(KEPT[driver.name]) > 1 else ""} asked of its source' if driver.name in KEPT else ''))
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
