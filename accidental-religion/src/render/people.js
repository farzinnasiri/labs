import * as THREE from 'three';
import { material, castShadow, Geo, inst } from './common.js';
import { clamp } from '../world.js';
import { P, S } from '../sim.js';

// part ids: 0 torso, 1 head, 2 left arm, 3 right arm, 4 left leg, 5 right leg, 6 hair, 7 torch stick, 8 flame, 9 carried stone, 10 straw hat, 11 halo, 12 flower wreath, 14 eye, 15 brow, 16 mouth, 17 loaf
// A plain oval loaf: domed, flat underneath, tapering at both ends.
export function loaf(G, cx, cy, cz, L, nu, nv, up = -1) {
  const P = (i, j) => { const u = -1 + (2 * i) / nu, a = (j / nv) * 6.2832, r = Math.pow(Math.max(0, 1 - Math.abs(u) ** 2.6), 0.5), y = Math.sin(a); return new THREE.Vector3(cx + u * L, cy + up * (y > 0 ? y * 0.56 : y * 0.26) * L * r, cz + Math.cos(a) * 0.56 * L * r); };
  const N = (p) => new THREE.Vector3((p.x - cx) / L * 0.6, (p.y - cy) / L * 1.7, (p.z - cz) / L * 1.6).normalize();
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const q = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)]; if (up < 0) { G.tri(q[0], q[1], q[2], N(q[0]), N(q[1]), N(q[2])); G.tri(q[0], q[2], q[3], N(q[0]), N(q[2]), N(q[3])); } else { G.tri(q[0], q[2], q[1], N(q[0]), N(q[2]), N(q[1])); G.tri(q[0], q[3], q[2], N(q[0]), N(q[3]), N(q[2])); } }
}
export const CRUST = `vec3 crust(vec3 l, float up, float n){ float s = fract(l.x * 1.55 + l.z * .55 + .5); float cut = smoothstep(.20, .11, abs(s - .5)) * smoothstep(.16, .30, up) * smoothstep(.95, .7, abs(l.x)); vec3 c = mix(vec3(.30,.125,.036), vec3(.46,.205,.058), clamp(up * 1.1 + n * .5, 0., 1.)); c = mix(c, vec3(.50,.30,.13), smoothstep(-.05, -.22, up)); return mix(c, vec3(.74,.55,.32), cut); }\n`;

function figure(hi) {
  const G = new Geo({ aP: 1 }), n = hi ? 12 : 7;
  const s = (p) => G.set({ aP: p });
  s(0).tube(hi ? [[0.5, 0.33, 0.27], [0.53, 0.34, 0.28], [0.75, 0.28, 0.225], [0.96, 0.225, 0.175], [1.0, 0.232, 0.182], [1.2, 0.262, 0.18], [1.35, 0.272, 0.155], [1.42, 0.215, 0.13], [1.47, 0.1, 0.09]] : [[0.52, 0.33, 0.27], [0.96, 0.225, 0.175], [1.3, 0.25, 0.17], [1.45, 0.11, 0.1]], n);
  s(1).tube(hi ? [[1.38, 0.08], [1.46, 0.085], [1.49, 0.14], [1.56, 0.2], [1.66, 0.222], [1.76, 0.205], [1.85, 0.13], [1.89, 0.02]] : [[1.4, 0.085], [1.49, 0.15], [1.66, 0.222], [1.8, 0.17], [1.89, 0.02]], n);
  s(6).tube(hi ? [[1.52, 0.17, 0.15], [1.6, 0.222, 0.2], [1.72, 0.232, 0.215], [1.83, 0.18], [1.9, 0.1], [1.93, 0.01]] : [[1.54, 0.2, 0.18], [1.72, 0.232, 0.215], [1.86, 0.15], [1.93, 0.01]], n, 0, -0.045);
  s(10).tube([[1.74, 0.46], [1.77, 0.44], [1.80, 0.215], [1.92, 0.19], [1.97, 0.01]], hi ? 16 : 9);
  for (const [p, x] of [[2, -0.262], [3, 0.262]]) s(p).tube(hi ? [[1.43, 0.03], [1.40, 0.075], [1.33, 0.088], [1.16, 0.08], [1.0, 0.088], [0.99, 0.052], [0.82, 0.048], [0.76, 0.058], [0.70, 0.02]] : [[1.4, 0.08], [1.0, 0.08], [0.72, 0.03]], hi ? 8 : 4, x);
  for (const [p, x] of [[4, -0.115], [5, 0.115]]) { s(p).tube(hi ? [[0.8, 0.095], [0.4, 0.075], [0.08, 0.06]] : [[0.8, 0.09], [0.42, 0.075], [0.07, 0.065]], hi ? 7 : 4, x); G.box(x, 0.05, 0.05, 0.13, 0.1, 0.27); }
  s(7).tube([[0.78, 0.03], [0.16, 0.045]], hi ? 6 : 3, 0.262);
  s(8).tube([[0.2, 0.03], [0.1, 0.075], [-0.04, 0.065], [-0.24, 0.008]], hi ? 8 : 4, 0.262);
  s(9).box(0, 1.16, 0.42, 0.55, 0.5, 0.46);
  if (hi) {
    s(1).box(0, 1.615, 0.222, 0.045, 0.055, 0.05);
    for (const x of [-0.085, 0.085]) { s(14).box(x, 1.675, 0.203, 0.05, 0.072, 0.02); s(15).box(x, 1.745, 0.192, 0.092, 0.02, 0.035); }
    const V = (x, y) => new THREE.Vector3(x, y, Math.sqrt(0.202 ** 2 - x * x) + 0.012); s(16);
    for (let k = 0; k < 8; k++) { const a = -0.08 + k * 0.02, b = a + 0.02; G.quad(V(a, 1.548), V(b, 1.548), V(b, 1.562), V(a, 1.562)); }
  }
  s(17); loaf(G, 0.262, 0.6, 0.02, 0.27, hi ? 8 : 5, hi ? 7 : 5);
  const w = hi ? 11 : 7;
  for (let i = 0; i < w; i++) { const a = (i / w) * 6.2832; s(12).box(Math.cos(a) * 0.235, 1.765, Math.sin(a) * 0.235 - 0.02, 0.115, 0.09, 0.115); }
  for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.2832; s(11).box(Math.cos(a) * 0.38, 2.22, Math.sin(a) * 0.38, 0.09, 0.05, 0.09); }
  return G;
}

