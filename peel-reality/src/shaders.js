// Every pixel comes from the text in this file. The code layer prints it.
export const COMMON = `precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
#define PI 3.14159265
#define sat(x) clamp(x, 0., 1.)
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float hash3(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
uniform sampler2D grain; // 256x256 random numbers; the second channel is the first one, shifted, so one lookup reads two slices of a volume
float noise(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return textureLod(grain, (i + f + .5) / 256., 0.).r; }
float noise3(vec3 p) { vec3 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); vec2 s = textureLod(grain, (i.xy + vec2(37, 17) * i.z + f.xy + .5) / 256., 0.).rg; return mix(s.r, s.g, f.z); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; } return s; }
float fbm3(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise3(p); p = p * 2.03 + 1.7; a *= .5; } return s; }
// Film response (after AgX, B. Wrensch's polynomial fit): bright colours bleach the way they do on film instead of clipping
vec3 tonemap(vec3 c) { c = mat3(.842479, .0423283, .0423757, .0784336, .878469, .0784336, .0792237, .0791661, .879143) * (c * 1.08); c = clamp((log2(max(c, 1e-6)) + 12.47393) / 16.5, 0., 1.);
  vec3 x2 = c * c, x4 = x2 * x2; c = 15.5 * x4 * x2 - 40.14 * x4 * c + 31.96 * x4 - 6.868 * x2 * c + .4298 * x2 + .1191 * c - .00232;
  c = max(c, 0.); c = mix(c, c * c * (3. - 2. * c), .8); c = pow(c, vec3(1.3)); c = mix(vec3(dot(c, vec3(.2126, .7152, .0722))), c, 1.36); return sat(mat3(1.196879, -.052897, -.052972, -.098021, 1.151903, -.098043, -.09903, -.098961, 1.151074) * c); }
`;

export const SKY = `
uniform vec3 sunDir, sunCol;
float windowMask(vec3 d) { if (d.z < .05) return 0.; float x = d.x / d.z + .95, y = d.y / d.z - .75;
  return (1. - smoothstep(.5, .54, abs(x))) * (1. - smoothstep(.62, .66, abs(y))) * smoothstep(.02, .045, abs(x)) * smoothstep(.02, .045, abs(y - .15)); }
vec3 sky(vec3 d) {
  vec3 c = mix(vec3(2., 1.5, 1.08), vec3(.34, .66, 1.3), pow(max(d.y, 0.), .45)); if (d.y < 0.) c = mix(vec3(1.4, 1.15, .95), vec3(.1, .3, .4), smoothstep(0., .2, -d.y));
  float s = max(dot(d, sunDir), 0.); c += (1.5 * pow(s, 6.) + 5. * pow(s, 60.)) * vec3(1, .72, .42);
  return mix(c, vec3(.34, .3, .265) + windowMask(d) * vec3(5.6, 5.7, 6.), smoothstep(-.15, .3, d.z)); }
// How far a view ray travels inside the block of sunlight that comes through the arch. The arch is a rectangle under a half circle, so this has an exact answer.
float shaft(vec3 o, vec3 d, float far) {
  vec2 k = sunDir.xy / sunDir.z, a = o.xy - k * (o.z + 2.9) - vec2(.95, 1.75), b = d.xy - k * d.z; float t0 = max(0., (-2.9 - o.z) / d.z * step(0., -d.z) * 0.), t1 = min(far, d.z < 0. ? (-2.9 - o.z) / d.z : far);
  float x0 = (-2.75 - a.x) / b.x, x1 = (2.75 - a.x) / b.x, y0 = (-1.75 - a.y) / b.y, y1 = -a.y / b.y, r0 = max(max(min(x0, x1), min(y0, y1)), t0), r1 = min(min(max(x0, x1), max(y0, y1)), t1), s = max(r1 - r0, 0.);
  float A = dot(b, b), B = dot(a, b), D = B * B - A * (dot(a, a) - 7.5625); if (D > 0.) { D = sqrt(D); float c0 = max((-B - D) / A, t0), c1 = min((-B + D) / A, t1); if (b.y > 0.) c0 = max(c0, y1); else c1 = min(c1, y1); s += max(c1 - c0, 0.); }
  return s; }
`;

export const WORLD_VS = `precision highp float; precision highp int;
layout(location = 0) in vec3 position; layout(location = 1) in vec3 normal; layout(location = 2) in vec4 uvs; layout(location = 3) in vec2 lightUV; layout(location = 4) in vec4 info;
uniform mat4 VP; uniform float time; uniform vec2 gust; // gust: seconds since it began, strength now
// The gust crosses the room from left to right: how strong is it at x, now?
float windAt(float x) { float a = gust.x - (x + 5.) * .13; return a < 0. ? 0. : min(1., a / .6) * exp(-max(0., a - 1.) * .8); }
invariant gl_Position;
out vec3 P, N, bary; out vec4 UV; out vec2 L; flat out vec4 I;
vec3 curtain(float u, float v) {
  float loose = 1. - v, gather = 1. - .1 * sin(3.14159265 * v) - .05 * v, wind = loose * loose * ((.55 + .45 * sin(.7 * time)) * .55 + windAt(-5. + 3.7 * u) * (1.15 + .25 * sin(time * 5. + 6. * u)));
  float fold = .17 * sin(44. * u + 1.1 * sin(3. * v)) + .07 * sin(83. * u + 2. + 2. * v) + .12 * loose * sin(17. * u - 1.3 * time + 3. * v);
  return vec3(-5. + 3.75 * u * gather + .35 * wind * u + .03 * cos(44. * u), mix(.04, 6.4, v) + .05 * wind, -2.3 + fold * (.75 + .4 * loose) + wind * (.35 + u) * sin(1.9 * loose + .9));
}
vec3 breeze(vec3 p) { float h = max(p.y - 2., 0.) + .4 * abs(p.x - 2.75);
  return p + h * (vec3(.022 * sin(time * .9 + p.x) + .007 * sin(time * 2.7 + p.y * 5.), .014 * sin(time * 1.3 + p.x * 2.1), .018 * sin(time * 1.1 + p.y * 1.7)) + windAt(p.x) * vec3(.16 + .045 * sin(time * 9. + p.y * 6.), -.03 + .035 * sin(time * 11. + p.x * 7.), .08)); }
float h1(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
// Petals in the air. A few always drift down from the branches; the rest wait for a gust and cross the room with it.
vec3 loose(vec3 p, float s, inout vec3 n) {
  float k = floor(s) - 2., a = h1(k), b = h1(k + 41.), c = h1(k + 83.), t; vec3 o;
  if (k < 7.) { float T = 9. + 5. * a; t = mod(time + T * b, T) ; float y = 4.2 - t * .62; o = vec3(-.6 + 4.6 * c + .35 * sin(t * 1.7 + 6. * a) + gust.y * 1.5, max(y, .03), -.3 + 2.4 * a + .3 * cos(t * 1.3 + 5. * b)); t *= step(.031, y); if (y < .03) t = 4.17 / .62; }
  else { t = gust.x - .75 * b; float x = max(t, 0.); o = vec3(-9. - 3. * a, .6 + 3.6 * c, mix(-2.4, 6.4, h1(k + 7.))) + vec3(5.2 + 2.6 * a, .25, 0.) * x + vec3(0, .55 * sin(x * (1.7 + a) + 6.28 * b) - .06 * x * x, .5 * sin(x * 1.4 + 6. * c)); if (t <= 0. || gust.y < 0.) o.y = -30.; t = x * (1.3 + a); }
  float u = t * (1.6 + 1.8 * b) + 6.28 * a, v = t * (1.1 + 1.5 * c) + 6.28 * b; if (o.y <= .031 && o.y > -1.) { u = 1.5; v = 6.28 * b; }
  mat3 M = mat3(cos(v), 0, -sin(v), 0, 1, 0, sin(v), 0, cos(v)) * mat3(1, 0, 0, 0, cos(u), sin(u), 0, -sin(u), cos(u)); n = M * n; return M * p + o; }
void main() {
  P = position; N = normal; UV = uvs; L = lightUV; I = info;
  int k = gl_VertexID % 3; bary = vec3(k == 0, k == 1, k == 2);
  if (info.y == 3.) { float e = .002; P = curtain(uvs.x, uvs.y); N = normalize(cross(curtain(uvs.x + e, uvs.y) - P, curtain(uvs.x, uvs.y + e) - P)); }
  else if (info.z >= 2.) P = loose(P, info.z, N); else if (info.z > 0.) P = breeze(P);
  gl_Position = VP * vec4(P, 1);
}`;

