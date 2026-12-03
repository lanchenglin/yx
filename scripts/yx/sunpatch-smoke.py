"""Play all twelve Sunpatch puzzles on a running local Creator Web Mobile build."""
import argparse
import os
import json
from pathlib import Path
import shutil
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

PROBE = """() => {
  const c = globalThis.cc?.director?.getScene()?.getChildByName('Canvas');
  const s = c?.getComponent('Sunpatch')?.getSnapshot();
  if (!s?.fontReady) return null;
  const label = name => c.getChildByName('Safe play area').getChildByName('裁布台').getChildByName(name)?.getComponent('cc.Label')?.string;
  return {...s, caption: label('measureFoot'), receipt: label('receiptTitle')};
}"""


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--port', type=int, required=True)
    ap.add_argument('--out', type=Path, required=True, help='new screenshot directory')
    ap.add_argument('--small', action='store_true', help='360×640 mouse instead of 390×844 touch')
    args = ap.parse_args()
    args.out.mkdir(mode=0o700)
    origin = f'http://127.0.0.1:{args.port}'
    routes = json.loads((Path(__file__).resolve().parents[2]/"games/sunpatch/test/routes.json").read_text())
    with sync_playwright() as pw:
        b = pw.chromium.launch(executable_path=os.getenv('CHROME_BIN') or shutil.which('google-chrome'),
                               chromium_sandbox=True, args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        width, height = (360, 640) if args.small else (390, 844)
        ctx = b.new_context(viewport={'width': width, 'height': height}, device_scale_factor=1,
                            is_mobile=not args.small, has_touch=not args.small, service_workers='block')
        errors = []
        def route(r):
            u = urlsplit(r.request.url)
            if u.netloc == urlsplit(origin).netloc or u.scheme in ('blob', 'data'):
                return r.continue_()
            errors.append(f'off-origin: {u.netloc}'); r.abort()
        ctx.route('**/*', route)
        p = ctx.new_page(); cdp = ctx.new_cdp_session(p)
        p.on('pageerror', lambda e: errors.append(str(e)))
        p.on('response', lambda r: errors.append(f'HTTP {r.status}: {r.url}') if r.status >= 400 else None)
        p.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        def state(): return p.evaluate(PROBE)
        def expect(**fields):
            p.wait_for_function('want => {const s=('+PROBE+')(); return s && Object.entries(want).every(([k,v])=>s[k]===v)}', arg=fields, timeout=4000)
        def point(x, y):
            r = p.locator('#GameCanvas').bounding_box(); scale = min(r['width']/390, r['height']/820)
            return r['x'] + r['width']/2+(x-195)*scale, r['y'] + r['height']/2+(y-410)*scale
        def tap(x, y):
            (p.mouse.click if args.small else p.touchscreen.tap)(*point(x, y))
        def drag(x, y, xx, yy):
            x, y = point(x, y); xx, yy = point(xx, yy)
            if args.small:
                p.mouse.move(x, y); p.mouse.down(); p.mouse.move(xx, yy, steps=3); p.mouse.up()
            else:
                def event(kind, pts): cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': pts})
                event('touchStart', [{'x': x, 'y': y}]); event('touchMove', [{'x': xx, 'y': yy}]); event('touchEnd', [])
        def piece(i): return state()['pieces'][i]
        def snip(i, axis, at):
            s = state(); q = s['pieces'][i]; r = q['rect']; x, y, w, h = (r[k] for k in ('x','y','w','h'))
            if axis == 'x': x += at*w/q['w']; drag(x, y+4, x, y+h-4)
            else: y += at*h/q['h']; drag(x+4, y, x+w-4, y)
            expect(cuts=s['cuts']+1)
        def hang(i):
            n = state()['hung']; r = piece(i)['rect']; tap(r['x']+r['w']/2, r['y']+r['h']/2); expect(hung=n+1)
        def shot(name): p.screenshot(path=str(args.out/(name+'.png')))
        def button(): tap(190, 750)
        def choose(stage):
            if not state()['book']: tap(308, 50)
            expect(book=True)
            tap(79+116*(stage//4), 402)
            expect(browsing=stage//4)
            tap(195, 471+55*(stage%4)); expect(book=False, stage=stage)
        def sun(piece, sheet):
            radius = .146*min(sheet['w'],sheet['h']); x=sheet['w']*163/240; y=sheet['h']*58/160
            return piece['x']<=x-radius and piece['y']<=y-radius and piece['x']+piece['w']>=x+radius and piece['y']+piece['h']>=y+radius
        try:
            p.goto(origin); p.wait_for_function(PROBE, timeout=60000)
            expect(book=True, cleared=0); shot('book')
            # Completing only the fourth commission must not claim the entire book is done.
            choose(3)
            for action, i, *extra in routes[3]:
                if action=='hang': hang(i)
                else: snip(i,action,extra[0])
            expect(finished=True, receipt='整条巷子都亮了'); button(); expect(book=True)
            choose(8); expect(stage=8, cuts=0); shot('advanced-order')
            choose(0); expect(stage=0, cuts=0, hung=0); shot('first')
            tap(195, 533); expect(cuts=0, hung=0)
            # Suspend a real unfinished gesture; no cut may be applied by its late release.
            q=piece(0); r=q['rect']; a=point(r['x']+r['w']/3,r['y']+4); z=point(r['x']+r['w']/3,r['y']+r['h']-4)
            if args.small: p.mouse.move(*a);p.mouse.down();p.mouse.move(*z)
            else:
                cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[{'x':a[0],'y':a[1]}]})
                cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':z[0],'y':z[1]}]})
            p.evaluate('cc.game.emit(cc.Game.EVENT_HIDE)'); expect(visible=False)
            p.evaluate('cc.game.emit(cc.Game.EVENT_SHOW)'); expect(visible=True)
            if args.small:p.mouse.up()
            else:cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
            expect(cuts=0,hung=0)
            snip(0, 'x', 1)
            # Opening the book and changing tabs must not lose the in-progress cloth.
            tap(308,50); tap(311,402); button(); expect(book=False,stage=0,cuts=1)
            hang(0); expect(finished=True); button(); expect(stage=1)
            snip(0, 'y', 2); snip(1, 'x', 3); hang(1)
            tap(195, 193); expect(measure=1, caption='纸样伸出了布边 · 碎布不能拼接'); shot('short-cloth')
            button(); expect(measure=None); button(); expect(stage=1,cuts=0,hung=0)
            # Drive independent fixed solution routes; observing state never invokes a game method.
            rejected = 0
            for stage, route_steps in enumerate(routes):
                choose(stage)
                for action, i, *extra in route_steps:
                    s=state(); order=s['order']
                    if order and order.get('sun'):
                        for q in s['pieces']:
                            same=sorted([q['w'],q['h']])==sorted([order['w'],order['h']])
                            if same and not sun(q,s['sheet']):
                                r=q['rect'];tap(r['x']+r['w']/2,r['y']+r['h']/2)
                                expect(hung=s['hung'], cuts=s['cuts'], note='尺寸正好，但这户要有完整落日的那一块。')
                                assert state()['pieces']==s['pieces']; rejected+=1;shot('wrong-motif');break
                    if action=='hang':hang(i)
                    else:snip(i,action,extra[0])
                expect(finished=True)
                if stage==11:shot('advanced-complete')
                button()
                if stage%4==3:expect(book=True)
                else:expect(stage=stage+1,cuts=0)
            assert rejected>0,'No same-sized wrong motif was exercised'
            expect(cleared=4095)
            p.reload();p.wait_for_function(PROBE,timeout=60000);expect(book=True,cleared=4095);shot('complete-book')
            choose(11);expect(cuts=0,hung=0,finished=False)
            assert not errors,errors
            (args.out/'result.json').write_text(json.dumps({'viewport':[width,height], 'puzzles':12, 'sunRejections':rejected,
                'bookResume':True,'wrongCutReset':True,'stampsAfterReload':4095,'errors':errors},indent=2))
        except Exception:
            shot('failure'); print('Last observed state:', state(), 'errors:', errors); raise
        print(f'{width}x{height}: 12 puzzles, unlocked book, sun rejection, resume, reset, reload: passed')
        b.close()


if __name__ == '__main__':
    main()
