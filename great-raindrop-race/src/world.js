// The rain, the ride and the race, moving together in fixed steps, so that the same seed is the same evening everywhere.
import { Sim, STEP_TIME } from './sim.js';
import { Game } from './game.js';
import { speedAt, bridgeAt, wrap, SPRAY } from './ride.js';

// how much of the window is in the picture, in mm, for a picture this wide and high
export function frame(w, h) {
  const a = w / h, tall = a < 1 ? Math.min(178, 98 / a) : a > 2 ? 112 : 128 - 6 * (a - 1);
  return { a, W: tall * a, H: tall, seal: tall * (a < 1 ? 0.945 : 0.925), zoom: a < 1 ? 1.16 + 0.5 * (1 - a) : 1, dist: tall / 2 / 0.31 };
}
export class World {
  constructor({ seed, size, from = 0, settings = {}, demo = false, rolling = true, before = 14, players = 1 }) {
    this.size = size; this.rode = from; this.demo = demo; this.rolling = rolling; this.settings = settings; this.debt = 0; this.now = 0; this.onSpray = null;
    this.sim = new Sim({ seed, width: size.W, height: size.seal, settings }); this.sim.run(before); this.sim.events = []; this.zero = this.sim.time; this.sim.speed = (t) => (this.rolling ? speedAt(this.rode + t - this.sim.time) * (settings.vehicle ?? 1) : 0);
    this.game = new Game(this.sim); this.game.players = players;
  }
  get speed() { return this.rolling ? speedAt(this.rode) * (this.settings.vehicle ?? 1) : 0; }
  step() {
    const s = this.sim, g = this.game; this.now += STEP_TIME;
    if (this.rolling) { const a = wrap(this.rode); this.rode += STEP_TIME; const b = wrap(this.rode); for (const t of SPRAY) if (a < t && b >= t) { s.spray(); this.onSpray?.(); } s.shelter = bridgeAt(this.rode); }
    s.step(); g.step(STEP_TIME); if (this.demo && g.phase === 'watch' && this.now > 2.6 && !g.raced) { g.self(); }
  }
  advance(dt) { this.debt = Math.min(this.debt + dt, 0.12); while (this.debt > STEP_TIME / 2) { this.debt -= STEP_TIME; this.step(); } }
}
