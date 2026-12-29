import * as THREE from 'three';
import { iconField, noise3 } from './god.js';

// One uniform block shared by reference between all materials.
export const U = {
  uTime: { value: 0 },
  uCam: { value: new THREE.Vector3() },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  uSunCol: { value: new THREE.Vector3() },
  uSkyTop: { value: new THREE.Vector3() },
  uSkyHor: { value: new THREE.Vector3() },
  uGlow: { value: new THREE.Vector3() },
  uAmbUp: { value: new THREE.Vector3() },
  uAmbDn: { value: new THREE.Vector3() },
  uNight: { value: 0 },
  uFlash: { value: 0 },
  uShadowMap: { value: null },
  uShadowMat: { value: new THREE.Matrix4() },
  uShadowTexel: { value: 0.05 },
  uLight: { value: null },
  uWear: { value: null },
  uGodAsp: { value: 2.0 }, uGodRot: { value: new THREE.Vector2(1, 0) },
  uIcon: { value: iconField() }, uN3: { value: noise3() },
  uGod: { value: new THREE.Vector4(0, 0, 1.9, 0) }, // where it points, metres per pixel of the god, how much light it takes
  uGodMix: { value: new THREE.Vector3(1, 0, 0) }, uGodLit: { value: new THREE.Vector3() }, uGust: { value: new THREE.Vector4() },
  uOver: { value: 1 }, uTrail: { value: new THREE.Vector4() }, uTrailT: { value: new THREE.Vector2() }, uAim: { value: new THREE.Vector4(0, 0, 7, 0) }, uAimCol: { value: new THREE.Vector3(1, 1, 1) }, // the circle that will be hit: x, z, radius, strength
  uFriend: { value: new THREE.Vector3() }, // x, z, how closely you are watching
};

