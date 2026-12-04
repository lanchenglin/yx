"""Complete the visible instructional level via real touch. Never mutates game state."""
import argparse,json,time,math
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--port',type=int,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--lookback',type=int,default=4,help='expected lookback window in seconds');a=p.parse_args();a.out.mkdir(exist_ok=False)
r={'status':'failed','errors':[],'checks':[]}
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='/usr/bin/google-chrome',chromium_sandbox=True,args=['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  ctx=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,service_workers='block')
  origin=f'http://127.0.0.1:{a.port}';ctx.route('**/*',lambda q:q.continue_() if q.request.url.startswith(origin+'/') else q.abort())
  page=ctx.new_page();page.on('pageerror',lambda e:r['errors'].append(str(e)));page.goto(origin);page.wait_for_function('typeof returnlineSnapshot==="function"',timeout=60000)
  snap=lambda:page.evaluate('returnlineSnapshot()')
  def tap(id):
   b=next(b for b in snap()['buttons'] if b['id']==id);page.touchscreen.tap(b['x']+b['w']/2,b['y']+b['h']/2);page.wait_for_timeout(650 if id in ('home','tutorial','drill','confirm-home') else 350)
  def shot(name):page.screenshot(path=str(a.out/(name+'.png')))
  baseline=snap()['profile'];shot('home')
  b=next(b for b in snap()['buttons'] if b['id']=='tutorial');x=b['x']+b['w']/2;y=b['y']+b['h']/2
  page.touchscreen.tap(x,y);page.touchscreen.tap(x,y);page.wait_for_timeout(650)
  assert snap()['mode']=='tutorial';r['checks'].append('repeated-entry-touch-cannot-skip-tutorial');shot('tutorial-move')
  cdp=ctx.new_cdp_session(page)
  def finger(x,y):return {'x':x,'y':y,'id':1,'radiusX':5,'radiusY':5,'force':1}
  def go(x,y):
   cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[finger(90,727)]});deadline=time.monotonic()+8
   try:
    while time.monotonic()<deadline:
     s=snap();dx=x-s['player']['x'];dy=y-s['player']['y'];d=math.hypot(dx,dy)
     if d<2:return
     scale=40/max(20,d);cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[finger(90+dx*scale,727+dy*scale)]});page.wait_for_timeout(25)
    raise AssertionError('touch waypoint timeout')
   finally:cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
  # Actual walking history begins below the target; cut diagonally around it, then step
  # behind it, so the whole route stays inside the lookback window.
  go(118,150);go(180,150)
  s=snap();assert s['tutorialStep']=='rear' and len(s['attackPath'])==2 and s['lookbackSeconds']==a.lookback
  assert s['returnAnchor']['y']>220,'target must be genuine recorded history below the dummy'
  assert any(q['backstab'] for q in s['preview']);shot('rear-ready');r['checks'].append('tutorial-target-is-real-lookback-history');tap('rewind')
  page.wait_for_function('returnlineSnapshot().phase==="won"',timeout=5000);s=snap();shot('tutorial-win')
  assert s['tutorialStep']=='done' and s['score']==0 and s['kills']==0 and s['tutorialDone'];r['checks'].append('real-touch-rear72-completes-tutorial')
  for key in ('runs','wins','bestScore','bestSeconds','bestCombo'):assert s['profile'][key]==baseline[key]
  r['checks'].append('tutorial-does-not-farm-combat-records')
  tap('home');page.reload();page.wait_for_function('typeof returnlineSnapshot==="function"',timeout=60000)
  assert snap()['tutorialDone'];r['checks'].append('tutorial-completion-persists')
  tap('drill');page.wait_for_timeout(1500);tap('pause');saved=snap();tap('home');assert snap()['exitConfirmation'];shot('exit-confirm')
  tap('keep-playing');assert snap()['phase']=='paused';assert snap()['time']==saved['time'];r['checks'].append('exit-confirm-cancel-keeps-run')
  tap('home');tap('confirm-home');assert snap()['phase']=='home';r['checks'].append('exit-confirm-finishes-once')
  assert not r['errors'];r['status']='passed';browser.close()
finally:(a.out/'receipt.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(r,ensure_ascii=False))
