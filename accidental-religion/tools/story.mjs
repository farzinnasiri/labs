// Plays the opening act without a browser and prints every line. usage: node tools/story.mjs [obedient|kind|wild|waiter] [seed]
import { opening } from './visitor.mjs';
const r = opening(process.argv[2] || 'obedient', +(process.argv[3] || 11), (t, a, b) => console.log(t.toFixed(1).padStart(6), a, b ? `[${b}]` : ''));
console.log(r.over ? 'finished' : `STUCK after ${r.clock.toFixed(0)} s at "${r.story.log.at(-1)?.slice(1)}"`, `killed ${r.sim.stats.killed}`);
