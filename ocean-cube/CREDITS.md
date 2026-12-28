# Ocean Cube sound

OpenAI’s native Sound generator made nine original takes for Ocean Cube. Seven covered sloshing water, individual drops, glass and sand, an underwater scene with a distant whale, and three textures of ice under stress. The other two captured a full glass decanter landing on wood and taps against the side of a thick glass vase. All sounds were generated for this project.

The takes were trimmed into 47 clips, filtered to remove rumble and soften harsh transients, faded at the cuts and packed into [one mono MP3](src/sound/ocean.mp3) at 48 kHz and 128 kbps. The [edit list](src/sound/bank.js) leaves silence between clips to keep adjacent sounds separate during playback.

[Web Audio](src/sound/mix.js) places the clips in stereo and adds two short reflections. The [simulation](src/sound/field.js) controls which sounds play. Ripples at the glass bring up the quiet lapping. Water speed and pressure move the wash from side to side. The advancing ice front creaks, and the closing speed of neighboring floes estimates a knock. As the room darkens, the high sounds recede. The whale waits for calm water.

The [motion of the cube](src/motion.js) determines when the glass meets the desk. A steep release swings the opposite edge down faster. The knock is louder, deeper and panned toward that edge. A strong rebound can make one more quiet contact. The mixer pairs the wood with just the attack of the glass tap and briefly lowers the wash underneath. A hard wave against the glass can also excite a short, damped tap.

To hear the mix, touch the cube and use **M** or the speaker to mute it. **H** hides the controls and leaves the sound alone.

## Reproducing the listening test

After installing dependencies, run the following with Google Chrome installed and port 5203 free.

```sh
pnpm build
node scripts/sound-check.mjs --sync
```

The check plays the production build under `/ocean-cube/`, tests the controls and renders a 35-second stereo WAV in `.tmp/audio/`. It uses the same sound engine with repeatable timing and sample choices. The two-minute quiet-room check measures crossfades and repetition. Add `--listen` to save that longer WAV too.

The [sync test](scripts/landing-check.mjs) uses a live AudioWorklet to find the first sample above 10% of each impact’s peak. Chrome’s output timestamps put those samples on the same clock as the rendered frames. The check compares them with the lowest point of each swing. It includes the browser’s estimate of output latency. It cannot measure the physical display or speakers. Prediction is limited to 60 ms so a slow wireless device can still lag.
