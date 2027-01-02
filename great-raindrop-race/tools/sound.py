"""Rain on a car, heard from inside: public/sound/rain.m4a. Nothing but drops, each one its own small knock: thousands of fine ones, some on the roof, some on the glass.

There is no noise bed on purpose. Noise that swells is what a sea sounds like. The nearest drops are a recording, raw/sound/window.ogg (see CREDITS.md).
The loop is periodic and carries half a second more at its end, so the player can skip the seam the format leaves."""
import os, subprocess
import numpy as np
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')); SR = 44100; R = np.random.default_rng(4); N = 34 * SR

def read(n, a, d, f): return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-ss', str(a), '-t', str(d), '-i', f'raw/sound/{n}', '-af', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout, 'f4').copy()
unit = lambda x: x / np.sqrt((x ** 2).mean())
def drops(rate, lo, hi, ring, click, tail=2.6):   # so many a second, between these pitches, ringing this long
    out = np.zeros((N, 2)); L = int(0.07 * SR); t = np.arange(L) / SR; n = int(rate * N / SR); at = ((np.arange(n) + R.random(n)) * N / n).astype(int)
    for i in at:
        f, p, a = lo * (hi / lo) ** R.random(), 0.1 + 0.8 * R.random(), min(7, R.pareto(tail) + 0.12); tau = ring * (0.5 + R.random()); l = min(L, int(tau * 7 * SR) + 60); u = t[:l]
        s = a * np.exp(-u / tau) * np.sin(2 * np.pi * f * u * (1 - 0.8 * u) + 6.28 * R.random()) * np.minimum(1, u / 0.0004); c = min(l, int(0.0022 * SR)); s[:c] += a * click * R.normal(size=c) * np.linspace(1, 0, c); k = (i + np.arange(l)) % N; out[k, 0] += s * np.sqrt(1 - p); out[k, 1] += s * np.sqrt(p)
    return unit(out)
def glass(at, d=17):    # only the knocks of the recording: what rises above its own murmur
    F = SR; x = read('window.ogg', at, d + 1, 'highpass=f=450,highpass=f=450,lowpass=f=9000'); env = lambda w: np.sqrt(np.convolve(x ** 2, np.ones(w) / w, 'same')) + 1e-6; fast, slow = env(int(0.004 * SR)), env(int(0.25 * SR)); y = x / slow * np.clip((fast / slow - 1.15) / 1.2, 0, 1); k = np.linspace(0, 1, F); z = y[:d * SR].copy(); z[:F] = y[:F] * np.sqrt(k) + y[d * SR:d * SR + F] * np.sqrt(1 - k); return unit(np.tile(z, N // (d * SR)))

a, b = glass(14), glass(38); near = np.stack([a + 0.4 * np.roll(b, 311), b + 0.3 * np.roll(a, 523)], 1)
x = drops(170, 190, 620, 0.013, 0.25) * 0.50 + drops(900, 500, 2400, 0.0045, 0.5) * 0.55 + drops(3800, 1800, 7000, 0.0016, 0.6, 3.2) * 0.42 + drops(26, 260, 900, 0.018, 0.7, 2.0) * 0.28 + unit(near) * 0.50
x = x * (10 ** (-23 / 20) / np.sqrt((x ** 2).mean())); x = np.tanh(x * 1.05) / 1.05; x = np.vstack([x, x[:SR // 2]])
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-c:a', 'aac', '-b:a', '128k', 'public/sound/rain.m4a'], input=x.astype('f4').tobytes(), check=True)
