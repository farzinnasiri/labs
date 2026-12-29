import * as THREE from 'three';
import { material, castShadow, Geo, inst, U } from './common.js';
import { rng, clamp, riverX, riverHalf, riverDist, fbm, HALF } from '../world.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

export function buildSky() {
  const m = material({
    vert: `out vec3 vD; void main(){ vD = (modelMatrix * vec4(position, 0.)).xyz; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`,
    frag: `in vec3 vD;
    void main(){
      vec3 d = normalize(vD); vec3 c = skyColor(d);
      float y = max(d.y, .012);
      vec2 p = d.xz / (y + .09);
      vec2 q = p * .55 + uTime * vec2(.0035, .001);
      float w = fbm(q * 1.4 + 3.); float a = fbm(q + w * .9), b = fbm(q + w * .9 - uSunDir.xz * .16);
      float dens = smoothstep(.44, .78, a) * smoothstep(.0, .10, d.y);
      float lit = clamp((a - b) * 3.2 + .52, 0., 1.);
      vec3 cl = mix(uSkyTop * .8 + uSkyHor * .28, uSunCol * .42 + uSkyHor * .75, lit);
      cl += uFlash * vec3(.9,1.,1.3) * .8;
      c = mix(c, cl, dens * .42);
      float s = max(dot(d, uSunDir), 0.);
      c += uSunCol * smoothstep(.99955, .9998, s) * 9. * (1. - dens) * (1. - uNight);
      vec2 g = d.xz / (1. + d.y) * 260.; float st = h21(floor(g));
      c += uNight * step(.9965, st) * smoothstep(.45, .0, length(fract(g) - .5)) * (.6 + .4 * sin(uTime * 3. + st * 900.)) * (1. - dens) * 1.6;
      oCol = vec4(c, 1.);
    }`,
    side: THREE.BackSide, depthWrite: false,
  });
  const s = new THREE.Mesh(new THREE.IcosahedronGeometry(1000, 4), m);
  s.frustumCulled = false; s.renderOrder = 3; // after everything opaque: only the pixels nobody else wanted
  return s;
}

