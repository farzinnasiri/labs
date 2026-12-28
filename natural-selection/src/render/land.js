import * as THREE from 'three';
import { material, U, COMMON } from './glsl.js';
import { baseHeight, fbm, X_MIN, X_MAX, Z_MIN, Z_MAX } from '../sim/terrain.js';
import { CX, CZ } from '../sim/world.js';

const GX = 385, GZ = 145, GS = 0.5, OX = -96, OZ = -72; // drawn land: wider than the simulated part
export const FACE = 15;                                   // how deep the cut goes
const SNOWLINE = /* glsl */ `float snowAt(vec3 p, float ny, float nz){ return smoothstep(.55,.8,ny) * smoothstep(0.,.35, uSnow*1.5 - .35 + max(0., p.y-7.)*.05 + (nz-.5)*.5) * step(uSea+.05, p.y); }`;

export class Land {
  constructor(scene, terrain) {
    this.terrain = terrain; this.version = 0;
    this.base = new Float32Array(GX * GZ);
    for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) this.base[j * GX + i] = baseHeight(OX + i * GS, OZ + j * GS, terrain.seed);
    this.half = new Uint16Array(GX * GZ);
    this.h = new Float32Array(GX * GZ);
    this.tex = new THREE.DataTexture(this.half, GX, GZ, THREE.RedFormat, THREE.HalfFloatType); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; U.uHeight.value = this.tex;
    this.foodData = new Uint16Array(CX * CZ); this.food = new THREE.DataTexture(this.foodData, CX, CZ, THREE.RedFormat, THREE.HalfFloatType); this.food.minFilter = this.food.magFilter = THREE.LinearFilter; U.uFood.value = this.food;

    this.P = new Float32Array(256 * 40); this.pd = new Uint8Array(256 * 40); this.press = new THREE.DataTexture(this.pd, 256, 40, THREE.RedFormat); this.press.minFilter = this.press.magFilter = THREE.LinearFilter; U.uPress.value = this.press;