// The same placement for a cloud of vertices: a = position and material, b = (u, v, sway, id), c = normal
const POINT_WORLD = WORLD_VS.slice(0, WORLD_VS.indexOf('void main()')).replace(/layout\(location = 0\)[\s\S]*?in vec4 info;/, 'layout(location = 0) in vec4 a; layout(location = 1) in vec4 b; layout(location = 2) in vec4 c; uniform vec3 eye;').replace(/invariant[\s\S]*?flat out vec4 I;/, '') + `
vec3 place(vec4 a, vec4 b, inout vec3 n) { vec3 p = a.xyz; if (a.w == 11.) { p = curtain(b.x, b.y); n = normalize(cross(curtain(b.x + .002, b.y) - p, curtain(b.x, b.y + .002) - p)); } else if (b.z >= 2.) p = loose(p, b.z, n); else if (b.z > 0.) p = breeze(p); return p; }
`;

const SURFACE = `
in vec3 P, N, bary; in vec4 UV; in vec2 L; flat in vec4 I;
uniform vec3 eye; uniform float time;
out vec4 color;
vec3 facing(vec3 n) { vec3 g = cross(dFdx(P), dFdy(P)); if (dot(g, eye - P) < 0.) g = -g; return normalize(dot(n, g) < 0. ? -n : n); }
vec3 seaNormal(vec2 x, float dist) { vec2 g = vec2(0); float a = 1., f = .11; vec2 d = vec2(.8, .6); x += 1.6 * vec2(sin(x.y * .043 + 1.), sin(x.x * .037));
  for (int i = 0; i < 12; i++) { float fade = 1. - smoothstep(.3, 1.1, f * dist * .0042); if (fade <= 0.) break; float w = dot(d, x) * f + time * sqrt(f * 9.8) * .55 + float(i) * 1.7; g += d * a * exp(sin(w) - 1.) * cos(w) * fade; x -= d * cos(w) * a * .35 / f; d = mat2(.32, .947, -.947, .32) * d; f *= 1.52; a *= .87; }
  return normalize(vec3(-g.x * .11, 1, -g.y * .11)); }
`;

const LIGHT = `
uniform sampler2D lightmap, caustics; uniform sampler2DShadow shadowMap; uniform mat4 sunVP; uniform float shadowTaps;
float sunlight(vec3 p, vec3 n) {
  vec4 s = sunVP * vec4(p + n * .012, 1); vec3 q = s.xyz * .5 + .5; if (any(greaterThan(abs(q - .5), vec3(.5)))) return 0.;
  float a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), r = 0.;
  for (float i = 0.; i < shadowTaps; i++) { float t = a + i * 2.399963, d = sqrt((i + .5) / shadowTaps); r += texture(shadowMap, vec3(q.xy + vec2(cos(t), sin(t)) * d * .0016, q.z - .0006)); }
  return r / shadowTaps;
}
float sunPoint(vec3 p) { vec3 q = (sunVP * vec4(p, 1)).xyz * .5 + .5; return any(greaterThan(abs(q - .5), vec3(.5))) ? 0. : texture(shadowMap, vec3(q.xy, q.z - .0008)); }
// Sun on the table: what is left of it, and what the tea glass has done to it
vec3 tableSun(vec3 p, vec3 n) { vec2 q = (p.xz - vec2(.4, .5)) / vec2(2.7, 3.3); vec3 c = vec3(1); if (p.y < .02 && all(lessThan(abs(q - .5), vec2(.495)))) { c = texture(caustics, q).rgb; c = c * c * 8.; } return c * sunlight(p, n); }
`;

const TRACE = `
uniform sampler2D nodes, tris; uniform vec3 albedos[16]; uniform float tracing;
vec4 fetch(sampler2D s, int i) { return texelFetch(s, ivec2(i & 1023, i >> 10), 0); }
// Reflections: one ray per pixel through a bounding volume hierarchy of the room's own triangles.
vec3 reflection(vec3 o, vec3 d) {
  vec3 inv = 1. / d; float best = 1e9; vec2 hb = vec2(0); int hit = -1, stack[28], sp = 1; stack[0] = 0;
  if (tracing > 0.) for (int g = 0; g < 220 && sp > 0; g++) {
    int k = stack[--sp]; vec4 a = fetch(nodes, k * 2), b = fetch(nodes, k * 2 + 1);
    if (b.w < .5) {
      int l = k + 1, r = int(a.w); vec4 a0 = fetch(nodes, l * 2), b0 = fetch(nodes, l * 2 + 1), a1 = fetch(nodes, r * 2), b1 = fetch(nodes, r * 2 + 1);
      vec3 p = (a0.xyz - o) * inv, q = (b0.xyz - o) * inv, m = min(p, q), n = max(p, q); float t0 = max(max(m.x, m.y), max(m.z, 0.)), e0 = min(min(n.x, n.y), min(n.z, best));
      p = (a1.xyz - o) * inv; q = (b1.xyz - o) * inv; m = min(p, q); n = max(p, q); float t1 = max(max(m.x, m.y), max(m.z, 0.)), e1 = min(min(n.x, n.y), min(n.z, best));
      bool h0 = t0 <= e0, h1 = t1 <= e1;
      if (h0 && h1) { bool f = t0 < t1; stack[sp++] = f ? r : l; stack[sp++] = f ? l : r; } else if (h0) stack[sp++] = l; else if (h1) stack[sp++] = r;
    } else for (int i = int(a.w), e = i + int(b.w); i < e; i++) {
      vec3 v = fetch(tris, i * 5).xyz, e1 = fetch(tris, i * 5 + 1).xyz - v, e2 = fetch(tris, i * 5 + 2).xyz - v, p = cross(d, e2), s = o - v, q = cross(s, e1); float iv = 1. / dot(e1, p), u = dot(s, p) * iv, w = dot(d, q) * iv, t = dot(e2, q) * iv;
      if (u >= 0. && w >= 0. && u + w <= 1. && t > 2e-3 && t < best) { best = t; hit = i; hb = vec2(u, w); }
    }
  }
  if (hit < 0) return sky(d);
  vec4 v = fetch(tris, hit * 5), l = fetch(tris, hit * 5 + 3); vec3 e1 = fetch(tris, hit * 5 + 1).xyz - v.xyz, e2 = fetch(tris, hit * 5 + 2).xyz - v.xyz, n = normalize(cross(e1, e2)); if (dot(n, d) > 0.) n = -n;
  vec2 lm = l.xy * (1. - hb.x - hb.y) + l.zw * hb.x + fetch(tris, hit * 5 + 4).xy * hb.y;
  vec3 p = o + d * best; vec4 s = sunVP * vec4(p + n * .02, 1); s.xyz = s.xyz * .5 + .5;
  float lit = all(lessThan(abs(s.xy - .5), vec2(.5))) ? texture(shadowMap, vec3(s.xy, s.z - .001)) : 0.; if (v.w == 0.) return albedos[0] * (texture(lightmap, lm).rgb + sunCol * sunDir.y * tableSun(p, n));
  float nl = dot(n, sunDir), thin = v.w == 8. || v.w == 9. || v.w == 11. ? .5 : 0.; return albedos[int(v.w)] * (texture(lightmap, lm).rgb + sunCol * (max(nl, 0.) + thin * max(-nl, 0.)) * (nl > 0. ? lit : sunlight(p - n * .05, -n)));
}
`;

