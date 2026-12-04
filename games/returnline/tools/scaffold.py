"""Create independent scene/settings from installed Creator's stock 2D template.
Existing scene/package/settings are never overwritten. No other game is read.
"""
import argparse, json, uuid, shutil, base64, wave, math, struct
from pathlib import Path
p = argparse.ArgumentParser(); p.add_argument('--creator-resources', type=Path, required=True); args = p.parse_args()
root = Path(__file__).resolve().parents[1]
def write_new(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open('x', encoding='utf8') as f: json.dump(obj, f, ensure_ascii=False, indent=2); f.write('\n')
assets = root / 'assets'; assets.mkdir(exist_ok=True)
script_meta = assets / 'Returnline.ts.meta'
if not script_meta.exists(): write_new(script_meta, {'ver':'4.0.24','importer':'typescript','imported':True,'uuid':str(uuid.uuid4()),'files':[],'subMetas':{},'userData':{}})
script_uuid = json.loads(script_meta.read_text())['uuid']; h = script_uuid.replace('-', '')
# Creator's component class ID uses the 23-character, five-hex-prefix encoding.
alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
compressed = h[:5] + ''.join(alphabet[int(h[i:i+3], 16) >> 6] + alphabet[int(h[i:i+3], 16) & 63] for i in range(5, 32, 3))
scene_file = assets / 'Main.scene'
if not scene_file.exists():
    source = args.creator_resources / 'resources/3d/engine/editor/assets/default_file_content/scene/scene-2d.scene'
    scene = json.loads(source.read_text(encoding='utf8'))
    for obj in scene:
        if '_id' in obj: obj['_id'] = str(uuid.uuid4())
    scene[0]['_name'] = scene[1]['_name'] = 'Main'
    scene[2]['_lpos'].update(x=195,y=422)
    scene[5]['_contentSize'].update(width=390,height=844)
    scene[4]['_color'].update(r=9,g=15,b=30)
    scene[7]['_top'] = scene[7]['_bottom'] = 0
    scene[2]['_components'].append({'__id__':len(scene)})
    scene.append({'__type__':compressed,'_name':'','_objFlags':0,'node':{'__id__':2},'_enabled':True,'__prefab':None,'_id':str(uuid.uuid4())})
    write_new(scene_file, scene)
    write_new(assets / 'Main.scene.meta', {'ver':'1.1.50','importer':'scene','imported':True,'uuid':str(uuid.uuid4()),'files':['.json'],'subMetas':{},'userData':{}})
settings = root / 'settings/v2/packages'; settings.mkdir(parents=True, exist_ok=True)
if not (settings / 'engine.json').exists(): shutil.copyfile(args.creator_resources / 'templates/empty-2d/settings/v2/packages/engine.json', settings / 'engine.json')
if not (settings / 'project.json').exists(): write_new(settings / 'project.json', {'__version__':'1.0.6','general':{'designResolution':{'width':390,'height':844,'fitWidth':True,'fitHeight':True}}})
if not (root / 'tsconfig.json').exists(): write_new(root / 'tsconfig.json', {'extends':'./temp/tsconfig.cocos.json','compilerOptions':{'strict':True,'allowJs':True}})
audio = assets / 'resources/audio'; audio.mkdir(parents=True, exist_ok=True)
for name, start, end, length in [('rewind',800,150,.23),('hit',160,60,.13),('upgrade',500,1100,.25)]:
    dest = audio / (name+'.wav')
    if dest.exists(): continue
    rate = 22050; frames = bytearray(); phase = 0
    for i in range(int(rate*length)):
        t = i / rate; phase += 2*math.pi*(start+(end-start)*t/length)/rate
        envelope = min(1,t/.008)*(1-t/length)**2
        frames.extend(struct.pack('<h',int(math.sin(phase)*envelope*9000)))
    with wave.open(str(dest),'wb') as f: f.setparams((1,2,rate,0,'NONE','not compressed')); f.writeframes(frames)
print('Independent stock-template scene and synthesized audio ready:', root)
