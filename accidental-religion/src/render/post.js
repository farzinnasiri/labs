import * as THREE from 'three';
import { U } from './common.js';

const VS = 'out vec2 vU; void main(){ vU = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const tri = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

const VOL = `uniform sampler2D t, uLight, uIcon; uniform highp sampler3D uN3; uniform highp sampler2DShadow uShadowMap; uniform mat4 uShadowMat;
  uniform vec3 uCam, uFwd, uRt, uUp, uSunDir, uSunCol, uSkyTop, uSkyHor, uGlow, uAmbUp, uGodMix, uGodLit, uBolt; uniform vec4 uGod, uMist, uCl, uShock; uniform float uTime, uNight, uFlash, uGodY, uGodAsp; uniform vec2 uGodRot;
  float cover(vec2 p){ p += uTime * vec2(1.9, .5); return textureLod(uN3, vec3(p.x * .0021, .31, p.y * .0021), 0.).r * .72 + textureLod(uN3, vec3(p.x * .0067, .77, p.y * .0067), 0.).r * .28; }
  float godSd(vec2 p){ vec2 q = p - uGod.xy; q = vec2(q.x * uGodRot.x - q.y * uGodRot.y, q.x * uGodRot.y + q.y * uGodRot.x); vec2 l = q / vec2(uGod.z, uGod.z * uGodAsp), u = (l + 28.) / 64.; if (u.x < 0. || u.y < 0. || u.x > 1. || u.y > 1.) return 6.; return (.5 - dot(textureLod(uIcon, u, 0.).rgb, uGodMix)) * 12.; }
  float hg(float c, float g){ return (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5) * .25; }
  float sun(vec3 p){ vec4 s = uShadowMat * vec4(p, 1.); vec3 c = s.xyz * .5 + .5; if (c.x < .002 || c.y < .002 || c.x > .998 || c.y > .998 || c.z > 1.) return 1.; return texture(uShadowMap, vec3(c.xy, c.z - .0006)); }
  float dens(vec3 p, bool fine){
    float h = (p.y - uCl.x) / uCl.y; float prof = smoothstep(0., .18, h) * smoothstep(1., .45, h);
    float c = cover(p.xz); vec3 q = p + vec3(uTime * 2.6, 0., uTime * .7);
    vec2 g = p.xz - uGod.xy - vec2(5., 8.) * uGod.z * .6; float r = length(g) / (uGod.z * 13.); float open = mix(1., smoothstep(.55, 1.5, r), uCl.w), wall = uCl.w * smoothstep(.7, 1.25, r) * smoothstep(2.3, 1.35, r);
    float b = textureLod(uN3, q * .0082, 0.).r; float d = (b * .62 + c * .62 + wall * .13 - uCl.z) * prof * open; if (d <= 0.) return 0.;
    if (fine) d -= (1. - textureLod(uN3, q * .027 + d, 0.).g) * .13 * (1. - smoothstep(0., .5, d)); return max(d, 0.) * 5.2; }
  void main(){
    ivec2 fc = ivec2(gl_FragCoord.xy) * 2; float z = max(max(abs(texelFetch(t, fc, 0).a), abs(texelFetch(t, fc + ivec2(1, 1), 0).a)), 1.); vec2 n = vU * 2. - 1.; vec3 rd = uFwd + uRt * n.x + uUp * n.y; float L = length(rd); rd /= L; float tm = z * L;
    ivec2 b = ivec2(gl_FragCoord.xy) & 3; float j = (float(((b.x ^ b.y) & 1) * 8 + (b.y & 1) * 4 + (((b.x ^ b.y) >> 1) & 1) * 2 + ((b.y >> 1) & 1)) + .5) / 16.;
    vec3 I = vec3(0.); float T = 1.; float mu = dot(rd, uSunDir), ph = hg(mu, .52) * .62 + hg(mu, -.15) * .30;
    float far = min(tm, 330.), pt = 0.;
    for (int i = 0; i < NF; i++) {
      float s = far * pow((float(i) + j) / float(NF), 1.5), dt = s - pt; pt = s; vec3 p = uCam + rd * s;
      float a = p.y - 1.; float w = textureLod(uN3, p * vec3(.011, .02, .011) + vec3(uTime * .012, 0., uTime * .006), 0.).r;
      float d = uMist.x * exp(-max(a, 0.) * uMist.y) * (.25 + 1.5 * smoothstep(.30, .62, w)) + uMist.z * (.5 + w);
      float gm = p.y < uGodY ? smoothstep(1.2, -1.2, godSd(p.xz)) : 0.;
      float sh = uNight < .97 ? sun(p) * (1. - .75 * smoothstep(.43, .56, cover(p.xz - uSunDir.xz * 150.))) * (1. - gm * uGod.w * .93) : 1.;
      // The ring of dust that a strike pushes outwards through the crowd.
      float rs = length(p.xz - uShock.xy) - uShock.z, rg = exp(-rs * rs * (rs > 0. ? .9 : .035)) * exp(-max(a, 0.) * .22) * uShock.w; d += rg * .05 * (.4 + w);
      vec2 lu = p.xz / 400. + .5; vec3 ll = texture(uLight, lu).rgb * exp(-max(p.y - 3., 0.) * .17);
      vec3 S = uSunCol * ph * sh * .8 + uAmbUp * .26 + ll * .55 + uGodLit * gm * .8 + vec3(.8, .95, 1.5) * uFlash * (.05 + 5. / (1. + dot(p.xz - uBolt.xz, p.xz - uBolt.xz) * .030)) + vec3(1.2, .55, .2) * rg * .35;
      float e = exp(-d * dt); I += T * S * (1. - e); T *= e;
    }
    if (rd.y > .004 && uCam.y < uCl.x) {
      float t0 = (uCl.x - uCam.y) / rd.y, t1 = min(min((uCl.x + uCl.y - uCam.y) / rd.y, tm), t0 + 420.);
      if (t0 < tm && t0 < 2600.) {
        float dt = (t1 - t0) / float(NC), Tc = 1.; vec3 Ic = vec3(0.); float pc = hg(mu, .62) * 1.5 + .16;
        for (int i = 0; i < NC; i++) { vec3 p = uCam + rd * (t0 + dt * (float(i) + j)); float d = dens(p, true); if (d > .002) {
            float o = 0.; for (int k = 1; k < 3; k++) o += dens(p + uSunDir * float(k * k) * 7., false) * float(k) * 8.;
            float h = (p.y - uCl.x) / uCl.y; vec3 S = uSunCol * (exp(-o * .30) * pc + exp(-o * .07) * .11) + mix(uSkyHor * .55 + uGlow * .06, uSkyTop * 1.2 + uAmbUp * .3, h) * .62 + texture(uLight, p.xz / 400. + .5).rgb * .02 + vec3(.75, .9, 1.6) * uFlash * 16. / (1. + dot((p - uBolt).xz, (p - uBolt).xz) * .0011);
            float e = exp(-d * dt * .055); Ic += Tc * S * (1. - e); Tc *= e; if (Tc < .02) break; } }
        float fade = exp(-t0 * .00115); I += T * Ic * fade; T *= mix(1., Tc, fade);
      }
    }
    o = vec4(I, T);
  }`;