const CLOTH = [[0.36, 0.25, 0.15], [0.44, 0.34, 0.22], [0.27, 0.22, 0.17], [0.33, 0.17, 0.11], [0.22, 0.24, 0.20], [0.46, 0.40, 0.30]];
// Dyed cloth, bare heads, visible faces. Never white robes.
const CREED = [[0.02, 0.36, 0.40], [0.86, 0.33, 0.04], [0.30, 0.08, 0.42], [0.62, 0.035, 0.09]];

const FLOCK = [[0.10, 0.46, 0.50], [0.86, 0.27, 0.025], [0.34, 0.08, 0.52]];
export class People {
  constructor(sim) {
    const n = (this.n = sim.n);
    const g = figure(false).build(true), gh = figure(true).build(true); this.geos = [g, gh]; this.map = new Int32Array(n).fill(-1);
    this.A = inst(n, 4); this.B = inst(n, 4); this.C = inst(n, 4); this.D = inst(n, 4); this.E = inst(n, 4); this.F = inst(n, 4);
    ['A', 'B', 'C', 'D', 'E', 'F'].forEach((k) => { g.setAttribute('i' + k, this[k]); gh.setAttribute('i' + k, this[k]); });
    this.k = new Float32Array(n * 6); // smoothed joints: armL, armR, splay, lean, crouch, stride
    this.ph = new Float32Array(n); this.col = new Float32Array(n * 3); this.torch = new Float32Array(n); this.f = new Float32Array(n * 7); this.vis = new Float32Array(n).fill(1); this.last = new Float32Array(n); // joy, fear, anger, elbow, wonder, head yaw, head pitch
    this.px = new Float32Array(n); this.py = new Float32Array(n); this.pz = new Float32Array(n);
    for (let i = 0; i < n; i++) { const c = CLOTH[(sim.sense[i] * 997 | 0) % 6]; for (let q = 0; q < 3; q++) this.col[i * 3 + q] = c[q]; }
    const m = material({
      vert: `in float aP; in vec4 iA, iB, iC, iD; in vec4 iE, iF; uniform float uTime; out vec3 vW, vN; flat out vec4 vD; flat out vec4 vE; flat out float vP; out vec3 vL;
      mat2 R(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
      void main(){
        vec3 p = position, n = normal; int fl = int(iD.w + .5); float P = aP; bool hide = false; float hat = floor(iE.x * 4.);
        if (P > 6.5 && P < 8.5) hide = (fl & 1) == 0; else if (P > 8.5 && P < 9.5) hide = (fl & 2) == 0;
        else if (P > 10.5 && P < 11.5) hide = (fl & 4) == 0; else if (P > 9.5 && P < 10.5) hide = hat != 1. || (fl & 112) != 0; else if (P == 12.) hide = (fl & 16) == 0; else if (P > 16.5) hide = (fl & 128) == 0; 
        float joy = iF.x, fear = iF.y, rage = iF.z;
        if (P > 12.5 && P < 16.5) {
          float sx = sign(p.x), bl = step(.965, fract(uTime * .23 + iE.x * 37.)) * (1. - fear);
          if (P < 14.5) { p.y = 1.675 + (p.y - 1.675) * (1. + fear * .30 - rage * .38 - joy * .30) * (1. - bl * .9); p.x = sx * .085 + (p.x - sx * .085) * (1. + fear * .12); p.xy += vec2(clamp(iE.z, -.5, .5) * .02, 0.); }
          else if (P < 15.5) { float u = (abs(p.x) - .085) / .046; p.y += fear * (.045 - u * .026) + rage * (-.022 + u * .034) + joy * .016 + step(.5, fract(iE.x * 5.7)) * (1. - rage) * .012; }
          else { float u = p.x / .08, sd = p.y > 1.555 ? 1. : -1.; float shout = rage * (.55 + .45 * sin(uTime * 9. + iE.x * 70.)), sing = joy * .5 * (.5 + .5 * sin(uTime * 3.1 + iE.x * 9.));
            float op = max(max(fear * .9, shout), sing); p.x *= 1. - fear * .42 + joy * .12; p.y += (joy * 1.1 - rage * .75 - fear * .35) * (u * u - .45) * .044 + sd * op * .042 * (1. - u * u); }
        }
        if (P == 8.) { p.xz = vec2(.262, 0.) + (p.xz - vec2(.262, 0.)) * (1. + .3 * sin(uTime * 17. + iE.x * 60.)); p.y -= .1 * sin(uTime * 23. + iE.x * 90.) * step(p.y, 0.); }
        bool rArm = P == 3. || P == 7. || P == 8. || P == 17., lArm = P == 2.;
        if (rArm || lArm) { float sx = rArm ? 1. : -1.; vec3 pv = vec3(sx * .235, 1.36, 0.); { float e = iF.w * (P > 6.5 ? 1. : smoothstep(1.16, 1.02, p.y)); vec3 eb = vec3(sx * .262, 1.1, 0.); p -= eb; mat2 em = R(-e); p.yz = em * p.yz; n.yz = em * n.yz; p += eb; } p -= pv; mat2 z = R(iB.z < -.9 ? (rArm ? -iB.z : -.12) : sx * iB.z); p.xy = z * p.xy; n.xy = z * n.xy; mat2 x = R(-(rArm ? iB.y : iB.x)); p.yz = x * p.yz; n.yz = x * n.yz; p += pv; }
        if (P == 4. || P == 5.) { float a = P == 4. ? iC.y : -iC.y; float kn = max(a, 0.) * 1.15 * smoothstep(.48, .36, p.y); p.y -= .43; mat2 kr = R(kn); p.yz = kr * p.yz; n.yz = kr * n.yz; p.y += .43; p.y -= .82; mat2 x = R(a); p.yz = x * p.yz; n.yz = x * n.yz; p.y += .82; p.z += iC.x * .22 * (1. - p.y); p.y = mix(p.y, p.y * .36, iC.x); }
        else { if (P == 1. || P == 6. || P == 10. || P > 11.5 && P < 16.5) { float l = clamp(iB.w, -.5, .5) * -.6 + iE.w; p.y -= 1.45; p *= 1.2; mat2 h = R(l); p.yz = h * p.yz; n.yz = h * n.yz; mat2 yw = R(-iE.z); p.xz = yw * p.xz; n.xz = yw * n.xz; p.y += 1.45; }
          p.y -= .8; mat2 x = R(iB.w); p.yz = x * p.yz; n.yz = x * n.yz; p.y += .8 - iC.x * .5; }
        if (iC.z != 0.) { mat2 t = R(iC.z); p.y -= .9; p.yz = t * p.yz; n.yz = t * n.yz; p.y += .9; }
        mat2 h = R(-iA.w); p.xz = h * p.xz; n.xz = h * n.xz;
        p *= iC.w; vW = p + iA.xyz; vN = n; vD = iD; vE = iE; vP = P; vL = position;
        gl_Position = hide || iC.w <= 0. ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(vW, 1.);
      }`,
      frag: CRUST + `in vec3 vW, vN; flat in vec4 vD; flat in vec4 vE; flat in float vP; in vec3 vL;
      void main(){ vec3 N = normalize(vN), c = vD.rgb, em = vec3(0.); float P = vP, s = vE.x; int fl = int(vD.w + .5);
        vec3 skin = mix(vec3(.62,.38,.24), vec3(.22,.115,.065), fract(s * 7.7));
        if (P == 1. || P == 2. || P == 3.) c = P == 1. ? skin : mix(skin, vD.rgb * .92, step(.985, vL.y));
        else if (P == 0.) { c = mix(c, c * .35 + vec3(.05,.035,.02), smoothstep(.02, .01, abs(vL.y - .98))); c = mix(c, c * .62, step(vL.y, .555)); }
        else if (P == 4. || P == 5.) c = vec3(.13,.09,.06);
        else if (P == 6.) c = mix(vec3(.045,.03,.02), vec3(.30,.17,.07), fract(s * 13.));
        else if (P == 7.) c = vec3(.12,.07,.04);
        else if (P == 8.) { c = vec3(0.); float q = clamp((.2 - vL.y) / .44, 0., 1.), far = smoothstep(25., 90., length(uCam - vW)); vec3 fc = vE.y < .5 ? vec3(5.4,3.8,1.9) : vE.y < 1.5 ? vec3(6.8,1.9,.26) : vE.y < 2.5 ? vec3(2.7,1.7,6.4) : vec3(6.4,2.8,.75); em = mix(mix(fc * .5 + vec3(.3,.4,.1), fc * vec3(.32,.2,.14), smoothstep(.25, 1., q)), fc, far); }
        else if (P == 9.) c = vec3(.72,.69,.62);
        else if (P == 10.) c = vec3(.70,.53,.24);
        else if (P == 17.) { vec3 l = (vL - vec3(.262,.6,.02)) / .27; c = crust(l, -l.y, vn(vL.xz * 23.)); }
        else if (P == 15.) c = mix(vec3(.045,.03,.02), vec3(.20,.11,.05), fract(s * 13.));
        else if (P == 16.) c = mix(skin * .28, vec3(.055,.012,.012), .7);
        else if (P == 14.) c = vec3(.02,.015,.012);
        else if (P == 12.) c = mix(vec3(.85,.62,.20), vec3(.80,.24,.22), step(.5, fract(s * 5.1))) * .8 + vD.rgb * .2;
        else if (P == 11.) { c = vec3(0.); em = vec3(6., 4., 1.3); }
        if ((fl & 8) != 0) em += c * .10;
        oCol = vec4(fog(shade(c, N, vW, .12, .62 + .38 * N.y) + em, vW), 1.); }`,
    });
    this.mesh = castShadow(new THREE.Mesh(g, m)); this.mesh.frustumCulled = false;
  }
  snapshot(sim) { this.px.set(sim.x); this.py.set(sim.y); this.pz.set(sim.z); }

