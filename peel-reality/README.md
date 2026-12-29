# Peel Reality

A still life stuck to your screen like a sticker. Grab a corner and peel. Underneath is the same scene, one step closer to what it really is: light, directions, triangles, points, equations, code and then nothing. With several sheets open, a gust of wind blows through every version of the world at once.

**[Try it](https://labs.farzin.space/peel-reality/)** or [watch the video](screenshots/peel-reality.mp4)

![Peeling off the picture](screenshots/peel.jpg)

![Six sheets open at once](screenshots/layers.jpg)

![The scene as its own source code](screenshots/text.jpg)

There is no engine, and there are no imported models except the control points of the Utah teapot. Each object is spelled out in the code that draws it. The soft light was traced beforehand by a small C++ program; the sun, the reflections and the glass of tea are computed live. `pnpm check` compares most of the printed equations with the geometry. Credits are in [CREDITS.md](CREDITS.md).

**Stack:** WebGL 2, GLSL, JavaScript, Vite.

**Made by** Opus 5.6 on high reasoning.

```sh
pnpm install
pnpm dev
```