    // surface
    const g = new THREE.PlaneGeometry(1, 1, GX - 1, GZ - 1), pos = g.attributes.position;
    for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) pos.setXYZ(j * GX + i, OX + i * GS, 0, OZ + j * GS);
    g.setIndex((() => { const a = []; for (let j = 0; j < GZ - 1; j++) for (let i = 0; i < GX - 1; i++) { const k = j * GX + i; a.push(k, k + GX, k + 1, k + 1, k + GX, k + GX + 1); } return a; })());
    const vs = /* glsl */ `out vec3 vP; void main(){ vP = position; vP.y = ground(vP.xz); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.); }`;
    this.mat = material({ vertexShader: vs, fragmentShader: /* glsl */ `in vec3 vP; ${SNOWLINE}
      void main(){
        float e = .35; vec3 n = normalize(vec3(ground(vP.xz - vec2(e,0)) - ground(vP.xz + vec2(e,0)), 2.*e, ground(vP.xz - vec2(0,e)) - ground(vP.xz + vec2(0,min(e, -vP.z)))));
        float a = fbm2(vP.xz*.55), b = fbm2(vP.xz*3.1 + 4.), f = texture(uFood, vec2((vP.x+64.)/128., (vP.z+20.)/20.)).r;
        n = normalize(n + vec3(b - .5, 0., vnoise(vP.xz*4.7) - .5)*.35);
        float under = uSea - vP.y, shore = smoothstep(1.1, .1, abs(under + .15) + (a-.5)*.8);
        vec3 soil = mix(vec3(.115,.080,.048), vec3(.215,.150,.088), a*1.1), sod = mix(vec3(.10,.115,.035), vec3(.22,.20,.065), b);
        vec3 c = mix(soil, sod, smoothstep(.12, .6, f) * smoothstep(.72,.9,n.y));
        c = mix(c, vec3(.30,.225,.185)*(.7+.6*b), smoothstep(.86,.66,n.y));
        c = mix(c, vec3(.62,.47,.29)*(.8+.35*b), shore*.85); c = mix(c, vec3(.42,.38,.25)*(.6+.6*b), smoothstep(.4,2.4,under)*.8);
        c = mix(c, vec3(.40,.25,.13), uDry*.5*(1.-shore)); c = mix(c, vec3(.045,.04,.04), uAsh*.7*step(0.,-under));
        c *= 1. - .55*press(vP.xz)*step(under, .3); float sn = snowAt(vP, n.y, b); c = mix(c, vec3(.80,.85,.92), sn);
        float s; vec3 L = lit(vP, n, .92, .1, s); vec3 o = c*L; if (uBlast.w > .001) { float r = length(vP.xz - uBlast.xy), cr = fbm2(vP.xz*1.3 + 3.); o += vec3(3.2,.75,.12)*uBlast.w*smoothstep(6.5, 1., r + cr*4.)*smoothstep(.42,.56,cr); o += vec3(1.3,.7,.35)*exp(-pow((r - uBlast.z)*.7, 2.))*uBlast.w*.16; }
        vec3 V = normalize(cameraPosition - vP); o += uSunCol*s*pow(max(dot(n, normalize(uSun+V)),0.), 40.)*(shore*.25 + sn*.25);
        outColor = vec4(haze(o, vP), 1.);
      }` });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; scene.add(this.mesh);
    this.depth = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: U, side: THREE.DoubleSide, vertexShader: COMMON + vs, fragmentShader: 'precision highp float; out vec4 o; void main(){ o = vec4(1.); }' });
    this.mesh.userData.depth = this.depth;

    // the cut: rock laid down over time, newest on top
    this.rows = 1024; this.record = new Uint8Array(this.rows * 4); this.recordTex = new THREE.DataTexture(this.record, 1, this.rows); this.recordTex.minFilter = this.recordTex.magFilter = THREE.LinearFilter; this.recordTex.wrapT = THREE.RepeatWrapping;
    this.recordTex.needsUpdate = true; this.uLayer = { value: 0 }; this.layer = 0;
    let seedc = [58, 40, 26];
    for (let i = 0; i < this.rows; i++) { if (Math.random() < 0.09) { const k = Math.random(); seedc = [70 + 95 * k, 48 + 66 * k, 34 + 42 * k + 18 * Math.random()]; } this.record.set([...seedc.map((v) => v + 10 * (Math.random() - 0.5)), 0], i * 4); }
    const f = new THREE.PlaneGeometry(1, 1, GX - 1, 1), fp = f.attributes.position;
    for (let j = 0; j < 2; j++) for (let i = 0; i < GX; i++) fp.setXYZ(j * GX + i, OX + i * GS, j ? 0 : 1, 0);
    this.face = new THREE.Mesh(f, material({ side: THREE.DoubleSide, uniforms: { uRecord: { value: this.recordTex }, uLayer: this.uLayer },
      vertexShader: `out vec3 vP; out float vTop; void main(){ vP = vec3(position.x, 0., 0.); vTop = ground(vec2(position.x, 0.)); vP.y = position.y > .5 ? vTop : -${FACE}.; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: /* glsl */ `in vec3 vP; in float vTop; uniform sampler2D uRecord; uniform float uLayer;
      void main(){
        float d = vTop - vP.y, up = uLayer/22. - d, wob = (fbm2(vec2(vP.x*.16, up*.12)) - .5)*1.5 + (vnoise(vec2(vP.x*.9, up*2.)) - .5)*.16;
        float depth = max(0., d + wob*smoothstep(0., 1.6, d));
        vec4 r = texture(uRecord, vec2(.5, (uLayer - depth*22.)/1024.));
        vec2 mp = vec2(vP.x, uLayer/22. - d); mat2 rot = mat2(.80,.60,-.60,.80); vec2 gp = rot*mp; float g = fbm2(gp*4.3 + 1.7*vec2(fbm2(gp*2.1), fbm2(gp*2.3+5.))); vec2 pc = gp*3.1, pi = floor(pc), pf = fract(pc); float pd = 9., ph = 0.; for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) { vec2 o = vec2(x,y); float hh = hash2(pi+o+.7); vec2 cpt = o + .2 + .6*vec2(hh, fract(hh*91.7)); vec2 dv = (pf - cpt)*vec2(1., 1.35); float dd = length(dv)/(.10+.24*fract(hh*37.3)); if (dd < pd) { pd = dd; ph = hh; } } float peb = smoothstep(1.,.75,pd)*step(.62,fract(ph*7.1));
        vec3 c = pow(r.rgb, vec3(2.05)) * (.62 + .75*g); c = mix(vec3(dot(c, vec3(.33))), c, .66)*vec3(.86,.88,.95); c = mix(c, (c*1.15+.03)*(1.25-.5*pd)*mix(vec3(1.1,.95,.8), vec3(.8,.95,1.1), ph), peb*.7*r.a);
        float line = fract(depth*2.1 + g*.5); c *= .86 + .18*smoothstep(0.,.3,line)*smoothstep(1.,.7,line); c *= .8 + .4*smoothstep(.3,.7, fbm2(mp*vec2(.35,1.4) + 11.));
        vec3 top = mix(vec3(.055,.032,.018), vec3(.75,.8,.86), smoothstep(.3,.8,uSnow)*step(uSea, vTop)*smoothstep(.16,.05,d)); c = mix(top, c, smoothstep(.08,.5,d + (g-.5)*.4));
        vec3 n = normalize(vec3((g-.5)*.9, (vnoise(mp*9.)-.5)*.7, 1.)); float nl = max(0., dot(n, normalize(vec3(uSun.x*.7, uSun.y*.5+.15, .8))));
        vec3 o = c*(uSunCol*nl*.42 + mix(uSkyLow, uSkyTop, .5)*.42 + uBounce*.3);
        o += c*vec3(1.15,.80,.55)*uNight*.62*(.35+.65*nl)*mix(1., .5, smoothstep(3., 9., d)); o *= mix(1., mix(.12, .3, uNight), smoothstep(1., 11., d)); o *= mix(.45, 1., smoothstep(0.,.12,d));
        outColor = vec4(o, 1.);
      }` }));
    this.face.frustumCulled = false; this.face.renderOrder = -5; scene.add(this.face);

    // far ranges
    const far = new THREE.PlaneGeometry(1, 1, 300, 110), q = far.attributes.position;
    for (let j = 0; j <= 110; j++) for (let i = 0; i <= 300; i++) { const x = (i / 300 - 0.5) * 620, u = j / 110, z = -70 - u ** 1.4 * 250;
      // Ridged folds: sharp crests, eroded flanks, opening where the lake runs back towards the sun.
      let a = 1, f = 0.0125, m = 0, w = 1; for (let o = 0; o < 6; o++) { let n = 1 - Math.abs(fbm(x * f + 3 * fbm(x * 0.006, z * 0.006, terrain.seed + 61, 2), z * f * 1.15, terrain.seed + 47 + o, 1) * 2); n *= n * w; w = Math.min(1, n * 1.6); m += n * a; a *= 0.47; f *= 2.07; }
      const gap = 1 - 0.80 * Math.exp(-(((x + 24 + z * 0.10) / (26 - z * 0.05)) ** 2)), rise = Math.min(1, u * 2.6); q.setXYZ(j * 301 + i, x, baseHeight(x, Math.max(z, -72), terrain.seed) * (1 - rise) - (j ? 0 : 1.2) + rise * gap * (m * 27 * (0.55 + u * 0.95) - 7), z); }
    far.computeVertexNormals();
    this.far = new THREE.Mesh(far, material({ side: THREE.DoubleSide, vertexShader: `out vec3 vP, vN; void main(){ vP = position; vN = normal; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.); }`,
      fragmentShader: /* glsl */ `in vec3 vP, vN; void main(){ vec3 n = normalize(vN); if (n.y < 0.) n = -n; float g = fbm2(vP.xz*.16 + vP.y*.06), g2 = fbm2(vec2(vP.x*.55 + vP.z*.3, vP.y*1.3)); n = normalize(n + vec3(g2-.47, (g-.47)*.4, fbm2(vP.zx*.5)-.47)*.75); float steep = smoothstep(.86,.62,n.y);
        vec3 c = mix(vec3(.21,.16,.11), vec3(.13,.17,.07), g); c = mix(c, vec3(.07,.095,.04), smoothstep(.35,.7,g)*(1.-steep)*.8); c = mix(c, vec3(.27,.215,.18)*(.55+.9*g2), steep); c = mix(c, vec3(.82,.86,.92), smoothstep(.45,.6, n.y)*smoothstep(0.,.3, uSnow*1.4 + (vP.y - 25.)*.05 + (g-.5)*.8));
        outColor = vec4(haze(c*(uSunCol*max(0.,dot(n,uSun))*cloudShade(vP) + uSkyTop*.6 + uSkyLow*.25), vP), 1.); }` }));
    this.far.frustumCulled = false; this.far.renderOrder = 10; scene.add(this.far);
    this.sync();
  }

  sync() {
    if (this.version === this.terrain.version) return; this.version = this.terrain.version;
    const T = this.terrain, to = THREE.DataUtils.toHalfFloat;
    for (let j = 0; j < GZ; j++) for (let i = 0; i < GX; i++) {
      const x = OX + i * GS, z = OZ + j * GS, cx = Math.min(X_MAX, Math.max(X_MIN, x)), cz = Math.max(Z_MIN, z), k = j * GX + i; let v;
      if (cx === x && cz === z) v = T.at(x, z);
      else { const e = Math.exp(-Math.hypot(x - cx, z - cz) / 7); v = this.base[k]; if (e > 0.004) v += (T.at(cx, cz) - this.base[Math.round((cz - OZ) / GS) * GX + Math.round((cx - OX) / GS)]) * e; }
      this.h[k] = v; this.half[k] = to(v);
    }
    this.tex.needsUpdate = true;
  }
  at(x, z) {
    let u = (x - OX) / GS, v = (z - OZ) / GS; u = u < 0 ? 0 : u > GX - 1.001 ? GX - 1.001 : u; v = v < 0 ? 0 : v > GZ - 1.001 ? GZ - 1.001 : v;
    const i = u | 0, j = v | 0, k = j * GX + i, h = this.h; u -= i; v -= j;
    return (h[k] * (1 - u) + h[k + 1] * u) * (1 - v) + (h[k + GX] * (1 - u) + h[k + GX + 1] * u) * v;
  }
  // Grass gives way under bodies and slowly stands up again.
  tread(list, dt) {
    const P = this.P, up = Math.exp(-dt * 0.55), k = 1 - Math.exp(-dt * 5); for (let i = 0; i < P.length; i++) P[i] *= up;
    for (const b of list) { const c = Math.cos(b.dir), s = Math.sin(b.dir), L = b.p.half * b.grow * 1.15 + 0.25, R = b.p.rad * b.grow * 1.5 + 0.30, r = Math.max(L, R) * 1.35, i0 = Math.max(0, Math.floor((b.x - r + 64) * 2)), i1 = Math.min(255, Math.ceil((b.x + r + 64) * 2)), j0 = Math.max(0, Math.floor((b.z - r + 20) * 2)), j1 = Math.min(39, Math.ceil((b.z + r + 20) * 2)), w = b.dead > 3 ? 0 : 1 - (b.swim || 0);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const x = (i + 0.5) / 2 - 64 - b.x, z = (j + 0.5) / 2 - 20 - b.z, u = (x * c + z * s) / L, v = (z * c - x * s) / R, d = u * u + v * v; if (d > 1.7) continue; const t = Math.min(1, (1.7 - d) * 1.1) * w, q = j * 256 + i; if (t > P[q]) P[q] += (t - P[q]) * k; } }
    for (let i = 0; i < P.length; i++) this.pd[i] = P[i] * 255; this.press.needsUpdate = true;
  }
  // Is the view along d blocked by the mountains or the land before them?
  hides(o, d) {
    const q = this.far.geometry.attributes.position; for (let j = 1; j <= 110; j += 1) { const z = q.getZ(j * 301), t = (z - o.z) / d.z, i = Math.round(((o.x + d.x * t) / 620 + 0.5) * 300); if (i >= 0 && i <= 300 && q.getY(j * 301 + i) > o.y + d.y * t) return true; }
    for (let t = o.z; t < 95; t += 1) if (this.at(o.x + d.x * t, o.z + d.z * t) > o.y + d.y * t) return true; return false;
  }
  feed(world, k = 1) { const to = THREE.DataUtils.toHalfFloat, f = world.food, F = this.shown ||= Float32Array.from(f); for (let i = 0; i < f.length; i++) { F[i] += (f[i] - F[i]) * k; this.foodData[i] = to(F[i]); } this.food.needsUpdate = true; }

  // Lay down sediment. The colour of a layer is the climate it formed in.
  sediment(rows, env, ash, r = Math.random()) {
    const target = this.layer + rows;
    while (Math.floor(this.layer) < Math.floor(target)) {
      this.layer += 1; const i = Math.floor(this.layer) % this.rows, t = env.temp, k = 0.5 + 0.5 * Math.sin(this.layer * 0.21) * Math.sin(this.layer * 0.057 + 1);
      let c = [92 + 52 * k, 62 + 36 * k, 40 + 20 * k];
      const m = (d, a) => { c = c.map((v, n) => v + (d[n] - v) * Math.min(1, Math.max(0, a))); };
      m([62, 92, 92], env.sea / 5); m([206, 208, 204], (6 - t) / 22); m([196, 92, 40], (t - 24) / 16); m([14, 11, 12], ash * 1.6);
      const g = 9 * (Math.random() - 0.5); this.record.set([c[0] + g, c[1] + g, c[2] + g, 128 + 127 * Math.random()].map((v) => Math.max(0, Math.min(255, v))), i * 4); this.dirty = true;
    }
    this.layer = target; this.uLayer.value = target; if (this.dirty) { this.recordTex.needsUpdate = true; this.dirty = false; }
  }
}

export class Flora {
  constructor(scene, world, land, quality) {
    this.world = world; this.land = land;
    // --- grass: blade height is the food actually left in that patch
    const N = Math.round(170000 * quality), CH = 14, lots = Array.from({ length: CH + 1 }, () => []);
    for (let i = 0; i < N; i++) { const near = Math.random() < 0.8, z = -(Math.random() ** 1.5) * (near ? 24 : 70), x = (Math.random() - 0.5) * (near ? 134 : 188); lots[z > -24 && Math.abs(x) < 67 ? Math.min(CH - 1, Math.floor((x + 67) / 134 * CH)) : CH].push(x, z - 0.03, Math.random(), Math.random()); }
    const bl = new THREE.InstancedBufferGeometry(); bl.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -0.8, 0.4, 0, 0.8, 0.4, 0, -0.45, 0.75, 0, 0.45, 0.75, 0, 0, 1, 0], 3)); bl.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
    const blade = (material({ side: THREE.DoubleSide, vertexShader: /* glsl */ `in vec4 aB; out vec3 vP; out vec4 vC; out vec3 vN;
      void main(){
        vec2 w = aB.xy; float h = ground(w), under = uSea - h; float inn = step(abs(w.x), 64.);
        float f = texture(uFood, vec2((w.x+64.)/128., (w.y+20.)/20.)).r; float clump = vnoise(w*.75 + 3.)*.8 + vnoise(w*2.7)*.45;
        float slope = abs(ground(w+vec2(.4,0)) - h) + abs(ground(w-vec2(0,.4)) - h);
        float wet = smoothstep(.0, .5, under), len = mix(.13 + .80*sqrt(f), .5 + 1.7*f, wet) * (.45 + .75*aB.z) * mix(.35, 1., smoothstep(.2,.8,clump)) * mix(1., .3, uSnow*(1.-wet)) * mix(1., .35, uAsh*(1.-wet));
        len *= 1. - .74*press(w)*(1.-wet); len *= smoothstep(1.0,.4,slope); len = mix(len, 0., smoothstep(.25,.02,abs(under+.12))); len = min(len, mix(9., max(.1, under*.9), wet)); if (wet > .5 && aB.z < .45) len = 0.;
        float a = aB.w*6.283, y = position.y; vec2 dir = vec2(cos(a), sin(a));
        float gust = vnoise(w*.13 - vec2(uTime*.7*(1.+uRush*2.), uTime*.1)); float bend = mix((.18 + gust*.75)*uWind, .5 + .5*sin(uTime*.9 + w.x*.7 + y*2.5), wet);
        vec3 p = vec3(w.x, h, w.y); p.y += len*y*(1. - .22*bend*y); p.xz += dir*y*y*len*.32 + vec2(1.,.15)*bend*y*y*len*mix(.55,.35,wet);
        float far = length(p-cameraPosition), wid = max(mix(.017, .045, wet)*(.7+.6*aB.z), far*.00062); if (uBlast.w > .001) { vec2 bd = w - uBlast.xy; float br = length(bd); p.xz += bd/(br+.1)*y*len*1.6*exp(-pow((br - uBlast.z)*.35, 2.)); } p += normalize(vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]))*position.x*wid;
        vP = p; vC = vec4(y, aB.z, wet, f); vN = normalize(vec3(dir.x*.6, 1., dir.y*.6)); if (len < .05) p = vec3(0,-99,0); gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
      }`, fragmentShader: /* glsl */ `in vec3 vP, vN; in vec4 vC;
      void main(){
        vec3 root = vec3(.055,.06,.022), tip = mix(vec3(.30,.29,.12), vec3(.12,.23,.085), vC.y); tip = mix(tip, vec3(.55,.25,.13), step(.93, vC.y)*.7);
        tip = mix(tip, vec3(.56,.40,.19), uDry*.8); tip = mix(tip, vec3(.72,.77,.80), uSnow*.7);
        tip = mix(tip, mix(vec3(.10,.30,.17), vec3(.42,.38,.10), vC.y), vC.z); vec3 c = mix(root, tip, smoothstep(0.,.9,vC.x));
        float s; vec3 L = lit(vP, normalize(vN), mix(.4,1.,vC.x), .6, s); vec3 V = normalize(vP - cameraPosition);
        vec3 o = c*L + c*uSunCol*pow(max(dot(V,uSun),0.),3.)*vC.x*1.3*s; outColor = vec4(haze(o, vP),1.);
      }` })); // in strips across the valley, so that only what can be seen is worked on
    this.grass = lots.map((l, i) => { const g = new THREE.InstancedBufferGeometry(); g.index = bl.index; g.setAttribute('position', bl.attributes.position); g.setAttribute('aB', new THREE.InstancedBufferAttribute(new Float32Array(l), 4)); g.instanceCount = l.length / 4; const m = new THREE.Mesh(g, blade); m.frustumCulled = false; m.renderOrder = 6; m.userData.mid = i < CH ? (i + 0.5) / CH * 134 - 67 : null; scene.add(m); return m; });

    // --- trees: crown height is the browse height the animals have to reach
    this.trees = world.trees.map((t) => ({ t, x: t.x, z: t.z }));
    for (let i = 0; i < 90; i++) { let x, z; do { x = (Math.random() - 0.5) * 186; z = -Math.random() * 68 - 2; } while (Math.abs(x) < 66 && z > -22); if (land.at(x, z) > 1) this.trees.push({ t: null, x, z, k: 0.6 + 0.7 * Math.random(), seed: Math.random() }); }
    const TN = this.trees.length; this.TN = TN;
    this.td = new Float32Array(TN * 8); this.tt = new THREE.DataTexture(this.td, 2, TN, THREE.RGBAFormat, THREE.FloatType); this.tt.minFilter = this.tt.magFilter = THREE.NearestFilter;
    const uni = { uTrees: { value: this.tt } };
    const treeGLSL = /* glsl */ `uniform sampler2D uTrees; vec4 A, B; 
      void tree(float i){ A = texelFetch(uTrees, ivec2(0, int(i)), 0); B = texelFetch(uTrees, ivec2(1, int(i)), 0); }
      float gone(); vec3 trunk(float y){ float lean = (hash1(B.z*9.) - .5)*.5, a = B.z*40.; return A.xyz + vec3(cos(a)*lean*y*y + sin(y*3.+a)*.05, y, sin(a)*lean*y*y) * vec3(B.x, B.x, B.x) + vec3(sin(uTime*.8 + B.z*20.)*.02*y*y*B.x*uWind,0.,0.); }
      float gone(){ if (uClear.w < .01) return 0.; return max(max(blocks(trunk(.12)), blocks(trunk(.4))), max(blocks(trunk(.7)), blocks(trunk(.95)))); }`;
    const tr = new THREE.InstancedBufferGeometry(), cyl = new THREE.CylinderGeometry(1, 1, 1, 8, 9, true); cyl.translate(0, 0.5, 0); tr.index = cyl.index; tr.setAttribute('position', cyl.attributes.position);
    const BR = 6, bi = new Float32Array(TN * BR * 2); for (let i = 0; i < TN; i++) for (let k = 0; k < BR; k++) bi.set([i, k], (i * BR + k) * 2);
    tr.setAttribute('aT', new THREE.InstancedBufferAttribute(bi, 2)); tr.instanceCount = TN * BR;
    const tvs = treeGLSL + /* glsl */ `in vec2 aT; out vec3 vP, vN; void main(){ tree(aT.x); float y = position.y; vec3 c; float r; vec3 rd = vec3(position.x, 0., position.z); float base = .05 + .032*B.x;
        if (aT.y < .5) { c = trunk(y*.93); r = base*(1.15 - .75*y) + base*.9*exp(-y*14.); }
        else { float a = aT.y*2.4 + B.z*50., s0 = .58 + .055*aT.y; vec3 o = trunk(s0); float R = (.75 + .34*B.x)*(.75+.35*hash1(aT.y+B.z*7.)); c = o + vec3(cos(a)*R*y, (1.0 - s0)*B.x*pow(y,.62)*.93, sin(a)*R*y); r = base*.5*(1.1-.85*y); }
        r *= 1. - gone(); vP = c + rd*r; vN = rd; if (r < .001) vP.y = -99.; if (B.y < .02) vP.y = -99.; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.); }`;
    const trunk = new THREE.Mesh(tr, material({ uniforms: uni, vertexShader: tvs, fragmentShader: /* glsl */ `in vec3 vP, vN; void main(){ float g = vnoise(vec2(atan(vN.x,vN.z)*3., vP.y*1.6)*vec2(2.,1.)); vec3 c = mix(vec3(.16,.09,.06), vec3(.42,.28,.19), g); float s; vec3 n = normalize(vN); outColor = vec4(haze(c*lit(vP,n,.85,.15,s),vP),1.); }` }));
    trunk.frustumCulled = false; scene.add(trunk); trunk.userData.depth = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, ...uni }, vertexShader: COMMON + tvs, fragmentShader: 'precision highp float; out vec4 o; void main(){ o = vec4(1.); }' });
    // leaves
    const LN = Math.round(1300 * Math.sqrt(quality)), lg = new THREE.InstancedBufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0.1, 0.5, 1, 0.1], 3)); lg.setIndex([0, 1, 2, 1, 3, 2]);
    const la = new Float32Array(TN * LN * 4), lb = new Float32Array(TN * LN * 2);
    for (let i = 0; i < TN; i++) for (let k = 0; k < LN; k++) { const q = k * TN + i, a = Math.random() * 6.283, lobe = Math.floor(Math.random() * 6), rr = Math.sqrt(Math.random()); la.set([Math.cos(a) * rr, Math.random(), Math.sin(a) * rr, Math.random()], q * 4); lb.set([i, lobe], q * 2); }
    lg.setAttribute('aL', new THREE.InstancedBufferAttribute(la, 4)); lg.setAttribute('aT', new THREE.InstancedBufferAttribute(lb, 2)); lg.instanceCount = TN * LN;
    const lvs = treeGLSL + /* glsl */ `in vec4 aL; in vec2 aT; out vec3 vP, vN; out vec3 vC; out vec2 vL;
      void main(){ vL = position.xy; tree(aT.x); vec3 top = trunk(.93); float a = aT.y*2.4 + 2.4 + B.z*50., R = (.75 + .34*B.x), k = aT.y; vec3 c = k < .5 ? top + vec3(0,.12*R,0) : trunk(.58+.055*k) + vec3(cos(a - 2.4)*R*.95, (1.-(.58+.055*k))*B.x*.93, sin(a - 2.4)*R*.95);
        vec3 q = aL.xyz; q.y = (1. - dot(aL.xz,aL.xz))*(.75*aL.y + .1) - .08; vec3 off = q*vec3(R*.78, R*.42, R*.78); vec3 p = c + off; float on = smoothstep(aL.w - .10, aL.w + .10, .10 + B.y*1.02);
        float s = (.20 + .13*aL.y)*(.8 + .10*B.x)*on*(1. - smoothstep(aL.w*.5, .35 + aL.w*.6, max(gone(), blocks(c + off)))), t = aL.w*40.; vec3 u = normalize(vec3(cos(t), .15 + .5*aL.y, sin(t))), r = normalize(cross(u, vec3(.1,1,.2)));
        float fl = sin(uTime*2.3 + aL.w*30. + p.x)*.18*uWind; p += (r*position.x*.95 + u*position.y + vec3(0,1,0)*(position.z + fl*position.y))*s;
        vP = p; vN = normalize(normalize(q + vec3(0,.25,0)) + vec3(0,.3,0)); vC = vec3(aL.y, aL.w, B.w); if (on < .02 || s < .004) p.y = -99.; gl_Position = projectionMatrix*viewMatrix*vec4(p,1.); }`;
    const leaves = new THREE.Mesh(lg, material({ side: THREE.DoubleSide, alphaToCoverage: true, uniforms: uni, vertexShader: lvs, fragmentShader: /* glsl */ `in vec3 vP, vN, vC; in vec2 vL; void main(){ // a sprig: leaflets in pairs along a stem
      float y = vL.y, k = y*7., i = floor(k), sx = vL.x < 0. ? -1. : 1.; vec2 q = vec2(abs(vL.x), y - (i + .25)/7. - abs(vL.x)*.42); float len = .46*sin(3.14*clamp(y*.82+.14,0.,1.)); float leaf = length(vec2((q.x - len*.52)/(len*.52), q.y/.052)); float px = length(fwidth(vL)); float a = min((leaf - 1.)*.05, abs(vL.x) - .018); float tipq = length((vL - vec2(0.,.93))/vec2(.055,.075)); a = min(a, (tipq - 1.)*.05);
      float blob = (length((vL - vec2(0.,.5))/vec2(.40,.5)) - .82)*.42, cov = clamp(.5 - mix(a - px*.2, blob, smoothstep(.09,.17,px))/max(px, 1e-4), 0., 1.); if (cov < (uA2C > .5 ? .06 : .5)) discard; // edges are covered by degrees, not switched on and off
      vec3 c = mix(vec3(.020,.052,.030), vec3(.085,.115,.036), vC.x*.8+.2*vC.y); c *= .82 + .36*smoothstep(.0,.05,abs(q.y)); c = mix(c, vec3(.5,.27,.08), step(.95,vC.y)*.6); c = mix(c, vec3(.25,.18,.075), uDry*.6); c = mix(c, vec3(.82,.86,.9), uSnow*.75*vC.x);
      float s; vec3 n = normalize(vN); vec3 V = normalize(vP - cameraPosition); vec3 o = c*lit(vP,n,mix(.38,1.,vC.x),.45,s); o += c*vec3(1.1,1.0,.5)*uSunCol*(pow(max(dot(V,uGlow),0.),3.)*.55 + .10)*(.35+.65*vC.x); outColor = vec4(haze(o,vP), uA2C > .5 ? cov : 1.); }` }));
    leaves.frustumCulled = false; leaves.renderOrder = 5; scene.add(leaves); leaves.userData.depth = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...U, ...uni }, vertexShader: COMMON + lvs, fragmentShader: 'precision highp float; in vec2 vL; out vec4 o; void main(){ if (length((vL - vec2(0.,.5))/vec2(.36,.5)) > .8) discard; o = vec4(1.); }' });
    this.leaves = leaves;
  }
  cull(x, half) { for (const m of this.grass) if (m.userData.mid !== null) m.visible = Math.abs(m.userData.mid - x) < half + 7; }
  sync(canopy, k = 1) {
    this.trees.forEach((q, i) => {
      const t = q.t, y = this.land.at(q.x, q.z), H = t ? t.h : Math.max(1.1, canopy * q.k), dead = !t && U.uSea.value - y > 1.3, L = t ? t.food * Math.min(1, t.alive * 1.5) + 0.02 : dead ? 0.05 : 0.8;
      q.sh = q.sh === undefined ? H : q.sh + (H - q.sh) * k; q.sl = q.sl === undefined ? L : q.sl + (L - q.sl) * k;
      this.td.set([q.x, y - 0.1, q.z, 0, q.sh, q.sl, t ? t.seed : q.seed, 0], i * 8); });
    this.tt.needsUpdate = true;
  }
}
