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
the same way.

Usage: python3 -I games/shanhe/test/driver-check.py [driver ...]
Exit status 1 when a driver has an undefined name or does not parse.
"""
import ast
import builtins
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEFAULTS = ('browser-smoke.py', 'online-smoke.py', 'window-smoke.py', 'shell-smoke.py')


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
RULE_CASES = [
    ['the report of run 275: the last amount alone on the second line',
     [LOOT, 23, 24, ['缴获：粮食 100 · 木材 70 · 石料 40 · 铁锭 10 · 银两', '65'], [592.39, 26.64]], found([lone(LOOT, '65')])],
    ['the same, with the space the engine keeps at the end of the first line',
     [LOOT, 23, 24, ['缴获：粮食 100 · 木材 70 · 石料 40 · 铁锭 10 · 银两 ', '65'], [597.77, 26.64]], found([lone(LOOT, '65')])],
    ['the region note of run 278: the last line “15%。” is one word, and under two em once its closing marks are gone',
     [NOTE, 20, 20, ['苍山重关：石铁采集更快；骑', '兵减弱20%，器械攻坚提高', '15%。'], [260, 240.62, 22.2]], found([lone(NOTE, '15%。')])],
    ['the capital as it was to 045',
     [CAPITAL, 20, 20, ['玄京重防：银税征收更快，城', '防提高10%；须占全部42', '点。'], [260, 222.82, 20]], found([lone(CAPITAL, '点。')])],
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
     found(marks=[mark(SPENT, '：库存0、可采0，缺2500；')])],
    ['the message of the civil policy as 047 first worded it, read on the engine of the first 047 build',
     ['青岚州施行民生政策。民生：本州粮税收集+50%，其他采集+25%；青岚政策亦影响家园。不增加储量或仓容。', 23, 23, ['青岚州施行民生政策。民生：本州粮税收集+50%，其他采集+25%', '；青岚政策亦影响家园。不增加储量或仓容。'], [670.96, 437]],
     found(marks=[mark('青岚州施行民生政策。民生：本州粮税收集+50%，其他采集+25%；青岚政策亦影响家园。不增加储量或仓容。', '；青岚政策亦影响家园。不增加储量或仓容。')])],
    ['a line begun with a full stop is never drawn: the engine carries it down', ['一二三四五。六七八', 20, 20, ['一二三四', '五。六七八'], [80, 100]], found()],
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
    faults = []
    for what, reading, expected in RULE_CASES:
        read = list(space['wrapped_faults']([reading]))
        if read != expected:
            faults.append(f'wrapped_faults reads "{what}" as {read}, not as {expected}')
    return faults


def main() -> int:
    drivers = [Path(argument) for argument in sys.argv[1:]] or [HERE / name for name in DEFAULTS]
    failed = False
    for driver in drivers:
        try:
            missing = undefined_names(driver.read_text(encoding='utf-8'))
        except SyntaxError as error:
            print(f'{driver.name}: does not parse: {error}')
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
        if not missing and not misused and not rule and not marks:
            print(f'{driver.name}: every loaded name is defined and every call to a function of this file fits its definition'
                  + (f'; wrapped_faults reads the {len(RULE_CASES)} lines it is known by as written' if 'wrapped_faults' in driver.read_text(encoding='utf-8') else '')
                  + (f'; mark_faults reads the {len(MARK_CASES)} lines it is known by as written' if 'mark_faults' in driver.read_text(encoding='utf-8') else ''))
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
