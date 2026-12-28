# Convex decomposition (CoACD) of the props that need more than one hull. In: raw/work/*.json  Out: raw/work/*.hulls.json
import sys, json, glob, os, numpy as np, coacd
from concurrent.futures import ProcessPoolExecutor
def run(f):
    o = f.replace('.json', '.hulls.json')
    d = json.load(open(f)); m = coacd.Mesh(np.array(d['v']).reshape(-1, 3), np.array(d['i']).reshape(-1, 3))
    coacd.set_log_level('error')
    parts = coacd.run_coacd(m, threshold=0.06, max_convex_hull=d['n'], preprocess_mode='on', preprocess_resolution=40, resolution=1200, mcts_nodes=12, mcts_iterations=60, mcts_max_depth=2, seed=1)
    json.dump([np.array(p[0]).round(5).tolist() for p in parts], open(o, 'w')); return os.path.basename(f), len(parts)
if __name__ == '__main__':
    fs = [f for f in glob.glob('raw/work/*.json') if not f.endswith('.hulls.json') and not os.path.exists(f.replace('.json', '.hulls.json'))]
    with ProcessPoolExecutor(3) as ex:
        for r in ex.map(run, fs): print(*r, flush=True)