// The tea glass. The mesh only says where a view ray first touches it; from there the ray is bent through the exact shape, glass and tea and all.
const GLASS = `
float glassR(float h) { h = clamp(h, 0., 1.); return .355 + .055 * sin(5.2 * h - .35) + .12 * pow(h, 6.); }
float outerG(vec3 p) { return max(length(p.xz) - glassR(p.y), max(-p.y, p.y - 1.)); }
float cavityG(vec3 p) { return max(length(p.xz) - glassR(p.y) + .032, .1 - p.y); }
int regionG(vec3 p) { return outerG(p) > 0. ? 0 : cavityG(p) > 0. ? 1 : p.y < .72 ? 2 : 3; }
vec3 gradG(vec3 p, bool o) { vec2 e = vec2(.002, 0); return normalize(o ? vec3(outerG(p + e.xyy) - outerG(p - e.xyy), outerG(p + e.yxy) - outerG(p - e.yxy), outerG(p + e.yyx) - outerG(p - e.yyx)) : vec3(cavityG(p + e.xyy) - cavityG(p - e.xyy), cavityG(p + e.yxy) - cavityG(p - e.yxy), cavityG(p + e.yyx) - cavityG(p - e.yyx))); }
vec3 teaGlass(vec3 P, vec3 d) {
  const vec3 O = vec3(1., .002, .95); vec3 p = P - O - d * .012, T = vec3(1), glow = vec3(0), add = vec3(0); int r0 = regionG(p); float ior[4] = float[4](1., 1.515, 1.335, 1.); bool first = true;
  for (int i = 0; i < 90; i++) {
    float o = outerG(p), k = cavityG(p), st = max(.004, .7 * (r0 == 0 ? o : r0 == 1 ? min(-o, k) : min(-k, abs(p.y - .72)))); if (r0 == 0 && (o > .06 || p.y < .003) && i > 2) break;
    p += d * st; if (r0 == 2) { float q = sunPoint(p + O); glow += T * vec3(.6, .17, .015) * sunCol * q * st * .3; T *= exp(-vec3(.5, 2.3, 9.) * st); }
    int r = regionG(p); if (r == r0) continue; vec3 n = r0 == 0 || r == 0 ? gradG(p, true) : (r0 == 2 && r == 3) || (r0 == 3 && r == 2) ? vec3(0, 1, 0) : gradG(p, false); float dn = dot(d, n); if (dn > 0.) { n = -n; dn = -dn; }
    float eta = ior[r0] / ior[r], f0 = (ior[r0] - ior[r]) / (ior[r0] + ior[r]), F = f0 * f0 + (1. - f0 * f0) * pow(1. + dn, 5.), q = 1. - eta * eta * (1. - dn * dn);
    if (q < 0.) { d -= 2. * dn * n; p += d * .006; r0 = regionG(p); continue; }
    if (r0 == 0 || r == 0 || r == 2) { vec3 h = normalize(sunDir - d); float s = pow(max(dot(n, h), 0.), 900.) * 60. + pow(max(dot(n, h), 0.), 90.) * 1.2; add += T * F * s * sunCol * sunPoint(p + O); }
    if (first) { add += T * F * reflection(p + O + n * .01, reflect(d, n)); first = false; }
    T *= 1. - F; d = normalize(eta * d - (eta * dn + sqrt(q)) * n); r0 = r;
  }
  return add + glow + T * reflection(p + O + d * .01, d); }
`;

