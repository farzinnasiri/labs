# Ocean Cube sound

OpenAI’s native Sound generator made seven original takes for Ocean Cube. They covered sloshing water, individual drops, glass and sand, an underwater scene with a distant whale, and three textures of ice under stress.

The takes were trimmed into 40 clips, filtered to remove rumble and soften harsh transients, faded at the cuts and packed into [one mono MP3](src/sound/ocean.mp3) at 48 kHz and 128 kbps. The [edit list](src/sound/bank.js) leaves silence between clips to keep adjacent sounds separate during playback.

[Web Audio](src/sound/mix.js) places the clips in stereo and adds two short reflections. The [simulation](src/sound/field.js) controls which sounds play. Ripples at the glass bring up the quiet lapping. Water speed and pressure move the wash from side to side. The advancing ice front creaks, and the closing speed of neighboring floes estimates a knock. As the room darkens, the high sounds recede. The whale waits for calm water.

To hear the mix, touch the cube and use **M** or the speaker to mute it. **H** hides the controls and leaves the sound alone.

## Reproducing the listening test

After installing dependencies, run the following with Google Chrome installed and port 5203 free.

```sh
pnpm build
node scripts/sound-check.mjs
```

The check plays the production build under `/ocean-cube/`, tests the controls and renders a 32-second stereo WAV in `.tmp/audio/`. It uses the same sound engine with repeatable timing and sample choices. The two-minute quiet-room check measures crossfades and repetition. Add `--listen` to save that longer WAV too.