export const LIGHTING = /* glsl */ `
uniform vec3 uFriend, uGodMix, uGodLit, uAimCol; uniform vec4 uGod, uAim; uniform float uGodAsp; uniform vec2 uGodRot; uniform sampler2D uIcon; uniform highp sampler3D uN3;
uniform float uTime, uNight, uFlash, uShadowTexel;
uniform vec3 uCam, uSunDir, uSunCol, uSkyTop, uSkyHor, uGlow, uAmbUp, uAmbDn;
uniform highp sampler2DShadow uShadowMap;
uniform mat4 uShadowMat;
uniform sampler2D uLight;

float gAim = 1.;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for(int i=0;i<4;i++){ s += a*vn(p); p = mat2(1.6,1.2,-1.2,1.6)*p + 7.; a *= .5; } return s; }

// Cover of the cloud layer above a point; the same field is ray-marched in the sky.
float cover(vec2 p){ p += uTime * vec2(1.9, .5); return textureLod(uN3, vec3(p.x * .0021, .31, p.y * .0021), 0.).r * .72 + textureLod(uN3, vec3(p.x * .0067, .77, p.y * .0067), 0.).r * .28; }
float cloudShade(vec2 p){ return mix(1., smoothstep(.56, .43, cover(p - uSunDir.xz * 150.)), .45 * (1. - uNight)); }
// Distance, in god-pixels, to the outline of what hangs overhead.
float godSd(vec2 p){ vec2 q = p - uGod.xy; q = vec2(q.x * uGodRot.x - q.y * uGodRot.y, q.x * uGodRot.y + q.y * uGodRot.x); vec2 l = q / vec2(uGod.z, uGod.z * uGodAsp), u = (l + 28.) / 64.; if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) return 6.; return (.5 - dot(textureLod(uIcon, u, 0.).rgb, uGodMix)) * 12.; }
float godMask(vec2 p){ return 1. - smoothstep(-1.1, 1.1, godSd(p)); }

float sunShadow(vec3 wp, vec3 N){
  vec3 q = wp + N * uShadowTexel * 1.6;
  vec4 s = uShadowMat * vec4(q, 1.);
  vec3 c = s.xyz * .5 + .5;
  if (c.x < .002 || c.y < .002 || c.x > .998 || c.y > .998 || c.z > 1.) return 1.;
  float r = 1.25 / float(textureSize(uShadowMap, 0).x), a = h21(gl_FragCoord.xy) * 6.283, sum = 0.;
  mat2 m = mat2(cos(a), sin(a), -sin(a), cos(a));
  for (int i = 0; i < 6; i++) {
    float fi = float(i) + .5, an = fi * 2.39996;
    sum += texture(uShadowMap, vec3(c.xy + m * vec2(cos(an), sin(an)) * sqrt(fi / 6.) * r, c.z - .0004));
  }
  return sum / 6.;
}

// Every lamp, torch, fire and miracle is splatted into one top-down map; its gradient says where the light comes from.
vec3 localLight(vec3 wp, vec3 N, float trans){
  vec2 uv = wp.xz / 400. + .5;
  if (uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.) return vec3(0.);
  vec3 L = texture(uLight, uv).rgb;
  float e = 1.5 / 400.;
  const vec3 lw = vec3(.4,.4,.2);
  float gx = dot(texture(uLight, uv + vec2(e,0)).rgb - texture(uLight, uv - vec2(e,0)).rgb, lw);
  float gz = dot(texture(uLight, uv + vec2(0,e)).rgb - texture(uLight, uv - vec2(0,e)).rgb, lw);
  vec3 d = normalize(vec3(gx, .32 * dot(L, lw) + .01, gz));
  L /= 1. + dot(L, lw) * .30; return L * mix(.35 + .65 * max(dot(N, d), 0.), .8, trans);
}

// What the pointer is about to hit, marked the way a desktop would: a dashed line that marches.
vec3 aimMark(vec3 alb, vec3 wp, float up){ if (uAim.w * gAim < .01) return vec3(0.); vec2 q = wp.xz - uAim.xy; float d = length(q); if (d > uAim.z + 1.) return vec3(0.);
  float px = max(fwidth(d), .02), rw = max(.055, px * 1.2), dash = smoothstep(.42, .5, abs(fract(atan(q.y, q.x) * floor(uAim.z * 2.4 + 2.) / 6.2832 - uTime * .55) - .5) * 1.9);
  float ring = smoothstep(rw + px, rw, abs(d - uAim.z)) * dash * step(.5, up), in_ = smoothstep(uAim.z, uAim.z - 1.2, d); vec3 c = uAimCol * uAim.w; return (alb * .26 + .004) * c * in_ * (.35 + .65 * max(up, 0.)) + c * ring * .75; }
vec3 ambient(vec3 N){ return mix(uAmbDn, uAmbUp, N.y * .5 + .5); }

vec3 shade(vec3 alb, vec3 N, vec3 wp, float trans, float ao){
  vec3 V = normalize(uCam - wp);
  float nl = dot(N, uSunDir);
  float dif = max(nl, 0.);
  float back = trans * pow(max(dot(-V, uSunDir), 0.), 3.) * 1.2 + trans * .28 * max(-nl, 0.);
  float sh = (dif + back) > .001 ? sunShadow(wp, nl > 0. ? N : uSunDir) * cloudShade(wp.xz) : 0.;
  float gd = godSd(wp.xz + wp.y * vec2(0., .3)), gm = 1. - smoothstep(-1.1, 1.1, gd), gs = (1. - smoothstep(-.32, .32, gd)) * uGod.w;
  vec3 col = alb * (uSunCol * (dif + back) * sh * (1. - .97 * gs) + ambient(N) * ao * (1. - .55 * gs) + localLight(wp, N, trans) + uGodLit * gm * (.25 + .75 * max(N.y, 0.)));
  col += alb * uFlash * vec3(.8,.9,1.2) * (.4 + .6 * max(N.y, 0.));
  float rim = pow(1. - max(dot(N, V), 0.), 4.);
  col += rim * alb * uSkyHor * .35 * ao;
  // Against a low sun everything alive has an edge of light.
  float bk = pow(max(dot(-V, normalize(uSunDir + vec3(0., .12, 0.))), 0.), 5.) * (1. - uNight); col += pow(1. - max(dot(N, V), 0.), 2.6) * (.10 + alb) * uGlow * bk * (.35 + .65 * sh);
  col += aimMark(alb, wp, N.y);
  float fd = length(wp.xz - uFriend.xy); col *= mix(1., mix(1.12, .50, smoothstep(1.3, 7.5, fd)), uFriend.z);
  return col;
}

vec3 skyColor(vec3 d){
  float y = max(d.y, 0.);
  vec3 c = mix(uSkyHor, uSkyTop, 1. - exp(-y * 4.2));
  float s = max(dot(d, uSunDir), 0.);
  c += uGlow * (pow(s, 6.) * .45 + pow(s, 48.) * .8) * exp(-y * 2.);
  return c;
}
vec3 fog(vec3 col, vec3 wp){
  vec3 v = wp - uCam; float d = length(v); v /= d;
  float dens = .00098 * exp(-max(wp.y, 0.) * .006);
  float f = 1. - exp(-pow(d * dens, 1.25));
  float low = (1. - exp(-max(d - 90., 0.) * .0035)) * exp(-max(wp.y - 2., 0.) * .09) * .09;
  f = clamp(f + low * (1. - f), 0., 1.);
  // By day the haze has the colour of the sky behind it. As night falls it goes blue, and leaves the glow to the horizon.
  vec3 hz = skyColor(normalize(vec3(v.x, .035, v.z))) * .92; float du = smoothstep(.12, .5, uNight); hz = mix(hz, hz * .34 + uAmbUp * .30, du);
  return mix(col, hz, f);
}
`;

const HEAD = 'precision highp float;\nprecision highp int;\n';