// Layer 0 (the world) and layer 1 (the same light on bare plaster)
export const LIT_FS = (clay, mirror) => COMMON + SKY + SURFACE + LIGHT + (clay ? '#define CLAY\n' : TRACE + GLASS + (mirror ? '#define MIRROR\n' : '')) + `
uniform float ids; uniform vec2 focus; // distance in focus, blur strength
struct Mat { vec3 base; float rough, spec, gloss, through; };
Mat material(int m, inout vec3 n, vec3 V) {
#ifdef CLAY
  return Mat(vec3(.66, .645, .62), .75, .04, 0., m == 8 || m == 9 || m == 11 ? .45 : 0.);
#endif
  Mat o = Mat(vec3(.8), .7, .04, 0., 0.); vec2 u = UV.xy, w = UV.xy * UV.zw;
  if (m == 0) { // honed travertine
    vec2 q = P.xz * vec2(.5, 1.2); float b = fbm(q * 1.3 + fbm(q * 2.1) * 1.6), f = fbm(P.xz * vec2(9., 22.)), vein = smoothstep(.035, .0, abs(fbm(q * 1.7 + 4.) - .47)) * .5, pit = smoothstep(.74, .8, noise(P.xz * vec2(22., 48.))) * smoothstep(.5, .7, b) * smoothstep(16., 8., length(eye - P));
    o.base = mix(vec3(.6, .45, .34), vec3(.82, .71, .6), smoothstep(.2, .75, b)) * (.92 + .14 * f); o.base = mix(o.base, vec3(.88, .8, .7), vein); o.base *= 1. - .3 * pit; o.rough = .3 + .2 * f; o.gloss = .8; }
  else if (m == 1 || m == 15) { // limewash
    vec2 q = m == 15 ? P.xz : vec2(P.x + P.z, P.y); float a = fbm(q * 1.1), b = fbm(q * vec2(7., 5.) + a * 3.), c = noise(q * 60.);
    o.base = mix(vec3(.9, .82, .72), vec3(.82, .68, .56), smoothstep(.25, .75, a * .6 + b * .5)) * (.95 + .07 * c); float e = .05, g0 = noise(q * 13.) + .5 * noise(q * 31.); vec2 g = vec2(noise((q + vec2(e, 0)) * 13.) + .5 * noise((q + vec2(e, 0)) * 31.) - g0, noise((q + vec2(0, e)) * 13.) + .5 * noise((q + vec2(0, e)) * 31.) - g0) / e * .45; n = normalize(n - vec3(g, 0) * .02); }
  else if (m == 2) { // cobalt glaze, thinner and paler where it breaks over edges
    float f = fbm3(P * 3.), s = noise3(P * 70.); o.base = mix(vec3(.004, .045, .3), vec3(.012, .15, .6), f); o.base = mix(o.base, vec3(.3, .45, .7), smoothstep(.83, .93, s) * .22); o.rough = .06; o.spec = .05; o.gloss = 1.; n = normalize(n + (f - .5) * .015); }
  else if (m == 5) { // lemon: a waxed skin full of small pits, each an oil gland
    vec3 q = P * 38.; vec3 c0 = floor(q); float near = 9.; vec3 to = vec3(0); for (int i = 0; i < 8; i++) { vec3 o = vec3(i & 1, (i >> 1) & 1, i >> 2), g = c0 + o + step(vec3(.5), q - c0) - 1., r = vec3(hash3(g), hash3(g + 17.), hash3(g + 31.)) * .7 + .15, d = g + r - q; float l = dot(d, d); if (l < near) { near = l; to = d; } }
    float pit = smoothstep(.2, .02, near), big = fbm3(P * 3.), fade = 1. - smoothstep(.25, .8, fwidth(q.x) + fwidth(q.y)); vec3 wave = vec3(noise3(P * 7.), noise3(P * 7. + 7.), noise3(P * 7. + 13.)) - .5; n = normalize(n + wave * .22 - normalize(to + 1e-4) * pit * (1. - pit) * .8 * fade);
    float tip = smoothstep(.12, .0, u.y) + smoothstep(.9, 1., u.y); o.base = mix(vec3(.93, .6, .01), vec3(1., .77, .035), big * 1.2); o.base = mix(o.base, vec3(.55, .6, .06), sat(tip * .75 + smoothstep(.55, .75, fbm3(P * 1.7 + 5.)) * .18)); o.base *= 1. - .05 * pit * fade; o.base = mix(o.base, vec3(.5, .3, .06), smoothstep(.9, .94, noise3(P * 19. + 3.)) * .3); o.rough = .3 + .1 * pit; o.spec = .042; o.gloss = .55; o.through = .12; }
  else if (m == 6) { float r = u.y, a = u.x * 10., s = abs(fract(a) - .5), seg = smoothstep(.47, .43, s + .01 / max(r, .05)); float cell = noise(vec2(a * 5., r * 9.));
    o.base = mix(vec3(.95, .87, .6), mix(vec3(.96, .74, .16), vec3(.98, .84, .32), cell), seg * smoothstep(.06, .12, r)); o.base = mix(o.base, vec3(.95, .9, .74), smoothstep(.84, .87, r)); o.base = mix(o.base, vec3(.93, .68, .05), smoothstep(.95, .97, r)); o.rough = .2; o.gloss = .3; o.through = .3; }
  else if (m == 7) { float a = fbm(vec2(u.x * 5., u.y * 60.)), b = fbm3(P * 5.); o.base = mix(vec3(.66, .29, .16), vec3(.8, .45, .28), a * .6 + b * .5); o.base *= .86 + .28 * fbm3(P * vec3(9., 2.5, 9.)); n = normalize(n + vec3(0, (a - .5) * .16, 0)); o.rough = .8; }
  else if (m == 8) { // bract: thin as paper, veined, paler towards the stalk
    float x = (u.x - .5) * 2., ax = abs(x), far = sat(fwidth(u.y) * 14.), h = hash(vec2(I.w, 3.)), h2 = hash(vec2(I.w, 8.)), wob = noise(u * 9. + I.w) * .12;
    float mid = smoothstep(.07, .0, ax), side = smoothstep(.16, .02, abs(fract(u.y * 6. - ax * 2.1 + wob) - .5)) * (1. - ax * .6), net = smoothstep(.12, .0, abs(noise(u * vec2(26., 30.) + I.w * 3.) - .5)); float vein = mix(sat(mid + side * .6 + net * .35), .25, far);
    o.base = mix(vec3(.62, .015, .2), vec3(.8, .05, .36), h); o.base = mix(o.base, vec3(.56, .03, .44), h2 * h2 * .7); o.base = mix(o.base, vec3(.85, .22, .2), smoothstep(.8, 1., hash(vec2(I.w, 5.))) * .5); o.base = mix(o.base, vec3(.86, .3, .42), vein * .32); o.base = mix(o.base, vec3(.78, .5, .36), smoothstep(.3, 0., u.y) * .55); o.base *= .84 + .3 * noise(u * 5. + I.w); o.base = mix(o.base, vec3(.42, .16, .1), smoothstep(.9, 1., ax) * smoothstep(.55, .9, h2) * .5);
    n = normalize(n + normalize(cross(n, vec3(.2, 1, .1))) * (vein - .3) * .22); o.rough = .75; o.spec = .025; o.through = .75; }
  else if (m == 9) { float x = abs(u.x - .5) * 2.; o.base = mix(vec3(.1, .24, .045), vec3(.2, .36, .08), hash(vec2(I.w, 1.))) * (1. + .5 * smoothstep(.08, 0., x)); o.rough = .38; o.gloss = .12; o.through = .4; }
  else if (m == 10) o.base = vec3(.3, .2, .12);
  else if (m == 11) { vec2 q = w * vec2(95., 95.); float t = .5 + .25 * sin(q.x * 6.28) * sin(q.y * 6.28); float far = sat(length(fwidth(q))); o.base = vec3(.88, .83, .75) * mix(.85 + .3 * t, 1., far) * (.93 + .12 * noise(w * vec2(120., 7.))); o.base *= vec3(1., .95, .87); o.through = .165; o.rough = .9; }
  else if (m == 14) o.base = mix(vec3(.85, .3, .42), vec3(.95, .86, .5), smoothstep(.5, .8, u.y));
  return o;
}
#ifndef CLAY
#ifndef MIRROR
uniform sampler2D mirror; // the nearest reflections that belong to this same surface
vec3 mirrored(vec3 R) { if (ids > 0.) return sky(R); vec2 size = vec2(textureSize(mirror, 0)), p = gl_FragCoord.xy * .5 - .5, f = fract(p); ivec2 i = ivec2(floor(p)), top = ivec2(size) - 1; vec3 c = vec3(0); float w = 1e-5;
  for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k & 1, k >> 1); vec4 s = texelFetch(mirror, clamp(i + o, ivec2(0), top), 0); float a = abs(s.a - I.x) < .5 ? (o.x == 1 ? f.x : 1. - f.x) * (o.y == 1 ? f.y : 1. - f.y) + .002 : 0.; c += s.rgb * a; w += a; } return w > 1e-4 ? c / w : sky(R); }
#endif
#endif
float ggx(float nh, float r) { float a = r * r, d = nh * nh * (a * a - 1.) + 1.; return a * a / (PI * d * d); }
void main() {
  int m = int(I.x); vec3 V = normalize(eye - P), n = facing(N), c; float dist = length(eye - P);
#ifdef MIRROR
  c = n; material(m, n, V); color = vec4(min(reflection(P + c * 4e-3, reflect(-V, n)), 40.), I.x); return;
#else
  if (m == 12) {
    vec3 s = seaNormal(P.xz, dist), R = reflect(-V, s); R.y = abs(R.y); float f = .02 + .98 * pow(1. - max(dot(V, s), 0.), 5.); vec3 H = normalize(V + sunDir); float spread = mix(900., 60., smoothstep(20., 900., dist));
    vec3 far = mix(vec3(.3, .6, 1.02), vec3(1.5, 1.2, .95), pow(1. - R.y, 7.)); c = mix(vec3(.004, .09, .15) + vec3(.0, .16, .17) * pow(max(s.z * .5 + .5, 0.), 3.), far, sat(f * 1.05)) * .8 + sunCol * spread * .03 * pow(max(dot(s, H), 0.), spread);
#ifdef CLAY
    c = vec3(.75) * (.5 + 1.1 * max(dot(s, normalize(vec3(.3, .5, .8))), 0.));
#endif
    c = mix(c, vec3(1.75, 1.35, 1.05), 1. - exp(-dist * .00032));
  } else if (m == 13) { // headland, seen against the light through miles of air
    vec2 q = P.xy * .014; float g = fbm(q * 3.); c = mix(vec3(.13, .13, .1), vec3(.06, .09, .05), g) * (1. + 1.4 * max(dot(n, normalize(vec3(-.3, .6, .7))), 0.));
#ifdef CLAY
    c = vec3(.7) * (.5 + .9 * max(dot(n, normalize(vec3(.3, .5, .8))), 0.));
#endif
    c = mix(c, mix(vec3(1.95, 1.5, 1.2), vec3(.95, .98, 1.18), smoothstep(-16., 90., P.y)), 1. - exp(-dist * mix(.00135, .0009, smoothstep(-16., 90., P.y))));
  } else {
    vec3 g = n;
#ifndef CLAY
    if (m == 3 || m == 4) { c = teaGlass(P, -V); } else {
#endif
    Mat o = material(m, n, V); vec3 s = m == 0 ? tableSun(P, g) : vec3(sunlight(P, g)); float nl = dot(n, sunDir); vec3 E = m == 14 ? vec3(.42, .36, .34) : I.z >= 2. ? vec3(1.25, 1.1, 1.05) : texture(lightmap, L).rgb;
    vec3 direct = sunCol * s * (max(nl, 0.) * (1. - .5 * o.through) + o.through * max(-nl, 0.) * .9);
    if (o.through > 0. && nl < 0.) direct = sunCol * o.through * -nl * (m == 8 || m == 9 ? pow(o.base, vec3(-.08)) : vec3(1)) * sunlight(P - g * .03, -g * .5);
    c = o.base * (E + direct);
#ifndef CLAY
    vec3 H = normalize(V + sunDir); float f0 = o.spec, nv = max(dot(n, V), 0.), F = f0 + (1. - f0) * pow(1. - nv, 5.);
    c += sunCol * s * max(nl, 0.) * min(ggx(max(dot(n, H), 0.), max(o.rough, .09)) * (f0 + .2 * F), 24.);
    if (o.gloss > 0.) { vec3 R = reflect(-V, n); vec3 r = m == 2 ? reflection(P + g * 4e-3, R) : o.gloss > .7 ? mirrored(R) : mix(sky(R), E, .4); if (m == 0) F *= .62; c = c * (1. - F * o.gloss) + min(r, 9.) * F * o.gloss; }
    }
#endif
  }
#ifdef CLAY
  color = vec4(tonemap(c), 1);
#else
  c += sunCol * .0005 * shaft(eye, -V, dist); // haze in the sunbeam
  c = min(c, 40.); color = vec4(c / (1. + max(c.r, max(c.g, c.b))), ids > 0. ? I.x : clamp((1. / focus.x - 1. / dist) * focus.y, -1., 1.)); // squeezed so that antialiasing averages what the eye will see
#endif
#endif
}`;

