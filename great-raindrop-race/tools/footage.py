"""Turn a night bus ride into the view from the back seat.

Reads raw/shinagawa.mp4 (see CREDITS.md) and writes public/ride.mp4, whose top half is the street
out of focus and whose bottom half is the same street sharp, for the drops to bend. Also writes
src/ride.json, the speed of the vehicle, measured from the picture itself.

    python tools/footage.py            the whole ride
    python tools/footage.py 222 250    only these seconds, as still pictures in raw/test/
"""
import json, os, subprocess, sys
from multiprocessing import Pool
import cv2, numpy as np

HERE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
SRC = os.path.join(HERE, 'raw/shinagawa.mp4')
W, H, FPS = 960, 540, 30
T0, T1, FADE = 209.75, 300.0, 0.8      # the seam is the side of a lorry
KERB = 0.60                            # where the street meets the buildings
LENS = 15                              # radius of the blur, in pixels
WHITE, GAMMA = 3.0, 2.4                # how light is stored in the file

cv2.setNumThreads(1)
yy, xx = np.mgrid[0:H, 0:W].astype('f4'); v = yy / H

def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def disc(r):
    n = int(r + 2); y, x = np.mgrid[-n:n + 1, -n:n + 1]; d = np.hypot(x, y * 1.02)
    k = np.clip(r + .5 - d, 0, 1) * (1 + .22 * smooth(.72 * r, r, d))   # a phone lens: the rim is a little brighter
    return (k / k.sum()).astype('f4')
DISC = disc(LENS)
_r = np.random.default_rng(4)
WET = cv2.resize(_r.random((40, 26), 'f4'), (W, H), interpolation=cv2.INTER_CUBIC) * .8 + cv2.resize(_r.random((110, 40), 'f4'), (W, H), interpolation=cv2.INTER_CUBIC) * .8 + .25   # puddles

def light(f):
    """Camera values to light, with the blown out lamps given their brightness back. BGR."""
    f = cv2.resize(f, (W, H), interpolation=cv2.INTER_AREA).astype('f4') / 255
    f = cv2.GaussianBlur(f, (0, 0), .6); m = f.max(2)
    a = np.clip((f - .035) / .965, 0, None) ** 2.2
    return a * (1 + 11 * smooth(.72, 1., m) ** 2)[..., None]

def grade(a):
    L = a @ np.array([.07, .72, .21], 'f4'); hi = a.max(2); lo = a.min(2); sat = (hi - lo) / (hi + 1e-3)
    # lamps and windows are warm at this hour, the coloured ones stay as they are
    warm = (smooth(.05, .5, L) * (1 - smooth(.25, .6, sat)) * .85)[..., None]
    a = a * (1 - warm + warm * np.array([.50, .88, 1.28], 'f4'))
    a = np.clip(L[..., None] + (a - L[..., None]) * (1 + .55 * smooth(.3, .7, sat))[..., None], 0, None)
    a = a * (1 + .25 * (1 - smooth(0., .15, L)))[..., None]
    # what is left of the daylight
    up = 1 - smooth(KERB - .28, KERB + .02, v)
    sky = np.array([.118, .064, .037], 'f4') * (.36 + .64 * up)[..., None] * (.72 + .62 * v)[..., None]
    a = a + sky * (1 / (1 + 7 * L))[..., None] * np.where(v < KERB, 1, .55)[..., None]
    # rain on the road: the street again, upside down and drawn out
    k = int(KERB * H); up = np.minimum(a[:k], 6.)
    m = np.zeros_like(a); n = H - k
    src = up[::-1][:n]; m[k:k + len(src)] = src
    m = cv2.GaussianBlur(cv2.blur(cv2.blur(m, (7, 121)), (1, 61)), (0, 0), 5, sigmaY=9)
    gain = smooth(KERB - .01, KERB + .05, v) * (.85 - .62 * (v - KERB) / (1 - KERB)) * WET
    return a * np.where(v > KERB, .72, 1.)[..., None] + m * gain[..., None]

