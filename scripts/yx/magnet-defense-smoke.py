"""Play a real difficulty-specific Web Mobile export over loopback. Touch input only; state probe is read-only."""
import argparse
import json
import os
from pathlib import Path
import shutil
import time
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright

PROBE = "() => globalThis.cc?.director?.getScene()?.getChildByName('Canvas')?.getComponent('MagnetYard')?.getSnapshot()"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--port', type=int, required=True)
    parser.add_argument('--out', type=Path, required=True, help='new evidence folder')
    parser.add_argument('--route', choices=('storm', 'shards', 'lost'), required=True)
    parser.add_argument('--difficulty', choices=('normal','hard','hell'),default='normal')
    parser.add_argument('--duty', choices=('night','freight','forge','service'),default='night')
    args = parser.parse_args()
    args.out.mkdir(mode=0o700)
    origin = f'http://127.0.0.1:{args.port}'
    plan = [0, 1, 4, 5, 2, 3] if args.route == 'storm' else [2, 3, 4, 5, 0, 1]
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv('CHROME_BIN') or shutil.which('google-chrome'), chromium_sandbox=True,
            args=['--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1, has_touch=True,
                                  is_mobile=True, locale='zh-CN', service_workers='block')
        errors = []
        def allow(route):
            uri = urlsplit(route.request.url)
            if uri.scheme in ('blob', 'data') or (uri.scheme == 'http' and uri.netloc == urlsplit(origin).netloc):
                return route.continue_()
            errors.append('external request'); route.abort()
        ctx.route('**/*', allow)
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)[:300]))
        page.on('console', lambda m: errors.append(m.text[:300]) if m.type=='error' and not m.location.get('url','').endswith('/favicon.ico') and len(errors)<12 else None)
        page.goto(origin); page.wait_for_function(PROBE, timeout=50000)
        snap = lambda: page.evaluate(PROBE)
        shot = lambda name: page.screenshot(path=str(args.out / (name+'.png')))
        tap = page.touchscreen.tap
        assert snap()['mode']=='ready'; levels=['normal','hard','hell']; level=args.difficulty; lives=2 if level=='hell' else 3
        def select(lv): tap(78+117*levels.index(lv),572); assert snap()['difficulty']==lv
        duties=['night','freight','forge','service']; duty=args.duty
        def roster(job):
            idx=duties.index(job);tap(100+(idx%2)*176,230+(idx//2)*64);assert snap()['duty']==job
        roster(duty);select(level);assert snap()['duty']==duty;shot('ready');tap(180,763)
        page.wait_for_function('('+PROBE+')().mode === "run"'); tap(338, 78)
        frozen = snap(); assert frozen['paused']; page.wait_for_timeout(250); assert snap()['elapsed']==frozen['elapsed']; tap(192,510)
        assert not snap()['paused'] and snap()['hull']==lives; captured_pad=False; seen_merge=False; seen_split=False; picks = []; waves = []; terminal = None; seen_boss = False; until = time.monotonic()+280
        while time.monotonic()<until:
            d = snap()
            if errors: raise AssertionError(errors[:3])
            if d['mode'] in ('won','lost'):
                terminal=d; break
            if d['mode']=='choose':
                assert d['wave']==len(picks)+1,(picks,d);page.wait_for_timeout(450);idx=d['choices'].index(plan[len(picks)])
                assert len(d['choices'])==len(set(d['choices'])) and 1<=len(d['choices'])<=3 and d['scrap']>=3 and not d['enemies']; waves.append((d['wave'],d['hull'],round(d['elapsed'],2)))
                if not picks: shot('intel'); page.wait_for_timeout(200); assert snap()['elapsed']==d['elapsed']
                picks.append(d['choices'][idx]);tap(185,397+108*idx); nxt=snap(); assert nxt['mode']=='run' and nxt['wave']==d['wave']+1 and nxt['parts']==picks
                continue
            if args.route=='lost': tap(195,490)
            else:
                units=sorted((e for e in d['enemies'] if e['hp']>0),key=lambda e:-e['y'])
                repair=d.get('repair') if d['elapsed']<2.4 else None
                if not units and repair:tap(round(repair['x']),round(repair['y']))
                if not units and d.get('pad'): tap(round(d['pad']['x']),round(d['pad']['y']))
                if units:
                    e=units[0]
                    if d['wave']==6 and not seen_merge and d['elapsed']>4:
                        shot('merge'); seen_merge=True
                    if d['wave']==7 and d.get('pad') and any(u['kind']=='armor' and u['x']>210 for u in units) and not seen_split:
                        shot('split'); seen_split=True
                    if d.get('pad'):
                        pad=d['pad'];tap(round(pad['x']),round(pad['y']))
                        if not captured_pad:shot('valve');captured_pad=True
                    elif repair:
                        tap(round(repair['x']),round(repair['y']))
                    elif level!='normal' and e['kind'] in ('armor','boss'):
                        tap(round(e['x']+(-54 if e['x']>195 else 54)),round(max(236,e['y']-32)))
                    else:tap(round(e['x']),min(606,round(max(326,e['y']+52))))
                    if d['charge']>=100 and e['y']>= (510 if args.route=='storm' else 555): tap(188,763)
                    if d['wave']==5 and not seen_boss and any(o['kind']=='boss' for o in units):
                        seen_boss=True;shot('boss')
            page.wait_for_timeout(180 if args.route!='lost' else 420)
        assert terminal and terminal['mode']==('lost' if args.route=='lost' else 'won'),(waves,snap())
        if args.route!='lost':
            cap=5 if level=='normal' else 7
            assert terminal['hull']>0 and terminal['wave']==terminal['waveLimit']==cap and len(waves)==cap-1 and seen_boss
            if cap==7:assert seen_merge and seen_split
        else:assert terminal['hull']==0 and terminal['leaks']
        shot('result');best=terminal['best']; assert best>0
        tap(191,702);assert snap()['mode']=='ready';other='normal' if level!='normal' else 'hard';select(other);assert snap()['best']==0
        select(level);assert snap()['best']==best; roster('forge' if duty=='night' else 'night');assert snap()['best']==0 and snap()['difficulty']==level;roster(duty);assert snap()['best']==best;tap(182,763); s=snap();assert s['mode']=='run' and s['wave']==1 and s['hull']==lives and not s['parts'] and s['difficulty']==level and s['duty']==duty
        assert not errors,errors
        if duty!='night' and args.route!='lost':assert terminal['events']>0,terminal
        summary={'duty':duty,'events':terminal['events'],'difficulty':level,'route':args.route,'waves':waves,'choiceIds':picks,'result':{k:terminal[k] for k in ('mode','wave','hull','kills','uses','bestCombo','total','leaks','sealed','faults','flankShots')},'restart':'passed','errors':errors}
        (args.out/'receipt.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2));print(summary,flush=True);browser.close()

if __name__=='__main__':main()