export const SKY_FS = (clay) => COMMON + SKY + `in vec2 uv; uniform mat4 invVP; uniform vec3 eye; uniform float time, ids; uniform vec2 focus; out vec4 color;
void main() { vec4 q = invVP * vec4(uv * 2. - 1., 1, 1); vec3 d = normalize(q.xyz / q.w - eye), c = sky(d);
  vec2 p = d.xz / (abs(d.y) + .16); float f = fbm(p * vec2(.7, 1.9) + time * .008), k = smoothstep(.42, .85, f) * smoothstep(.02, .2, d.y); c = mix(c, vec3(2.3, 1.95, 1.65), k * .6);
  ${clay ? 'c = vec3(dot(c, vec3(.3, .5, .2))) * vec3(.62, .61, .59); color = vec4(tonemap(c), 1);' : 'c += sunCol * .0005 * shaft(eye, d, 50.); color = vec4(c / (1. + max(c.r, max(c.g, c.b))), ids > 0. ? 16. : clamp(focus.y / focus.x, -1., 1.));'} }`;

// Steam: smoke rising from the tea, lit from behind. A sheet that always faces the viewer, filled with noise that is stretched and folded as it climbs.
export const STEAM_VS = `precision highp float; uniform mat4 VP; uniform vec3 eye; uniform vec2 gust; out vec2 q; out vec3 P;
void main() { vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1); q = vec2(c.x * 2. - 1., c.y); vec3 o = vec3(1., .72, .95), s = normalize(cross(vec3(0, 1, 0), eye - o)); P = o + s * q.x * (.3 + .75 * q.y) + vec3(gust.y * 2.6 * q.y * q.y, q.y * 2.3 * (1. - .4 * gust.y), 0); gl_Position = VP * vec4(P, 1); }`;
export const STEAM_FS = COMMON + SKY + `in vec2 q; in vec3 P; uniform float time; out vec4 color;
void main() { float y = q.y, x = q.x * (.3 + .75 * y) / .4; vec2 p = vec2(x, y * 2.6 - time * .42); vec2 w = vec2(fbm(p * vec2(1.1, .9) + 3.), fbm(p * vec2(1.1, .9) + vec2(9., time * .13))) - .47; p += w * (1.1 + 2.2 * y); x += w.x * 2.4 * y;
  float a = fbm(p * vec2(2.6, 1.05) + vec2(0, -time * .2)), wisp = smoothstep(.12, .0, abs(a - .47)) * .75 + smoothstep(.5, .8, a) * .5; float body = exp(-x * x * (3.4 - 2.4 * y)) * smoothstep(.0, .12, y) * pow(1. - y, 1.35);
  float d = wisp * body * 1.7; float lit = shaft(P, vec3(0, 0, -1), .2) * 5.; vec3 c = sunCol * (.12 + .3 * sat(lit)) + vec3(.4, .38, .36); float al = sat(d * .34); color = vec4(tonemap(c) * al, al); }`;
// Dust in the sunbeam
export const MOTE_VS = `precision highp float; uniform mat4 VP; uniform float time, px; uniform vec2 gust; uniform vec3 eye; out float g; out vec3 P; float h(float n) { return fract(sin(n * 78.233) * 43758.5453); }
void main() { float i = float(gl_VertexID); vec3 r = vec3(h(i), h(i + 500.), h(i + 900.)); P = vec3(-6. + 12. * fract(r.x + time * .004 * (.5 + r.y) + .02 * sin(time * .3 + 20. * r.z)), 5. * fract(r.y - time * .006 * (.4 + r.x) + .01 * sin(time * .4 + 30. * r.x)), -2.5 + 10.5 * fract(r.z + time * .003));
  gl_Position = VP * vec4(P, 1); float d = length(eye - P), c = abs(1. / 9.4 - 1. / d) * 120.; c = min(c, 6.); gl_PointSize = (1.7 + c * 1.5) * px; g = (.4 + r.x) * (.55 + .45 * sin(time * (1. + 3. * r.y) + 40. * r.z)) / (1. + c * c * .8); }`;
export const MOTE_FS = COMMON + SKY + `in float g; in vec3 P; uniform vec3 eye; out vec4 color; void main() { float r = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., .7, r) * g * sat(shaft(P, vec3(0, 0, -1), .1) * 10.); color = vec4(vec3(1, .86, .66) * a * .55, 0); }`;

// Layer 1 also shows the light itself: real paths of sunlight through the arch, each running from surface to surface
export const RAY_VS = `precision highp float; layout(location = 0) in vec4 a; layout(location = 1) in vec4 b; uniform mat4 VP; uniform float time; out float t; out vec3 tint; flat out float seed;
void main() { gl_Position = VP * vec4(a.xyz, 1); t = a.w; tint = b.rgb; seed = b.w; }`;
export const RAY_FS = `precision highp float; in float t; in vec3 tint; flat in float seed; uniform float time; out vec4 color;
void main() { float h = mod(time * 3.4 + seed * 60., 60.) - t; float a = h > 0. ? exp(-h * 1.15) : exp(h * 30.); color = vec4(tint * a, 0); }`;

// Layer 2: the direction every surface faces, written as a colour
export const NORMAL_FS = COMMON + SURFACE + `
void main() { vec3 n = I.x == 12. ? seaNormal(P.xz, length(eye - P)) : facing(N); vec3 c = n * .5 + .5; color = vec4(pow(c, vec3(.86)) * .82, 1); }`;

// The normals themselves, standing on the surface like the pile of velvet, brushed by the wind
export const PILE_VS = POINT_WORLD + `out vec3 tint;
void main() { vec3 n = c.xyz, p = place(a, b, n); bool inside = a.w < 12. || a.w > 13.; float tip = float(gl_VertexID & 1), w = .5 + .5 * sin(p.x * 1.7 + p.y * 1.1 - time * 1.5 + 1.5 * sin(p.z * 1.3 + time * .6)); if (dot(n, eye - p) < 0.) n = -n;
  float len = (a.w == 0. || a.w == 1. ? .12 : a.w == 8. ? .05 : .085) * (.35 + .9 * w * w + windAt(p.x)); vec3 lean = vec3(windAt(p.x) * 2.2 + .25 * sin(time * 1.3 + p.y * 3.), 0, .2 * cos(time + p.x * 2.)); p += normalize(n + lean * .5) * len * tip + n * .002; gl_Position = VP * vec4(p, 1); if (!inside) gl_Position = vec4(0, 0, 9, 1); tint = pow(n * .5 + .5, vec3(.86)) * (.62 + .75 * tip); }`;
export const PILE_FS = `precision highp float; in vec3 tint; out vec4 color; void main() { color = vec4(tint, 1); }`;

// Layer 3: the triangles
export const WIRE_FS = COMMON + SURFACE + `uniform float px; uniform vec2 gust;
void main() { float wave = sat(1. - abs(P.x + P.y * .35 - mod(time * 1.9, 26.) + 11.) / 1.5), gap = dist2(P) < 900. ? max(wave * wave * .15, .15 * smoothstep(0., .35, gust.x - (P.x + 5.) * .13) * exp(-max(0., gust.x - (P.x + 5.) * .13 - .5) * 1.4)) : 0.; vec3 b3 = bary - gap; if (min(b3.x, min(b3.y, b3.z)) < 0.) discard; vec3 d = fwidth(bary), a = b3 / max(d, 1e-6); float e = min(a.x, min(a.y, a.z)) / px, size = 1. / max(d.x, max(d.y, d.z)) / px, dist = length(eye - P);
  float line = (1. - smoothstep(.35, 1.15, e)) * mix(.3, 1., smoothstep(2., 11., size)); vec3 n = facing(N); float near = exp(-dist * .045);
  line *= dist > 30. ? .55 : .62 + .38 * near; vec3 ground = mix(vec3(.008, .03, .27), vec3(.05, .25, .95), pow(.5 + .5 * dot(n, normalize(vec3(-.6, .6, .5))), 1.6));
  color = vec4(mix(ground, vec3(.93, .97, 1.), line) + wave * wave * vec3(.25, .5, .35) * (.4 + line), max(line, .16)); }`.replace('void main() { float wave', 'float dist2(vec3 p) { p -= eye; return dot(p, p); }\nvoid main() { float wave');

