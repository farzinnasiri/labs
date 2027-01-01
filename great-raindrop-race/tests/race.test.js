import test from 'node:test';
import assert from 'node:assert/strict';
import { World, frame } from '../src/world.js';

const evening = (seed, shape = [1920, 1080]) => new World({ seed, size: frame(...shape), from: 52, demo: true });
const play = (w, seconds = 30) => { for (let i = 0; i < 120 * seconds && !w.game.result; i++) w.step(); return w.game; };
const touch = (a, b) => { b.x = a.x + (a.r + b.r) * 0.6; b.y = a.y; a.moving = true; };

test('no water appears or disappears', () => {
  const w = evening(3), s = w.sim, had = s.water(), caught = s.caught || 0; for (let i = 0; i < 120 * 10; i++) w.step();
  const gone = Math.abs(s.water() - had - (s.caught - caught)) / s.water(); assert.ok(gone < 1e-3, `off by ${gone}`);
});

test('the same seed is the same race', () => {
  const [a, b] = [evening(64), evening(64)].map((w) => play(w)); assert.ok(a.result); assert.deepEqual([a.took, a.result.who, a.result.by, a.flip], [b.took, b.result.who, b.result.by, b.flip]);
});

test('a chosen drop stays yours when it swallows another', () => {
  const w = evening(5), { sim, game } = w; for (let i = 0; i < 300; i++) sim.step(); const d = sim.drops.find((d) => game.able(d)); game.choose(d);
  const other = sim.drops.filter((o) => !o.owner && !o.dead && !o.done).sort((a, b) => b.v - a.v)[0], v = d.v + other.v; touch(d, other); for (let i = 0; i < 4; i++) w.step();
  const mine = game.picks[0].drop; assert.ok(d.dead || other.dead, 'they merged'); assert.ok(!mine.dead); assert.equal(mine.owner, 1); assert.ok(mine.v > v * 0.99 && mine.v < v * 1.2, 'with the water of both, and the beads it ran into'); assert.equal(game.phase, 'race');
});

test('when the two racers meet, nobody loses', () => {
  const w = evening(5), { sim, game } = w; for (let i = 0; i < 300; i++) sim.step(); game.choose(sim.drops.find((d) => game.able(d))); assert.equal(game.phase, 'race');
  touch(game.picks[0].drop, game.picks[1].drop); for (let i = 0; i < 4; i++) w.step(); assert.equal(game.result?.kind, 'one'); assert.match((game.t = 1, game.words()), /became one drop/);
});

test('after a race the glass is free for the next one', () => {
  const w = evening(64), g = play(w); assert.ok(g.result); for (let i = 0; i < 120 * 5; i++) w.step(); assert.equal(g.phase, 'watch'); assert.equal(w.sim.drops.filter((d) => d.owner).length, 0); assert.ok(g.self()); assert.equal(g.phase, 'race');
});
