import * as THREE from 'three';
import { material } from './glsl.js';
const N = 3600;
// Tileable cloud noise, computed once, so that a puff costs two texture reads instead of eight noise octaves.
function puff() {
  const S = 256, d = new Uint8Array(S * S * 4), hash = (x, y, o) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(o + 7, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let f = 0, a = 0.5; for (let o = 0; o < 5; o++) { const n = 5 << o, u = x / S * n, v = y / S * n, i = u | 0, j = v | 0, s = (u - i) ** 2 * (3 - 2 * (u - i)), t = (v - j) ** 2 * (3 - 2 * (v - j)), A = hash(i, j, o), B = hash((i + 1) % n, j, o), C = hash(i, (j + 1) % n, o), D = hash((i + 1) % n, (j + 1) % n, o); f += a * (1 - Math.abs(2 * (A + (B - A) * s + (C - A) * t + (A - B - C + D) * s * t) - 1)); a *= 0.5; } const v = Math.max(0, Math.min(255, (f - 0.18) * 330)); d.set([v, v, v, 255], (y * S + x) * 4); }
  const t = new THREE.DataTexture(d, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}
// Fire, smoke and thrown earth. Premultiplied, so one draw both glows and hides what is behind it.
// Streaks are quads stretched along their motion on screen; smoke is lit by the sun and by the fire inside it.
export class Sparks {
  constructor(scene) {
    this.p = new Float32Array(N * 3); this.v = new Float32Array(N * 3); this.k = new Float32Array(N * 4); this.life = new Float32Array(N); this.full = new Float32Array(N); this.kind = new Uint8Array(N); this.i = 0; this.live = 0;
    const g = this.g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 1, 3, 2]);
    const a = (n, d, s) => { const b = new THREE.InstancedBufferAttribute(d, s); b.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, b); }; a('aP', this.p, 3); a('aV', this.v, 3); a('aK', this.k, 4); g.instanceCount = N;
    this.mesh = new THREE.Mesh(g, material({ uniforms: { uPuff: { value: puff() } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `in vec3 aP, aV; in vec4 aK; out vec2 vQ; out vec4 vK; out vec3 vP; // aK: size, age 0..1, seed, kind
      void main(){ vQ = position.xy; vK = aK; vP = aP; if (aK.y >= 1. || aK.x <= 0.) { gl_Position = vec4(2.,2.,2.,1.); return; }
        vec4 m = viewMatrix*vec4(aP,1.); vec3 v = mat3(viewMatrix)*aV; vec2 off;
        if (aK.w < .5) { float sp = length(v.xy); vec2 d = sp > .01 ? v.xy/sp : vec2(0,1); float w = aK.x*(1.-aK.y*.6); off = d*position.y*(w + sp*.022) + vec2(-d.y,d.x)*position.x*w; }
        else { float a = aK.z*6.28 + aK.y*(aK.z-.5)*2.; off = mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*aK.x; }
        m.xy += off; gl_Position = projectionMatrix*m; }`,
      fragmentShader: /* glsl */ `in vec2 vQ; in vec4 vK; in vec3 vP; uniform sampler2D uPuff;
      void main(){ float r = length(vQ), age = vK.y; if (r > 1.) discard;
        if (vK.w < .5) { float a = pow(1.-r, 1.6)*(1.-age*age)*smoothstep(.03,.16,age); vec3 c = mix(vec3(9.,4.2,1.3), vec3(3.,.5,.06), smoothstep(0.,.8,age)); outColor = vec4(c*a, a*.2); return; }
        vec2 q = vQ*.21 + vK.z*vec2(7.3,3.1); float n = texture(uPuff, q + vec2(0.,-age*.16)).r, n2 = texture(uPuff, q*2.3 + n*.16 - age*.1).r, d = n*.68 + n2*.42; float a = smoothstep(.0,.42, (1. - r*r)*1.12 - (1.-d)*.95); a *= smoothstep(1.,.72,r)*smoothstep(1.,.45,age)*smoothstep(0.,.03,age + .012);
        if (vK.w > 2.5) { // fire: white core, then flame in the creases, then a crust of soot that closes over it as it cools
          float heat = .50 - age*1.9 + (1. - r)*.34 - smoothstep(.18,.62,d)*1.15 + .30*(vK.z - .5); vec3 c = vec3(.030,.017,.012) + uSunCol*.012; c = mix(c, vec3(.55,.045,.006), smoothstep(-.35,.05,heat)); c = mix(c, vec3(2.7,.62,.07), smoothstep(.05,.45,heat)); c = mix(c, vec3(4.6,2.5,.95), smoothstep(.6,1.15,heat)); outColor = vec4(c*a, a*.96); return; }
        vec3 nrm = normalize(vec3(vQ + (vec2(n, n2)-.5)*1.4, sqrt(max(0.,1.-r*r))+.25)), L = (viewMatrix*vec4(uSun,0.)).xyz; float nl = clamp(dot(nrm, L)*.6+.4, 0., 1.);
        vec3 dust = vK.w > 1.5 ? vec3(.30,.19,.12) : vec3(.075,.06,.055); vec3 c = dust*(uSunCol*nl*.75 + uSkyTop*.8 + uSkyLow*.35);
        vec3 f = uFire.xyz - vP; c += vec3(1.,.34,.08)*uFire.w*.16/(dot(f,f)*.35+8.)*smoothstep(.95,.25,d)*(vK.w > 1.5 ? .6 : 1.); c += vec3(3.,.55,.06)*smoothstep(.62,.35,d)*exp(-age*9.)*(vK.w > 1.5 ? 0. : 1.);
        outColor = vec4(haze(c, vP)*a, a)*.94; }` }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 30; scene.add(this.mesh);
  }
  // kind: 0 streak, 1 smoke, 2 dust, 3 fireball
  add(x, y, z, vx, vy, vz, size, life, kind) { const i = this.i = (this.i + 1) % N, j = i * 3, q = i * 4; this.p[j] = x; this.p[j + 1] = y; this.p[j + 2] = z; this.v[j] = vx; this.v[j + 1] = vy; this.v[j + 2] = vz; this.k[q] = size; this.k[q + 1] = 0; this.k[q + 2] = Math.random(); this.k[q + 3] = kind; this.life[i] = this.full[i] = life; this.kind[i] = kind; this.live = Math.max(this.live, life); }
  trail(a, b) {
    this.falling = true;
    const r = () => Math.random() - 0.5, dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, n = 10;
    for (let i = 0; i < n; i++) { const t = (i + Math.random()) / n, x = a.x + dx * t, y = a.y + dy * t, z = a.z + dz * t; this.add(x + r() * 0.5, y + r() * 0.5, z, r() * 1.4, r() * 1.4, r(), 0.75 + Math.random() * 0.75, 0.22 + 0.75 * Math.random() ** 2.2, 3); if (i % 4 === 0) this.add(x + r(), y + r(), z - 1, r() * 1.6, 0.4 + r(), r(), 0.7 + Math.random() * 0.8, 1.4 + Math.random() * 1.4, 1); }
    for (let i = 0; i < 12; i++) this.add(b.x + r() * 1.5, b.y + r() * 1.5, b.z + r(), dx * 12 + r() * 16, dy * 12 + r() * 16, r() * 8, 0.05 + Math.random() * 0.06, 0.35 + Math.random() * 0.5, 0);
    for (let i = 0; i < 4; i++) this.add(b.x + r() * 0.5, b.y + r() * 0.5, b.z, r(), r(), 0, 0.9, 0.09, 3);
  }
  blast(x, y, z) {
    this.falling = false; for (let i = 0; i < N; i++) this.life[i] = 0; // the blast sweeps the trail away
    const R = Math.random, TAU = 6.283;
    for (let i = 0; i < 1100; i++) { const a = R() * TAU, e = R() ** 0.6 * 1.45, s = 9 + 30 * R() ** 1.6; const o = 0.6 + R() * 2.2; this.add(x + Math.cos(a) * Math.cos(e) * o, y + 0.4 + Math.sin(e) * o, z + Math.sin(a) * o * 0.6, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s, Math.sin(a) * Math.cos(e) * s * 0.7, 0.02 + R() * R() * 0.055, 1 + R() * 2.4, 0); }
    for (let i = 0; i < 64; i++) { const a = R() * TAU, u = R(); this.add(x + Math.cos(a) * u * 2, y + 0.6 + R() * 2, z + Math.sin(a) * u * 2, Math.cos(a) * 5 * u, 5 + R() * 13, Math.sin(a) * 4 * u, 1.1 + R() * 1.9, 0.5 + R() * 0.8, 3); }           // the fireball climbs
    for (let i = 0; i < 120; i++) { const u = R(), a = R() * TAU, w = 0.8 + u * 1.2; this.add(x + Math.cos(a) * w, y + 0.5 + u * 3, z + Math.sin(a) * w - 0.5, Math.cos(a) * (1 + u * 3.4), 4 + u * 17, Math.sin(a) * (1 + u * 2), 2.1 + R() * 2.4, 6 + R() * 7, 1); }    // the column
    for (let i = 0; i < 150; i++) { const a = R() * TAU, s = 11 + R() * 9; this.add(x + Math.cos(a) * 2, y + 0.5 + R() * 0.7, z + Math.sin(a) * 1.5, Math.cos(a) * s, 0.5 + R() * 2.2, Math.sin(a) * s * 0.75, 1.3 + R() * 1.7, 3 + R() * 4, 2); }              // the base surge
  }
  smoulder(x, y, z, dt, t) { for (let i = 0; i < 2; i++) if (Math.random() < dt * 34 * Math.exp(-t * 0.22)) { const a = Math.random() * 6.283, r = Math.random() * 3; this.add(x + Math.cos(a) * r, y + 0.2, z + Math.sin(a) * r, 0, 3.5 + Math.random() * 4, 0, 1 + Math.random() * 1.2, 5 + Math.random() * 3, 1); } }
  update(dt, g, ground) {
    if (this.live <= 0) { this.mesh.visible = false; return; } this.live -= dt; this.mesh.visible = true; const { p, v, k } = this;
    for (let i = 0; i < N; i++) { if (this.life[i] <= 0) { k[i * 4 + 1] = 1; continue; } this.life[i] -= dt; const j = i * 3, q = i * 4, kd = this.kind[i], drag = Math.exp(-dt * [0.35, 1.05, 1.5, 1.9][kd]);
      v[j] *= drag; v[j + 1] = v[j + 1] * drag + (kd === 0 ? -15 * g * dt : kd === 1 ? 0.9 * dt : kd === 3 ? 3 * dt : -0.5 * dt); v[j + 2] *= drag; if (kd === 1) v[j] += 0.35 * dt;
      p[j] += v[j] * dt; p[j + 1] += v[j + 1] * dt; p[j + 2] += v[j + 2] * dt; if (kd !== 3) { const y = ground(p[j], p[j + 2]) + 0.05; if (p[j + 1] < y) { p[j + 1] = y; v[j + 1] *= kd === 0 ? -0.35 : 0; v[j] *= 0.7; v[j + 2] *= 0.7; } }
      if (kd) k[q] += dt * [0, 0.62, 0.8, this.falling ? -0.9 : 1.6][kd] * Math.min(1, k[q]); k[q + 1] = 1 - this.life[i] / this.full[i]; }
    for (const a of ['aP', 'aV', 'aK']) this.g.attributes[a].needsUpdate = true;
  }
}
