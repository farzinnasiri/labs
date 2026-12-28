import * as THREE from 'three';
import { LIMITS } from './sim/world.js';
import { RULES, KINDS, pull } from './story.js';
const OPEN = { ...RULES, first: 1, share: 1, detent: false }; // after the ending nothing holds a pull back
import { X_MIN, X_MAX, Z_MIN } from './sim/terrain.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Everything you can change is changed by taking hold of the thing itself.
export class Hand {
  constructor(app) {
    this.app = app; this.held = null; this.touches = new Map(); this.glow = { sea: 0, sun: 0, moon: 0 };
    const el = this.el = document.getElementById('c');
    el.addEventListener('pointerdown', (e) => this.down(e)); addEventListener('pointermove', (e) => this.move(e)); addEventListener('pointerup', (e) => this.up(e)); addEventListener('pointercancel', (e) => this.up(e));
    el.addEventListener('wheel', (e) => { e.preventDefault(); const c = app.cam; if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { c.x += e.deltaX * 0.02; c.own = true; } else c.zoom = clamp(c.zoom * Math.exp(-e.deltaY * 0.0015), 0.85, 2.4); }, { passive: false });
    addEventListener('keydown', (e) => { if (e.code === 'Space') { if (!app.ending) app.wantDeep = true; e.preventDefault(); app.voice.touched(); } if (e.key === 'm') app.sound.mute(); if (e.key === 'Escape') app.look = null; if (e.key === 'ArrowLeft') { app.cam.x -= 3; app.cam.own = true; } if (e.key === 'ArrowRight') { app.cam.x += 3; app.cam.own = true; } });
    addEventListener('keyup', (e) => { if (e.code === 'Space') app.wantDeep = false; }); addEventListener('blur', () => { app.wantDeep = false; });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  ray(x, y) { const { view } = this.app, c = view.camera, v = new THREE.Vector3(x / view.w * 2 - 1, 1 - y / view.h * 2, 0.5).unproject(c).sub(c.position).normalize(); return { o: c.position, d: v }; }
  screen(x, y, z) { const { view } = this.app, v = new THREE.Vector3(x, y, z).project(view.camera); return { x: (v.x + 1) / 2 * view.w, y: (1 - v.y) / 2 * view.h, f: v.z < 1 }; }
  disc(v, r) { const { view } = this.app, c = view.camera, p = c.position, s = this.screen(p.x + v.x * 100, p.y + v.y * 100, p.z + v.z * 100); s.r = r / (c.fov * Math.PI / 360) * view.h / 2; return s; }

  pick(x, y, given = false) {
    const a = this.app; const pad = a.touch ? 14 : 4;
    const { o, d } = this.ray(x, y), sea = a.world.env.sea; let hit = null, t = 0;
    // what the ray meets first: the cut face, the water or the ground
    const t0 = (0 - o.z) / d.z; if (t0 > 0) { const px = o.x + d.x * t0, py = o.y + d.y * t0, g = a.land.at(px, 0); if (py < g) hit = { kind: 'rock', x: px, y: py, z: 0, t: t0 }; else if (py < sea) hit = { kind: 'sea', x: px, y: py, z: 0, t: t0 }; }
    if (!hit) for (t = Math.max(0, t0); t < 110; t += 0.35) { const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t, g = a.land.at(px, pz); if (py < g || py < sea) { hit = { kind: g > sea ? 'land' : 'sea', x: px, y: Math.max(g, sea), z: pz, t }; break; } }
    // The sun and the moon win over whatever hangs in front of them while the world is inviting you to take them.
    const asked = given ? null : a.voice.calling, D = asked === 'sun' ? this.disc(a.view.uSunDisc.value, 0.034) : asked === 'moon' ? this.disc(a.view.uMoon.value, a.view.uMoon.value.w) : null; if (D && hit?.kind !== 'rock' && Math.hypot(D.x - x, D.y - y) < D.r + pad + 8) return { kind: asked };
    let best = 1; let who = null; // an animal wins if the pointer is on its body
    for (const b of a.bodies.values()) { const s = this.screen(b.x, (b.y + (b.top || b.y + 1)) / 2, b.z), e = this.screen(b.x, b.top || b.y + 1, b.z); if (!s.f) continue; const r = Math.max(9, Math.abs(s.y - e.y) * 1.05) + pad, q = Math.hypot(s.x - x, s.y - y) / r; if (q < best) { best = q; who = b; } }
    if (who && (!hit || hit.kind !== 'rock')) return { kind: 'animal', b: who };
    for (const q of a.flora.trees) { if (!q.t || q.t.alive < 0.3) continue; const c = this.screen(q.x, q.t.y + q.t.h * 0.97, q.z), e = this.screen(q.x, q.t.y + q.t.h * 0.97 + 1, q.z), u = c.y - e.y, R = 1.4 + 0.5 * q.t.h; if (Math.abs(x - c.x) < u * R + pad && Math.abs(y - c.y) < u * 0.42 + pad) return { kind: 'tree', q, u }; }
    if (hit) return hit;
    const s = this.disc(view_(a).uSunDisc.value, 0.034), m = this.disc(view_(a).uMoon.value, view_(a).uMoon.value.w);
    if (Math.hypot(s.x - x, s.y - y) < s.r * 1.5 + 12) return { kind: 'sun' }; if (Math.hypot(m.x - x, m.y - y) < m.r + 14) return { kind: 'moon' };
    return { kind: 'sky' };
  }

  down(e) {
    const a = this.app; a.touch = e.pointerType === 'touch'; this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY }); a.voice.touched();
    if (this.touches.size === 2) { this.release(); if (a.ending || a.night > 0.15) return; const [p, q] = [...this.touches.values()]; this.pinch = { d: Math.hypot(p.x - q.x, p.y - q.y), x: (p.x + q.x) / 2, zoom: a.cam.zoom, cx: a.cam.x }; return; }
    if (a.ending) return; if (a.night > 0.15 || a.run) { this.held = { kind: 'dark', deep: true, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: 0, at: performance.now() }; a.wantDeep = true; return; }
    const p = this.pick(e.clientX, e.clientY), g = a.world.goal, env = a.world.env; this.held = { ...p, id: e.pointerId, sx: e.clientX, sy: e.clientY, x0: p.x, moved: 0, at: performance.now(), from: { ...env }, first: !KINDS.some((k) => a.voice.used.has(k)), camx: a.cam.x, px: e.clientX, py: e.clientY };
    if (['sea', 'sun', 'moon', 'tree'].includes(p.kind)) { a.world.haste = p.kind === 'moon' ? 14 : 12; Object.assign(g, { ...g }); }
    this.el.style.cursor = 'grabbing';
  }
  move(e) {
    const a = this.app, c = a.cam, w = a.view.w, hh = a.view.h; if (e.pointerType !== 'touch') { this.mx = e.clientX; this.my = e.clientY; c.tx = e.clientX / w * 2 - 1; c.ty = e.clientY / hh * 2 - 1; }
    const T = this.touches.get(e.pointerId); if (T) { T.x = e.clientX; T.y = e.clientY; }
    if (this.pinch && this.touches.size === 2) { const [p, q] = [...this.touches.values()], P = this.pinch; c.zoom = clamp(P.zoom * Math.hypot(p.x - q.x, p.y - q.y) / P.d, 0.85, 2.4); c.x = P.cx - ((p.x + q.x) / 2 - P.x) * 0.04; return; }
    const H = this.held; if (!H || e.pointerId !== H.id) return; H.px = e.clientX; H.py = e.clientY; H.moved = Math.max(H.moved, Math.hypot(H.px - H.sx, H.py - H.sy));
    if (H.soft && H.moved > 14) { H.soft = H.deep = false; a.wantDeep = false; H.sx = H.px; H.sy = H.py; H.from = { ...a.world.env }; H.moved = 15; } if (H.soft) return;
    const dy = H.sy - H.py, g = a.world.goal, L = (k, v) => { if (Number.isFinite(v)) g[k] = pull(k, H.from[k], v, H.first, a.voice.free ? OPEN : RULES); };
    const unit = hh / (2 * Math.tan(a.view.camera.fov * Math.PI / 360) * Math.max(4, a.view.camera.position.z)); // pixels per world unit at the cut
    if (H.kind === 'sea') L('sea', H.from.sea + dy / unit);
    else if (H.kind === 'tree') L('canopy', H.from.canopy + dy / H.u / H.q.t.k);
    else if (H.kind === 'sun') L('temp', dy > 0 ? H.from.temp + dy / Math.max(40, H.sy - 6) * (pull('temp', H.from.temp, LIMITS.temp[1], H.first, a.voice.free ? OPEN : RULES) - H.from.temp) : H.from.temp + dy / hh * (a.view.camera.fov * Math.PI / 180) / 0.0022); // the top of the window is as far as one pull goes
    else if (H.kind === 'moon') L('gravity', H.from.gravity - dy / hh * 6);
    else if (H.kind === 'rock' && H.moved > 8 && !H.deep) { c.x = H.camx - (H.px - H.sx) / unit; c.own = true; a.look = null; }
  }
  dragging() { return this.held && !this.held.deep && this.held.kind === 'rock' && this.held.moved > 8; }
  release() { this.app.world.haste = 1; if (this.held?.deep) this.app.wantDeep = false; this.held = null; this.el.style.cursor = ''; }
  up(e) {
    this.touches.delete(e.pointerId); if (this.touches.size < 2) this.pinch = null; const H = this.held, a = this.app; if (!H || H.id !== e.pointerId) return;
    if (H.moved > 25 && KINDS.includes(H.kind)) a.voice.today++;
    const tap = H.moved < 7 && performance.now() - H.at < 450;
    if (tap && H.kind === 'animal' && a.bodies.has(H.b.live.id)) { a.look = H.b; a.sound.call(H.b.p); if (a.voice.phase === 'meet' || a.voice.phase === 'free') { a.adopt(H.b.live); a.voice.met = true; a.voice.meet(a.fam); } } else if (tap) a.look = null;
    if (H.kind === 'sky' && H.moved > 40 && H.py > H.sy) { const p = this.pick(H.px, H.py), x = p.x ?? p.b?.x ?? p.q?.x, z = p.z ?? p.b?.z ?? p.q?.z; if (x !== undefined && p.kind !== 'rock') a.throwStone?.(H, clamp(x, X_MIN + 2, X_MAX - 2), clamp(z, Z_MIN + 2, -2)); a.voice.did('sky'); }
    this.release();
  }
  update(dt) {
    const a = this.app, H = this.held, c = a.cam; c.px += ((c.tx || 0) - c.px) * Math.min(1, dt * 2); c.py += ((c.ty || 0) - c.py) * Math.min(1, dt * 2);
    if (H) {
      if (H.moved > 25 && ['sea', 'sun', 'moon', 'tree'].includes(H.kind)) a.voice.did(H.kind);
      if (H.kind === 'land' && !H.deep) { const dy = H.sy - H.py; H.lift ??= 0; const want = clamp(dy / 26, -9, 9), v = clamp(want - H.lift, -5 * dt, 5 * dt); if (Math.abs(v) > 1e-4 && H.moved > 6) { H.lift += v; a.world.moved += Math.abs(v); a.world.terrain.pull(H.x0, clamp(H.z, Z_MIN, 0), v, 5); } }
      if (H.kind !== 'rock' && !H.deep && H.moved < 7 && H.kind !== 'dark' && performance.now() - H.at > (['sun', 'moon', 'sea', 'tree'].includes(H.kind) ? 900 : 480)) { H.deep = H.soft = true; a.wantDeep = true; a.voice.did('rock'); }
      if (H.kind === 'rock' && H.moved < 9 && performance.now() - H.at > 220) { H.deep = true; a.wantDeep = true; a.voice.did('rock'); }
    } else if (a.night > 0.15) a.hover = null; else if (this.mx !== undefined && (this.n = (this.n || 0) + 1) % 4 === 0 && !a.touch) { const p = this.pick(this.mx, this.my); a.hover = p.kind; this.el.style.cursor = { animal: 'pointer', sky: 'crosshair', rock: 'progress' }[p.kind] || 'grab'; if (p.kind === 'rock') this.el.style.cursor = 'pointer'; }
    const on = H ? H.kind : a.hover, k = Math.min(1, dt * 6), G = this.glow; for (const n of ['sea', 'sun', 'moon']) { const call = a.voice.calling === n ? 0.5 + 0.5 * Math.sin(a.time * 3.2) : 0; G[n] += (Math.max(on === n ? (H ? 1 : 0.55) : 0, call) - G[n]) * k; }
    a.view.uGrabSea.value = G.sea; a.view.uGrab.value.set(G.sun, G.moon);
  }
}
const view_ = (a) => a.view;
