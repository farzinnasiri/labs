import * as THREE from 'three';
import { material, castShadow, Geo, inst, U } from './common.js';
import { ICONS } from '../icons.js';
import { loaf, CRUST } from './people.js';

// Instanced cubes with free rotation: the cursor, the monuments, bread, graves, shrine stones.
export class Boxes {
  constructor(max, { bevel = 0.09, gloss = 0 } = {}) {
    const G = new Geo(), b = bevel, h = 0.5, q = h - b, V = (x, y, z) => new THREE.Vector3(x, y, z);
    for (const [u, v, w] of [[0, 1, 2], [1, 2, 0], [2, 0, 1]]) for (const s of [-1, 1]) {
      const P = (a, c, d) => { const r = [0, 0, 0]; r[u] = a; r[v] = c; r[w] = d; return V(...r); };
      const f = [P(s * h, -q, -q), P(s * h, q, -q), P(s * h, q, q), P(s * h, -q, q)];
      if (s > 0) G.quad(...f); else G.quad(f[3], f[2], f[1], f[0]);
      for (const t of [-1, 1]) { const e = [P(s * h, t * q, -q), P(s * q, t * h, -q), P(s * q, t * h, q), P(s * h, t * q, q)]; if (s * t > 0) G.quad(...e); else G.quad(e[3], e[2], e[1], e[0]); }
    }
    const g = G.build(true);
    this.A = inst(max, 4); this.Q = inst(max, 4); this.C = inst(max, 4);
    g.setAttribute('iA', this.A); g.setAttribute('iQ', this.Q); g.setAttribute('iC', this.C); g.instanceCount = 0;
    this.max = max; this.n = 0; this.g = g;
    this.mesh = castShadow(new THREE.Mesh(g, material({ sharp: !!gloss,
      vert: `in vec4 iA, iQ, iC; out vec3 vW, vN; out vec4 vC; vec3 rot(vec3 v){ return v + 2. * cross(iQ.xyz, cross(iQ.xyz, v) + iQ.w * v); }
        void main(){ vW = rot(position * iA.w) + iA.xyz; vN = rot(normal); vC = iC; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);${gloss ? ' if (projectionMatrix[3][3] == 0.) gl_Position.z = gl_Position.z * .02 - .97 * gl_Position.w;' : ''} }`,
      frag: `in vec3 vW, vN; in vec4 vC; void main(){ vec3 N = normalize(vN); vec3 V = normalize(uCam - vW);
        vec3 c = vC.rgb${gloss ? '' : ' * (.82 + .3 * vn(vW.xy * 3.1 + vW.z * 2.3))'}; vec3 col = shade(c, N, vW, 0., .8 + .2 * N.y) + c * vC.w;
        ${gloss ? 'vec3 R = reflect(-V, N); float F = .05 + .95 * pow(1. - max(dot(N, V), 0.), 5.); col += skyColor(vec3(R.x, abs(R.y), R.z)) * F * 1.2 + uSunCol * pow(max(dot(R, uSunDir), 0.), 60.) * .9;' : ''}
        oCol = vec4(${gloss ? 'col' : 'fog(col, vW)'}, 1.); }`,
    })));
    this.mesh.frustumCulled = false;
  }
  begin() { this.n = 0; }
  add(x, y, z, s, r, g, b, e = 0, qx = 0, qy = 0, qz = 0, qw = 1) { if (this.n >= this.max) return; const i = this.n++; this.A.setXYZW(i, x, y, z, s); this.Q.setXYZW(i, qx, qy, qz, qw); this.C.setXYZW(i, r, g, b, e); }
  end() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const a of [this.A, this.Q, this.C]) a.needsUpdate = true; }
}

const HOT = [[0, 0], [5.5, 0], [6, 20]];
const MAXC = Math.max(...ICONS.map((i) => i.cells.length));

