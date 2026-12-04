"""Real keyboard input + read-only snapshot: experience beads drop, pop, get labelled,
then fly over and add experience when the player approaches. No state injection."""
import argparse,json,math,time
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--port',type=int,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--build',default='returnline-0.8.0');a=p.parse_args();a.out.mkdir(exist_ok=False)
r={'status':'failed','checks':[],'errors':[],'drops':0,'attempts':0}
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='/usr/bin/google-chrome',chromium_sandbox=True,args=['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  ctx=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,service_workers='block')
  origin=f'http://127.0.0.1:{a.port}';ctx.route('**/*',lambda q:q.continue_() if q.request.url.startswith(origin+'/') else q.abort())
  page=ctx.new_page();page.on('pageerror',lambda e:r['errors'].append(str(e)));page.goto(origin);page.wait_for_function('typeof returnlineSnapshot==="function"',timeout=60000)
  snap=lambda:page.evaluate('returnlineSnapshot()')
  def tap(id):
   b=next(b for b in snap()['buttons'] if b['id']==id);page.touchscreen.tap(b['x']+b['w']/2,b['y']+b['h']/2);page.wait_for_timeout(350)
  held=set()
  def steer(dx,dy):
   keys=set()
   if dx>.25:keys.add('ArrowRight')
   if dx<-.25:keys.add('ArrowLeft')
   if dy>.25:keys.add('ArrowDown')
   if dy<-.25:keys.add('ArrowUp')
   for k in held-keys:page.keyboard.up(k)
   for k in keys-held:page.keyboard.down(k)
   held.clear();held.update(keys)
  def housekeeping(s):
   # Only real UI taps: take an offered upgrade, resume, or restart after a death.
   if s['phase']=='upgrade':steer(0,0);tap('upgrade-'+s['choices'][0]);return True
   if s['phase']=='paused':tap('resume');return True
   if s['phase']=='dead':steer(0,0);r['attempts']+=1;tap('restart');return True
   return False
  assert snap()['build']==a.build;tap('drill')
  def far(s,q):return math.hypot(q['x']-s['player']['x'],q['y']-s['player']['y'])>s['magnetRadius']+10
  # 1. Keep away from enemies so the auxiliary gun kills them at range and the
  #    first bead stays on the floor instead of being collected at once.
  tag=None;deadline=time.monotonic()+75;s=None
  while time.monotonic()<deadline:
   s=snap();r['drops']=max(r['drops'],sum(1 for e in s['effects'] if e['kind']=='drop'))
   if housekeeping(s):continue
   if tag is None:tag=s['xpTagId']
   if tag is not None and any(q['id']==tag for q in s['pickups']) and far(s,next(q for q in s['pickups'] if q['id']==tag)):break
   hero=s['player'];near=min(s['enemies'],key=lambda e:math.hypot(e['x']-hero['x'],e['y']-hero['y']),default=None)
   best=(-1e9,0,0)
   for ix,iy in [(1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1),(0,0)]:
    mag=max(1,math.hypot(ix,iy));vx,vy=ix/mag,iy/mag;nx,ny=hero['x']+vx*40,hero['y']+vy*40
    if nx<22 or nx>338 or ny<22 or ny>478:continue
    score=10 if (vx,vy)==(0,0) else 0
    for e in s['enemies']:
     d=math.hypot(nx-e['x'],ny-e['y']);score+=min(d,170)/50-(90 if d<70 else 0)
    best=max(best,(score,vx,vy))
   steer(best[1],best[2]);page.wait_for_timeout(60)
  steer(0,0);s=snap()
  assert tag is not None and r['drops']>=1,'no experience drop observed';r['checks'].append('bead-drops-with-pop-ring')
  bead=next((q for q in s['pickups'] if q['id']==tag),None);assert bead and far(s,bead),'labelled bead was not left on the floor'
  assert all(q['value']>=1 for q in s['pickups']) and s['magnetRadius']==60
  page.screenshot(path=str(a.out/'beads.png'));r['labelled']={'id':tag,'x':bead['x'],'y':bead['y'],'others':len(s['pickups'])-1,'time':s['time']};r['checks'].append('first-drop-carries-experience-label')
  # 2. Walk to the labelled bead: inside the magnet radius it flies over and adds XP.
  before=snap();xp0=before['xp'];level0=before['level'];deadline=time.monotonic()+20;pulled=False
  while time.monotonic()<deadline:
   s=snap()
   if housekeeping(s):continue
   if s['xp']>xp0 or s['level']>level0:break
   target=next((q for q in s['pickups'] if q['id']==tag),None);assert target,'labelled bead vanished without being collected'
   dx=target['x']-s['player']['x'];dy=target['y']-s['player']['y'];d=max(1,math.hypot(dx,dy))
   if not pulled and d<=s['magnetRadius']:pulled=True;page.screenshot(path=str(a.out/'pull.png'))
   steer(dx/d,dy/d);page.wait_for_timeout(40)
  steer(0,0);s=snap()
  assert s['xp']>xp0 or s['level']>level0,'approach did not add experience';r['checks'].append('approach-pulls-bead-and-adds-experience')
  assert all(q['id']!=tag for q in s['pickups']) and s['xpTagId']==tag,'label moved to another bead';r['checks'].append('label-ends-once-collected')
  r['after']={'xp':s['xp'],'level':s['level'],'pickupsLeft':len(s['pickups']),'pulledScreenshot':pulled,'time':s['time']}
  if s['phase']=='playing':page.keyboard.press('Escape')
  page.wait_for_timeout(80);page.screenshot(path=str(a.out/'after.png'))
  assert not r['errors'];r['status']='passed';browser.close()
finally:(a.out/'receipt.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({k:r[k] for k in ('status','checks','drops','attempts')},ensure_ascii=False))
