import json,sys,os,urllib.request
from concurrent.futures import ThreadPoolExecutor
UA={'User-Agent':'mirror-project/1.0'}
def get(u): return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=120).read()
def save(u,p):
    if os.path.exists(p): return
    os.makedirs(os.path.dirname(p),exist_ok=True); open(p,'wb').write(get(u))
jobs=[]
models="vintage_suitcase treasure_chest vintage_grandfather_clock_01 Rockingchair_01 wooden_ladder_02 wicker_basket_01 vintage_oil_lamp decorative_book_set_01 wooden_candlestick brass_candleholders Ukulele_01 old_bed_frame vintage_wooden_drawer_01 hanging_picture_frame_01 wooden_crate_02 dutch_ship_medium book_encyclopedia_set_01 carved_wooden_elephant spinning_wheel_01 wooden_lantern_01".split()
for m in models:
    f=json.loads(get('https://api.polyhaven.com/files/'+m))
    if 'gltf' not in f: print('no gltf',m); continue
    g=f['gltf']['1k']['gltf']
    jobs.append((g['url'],f'raw/ph/{m}/{m}.gltf'))
    for n,i in g['include'].items(): jobs.append((i['url'],f'raw/ph/{m}/{n}'))
for h in "spruit_sunrise umhlanga_sunrise salt_rock_beach_sunrise stierberg_sunrise signal_hill_sunrise kiara_8_sunset".split():
    f=json.loads(get('https://api.polyhaven.com/files/'+h)); jobs.append((f['hdri']['8k']['hdr']['url'],f'raw/hdr/{h}.hdr'))
ts=json.loads(get('https://api.polyhaven.com/assets?type=textures')); print([k for k in ts if any(x in k for x in('wood','plank','plaster'))])
for t in "old_wood_floor weathered_brown_planks worn_plaster_wall wood_table_worn dark_wood rough_linen brown_planks_03 medieval_wood".split():
    if t not in ts: print('no',t); continue
    f=json.loads(get('https://api.polyhaven.com/files/'+t))
    for k in('Diffuse','nor_gl','Rough'):
        if k in f: jobs.append((f[k]['2k']['jpg']['url'],f'raw/tex/{t}_{k}.jpg'))
def r(j):
    try: save(*j)
    except Exception as e: print(j,e)
with ThreadPoolExecutor(8) as ex: list(ex.map(r,jobs))
