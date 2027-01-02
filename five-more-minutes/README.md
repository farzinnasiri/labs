# Five More Minutes

Your old phone is leaning on a maths book in your bedroom, one afternoon around 2003. Press a key and the camera goes through the glass: the pixels stand up, the snake is real, and the sky is your bedroom. Then Mom calls.

**[Try it](https://labs.farzin.space/five-more-minutes/)**

![The phone on the desk](screenshots/desk.jpg)

![Inside the display](screenshots/inside.jpg)

![Mom is calling](screenshots/mom.jpg)

Everything inside is the same 84 × 48 picture you see on the little display. Scroll or press Space to pull back out and watch yourself still playing on it. When Mom calls you can decline, but it gets later every time.

| | |
| --- | --- |
| On the desk | Click the phone's keys, or drag it to pick it up |
| Inside | WASD or the arrow keys. On a phone, tap left and right |
| In and out | Space, scroll, or touch with two fingers. Esc also takes you out |
| When somebody calls | C declines and Enter answers, or click the glowing keys |
| Sound | M |

`?film` plays a take of about 30 seconds with nobody at the controls and nothing on screen. Click once to restart it with sound.

The phone was modelled from scratch in code. It and the bedroom are path traced in Blender at three times of day, and the pictures are projected back onto their own geometry. The world inside the display is drawn live. The sound is synthesized in the browser, except Mom's voice when you answer her. The ringtone, the voice and the props are credited in [CREDITS.md](CREDITS.md).

**Stack:** Three.js, WebGL 2, GLSL, Web Audio, Blender, Python, JavaScript, Vite.

**Made by** Opus 5.6.

```sh
pnpm install
pnpm dev
```