// You. A pointer made of cubes that hangs in the air of their world and casts a shadow on it.
export class GodCursor {
  constructor() {
    this.b = new Boxes(MAXC, { bevel: 0.07, gloss: 1 }); this.mesh = this.b.mesh; this.shape = 0;
    this.p = new Float32Array(MAXC * 3); this.v = new Float32Array(MAXC * 3); this.s = new Float32Array(MAXC); this.ink = new Float32Array(MAXC);
    this.pos = new THREE.Vector3(); this.roll = 0; this.tilt = 0; this.vx = 0; this.press = 0; this.q = new THREE.Quaternion(); this.boot = true; this.fall = 0;
    this.map = ICONS.map((ic, k) => { const o = ic.cells.map((c) => [c.x - HOT[k][0], HOT[k][1] - c.y, c.ink]); o.sort((a, b) => a[1] - b[1] || a[0] - b[0]); return o; });
  }
  update(tip, scale, shape, cam, dt, time, vel, press, day) {
    this.shape = shape; const M = this.map[shape], b = this.b, tmp = new THREE.Vector3(), e = new THREE.Euler();
    this.vx += (THREE.MathUtils.clamp(vel * 0.012, -0.6, 0.6) - this.vx) * Math.min(1, dt * 7); this.press += (press - this.press) * Math.min(1, dt * 16);
    e.set(-0.1 - this.press * 0.3, 0.38 + this.vx * 0.9 + Math.sin(time * 0.7) * 0.05, -this.vx * 0.35, 'YXZ'); this.q.copy(cam.quaternion).multiply(new THREE.Quaternion().setFromEuler(e));
    const Q = this.q; b.begin();
    for (let i = 0; i < MAXC; i++) {
      const has = i < M.length, t = has ? M[i] : M[(i * 7) % M.length], j = i * 3;
      const k = 190 + (i % 17) * 6, c = 17;
      for (let a = 0; a < 3; a++) { const g = a === 2 ? 0 : t[a]; if (this.boot) { this.p[j + a] = g; } this.v[j + a] += ((g - this.p[j + a]) * k - this.v[j + a] * c) * dt; this.p[j + a] += this.v[j + a] * dt; }
      this.s[i] += ((has ? 1 : 0) - this.s[i]) * Math.min(1, dt * 11);
      if (t[2] !== this.ink[i]) { this.ink[i] = t[2]; this.v[j + 2] += 26 * Math.sin(i * 3.1); }
      if (this.s[i] < 0.02) continue;
      tmp.set(this.p[j], this.p[j + 1], this.p[j + 2]).multiplyScalar(scale).applyQuaternion(Q).add(tip);
      const n = this.ink[i], glow = 0.22 + (1 - day) * 0.5 + this.press * 0.7;
      let sand = 0; if (n === 2) sand = 1.2 + 0.6 * Math.sin(time * 4 + this.p[j + 1] * 1.3);
      if (n === 1) b.add(tmp.x, tmp.y, tmp.z, scale * this.s[i], 0.012, 0.012, 0.016, 0, Q.x, Q.y, Q.z, Q.w); else if (n === 2) b.add(tmp.x, tmp.y, tmp.z, scale * this.s[i], 1, 0.55, 0.08, sand, Q.x, Q.y, Q.z, Q.w); else b.add(tmp.x, tmp.y, tmp.z, scale * this.s[i], 0.95, 0.93, 0.88, glow, Q.x, Q.y, Q.z, Q.w);
    }
    this.boot = false; b.end();
  }
}

class Ropes {
  constructor(R = 3, N = 48, W = 0.085, col = 'vec3(.46,.33,.17)', twist = '.5') {
    this.N = N; this.W = W; this.R = R; this.n = 0; const g = new THREE.BufferGeometry(), ix = []; this.p = new Float32Array(R * (N + 1) * 4 * 3);
    for (let r = 0; r < R; r++) for (let i = 0; i < this.N; i++) for (let k = 0; k < 4; k++) { const o = (r * (this.N + 1) + i) * 4, a = o + k, b = o + (k + 1) % 4; ix.push(a, b, a + 4, b, b + 4, a + 4); }
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3)); g.setIndex(ix); this.g = g;
    this.mesh = new THREE.Mesh(g, material({ vert: 'out vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }', frag: `in vec3 vW; void main(){ vec3 N = normalize(cross(dFdx(vW), dFdy(vW))); oCol = vec4(fog(shade(${col} * (.7 + ${twist} * step(.5, fract((vW.x + vW.y + vW.z) * 2.2))), N, vW, .3, 1.), vW), 1.); }`, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; castShadow(this.mesh);
  }
  pole(x0, y0, z0, x1, y1, z1) { if (this.n >= this.R) return; const N = this.N; this.lay(this.n++, (u) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u, z0 + (z1 - z0) * u]); }
  rest() { this.p.fill(0, this.n * (this.N + 1) * 12); this.g.attributes.position.needsUpdate = true; this.mesh.visible = this.n > 0; }
  lay(r, f) { const w = this.W; for (let i = 0; i <= this.N; i++) { const [x, y, z] = f(i / this.N), o = (r * (this.N + 1) + i) * 12; this.p.set([x - w, y, z, x, y + w, z + w * 0.5, x + w, y, z, x, y - w, z - w * 0.5], o); } this.g.attributes.position.needsUpdate = true; }
}

