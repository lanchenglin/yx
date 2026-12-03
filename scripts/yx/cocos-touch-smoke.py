"""Drive a local Creator Web Mobile export with trusted, game-specific read-only assertions.

Supply --case JSON: steps of wait (JS expression using s), tap [x,y], shot name,
reload true or delayMs. Expressions must only read getSnapshot(); never score or
advance the game from a test. Cases are trusted code, not untrusted input.
"""
import argparse
import json
import os
from pathlib import Path
import re
import shutil
from urllib.parse import urlsplit


def load_case(path):
    value = json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(value, dict) or set(value) != {'steps'}:
        raise ValueError('case must contain only steps')
    steps = value['steps']
    if not isinstance(steps, list) or not 1 <= len(steps) <= 500:
        raise ValueError('case needs 1..500 steps')
    names = set()
    for step in steps:
        if not isinstance(step, dict) or len(step) != 1:
            raise ValueError('each step needs exactly one action')
        key, arg = next(iter(step.items()))
        if key == 'wait':
            ok = isinstance(arg, str) and 0 < len(arg) <= 4096
        elif key == 'tap':
            ok = (isinstance(arg, list) and len(arg) == 2 and
                  all(type(x) in (int, float) for x in arg) and
                  0 <= arg[0] <= 390 and 0 <= arg[1] <= 844)
        elif key == 'shot':
            ok = isinstance(arg, str) and re.fullmatch(r'[a-zA-Z0-9_-]{1,64}', arg) and arg not in names
            if ok:
                names.add(arg)
        elif key == 'reload':
            ok = arg is True
        elif key == 'delayMs':
            ok = type(arg) is int and 0 <= arg <= 5000
        else:
            ok = False
        if not ok:
            raise ValueError(f'invalid step: {key}')
    return steps


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, required=True)
    parser.add_argument('--component', required=True, help='component attached to Canvas')
    parser.add_argument('--case', type=Path, required=True, help='trusted JSON assertions for this game')
    parser.add_argument('--out', type=Path, required=True, help='must not already exist')
    args = parser.parse_args()
    if not 1 <= args.port <= 65535 or not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_]*', args.component):
        parser.error('invalid port or component')
    steps = load_case(args.case)
    chrome = os.environ.get('CHROME_BIN') or shutil.which('google-chrome')
    if not chrome:
        parser.error('set CHROME_BIN to an installed Chrome executable')
    from playwright.sync_api import sync_playwright
    args.out.mkdir(mode=0o700)
    origin = f'http://127.0.0.1:{args.port}'
    probe = ("() => globalThis.cc?.director?.getScene()?.getChildByName('Canvas')"
             f"?.getComponent({json.dumps(args.component)})?.getSnapshot()")
    report = {'status': 'failed', 'component': args.component, 'viewport': [390, 844],
              'completedSteps': 0, 'runtimeErrors': [], 'offOriginRequests': 0,
              'nativeSimulator': 'not_tested', 'phone': 'not_tested'}
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=chrome, chromium_sandbox=True,
                                         args=['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
            try:
                context = browser.new_context(viewport={'width': 390, 'height': 844},
                                              device_scale_factor=1, is_mobile=True, has_touch=True,
                                              locale='zh-CN', service_workers='block')
                def only_local(route):
                    u = urlsplit(route.request.url)
                    if (u.scheme == 'http' and u.netloc == urlsplit(origin).netloc) or u.scheme in ('data', 'blob'):
                        return route.continue_()
                    report['offOriginRequests'] += 1
                    return route.abort()
                context.route('**/*', only_local)
                page = context.new_page()
                page.on('pageerror', lambda e: report['runtimeErrors'].append(str(e)[:300]))
                page.on('console', lambda m: report['runtimeErrors'].append(m.text[:300]) if m.type == 'error' else None)
                page.goto(origin)
                page.wait_for_function(probe, timeout=60000).dispose()
                for step in steps:
                    key, value = next(iter(step.items()))
                    if key == 'wait':
                        page.wait_for_function(f'() => {{ const s = ({probe})(); return s && ({value}); }}', timeout=65000).dispose()
                    elif key == 'tap':
                        page.touchscreen.tap(*value)
                    elif key == 'shot':
                        page.screenshot(path=str(args.out / f'{value}.png'))
                    elif key == 'reload':
                        page.reload()
                        page.wait_for_function(probe, timeout=60000).dispose()
                    else:
                        page.wait_for_timeout(value)
                    report['completedSteps'] += 1
                if report['runtimeErrors'] or report['offOriginRequests']:
                    raise RuntimeError('runtime or off-origin request errors; inspect receipt')
                report['status'] = 'passed'
            finally:
                browser.close()
    except Exception as error:
        report['failureType'] = type(error).__name__
        raise
    finally:
        (args.out / 'receipt.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f"passed: {report['completedSteps']} steps; inspect screenshots separately")


if __name__ == '__main__':
    main()
