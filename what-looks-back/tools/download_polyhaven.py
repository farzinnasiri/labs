# Poly Haven inputs (CC0) for tools/hall.py and tools/worlds.py
import json,os,urllib.request
from concurrent.futures import ThreadPoolExecutor
get=lambda u:urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'mirror-project/2.0'}),timeout=180).read()
def save(j):
    u,p=j
    try:
        if not os.path.exists(p): os.makedirs(os.path.dirname(p),exist_ok=True); open(p,'wb').write(get(u))
    except Exception as e: print(j,e)
jobs=[]
for m in "Lantern_01 wooden_lantern_01 brass_goblets GothicCabinet_01 WoodenChair_01 gothic_statue dutch_ship_medium".split():
    f=json.loads(get('https://api.polyhaven.com/files/'+m))
    if 'gltf' not in f: print('no gltf',m); continue
    g=f['gltf']['1k']['gltf']; jobs.append((g['url'],f'raw/ph/{m}/{m}.gltf')); jobs+=[(i['url'],f'raw/ph/{m}/{n}') for n,i in g['include'].items()]
for h in "belfast_sunset_puresky".split(): jobs.append((json.loads(get('https://api.polyhaven.com/files/'+h))['hdri']['8k']['hdr']['url'],f'raw/hdr/{h}.hdr'))
for t in "medieval_blocks_03 castle_brick_07 monastery_stone_floor stone_tiles_02 medieval_blocks_05 large_sandstone_blocks".split():
    f=json.loads(get('https://api.polyhaven.com/files/'+t)); jobs+=[(f[k]['2k']['jpg']['url'],f'raw/tex/{t}_{k}.jpg') for k in('Diffuse','nor_gl') if k in f]
with ThreadPoolExecutor(8) as ex: list(ex.map(save,jobs))
print('done')
