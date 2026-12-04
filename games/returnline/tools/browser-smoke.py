"""Real touch-only Web build acceptance. Reads only returnlineSnapshot()."""
import argparse, json, math, time, os
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--port',type=int,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--play-seconds',type=int,default=20);a=p.parse_args()
a.out.mkdir(parents=True,exist_ok=False)
report={'status':'failed','errors':[],'engineWarnings':[],'checks':[],'offOrigin':0,'adLive':'not_tested','phone':'not_tested'}
origin=f'http://127.0.0.1:{a.port}'
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='/usr/bin/google-chrome',chromium_sandbox=True,args=['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  context=browser.new_context(viewport={'width':390,'height':844},device_scale_factor=1,is_mobile=True,has_touch=True,locale='zh-CN',service_workers='block')
  def route(r):
   u=urlsplit(r.request.url)
   if u.netloc==urlsplit(origin).netloc or u.scheme in ('blob','data'):r.continue_()
   else:report['offOrigin']+=1;r.abort()
  context.route('**/*',route)
  page=context.new_page();page.on('pageerror',lambda e:report['errors'].append(str(e)))
  def console(m):
   if m.type=='error':
    key='engineWarnings' if m.text.startswith('Ignored attempt to cancel a touchcancel event with cancelable=false') else 'errors'
    report[key].append(m.text)
  page.on('console',console)
  page.goto(origin);page.wait_for_function('typeof globalThis.returnlineSnapshot === "function"',timeout=90000)
  snap=lambda:page.evaluate('globalThis.returnlineSnapshot()')
  def tap(id):
   b=next(b for b in snap()['buttons'] if b['id']==id);page.touchscreen.tap(b['x']+b['w']/2,b['y']+b['h']/2);page.wait_for_timeout(650 if id in ('home','tutorial','drill','restart','confirm-home') else 350)
  def shot(name):page.screenshot(path=str(a.out/f'{name}.png'))
  assert snap()['phase']=='home';shot('01-home');report['checks'].append('actual-home')
  tap('drill');assert snap()['phase']=='playing';shot('02-playing')
  cdp=context.new_cdp_session(page)
  active_touch=False
  def touch(kind,points):
   global active_touch
   if kind in ('touchEnd','touchCancel') and not active_touch:return
   cdp.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':points})
   active_touch=bool(points)
  def finger(x,y,id=1):return {'x':x,'y':y,'id':id,'radiusX':5,'radiusY':5,'force':1}
  touch('touchStart',[finger(90,727)]);touch('touchMove',[finger(134,727)]);page.wait_for_timeout(1300)
  touch('touchEnd',[]);m=snap();assert m['player']['x']>210;assert len(m['trail'])>3
  before=m['rewind']['count'];tap('rewind');page.wait_for_timeout(450);assert snap()['rewind']['count']==before+1
  report['checks'].append('real-touch-move-and-rewind');shot('03-rewind')
  tap('pause');paused=snap();assert paused['phase']=='paused';page.wait_for_timeout(900);assert snap()['time']==paused['time'];shot('04-pause')
  tap('resume');assert snap()['phase']=='playing';report['checks'].append('pause-resume-freezes-time')
  touch('touchStart',[finger(90,727)]);touch('touchMove',[finger(120,710)]);page.wait_for_timeout(100);touch('touchCancel',[]);page.wait_for_timeout(100)
  assert snap()['phase']=='paused' and snap()['joystick']=={'x':0,'y':0};tap('resume');report['checks'].append('touch-cancel-clears-and-pauses')
  # Survive with actual multi-touch movement and occasional rewind; no state writes.
  deadline=time.monotonic()+a.play_seconds;chosen=0
  while time.monotonic()<deadline:
   m=snap()
   if m['phase']=='upgrade':
    touch('touchEnd',[]);shot(f'upgrade-{chosen}');tap('upgrade-'+m['choices'][0]);chosen+=1;continue
   if m['phase'] in ('dead','won'):break
   if m['phase']=='paused':tap('resume');continue
   t=m['time'];angle=t*.55;dx=math.cos(angle)*38;dy=math.sin(angle)*38
   touch('touchStart',[finger(90,727)]);touch('touchMove',[finger(90+dx,727+dy)])
   page.wait_for_timeout(180)
   if m['rewind']['cooldown']<=0 and len(m['trail'])>12:
    touch('touchStart',[finger(90+dx,727+dy),finger(303,728,2)]);page.wait_for_timeout(60)
   touch('touchEnd',[])
  touch('touchEnd',[]);shot('05-combat');report['combat']=snap();report['checks'].append('bounded-real-touch-combat')
  if snap()['phase']=='playing':tap('pause')
  if snap()['phase']=='upgrade':tap('upgrade-'+snap()['choices'][0]);tap('pause')
  if snap()['phase'] in ('paused','dead','won'):tap('home')
  if snap().get('exitConfirmation'):tap('confirm-home')
  assert snap()['phase']=='home';profile=snap()['profile'];page.reload();page.wait_for_function('typeof globalThis.returnlineSnapshot === "function"',timeout=60000)
  assert snap()['profile']==profile;report['checks'].append('reload-persisted-records')
  tap('drill');assert snap()['score']==0 and not snap()['reviveUsed'];report['checks'].append('restart-reset')
  # Idle death proves failure is reachable, without calling internal damage methods.
  deadline=time.monotonic()+100
  while time.monotonic()<deadline:
   m=snap()
   if m['phase']=='dead':break
   if m['phase']=='upgrade':tap('upgrade-'+m['choices'][0])
   page.wait_for_timeout(300)
  assert snap()['phase']=='dead','idle-death not reached';shot('06-death');report['checks'].append('death-reachable')
  assert not snap()['adAvailable'] and not snap()['reviveUsed'];report['checks'].append('no-fake-ad-reward-on-web')
  tap('restart');assert snap()['phase']=='playing' and snap()['score']==0 and snap()['player']['hp']==snap()['player']['maxHp'];report['checks'].append('free-retry-after-death')
  tap('pause');shot('07-final-paused')
  assert not report['errors'] and report['offOrigin']==0,report['errors']
  report['status']='passed';browser.close()
finally:
 (a.out/'receipt.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'status':report['status'],'checks':report['checks']},ensure_ascii=False))
