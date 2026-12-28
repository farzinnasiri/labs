import * as THREE from 'three';

const VS = 'out vec2 vU; void main(){ vU = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }';
const tri = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));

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
    this.soft = mk(`uniform sampler2D t; void main(){ vec2 p = 1. / vec2(textureSize(t, 0)); vec4 c = texture(t, vU), s = c * 4.; for (int i = 0; i < 8; i++) { float a = float(i) * .7854; s += texture(t, vU + vec2(cos(a), sin(a)) * p * (i % 2 == 0 ? 1.3 : 2.4) * smoothstep(.15, .7, c.a)); } o = s / 12.; }`, { t: { value: null } });
    this.pre = mk(`uniform sampler2D t, tA; ${COC} void main(){ vec2 px = .5 / vec2(textureSize(t, 0)); vec4 s = vec4(0.); float a = 1e6; for (int i = 0; i < 4; i++) { vec4 c = texture(t, vU + px * vec2(i % 2 == 0 ? -1. : 1., i < 2 ? -1. : 1.)); c.rgb = min(c.rgb, vec3(24.)); s.rgb += c.rgb; a = min(a, c.a); } o = vec4(s.rgb * .25 * texture(tA, vU).r, a < 0. ? 0. : coc(a)); }`, { tA: { value: null }, t: { value: null }, uFocus: { value: new THREE.Vector2(100, 1) } });
    this.dof = mk(`uniform sampler2D t; uniform float uR; void main(){ vec2 px = 1. / vec2(textureSize(t, 0)); vec4 c0 = texture(t, vU); vec3 s = c0.rgb; float w = 1., mc = abs(c0.a);
      for (int i = 1; i < 44; i++) { float r = sqrt(float(i) / 44.), a = float(i) * 2.39996; vec4 c = texture(t, vU + vec2(cos(a), sin(a)) * r * uR * px); float cc = c.a > c0.a ? min(abs(c.a), abs(c0.a) * 1.4) : abs(c.a); float k = smoothstep(r - .12, r + .06, cc); s += c.rgb * k; w += k; if (c.a < 0.) mc = max(mc, k * abs(c.a)); }
      o = vec4(s / w, mc); }`, { t: { value: null }, uR: { value: 9 } });
    this.down = mk(`uniform sampler2D t; uniform float uK; void main(){ vec2 p = 1. / vec2(textureSize(t, 0)); vec3 s = texture(t, vU).rgb * 4.; s += texture(t, vU + p * vec2(-1,-1)).rgb + texture(t, vU + p * vec2(1,-1)).rgb + texture(t, vU + p * vec2(-1,1)).rgb + texture(t, vU + p).rgb; s /= 8.; if (uK > 0.) { float l = max(s.r, max(s.g, s.b)); s *= smoothstep(uK, uK * 2.6, l); } o = vec4(s, 1.); }`, { t: { value: null }, uK: { value: 0 } });
    this.up = mk(`uniform sampler2D t, t2; void main(){ vec2 p = 1. / vec2(textureSize(t, 0)); vec3 s = vec3(0.); for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) s += texture(t, vU + p * vec2(x, y)).rgb * float((2 - abs(x)) * (2 - abs(y))); o = vec4(s / 16. * .92 + texture(t2, vU).rgb, 1.); }`, { t: { value: null }, t2: { value: null } });
    this.fin = mk(`uniform sampler2D t, tB, tD, tA; uniform float uTime, uExp, uNight, uFade, uAsp; ${COC}
      vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + uTime) * 43758.5453); }
      void main(){ vec2 px = 1. / vec2(textureSize(t, 0)); vec4 s = texture(t, vU); vec4 d = texture(tD, vU); vec3 c = s.rgb;
        vec3 nb = (texture(t, vU + vec2(px.x, 0.)).rgb + texture(t, vU - vec2(px.x, 0.)).rgb + texture(t, vU + vec2(0., px.y)).rgb + texture(t, vU - vec2(0., px.y)).rgb) * .25; c = max(c + clamp((c - nb) * .32, -.12, .12), 0.); if (s.a >= 0.) c *= texture(tA, vU).r;
        c = mix(c, d.rgb, s.a < 0. ? 0. : smoothstep(.10, .38, max(abs(coc(s.a)), d.a)));
        c += texture(tB, vU).rgb * .085; vec2 v = vU - .5; c *= 1. - dot(v, v) * .62; c = aces(c * uExp * .82);
        float l = dot(c, vec3(.3, .59, .11)); c = mix(vec3(l), c, 1.10); c = mix(c, c * vec3(.90, .98, 1.12), (1. - l) * (1. - l) * .35); c *= mix(vec3(1.0, 1.0, 1.05), vec3(1.05, 1., .96), smoothstep(.1, .8, l));
        c = pow(c, vec3(1. / 2.2)); c = mix(c, smoothstep(0., 1., c), .22); c += (h(gl_FragCoord.xy) - .5) * .018; o = vec4(c * uFade, 1.); }`, { t: { value: null }, tB: { value: null }, tD: { value: null }, tA: { value: null }, uTime: { value: 0 }, uExp: { value: 1 }, uNight: { value: 0 }, uFade: { value: 1 }, uFocus: this.pre.uniforms.uFocus, uAsp: { value: 1 } });
  }
  resize(w, h, samples) {
    this.dispose(); const o = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.main = new THREE.WebGLRenderTarget(w, h, { ...o, depthBuffer: true, samples }); const W = w >> 1, H = h >> 1; this.half = new THREE.WebGLRenderTarget(W, H, o); this.blur = new THREE.WebGLRenderTarget(W, H, o); this.blur2 = new THREE.WebGLRenderTarget(W, H, o); const r8 = { ...o, type: THREE.UnsignedByteType, format: THREE.RedFormat }; this.a1 = new THREE.WebGLRenderTarget(W, H, r8); this.a2 = new THREE.WebGLRenderTarget(W, H, r8); this.d = []; this.u = [];
    for (let i = 1; i <= this.levels; i++) { const a = Math.max(2, W >> i), b = Math.max(2, H >> i); this.d.push(new THREE.WebGLRenderTarget(a, b, o)); this.u.push(new THREE.WebGLRenderTarget(a, b, o)); } this.h = h;
  }
  dispose() { for (const t of [this.main, this.half, this.blur, this.blur2, this.a1, this.a2, ...(this.d || []), ...(this.u || [])]) t?.dispose(); }
  pass(m, target, set) { for (const k in set) m.uniforms[k].value = set[k]; this.q.material = m; this.R.setRenderTarget(target); this.R.render(this.scene, this.cam); }
  render() {
    const { d, u } = this; this.pass(this.ao, this.a1, { t: this.main.texture }); this.pass(this.aob, this.a2, { t: this.a1.texture, tD: this.main.texture }); this.pass(this.pre, this.half, { t: this.main.texture, tA: this.a2.texture }); this.pass(this.dof, this.blur, { t: this.half.texture, uR: this.h * 0.0075 }); this.pass(this.soft, this.blur2, { t: this.blur.texture });
    d.forEach((t, i) => this.pass(this.down, t, { t: (i ? d[i - 1] : this.half).texture, uK: i ? 0 : 0.95 }));
    let s = d[d.length - 1]; for (let i = d.length - 2; i >= 0; i--) { this.pass(this.up, u[i], { t: s.texture, t2: d[i].texture }); s = u[i]; }
    this.pass(this.fin, null, { t: this.main.texture, tB: s.texture, tD: this.blur2.texture, tA: this.a2.texture });
  }
}
