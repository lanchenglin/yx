"""Play the actual debug Web Mobile export. Python 3 + Playwright + sandbox-capable Chrome."""
import argparse
from contextlib import contextmanager
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
from pathlib import Path
import shutil
import tempfile
import threading
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright


@contextmanager
def static_game(root):
    class Handler(SimpleHTTPRequestHandler):
        def log_message(self, *_):
            pass

    with ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=str(root))) as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}'
        finally:
            server.shutdown()
            thread.join()


# Observe the native component and the labels the player sees. Never dispatch a game event
# or invoke a scoring method: only browser touches below may advance the game.
PROBE = '''() => {
  const canvas = globalThis.cc?.director?.getScene()?.getChildByName('Canvas');
  const component = canvas?.getComponent('EchoGates');
  const board = canvas?.getChildByName('EchoField');
  if (!component || !board || !board.getChildByName('score')) return null;
  const label = name => board.getChildByName(name)?.getComponent('cc.Label')?.string;
  return {...component.getSnapshot(), labelScore: label('score'), labelState: label('state')};
}'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--web', required=True, type=Path, help='directory containing Creator-built index.html')
    parser.add_argument('--out', required=True, type=Path, help='new private evidence directory')
    args = parser.parse_args()
    root = args.web.resolve(strict=True)
    if not (root/'index.html').is_file() or not list((root/'src').glob('settings*.json')):
        parser.error('Expected a real Creator Web export, not a source project or hand-written page')
    args.out.mkdir(mode=0o700)
    chrome = os.getenv('CHROME_BIN') or shutil.which('google-chrome')
    if not chrome:
        parser.error('Set CHROME_BIN to an installed Chrome executable')
    steps, problems = [], []
    with static_game(root) as origin, sync_playwright() as driver, tempfile.TemporaryDirectory() as home:
        browser = driver.chromium.launch(executable_path=chrome, headless=True, chromium_sandbox=True,
            args=['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
            env={'HOME':home, 'PATH':os.defpath, 'LANG':'C.UTF-8'})
        ctx = browser.new_context(viewport={'width':390,'height':844}, device_scale_factor=1,
                                  has_touch=True, is_mobile=True, service_workers='block')
        page = ctx.new_page(); local = urlsplit(origin).netloc
        def allowed(route):
            u = urlsplit(route.request.url)
            if (u.scheme == 'http' and u.netloc == local) or u.scheme in ('data','blob'):
                return route.continue_()
            problems.append('off-origin request'); return route.abort()
        ctx.route('**/*', allowed)
        page.on('pageerror', lambda _: problems.append('JavaScript exception'))
        page.on('console', lambda msg: problems.append(msg.text[:300]) if msg.type=='error' else None)
        page.on('response', lambda resp: problems.append(f'HTTP {resp.status}: {urlsplit(resp.url).path}') if resp.status>=400 else None)
        def observe(action, score, state, active):
            expected={'score':score, 'state':state, 'activeGate':active, 'labelScore':str(score), 'labelState':state}
            page.wait_for_function('e => { const s = ('+PROBE+')(); return s && Object.keys(e).every(k=>s[k]===e[k]); }', arg=expected, timeout=4500)
            steps.append({'action':action, **page.evaluate(PROBE)})
        def touch(dx,dy):
            rect = page.locator('canvas#GameCanvas').bounding_box()
            if not rect: raise RuntimeError('No native Cocos canvas')
            scale = min(rect['width']/390,rect['height']/844)
            page.touchscreen.tap(rect['x']+rect['width']/2+dx*scale,rect['y']+rect['height']/2-dy*scale)
        try:
            page.goto(origin+'/',wait_until='domcontentloaded')
            page.wait_for_function(PROBE,timeout=60000)
            observe('first-frame',0,'playing','gate-mid');page.screenshot(path=str(args.out/'first.png'))
            for x,y,action,score,state,active in [
                (0,0,'middle',1,'playing','gate-left'),(-115,0,'left',2,'playing','gate-right'),
                (115,0,'right',3,'won',None),(0,0,'tap-after-win',3,'won',None),
                (0,-235,'restart',0,'playing','gate-mid'),(115,0,'wrong-gate',0,'lost',None),
                (0,0,'tap-after-loss',0,'lost',None),(0,-235,'restart-again',0,'playing','gate-mid'),
            ]:
                touch(x,y); observe(action,score,state,active)
                if action=='right': page.screenshot(path=str(args.out/'won.png'))
            if problems: raise RuntimeError('Unexpected browser errors: '+str(problems))
        except Exception:
            page.screenshot(path=str(args.out/'failed.png')); raise
        finally:
            (args.out/'result.json').write_text(json.dumps({'browser':browser.version,'viewport':[390,844],
                'renderer':'Chrome with SwiftShader','input':'touchscreen','expectedSteps':9,'steps':steps,'errors':problems},indent=2)+'\n')
            browser.close()
    print(f'{len(steps)}/9 Cocos canvas touch checks passed. Evidence: {args.out}')


if __name__ == '__main__':
    main()
