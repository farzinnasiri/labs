import test from 'node:test';
import assert from 'node:assert/strict';
import { Water, UNIT, STEP } from '../src/water.js';
import { Hand } from '../src/hand.js';
const empty = () => { const w = new Water({ width: 150, height: 90, seed: 3, settings: { rain: 0 } }); w.settings.rain = 0; return w; }, run = (w, s, h) => { for (let i = 0; i < s * 120; i++) { h?.step(STEP); w.step(h?.touching ? h : null); } }, bodies = (w) => new Set(w.cl.subarray(0, w.n)).size;

test('no water appears or disappears, hand or no hand', () => {
  const w = new Water({ width: 150, height: 90, seed: 3 }), h = new Hand(); w.start(); const before = w.volume() - w.came; h.press(-40, 40); run(w, 1, h); h.move(40, 50); run(w, 1, h); h.release(); run(w, 5, h);
  assert.ok(Math.abs(w.volume() + w.gone + w.taken + h.water - w.came - before) / w.came < 0.002);
});
test('two drops that touch become one, and it draws itself round', () => {
  const w = empty(); w.pour(-1.1, 20, UNIT * 4); w.pour(1.1, 20, UNIT * 4); run(w, 2.5); assert.equal(w.n, 8); assert.equal(bodies(w), 1); const X = w.x.subarray(0, 8), Y = w.y.subarray(0, 8), wide = Math.max(...X) - Math.min(...X), high = Math.max(...Y) - Math.min(...Y); assert.ok(wide / high < 1.9, `${wide} by ${high}`);
});
test('a small drop holds on, a big one runs', () => {
  const a = empty(), b = empty(); a.pour(0, 20, UNIT * 3); b.pour(0, 20, UNIT * 30); b.pour(0, 20, UNIT * 15); run(a, 3); run(b, 3); assert.equal(a.n, 3); assert.ok(Math.abs(a.y[0] - 20) < 2); assert.ok(b.gone > UNIT * 20, `${b.gone} ran off`);
});
test('the hand clears the glass it passes over', () => {
  const w = new Water({ width: 150, height: 90, seed: 3 }), h = new Hand(); w.start(); const count = () => { let n = 0; w.nearBeads(0, 45, 9, () => n++); return n; }, before = count(); w.settings.rain = 0; h.press(-45, 45); run(w, 0.5, h); h.move(45, 45); run(w, 0.8, h); assert.ok(before > 20 && count() < before * 0.25, `${before} then ${count()}`);
});