export class Post {
  constructor(R) {
    this.R = R; this.cam = new THREE.Camera(); this.scene = new THREE.Scene(); this.q = new THREE.Mesh(tri); this.q.frustumCulled = false; this.scene.add(this.q); this.levels = 5;
    const mk = (frag, u) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VS, fragmentShader: `precision highp float; in vec2 vU; layout(location=0) out vec4 o;\n${frag}`, uniforms: u, depthTest: false, depthWrite: false });
    const COC = `uniform vec2 uFocus; float coc(float d){ if (d < 0.) return 0.; d = max(d, 1.); return clamp(uFocus.y * (1. / uFocus.x - 1. / d) * 100., -1., 1.); }`;
    // Prefilter keeps signed circle of confusion in alpha; miniature-scale depth of field.
    // Ambient occlusion from linear depth alone: this is what seats thousands of feet on the ground.
    this.ao = mk(`uniform sampler2D t; uniform vec2 uP; uniform float uTime; float h(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
      vec3 P(vec2 u){ float d = texture(t, u).a; if (d < 0.) d = 900.; return vec3((u * 2. - 1.) * uP * d, d); }
      void main(){ vec3 p = P(vU); if (p.z > 420.) { o = vec4(1.); return; } vec2 px = 1. / vec2(textureSize(t, 0)); vec3 l = p - P(vU - vec2(px.x * 1.5, 0.)), r = P(vU + vec2(px.x * 1.5, 0.)) - p, b = p - P(vU - vec2(0., px.y * 1.5)), u = P(vU + vec2(0., px.y * 1.5)) - p;
        vec3 n = normalize(cross(abs(u.z) < abs(b.z) ? u : b, abs(r.z) < abs(l.z) ? r : l)); if (n.z > 0.) n = -n; float s = 0., a0 = h(gl_FragCoord.xy) * 6.283;
        for (int k = 0; k < 2; k++) { float R = k == 0 ? 1.3 : 4.2; vec2 sr = R / (p.z * uP); for (int i = 0; i < 7; i++) { float f = (float(i) + .5) / 7., a = a0 + float(i) * 2.39996; vec3 v = P(vU + vec2(cos(a), sin(a)) * sqrt(f) * sr * .5) - p; float d = length(v) + 1e-4; s += max(dot(v / d, n) - .10, 0.) * smoothstep(R * 1.6, R * .4, d) * (k == 0 ? 1. : .8); } }
        o = vec4(clamp(1. - s / 14. * 2.5, 0., 1.)); }`, { t: { value: null }, uP: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 } });
    this.aob = mk(`uniform sampler2D t, tD; void main(){ vec2 px = 1. / vec2(textureSize(t, 0)); float d0 = texture(tD, vU).a, s = 0., w = 0.; for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) { vec2 u = vU + (vec2(x, y) + .5) * px; float k = 1. / (1. + 2. * abs(texture(tD, u).a - d0)); s += texture(t, u).r * k; w += k; } o = vec4(s / w); }`, { t: { value: null }, tD: { value: null } });
    const SH = ['uLight', 'uIcon', 'uN3', 'uShadowMap', 'uShadowMat', 'uCam', 'uSunDir', 'uSunCol', 'uSkyTop', 'uSkyHor', 'uGlow', 'uAmbUp', 'uGodMix', 'uGodLit', 'uGod', 'uTime', 'uNight', 'uFlash', 'uGodAsp', 'uGodRot'];
    const V = () => new THREE.Vector3(); this.vu = { t: { value: null }, uFwd: { value: V() }, uRt: { value: V() }, uUp: { value: V() }, uBolt: { value: V() }, uShock: { value: new THREE.Vector4(0, 0, 0, 0) }, uGodY: { value: 0 }, uMist: { value: new THREE.Vector4(0.004, 0.09, 0.0002, 0) }, uCl: { value: new THREE.Vector4(88, 62, 0.62, 0) } }; for (const k of SH) this.vu[k] = U[k];
    this.vols = [[8, 7], [10, 9], [13, 12], [16, 16]].map(([f, c]) => mk(`#define NF ${f}\n#define NC ${c}\n${VOL}`, this.vu)); this.vol = this.vols[3];
    this.volb = mk(`uniform sampler2D t, tD; void main(){ vec2 px = 1. / vec2(textureSize(t, 0)); float d0 = max(abs(texelFetch(tD, ivec2(gl_FragCoord.xy) * 2, 0).a), .5); vec4 s = vec4(0.); float w = 0.; for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) { ivec2 q = ivec2(gl_FragCoord.xy) + ivec2(x, y); float k = 1. / (1. + 40. * abs(abs(texelFetch(tD, q * 2, 0).a) - d0) / d0) + .001; s += texelFetch(t, clamp(q, ivec2(0), textureSize(t, 0) - 1), 0) * k; w += k; } o = s / w; }`, { t: { value: null }, tD: { value: null } });
    this.soft = mk(`uniform sampler2D t; void main(){ vec2 p = 1. / vec2(textureSize(t, 0)); vec4 c = texture(t, vU), s = c * 4.; for (int i = 0; i < 8; i++) { float a = float(i) * .7854; s += texture(t, vU + vec2(cos(a), sin(a)) * p * (i % 2 == 0 ? 1.3 : 2.4) * smoothstep(.15, .7, c.a)); } o = s / 12.; }`, { t: { value: null } });
    this.pre = mk(`uniform sampler2D t, tA, tV; ${COC} void main(){ vec2 px = .5 / vec2(textureSize(t, 0)); vec4 s = vec4(0.); float a = 1e6; for (int i = 0; i < 4; i++) { vec4 c = texture(t, vU + px * vec2(i % 2 == 0 ? -1. : 1., i < 2 ? -1. : 1.)); c.rgb = min(c.rgb, vec3(24.)); s.rgb += c.rgb; a = min(a, c.a); } vec4 v = texture(tV, vU); o = vec4(s.rgb * .25 * texture(tA, vU).r * v.a + v.rgb, a < 0. ? 0. : coc(a)); }`, { tV: { value: null }, tA: { value: null }, t: { value: null }, uFocus: { value: new THREE.Vector2(100, 1) } });
    this.dof = mk(`uniform sampler2D t; uniform float uR; void main(){ vec2 px = 1. / vec2(textureSize(t, 0)); vec4 c0 = texture(t, vU); vec3 s = c0.rgb; float w = 1., mc = abs(c0.a);
      for (int i = 1; i < 44; i++) { float r = sqrt(float(i) / 44.), a = float(i) * 2.39996; vec4 c = texture(t, vU + vec2(cos(a), sin(a)) * r * uR * px); float cc = c.a > c0.a ? min(abs(c.a), abs(c0.a) * 1.4) : abs(c.a); float k = smoothstep(r - .12, r + .06, cc); s += c.rgb * k; w += k; if (c.a < 0.) mc = max(mc, k * abs(c.a)); }
      o = vec4(s / w, mc); }`, { t: { value: null }, uR: { value: 9 } });
    this.down = mk(`uniform sampler2D t; uniform float uK; void main(){ vec2 p = 1. / vec2(textureSize(t, 0)); vec3 s = texture(t, vU).rgb * 4.; s += texture(t, vU + p * vec2(-1,-1)).rgb + texture(t, vU + p * vec2(1,-1)).rgb + texture(t, vU + p * vec2(-1,1)).rgb + texture(t, vU + p).rgb; s /= 8.; if (uK > 0.) { float l = max(s.r, max(s.g, s.b)); s *= smoothstep(uK, uK * 2.6, l); } o = vec4(s, 1.); }`, { t: { value: null }, uK: { value: 0 } });
    this.up = mk(`uniform sampler2D t, t2; void main(){ vec2 p = 1. / vec2(textureSize(t, 0)); vec3 s = vec3(0.); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) s += texture(t, vU + p * vec2(x, y)).rgb * float((2 - abs(x)) * (2 - abs(y))); o = vec4(s / 16. * .92 + texture(t2, vU).rgb, 1.); }`, { t: { value: null }, t2: { value: null } });
    this.fin = mk(`uniform sampler2D t, tB, tD, tA, tV; uniform float uTime, uExp, uNight, uFade, uAsp; ${COC}
      vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime) * 43758.5453); }
      void main(){ vec2 px = 1. / vec2(textureSize(t, 0)); vec4 s = texture(t, vU); vec4 d = texture(tD, vU); vec3 c = s.rgb;
        vec3 nb = (texture(t, vU + vec2(px.x, 0.)).rgb + texture(t, vU - vec2(px.x, 0.)).rgb + texture(t, vU + vec2(0., px.y)).rgb + texture(t, vU - vec2(0., px.y)).rgb) * .25; c = max(c + clamp((c - nb) * .32, -.12, .12), 0.); if (s.a >= 0.) c *= texture(tA, vU).r; vec4 vv = texture(tV, vU); c = c * vv.a + vv.rgb;
        c = mix(c, d.rgb, s.a < 0. ? 0. : smoothstep(.10, .38, max(abs(coc(s.a)), d.a)));
        c += texture(tB, vU).rgb * .085; vec2 v = vU - .5; c *= 1. - dot(v, v) * .62; c = aces(c * uExp * .82);
        float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, 1.10); c = mix(c, c * vec3(.90, .98, 1.12), (1. - l) * (1. - l) * .35); c *= mix(vec3(1.0, 1.0, 1.05), vec3(1.05, 1., .96), smoothstep(.1, .8, l));
        c = pow(c, vec3(1. / 2.2)); c = mix(c, smoothstep(0., 1., c), .22); c += (h(gl_FragCoord.xy) - .5) * .018; o = vec4(c * uFade, 1.); }`, { t: { value: null }, tB: { value: null }, tD: { value: null }, tA: { value: null }, tV: { value: null }, uTime: { value: 0 }, uExp: { value: 1 }, uNight: { value: 0 }, uFade: { value: 1 }, uFocus: this.pre.uniforms.uFocus, uAsp: { value: 1 } });
  }
  resize(w, h, samples) {
    this.dispose(); const o = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.main = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples }); const W = w >> 1, H = h >> 1; this.half = new THREE.WebGLRenderTarget(W, H, o); this.blur = new THREE.WebGLRenderTarget(W, H, o); this.blur2 = new THREE.WebGLRenderTarget(W, H, o); const r8 = { ...o, type: THREE.UnsignedByteType, format: THREE.RedFormat }; this.v1 = new THREE.WebGLRenderTarget(W, H, o); this.v2 = new THREE.WebGLRenderTarget(W, H, o); this.a1 = new THREE.WebGLRenderTarget(W, H, r8); this.a2 = new THREE.WebGLRenderTarget(W, H, r8); this.d = []; this.u = [];
    for (let i = 1; i <= this.levels; i++) { const a = Math.max(2, W >> i), b = Math.max(2, H >> i); this.d.push(new THREE.WebGLRenderTarget(a, b, o)); this.u.push(new THREE.WebGLRenderTarget(a, b, o)); } this.h = h;
  }
  dispose() { for (const t of [this.main, this.half, this.blur, this.blur2, this.a1, this.a2, this.v1, this.v2, ...(this.d || []), ...(this.u || [])]) t?.dispose(); }
  pass(m, target, set) { for (const k in set) m.uniforms[k].value = set[k]; this.q.material = m; this.R.setRenderTarget(target); this.R.render(this.scene, this.cam); }
  render() {
    const { d, u } = this; this.pass(this.ao, this.a1, { t: this.main.texture }); this.pass(this.aob, this.a2, { t: this.a1.texture, tD: this.main.texture }); this.pass(this.vol, this.v1, { t: this.main.texture }); this.pass(this.volb, this.v2, { t: this.v1.texture, tD: this.main.texture }); this.pass(this.pre, this.half, { t: this.main.texture, tA: this.a2.texture, tV: this.v2.texture }); this.pass(this.dof, this.blur, { t: this.half.texture, uR: this.h * 0.0075 }); this.pass(this.soft, this.blur2, { t: this.blur.texture });
    d.forEach((t, i) => this.pass(this.down, t, { t: (i ? d[i - 1] : this.half).texture, uK: i ? 0 : 0.95 }));
    let s = d[d.length - 1]; for (let i = d.length - 2; i >= 0; i--) { this.pass(this.up, u[i], { t: s.texture, t2: d[i].texture }); s = u[i]; }
    this.pass(this.fin, null, { t: this.main.texture, tB: s.texture, tD: this.blur2.texture, tA: this.a2.texture, tV: this.v2.texture });
  }
}
