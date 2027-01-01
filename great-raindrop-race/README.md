# The Great Raindrop Race

You are in the back seat on a rainy evening, and there is nothing to do but watch the window. Pick a raindrop. Another one is already racing it to the bottom.

**[Play it](https://labs.farzin.space/great-raindrop-race/)**

![Drops running down a car window in the evening](screenshots/window.jpg)

![A line drawn with a finger in the mist on the inside](screenshots/playground.jpg)

Click or tap a drop near the top. The first one to reach the rubber seal wins. If the two meet on the way they become one drop, and nobody loses. Move the mouse, or tap, for the other ways to play:

- **Playground:** knock on the glass to loosen drops, and draw in the mist on the inside.
- **Two players:** one picks, then the other.

Nobody decides who wins. Each drop sticks, slips, swallows others and loses water to its own trail, and the race is whatever comes of that. So some races are close and some are not.

## Filming it

Add these to the address. The same seed in the same shape is the same race every time.

| | |
| --- | --- |
| [`?demo=1&capture=16:9`](https://labs.farzin.space/great-raindrop-race/?demo=1&capture=16:9) | 1920 × 1080. The lead changes a second before the end. |
| [`?demo=1&capture=9:16`](https://labs.farzin.space/great-raindrop-race/?demo=1&capture=9:16) | 1080 × 1920. Three changes of lead in ten seconds. |
| [`?demo=1&capture=4:5`](https://labs.farzin.space/great-raindrop-race/?demo=1&capture=4:5) | 1080 × 1350. Decided in the last second. |
| `&seed=76` | Another evening. For 16:9 also try 42, 55 and 76; for 9:16, 51; for 4:5, 35. |
| `&from=52` | Where in the 90-second ride to begin. The seeds above are for 52. |

Without `demo`, it waits for you to pick. **R** starts and stops a recording with sound, **D** opens a panel with the rain, the glass and the camera, and **space** starts a race by itself.

`node tools/seeds.mjs 16:9 1 200` plays two hundred evenings and lists the close ones. A change to `src/sim.js` changes every race, so look for new seeds after one.

## How it is made

The street is real: a filmed night ride through Shinagawa in Tokyo, regraded to dusk. Its blur is made beforehand in `tools/footage.py`, from real light values, so the lamps spread into discs. The water is not in the film. It is simulated in `src/sim.js` in millimetres, and each drop bends the sharp street behind it, upside down, as real ones do. The drops you hear on the glass are a recording. The roof, the tyres, the engine, the indicator and the knocks are made by the code and follow the ride.

See [CREDITS.md](CREDITS.md).

**Stack:** WebGL 2, GLSL, Web Audio, JavaScript, Vite. Python, OpenCV and ffmpeg for the film.

**Made by** Opus 5.6.

```sh
pnpm install
pnpm dev
pnpm test
```