export function buildTerrain(w) {
  const N = 700, warp = (u) => 215 * u + 560 * Math.sign(u) * Math.pow(Math.abs(u), 4.2);
  const pos = new Float32Array((N + 1) ** 2 * 3), nor = new Float32Array((N + 1) ** 2 * 3), idx = new Uint32Array(N * N * 6);
  const zc = -40;
  for (let j = 0, k = 0; j <= N; j++) for (let i = 0; i <= N; i++, k += 3) {
    const x = warp((i / N) * 2 - 1), z = warp((j / N) * 2 - 1) + zc, h = w.heightFar(x, z), e = Math.max(0.5, Math.hypot(x, z) * 0.006);
    pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
    const nx = w.heightFar(x - e, z) - w.heightFar(x + e, z), nz = w.heightFar(x, z - e) - w.heightFar(x, z + e), l = Math.hypot(nx, 2 * e, nz);
    nor[k] = nx / l; nor[k + 1] = (2 * e) / l; nor[k + 2] = nz / l;
  }
  for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; idx.set([a, c, b, b, c, d], q); q += 6; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));

  // Field map: kind, distance to the field edge, row angle.
  const M = 1024, data = new Uint8Array(M * M * 4);
  for (let k = 0; k < M * M; k++) data[k * 4 + 1] = 0;
  for (const f of w.fields) {
    const c = Math.cos(f.a), s = Math.sin(f.a), R = f.rad + 3, px = M / 400;
    for (let y = Math.floor((f.z - R + HALF) * px); y <= (f.z + R + HALF) * px; y++) for (let x = Math.floor((f.x - R + HALF) * px); x <= (f.x + R + HALF) * px; x++) {
      if (x < 0 || y < 0 || x >= M || y >= M) continue;
      const wx = (x + 0.5) / px - HALF - f.x, wz = (y + 0.5) / px - HALF - f.z;
      const wob = (fbm((wx + f.x) * 0.3, (wz + f.z) * 0.3, 2) - 0.5) * 1.6;
      const qx = Math.abs(wx * c + wz * s) - f.w / 2, qz = Math.abs(-wx * s + wz * c) - f.l / 2;
      const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) + wob;
      const e = clamp(128 - d * 40, 0, 255), o = (y * M + x) * 4;
      if (e > data[o + 1]) { data[o] = f.kind * 40 + 20; data[o + 1] = e; data[o + 2] = ((f.a % Math.PI + Math.PI) % Math.PI) / Math.PI * 255; data[o + 3] = 255; }
    }
  }
  const mk = (filter) => { const t = new THREE.DataTexture(data, M, M, THREE.RGBAFormat); t.minFilter = t.magFilter = filter; t.needsUpdate = true; return t; };
  const uni = {
    uField: { value: mk(THREE.LinearFilter) }, uFieldN: { value: mk(THREE.NearestFilter) }, uWear: U.uWear,
    uVil: { value: w.villages.map((v) => new THREE.Vector4(v.x, v.z, v.r, 0)) },
    uPlz: { value: w.villages.map((v) => new THREE.Vector4(v.plaza.x, v.plaza.z, v.plaza.r, 0)) },
    uQry: { value: w.villages.map((v) => new THREE.Vector4(v.quarry[0], v.quarry[1], 7, 0)) },
    uScorch: { value: Array.from({ length: 24 }, () => new THREE.Vector4(0, 0, 0, 0)) },
  };
  const m = material({
    uniforms: uni,
    vert: `out vec3 vW; out vec3 vN; void main(){ vW = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    frag: `in vec3 vW; in vec3 vN;
    uniform sampler2D uField, uFieldN, uWear; uniform vec4 uVil[3], uPlz[3], uQry[3], uScorch[24]; uniform vec4 uTrail; uniform vec2 uTrailT;
    void main(){
      vec3 N = normalize(vN); vec2 p = vW.xz; float dist = length(uCam - vW);
      float n1 = fbm(p * .035), n2 = vn(p * .55), n3 = vn(p * 3.1), n4 = vn(p * 9.);
      float fine = exp(-dist * .004);
      vec3 grass = mix(vec3(.050,.082,.030), vec3(.150,.150,.058), smoothstep(.32, .68, n1));
      grass *= .74 + .36 * n2 + (.32 * n3 + .22 * n4 - .27) * fine;
      vec3 c = grass; float rough = 1.;
      vec2 uv = p / 400. + .5;
      if (uv.x > 0. && uv.y > 0. && uv.x < 1. && uv.y < 1.) {
        float e = (texture(uField, uv).g - .5) * 6.4;
        vec4 fk = texture(uFieldN, uv);
        float in_ = smoothstep(-.12, .12, e + (n3 - .5) * .5);
        if (in_ > 0.) {
          float a = fk.b * 3.14159; vec2 r = vec2(cos(a), sin(a)); float s = dot(p, r);
          float row = .5 + .5 * sin(s * 4.6); float kind = floor(fk.r * 255. / 40.);
          vec3 f = kind < .5 ? mix(vec3(.27,.165,.050), vec3(.42,.27,.085), n2 * .7 + row * .3)
                 : kind < 1.5 ? mix(vec3(.115,.070,.040), vec3(.23,.145,.082), row * .75 + n3 * .25)
                 : kind < 2.5 ? mix(vec3(.12,.085,.05), vec3(.15,.23,.05), smoothstep(.25, .75, row + (n3 - .5) * .6))
                 : mix(vec3(.32,.23,.105), vec3(.42,.32,.15), row * .6 + n3 * .4);
          N = normalize(N + vec3(r.x, 0., r.y) * cos(s * 4.6) * (kind == 1. ? .42 : .16) * fine);
          c = mix(c, f * (.86 + .28 * n2), in_);
          c = mix(c, vec3(.13,.14,.045) * (.7 + .6 * n3), smoothstep(.5, .1, abs(e)) * .7);
        }
        float wear = texture(uWear, uv).r;
        vec3 dirt = mix(vec3(.128,.094,.066), vec3(.225,.170,.120), n2 * .45 + n3 * .3 + n1 * .5 - .1);
        float pave = 0.; vec3 paveC = vec3(0.);
        float tr = smoothstep(.10, .55, wear + (n3 - .5) * .16) * .85;
        for (int i = 0; i < 3; i++) {
          float d = length(p - uVil[i].xy);
          float g = smoothstep(uVil[i].z + 9., uVil[i].z - 3., d + (n1 - .5) * 16. + (n2 - .5) * 5.);
          tr = max(tr, g * (.80 + .2 * n2) * mix(1., smoothstep(.30, .52, n1 * .5 + n2 * .35 + wear * 1.1), smoothstep(uVil[i].z * .25, uVil[i].z * 1.1, d) * .85));
          // Flagstones: a ring to walk round, a worn round in the middle.
          float an = atan(p.y - uVil[i].y, p.x - uVil[i].x), rg = max(smoothstep(1.7, 1.2, abs(d - uVil[i].z * .90)), smoothstep(5.2, 4.6, d));
          vec2 fs = vec2(d * 1.15, an * max(floor(d * 1.15), 1.) * .95); vec2 fc = abs(fract(fs) - .5); float jn = smoothstep(.5, .40, max(fc.x, fc.y));
          pave = max(pave, rg * smoothstep(.22, .42, n3 * .5 + n2 * .5) * jn); paveC = mix(vec3(.19,.17,.15), vec3(.34,.31,.27), h21(floor(fs) + float(i) * 7.));
          tr = max(tr, smoothstep(uPlz[i].z + 3., uPlz[i].z - 1., length(p - uPlz[i].xy) + n2 * 2.));
          float q = smoothstep(9., 5., length(p - uQry[i].xy) + (n2 - .5) * 5.);
          c = mix(c, mix(vec3(.26,.24,.21), vec3(.40,.375,.33), n3), q);
        }
        c = mix(c, dirt, tr * (1. - .55 * in_));
        c = mix(c, paveC * (.8 + .4 * n3), pave * .8);
      }
      float slope = 1. - N.y;
      // Rock is carved by solid noise, so that cliffs do not smear.
      float alp = smoothstep(9., 34., vW.y + slope * 26.); vec3 rock = vec3(.2);
      if (alp > 0.) {
        #define RK(q) (texture(uN3, (q) * vec3(.0052, .0075, .0052)).r * 1.5 + texture(uN3, (q) * vec3(.019, .03, .019)).r * .62 + texture(uN3, (q) * .071).g * .10)
        float e = 1.0 + dist * .003, r0 = RK(vW); vec3 g = vec3(RK(vW + vec3(e, 0., 0.)), RK(vW + vec3(0., e, 0.)), RK(vW + vec3(0., 0., e))) - r0;
        N = normalize(N - (g - N * dot(g, N)) * alp * 6.5 / e * (1. + dist * .0016));
        float strata = .5 + .5 * sin(vW.y * .62 + r0 * 9. + vW.x * .03); rock = mix(vec3(.085,.080,.080), vec3(.215,.192,.168), clamp(r0 * .34 + strata * .20 + .02, 0., 1.)); }
      float hi = smoothstep(26., 62., vW.y + (n1 - .5) * 34.);
      vec3 forest = vec3(.052,.072,.032) * (.6 + .9 * vn(p * .35));
      float fr = smoothstep(.40, .60, fbm(p * .021 + 9.)) * smoothstep(115., 165., length(p * vec2(1., .9))) * (1. - hi);
      c = mix(c, forest, fr * .9);
      c = mix(c, rock, clamp(smoothstep(.10, .30, slope) * smoothstep(5., 24., vW.y) + hi * .75, 0., 1.));
      // Snow lies in the gullies and on the ledges, and thins out downhill.
      float led = normalize(vN).y + (texture(uN3, vW * vec3(.0045, .002, .0045)).r - .5) * .22 + (N.y - normalize(vN).y) * .30; c = mix(c, vec3(.70,.76,.86), smoothstep(.60, .76, led + (vW.y - 100.) * .0030) * smoothstep(58., 118., vW.y + (n1 - .5) * 40.));
      float wet = smoothstep(1.15, .35, vW.y);
      c = mix(c, vec3(.17,.13,.085) * (.75 + .5 * n3), wet * .92);
      for (int i = 0; i < 24; i++) { if (uScorch[i].w <= 0.) continue;
        vec2 q = p - uScorch[i].xy; float d = length(q), an = atan(q.y, q.x);
        float ray = vn(vec2(an * 5. + float(i) * 9., 1.)) * 3.4;
        float b = smoothstep(2.6 + ray, .7, d) * uScorch[i].w; c = mix(c, vec3(.018,.015,.014), b * .93);
        c += vec3(1.6,.32,.05) * smoothstep(1.7, .2, d) * uScorch[i].z * (.4 + .9 * n4); }
      // The furrow of something that did not ask.
      if (uTrailT.y > .5) { vec2 ab = uTrail.zw - uTrail.xy; float L = length(ab), h = dot(p - uTrail.xy, ab) / (L * L); vec2 pr = uTrail.xy + ab * clamp(h, 0., uTrailT.x); float d = length(p - pr) + (n3 - .5) * 1.5 + (vn(p * 1.4) - .5) * .9; float in2 = smoothstep(2.5, 1.5, d), lip = smoothstep(1.1, .3, abs(d - 2.75)); c = mix(c, mix(vec3(.040,.026,.018), vec3(.095,.062,.040), vn(p * 3.1) * .7 + n4 * .4), in2 * .92); c = mix(c, vec3(.17,.115,.075) * (.7 + .6 * vn(p * 2.3)), lip * .75); N = normalize(N + vec3(ab.y, 0., -ab.x) / L * sign(dot(p - pr, vec2(ab.y, -ab.x))) * (lip - in2 * .7) * .8); }
      vec3 col = shade(c, N, vW, 0., 1.);
      oCol = vec4(fog(col, vW), 1.);
    }`,
  });
  const mesh = castShadow(new THREE.Mesh(g, m));
  mesh.frustumCulled = false; mesh.renderOrder = 2;
  return { mesh, uni };
}

export function buildWater() {
  const pos = [], idx = [], C = 34, z0 = 205, rows = 560;
  for (let i = 0, z = z0; i <= rows; i++) { z = i < 440 ? z0 - i * 0.7 : z0 - 308 - (i - 440) * 3; const x = riverX(z), h = riverHalf(z) + 5; for (let j = 0; j <= C; j++) { pos.push(x - h + (2 * h * j) / C, 0.42, z); if (i < rows && j < C) { const a = i * (C + 1) + j; idx.push(a, a + 1, a + C + 1, a + 1, a + C + 2, a + C + 1); } } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const m = material({
    vert: `out vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
    frag: `in vec3 vW;
    float riverX(float z){ return 4. + 15.*sin(z*.024+.4) + 5.*sin(z*.061+2.); }
    float wave(vec2 p){ return vn(p*vec2(1.5,.55) + vec2(0.,-uTime*.75)) * .6 + vn(p*vec2(3.7,1.6) + vec2(uTime*.35,-uTime*1.15)) * .4; }
    void main(){
      vec2 p = vW.xz; float e = .12; vec3 V = normalize(uCam - vW);
      float a = wave(p), dx = wave(p + vec2(e,0)) - a, dz = wave(p + vec2(0,e)) - a;
      float far = 1. / (1. + length(uCam - vW) * .006);
      vec3 N = normalize(vec3(-dx * 1.35 * far, 1., -dz * 1.35 * far));
      float hw = 5.2 + 1.3 * sin(p.y * .047 + 1.); float sl = riverX(p.y+.5) - riverX(p.y-.5);
      float dep = clamp((hw - abs(p.x - riverX(p.y)) / sqrt(1. + sl*sl)) / 3.6, 0., 1.);
      vec3 R = reflect(-V, N); R.y = abs(R.y);
      float F = .035 + .965 * pow(1. - max(dot(N, V), 0.), 4.);
      float sh = sunShadow(vW, vec3(0,1,0)) * cloudShade(p);
      vec3 body = mix(vec3(.12,.105,.055), vec3(.016,.036,.034), smoothstep(0., .8, dep)) * (uSunCol * .55 * sh + uAmbUp + localLight(vW, vec3(0,1,0), 1.));
      vec3 c = mix(body, skyColor(normalize(R)) * 1.02, F);
      c += uSunCol * min(pow(max(dot(R, uSunDir), 0.), 260.) * 14., .9 + 5. * smoothstep(.62, .80, vn(p * 4.3 + vec2(0., -uTime * 1.6)))) * sh * .55;
      vec3 ll = localLight(vW, vec3(0,1,0), 1.); c += ll * (smoothstep(.40, .85, a) * .30 + .04);
      float foam = smoothstep(.17, .02, dep + (a - .5) * .22); c = mix(c, vec3(.75,.77,.74) * (uSunCol * .5 * sh + uAmbUp), foam * .42);
      c += uFlash * .3 + aimMark(body, vW, 1.);
      oCol = vec4(fog(c, vW), 1.);
    }`,
    side: THREE.DoubleSide,
  });
  const w = new THREE.Mesh(g, m); w.frustumCulled = false; return w;
}