// Layer 4: the vertices
export const POINT_VS = POINT_WORLD + `uniform vec3 albedos[16]; uniform float px; out vec4 tint;
void main() {
  vec3 n = c.xyz, p = place(a, b, n); float d = length(eye - p), id = float(gl_VertexID); bool far = a.w == 12. || a.w == 13.;
  // Nothing holds a point in place but its number: they hum around it, and the wind takes them a little way
  vec3 r = vec3(h1(id), h1(id + .37), h1(id + .71)) - .5, q = p; if (!far) { p += .012 * sin(time * (1.5 + 2. * r.yzx) + 40. * r); float pass = exp(-pow((p.x + 7. - gust.x * 6.) * .45, 2.)) * step(gust.x, 6.) * (1. - step(6.99, gust.x)); p += pass * (vec3(.42, .16, .12) * (r + .5) + .1 * sin(p.yzx * 3. + time * 3.)); }
  gl_Position = VP * vec4(p, 1); float s = far ? 1.9 : clamp(30. / d, 1.8, 5.5) * (.75 + .5 * h1(id + .9)); gl_PointSize = s * px + 1.;
  vec3 k = pow(albedos[int(a.w)], vec3(.45)); if (a.w == 2.) k = vec3(.25, .5, 1.); if (a.w == 3. || a.w == 4.) k = vec3(1., .75, .42); if (far) k = vec3(.35, .6, .8);
  float rush = min(1., length(p - q) * 2.); tint = vec4(mix(k, vec3(1., .8, .6), rush), (far ? .75 : a.w == 1. ? .6 : 1.) * clamp(12. / d, .6, 1.));
}`;
export const POINT_FS = `precision highp float; in vec4 tint; out vec4 color; void main() { float r = length(gl_PointCoord - .5) * 2.; float a = tint.a * smoothstep(1., .55, r); color = vec4(tint.rgb * a, a); }`;

// Layer 5: the functions. Each surface is written over with the equation that generates it.
export const MATH = `uniform sampler2D equations; uniform float widths[28]; uniform float px;
float box; // how close the last equations were, so that the engraving can make way for them
float eqn(vec2 p, vec2 dx, vec2 dy, vec2 at, float wide, int id) { // sets one equation, centred, to a given width
  float h = wide / widths[id]; vec2 t = (p - at) / h; float W = widths[id] * .5; box = max(box, smoothstep(W + .3, W - .05, abs(t.x)) * smoothstep(.62, .3, abs(t.y)));
  if (abs(t.x) > W || abs(t.y) > .5) return 0.; vec2 s = vec2(16, -28) * h; return textureGrad(equations, vec2((t.x + W) / 16., (float(id) + .5 - t.y) / 28.), dx / s, dy / s).r; }
const vec3 PAPER = vec3(.945, .91, .835), INK = vec3(.085, .08, .12);
`;
export const MATH_FS = COMMON + SKY + SURFACE + LIGHT + MATH + `
#define EQ(at, wide, id) ink = max(ink, eqn(w, dx, dy, at, wide, id))
void main() {
  int m = int(I.x); vec3 n = facing(N), D = P - eye, V = normalize(-D); float ink = 0.; box = 0.; vec2 w = P.xy;
  if (m == 2) { vec2 q = P.xz - vec2(-1.05, .25); w = vec2(atan(q.x, q.y) * 1.04, P.y); } else if (m == 7) { vec2 q = P.xz - vec2(2.75, -.75); w = vec2(atan(q.x, q.y) * .7, P.y); } else if (m == 3) { vec2 q = P.xz - vec2(1., .95); w = vec2(atan(q.x, q.y) * .42, P.y); }
  else if (m == 0) w = vec2(P.x, -P.z * .55); else if (m == 12 || m == 13) w = D.xy / -D.z * 10.; else if (m == 11) w = eye.xy + D.xy * (-2.3 - eye.z) / D.z;
  vec2 arch = P.xy - vec2(.95, 1.75); bool bow = m == 1 && abs(P.z + 2.9) < .02; if (bow && length(arch) < 3.42 && arch.y > 0.) w = vec2((1.5707963 - atan(arch.y, arch.x)) * 3.1, length(arch));
  vec2 dx = dFdx(w), dy = dFdy(w);
  if (m == 2) { if (length(P.xz - vec2(-1.05, .25)) < 1.06 && I.y == 0. && P.y < 1.2) { EQ(vec2(.12, .87), 1.75, 0); EQ(vec2(.12, .47), 1.5, 1); } }
  else if (m == 7) { EQ(vec2(-.18, 1.12), .98, 2); EQ(vec2(-.18, .84), .5, 4); EQ(vec2(-.18, .56), 1.05, 3); }
  else if (m == 3 && UV.z > 0.) { if (P.z > .95) { EQ(vec2(-.02, .72), .62, 25); EQ(vec2(-.02, .54), .44, 26); EQ(vec2(-.02, .32), .66, 24); } }
  else if (m == 5) { if (P.z > 1.1 && P.x < -2.45) { EQ(vec2(-2.92, .66), .58, 5); EQ(vec2(-2.92, .53), .52, 21); EQ(vec2(-2.95, .39), .46, 6); EQ(vec2(-2.93, .26), .62, 22); } }
  else if (m == 6) { EQ(vec2(-1.99, .5), .48, 20); EQ(vec2(-1.98, .36), .48, 19); }
  else if (m == 11) { EQ(vec2(-3.88, 3.94), 2.1, 7); EQ(vec2(-3.88, 3.38), 1.85, 8); EQ(vec2(-3.88, 2.82), 1.95, 9); EQ(vec2(-3.88, 2.26), 2.05, 17); }
  else if (bow) { if (length(arch) < 3.42 && arch.y > 0.) EQ(vec2(-2.35, 3.08), 2.5, 14); else { EQ(vec2(5., 1.45), 1.8, 15); EQ(vec2(5., .85), 1.75, 16); } }
  else if (m == 12) { EQ(vec2(.35, -.98), 2.5, 10); EQ(vec2(1., -1.5), 1.1, 11); }
  else if (m == 13) { EQ(vec2(-.2, .33), 1.15, 18); EQ(vec2(-.2, .1), 1.75, 23); }
  // The bract equations hang in the plane of the flowers, across petals and the wall behind them alike
  if (m == 1 || m >= 8 && m <= 10 || m == 14) { w = eye.xy + D.xy * (-.3 - eye.z) / D.z; dx = dFdx(w); dy = dFdy(w); EQ(vec2(3.68, 3.4), 1.8, 13); EQ(vec2(3.68, 3.13), 1., 12); }
  float lum = m == 12 ? .45 + .55 * seaNormal(P.xz, length(D)).z * 6. : m == 13 ? .9 : dot(texture(lightmap, L).rgb + sunCol * .5 * sunlight(P, n) * max(dot(n, sunDir), 0.), vec3(.33)), dark = 1. - sat(lum * .6);
  // Engraving: curves of constant v, swelling in the shade
  float c = m == 12 ? log(-P.z) * 26. : m == 13 ? UV.y * 26. : bow ? (I.y == 7. ? P.x * 5. : pow(UV.y, 1.5) * 60.) : m == 11 ? UV.x * 92. : m == 8 || m == 9 ? UV.y * 7. : m == 5 || m == 6 ? UV.y * 24. : m == 2 ? UV.y * (I.y == 0. ? 9. : 6.) : m == 0 ? P.z * 13. : m == 1 ? UV.y * 9. : UV.y * UV.w * 15.;
  c -= time * (m == 12 ? 0. : .22); float fw = fwidth(c), wide = mix(.05, .62, dark), line = 1. - smoothstep(wide * .5 - fw * .6, wide * .5 + fw * .6, abs(fract(c) - .5)); line = mix(line, wide, smoothstep(.35, .8, fw));
  float rim = m == 12 || m == 0 ? 0. : smoothstep(.32, .1, abs(dot(n, V)));
  vec3 tone = m == 2 ? vec3(.03, .1, .56) : m == 8 ? vec3(.72, .02, .3) : m == 5 || m == 6 ? vec3(.62, .34, .0) : m == 9 ? vec3(.07, .3, .09) : m == 7 ? vec3(.58, .2, .07) : m == 12 ? vec3(.03, .25, .4) : m == 13 ? vec3(.2, .28, .48) : INK;
  float quiet = m < 2 || m == 11 || m >= 12 && m < 14 ? .42 : .62; if (w.x > 2.7 && w.y > 2.95 && w.y < 3.6 && (m == 1 || m >= 8 && m <= 10 || m == 14)) { tone = mix(tone, vec3(.6, .01, .25), box); rim *= 1. - box; } vec3 col = mix(PAPER, tone, sat(line * quiet * (1. - box * .92))); col = mix(col, tone, rim * .7); col = mix(col, tone * .72, sat(ink * 1.35)); color = vec4(col, .95); }`;