// Stone copies of whatever they think you are.
export class Monuments {
  constructor(sim) {
    this.ropes = new Ropes(); this.poles = new Ropes(64, 1, 0.13, 'vec3(.36,.25,.15)', '.0'); this.b = new Boxes(3600); this.mesh = this.b.mesh; this.sim = sim; this.loose = []; this.drop = sim.v.map(() => []);
  }
  // Pulled over with ropes it goes down like a tree: the higher the stone, the faster it comes.
  fell(v, count) { const m = this.sim.v[v].mon, y0 = m.blocks[0].y; this.burst(v, 0, count, 3); this.loose.slice(-count).forEach((l) => { const h = l.y - y0; l.vz = 0.8 + h * 0.36 + Math.random() * 1.2; l.vy = -h * 0.05 + Math.random(); }); }
  burst(v, from, count, power) {
    const m = this.sim.v[v].mon;
    for (let i = from; i < from + count && i < m.blocks.length; i++) { const k = m.blocks[i]; this.loose.push({ x: k.x, y: k.y, z: k.z, ink: k.ink, vx: (Math.random() - 0.5) * power, vy: Math.random() * power * 0.6, vz: Math.random() * power * 0.7 + 1.5, q: new THREE.Quaternion(), ax: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), w: (Math.random() - 0.5) * 9, t: 0 }); }
  }
  col(ink, r) { return ink === 1 ? [0.06 + r * 0.03, 0.06 + r * 0.03, 0.07 + r * 0.03] : ink === 2 ? [0.86, 0.52, 0.12] : [0.80 - r * 0.10, 0.77 - r * 0.10, 0.70 - r * 0.10]; }
  update(dt, night, fx) {
    const { b, sim } = this, W = sim.w; b.begin(); this.ropes.show = 0; this.poles.n = 0;
    for (const v of sim.v) {
      const m = v.mon, y = W.height(v.site.x, v.site.z);
      const pull = v.riot > 0 && !v.fell && m.built > 20 && v.hauling > 9 ? Math.min(1, Math.max(0, sim.time - v.riotAt - 5) / 11) : 0, beat = Math.max(0, Math.sin(sim.time * 3.3)), tilt = pull * (0.07 + 0.15 * beat), yb = y + 1.5;
      if (pull > 0) {
        // Three ropes from the crown to the people hauling.
        const top = m.blocks[m.built - 1], tz = top.z + (top.y - yb) * tilt; this.ropes.show = 1;
        for (let k = 0; k < 3; k++) { const a = (k - 1) * 0.5, sx = Math.sin(a), sz = Math.cos(a); this.ropes.lay(k, (u) => u < 0.6 ? [top.x + (v.site.x + sx * 11 - top.x) * u / 0.6, top.y + (y + 1.45 - top.y) * u / 0.6 - Math.sin(u / 0.6 * 3.14) * (2.2 - 1.9 * beat), tz + (v.site.z - 1.5 + sz * 11 - tz) * u / 0.6] : [v.site.x + sx * (11 + (u - 0.6) * 55), y + 1.45, v.site.z - 1.5 + sz * (11 + (u - 0.6) * 55)]); }
      }
      if (m.creed >= 0 && !m.done && !m.fall && !v.riot && m.blocks.length) {
        // Scaffolding, so that nobody mistakes an unfinished god for a broken one.
        const xs = m.blocks.map((k) => k.x), x0 = Math.min(...xs) - 1.1, x1 = Math.max(...xs) + 1.1, zf = v.site.z + 0.1, top = (m.built ? m.blocks[m.built - 1].y : yb) + 3.4;
        for (let i = 0; i <= 4; i++) { const x = x0 + (x1 - x0) * i / 4; this.poles.pole(x, y, zf, x, top + (i % 2) * 0.7, zf); }
        for (let h = yb + 2.2; h < top; h += 4.4) this.poles.pole(x0 - 0.5, h, zf + 0.2, x1 + 0.5, h, zf + 0.2);
        this.poles.pole(x0, y, zf + 0.15, x0 + (x1 - x0) * 0.5, top - 0.6, zf + 0.15); this.poles.pole(x1, y, zf + 0.15, x0 + (x1 - x0) * 0.5, top - 0.6, zf + 0.15);
      }
      if (v.effigy) {
        const e = v.effigy, age = sim.time - v.riotAt, n = Math.min(1, Math.max(0, age - 1.5) / 7.5) * e.blocks.length, burn = Math.min(1, Math.max(0, age - 10) / 13), t = sim.time;
        if (burn < 0.9) this.poles.pole(v.site.x, y, v.site.z + 0.9, v.site.x, e.blocks[0].y + 5, v.site.z + 0.9);
        for (let i = 0; i < n; i++) { const k = e.blocks[i], life = 0.25 + 0.7 * (i / e.blocks.length) * 0.6 + k.r * 0.3, q = burn / life; if (q >= 1) continue; const hot = q > 0.35 ? 1 : 0, f = 0.7 + 0.3 * Math.sin(t * 11 + i * 2.3); if (hot) b.add(k.x, k.y - q * 0.4, k.z, 0.6 * (1.1 - q * 0.6), 0.9, 0.26, 0.04, 2.2 * f, 0, k.r, 0, 1); else { const c = k.ink === 1 ? [0.10, 0.06, 0.035] : k.ink === 2 ? [0.85, 0.5, 0.1] : [0.62 + k.r * 0.12, 0.44 + k.r * 0.1, 0.16]; b.add(k.x, k.y, k.z, 0.64, c[0], c[1], c[2], 0, 0.1 * (k.r - 0.5), k.r * 0.3, 0.1, 1); } }
      }
      const s = v.sect; if (s.creed >= 0 && s.built) { for (let i = -3; i <= 3; i++) b.add(v.ground.x + i * 1.0, W.height(v.ground.x, v.ground.z - 11) - 0.2, v.ground.z - 11, 1.0, 0.4, 0.38, 0.34); for (let i = 0; i < s.built; i++) { const k = s.blocks[i], c = this.col(k.ink, k.r); b.add(k.x, k.y, k.z, 0.415, c[0], c[1], c[2], k.ink === 2 ? 0.25 + night : k.ink === 0 ? night * 0.1 : 0); } }
      const d = this.drop[v.id]; d.length = Math.min(d.length, m.built);
      while (d.length < m.built) { d.push(1); }
      if (v.doctrine >= 0) for (let i = -5; i <= 5; i++) for (let j = 0; j < 3; j++) b.add(v.site.x + i * 1.7, y - 0.1, v.site.z - 3.1 + j * 1.7, 1.72, 0.50, 0.47, 0.41);
      for (let i = 0; i < m.built && i < m.blocks.length; i++) { const k = m.blocks[i], c = this.col(k.ink, k.r); d[i] = Math.max(0, d[i] - dt * 2.4); const f = d[i] * d[i]; b.add(k.x, k.y + f * 4, k.z + f * 3 + (k.y - yb) * tilt, 1.19, c[0], c[1], c[2], k.ink === 2 ? 0.25 + night : k.ink === 0 ? night * 0.1 : 0, 0, Math.sin(f * 3) * 0.7, 0, Math.cos(f * 3) || 1); }
    }
    for (let i = this.loose.length - 1; i >= 0; i--) {
      const l = this.loose[i]; l.t += dt; if (l.t > 34) { this.loose.splice(i, 1); continue; }
      const gy = W.height(l.x, l.z) + 0.5; if (l.y > gy || l.vy > 0) { l.vy -= 20 * dt; l.x += l.vx * dt; l.y += l.vy * dt; l.z += l.vz * dt; l.q.premultiply(new THREE.Quaternion().setFromAxisAngle(l.ax, l.w * dt)).normalize(); if (l.y < gy) { l.y = gy; if (l.vy < -6 && fx) fx.dust(l.x, gy, l.z, 1); l.vy *= -0.24; l.vx *= 0.55; l.vz *= 0.55; l.w *= 0.4; if (Math.abs(l.vy) < 1.2) l.vy = 0; } }
      const c = this.col(l.ink, 0.5), s = 1.19 * Math.min(1, (34 - l.t) / 6); b.add(l.x, l.y, l.z, s, c[0], c[1], c[2], 0, l.q.x, l.q.y, l.q.z, l.q.w);
    }
    for (const g of sim.graves) { b.add(g.x, g.y + 0.2, g.z, 0.62, 0.5, 0.48, 0.45, 0, 0.1, g.r, 0.05, 1); b.add(g.x, g.y + 0.62, g.z, 0.4, 0.55, 0.53, 0.5, 0, 0, g.r, 0.08, 1); }
    for (const s of sim.scorch) for (let k = 0; k < s.stones; k++) { const a = (k / 12) * 6.283 + s.x, r = 4.1, x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r; b.add(x, W.height(x, z) + 0.45, z, 0.9, 0.62, 0.6, 0.55, 0, 0, Math.sin(a), 0, Math.cos(a)); b.add(x, W.height(x, z) + 1.15, z, 0.62, 0.7, 0.68, 0.62, 0, 0, Math.sin(a * 2), 0, Math.cos(a * 2)); }
    b.end(); this.ropes.mesh.visible = !!this.ropes.show; this.poles.rest();
  }
}

