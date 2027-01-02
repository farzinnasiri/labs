# The Great Raindrop Race

You are in the back seat on a rainy evening. The window is full of drops, and somewhere behind them is a city.

**[Open it](https://labs.farzin.space/great-raindrop-race/)**

![A hand wiping the rain off a car window in the evening](screenshots/hand.jpg)

![Drops on the same window, with the lights of the street in them](screenshots/window.jpg)

Press and drag, with a mouse or a finger, and a hand wipes the glass. Let go and it rains again.

## Filming it

Add these to the address. The same seed in the same shape is the same evening every time, and the hand comes by itself.

| | |
| --- | --- |
| [`?demo=1&capture=16:9`](https://labs.farzin.space/great-raindrop-race/?demo=1&capture=16:9) | 1920 × 1080 |
| [`?demo=1&capture=9:16`](https://labs.farzin.space/great-raindrop-race/?demo=1&capture=9:16) | 1080 × 1920 |
| [`?demo=1&capture=4:5`](https://labs.farzin.space/great-raindrop-race/?demo=1&capture=4:5) | 1080 × 1350 |
| `&seed=5` | Another window. |
| `&from=60` | Where in the 90-second ride to begin. |
| `&still` | No hand until you bring yours. |

**R** starts and stops a recording with sound, **M** mutes, and **D** opens a panel with the rain, the glass and the camera.

## How it is made

The water is simulated in `src/water.js`, in millimetres. Drops big enough to matter are made of small parcels that press apart and pull together, so they touch, join, stretch and split by themselves. Small drops hold on to the glass and big ones run, because what holds a drop grows with its edge and what pulls it down grows with its volume. Water only moves around: rain brings it, and the hand and the seal at the bottom take it.

Each frame, `src/render.js` works out the surface that tension would give that water, and bends the street through it. That is why the lights are upside down in the drops, as they are in real ones. The street is real too: a filmed night ride through Shinagawa in Tokyo, regraded to dusk and blurred beforehand in `tools/footage.py`.

The hand is a photograph, cut out in `tools/hand.py` and lit by the street. It does not bend its fingers. The rain you hear is made of single drops by `tools/sound.py`, some of them from a recording.

See [CREDITS.md](CREDITS.md).

**Stack:** WebGL 2, GLSL, Web Audio, JavaScript, Vite. Python, OpenCV and ffmpeg for the film, the hand and the sound.

**Made by** Opus 5.6.

```sh
pnpm install
pnpm dev
pnpm test
```