export function buildHouses(w) {
  const G = new Geo({ aUV: 3, aId: 3 }); // aUV: local coords, aId: (house, part, seed)
  const WALL = 0, ROOF = 1, BEAM = 2, WIN = 3, DOOR = 4, STONE = 5;
  for (const h of w.houses) {
    const m = new THREE.Matrix4().makeRotationY(h.a); m.setPosition(h.x, h.y - 0.4, h.z);
    G.xf(m);
    const W = h.w, L = h.l, H = h.h * (h.floors === 2 ? 1.75 : 1) + 0.4, rise = W * (0.62 + h.seed * 0.18), ov = 0.5;
    const part = (p, s = h.seed) => G.set({ aId: [h.id, p, s] });
    const Q = (a, b, c, d, u) => { // quad with local uv
      const uv = u || [[0, 0], [1, 0], [1, 1], [0, 1]], n = V3(0, 0, 0).crossVectors(b.clone().sub(a), d.clone().sub(a)).normalize();
      for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) { const P = [a, b, c, d]; const st = G.p.length / 3; G.tri(P[i], P[j], P[k], n, n, n); [i, j, k].forEach((q, z) => { const o = (st + z) * 3; G.e.aUV[o] = uv[q][0]; G.e.aUV[o + 1] = uv[q][1]; G.e.aUV[o + 2] = 0; }); }
    };
    G.set({ aUV: [0, 0, 0] });
    part(STONE); G.box(0, 0.35, 0, W + 0.24, 0.9, L + 0.24);
    part(WALL); G.box(0, H / 2, 0, W, H, L);
    for (const s of [-1, 1]) G.tri(...(s > 0 ? [V3(-W / 2, H, L / 2), V3(W / 2, H, L / 2), V3(0, H + rise, L / 2)] : [V3(W / 2, H, -L / 2), V3(-W / 2, H, -L / 2), V3(0, H + rise, -L / 2)]));
    part(ROOF);
    const y0 = H - (ov * rise) / (W / 2), T = w.villages[h.v].style === 0 ? 0.42 : 0.2, le = L / 2 + 0.45, we = W / 2 + ov, sag = 0.12 + h.seed * 0.14;
    const nseg = 4;
    for (const s of [-1, 1]) for (let k = 0; k < nseg; k++) {
      const a = -le + (2 * le * k) / nseg, b = -le + (2 * le * (k + 1)) / nseg, sg = (z) => -sag * (1 - (z / le) ** 2);
      const e1 = V3(s * we, y0, a), e2 = V3(s * we, y0, b), r2 = V3(0, H + rise + sg(b), b), r1 = V3(0, H + rise + sg(a), a), up = V3(0, T, 0);
      const sl = Math.hypot(we, H + rise - y0), uv = [[a, 0], [b, 0], [b, sl], [a, sl]];
      const o = (v) => v.clone().add(up);
      if (s > 0) { Q(o(e2), o(e1), o(r1), o(r2), [uv[1], uv[0], uv[3], uv[2]]); Q(e1, e2, r2, r1); Q(e2, e1, o(e1), o(e2)); } else { Q(o(e1), o(e2), o(r2), o(r1), uv); Q(e2, e1, r1, r2); Q(e1, e2, o(e2), o(e1)); }
      if (k === 0) { if (s > 0) Q(e1, r1, o(r1), o(e1)); else Q(r1, e1, o(e1), o(r1)); }
      if (k === nseg - 1) { if (s > 0) Q(r2, e2, o(e2), o(r2)); else Q(e2, r2, o(r2), o(e2)); }
    }
    part(BEAM); G.set({ aUV: [0, 0, 0] });
    if (w.villages[h.v].style !== 2) {
      const b = 0.17;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) G.box(sx * W / 2, H / 2, sz * L / 2, b * 1.5, H, b * 1.5);
      for (const sz of [-1, 1]) {
        G.box(0, H - 0.06, sz * (L / 2 + 0.03), W, b, b * 0.6); G.box(0, H * 0.52, sz * (L / 2 + 0.03), W, b * 0.8, b * 0.5);
        G.box(0, H + rise * 0.45, sz * (L / 2 + 0.03), b, rise * 0.9, b * 0.5);
        for (const x of [-0.27, 0.27]) G.box(x * W, H / 2, sz * (L / 2 + 0.03), b * 0.8, H, b * 0.5);
      }
      for (const sx of [-1, 1]) { G.box(sx * (W / 2 + 0.03), H * 0.52, 0, b * 0.5, b * 0.8, L); for (const z of [-0.17, 0.17]) G.box(sx * (W / 2 + 0.03), H / 2, z * L, b * 0.5, H, b * 0.8); }
    }
    part(DOOR); G.box(0, 1.35, L / 2 + 0.03, 1.05, 1.9, 0.12);
    const win = (x, y, z, rot, s) => { part(WIN, (s * 7.31) % 1); if (rot) G.box(x, y, z, 0.12, 0.72, 0.62); else G.box(x, y, z, 0.62, 0.72, 0.12); };
    for (const sx of [-1, 1]) for (const z of [-0.33, 0, 0.33]) { win(sx * (W / 2 + 0.02), 1.85, z * L, 1, h.seed + z + sx); if (h.floors === 2) win(sx * (W / 2 + 0.02), 3.95, z * L, 1, h.seed * 3 + z - sx); }
    win(-W * 0.38, 1.85, L / 2 + 0.02, 0, h.seed * 2.1); win(W * 0.38, 1.85, L / 2 + 0.02, 0, h.seed * 5.1);
    if (h.floors === 2) win(0, 3.95, L / 2 + 0.02, 0, h.seed * 9.1);
    if (h.kind > 0.25) { part(STONE); G.box(W * 0.2, H + rise * 0.85, -L * 0.28, 0.75, rise * 1.1 + 0.5, 0.75); }
  }
  G.xf(null);
  const tex = new THREE.DataTexture(new Float32Array(256 * 4), 256, 1, THREE.RGBAFormat, THREE.FloatType);
  tex.needsUpdate = true;
  const styles = new Float32Array(256); w.houses.forEach((h) => { tex.image.data[h.id * 4 + 2] = w.villages[h.v].style; });
  const m = material({
    uniforms: { uHouse: { value: tex } },
    vert: `in vec3 aUV; in vec3 aId; out vec3 vW, vN, vU; flat out vec3 vI; void main(){ vW = position; vN = normal; vU = aUV; vI = aId; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    frag: `in vec3 vW, vN, vU; flat in vec3 vI; uniform sampler2D uHouse;
    void main(){
      vec3 N = normalize(vN); int id = int(vI.x + .5); float part = floor(vI.y + .5), sd = vI.z; vec4 H = texelFetch(uHouse, ivec2(id, 0), 0);
      float st = H.z, n = vn(vW.xz * 2.3 + vW.y * 1.7), n2 = vn(vec2(vW.x + vW.z, vW.y) * 7.); vec3 c, em = vec3(0.);
      if (part < .5) c = mix(st < .5 ? vec3(.50,.40,.27) : st < 1.5 ? vec3(.58,.51,.40) : vec3(.32,.305,.285), vec3(.52,.40,.25), n * .45) * (.8 + .3 * n2) * (.72 + .28 * smoothstep(0., 2., vW.y - 2.));
      else if (part < 1.5) {
        vec2 u = vU.xy;
        if (st < .5) { float s = vn(vec2(u.x * 16., u.y * 1.6)); float lay = fract(u.y * 1.15); c = mix(vec3(.21,.145,.075), vec3(.46,.345,.17), s * .65 + sd * .35) * (.62 + .45 * lay); N = normalize(N + vec3((s - .5) * .5, 0., (s - .5) * .5)); }
        else { vec2 t = vec2(u.x * 3.2 + step(.5, fract(u.y * 1.4)) * .5, u.y * 2.8); vec2 f = fract(t); float r = h21(floor(t) + sd * 90.);
          c = st < 1.5 ? mix(vec3(.30,.085,.045), vec3(.56,.20,.095), r * .7 + sd * .3) : mix(vec3(.115,.135,.155), vec3(.27,.30,.33), r * .7 + sd * .3);
          c *= .55 + .5 * smoothstep(0., .35, f.y) * smoothstep(0., .12, f.x); }
        c = mix(c, vec3(.15,.18,.06), smoothstep(.62, .85, n) * .5);
      }
      else if (part < 2.5) c = vec3(.10,.066,.042) * (.8 + .5 * n2);
      else if (part < 3.5) { c = vec3(.05,.055,.06); float on = step(sd, .72) * smoothstep(.25, .75, uNight) * (1. - H.y); em = vec3(1.9,.82,.24) * on * (.85 + .15 * sin(uTime * 5. + sd * 50.)) * 1.5; }
      else if (part < 4.5) c = vec3(.17,.10,.055) * (.7 + .5 * n2);
      else c = mix(vec3(.26,.24,.21), vec3(.42,.39,.34), n2);
      float ch = H.y; c = mix(c, vec3(.022,.019,.018), ch * smoothstep(.15, .55, n + ch * .5) * .95);
      em += vec3(3.2,.75,.10) * H.x * smoothstep(.40, .72, fbm(vec2(vW.x * .9 + vW.y * .37, vW.z * .9 - vW.y * .41) + vec2(uTime * .5, -uTime * 1.3)));
      float ao = mix(.55, 1., smoothstep(0., 2.2, vW.y - 1.6)); if (part > 1.5 || part < .5) ao *= .85;
      oCol = vec4(fog(shade(c, N, vW, 0., ao) + em, vW), 1.);
    }`,
  });
  const mesh = castShadow(new THREE.Mesh(G.build(), m)); mesh.frustumCulled = false;
  return { mesh, tex };
}

export function buildTrees(w) {
  const R = rng(5), group = [];
  const leaf = (G, x, y, z, nx, ny, nz, s) => {
    const n = V3(nx, ny, nz).normalize(), j = V3(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(1.1).add(n).normalize();
    const u = V3(R() - 0.5, R() - 0.5, R() - 0.5).cross(j).normalize(), v = u.clone().cross(j), p = V3(x, y, z);
    const a = p.clone().addScaledVector(u, s), b = p.clone().addScaledVector(u, -s * 0.55).addScaledVector(v, s * 0.85), c = p.clone().addScaledVector(u, -s * 0.55).addScaledVector(v, -s * 0.85);
    G.tri(a, b, c, n, n, n);
  };
  const kinds = [0, 1, 2].map((k) => {
    const G = new Geo({ aK: 1 });
    G.set({ aK: 0 }).tube(k === 1 ? [[-0.5, 0.2], [1.6, 0.14]] : [[-0.5, 0.34], [1.2, 0.2], [3.2, 0.12]], 5);
    G.set({ aK: 1 });
    if (k === 1) for (let i = 0; i < 300; i++) { const h = Math.pow(R(), 1.15), a = R() * 6.28, r = (0.92 * Math.pow(1 - h, 0.62) * Math.min(1, h * 9 + 0.35)) * (0.72 + R() * 0.35); leaf(G, Math.cos(a) * r, 0.7 + h * 7.6, Math.sin(a) * r, Math.cos(a), 0.35 + h * 0.4, Math.sin(a), 0.34); } else {
      const blobs = k === 0 ? [[0, 4.3, 0, 2.1], [1.25, 3.5, 0.5, 1.45], [-1.2, 3.7, -0.4, 1.5], [0.2, 3.3, -1.35, 1.4], [-0.3, 3.4, 1.35, 1.35], [0.3, 5.6, 0.1, 1.25]] : [[0, 3.6, 0, 1.7], [0.9, 2.9, 0.6, 1.2], [-0.9, 3, -0.5, 1.25], [0, 2.5, -1, 1.1]];
      for (const [bx, by, bz, br] of blobs) for (let i = 0; i < 74; i++) {
        const u = R() * 2 - 1, a = R() * 6.28, q = Math.sqrt(1 - u * u), nx = q * Math.cos(a), nz = q * Math.sin(a), rr = br * (0.78 + R() * 0.3), droop = k === 2 ? -Math.max(0, -u + 0.4) * 1.1 : 0;
        leaf(G, bx + nx * rr, by + u * rr * 0.82 + droop, bz + nz * rr, nx + bx * 0.35, u + (by - 3.6) * 0.3, nz + bz * 0.35, k === 2 ? 0.4 : 0.46);
      }
    }
    return G;
  });
  kinds.forEach((G, k) => {
    const list = w.trees.filter((t) => t.kind === k), g = G.build(true), a = inst(list.length, 4), b = inst(list.length, 2);
    list.forEach((t, i) => { a.setXYZW(i, t.x, t.y, t.z, t.s * (k === 1 ? 1.05 : 1.12)); b.setXY(i, t.r, t.r * 40); });
    g.setAttribute('iA', a); g.setAttribute('iB', b); g.instanceCount = list.length;
    const m = material({
      vert: `in float aK; in vec4 iA; in vec2 iB; uniform float uTime; out vec3 vW, vN; out vec3 vK;
      void main(){ float c = cos(iB.y), s = sin(iB.y); mat2 r = mat2(c, s, -s, c); vec3 p = position * iA.w; p.xz = r * p.xz; vec3 n = normal; n.xz = r * n.xz;
        float w = aK * (.05 + .012 * position.y) * sin(uTime * 1.3 + iA.x * .12 + iA.z * .09 + position.y * .6) + aK * .03 * sin(uTime * 4.1 + position.x * 7. + position.z * 5.); p.x += w; p.z += w * .5;
        vW = p + iA.xyz; vN = n; vK = vec3(aK, iB.x, position.y); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
      frag: `in vec3 vW, vN; in vec3 vK;
      void main(){ vec3 N = normalize(vN); float ao = 1.; vec3 c; float tr = 0.;
        if (vK.x < .5) c = vec3(.12,.085,.055); else {
          c = ${k === 1 ? 'mix(vec3(.030,.052,.022), vec3(.062,.092,.030), vK.y)' : k === 2 ? 'mix(vec3(.145,.170,.060), vec3(.24,.25,.09), vK.y)' : 'mix(vec3(.070,.105,.026), vec3(.215,.185,.045), vK.y * vK.y)'};
          c *= .7 + .6 * h21(floor(vW.xz * 2.2) + floor(vW.y * 2.)); tr = .55; ao = mix(.42, 1.05, smoothstep(-.7, .8, N.y)); }
        oCol = vec4(fog(shade(c, N, vW, tr, ao), vW), 1.); }`,
      side: THREE.DoubleSide,
    });
    const mesh = castShadow(new THREE.Mesh(g, m)); mesh.frustumCulled = false; group.push(mesh);
  });
  return group;
}