def store(a): return (np.clip(a / WHITE, 0, 1) ** (1 / GAMMA) * 255 + .5).astype('u1')

def frame(f):
    a = grade(f); p = LENS + 3
    b = cv2.filter2D(cv2.copyMakeBorder(a, p, p, p, p, cv2.BORDER_REFLECT), -1, DISC)[p:-p, p:-p]
    return np.vstack([store(b), store(a)])

def work(x): return frame(light(x) if not isinstance(x, tuple) else light(x[0]) * (1 - x[2]) + light(x[1]) * x[2])

def frames(t0, t1):
    c = cv2.VideoCapture(SRC); rate = c.get(cv2.CAP_PROP_FPS); c.set(cv2.CAP_PROP_POS_FRAMES, round(t0 * rate))
    for _ in range(round((t1 - t0) * FPS)):
        ok, f = c.read()
        if not ok: return
        yield f

def ride():
    lead = list(frames(T0 - FADE, T0)); n = round((T1 - T0) * FPS); a = n - len(lead)
    for i, f in enumerate(frames(T0, T1)): yield f if i < a else (f, lead[i - a], float(smooth(0, 1, (i - a + 1) / len(lead))))

def speed():
    """Metres per second, from how fast the street slides by."""
    c = cv2.VideoCapture(SRC); rate = c.get(cv2.CAP_PROP_FPS); c.set(cv2.CAP_PROP_POS_FRAMES, round(T0 * rate)); out = []; prev = None
    for i in range(round((T1 - T0) * FPS)):
        ok, f = c.read()
        if i % 3 > 1: continue
        g = cv2.cvtColor(cv2.resize(f, (480, 270), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY); g = (np.sqrt(g / 255.) * 255).astype('u1')[:170]
        if i % 3 == 0: prev = g; continue
        p = cv2.goodFeaturesToTrack(prev, 200, .01, 5); s = 0.
        if p is not None:
            q, ok, _ = cv2.calcOpticalFlowPyrLK(prev, g, p, None, winSize=(41, 15), maxLevel=3); d = (q - p)[ok.ravel() == 1].reshape(-1, 2)
            if len(d): s = float(np.median(d[:, 0]))
        out.append(s)
    a = np.clip(np.array(out), 0, 7); n = len(a)
    a = np.array([np.median(a[np.arange(i - 9, i + 10) % n]) for i in range(n)]); k = np.hanning(17); k /= k.sum()
    a = np.convolve(np.concatenate([a[-8:], a, a[:8]]), k, 'valid'); a = np.where(a < .12, 0, a) * 2.5
    return [round(float(x), 2) for x in a[::2]]                   # five a second

if __name__ == '__main__':
    if len(sys.argv) > 1:
        os.makedirs(os.path.join(HERE, 'raw/test'), exist_ok=True)
        for t in map(float, sys.argv[1:]): cv2.imwrite(os.path.join(HERE, f'raw/test/{t:g}.png'), work(next(frames(t, t + 1))))
        sys.exit()
    s = speed(); json.dump({'rate': 5, 'length': T1 - T0, 'speed': s}, open(os.path.join(HERE, 'src/ride.json'), 'w'))
    out = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24', '-s', f'{W}x{H * 2}', '-r', str(FPS), '-i', '-', '-c:v', 'libx264', '-preset', 'slow',
        '-threads', '3', '-crf', '22', '-g', '60', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
        '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-movflags', '+faststart', os.path.join(HERE, 'raw/ride.mp4')], stdin=subprocess.PIPE)
    with Pool(5) as p:
        for i, f in enumerate(p.imap(work, ride(), chunksize=4)): out.stdin.write(f.tobytes())
    out.stdin.close(); out.wait(); print(i + 1, 'frames', os.path.getsize(os.path.join(HERE, 'raw/ride.mp4')) >> 10, 'KB'); os.replace(os.path.join(HERE, 'raw/ride.mp4'), os.path.join(HERE, 'public/ride.mp4'))