const ADD = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor };

// Premultiplied particles, so the same buffer holds smoke (occluding) and sparks (glowing).
export class Particles {
  constructor(max = 5000) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.max = max; this.A = inst(max, 4); this.C = inst(max, 4); this.F = inst(max, 2); g.setAttribute('iA', this.A); g.setAttribute('iC', this.C); g.setAttribute('iF', this.F); this.g = g;
    this.d = new Float32Array(max * 16); this.live = 0;
    this.mesh = new THREE.Mesh(g, material({
      vert: `in vec4 iA, iC; in vec2 iF; out vec2 vU; out vec4 vC; out vec2 vF; out vec3 vW; void main(){ vec4 v = viewMatrix * vec4(iA.xyz, 1.); float c = cos(iF.y), s = sin(iF.y); v.xy += mat2(c, s, -s, c) * position.xy * iA.w; vU = position.xy; vC = iC; vF = iF; vW = iA.xyz; gl_Position = projectionMatrix * v; }`,
      frag: `in vec2 vU; in vec4 vC; in vec2 vF; in vec3 vW; void main(){ float r = length(vU); if (r > 1.) discard;
        if (vF.x > .5) { float a = pow(1. - r, 1.6); oCol = vec4(vC.rgb * a * vC.a, 0.); } // glow
        else { float n = vn(vU * 1.7 + vF.y * 10.); float a = smoothstep(1., .25, r + (n - .5) * .7) * vC.a; vec3 l = vC.rgb * (uSunCol * .42 * cloudShade(vW.xz) + uAmbUp * 1.1 + localLight(vW, vec3(0.,1.,0.), 1.) * .7 + uFlash * .5); oCol = vec4(fog(l, vW) * a, a); } }`,
      ...ADD,
    }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5;
  }
  // [x y z vx vy vz life t size grow r g b a glow grav]
  add(x, y, z, vx, vy, vz, life, size, grow, r, g, b, a, glow = 0, grav = 0) { if (this.live >= this.max) return; this.d.set([x, y, z, vx, vy, vz, life, 0, size, grow, r, g, b, a, glow, grav], this.live++ * 16); }
  dust(x, y, z, n) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, s = 1 + Math.random() * 3; this.add(x, y + 0.2, z, Math.cos(a) * s, 0.6 + Math.random(), Math.sin(a) * s, 1.4 + Math.random(), 0.5, 1.1, 0.62, 0.52, 0.4, 0.34); } }
  update(dt) {
    const d = this.d; for (let i = 0; i < this.live; i++) {
      const o = i * 16; d[o + 7] += dt; if (d[o + 7] >= d[o + 6]) { this.live--; d.copyWithin(o, this.live * 16, this.live * 16 + 16); i--; continue; }
      d[o + 4] -= d[o + 15] * dt; const dr = d[o + 14] ? 1 : 1 - 1.6 * dt; d[o + 3] *= dr; d[o + 5] *= dr; if (!d[o + 14]) d[o + 4] *= 1 - 0.7 * dt; d[o] += d[o + 3] * dt; d[o + 1] += d[o + 4] * dt; d[o + 2] += d[o + 5] * dt;
      const u = d[o + 7] / d[o + 6], fade = Math.min(1, u * 8) * (1 - u) ** 1.2;
      this.A.setXYZW(i, d[o], d[o + 1], d[o + 2], d[o + 8] + d[o + 9] * d[o + 7]); this.C.setXYZW(i, d[o + 10], d[o + 11], d[o + 12], d[o + 13] * fade); this.F.setXY(i, d[o + 14], (o * 0.37 + (d[o + 14] ? 0 : d[o + 7] * 0.2)) % 6.28);
    }
    this.g.instanceCount = this.live; this.mesh.visible = this.live > 0; this.A.needsUpdate = this.C.needsUpdate = this.F.needsUpdate = true;
  }
}

