# Ocean Cube sound

The water cues use two recordings of liquid moving inside containers. Both creators released their work under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

- [Water Sloshing](https://freesound.org/people/vmgraw/sounds/235625/) by vmgraw, recorded in a small plastic bottle, supplies the six quieter movements and two of the stronger impacts.
- [Sloshes In Big Bottle FF266.aif](https://freesound.org/people/martinimeniscus/sounds/199451/) by martinimeniscus supplies the brief impact at 3.695 seconds used for one of the strong surges.

Each cue uses one continuous excerpt from a high-quality MP3 preview. The edits convert the recordings to mono, soften sharp peaks, filter out rumble and fade the ends. There are no added drops, loops or pitch changes on the water.

The [sound field](src/sound/field.js) measures water moving toward each wall and the speed of the surface. Once a crest sounds, flow must ease or move across the cube before another can play. The [Web Audio mix](src/sound/mix.js) chooses among three takes for each of three impact strengths. A landing briefly lowers the water so the contact with the oak can be heard.

OpenAI’s Sound generator supplied the other thirteen [cuts](src/sound/bank.js) in the [mono MP3](src/sound/ocean.mp3). These include the 150 ms landing on oak, three glass taps, four stages of ice growth, two cracks, one break and two passages of loose chips.

The first user gesture enables sound. M and the speaker toggle mute. H hides or restores the controls without changing the mix.