export function buildCrops(w) {
  const R = rng(9), A = [], B = [];
  const add = (x, z, k, s) => { A.push(x, w.height(x, z) - 0.05, z, s); B.push(R() * 6.28, k, R(), 0); };
  for (const f of w.fields) {
    if (f.kind === 1) continue;
    const c = Math.cos(f.a), s = Math.sin(f.a), dens = f.kind === 0 ? 7.5 : f.kind === 2 ? 2.4 : 1.3;
    const n = f.w * f.l * dens;
    for (let i = 0; i < n; i++) { const u = (R() - 0.5) * (f.w - 0.7), v = (R() - 0.5) * (f.l - 0.7); const cut = f.kind === 0 && f.id % 3 === 0 && v / f.l > 0.08; if (cut && R() > 0.12) continue; add(f.x + u * c - v * s, f.z + u * s + v * c, f.kind === 0 ? (cut ? 3 : 0) : f.kind, f.kind === 0 && !cut ? 0.85 + R() * 0.4 : 0.35 + R() * 0.2); }
  }
  const crops = A.length / 4;
  for (let i = 0; i < 90000; i++) {
    const x = (R() - 0.5) * 300, z = 130 - R() * 300, rd = riverDist(x, z);
    if (rd < 0.6 || w.villages.some((v) => Math.hypot(x - v.x, z - v.z) < v.r + 6 || Math.hypot(x - v.plaza.x, z - v.plaza.z) < 9)) continue;
    if (R() > (rd < 5 ? 0.9 : 0.55)) continue;
    add(x, z, rd < 3.4 ? 5 : 4, rd < 3.4 ? 0.8 + R() * 0.6 : 0.24 + R() * 0.3);
  }
  const G = new Geo({ aT: 1 });
  for (let k = 0; k < 4; k++) { const a = k * 1.7, c = Math.cos(a), s = Math.sin(a), o = 0.11; const P = (x, y, b) => V3(o * s * (k - 1.5) + x * c + b * s, y, o * c * (k - 1.5) - x * s + b * c); const n = V3(0, 1, 0); const st = G.p.length / 3; G.tri(P(-0.09, 0, 0), P(0.09, 0, 0), P(0.02, 1, 0.16 * (k % 2 ? 1 : -1)), n, n, n); G.e.aT[st] = 0; G.e.aT[st + 1] = 0; G.e.aT[st + 2] = 1; }
  const g = G.build(true), n = A.length / 4;
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(A), 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(B), 4)); g.instanceCount = n;
  const uGod = { value: new THREE.Vector4() };
  const m = material({
    uniforms: { uBend: uGod },
    vert: `in float aT; in vec4 iA, iB; uniform float uTime; uniform vec4 uBend; out vec3 vW; out vec3 vK;
    void main(){ float c = cos(iB.x), s = sin(iB.x); vec3 p = position * vec3(1.15, 1., 1.15) * vec3(iA.w, iA.w * (iB.y < .5 ? 1.05 : 1.), iA.w); p.xz = mat2(c, s, -s, c) * p.xz;
      float g = sin(iA.x * .16 + uTime * 1.5) * sin(iA.z * .12 - uTime * .9); p.x += aT * iA.w * (.14 * g + .05); 
      vec2 d = iA.xz - uBend.xy; float l = length(d); float pr = exp(-l * l * .035) * uBend.z; p.xz += d / (l + .2) * pr * aT * .75 * iA.w; p.y *= 1. - pr * .45;
      vW = p + iA.xyz; vK = vec3(aT, iB.y, iB.z); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
    frag: `in vec3 vW; in vec3 vK;
    void main(){ vec3 lo, hi; if (vK.y < .5) { lo = vec3(.18,.11,.034); hi = vec3(.62,.41,.135); } else if (vK.y < 2.5) { lo = vec3(.05,.08,.02); hi = vec3(.20,.31,.07); } else if (vK.y < 3.5) { lo = vec3(.36,.26,.10); hi = vec3(.62,.48,.22); } else if (vK.y < 4.5) { lo = vec3(.050,.062,.022); hi = vec3(.21,.195,.075); } else { lo = vec3(.07,.09,.03); hi = vec3(.24,.21,.085); }
      vec3 c = mix(lo, hi, vK.x * (.7 + .3 * vK.z)); oCol = vec4(fog(shade(c, normalize(vec3(.0,1.,.12)), vW, .6 * vK.x, .4 + .6 * vK.x), vW), 1.); }`,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false;
  return { mesh, uGod, count: n, crops };
}

// Bridges, wells, hearths, the quarry stones: everything static and small.
export function buildProps(w) {
  const G = new Geo({ aC: 4 }), R = rng(31);
  const C = (r, g, b, e = 0) => G.set({ aC: [r, g, b, e] });
  for (const b of w.bridges) {
    const N = 12;
    for (let k = 0; k < N; k++) {
      const u0 = -1 + (2 * k) / N, u1 = -1 + (2 * (k + 1)) / N, y = (u) => b.deck + 0.9 * (1 - u * u) - 0.25, x0 = b.x + u0 * b.half, x1 = b.x + u1 * b.half, W = b.w + 0.1;
      C(0.42, 0.37, 0.29);
      const P = (x, yy, z) => V3(x, yy, b.z + z);
      G.quad(P(x0, y(u0), W), P(x1, y(u1), W), P(x1, y(u1), -W), P(x0, y(u0), -W));
      for (const s of [-1, 1]) {
        C(0.40, 0.36, 0.30);
        const arch = (u) => { const q = Math.abs(u) * 1.35; return q < 1 ? -0.6 + 2.05 * Math.sqrt(1 - q * q) : -1.4; };
        const q = [P(x0, Math.min(arch(u0), y(u0) - 0.3), s * W), P(x1, Math.min(arch(u1), y(u1) - 0.3), s * W), P(x1, y(u1) + 0.75, s * W), P(x0, y(u0) + 0.75, s * W)];
        if (s > 0) G.quad(...q); else G.quad(q[1], q[0], q[3], q[2]);
        const i = q.map((v) => v.clone().setZ(b.z + s * (W - 0.32)));
        C(0.36, 0.32, 0.26);
        if (s > 0) G.quad(i[1], i[0], i[3], i[2]); else G.quad(i[0], i[1], i[2], i[3]);
        if (s > 0) G.quad(q[3], q[2], i[2], i[3]); else G.quad(q[2], q[3], i[3], i[2]);
      }
      C(0.2, 0.18, 0.15); G.quad(P(x0, y(u0) - 0.35, -W), P(x1, y(u1) - 0.35, -W), P(x1, y(u1) - 0.35, W), P(x0, y(u0) - 0.35, W));
    }
  }
  const M = new THREE.Matrix4();
  for (const v of w.villages) {
    const wy = w.height(v.well.x, v.well.z);
    C(0.44, 0.40, 0.34);
    for (let k = 0; k < 10; k++) { const a = (k / 10) * 6.283; G.xf(M.clone().makeRotationY(-a).setPosition(v.well.x + Math.cos(a) * 1.1, wy + 0.4, v.well.z + Math.sin(a) * 1.1)); G.box(0, 0, 0, 0.3, 0.95, 0.72); }
    G.xf(M.clone().setPosition(v.well.x, wy, v.well.z)); C(0.16, 0.1, 0.06); G.box(-1.2, 1.4, 0, 0.16, 2.8, 0.16); G.box(1.2, 1.4, 0, 0.16, 2.8, 0.16);
    C(0.30, 0.20, 0.11); G.xf(M.clone().makeRotationX(0.7).setPosition(v.well.x, wy + 2.95, v.well.z + 0.55)); G.box(0, 0, 0, 3, 0.12, 1.5); G.xf(M.clone().makeRotationX(-0.7).setPosition(v.well.x, wy + 2.95, v.well.z - 0.55)); G.box(0, 0, 0, 3, 0.12, 1.5);
    for (const f of v.fires) {
      for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.283; C(0.3, 0.28, 0.26); G.xf(M.clone().makeRotationY(a * 1.7).setPosition(f.x + Math.cos(a) * 0.95, f.y + 0.1, f.z + Math.sin(a) * 0.95)); G.box(0, 0, 0, 0.4, 0.34, 0.4); }
      for (let k = 0; k < 5; k++) { C(0.13, 0.08, 0.05); G.xf(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0.95, k * 1.257, 0, 'YXZ')).setPosition(f.x, f.y + 0.4, f.z)); G.tube([[-0.8, 0.12], [0.8, 0.09]], 5); }
    }
    const [qx, qz] = v.quarry;
    for (let k = 0; k < 46; k++) { const a = R() * 6.28, r = 2 + R() * 7.5, x = qx + Math.cos(a) * r, z = qz + Math.sin(a) * r, s = 0.5 + R() * 1.1, l = 0.45 + R() * 0.25; C(l, l * 0.96, l * 0.88); G.xf(M.clone().makeRotationFromEuler(new THREE.Euler(R() * 0.4, R() * 6, R() * 0.4)).setPosition(x, w.height(x, z) + s * 0.25, z)); G.box(0, 0, 0, s * 1.3, s * 0.9, s); }
  }
  // Haystacks near the wheat.
  for (const f of w.fields) if (f.kind === 0 && f.id % 3 === 0 || f.kind === 3) for (let k = 0; k < 6; k++) {
    const c = Math.cos(f.a), s = Math.sin(f.a), u = (R() - 0.5) * f.w * 0.75, v2 = f.l * (0.14 + R() * 0.3), x = f.x + u * c - v2 * s, z = f.z + u * s + v2 * c, q = 0.8 + R() * 0.4;
    C(0.62, 0.44, 0.17); G.xf(M.clone().makeScale(q, q, q).setPosition(x, w.height(x, z), z)); G.tube([[0, 0.85], [0.7, 0.92], [1.5, 0.5], [2.0, 0.05]], 8);
  }
  G.xf(null);
  const m = material({
    vert: `in vec4 aC; out vec3 vW, vN; out vec4 vC; void main(){ vW = position; vN = normal; vC = aC; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    frag: `in vec3 vW, vN; in vec4 vC; void main(){ vec3 N = normalize(vN); vec2 q = vec2(vW.x + vW.z * .37, vW.y * 1.7 + vW.z * .2) * 1.6; float r = h21(floor(q + vec2(step(1., mod(q.y, 2.)) * .5, 0.))); vec3 c = vC.rgb * (.78 + .3 * r + .25 * (vn(vW.xz * 4. + vW.y * 3.) - .5)); oCol = vec4(fog(shade(c, N, vW, 0., .92), vW), 1.); }`,
    side: THREE.DoubleSide,
  });
  const mesh = castShadow(new THREE.Mesh(G.build(), m)); mesh.frustumCulled = false; return mesh;
}