export const MATH_SKY_FS = COMMON + MATH + `in vec2 uv; uniform mat4 invVP; uniform vec3 eye; out vec4 color; void main() { vec4 q = invVP * vec4(uv * 2. - 1., 1, 1); vec3 d = q.xyz / q.w - eye; vec2 w = d.xy / -d.z * 10.; box = 0.; float s = d.y / length(d) * 60., f = fwidth(s), a = (1. - smoothstep(.06, .06 + f * 1.4, abs(fract(s) - .5))) * .35; color = vec4(mix(PAPER, vec3(.2, .28, .48), a), .95); }`;

// Layer 6: the text. Every object is spelled out by the lines that draw it.
export const CODE_FS = COMMON + `in vec2 uv; uniform sampler2D world, ids, glyphs, source; uniform vec2 res; uniform float px, time, starts[17], lengths[17]; out vec4 color;
void main() {
  vec2 cell = vec2(6., 11.) * px, p = vec2(uv.x, 1. - uv.y) * res, i = floor(p / cell), f = p / cell - i; float columns = ceil(res.x / cell.x);
  vec2 c = (i + .5) * cell / res; c.y = 1. - c.y; int m = int(texelFetch(ids, ivec2(c * vec2(textureSize(ids, 0))), 0).a + .5);
  float n = mod(i.y * 151. + i.x + floor(time * 7.), lengths[m]) + starts[m]; float ch = floor(texelFetch(source, ivec2(int(n) & 1023, int(n) >> 10), 0).r * 255. + .5) - 32.;
  vec2 g = (vec2(mod(ch, 16.), floor(ch / 16.)) + f) / vec2(16, 6); float a = textureGrad(glyphs, g, dFdx(p) / cell / vec2(16, 6), dFdy(p) / cell / vec2(16, 6)).r;
  vec3 w = textureLod(world, c, log2(cell.x * .45)).rgb, full = texture(world, uv).rgb; float l = dot(w, vec3(.3, .59, .11)); vec3 hue = w / max(max(w.r, w.g), max(w.b, .1));
  bool thing = m >= 2 && m <= 10 || m == 14; float k = smoothstep(.05, .85, l);
  vec3 ink = thing ? mix(pow(hue, vec3(1.5)), vec3(1), .1 + .35 * k * k) * (.8 + .8 * k) : m == 12 || m == 13 || m == 16 ? mix(hue, vec3(.2, .55, 1.), .6) * (.1 + .75 * l * l) : mix(hue, vec3(.6, .5, .55), .5) * (.03 + .32 * l * l * l);
  vec3 ground = thing ? full * full * .3 : vec3(.004, .007, .018); color = vec4(ground + ink * a, 1);
}`;

const RIPPLE = `uniform vec2 from; float ripple(vec2 uv) { vec2 q = (uv - from) * vec2(aspect, 1); float a = atan(q.y, q.x), r = length(q); return r * (1. + .03 * sin(a * 5. + 1.) + .015 * sin(a * 11.)); }`;
// Fills everything on one side of a line at the very front of the depth buffer, so hidden parts of a layer are never shaded
export const MASK_VS = `precision highp float; uniform vec3 line; uniform float aspect, side; void main() { vec2 d = line.xy, t = vec2(-d.y, d.x), p = d * (line.z + side * 20. * float(gl_VertexID >> 1)) + t * (float(gl_VertexID & 1) * 40. - 20.); gl_Position = vec4(p.x / aspect, p.y, -1, 1); }`;
export const NEAR_VS = `precision highp float; out vec2 uv; void main() { uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(uv * 2. - 1., -1, 1); }`;
export const DISC_FS = `precision highp float; in vec2 uv; uniform vec2 radii; uniform float aspect; ${RIPPLE} void main() { float r = ripple(uv); if (r > radii.x && r < radii.y) discard; }`;
export const FAR_VS = `precision highp float; out vec2 uv; void main() { uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(uv * 2. - 1., 1, 1); }`;

// The lens and the film: out-of-focus light spreads into discs, bright light bleeds, shadows keep a little grain
export const FINISH_FS = COMMON + `in vec2 uv; uniform sampler2D hdr; uniform vec2 res; uniform float taps, time; out vec4 color;
vec3 open(vec3 c) { return c / max(1. - max(c.r, max(c.g, c.b)), .018); }
vec3 soft(float l) { vec2 e = exp2(l) / res * .75; return (open(textureLod(hdr, uv + e, l).rgb) + open(textureLod(hdr, uv - e, l).rgb) + open(textureLod(hdr, uv + vec2(e.x, -e.y), l).rgb) + open(textureLod(hdr, uv + vec2(-e.x, e.y), l).rgb)) * .25; }
void main() {
  vec4 m = texture(hdr, uv); vec3 c = open(m.rgb); float w = 1., R = res.y / 900. * 13., mine = abs(m.a) * R;
  vec2 far = 34. / res; float busy = abs(m.a) + abs(textureLod(hdr, uv, 4.).a) + abs(textureLod(hdr, uv + far, 4.).a) + abs(textureLod(hdr, uv - far, 4.).a) + abs(textureLod(hdr, uv + vec2(far.x, -far.y), 4.).a) + abs(textureLod(hdr, uv + vec2(-far.x, far.y), 4.).a);
  if (taps > 0. && busy > .3) { float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) * .0;
    for (float i = 0.; i < taps; i++) { float r = sqrt((i + .5) / taps) * R, t = i * 2.399963 + turn; vec4 s = textureLod(hdr, uv + vec2(cos(t), sin(t)) * r / res, .9); float reach = abs(s.a) * R; if (s.a > m.a) reach = min(reach, mine * 1.6); float k = smoothstep(r - 1., r + 1. + .35 * reach, reach + .35 * reach); c += k > 0. ? open(s.rgb) * k : vec3(0); w += k; } }
  c /= w; vec3 b1 = soft(3.), b2 = soft(5.), b3 = soft(7.); c = mix(c, (b1 + b2 * 1.3 + b3 * 1.6) / 3.9, .028) ; vec2 q = uv - .5; q.x *= res.x / res.y * .75; c *= 1. / pow(1. + dot(q, q) * .42, 2.);
  c = tonemap(c); float g = hash(gl_FragCoord.xy + fract(time * 7.13) * 400.) + hash(gl_FragCoord.xy * 1.7 + 31. + fract(time * 5.7) * 300.) - 1.; float l = dot(c, vec3(.3, .59, .11)); color = vec4(c + g * .03 * (1. - l) * smoothstep(-.1, .3, l), 1); }`;

