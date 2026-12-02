"""Play the actual Cocos Web Mobile export. Python 3 + Playwright + sandbox-capable Chrome."""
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
  return {...component.getSnapshot(), labelScore: label('score'), labelState: label('state'),
          nextVisible: board.getChildByName('next-station')?.active, sidebarVisible: board.getChildByName('sidebar-visit')?.active};
}'''


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--web', required=True, type=Path, help='directory containing Creator-built index.html')
    parser.add_argument('--out', required=True, type=Path, help='new private evidence directory')
    parser.add_argument('--locale', choices=('en-US','zh-CN'), default='en-US')
    parser.add_argument('--viewport', choices=('390x844','360x640'), default='390x844')
    args = parser.parse_args()
    root = args.web.resolve(strict=True)
    if not (root/'index.html').is_file() or not list((root/'src').glob('settings*.json')):
        parser.error('Expected a real Creator Web export, not a source project or hand-written page')
    args.out.mkdir(mode=0o700)
    chrome = os.getenv('CHROME_BIN') or shutil.which('google-chrome')
    if not chrome:
        parser.error('Set CHROME_BIN to an installed Chrome executable')
    width, height = map(int, args.viewport.split('x'))
    steps, problems, engine_notices = [], [], []
    cancelling_touch = False
    with static_game(root) as origin, sync_playwright() as driver, tempfile.TemporaryDirectory() as home:
        browser = driver.chromium.launch(executable_path=chrome, headless=True, chromium_sandbox=True,
            args=['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
            env={'HOME':home, 'PATH':os.defpath, 'LANG':'C.UTF-8', **({'FONTCONFIG_FILE':os.environ['FONTCONFIG_FILE']} if 'FONTCONFIG_FILE' in os.environ else {})})
        ctx = browser.new_context(viewport={'width':width,'height':height}, device_scale_factor=1,
                                  has_touch=True, is_mobile=True, locale=args.locale, service_workers='block')
        page = ctx.new_page(); local = urlsplit(origin).netloc
        def allowed(route):
            u = urlsplit(route.request.url)
            if (u.scheme == 'http' and u.netloc == local) or u.scheme in ('data','blob'):
                return route.continue_()
            problems.append('off-origin request'); return route.abort()
        ctx.route('**/*', allowed)
        page.on('pageerror', lambda _: problems.append('JavaScript exception'))
        def console_message(msg):
            if msg.type != 'error': return
            # Creator 3.8.8 touch-input.ts calls preventDefault() even for a non-cancelable
            # DOM touchcancel. Only this exact Chromium intervention during that probe is
            # recorded separately. No page exception or other console error is ignored.
            if cancelling_touch and msg.text == ('Ignored attempt to cancel a touchcancel event with cancelable=false, '
                                                  'for example because scrolling is in progress and cannot be interrupted.'):
                engine_notices.append('creator-3.8.8: preventDefault on non-cancelable touchcancel')
            else: problems.append(msg.text[:300])
        page.on('console', console_message)
        page.on('response', lambda resp: problems.append(f'HTTP {resp.status}: {urlsplit(resp.url).path}') if resp.status>=400 else None)
        def observe(action, score, state, active, station=1, cleared=None):
            label = {'playing':'接力中','won':'完成','lost':'中断'}[state] if args.locale=='zh-CN' else state
            expected={'score':score, 'state':state, 'activeGate':active, 'station':station, 'labelScore':str(score), 'labelState':label, 'sidebarVisible':False}
            if cleared is not None: expected.update(cleared=cleared,nextVisible=(station<=cleared))
            page.wait_for_function('e => { const s = ('+PROBE+')(); return s && Object.keys(e).every(k=>s[k]===e[k]); }', arg=expected, timeout=4500)
            steps.append({'action':action, **page.evaluate(PROBE)})
        def point(dx,dy):
            rect = page.locator('canvas#GameCanvas').bounding_box()
            if not rect: raise RuntimeError('No native Cocos canvas')
            scale = min(rect['width']/390,rect['height']/844)
            return rect['x']+rect['width']/2+dx*scale,rect['y']+rect['height']/2-dy*scale
        def touch(dx,dy):
            page.touchscreen.tap(*point(dx,dy))
        try:
            page.goto(origin+'/',wait_until='domcontentloaded')
            page.wait_for_function(PROBE,timeout=60000)
            observe('first-frame',0,'playing','gate-mid',cleared=0);page.screenshot(path=str(args.out/'first.png'))
            for x,y,action,score,state,active in [
                (0,0,'middle',1,'playing','gate-left'),(-115,0,'left',2,'playing','gate-right'),
                (115,0,'right',3,'won',None),(0,0,'tap-after-win',3,'won',None),
                (0,-235,'restart',0,'playing','gate-mid'),(115,0,'wrong-gate',0,'lost',None),
                (0,0,'tap-after-loss',0,'lost',None),(0,-235,'restart-again',0,'playing','gate-mid'),
            ]:
                touch(x,y); observe(action,score,state,active)
                if action=='right': page.screenshot(path=str(args.out/'won.png'))
            # The first win unlocked station two. Only real touch input can select it.
            touch(-90,-290); observe('advance',0,'playing','gate-right',2,1)
            touch(115,0); observe('station-two-first-hit',1,'playing','gate-mid',2,1)
            page.reload(wait_until='domcontentloaded')
            page.wait_for_function(PROBE,timeout=60000)
            observe('refresh-restores-station-not-partial-score',0,'playing','gate-right',2,1)
            # Cancel a down gesture before lifting. It must not count or lock the next touch.
            x,y=point(115,0)
            cdp=ctx.new_cdp_session(page)
            cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
            cancelling_touch = True
            cdp.send('Input.dispatchTouchEvent',{'type':'touchCancel','touchPoints':[]})
            observe('cancelled-touch',0,'playing','gate-right',2,1)
            cancelling_touch = False
            # Linux headless Chrome doesn't hide background tabs. Inject only browser
            # lifecycle notifications, never Cocos/game state; the finger is real CDP input.
            cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':x,'y':y}]})
            page.evaluate("window.dispatchEvent(new Event('pagehide'));window.dispatchEvent(new Event('pageshow'));")
            cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]}); cdp.detach()
            page.evaluate('() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)))')
            observe('synthetic-pagehide-show-disarms-previous-touch',0,'playing','gate-right',2,1)
            for station, sequence in [(2,[2,1,0,1]), (3,[0,2,1,2,0])]:
                if station==3:
                    touch(-90,-290); observe('advance-last',0,'playing','gate-left',3,2)
                for i,key in enumerate(sequence):
                    touch((key-1)*115,0)
                    won=i+1==len(sequence)
                    active=None if won else ('gate-left','gate-mid','gate-right')[sequence[i+1]]
                    observe(f'station-{station}-tap-{i+1}',i+1,'won' if won else 'playing',active,station,station if won else station-1)
            page.screenshot(path=str(args.out/'complete.png'))
            touch(-90,-290); observe('return-first-preserves-clears',0,'playing','gate-mid',1,3)
            if problems: raise RuntimeError('Unexpected browser errors: '+str(problems))
        except Exception:
            page.screenshot(path=str(args.out/'failed.png')); raise
        finally:
            (args.out/'result.json').write_text(json.dumps({'browser':browser.version,'viewport':[width,height],
                'renderer':'Chrome with SwiftShader','input':'touchscreen','locale':args.locale,'expectedSteps':25,'steps':steps,'errors':problems,'engineConsoleNotices':engine_notices},indent=2)+'\n')
            browser.close()
    print(f'{len(steps)}/25 Cocos canvas touch checks passed. Evidence: {args.out}')


if __name__ == '__main__':
    main()
