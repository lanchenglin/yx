"""Real keyboard inputs + read-only game snapshot: find and execute a rear strike.
No seeded state injection, internal mutators, artificial damage or time acceleration.
"""
import argparse,json,math,time
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--port',type=int,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--armored',action='store_true');a=p.parse_args();a.out.mkdir(exist_ok=False)
r={'status':'failed','checks':[],'errors':[],'backstab':None}
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='/usr/bin/google-chrome',chromium_sandbox=True,args=['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  ctx=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,service_workers='block')
  origin=f'http://127.0.0.1:{a.port}'
  ctx.route('**/*',lambda route:route.continue_() if route.request.url.startswith(origin+'/') else route.abort())
  page=ctx.new_page();page.on('pageerror',lambda e:r['errors'].append(str(e)));page.goto(origin)
  page.wait_for_function('typeof returnlineSnapshot==="function"',timeout=60000)
  snap=lambda:page.evaluate('returnlineSnapshot()')
  def tap(id):
   b=next(b for b in snap()['buttons'] if b['id']==id);page.touchscreen.tap(b['x']+b['w']/2,b['y']+b['h']/2)
  assert snap()['title']=='逆袭突围' and snap()['skillName']=='闪回';page.screenshot(path=str(a.out/'renamed-home.png'));r['checks'].append('renamed-title-and-skill')
  tap('drill');held=set()
  def steer(dx,dy):
   target=set()
   if dx>.25:target.add('ArrowRight')
   if dx<-.25:target.add('ArrowLeft')
   if dy>.25:target.add('ArrowDown')
   if dy<-.25:target.add('ArrowUp')
   for k in held-target:page.keyboard.up(k)
   for k in target-held:page.keyboard.down(k)
   held.clear();held.update(target)
  deadline=time.monotonic()+120;tries=0;target_id=None
  while time.monotonic()<deadline:
   s=snap()
   if (s['armorBreakKills'] if a.armored else s['backstabCount'])>0:
    steer(0,0);page.keyboard.press('Escape');page.wait_for_timeout(80)
    r['backstab']=snap();page.screenshot(path=str(a.out/'actual-backstab.png'));r['checks'].append('real-input-rear-hit-and-feedback');break
   if s['phase']=='dead':steer(0,0);tap('restart');target_id=None;tries+=1;continue
   if s['phase']=='upgrade':steer(0,0);tap('upgrade-'+s['choices'][0]);continue
   if s['phase']=='paused':tap('resume');continue
   if s['rewind']['active']:page.wait_for_timeout(40);continue
   rear=[v for v in s['preview'] if v['backstab']]
   if rear and s['rewind']['cooldown']<=0:
    steer(0,0)
    if 'rear-preview' not in r['checks']:
     page.screenshot(path=str(a.out/'rear-preview.png'));r['checks'].append('rear-preview')
    page.keyboard.press('Space');page.wait_for_timeout(45);continue
   hero=s['player'];enemies=s['enemies']
   armor=next((e for e in enemies if e['kind']=='armored'),None) if a.armored else None
   target=armor or next((e for e in enemies if e['id']==target_id),None)
   if target is None and enemies:
    # Orbit around a slower target; passing its rear creates an immediate return opportunity.
    target=min(enemies,key=lambda e:math.hypot(e['x']-hero['x'],e['y']-hero['y'])+(30 if e['kind']=='turret' else 0));target_id=target['id']
   if target:
    dx=hero['x']-target['x'];dy=hero['y']-target['y'];d=max(1,math.hypot(dx,dy));ux=dx/d;uy=dy/d
    radial=max(-.8,min(.8,(58-d)/45));vx=-uy+ux*radial;vy=ux+uy*radial
    # Soft walls avoid pinning the orbit outside the arena.
    if hero['x']<35:vx+=1.5
    if hero['x']>325:vx-=1.5
    if hero['y']<35:vy+=1.5
    if hero['y']>465:vy-=1.5
    mag=max(1,math.hypot(vx,vy));steer(vx/mag,vy/mag)
   page.wait_for_timeout(65)
  r['attempts']=tries;r['final']=snap()
  assert r['backstab'] is not None,'No real backstab reached within bounded playtest'
  assert r['backstab']['backstabCount']>0
  assert '背击' in r['backstab']['notice'] or any(e['kind']=='backstab' for e in r['backstab']['effects'])
  assert not r['errors'];r['status']='passed';browser.close()
finally:(a.out/'receipt.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'status':r['status'],'checks':r['checks'],'attempts':r.get('attempts')},ensure_ascii=False))