// --- the sheets ---
export const SHEET_VS = `precision highp float; layout(location = 0) in vec3 position; layout(location = 1) in vec3 normal; layout(location = 2) in vec2 rest; layout(location = 3) in float bend;
uniform float aspect, lift, side; out vec3 P, N; out vec2 R; out float B;
void main() { P = position + normal * side * lift; N = normal; R = rest; B = bend; float w = (3.4 - P.z) / 3.4; gl_Position = vec4(P.x / aspect, P.y, -P.z * .2 * w, w); }`;
export const SHEET_FS = COMMON + `in vec3 P, N; in vec2 R; in float B; uniform sampler2D picture, print, shade; uniform vec2 axis; uniform float ratio; uniform vec3 set; /* print: length of a line, and where it starts */ uniform float kind, side, aspect, time, top; uniform vec2 res; out vec4 color;
vec3 rainbow(float t) { return .5 + .5 * cos(6.2831853 * (t + vec3(0, .33, .67))); }
void main() {
  vec3 n = normalize(N), V = normalize(vec3(0, 0, 3.4) - P), S = normalize(vec3(-.45, .6, .72)); bool front = gl_FrontFacing; float flatness = smoothstep(.014, .04, P.z);
  vec4 pic = texture(picture, R); vec3 f = front ? n : -n; float nl = dot(f, S), base = dot(vec3(0, 0, 1), S), nh = max(dot(f, normalize(S + V)), 0.);
  int k = int(kind); float gloss = k == 0 ? (front ? .1 : .26) : k == 1 ? .04 : k == 2 ? .8 : k == 3 ? .35 : k == 4 ? .25 : k == 5 ? .08 : .3, rough = k == 2 ? 180. : k == 0 ? 90. : 30.;
  float body = mix(1., front ? clamp(.5 + .5 * nl / base, .34, 1.08) : clamp(.7 + .36 * nl / base, .5, 1.06), flatness), spec = pow(nh, rough) * gloss * flatness, grain = hash(floor(R * res * .5)); vec3 c; float a = 1.;
  vec2 sh = vec2(P.x / aspect, P.y) * .5 + .5; vec2 fall = texture(shade, sh).rg; float shadow = 1. - (top > 0. ? fall.g : fall.r) * (1. - smoothstep(.0, .07, P.z));
  if (front) { c = pic.rgb * body; a = mix(1., pic.a, flatness);
    if (k == 2) c = mix(c, c * (.6 + .8 * rainbow(dot(f, V) * 1.6 + R.x)), .5 * flatness);
    if (k == 1) { vec2 q = R * vec2(aspect, 1) * 16., g = floor(q), z = q - g; float d1 = 9., d2 = 9.; for (int i = 0; i < 9; i++) { vec2 o = vec2(i % 3 - 1, i / 3 - 1); float d = length(o + vec2(hash(g + o), hash(g + o + 7.)) - z); if (d < d1) { d2 = d1; d1 = d; } else d2 = min(d2, d); } c *= 1. - .75 * smoothstep(.05, .0, d2 - d1) * smoothstep(.04, .2, B); }
  } else { vec2 m = (R * 2. - 1.) * vec2(aspect, 1), q = vec2(dot(m, axis), dot(m, vec2(axis.y, -axis.x))) / .15; q.y += set.z; float row = floor(q.y);
    vec2 mid = vec2(axis.y, -axis.x) * (row + .5 - set.z) * .15, h0 = (-vec2(aspect, 1) - mid) / axis, h1 = (vec2(aspect, 1) - mid) / axis; float t0 = max(min(h0.x, h1.x), abs(axis.y) < 1e-4 ? -9. : min(h0.y, h1.y)), t1 = min(max(h0.x, h1.x), abs(axis.y) < 1e-4 ? 9. : max(h0.y, h1.y)); // every line is centred on its own stretch of sheet
    q = vec2(mod(q.x + set.y - (t0 + t1) / .3, set.x) / ratio, q.y - row); float ink = q.x > 1. ? 0. : textureGrad(print, q, dFdx(m) / .15 / vec2(ratio, 1), dFdy(m) / .15 / vec2(ratio, 1)).r;
    vec3 paper = k == 0 ? vec3(.94, .925, .89) : k == 1 ? vec3(.8, .74, .67) : k == 2 ? vec3(.8, .82, .86) : k == 3 ? vec3(.1, .22, .85) : k == 4 ? vec3(.045, .05, .07) : k == 5 ? vec3(.93, .885, .79) : vec3(.95, .32, .12);
    vec3 letters = k == 0 ? vec3(.8, .22, .1) : k == 1 ? vec3(.42, .32, .25) : k == 2 ? vec3(.15) : k == 3 ? vec3(.92, .96, 1.) : k == 4 ? vec3(.85, .88, .95) : k == 5 ? vec3(.2, .18, .25) : vec3(.08, .03, .02);
    if (k == 2) paper = mix(paper, .35 + .75 * rainbow(dot(f, V) * 1.3 + f.x * .8 + R.y * .4), .72); if (k == 1) paper *= .86 + .28 * fbm(R * vec2(aspect, 1) * 26.); if (k == 5) paper = mix(paper, pic.rgb, .3);
    c = mix(paper * (.97 + .05 * grain), letters, ink * (k == 2 ? .98 : .88)) * body; if (k == 3) a = max(max(pic.a, ink), .93); if (k == 4) a = .95; }
  if (!front && k != 4) c *= mix(vec3(1), vec3(1.03, .995, .94), flatness); c = c * shadow + spec * (k == 2 ? rainbow(nh * 3.) + .4 : vec3(1, .97, .92)); color = vec4(c * a, a);
}`;
export const EDGE_FS = `precision highp float; in vec3 P, N; in vec2 R; in float B; uniform vec4 edge; out vec4 color; void main() { if (P.z < .004) discard; color = vec4(edge.rgb * (.75 + .25 * abs(N.z)), 1) * edge.a; }`;
export const CAST_VS = SHEET_VS.replace('gl_Position = vec4(P.x / aspect, P.y, -P.z * .2 * w, w);', 'P.xy += P.z * vec2(.3, -.42); gl_Position = vec4(P.x / aspect, P.y, 0, 1);');
export const CAST_FS = `precision highp float; in vec3 P, N; in vec2 R; in float B; uniform sampler2D picture; uniform float see; out vec4 color; void main() { if (P.z < .006) discard; float a = mix(1., texture(picture, R).a, see); color = vec4(a, P.z * a, gl_FrontFacing ? 0. : a, 1); }`;
export const BLUR_FS = `precision highp float; in vec2 uv; uniform sampler2D src; uniform vec2 dir; uniform float gather; out vec4 color;
void main() { vec4 s = vec4(0); float w = 0.; for (float i = -6.; i <= 6.; i++) { float g = exp(-i * i / 14.); s += texture(src, uv + dir * i) * g; w += g; } s /= w; color = s; }`;
export const SHADE_FS = `precision highp float; in vec2 uv; uniform sampler2D tight, wide; out vec4 color;
void main() { vec3 a = texture(tight, uv).rgb, b = texture(wide, uv).rgb; float h = b.r > .001 ? b.g / b.r : 0., k = smoothstep(.02, .45, h); float s = mix(a.r * .62, b.r * .5, k); color = vec4(clamp(s, 0., .8), clamp(mix(a.b * .62, b.b * .5, k), 0., .8), 0, 1); }`;
export const MULTIPLY_FS = `precision highp float; in vec2 uv; uniform sampler2D shade; out vec4 color; void main() { float s = texture(shade, uv).r; color = vec4(vec3(0.02, .015, .05) * s, s); }`;
export const COPY_FS = `precision highp float; in vec2 uv; uniform sampler2D src; uniform float level; out vec4 color; void main() { color = vec4(texture(src, uv).rgb * level, 1); }`;
// Coming back: one layer inside its ring, with a bright lip at the outer edge
export const RING_FS = COMMON + `uniform float aspect;` + RIPPLE + `in vec2 uv; uniform sampler2D src; uniform vec2 radii; uniform float gap; out vec4 color;
void main() { float r = ripple(uv); if (r > radii.y + gap || r < radii.x) discard; float o = radii.y - r; if (o < 0.) { color = vec4(0, 0, 0, exp(o * 30.) * .6); return; }
  float lip = exp(-o * 170.), in_ = 1. - .55 * exp(-(r - radii.x) * 26.) * step(.001, radii.x); color = vec4(mix(texture(src, uv).rgb * in_, vec3(1, .985, .95), lip * .95), 1); }`;
export const DUST_VS = `precision highp float; layout(location = 0) in vec4 a; layout(location = 1) in vec4 b; uniform float aspect, px, kind; out vec4 D;
void main() { if (floor(b.z) != kind) { gl_Position = vec4(0, 0, 9, 1); gl_PointSize = 1.; return; } float w = (3.4 - a.z) / 3.4; gl_Position = vec4(a.x / aspect, a.y, -.5 * w, w); gl_PointSize = b.w * px / w; D = vec4(b.xy, a.w, fract(b.z)); }`;
export const DUST_FS = `precision highp float; in vec4 D; uniform sampler2D picture, glyphs; uniform float kind; out vec4 color;
void main() { vec2 q = gl_PointCoord; vec3 c = textureLod(picture, D.xy, 2.).rgb; float a = smoothstep(1., .6, length(q - .5) * 2.);
  if (kind == 6.) { float ch = floor(D.w * 95.); a = texture(glyphs, (vec2(mod(ch, 16.), floor(ch / 16.)) + q * vec2(.9, 1)) / vec2(16, 6)).r; c = c * 1.6 + .15; } else if (kind == 4.) c = c * 2.5 + .25; else if (kind == 1.) c = c * .8 + .1;
  a *= clamp(D.z * 2., 0., 1.); color = vec4(c * a, a); }`;