export class Bolt {
  constructor() {
    this.N = 900; const g = new THREE.BufferGeometry(); this.pos = new Float32Array(this.N * 12); this.g = g; g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aS', new THREE.BufferAttribute(new Float32Array(this.N * 4).map((_, i) => (i % 2 ? 1 : -1)), 1));
    this.w = new Float32Array(this.N * 4); g.setAttribute('aW', new THREE.BufferAttribute(this.w, 1)); const ix = []; for (let i = 0; i < this.N; i++) { const o = i * 4; ix.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); } g.setIndex(ix);
    this.u = { value: 0 };
    this.mesh = new THREE.Mesh(g, material({ uniforms: { uB: this.u }, vert: `in float aS, aW; out vec2 vS; void main(){ vec4 v = viewMatrix * vec4(position, 1.); v.x += aS * aW * 3.; vS = vec2(aS, aW); gl_Position = projectionMatrix * v; }`, frag: `in vec2 vS; uniform float uB; void main(){ float r = abs(vS.x); float core = smoothstep(.36, .16, r), gl = pow(1. - r, 3.); oCol = vec4((vec3(1.,1.05,1.3) * core * 26. + vec3(.35,.5,1.4) * gl * 3.2) * uB, 0.); }`, side: THREE.DoubleSide, ...ADD }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; this.t = 9;
  }
  fire(from, to) {
    let k = 0; const seg = (a, b, w) => { if (k >= this.N) return; const o = k * 12; this.pos.set([a.x, a.y, a.z, a.x, a.y, a.z, b.x, b.y, b.z, b.x, b.y, b.z], o); this.w.fill(w, k * 4, k * 4 + 4); k++; };
    const path = (a, b, d, w, depth) => { let pts = [a, b], amp = a.distanceTo(b) * 0.13; for (let i = 0; i < d; i++) { const n = [pts[0]]; for (let j = 0; j < pts.length - 1; j++) { const m = pts[j].clone().lerp(pts[j + 1], 0.35 + Math.random() * 0.3); m.x += (Math.random() - 0.5) * amp * 2; m.y += (Math.random() - 0.5) * amp * 0.6; m.z += (Math.random() - 0.5) * amp; n.push(m, pts[j + 1]); } pts = n; amp *= 0.52; } for (let j = 0; j < pts.length - 1; j++) { seg(pts[j], pts[j + 1], w); if (depth && Math.random() < 0.09) { const L = a.distanceTo(b) * (0.1 + Math.random() * 0.22), e = pts[j].clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, -0.7 - Math.random() * 0.4, (Math.random() - 0.5) * 1.2).multiplyScalar(L)); path(pts[j], e, 4, w * 0.42, depth - 1); } } };
    path(from, to, 7, 0.55, 2); this.w.fill(0, k * 4); this.g.attributes.position.needsUpdate = this.g.attributes.aW.needsUpdate = true; this.t = 0;
  }
  update(dt) { this.t += dt; const t = this.t; this.u.value = t < 0.06 ? 1 : t < 0.1 ? 0.25 : t < 0.17 ? 0.9 : Math.max(0, 0.8 - (t - 0.17) * 3.2); this.mesh.visible = this.u.value > 0.01; }
}

