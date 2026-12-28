# Labs

Things to play with in a browser. They live at [labs.farzin.space](https://labs.farzin.space).

| | |
| --- | --- |
| [![Ringed Earth](ringed-earth/screenshots/venice.jpg)](ringed-earth) | **[Ringed Earth](ringed-earth)**<br>What our sky would look like if Earth had Saturn's rings.<br>[Open it](https://labs.farzin.space/ringed-earth/) |
| [![Sun in Your Hands](sun-in-your-hands/screenshots/sunset.jpg)](sun-in-your-hands) | **[Sun in Your Hands](sun-in-your-hands)**<br>Drag the Sun across a valley and watch the light follow.<br>[Open it](https://labs.farzin.space/sun-in-your-hands/) |
| [![Ocean Cube](ocean-cube/screenshots/tilt.jpg)](ocean-cube) | **[Ocean Cube](ocean-cube)**<br>A small ocean in a glass box. Tilt it, freeze it, shake it.<br>[Open it](https://labs.farzin.space/ocean-cube/) |
| [![Watching Eye](watching-eye/screenshots/eye.jpg)](watching-eye) | **[Watching Eye](watching-eye)**<br>An eye that notices you.<br>[Open it](https://labs.farzin.space/watching-eye/) |
| [![Frozen Voice](frozen-voice/screenshots/i-love-you.jpg)](frozen-voice) | **[Frozen Voice](frozen-voice)**<br>Say something and it freezes into a snowflake.<br>[Open it](https://labs.farzin.space/frozen-voice/) |

These five were made by OpenAI’s Astra 6.3 in Codex, on persistent mode, one agent per project.

## Run one

```sh
cd ocean-cube
pnpm install
pnpm dev
```

## Add one

1. Put it in its own folder. The folder name becomes its address, `labs.farzin.space/<folder>/`.
2. Its `package.json` needs a `build` script that writes a static site to `dist/` with relative paths.
3. Give it a `README.md` with a couple of screenshots, then add it to the table above and to `site/index.html`, with a 1200 px wide preview in `site/previews/`.

`pnpm build` at the root builds everything into `dist/`. `pnpm run deploy` builds and publishes it to Cloudflare.