  update(sim, time, dt, al, night, hover, cull) {
    let m = 0; const near = cull.dist < 62, grow = 1.16 + 0.24 * clamp((cull.dist - 60) / 75, 0, 1), fr = cull.follow, fx = fr >= 0 ? sim.x[fr] - cull.cx : 0, fz = fr >= 0 ? sim.z[fr] - cull.cz : 0, fl2 = fx * fx + fz * fz || 1; if (this.mesh.geometry !== this.geos[+near]) this.mesh.geometry = this.geos[+near];
    const { A, B, C, D, E, F, k, ph, col } = this, ef = F.array, ex = this.f, a = A.array, b = B.array, c = C.array, d = D.array, e = E.array;
    const f = Math.min(1, dt * 9), cf = Math.min(1, dt * 0.8), cs = Math.min(1, dt * 3), sin = Math.sin, TG = [0, 0, 0, 0, 0, 0];
    this.torches = this.torches || new Float32Array(this.n * 4); this.tc = this.tc || new Uint8Array(this.n); let nt = 0;
    for (let i = 0; i < this.n; i++) {
      const st = sim.state[i], ps = sim.pose[i], sn = sim.sense[i], rite = st === S.RITE;
      let x = this.px[i] + (sim.x[i] - this.px[i]) * al, y = this.py[i] + (sim.y[i] - this.py[i]) * al, z = this.pz[i] + (sim.z[i] - this.pz[i]) * al;
      if (Math.abs(sim.x[i] - this.px[i]) > 4) { x = sim.x[i]; y = sim.y[i]; z = sim.z[i]; }
      this.map[i] = -1; if (sim.hidden[i]) continue;
      if (near && (Math.abs(x - cull.x) > cull.dist * 1.35 + 9 || z > cull.z + cull.dist * 0.95 + 4 || z < cull.z - cull.dist * 2.4 - 30) && i !== sim.god.held) continue;
      // Whoever stands between you and the one you are watching thins to nothing.
      let show = 1;
      if (near && i !== fr && i !== sim.star && i !== sim.god.held) {
        const rx = x - cull.cx, rz = z - cull.cz; if (rx * rx + rz * rz < cull.clear) show = 0;
        else if (fr >= 0) { const u = (rx * fx + rz * fz) / fl2; if (u > 0 && u < 0.97 && Math.abs(rx * fz - rz * fx) / Math.sqrt(fl2) < 1.05) show = 0; }
      }
      this.vis[i] += (show - this.vis[i]) * Math.min(1, dt * 14); if (this.vis[i] < 0.55) continue;
      // In a rite the whole square moves as one wave; on their own, people are out of step.
      const t = rite ? time - (Math.hypot(x - sim.v[sim.vil[i]].x, z - sim.v[sim.vil[i]].z)) * 0.055 : st === S.CAST && sim.riteW[i] > 0.5 ? time + sn * 0.22 : time + sn * 40; // believers keep time with each other
      let al_ = 0.08, ar = 0.08, el = 0.18, sp = 0.12, le = 0, cr = 0, sw = 0, tum = 0, hop = 0, spin = 0, wave = 0;
      if (ps === P.WALK || ps === P.RUN || ps === P.CARRY) {
        let v = sim.speed[i]; if (rite) { v = 4.5; hop = Math.abs(sin(t * 9)) * 0.16; ph[i] = t * 9; } else ph[i] += dt * v * 2.35 / sim.size[i];
        const w = sin(ph[i]) * Math.min(1, v * 0.26 + 0.12); sw = w * 0.75; al_ = -w * 0.8; ar = w * 0.8; le = v > 3.4 ? 0.3 : 0.05; el = v > 3.4 ? 1.5 : 0.4; if (!rite) hop = Math.abs(sin(ph[i])) * 0.05 * Math.min(2, v * 0.4);
        if (ps === P.RUN && sim.fear[i] > 0.4 && st !== S.RIOT && st !== S.SLOT && st !== S.FEUD && st !== S.SWARM) { al_ = 2.7 + w * 0.4; ar = 2.7 - w * 0.4; sp = 0.4; el = 0.3; } else if (ps === P.RUN && st === S.RIOT) { ar = 2.9 + w * 0.5; el = 0.8; le = 0.42; }
        if (ps === P.CARRY) { al_ = ar = 0.85; el = 0.9; le = -0.12; }
      } else if (ps === P.HOE) { const q = sin(t * 3.1); al_ = ar = 1.5 + q * 0.95; le = 0.38 - q * 0.34; sw = 0.2; } else if (ps === P.GAZE) { le = -0.2; const q = sin(t * 0.9); if (sn > 0.62) { ar = 1.95 + sin(t * 2) * 0.12; el = 0; sp = 0.05; sw = 0.22; } else if (sn > 0.42) { al_ = 1.95; el = 1.75; sp = -0.2; le = 0.02; } else if (sn > 0.26) { al_ = ar = 0.6; el = 2.2; sp = -0.3; } else { le = 0.24 + q * 0.1; al_ = ar = -0.35; el = 0.5; hop = Math.max(0, q) * 0.09; } } else if (ps === P.ARMS) { const q = sin(t * 2.2); al_ = ar = 2.75 + q * 0.2; sp = 0.42 + q * 0.16; le = -0.14; hop = Math.max(0, q) * 0.1; } else if (ps === P.BOW) { const q = 0.5 + 0.5 * sin(t * 1.5), u = q * q * (3 - 2 * q); cr = 1; le = 0.1 + u * 1.25; al_ = ar = 2.7 - u * 0.2; sp = 0.2; } else if (ps === P.PRONE) { cr = 1; le = 1.42; al_ = ar = 2.9; } else if (ps === P.DANCE) { al_ = 2.3 + sin(t * 6) * 0.5; ar = 2.3 - sin(t * 6) * 0.5; sp = 0.6; hop = Math.abs(sin(t * 6)) * 0.28; sw = sin(t * 6) * 0.5; spin = rite ? t * 2.6 : t * 2.2; } else if (ps === P.COWER) { cr = 0.85; le = 0.7 + sin(t * 26) * 0.03; al_ = ar = 2.1; el = 1.5; sp = -0.35; } else if (ps === P.THROW) { const q = (t * 0.9) % 1; ar = q < 0.6 ? 3.6 * (q / 0.6) : 3.6 * (1 - (q - 0.6) / 0.4); al_ = 1.3; el = q < 0.6 ? 1.1 : 0.1; le = q < 0.6 ? -0.28 : 0.5; sw = q < 0.6 ? 0.5 : -0.45; } else if (ps === P.RAGE) { const q = sin(t * 7.5), w = sin(t * 7.5 + 1.2); ar = 2.45 + q * 0.5; al_ = sn > 0.75 ? 2.45 - w * 0.5 : 1.0 + w * 0.5; el = 1.15 - q * 0.55; sp = 0.3; le = 0.24 + 0.14 * w; hop = Math.max(0, q) * 0.24; sw = 0.38 * Math.sign(w); } else if (ps === P.HEAVE) { const q = 0.5 + 0.5 * sin(sim.time * 3.3); le = 0.34 + q * 0.34; al_ = 0.75; ar = 0.95; el = 2.15; sp = -0.12; sw = 0.62 * Math.sign(sin(sim.time * 1.65 + sn)); cr = 0.1 + q * 0.12; } else if (ps === P.BLOCK) { al_ = ar = 0.25; sp = 1.42 + sin(t * 5) * 0.05; el = 0.1; le = 0.06; sw = 0.25; } else if (ps === P.HOP) { const q = Math.abs(sin(t * 3.9)); hop = q * 1.05; cr = 0.45 * Math.max(0, 0.35 - q) / 0.35; al_ = ar = 0; sp = 0.06; el = 0; sw = 0; } else if (ps === P.SQUAT) { const q = (t * 0.55) % 1, u = 1 - 0.55 * (q < 0.24 ? sin(q / 0.24 * 3.1416) : 0); cr = 1.4 * u; // down there most of the time
         al_ = ar = 2.5; el = 1.9; sp = 0.55; le = 0.08 * u; } else if (ps === P.FLAP) { const q = sin(t * 7.5); al_ = ar = 0; sp = 1.4 + q * 1.1; el = 0; hop = Math.max(0, sin(t * 7.5 - 1.3)) * 0.2; sw = 0.2; } else if (ps === P.SPIN) { al_ = ar = 0; sp = 1.5; el = 0; spin = t * 5.2; sw = 0.25; hop = Math.abs(sin(t * 5.2)) * 0.06; } else if (ps === P.WAVE) { ar = 0; sp = 2.55 + sin(t * 7) * 0.42; el = 0; al_ = 0; wave = 1; le = -0.05; } else if (ps === P.SHRUG) { const q = 0.5 + 0.5 * sin(t * 3.4); al_ = ar = 0.55 + q * 0.25; el = 1.35; sp = 0.75 + q * 0.2; hop = q * 0.04; le = -0.06; } else if (ps === P.TELL) { al_ = 2.2 + sin(t * 4.3) * 0.7; ar = 2.0 + sin(t * 5.1 + 1) * 0.8; sp = 0.75 + 0.35 * sin(t * 3.1); el = 0.3; le = 0.12 * sin(t * 2.3); hop = Math.max(0, sin(t * 4.3)) * 0.13; } else if (ps === P.HELD) { al_ = 2.5 + sin(t * 13) * 0.5; ar = 2.5 + sin(t * 11 + 1) * 0.5; sp = 0.6; sw = sin(t * 12) * 0.75; spin = sin(t * 1.3) * 0.6; } else if (ps === P.TUMBLE) { al_ = 2.4; ar = 2; sp = 0.9; sw = 0.7; tum = time * 8 + sn * 6; } else if (ps === P.DEAD) { tum = -1.5; al_ = 0.7; ar = 0.3; sp = 0.7; } else if (ps === P.CHAT) { ar = 0.45 + sin(t * 3.7) * 0.35; el = 1.1 + sin(t * 2.9) * 0.5; al_ = 0.2 + Math.max(0, sin(t * 2.3)) * 0.4; le = sin(t * 1.9) * 0.05; } else if (ps === P.MOURN) { cr = 1; le = 0.5 + sin(t * 1.4) * 0.14; al_ = ar = 1.0; el = 2.2; sp = -0.3; } else if (ps === P.PICK) { const q = 0.5 + 0.5 * sin(t * 4.5); le = 0.4 + q * 0.95; cr = 0.3; al_ = ar = 1.0 + q * 0.4; } else if (ps === P.FREEZE) { al_ = ar = 0; sp = 0.02; le = -0.1; }
      const mob = st === S.RIOT && (sn > 0.84 || sim.role[i] === 9);
      const lit = mob ? 1 : st === S.SWARM ? (sim.ink[i] !== 1 ? 1 : 0) : night > 0.12 && (st === S.SLOT || st === S.RITE) && sim.ink[i] !== 1 ? 1 : night > 0.45 && (sn < 0.1 || sim.prophet[i]) && st !== S.HELD ? 1 : 0;
      // The blast wave puts the lights out as it passes. They come back one by one, from each other.
      const bl = sim.blast; if (bl) { const bt = sim.time - bl.t, bd = Math.hypot(x - bl.x, z - bl.z); if (bt * 62 > bd && bt < 2.2 + bd * 0.012 + sn * 3.2 && bd < 120) { this.torch[i] = 0; if (bt * 62 < bd + 9 && st === S.SWARM) sim.jump[i] = sim.time - 0.05; } }
      this.torch[i] += (lit - this.torch[i]) * Math.min(1, dt * 3);
      if (this.torch[i] > 0.5) { if (!mob) { ar = Math.max(ar, rite || st === S.SWARM ? 2.95 + (ps === P.BOW ? -le * 0.8 : 0) : 2.1); el = rite || st === S.SWARM ? 0 : 0.2; } else el = 0.25; }
      const jt = (sim.time - sim.jump[i]) * 2.6; if (jt > 0 && jt < 1) { hop = 4 * jt * (1 - jt) * 1.05; al_ = ar = 2.6; el = 0.2; sp = 0.75; le = -0.15; }
      TG[0] = al_; TG[1] = ar; TG[2] = sp; if (!wave && k[i * 6 + 2] > 2.2 && sp < 1) k[i * 6 + 2] = sp; TG[3] = le; TG[4] = cr; TG[5] = sw;
      const q = i * 6; for (let j = 0; j < 6; j++) k[q + j] += (TG[j] - k[q + j]) * (j === 5 ? 1 : ps >= P.HOP && ps !== P.SHRUG ? Math.min(1, dt * 24) : f);
      // The face, and where it is turned.
      const near2 = (cull.lx - x) ** 2 + (cull.lz - z) ** 2, angry = st === S.RIOT || st === S.THROW || st === S.FEUD, scared = st === S.FLEE || st === S.COWER || st === S.HELD && sim.love[i] < 0.4 || st === S.AIR || ps === P.BLOCK || jt > 0 && jt < 2.2;
      const anger = angry ? 1 : clamp(sim.anger[i] * 1.5 - 0.3, 0, 1), dreadF = scared && !angry ? 1 : clamp((sim.fear[i] - sim.love[i]) * 1.3, 0, 0.75) * (1 - anger), joyF = angry && !(ps === P.DANCE) || scared ? 0 : st === S.MOURN ? 0 : ps === P.DANCE || ps === P.ARMS || ps === P.HOP || ps === P.TELL ? 1 : clamp(0.18 + sim.love[i] * 1.2 - sim.fear[i], 0, 1) * (1 - anger);
      let yaw = 0, pit = 0; const awake = sim.aware[i] > 0.1 && (near2 < 900 || cull.sky && st !== S.FLEE) && (i === cull.friend || !(angry || st === S.FLEE || st === S.SHUN || st === S.MOURN || st === S.COWER || st === S.HELD || ps === P.HOE || ps === P.PICK || ps === P.PRONE || ps === P.BOW && rite || ps === P.DANCE || st === S.CAST && !sim.act.god[i]));
      if (awake && (i === fr || sin(time * 0.31 + sn * 50) > -0.55)) { yaw = Math.atan2(cull.lx - x, cull.lz - z) - sim.head[i]; yaw -= Math.round(yaw / 6.2832) * 6.2832; if (Math.abs(yaw) > 2.1) yaw = 0; else { yaw = clamp(yaw, -1.15, 1.15); pit = -clamp(Math.atan2(cull.ly - y - 1.6, Math.sqrt(near2)), -0.3, cull.sky ? 1.0 : 0.75); } } else if (st === S.GO || st === S.CHAT) yaw = sin(time * 0.7 + sn * 80) * 0.35;
      // One child has had enough of the sky, and wants to know whether you are seeing this too.
      const star = i === sim.star && cull.sky; if (star) { const k = clamp((time - 0.55) * 2.6, 0, 1); sim.head[i] = Math.PI * (1 - k * k * (3 - 2 * k)) - 0.12 * k; yaw = k < 1 ? 0.5 * Math.sin(k * 3.14) : Math.sin(time * 1.3) * 0.08; pit = k < 0.5 ? -0.5 : 0.04; this.torch[i] = 1; }
      const xq = i * 7, xf = Math.min(1, dt * 6); ex[xq] += ((ps === P.DANCE && angry ? 1 : joyF) - ex[xq]) * xf; ex[xq + 1] += (dreadF - ex[xq + 1]) * xf * 1.5; ex[xq + 2] += ((ps === P.DANCE ? 0 : anger) - ex[xq + 2]) * xf; ex[xq + 3] += (el - ex[xq + 3]) * f; ex[xq + 5] += (yaw - ex[xq + 5]) * xf; ex[xq + 6] += (pit - ex[xq + 6]) * xf;
      let snap = 0; const cd = sim.creed[i], base = CLOTH[(sn * 997 | 0) % 6], fm = st === S.RITE || st === S.SLOT || st === S.SWARM;
      if (time - this.last[i] > 0.3) snap = 1; this.last[i] = time; const cc = cd === 0 && sim.vil[i] === 1 ? 3 : cd; const faith = cd === 255 ? 0 : Math.min(0.92, (sim.c[cd][i] - 0.1) * 1.25) * (sn < 0.12 ? 0.4 : 1), dread = 1 - 0.72 * clamp((sim.fear[i] - sim.love[i]) * 1.8 - 0.2, 0, 1);
      for (let j = 0; j < 3; j++) {
        let g = sim.other[i] ? [0.30, 0.42, 0.06][j] : base[j] + ((cd === 255 ? 0 : CREED[cc][j] * dread) - base[j]) * faith;
        if (fm) { const ink = sim.ink[i]; const dc = st === S.SWARM ? FLOCK[Math.max(0, sim.vigil?.fl[i] ?? 0)][j] : CREED[cd < 3 ? cd : Math.max(0, sim.v[sim.vil[i]].doctrine)][j] * (0.45 + 0.55 * dread); g = ink === 1 ? 0.02 + dc * 0.05 : ink === 2 ? [0.95, 0.55, 0.08][j] : dc * 1.15 + 0.03; }
        if (sim.prophet[i]) g = [1, 0.72, 0.2][j];
        col[i * 3 + j] += (g - col[i * 3 + j]) * (snap || (st === S.SWARM ? cs : st === S.CAST ? Math.min(1, dt * 2.2) : cf));
      }
      const o = m * 4, iw = m * 4; this.map[i] = m++; d[o] = col[i * 3]; d[o + 1] = col[i * 3 + 1]; d[o + 2] = col[i * 3 + 2];
      d[o + 3] = (this.torch[i] > 0.5 ? 1 : 0) + (st === S.HAUL ? 2 : 0) + (hover === i || cull.friend === i ? 8 : 0) + (faith > 0.45 && sn > 0.45 && !(sim.fear[i] > 0.32 && sim.fear[i] > sim.love[i]) ? 16 : 0) + (fm || sim.vigil ? 32 : 0) + (st === S.RIOT ? 64 : 0) + (sim.loaf[i] > sim.time && this.torch[i] <= 0.5 && st !== S.RIOT ? 128 : 0);
      a[o] = x; a[o + 1] = y + hop; a[o + 2] = z; a[o + 3] = (st === S.HELD ? Math.atan2(cull.cx - x, cull.cz - z) : sim.head[i]) + spin;
      b[o] = k[q]; b[o + 1] = k[q + 1]; b[o + 2] = k[q + 2] * (wave ? -1 : 1); b[o + 3] = k[q + 3];
      c[o] = k[q + 4]; c[o + 1] = k[q + 5]; c[o + 2] = tum; c[o + 3] = sim.size[i] * grow * this.vis[i];
      if (st === S.DEAD) a[o + 1] -= 0.75 + Math.max(0, 3 - sim.timer[i]) * 0.4;
      e[iw] = sn; e[iw + 1] = st === S.SWARM ? sim.vigil?.fl[i] ?? 3 : cd < 3 ? cd : 3; e[iw + 2] = ex[xq + 5]; e[iw + 3] = ex[xq + 6]; ef[iw] = ex[xq]; ef[iw + 1] = ex[xq + 1]; ef[iw + 2] = ex[xq + 2]; ef[iw + 3] = ex[xq + 3];
      if (this.torch[i] > 0.3) { this.torches[nt * 4] = x; this.torches[nt * 4 + 1] = z; this.torches[nt * 4 + 2] = this.torch[i]; this.torches[nt * 4 + 3] = fm ? 1 : 1.5; this.tc[nt] = e[iw + 1]; nt++; }
    }
    this.nt = nt; this.geos[0].instanceCount = this.geos[1].instanceCount = m;
    for (const q of [A, B, C, D, E, F]) q.needsUpdate = true;
  }
}
