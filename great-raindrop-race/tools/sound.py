"""The three sounds the page plays, in public/sound/*.m4a. Only the drops on the glass are a recording: raw/sound/window.ogg (see CREDITS.md).

The roof, the tyres and the passing car are made here. Each loop is periodic and carries half a second more at its end, so the player can skip the seam the format leaves."""
import os, subprocess
import numpy as np
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); SR = 44100; R = np.random.default_rng(4)

def read(n, a, d, f): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(a), '-t', str(d), '-i', f'raw/sound/{n}', '-af', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, 'f4').copy()
def write(n, x, rate, tail=True):
    x = x * (10 ** (-22 / 20) / np.sqrt((x ** 2).mean())); x = np.tanh(x * 1.1) / 1.1; x = np.vstack([x, x[:SR // 2]]) if tail else x
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'aac', '-b:a', rate, f'public/sound/{n}.m4a'], input=x.astype('f4').tobytes(), check=True)
unit = lambda x: x / np.sqrt((x ** 2).mean())
def noise(n, curve):        # periodic noise; curve: dB at some frequencies
    f = np.fft.rfftfreq(n, 1 / SR); hz, db = zip(*curve); g = 10 ** (np.interp(np.log10(np.maximum(f, 1)), np.log10(hz), db) / 20); return unit(np.fft.irfft(g * np.exp(2j * np.pi * R.random(len(f))), n))
def sway(n, hz, much):      # slow and periodic, around 1
    f = np.fft.rfftfreq(n, 1 / SR); g = np.exp(-(f / hz) ** 2); g[0] = 0; return np.exp(much * unit(np.fft.irfft(g * np.exp(2j * np.pi * R.random(len(f))), n)))
def both(make, apart): m, a, b = make(), make(), make(); return np.stack([m * (1 - apart) + a * apart, m * (1 - apart) + b * apart], 1)
def patter(n, rate, lo, hi, ring, loud):   # drops on sheet metal: each one a short dull knock somewhere on the roof
    out = np.zeros((n, 2)); L = int(0.09 * SR); t = np.arange(L) / SR
    for _ in range(int(rate * n / SR)):
        i, f, p, a = R.integers(n), lo * (hi / lo) ** R.random(), R.random(), loud * R.pareto(2.6) + 0.15; tau = ring * (0.5 + R.random()) * (400 / f) ** 0.4
        s = min(a, 9) * np.exp(-t / tau) * np.sin(2 * np.pi * f * t * (1 - 0.6 * t)) * np.minimum(1, t / 0.0006); s[: int(0.004 * SR)] += min(a, 9) * 0.35 * R.normal(size=int(0.004 * SR)) * np.linspace(1, 0, int(0.004 * SR)); k = (i + np.arange(L)) % n; out[k, 0] += s * np.sqrt(1 - p); out[k, 1] += s * np.sqrt(p)
    return out

# rain on the glass, recorded, and on the roof
N = 34 * SR
def glass(at, d=17):        # two stretches of it joined into one that goes round
    F = SR; x = read('window.ogg', at, d + 1, 'highpass=f=190,highpass=f=190,lowpass=f=7000'); e = np.sqrt(np.convolve(x ** 2, np.ones(SR) / SR, 'same')) + 1e-5; x = x / e ** 0.8; k = np.linspace(0, 1, F); y = x[:d * SR].copy(); y[:F] = x[:F] * np.sqrt(k) + x[d * SR:d * SR + F] * np.sqrt(1 - k); return unit(np.tile(y, N // (d * SR)))
g1, g2 = glass(14), glass(38); near = np.stack([g1 + 0.45 * np.roll(g2, 311), g2 * 0.9 + 0.35 * np.roll(g1, 523)], 1)
roof = unit(patter(N, 420, 170, 900, 0.014, 0.6)) * 0.75 + unit(patter(N, 1500, 500, 2600, 0.005, 0.5)) * 0.40
wash = both(lambda: noise(N, [(30, -40), (120, -12), (350, 0), (900, -4), (2500, -10), (6000, -20), (14000, -38)]), 0.7)
write('cabin', unit(near) * 0.55 + roof + unit(wash) * 0.55 * sway(N, 0.35, 0.10)[:, None], '112k')

# tyres on a wet street, through the floor and the door
N = 38 * SR
floor_ = both(lambda: noise(N, [(20, -14), (45, 0), (90, -1), (180, -9), (400, -22), (1500, -45)]), 0.35) * sway(N, 1.1, 0.18)[:, None]
tread = both(lambda: noise(N, [(80, -40), (220, -12), (480, 0), (850, -3), (1600, -15), (5000, -34)]), 0.55) * sway(N, 0.8, 0.16)[:, None]
spray = both(lambda: noise(N, [(300, -40), (900, -14), (2200, 0), (4200, -4), (9000, -20), (16000, -40)]), 0.85) * sway(N, 1.6, 0.28)[:, None]
write('road', unit(floor_) * 0.75 + unit(tread) * 0.50 + unit(spray) * 0.17, '112k')

# another car: nearer, past, and gone. The page moves it from one side to the other
N = 14 * SR; t = np.arange(N) / SR - 5.6; v, side = 11.0, 4.2; d = np.hypot(v * t, side); near_ = side / d; arrive = np.clip(0.5 - t / 1.2, 0, 1)
low, mid, high = (both(lambda c=c: noise(N, c), 0.4) for c in ([(30, -6), (70, 0), (160, -8), (500, -40)], [(150, -40), (420, 0), (900, -6), (2000, -30)], [(500, -40), (1500, -4), (2600, 0), (6000, -18), (14000, -45)]))
hum = np.sin(2 * np.pi * np.cumsum(63 * (1 - v * (v * t / d) / 340)) / SR) + 0.5 * np.sin(2 * np.pi * np.cumsum(126 * (1 - v * (v * t / d) / 340)) / SR)
wake = near_ ** 2.2 * (1 + 0.9 * np.exp(-((t - 0.35) / 0.5) ** 2))
x = low * near_[:, None] ** 1.2 * 0.8 + mid * near_[:, None] ** 1.7 * 0.8 + high * wake[:, None] * 0.16 + (hum * near_ ** 1.5 * 0.25)[:, None]
write('pass', x * np.minimum(1, np.minimum(np.arange(N), np.arange(N)[::-1]) / SR / 1.5)[:, None] ** 2, '80k', False)
