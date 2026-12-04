"""Real touch + read-only snapshot: a gameplay toast is drawn while playing but not
on top of the result screen. The player simply stands still until the run ends."""
import argparse,json,time
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--port',type=int,required=True);p.add_argument('--out',type=Path,required=True);a=p.parse_args();a.out.mkdir(exist_ok=False)
r={'status':'failed','checks':[],'errors':[],'playing':[],'playingShown':[],'atDeath':None}
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='/usr/bin/google-chrome',chromium_sandbox=True,args=['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  ctx=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,service_workers='block')
  origin=f'http://127.0.0.1:{a.port}';ctx.route('**/*',lambda q:q.continue_() if q.request.url.startswith(origin+'/') else q.abort())
  page=ctx.new_page();page.on('pageerror',lambda e:r['errors'].append(str(e)));page.goto(origin);page.wait_for_function('typeof returnlineSnapshot==="function"',timeout=60000)
  snap=lambda:page.evaluate('returnlineSnapshot()')
  b=next(b for b in snap()['buttons'] if b['id']=='drill');page.touchscreen.tap(b['x']+b['w']/2,b['y']+b['h']/2);page.wait_for_timeout(650)
  assert snap()['phase']=='playing' and snap()['notice']=='';page.screenshot(path=str(a.out/'start.png'))
  # Observe first, assert afterwards: the receipt keeps what the build actually did.
  # Once armour is low, keep pressing the rewind key while standing still: the track
  # is too short, so every press re-arms the "walk first" toast until the run ends.
  deadline=time.monotonic()+45;first=None
  while time.monotonic()<deadline:
   s=snap()
   if s['phase'] in ('dead','won'):
    first=s;page.screenshot(path=str(a.out/'result.png'));break
   if s['phase']=='playing' and s['player']['hp']<=30 and s['rewind']['cooldown']<=0 and not s['attackPath']:page.keyboard.press('Space')
   if s['phase']=='playing' and s['notice']:
    if s['notice'] not in r['playing']:
     r['playing'].append(s['notice']);page.screenshot(path=str(a.out/f'notice-{len(r["playing"])}.png'))
    r['playingShown'].append(s.get('noticeShown'))
   page.wait_for_timeout(60)
  assert first is not None,'standing still did not end the run in time'
  r['atDeath']={'phase':first['phase'],'time':first['time'],'notice':first['notice'],'noticeShown':first.get('noticeShown')}
  assert r['playing'],'no gameplay toast appeared';assert all(v is True for v in r['playingShown']);r['checks'].append('toast-drawn-while-playing')
  assert first['notice'],'no toast was pending at the result screen (vacuous run)';assert first.get('noticeShown') is False
  r['checks'].append('pending-toast-hidden-on-result-screen')
  assert not r['errors'];r['status']='passed';browser.close()
finally:(a.out/'receipt.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:r[k] for k in ('status','checks','playing','atDeath')},ensure_ascii=False))
