// A race: two drops, one window seal. It only watches the water, it never pushes it.
export class Game {
  constructor(sim) { this.sim = sim; this.phase = 'watch'; this.t = 0; this.picks = []; this.players = 1; this.result = null; this.lead = 0; this.changes = 0; this.said = ''; }
  able(d) { return !d.dead && !d.done && d.r > 1.6 && d.y > 2 && d.y < this.sim.height * 0.55 && Math.abs(d.x) < this.sim.width / 2 - 4; }
  find(x, y, slack) { let best = null, s = 1e9; for (const d of this.sim.drops) { if (!this.able(d) || d.owner) continue; const q = Math.hypot(d.x - x, d.y - y) - d.reach; if (q < slack && q - d.r < s) { s = q - d.r; best = d; } } return best; }
  rival(a) {
    let best = null, s = 1e9; for (const d of this.sim.drops) { if (d === a || !this.able(d) || d.owner) continue; const dx = Math.abs(d.x - a.x), dy = Math.abs(d.y - a.y); if (dx < 7 || dx > this.sim.width * 0.5) continue; const q = dy * 1.0 + Math.abs(d.r - a.r) * 16 + dx * 0.10 + (d.x > this.sim.width * 0.36 ? 8 : 0); if (q < s) { s = q; best = d; } } return best;
  }
  pick(x, y, slack = 5) {
    if (this.phase === 'race' || this.phase === 'result') return null; const d = this.find(x, y, slack); if (!d) return null; return this.choose(d);
  }
  choose(d, other = null) {
    this.picks.push({ drop: d, at: this.t, y: d.y }); d.owner = this.picks.length;
    if (this.players === 2 && this.picks.length === 1) { this.phase = 'second'; return d; }
    if (this.players === 1) { const r = other || this.rival(d); if (!r) { d.owner = 0; this.picks = []; return null; } this.picks.push({ drop: r, at: this.t, y: r.y }); r.owner = 2; }
    this.phase = 'race'; this.raced = true; this.t = 0; this.picks.forEach((p) => (p.at = 0)); this.lead = 0; this.changes = 0; this.sim.pour = 2.1; this.flip = []; return d;
  }
  // somewhere to start when nobody is there to choose
  self() {
    let best = null, s = 1e9; for (const a of this.sim.drops) { if (!this.able(a) || a.r < 1.8 || a.y > this.sim.height * 0.34) continue; const b = this.rival(a); if (!b || b.y > this.sim.height * 0.4) continue; const q = Math.abs(a.y - b.y) + Math.abs(a.x + b.x) * 0.12 + Math.abs(a.r - b.r) * 9 + Math.abs(Math.abs(a.x - b.x) - 42) * 0.10; if (q < s) { s = q; best = [a, b]; } } return best && this.choose(...best);
  }
  step(dt) {
    this.t += dt; const S = this.sim, E = S.events; S.events = [];
    if (this.phase === 'race') {
      S.ease = Math.max(0.40, Math.min(S.ease, 0.95) - 0.012 * dt);       // the glass gets wetter for both of them
      const [a, b] = this.picks.map((p) => p.drop); const l = Math.sign(a.y - b.y); if (Math.abs(a.y - b.y) > 1.5 && l !== this.lead) { if (this.lead) { this.changes++; this.flip.push(+this.t.toFixed(1)); } this.lead = l; }
    } else S.ease += (1.6 - S.ease) * dt * 0.4, S.pour += (1 - S.pour) * dt * 0.5;
    for (const e of E) {
      if (e.kind === 'join' && e.owner) { for (const p of this.picks) if (p.drop === e.gone) p.drop = e.drop; if (e.both && this.phase === 'race') this.end({ kind: 'one' }); }
      if (this.phase !== 'race') continue; const i = this.picks.findIndex((p) => p.drop === e.drop); if (i < 0) continue; const other = this.picks[1 - i].drop;
      if (e.kind === 'seal') this.end({ kind: 'win', who: i, by: Math.max(0, S.height - other.y - other.r * 0.9), time: this.t });
      if (e.kind === 'left') this.end({ kind: 'win', who: 1 - i, blown: true, time: this.t });
    }
    if (this.phase === 'result' && this.t > 4.2) this.clear();
  }
  end(r) { this.result = r; this.phase = 'result'; this.took = this.t; this.t = 0; }
  clear() { for (const p of this.picks) p.drop.owner = 0; this.picks = []; this.phase = 'watch'; this.t = 0; }
  words() {
    const two = this.players === 2, r = this.result;
    if (this.phase === 'watch' && this.t > (this.again ? 0.4 : 4)) return two ? 'First player, pick a raindrop.' : this.again ? 'Pick another.' : 'Pick a raindrop.';
    if (this.phase === 'second') return 'Second player, pick yours.';
    if (this.phase === 'result' && this.t > 0.35) { this.again = true; if (r.kind === 'one') return 'They became one drop. Nobody lost.'; const mm = Math.round(r.by), by = r.blown ? '' : mm < 1 ? ' by less than a millimetre' : mm < 30 ? ` by ${mm} mm` : ''; if (two) return `${r.who ? 'Second' : 'First'} player won${by}.`; return r.blown ? (r.who ? 'The wind took yours.' : 'The wind took the other one. You won.') : r.who ? `Yours lost${by}.` : `Yours won${by}.`; }
    return '';
  }
  marks() {
    return [0, 1].map((i) => { const p = this.picks[i]; if (!p) return [0, 0, 1, 0]; const d = p.drop; let a = 0.11 + 0.9 * Math.exp(-this.t / 1.1); if (this.phase === 'second') a = 0.35; if (this.phase === 'result') a = (this.result.kind === 'one' || this.result.who === i ? 0.36 : 0.05) * Math.max(0, 1 - this.t / 2.6); return [d.x, Math.min(d.y, this.sim.height), d.r, a]; });
  }
}
