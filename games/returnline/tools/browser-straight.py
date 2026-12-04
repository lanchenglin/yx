"""Real-input acceptance: the target follows the lookback-window history (default 4s);
the flash remains straight. Uses the real non-attacking tutorial for timing checks,
never injects gameplay state.
"""
import argparse,json,math,time
from pathlib import Path
from playwright.sync_api import sync_playwright
p=argparse.ArgumentParser();p.add_argument('--port',type=int,required=True);p.add_argument('--out',type=Path,required=True);p.add_argument('--lookback',type=int,default=4,help='expected lookback window in seconds');a=p.parse_args();a.out.mkdir(exist_ok=False)
L=a.lookback
r={'status':'failed','checks':[],'errors':[],'samples':[]}
try:
 with sync_playwright() as pw:
  browser=pw.chromium.launch(executable_path='/usr/bin/google-chrome',chromium_sandbox=True,args=['--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
  context=browser.new_context(viewport={'width':390,'height':844},has_touch=True,is_mobile=True,service_workers='block')
  origin=f'http://127.0.0.1:{a.port}';context.route('**/*',lambda q:q.continue_() if q.request.url.startswith(origin+'/') else q.abort())
  page=context.new_page();page.on('pageerror',lambda e:r['errors'].append(str(e)));page.goto(origin);page.wait_for_function('typeof returnlineSnapshot==="function"',timeout=60000)
  snap=lambda:page.evaluate('returnlineSnapshot()')
  b=next(b for b in snap()['buttons'] if b['id']=='tutorial');page.touchscreen.tap(b['x']+b['w']/2,b['y']+b['h']/2);page.wait_for_timeout(650)
  assert snap()['lookbackSeconds']==L and snap()['returnAnchor']=={'x':180,'y':320}
  def validate_history(s):
   if s['rewind']['active']:return
   rows=s['trail'];cut=s['time']-L;expected=rows[0]
   for aa,bb in zip(rows,rows[1:]):
    if aa['t']<=cut<=bb['t']:
     u=(cut-aa['t'])/(bb['t']-aa['t']);expected={'x':aa['x']+(bb['x']-aa['x'])*u,'y':aa['y']+(bb['y']-aa['y'])*u};break
   assert math.hypot(expected['x']-s['returnAnchor']['x'],expected['y']-s['returnAnchor']['y'])<.1
  def go(key,seconds):page.keyboard.down(key);page.wait_for_timeout(int(seconds*1000));page.keyboard.up(key)
  go('ArrowRight',.8);go('ArrowUp',.9)
  s=snap();validate_history(s);assert len(s['trail'])>10 and len(s['attackPath'])==2;r['checks'].append('historical-L-walk-with-straight-attack');page.screenshot(path=str(a.out/'lookback-line.png'))
  page.wait_for_function(f'returnlineSnapshot().time>{L + 1.2}',timeout=10000)
  s=snap();validate_history(s);assert math.hypot(s['returnAnchor']['x']-180,s['returnAnchor']['y']-320)>20;r['checks'].append('target-moves-after-lookback-window')
  before=s['time'];page.keyboard.press('Escape');page.wait_for_timeout(100);paused=snap();page.wait_for_timeout(500);assert snap()['returnAnchor']==paused['returnAnchor'] and snap()['time']==paused['time'];page.keyboard.press('Escape');r['checks'].append('pause-freezes-history')
  page.wait_for_timeout(int((L + 0.6)*1000));s=snap();validate_history(s);assert math.hypot(s['returnAnchor']['x']-s['player']['x'],s['returnAnchor']['y']-s['player']['y'])<.1 and not s['attackPath'];r['checks'].append('idle-beyond-lookback-converges-no-stale-fixed-point')
  go('ArrowLeft',1.3);go('ArrowDown',1.1);s=snap();validate_history(s);start=s['player'];end=s['returnAnchor'];assert len(s['attackPath'])==2
  page.keyboard.press('Space');deadline=time.monotonic()+2
  while time.monotonic()<deadline:
   s=snap();r['samples'].append({'x':s['player']['x'],'y':s['player']['y'],'active':s['rewind']['active']})
   if s['rewind']['active']:assert s['returnAnchor']==end
   else:break
   page.wait_for_timeout(12)
  dx=end['x']-start['x'];dy=end['y']-start['y'];length=math.hypot(dx,dy)
  assert any(v['active'] for v in r['samples']);assert all(abs((v['x']-start['x'])*dy-(v['y']-start['y'])*dx)/length<.01 for v in r['samples'])
  assert math.hypot(s['player']['x']-end['x'],s['player']['y']-end['y'])<.01;r['checks'].append('locked-endpoint-and-collinear-flight')
  assert len(s['trail'])>L*30-3;r['checks'].append('arrival-preserves-lookback-history')
  if s['phase']=='playing':page.keyboard.press('Escape')
  page.screenshot(path=str(a.out/'arrival.png'));assert not r['errors'];r['status']='passed';browser.close()
finally:(a.out/'receipt.json').write_text(json.dumps(r,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'status':r['status'],'checks':r['checks']},ensure_ascii=False))
