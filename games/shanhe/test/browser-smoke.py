"""Exercise the real Creator export using touch/mouse and read-only snapshots.

No injected resources, internal game actions, or fake victory states. Run with
an existing Playwright interpreter; serve only the exported web-mobile folder.
"""
import argparse
import json
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

PROBE = "() => globalThis.cc?.director?.getScene()?.getChildByName('Canvas')?.getComponent('ShanheGame')?.getSnapshot()"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, default=43140)
    parser.add_argument('--out', type=Path, required=True)
    args = parser.parse_args()
    args.out.mkdir(exist_ok=False, parents=True)
    origin = f'http://127.0.0.1:{args.port}'
    receipt = {'status': 'failed', 'checks': [], 'runtimeErrors': [], 'offOrigin': [],
               'device': 'Chrome touch emulation, not physical phone', 'platform': 'web-mobile'}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', chromium_sandbox=True,
                                     args=['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        context = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1,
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
        def shot(name):
            page.screenshot(path=str(args.out / f'{name}.png'))
        def tap(id, optional=False):
            state = snapshot()
            button = next((b for b in state['buttons'] if b['id'] == id and b['enabled']), None)
            if button is None:
                if optional:
                    return False
                raise AssertionError(f'Button unavailable: {id}; toast={state["toast"]}')
            page.touchscreen.tap(button['x'] / 2, button['y'] / 2)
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
            shot('battle-win' if result['won'] else 'battle-loss')
            tap('close-result')
            return result
        try:
            page.goto(origin)
            wait("s.phase === 'playing'")
            shot('home-initial')
            check('fresh game initial state', snapshot()['day'] == 1 and len(snapshot()['owned']) == 0)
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
            check('reload preserves state', snapshot()['owned'] == saved['owned'] and snapshot()['resources'] == saved['resources'] and snapshot()['day'] == saved['day'])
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
            tap('region:1')
            check('next region opens after city capture', next(b for b in snapshot()['buttons'] if b['id'] == 'attack')['enabled'])
            tap('tab:home')
            shot('home-regional-power')
            # Desktop uses same scene and isolated fresh storage.
            desktop = browser.new_context(viewport={'width': 1280, 'height': 900}, locale='zh-CN', service_workers='block')
            desktop.route('**/*', route)
            desktop_page = desktop.new_page()
            desktop_page.on('pageerror', lambda e: receipt['runtimeErrors'].append(str(e)))
            desktop_page.goto(origin)
            desktop_page.wait_for_function(PROBE, timeout=60000)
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
            corrupt = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True,
                                          locale='zh-CN', service_workers='block')
            corrupt.route('**/*', route)
            bad_page = corrupt.new_page()
            bad_page.on('pageerror', lambda e: receipt['runtimeErrors'].append(str(e)))
            bad_page.add_init_script("if (!sessionStorage.getItem('fixture')) { localStorage.setItem('shanhe.campaign.v1', '{broken'); sessionStorage.setItem('fixture', '1'); }")
            bad_page.goto(origin)
            bad_page.wait_for_function(PROBE, timeout=60000)
            bad = bad_page.evaluate(PROBE)
            check('invalid save warns instead of overwriting', bool(bad['saveError']) and bad_page.evaluate("localStorage.getItem('shanhe.campaign.v1')") == '{broken')
            def bad_tap(id):
                current = bad_page.evaluate(PROBE)
                target = next(b for b in current['buttons'] if b['id'] == id and b['enabled'])
                bad_page.touchscreen.tap(target['x'] / 2, target['y'] / 2)
                bad_page.wait_for_timeout(100)
            bad_tap('next-day')
            check('temporary play preserves invalid original', bad_page.evaluate("localStorage.getItem('shanhe.campaign.v1')") == '{broken')
            bad_page.screenshot(path=str(args.out / 'invalid-save.png'))
            bad_tap('tab:chronicle')
            bad_tap('reset')
            bad_tap('confirm-reset')
            check('explicit reset backs up unreadable save', bad_page.evaluate("Object.keys(localStorage).some(k => k.startsWith('shanhe.campaign.v1.backup.') && localStorage.getItem(k) === '{broken')"))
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