// Fragment source receives LIGHTING. `vert` is reused for the depth-only shadow pass.
export function material({ vert, frag, uniforms = {}, sharp = false, ...opts }) {
  const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { ...U, ...uniforms }, vertexShader: HEAD + vert, fragmentShader: `${HEAD}${LIGHTING}\nlayout(location=0) out vec4 oCol;\n#define main surface\n${frag}\n#undef main\nvoid main(){ surface(); ${opts.transparent ? '' : sharp ? 'oCol.a = -1. / gl_FragCoord.w;' : 'oCol.a = 1. / gl_FragCoord.w;'} }`, ...opts });
  return m;
}
export function castShadow(mesh, defines = {}) {
  const m = mesh.material;
  mesh.userData.lit = m;
  mesh.userData.depth = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: m.uniforms, vertexShader: m.vertexShader, defines, fragmentShader: 'precision highp float;\nlayout(location=0) out vec4 o;\nvoid main(){ o = vec4(1.); }', side: THREE.DoubleSide, colorWrite: false });
  return mesh;
}

const clampS = (v) => Math.max(-4, Math.min(4, v));
// Tiny geometry builder: boxes, prisms and cones merged with per-vertex extras.
export class Geo {
  constructor(extra = {}) { this.p = []; this.n = []; this.e = Object.fromEntries(Object.keys(extra).map((k) => [k, []])); this.sz = extra; this.cur = {}; this.m = null; }
  set(o) { Object.assign(this.cur, o); return this; }
  xf(m) { this.m = m; this.nm = m ? new THREE.Matrix3().getNormalMatrix(m) : null; return this; }
  tri(a, b, c, na, nb, nc) {
    if (!na) { const u = new THREE.Vector3().subVectors(b, a), v = new THREE.Vector3().subVectors(c, a); na = nb = nc = u.cross(v).normalize(); }
    for (const [q, n] of [[a, na], [b, nb], [c, nc]]) {
      const P = q.clone(), N = n.clone();
      if (this.m) { P.applyMatrix4(this.m); N.applyMatrix3(this.nm).normalize(); }
      this.p.push(P.x, P.y, P.z); this.n.push(N.x, N.y, N.z);
      for (const k in this.sz) { const v = this.cur[k] ?? 0; if (this.sz[k] === 1) this.e[k].push(v); else this.e[k].push(...v); }
    }
  }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  box(x, y, z, w, h, l) {
    const V = (a, b, c) => new THREE.Vector3(x + a * w / 2, y + b * h / 2, z + c * l / 2);
    this.quad(V(-1, -1, 1), V(1, -1, 1), V(1, 1, 1), V(-1, 1, 1)); this.quad(V(1, -1, -1), V(-1, -1, -1), V(-1, 1, -1), V(1, 1, -1));
    this.quad(V(1, -1, 1), V(1, -1, -1), V(1, 1, -1), V(1, 1, 1)); this.quad(V(-1, -1, -1), V(-1, -1, 1), V(-1, 1, 1), V(-1, 1, -1));
    this.quad(V(-1, 1, 1), V(1, 1, 1), V(1, 1, -1), V(-1, 1, -1)); this.quad(V(-1, -1, -1), V(1, -1, -1), V(1, -1, 1), V(-1, -1, 1));
    return this;
  }
  // Lathe-like tube through [y, rx, rz, xo] rings
  tube(rings, seg = 6, x = 0, z = 0) {
    const P = (r, i) => { const a = (i / seg) * Math.PI * 2; return new THREE.Vector3(x + (r[3] || 0) + Math.cos(a) * r[1], r[0], z + Math.sin(a) * (r[2] ?? r[1])); };
    const N = (r, i, s) => { const a = (i / seg) * Math.PI * 2; return new THREE.Vector3(Math.cos(a), s, Math.sin(a)).normalize(); };
    const sl = rings.slice(1).map((b, k) => clampS((rings[k][1] - b[1]) / (Math.abs(b[0] - rings[k][0]) + 1e-4) * Math.sign(b[0] - rings[k][0] || 1)));
    const at = (k) => (k === 0 ? sl[0] : k === sl.length ? sl[k - 1] : Math.abs(sl[k] - sl[k - 1]) > 3.2 ? null : (sl[k] + sl[k - 1]) / 2);
    for (let k = 0; k < rings.length - 1; k++) {
      const a = rings[k], b = rings[k + 1], s = at(k) ?? sl[k], s2 = at(k + 1) ?? sl[k];
      for (let i = 0; i < seg; i++) {
        this.tri(P(a, i), P(b, i), P(b, i + 1), N(a, i, s), N(b, i, s2), N(b, i + 1, s2));
        this.tri(P(a, i), P(b, i + 1), P(a, i + 1), N(a, i, s), N(b, i + 1, s2), N(a, i + 1, s));
      }
    }
    return this;
  }
  build(instanced = false) {
    const g = instanced ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    for (const k in this.sz) g.setAttribute(k, new THREE.Float32BufferAttribute(this.e[k], this.sz[k]));
    return g;
  }
}
export const inst = (n, size) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * size), size); a.setUsage(THREE.DynamicDrawUsage); return a; };
