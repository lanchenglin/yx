"""Bounded real-input survival playtest, not a forced-win script."""
import argparse,json,math,time
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--port',type=int,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--seconds',type=int,default=270);a=p.parse_args();a.out.mkdir(exist_ok=False)
r={'status':'failed','errors':[],'runs':[],'stages':[],'heavySeen':False,'heavyBackKills':0,'kind':'real-keyboard-no-state-writes'}
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='/usr/bin/google-chrome',chromium_sandbox=True,args=['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  ctx=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,service_workers='block');origin=f'http://127.0.0.1:{a.port}'
  ctx.route('**/*',lambda q:q.continue_() if q.request.url.startswith(origin+'/') else q.abort());page=ctx.new_page();page.on('pageerror',lambda e:r['errors'].append(str(e)));page.goto(origin);page.wait_for_function('typeof returnlineSnapshot==="function"',timeout=60000)
  snap=lambda:page.evaluate('returnlineSnapshot()')
  def tap(id):
   b=next(b for b in snap()['buttons'] if b['id']==id);page.touchscreen.tap(b['x']+b['w']/2,b['y']+b['h']/2)
  held=set()
  def steer(dx,dy):
   keys=set()
   if dx>.2:keys.add('ArrowRight')
   if dx<-.2:keys.add('ArrowLeft')
   if dy>.2:keys.add('ArrowDown')
   if dy<-.2:keys.add('ArrowUp')
   for k in held-keys:page.keyboard.up(k)
   for k in keys-held:page.keyboard.down(k)
   held.clear();held.update(keys)
  tap('drill');deadline=time.monotonic()+a.seconds;target_id=None;seen_boss=False
  while time.monotonic()<deadline:
   s=snap();r['heavySeen']|=any(e['kind']=='armored' for e in s['enemies']);r['heavyBackKills']=max(r['heavyBackKills'],s['armorBreakKills'])
   if s['stage'] not in r['stages']:r['stages'].append(s['stage']);page.screenshot(path=str(a.out/f'stage-{s["stage"]}.png'))
   if s['phase'] in ('dead','won'):
    steer(0,0);r['runs'].append({k:s[k] for k in ('phase','time','stage','score','kills','backstabCount','armorBreakKills','upgrades')});page.screenshot(path=str(a.out/f'run-{len(r["runs"])}-{s["phase"]}.png'))
    if s['phase']=='won':r['status']='won';break
    tap('restart');target_id=None;continue
   if s['phase']=='upgrade':
    steer(0,0);priority=['repair','hull','overdrive','quick_cycle','electric','afterglow','echo','supplies','magnet','thrusters','recharge','gun','wide_line','rapid_fire','long_memory']
    choice=min(s['choices'],key=lambda q:priority.index(q));tap('upgrade-'+choice);continue
   if s['phase']=='paused':tap('resume');continue
   if s['rewind']['active']:page.wait_for_timeout(40);continue
   player=s['player'];enemies=s['enemies'];boss=next((e for e in enemies if e['kind']=='boss'),None)
   if boss and not seen_boss:page.screenshot(path=str(a.out/'boss-encounter.png'));seen_boss=True
   preview=s['preview']
   if s['rewind']['cooldown']<=0 and preview:
    targets={q['enemyId'] for q in preview};high=any(q['backstab'] for q in preview) or len(preview)>=2 or (boss and boss['id'] in targets)
    near=min([math.hypot(e['x']-player['x'],e['y']-player['y'])-e['r'] for e in enemies]+[100])<30
    if high or near:
     page.keyboard.press('Space');page.wait_for_timeout(40);continue
   # Follow a moderate-radius orbit around the priority threat and score eight candidate moves.
   target=next((e for e in enemies if e['id']==target_id),None)
   if target is None or boss:
    target=boss or min(enemies,key=lambda e:math.hypot(e['x']-player['x'],e['y']-player['y'])+(15 if e['kind']=='armored' else 0),default=None)
    target_id=target['id'] if target else None
   if not target:steer(0,0);page.wait_for_timeout(70);continue
   dx=player['x']-target['x'];dy=player['y']-target['y'];d=max(1,math.hypot(dx,dy));ux=dx/d;uy=dy/d
   radius=62 if target['kind']!='boss' else 90;radial=max(-1,min(1,(radius-d)/40));desired=(-uy+ux*radial,ux+uy*radial)
   candidates=[]
   for ix,iy in [(1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)]:
    mag=math.hypot(ix,iy);vx=ix/mag;vy=iy/mag;nx=player['x']+vx*23;ny=player['y']+vy*23
    score=vx*desired[0]+vy*desired[1]
    if nx<20 or nx>340 or ny<20 or ny>480:score-=20
    for e in enemies:
     dist=math.hypot(nx-e['x'],ny-e['y'])-e['r']
     if dist<45:score-=(45-dist)/10
     if e['windup']>0 and e['kind'] in ('charger','boss'):
      # Stay away from the locked future dash segment.
      ax=e['aimX']-e['x'];ay=e['aimY']-e['y'];den=ax*ax+ay*ay
      u=max(0,min(1,((nx-e['x'])*ax+(ny-e['y'])*ay)/max(1,den)))
      if math.hypot(nx-e['x']-ax*u,ny-e['y']-ay*u)<25:score-=5
    for b in s['bullets']:
     if b['enemy'] and math.hypot(nx-b['x']-b['vx']*.15,ny-b['y']-b['vy']*.15)<24:score-=5
    candidates.append((score,vx,vy))
   _,vx,vy=max(candidates);steer(vx,vy);page.wait_for_timeout(65)
  steer(0,0);s=snap()
  if s['phase']=='playing':page.keyboard.press('Escape');page.wait_for_timeout(60)
  r['final']=snap();page.screenshot(path=str(a.out/'final.png'))
  if r['status']!='won':r['status']='partial-no-full-win'
  assert not r['errors'];browser.close()
finally:(a.out/'receipt.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:r[k] for k in ('status','stages','heavySeen','heavyBackKills','runs')},ensure_ascii=False))
