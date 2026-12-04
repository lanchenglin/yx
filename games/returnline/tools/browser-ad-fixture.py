"""Offline injected ad host only: verifies the built UI wiring, NOT real ads."""
import argparse,json,os
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--port',type=int,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();a.out.mkdir(exist_ok=False)
r={'status':'failed','kind':'OFFLINE_INJECTED_AD_HOST_NOT_REAL_AD','errors':[],'checks':[]}
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='/usr/bin/google-chrome',chromium_sandbox=True,args=['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  ctx=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,service_workers='block')
  origin=f'http://127.0.0.1:{a.port}'
  ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith(origin+'/') else route.abort())
  ctx.add_init_script('''(() => {
    const outcomes = [false, true, true]; let created = 0;
    globalThis.RETURNLINE_CONFIG = {rewardedAdUnitId:'OFFLINE-FIXTURE-NOT-A-REAL-AD'};
    globalThis.fixtureAdCount = () => created;
    globalThis.tt = {
      getStorageSync: key => localStorage.getItem(key) || '',
      setStorageSync: (key,value) => localStorage.setItem(key,value),
      createRewardedVideoAd: () => {
        created++; let close, error; const ended = outcomes.shift();
        return {onClose:f=>close=f, offClose:f=>{if(close===f)close=undefined},onError:f=>error=f,offError:f=>{if(error===f)error=undefined},
          load:()=>Promise.resolve(), show:()=>{setTimeout(()=>{close?.({isEnded:ended});close?.({isEnded:ended})},800);return Promise.resolve()},destroy:()=>Promise.resolve()};
      }
    };
  })();''')
  page=ctx.new_page();page.on('pageerror',lambda e:r['errors'].append(str(e)));page.goto(origin)
  page.wait_for_function('typeof globalThis.returnlineSnapshot==="function"',timeout=60000)
  snap=lambda:page.evaluate('globalThis.returnlineSnapshot()')
  def tap(id):
   b=next(b for b in snap()['buttons'] if b['id']==id);page.touchscreen.tap(b['x']+b['w']/2,b['y']+b['h']/2);page.wait_for_timeout(350)
  tap('drill');page.wait_for_function('returnlineSnapshot().phase==="dead"',timeout=90000)
  assert snap()['adAvailable'];tap('revive');page.wait_for_timeout(1000)
  assert snap()['phase']=='dead' and not snap()['reviveUsed'];r['checks'].append('cancel-no-reward')
  tap('revive');page.wait_for_timeout(1000);s=snap()
  assert s['phase']=='paused' and s['reviveUsed'] and s['player']['hp']==60 and s['player']['invulnerable']==3
  assert page.evaluate('fixtureAdCount()')==2;r['checks'].append('completed-close-revives-once-and-waits-paused')
  page.screenshot(path=str(a.out/'fixture-revived.png'));tap('resume')
  page.wait_for_function('returnlineSnapshot().phase==="dead"',timeout=90000)
  assert not any(b['id']=='revive' for b in snap()['buttons']);r['checks'].append('no-second-revive-in-same-run')
  tap('restart');page.wait_for_function('returnlineSnapshot().phase==="dead"',timeout=90000)
  tap('revive');tap('restart');page.wait_for_timeout(1100)
  assert snap()['phase']=='playing' and not snap()['reviveUsed'];r['checks'].append('late-completion-cannot-revive-new-run')
  assert not r['errors'];r['status']='passed';browser.close()
finally:(a.out/'receipt.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(r,ensure_ascii=False))