// Bread. It has to look like bread: this is the one kind thing you can do.
export class Loaves {
  constructor(max = 270) {
    const G = new Geo(); loaf(G, 0, 0, 0, 1, 12, 12, 1); const g = G.build(true); this.A = inst(max, 4); this.B = inst(max, 4); g.setAttribute('iA', this.A); g.setAttribute('iB', this.B); this.g = g; this.max = max;
    this.mesh = castShadow(new THREE.Mesh(g, material({
      vert: `in vec4 iA, iB; out vec3 vW, vN, vL; out float vR; void main(){ vec3 p = position, n = normal; vL = p; vR = iB.z; p *= vec3(1., 1., 1. + .25 * iB.z); float a = iB.y, c = cos(a), s = sin(a); mat2 t = mat2(c, s, -s, c); p.xy = t * p.xy; n.xy = t * n.xy; c = cos(iB.x); s = sin(iB.x); mat2 r = mat2(c, s, -s, c); p.xz = r * p.xz; n.xz = r * n.xz; vW = p * iA.w + iA.xyz; vN = n; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
      frag: CRUST + `in vec3 vW, vN, vL; in float vR; void main(){ vec3 c = crust(vL, vL.y, vn(vL.xz * 6. + vR * 40.)) * (.85 + .3 * vR); oCol = vec4(fog(shade(c, normalize(vN), vW, 0., .75 + .25 * vN.y) + c * .10, vW), 1.); }`,
    }))); this.mesh.frustumCulled = false;
  }
  update(sim) {
    let n = 0; for (const g of sim.grain) { if (n >= this.max) break; const f = Math.max(0, 1 - g.t / 1.1), r = Math.abs(Math.sin(g.x * 57.3 + g.z * 13.1)); this.A.setXYZW(n, g.x, sim.w.walkY(g.x, g.z) + 0.13 + (1 - (1 - f) ** 2) * 15, g.z, 0.46 * Math.min(1, (13 - g.t) * 0.5)); this.B.setXYZW(n++, r * 6.28, f * 7 * (r - 0.5), r, 0); }
    this.g.instanceCount = n; this.mesh.visible = n > 0; this.A.needsUpdate = this.B.needsUpdate = true;
  }
}

// What a gift looks like from below.
export class Shaft {
  constructor() {
    const g = new THREE.CylinderGeometry(0.62, 1, 1, 40, 1, true); g.translate(0, 0.5, 0); this.u = { value: 0 };
    this.mesh = new THREE.Mesh(g, material({ uniforms: { uA: this.u }, vert: `out vec3 vL, vN, vW; void main(){ vL = position; vN = mat3(modelMatrix) * normal; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      frag: `in vec3 vL, vN, vW; uniform float uA; void main(){ vec3 V = normalize(uCam - vW); float e = pow(abs(dot(normalize(vec3(vN.x, 0., vN.z)), normalize(vec3(V.x, 0., V.z)))), 1.6); float an = atan(vL.z, vL.x); float ray = .55 + .45 * vn(vec2(an * 5., uTime * .5)) + .35 * vn(vec2(an * 13. + 4., uTime * .8)); float f = smoothstep(0., .06, vL.y) * pow(1. - vL.y, 1.25); oCol = vec4(vec3(1.9, 1.15, .38) * e * ray * f * uA, 0.); }`, side: THREE.DoubleSide, ...ADD }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4;
  }
  update(on, p, dt) { this.u.value += ((on ? 0.62 : 0) - this.u.value) * Math.min(1, dt * (on ? 5 : 2.5)); this.mesh.visible = this.u.value > 0.01; if (on) this.mesh.position.set(p.x, p.y - 0.3, p.z); this.mesh.scale.set(6.5, 70, 6.5); }
}

// Top-down irradiance map. Hundreds of torches cost one instanced draw.
export class LightMap {
  constructor(max = 1500) {
    this.rt = new THREE.WebGLRenderTarget(512, 512, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter }); U.uLight.value = this.rt.texture;
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); this.A = inst(max, 4); this.C = inst(max, 3); g.setAttribute('iA', this.A); g.setAttribute('iC', this.C); this.g = g; this.max = max;
    this.scene = new THREE.Scene(); this.cam = new THREE.Camera();
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'in vec4 iA; in vec3 iC; out vec2 u; out vec3 c; void main(){ u = position.xy; c = iC; gl_Position = vec4((iA.xy + position.xy * iA.z) / 200., 0., 1.); }', fragmentShader: 'precision highp float; in vec2 u; in vec3 c; layout(location=0) out vec4 o; void main(){ float r = min(length(u), 1.); float w = 1. - r * r; o = vec4(c * w * w / (1. + 7. * r * r), 1.); }', blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide });
    const q = new THREE.Mesh(g, m); q.frustumCulled = false; this.scene.add(q);
  }
  begin() { this.n = 0; }
  add(x, z, rad, r, g, b) { if (this.n >= this.max) return; this.A.setXYZW(this.n, x, z, rad, 0); this.C.setXYZ(this.n++, r, g, b); }
  render(R) { this.g.instanceCount = this.n; this.A.needsUpdate = this.C.needsUpdate = true; R.setRenderTarget(this.rt); R.setClearColor(0, 0); R.clear(); if (this.n) R.render(this.scene, this.cam); }
}
