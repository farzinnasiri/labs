// Every pixel comes from the text in this file. The code layer prints it.
export const COMMON = `precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
#define PI 3.14159265
#define sat(x) clamp(x, 0., 1.)
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float hash3(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise(vec2 p) { vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y); }
float noise3(vec3 p) { vec3 i = floor(p), f = p - i; f = f * f * (3. - 2. * f); vec2 e = vec2(0, 1);
  return mix(mix(mix(hash3(i), hash3(i + e.yxx), f.x), mix(hash3(i + e.xyx), hash3(i + e.yyx), f.x), f.y), mix(mix(hash3(i + e.xxy), hash3(i + e.yxy), f.x), mix(hash3(i + e.xyy), hash3(i + 1.), f.x), f.y), f.z); }
float fbm(vec2 p) { float a = .5, s = 0.; for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; } return s; }
float fbm3(vec3 p) { float a = .5, s = 0.; for (int i = 0; i < 4; i++) { s += a * noise3(p); p = p * 2.03 + 1.7; a *= .5; } return s; }
vec3 tonemap(vec3 c) { c *= .62; c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14); return pow(sat(c), vec3(1. / 2.2)); }
`;

export const SKY = `
uniform vec3 sunDir, sunCol;
float windowMask(vec3 d) { if (d.z < .05) return 0.; float x = d.x / d.z + .95, y = d.y / d.z - .75;
  return (1. - smoothstep(.5, .54, abs(x))) * (1. - smoothstep(.62, .66, abs(y))) * smoothstep(.02, .045, abs(x)) * smoothstep(.02, .045, abs(y - .15)); }
vec3 sky(vec3 d) {
  vec3 c = mix(vec3(1.15, .88, .72), vec3(.36, .56, .98), pow(max(d.y, 0.), .42));
  if (d.y < 0.) c = mix(vec3(.95, .8, .72), vec3(.1, .27, .36), smoothstep(0., .18, -d.y));
  return mix(c, vec3(.2, .165, .14) + windowMask(d) * vec3(4.2, 3.7, 3.3), smoothstep(-.15, .35, d.z));
}
`;

export const WORLD_VS = `precision highp float; precision highp int;
layout(location = 0) in vec3 position; layout(location = 1) in vec3 normal; layout(location = 2) in vec4 uvs; layout(location = 3) in vec2 lightUV; layout(location = 4) in vec4 info;
uniform mat4 VP; uniform float time;
invariant gl_Position;
out vec3 P, N, bary; out vec4 UV; out vec2 L; flat out vec4 I;
vec3 curtain(float u, float v) {
  float loose = 1. - v, gather = 1. - .1 * sin(3.14159265 * v) - .05 * v, wind = loose * loose * (.55 + .45 * sin(.7 * time)) * .55;
  float fold = .17 * sin(44. * u + 1.1 * sin(3. * v)) + .07 * sin(83. * u + 2. + 2. * v) + .12 * loose * sin(17. * u - 1.3 * time + 3. * v);
  return vec3(-5.05 + 2.75 * u * gather + .35 * wind * u + .03 * cos(44. * u), mix(.04, 6.4, v) + .05 * wind, -2.35 + fold * (.75 + .4 * loose) + wind * (.35 + u) * sin(1.9 * loose + .9));
}
vec3 breeze(vec3 p) { float h = max(p.y - 2., 0.) + .4 * abs(p.x - 2.75);
  return p + h * vec3(.018 * sin(time * .9 + p.x) + .006 * sin(time * 2.7 + p.y * 5.), .012 * sin(time * 1.3 + p.x * 2.1), .016 * sin(time * 1.1 + p.y * 1.7)); }
void main() {
  P = position; N = normal; UV = uvs; L = lightUV; I = info;
  int k = gl_VertexID % 3; bary = vec3(k == 0, k == 1, k == 2);
  if (info.y == 3.) { float e = .002; P = curtain(uvs.x, uvs.y); N = normalize(cross(curtain(uvs.x + e, uvs.y) - P, curtain(uvs.x, uvs.y + e) - P)); }
  else if (info.z > 0.) P = breeze(P);
  gl_Position = VP * vec4(P, 1);
}`;

const SURFACE = `
in vec3 P, N, bary; in vec4 UV; in vec2 L; flat in vec4 I;
uniform vec3 eye; uniform float time;
out vec4 color;
vec3 facing(vec3 n) { vec3 g = cross(dFdx(P), dFdy(P)); if (dot(g, eye - P) < 0.) g = -g; return normalize(dot(n, g) < 0. ? -n : n); }
vec3 seaNormal(vec2 x, float dist) { vec2 g = vec2(0); float a = 1., f = .11; vec2 d = vec2(.8, .6);
  for (int i = 0; i < 9; i++) { float fade = 1. - smoothstep(.25, 1., f * dist * .0035 * 2.); g += d * a * cos(dot(d, x) * f + time * sqrt(f * 9.8) * .55 + float(i) * 1.7) * fade; d = mat2(.32, .947, -.947, .32) * d; f *= 1.63; a *= .86; }
  return normalize(vec3(-g.x * .05, 1, -g.y * .05)); }
`;

const LIGHT = `
uniform sampler2D lightmap; uniform sampler2DShadow shadowMap; uniform mat4 sunVP; uniform float shadowTaps;
float sunlight(vec3 p, vec3 n) {
  vec4 s = sunVP * vec4(p + n * .012, 1); vec3 q = s.xyz * .5 + .5; if (any(greaterThan(abs(q - .5), vec3(.5)))) return 1.;
  float a = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), r = 0.;
  for (float i = 0.; i < shadowTaps; i++) { float t = a + i * 2.399963, d = sqrt((i + .5) / shadowTaps); r += texture(shadowMap, vec3(q.xy + vec2(cos(t), sin(t)) * d * .0019, q.z - .0007)); }
  return r / shadowTaps;
}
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
  return albedos[int(v.w)] * (texture(lightmap, lm).rgb + sunCol * max(dot(n, sunDir), 0.) * texture(shadowMap, vec3(s.xy, s.z - .001)));
}
`;

// Layer 0 (the world) and layer 1 (the same light on bare plaster)
export const LIT_FS = (clay) => COMMON + SKY + SURFACE + LIGHT + (clay ? '#define CLAY\n' : TRACE) + `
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
    o.base = mix(vec3(.86, .79, .71), vec3(.76, .64, .54), smoothstep(.25, .75, a * .6 + b * .5)) * (.95 + .07 * c); float e = .012; vec2 g = vec2(fbm((q + vec2(e, 0)) * 6.) - fbm(q * 6.), fbm((q + vec2(0, e)) * 6.) - fbm(q * 6.)) / e; n = normalize(n - vec3(g, 0) * .02); }
  else if (m == 2) { // cobalt glaze, thinner and paler where it breaks over edges
    float f = fbm3(P * 3.), s = noise3(P * 70.); o.base = mix(vec3(.008, .035, .3), vec3(.02, .13, .52), f); o.base = mix(o.base, vec3(.3, .45, .7), smoothstep(.83, .93, s) * .22); o.rough = .06; o.spec = .05; o.gloss = 1.; n = normalize(n + (f - .5) * .015); }
  else if (m == 3) { float band = I.y != 1. || UV.z > 3.5 ? 0. : smoothstep(.006, 0., abs(u.y - .52) - .012) + smoothstep(.004, 0., abs(u.y - .49) - .002); o.base = mix(vec3(.88, .86, .81), vec3(.03, .1, .42), sat(band)); o.rough = .1; o.spec = .045; o.gloss = .9; }
  else if (m == 4) { o.base = mix(vec3(.42, .12, .015), vec3(.62, .26, .04), u.y * u.y); o.rough = .05; o.gloss = 1.; n = normalize(vec3(.006 * sin(P.x * 40. + time * 2.), 1, .006 * sin(P.z * 37. + time * 1.7))); }
  else if (m == 5) { // lemon: oil glands in the skin, dull between them
    vec3 q = P * 52.; float g = noise3(q), e = .35, big = fbm3(P * 4.); vec3 d = vec3(noise3(q + vec3(e, 0, 0)), noise3(q + vec3(0, e, 0)), noise3(q + vec3(0, 0, e))) - g; n = normalize(n + d * .22 + (vec3(noise3(P * 9.), noise3(P * 9. + 7.), noise3(P * 9. + 13.)) - .5) * .13);
    float tip = smoothstep(.1, .0, u.y) + smoothstep(.9, 1., u.y); o.base = mix(vec3(.84, .56, .025), vec3(.88, .65, .06), big); o.base = mix(o.base, vec3(.5, .47, .07), sat(tip * .75 + smoothstep(.62, .8, big) * .2)); o.base *= .9 + .16 * g; o.base = mix(o.base, vec3(.5, .33, .07), smoothstep(.86, .9, noise3(P * 19. + 3.)) * .4); o.rough = .34 + .22 * g; o.spec = .035; o.gloss = .1; o.through = .12; }
  else if (m == 6) { float r = u.y, a = u.x * 10., s = abs(fract(a) - .5), seg = smoothstep(.47, .43, s + .01 / max(r, .05)); float cell = noise(vec2(a * 5., r * 9.));
    o.base = mix(vec3(.95, .87, .6), mix(vec3(.96, .74, .16), vec3(.98, .84, .32), cell), seg * smoothstep(.06, .12, r)); o.base = mix(o.base, vec3(.95, .9, .74), smoothstep(.84, .87, r)); o.base = mix(o.base, vec3(.93, .68, .05), smoothstep(.95, .97, r)); o.rough = .2; o.gloss = .3; o.through = .3; }
  else if (m == 7) { float a = fbm(vec2(u.x * 5., u.y * 60.)), b = fbm3(P * 5.); o.base = mix(vec3(.66, .29, .16), vec3(.8, .45, .28), a * .6 + b * .5); o.base *= .86 + .28 * fbm3(P * vec3(9., 2.5, 9.)); n = normalize(n + vec3(0, (a - .5) * .16, 0)); o.rough = .8; }
  else if (m == 8) { // bract: thin as paper, veined, paler towards the stalk
    float x = (u.x - .5) * 2., ax = abs(x), far = sat(fwidth(u.y) * 14.), h = hash(vec2(I.w, 3.)), h2 = hash(vec2(I.w, 8.)), wob = noise(u * 9. + I.w) * .12;
    float mid = smoothstep(.07, .0, ax), side = smoothstep(.16, .02, abs(fract(u.y * 6. - ax * 2.1 + wob) - .5)) * (1. - ax * .6), net = smoothstep(.12, .0, abs(noise(u * vec2(26., 30.) + I.w * 3.) - .5)); float vein = mix(sat(mid + side * .6 + net * .35), .25, far);
    o.base = mix(vec3(.56, .012, .2), vec3(.7, .035, .36), h); o.base = mix(o.base, vec3(.5, .03, .42), h2 * h2 * .7); o.base = mix(o.base, vec3(.86, .3, .42), vein * .32); o.base = mix(o.base, vec3(.78, .5, .36), smoothstep(.3, 0., u.y) * .55); o.base *= .84 + .3 * noise(u * 5. + I.w); o.base = mix(o.base, vec3(.42, .16, .1), smoothstep(.9, 1., ax) * smoothstep(.55, .9, h2) * .5);
    n = normalize(n + normalize(cross(n, vec3(.2, 1, .1))) * (vein - .3) * .22); o.rough = .75; o.spec = .025; o.through = .55; }
  else if (m == 9) { float x = abs(u.x - .5) * 2.; o.base = mix(vec3(.1, .24, .045), vec3(.2, .36, .08), hash(vec2(I.w, 1.))) * (1. + .5 * smoothstep(.08, 0., x)); o.rough = .38; o.gloss = .12; o.through = .4; }
  else if (m == 10) o.base = vec3(.3, .2, .12);
  else if (m == 11) { vec2 q = w * vec2(95., 95.); float t = .5 + .25 * sin(q.x * 6.28) * sin(q.y * 6.28); float far = sat(length(fwidth(q))); o.base = vec3(.88, .83, .75) * mix(.85 + .3 * t, 1., far) * (.93 + .12 * noise(w * vec2(120., 7.))); o.through = .62; o.rough = .9; }
  else if (m == 14) o.base = vec3(.95, .88, .55);
  return o;
}
float ggx(float nh, float r) { float a = r * r, d = nh * nh * (a * a - 1.) + 1.; return a * a / (PI * d * d); }
void main() {
  int m = int(I.x); vec3 V = normalize(eye - P), n = facing(N), c; float dist = length(eye - P);
  if (m == 12) {
    vec3 s = seaNormal(P.xz, dist), R = reflect(-V, s); R.y = abs(R.y); float f = .02 + .98 * pow(1. - max(dot(V, s), 0.), 5.);
    vec3 up = mix(vec3(1.05, .84, .72), vec3(.36, .56, .98), pow(R.y, .42)), H = normalize(V + normalize(vec3(-.32, .2, -1)));
    c = mix(vec3(.0, .19, .3), up, sat(f) * .82) + vec3(1., .8, .55) * 26. * pow(max(dot(s, H), 0.), 700.);
#ifdef CLAY
    c = vec3(.75) * (.35 + .65 * max(dot(s, sunDir), 0.)) * vec3(1.05, 1., .95);
#endif
    c = mix(c, vec3(1.02, .86, .8), 1. - exp(-dist * .00042));
  } else if (m == 13) {
    vec2 q = vec2(P.x * .011 + P.y * .004, P.y * .021); float g = fbm(q * 3.), e = .02; vec2 dg = vec2(fbm(q * 2. + vec2(e, 0)) - fbm(q * 2. - vec2(e, 0)), fbm(q * 2. + vec2(0, e)) - fbm(q * 2. - vec2(0, e))) / e; n = normalize(vec3(-dg * vec2(.5, .22) + vec2(-.2, .5), .8)); c = mix(vec3(.3, .27, .22), vec3(.19, .22, .15), smoothstep(.2, .8, g));
#ifdef CLAY
    c = vec3(.7);
#endif
    c *= .5 + 2.2 * max(dot(n, sunDir), 0.); c = mix(c, mix(vec3(.86, .78, .82), vec3(.5, .6, .9), smoothstep(-16., 50., P.y)), 1. - exp(-dist * .00075));
  } else {
    vec3 g = n; Mat o = material(m, n, V); float s = sunlight(P, g), nl = dot(n, sunDir); vec3 E = texture(lightmap, L).rgb;
    vec3 direct = sunCol * s * (max(nl, 0.) * (1. - .5 * o.through) + o.through * max(-nl, 0.) * .9);
    if (o.through > 0. && nl < 0.) direct = sunCol * o.through * -nl * .8 * sunlight(P - g * .03, -g * .5);
    c = o.base * (E + direct);
#ifndef CLAY
    vec3 H = normalize(V + sunDir); float f0 = o.spec, nv = max(dot(n, V), 0.), F = f0 + (1. - f0) * pow(1. - nv, 5.);
    c += sunCol * s * max(nl, 0.) * min(ggx(max(dot(n, H), 0.), max(o.rough, .09)) * (f0 + .2 * F), 14.);
    if (o.gloss > 0.) { vec3 R = reflect(-V, n); vec3 r = o.gloss > .7 ? reflection(P + g * 4e-3, R) : mix(sky(R), E, .4); if (m == 0) F *= .62; c = c * (1. - F * o.gloss) + min(r, 9.) * F * o.gloss; }
#endif
  }
#ifdef CLAY
  color = vec4(tonemap(c), 1);
#else
  c = min(c, 14.); color = vec4(c / (1. + max(c.r, max(c.g, c.b))), I.x); // squeezed so that antialiasing averages what the eye will see
#endif
}`;

export const SKY_FS = (clay) => COMMON + SKY + `in vec2 uv; uniform mat4 invVP; uniform vec3 eye; uniform float time; out vec4 color;
void main() { vec4 q = invVP * vec4(uv * 2. - 1., 1, 1); vec3 d = normalize(q.xyz / q.w - eye), c = mix(vec3(1.18, .84, .66), vec3(.2, .46, .98), smoothstep(-.02, .3, d.y));
  vec2 p = d.xz / (abs(d.y) + .12); float f = fbm(p * vec2(.8, 2.2) + time * .008), k = smoothstep(.47, .85, f) * smoothstep(.0, .12, d.y); c = mix(c, vec3(1.3, 1.08, .98), k * .7);
  ${clay ? 'c = vec3(dot(c, vec3(.3, .5, .2))) * vec3(1.02, 1., .97); color = vec4(tonemap(c), 1);' : 'color = vec4(c / (1. + max(c.r, max(c.g, c.b))), 16);'} }`;

// Layer 2: the direction every surface faces, written as a colour
export const NORMAL_FS = COMMON + SURFACE + `
void main() { vec3 n = I.x == 12. ? seaNormal(P.xz, length(eye - P)) : facing(N); vec3 c = n * .5 + .5; color = vec4(pow(c, vec3(.86)), 1); }`;

// Layer 3: the triangles
export const WIRE_FS = COMMON + SURFACE + `uniform float px;
void main() { vec3 d = fwidth(bary), a = bary / max(d, 1e-6); float e = min(a.x, min(a.y, a.z)) / px, size = 1. / max(d.x, max(d.y, d.z)) / px, dist = length(eye - P);
  float line = (1. - smoothstep(.35, 1.15, e)) * mix(.3, 1., smoothstep(2., 11., size)); vec3 n = facing(N); float near = exp(-dist * .045);
  line *= dist > 30. ? .55 : .62 + .38 * near; vec3 ground = mix(vec3(.008, .03, .27), vec3(.05, .25, .95), pow(.5 + .5 * dot(n, normalize(vec3(-.6, .6, .5))), 1.6));
  color = vec4(mix(ground, vec3(.93, .97, 1.), line), max(line, .16)); }`;

// Layer 4: the vertices
export const POINT_VS = WORLD_VS.replace(/layout\(location = 0\)[\s\S]*?in vec4 info;/, 'layout(location = 0) in vec4 a; layout(location = 1) in vec4 b; uniform vec3 albedos[16]; uniform float px; uniform vec3 eye; out vec4 tint;')
  .replace(/out vec3 P, N, bary;.*\n/, 'vec3 P;\n').replace(/void main\(\)[\s\S]*$/, `void main() {
  P = a.xyz; bool cloth = a.w == 11.; if (cloth) P = curtain(b.x, b.y); else if (b.z > 0.) P = breeze(P);
  gl_Position = VP * vec4(P, 1); float d = length(eye - P); bool far = a.w == 12. || a.w == 13.;
  float s = far ? 1.9 : clamp(30. / d, 1.8, 5.5); gl_PointSize = s * px + 1.;
  vec3 c = pow(albedos[int(a.w)], vec3(.45)); if (a.w == 2.) c = vec3(.25, .5, 1.); if (far) c = vec3(.35, .6, .8);
  tint = vec4(c, (far ? .75 : a.w == 1. ? .6 : 1.) * clamp(12. / d, .6, 1.));
}`);
export const POINT_FS = `precision highp float; in vec4 tint; out vec4 color; void main() { float r = length(gl_PointCoord - .5) * 2.; float a = tint.a * smoothstep(1., .55, r); color = vec4(tint.rgb * a, a); }`;

// Layer 5: the functions. Each surface is written over with the equation that generates it.
export const MATH = `uniform sampler2D equations; uniform float widths[24]; uniform float px;
float box; // how close the last equations were, so that the engraving can make way for them
float eqn(vec2 p, vec2 dx, vec2 dy, vec2 at, float wide, int id) { // sets one equation, centred, to a given width
  float h = wide / widths[id]; vec2 t = (p - at) / h; float W = widths[id] * .5; box = max(box, smoothstep(W + .3, W - .05, abs(t.x)) * smoothstep(.62, .3, abs(t.y)));
  if (abs(t.x) > W || abs(t.y) > .5) return 0.; vec2 s = vec2(16, -24) * h; return textureGrad(equations, vec2((t.x + W) / 16., (float(id) + .5 - t.y) / 24.), dx / s, dy / s).r; }
const vec3 PAPER = vec3(.945, .91, .835), INK = vec3(.085, .08, .12);
`;
export const MATH_FS = COMMON + SKY + SURFACE + LIGHT + MATH + `
#define EQ(at, wide, id) ink = max(ink, eqn(w, dx, dy, at, wide, id))
void main() {
  int m = int(I.x); vec3 n = facing(N), D = P - eye, V = normalize(-D); float ink = 0.; box = 0.; vec2 w = P.xy;
  if (m == 2) { vec2 q = P.xz - vec2(-1.05, .25); w = vec2(atan(q.x, q.y) * 1.04, P.y); } else if (m == 7) { vec2 q = P.xz - vec2(2.75, -.75); w = vec2(atan(q.x, q.y) * .7, P.y); } else if (m == 3) { vec2 q = P.xz - vec2(1.02, 1.75); w = vec2(atan(q.x, q.y) * .5, P.y); }
  else if (m == 0) w = vec2(P.x, -P.z * .55); else if (m == 12 || m == 13) w = D.xy / -D.z * 10.; else if (m == 11) w = eye.xy + D.xy * (-2.35 - eye.z) / D.z;
  vec2 arch = P.xy - vec2(.95, 1.75); bool bow = m == 1 && abs(P.z + 2.9) < .02; if (bow && length(arch) < 3.42 && arch.y > 0.) w = vec2((1.5707963 - atan(arch.y, arch.x)) * 3.1, length(arch));
  vec2 dx = dFdx(w), dy = dFdy(w);
  if (m == 2) { if (length(P.xz - vec2(-1.05, .25)) < 1.06 && I.y == 0. && P.y < 1.2) { EQ(vec2(.12, .87), 1.75, 0); EQ(vec2(.12, .47), 1.5, 1); } }
  else if (m == 7) { EQ(vec2(-.18, 1.12), .98, 2); EQ(vec2(-.18, .84), .5, 4); EQ(vec2(-.18, .56), 1.05, 3); }
  else if (m == 3) { if (P.y > .2) { EQ(vec2(-.05, .53), .74, 2); EQ(vec2(-.05, .37), .74, 3); } }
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
  float c = m == 12 ? log(-P.z) * 26. : m == 13 ? UV.y * 26. : bow ? pow(UV.y, 1.5) * 60. : m == 11 ? UV.x * 92. : m == 8 || m == 9 ? UV.y * 7. : m == 5 || m == 6 ? UV.y * 24. : m == 2 ? UV.y * (I.y == 0. ? 9. : 6.) : m == 0 ? P.z * 13. : m == 1 ? UV.y * 9. : UV.y * UV.w * 15.;
  float fw = fwidth(c), wide = mix(.05, .62, dark), line = 1. - smoothstep(wide * .5 - fw * .6, wide * .5 + fw * .6, abs(fract(c) - .5)); line = mix(line, wide, smoothstep(.35, .8, fw));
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
  vec3 ink = thing ? mix(pow(hue, vec3(1.5)), vec3(1), .1 + .35 * k * k) * (.62 + .85 * k) : m == 12 || m == 13 || m == 16 ? mix(hue, vec3(.2, .55, 1.), .6) * (.1 + .75 * l * l) : mix(hue, vec3(.6, .5, .55), .5) * (.03 + .32 * l * l * l);
  vec3 ground = thing ? full * full * .3 : vec3(.004, .007, .018); color = vec4(ground + ink * a, 1);
}`;

const RIPPLE = `float ripple(vec2 uv) { vec2 q = (uv - .5) * vec2(aspect, 1); float a = atan(q.y, q.x), r = length(q); return r * (1. + .03 * sin(a * 5. + 1.) + .015 * sin(a * 11.)); }`;
// Fills everything on one side of a line at the very front of the depth buffer, so hidden parts of a layer are never shaded
export const MASK_VS = `precision highp float; uniform vec3 line; uniform float aspect, side; void main() { vec2 d = line.xy, t = vec2(-d.y, d.x), p = d * (line.z + side * 20. * float(gl_VertexID >> 1)) + t * (float(gl_VertexID & 1) * 40. - 20.); gl_Position = vec4(p.x / aspect, p.y, -1, 1); }`;
export const NEAR_VS = `precision highp float; out vec2 uv; void main() { uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(uv * 2. - 1., -1, 1); }`;
export const DISC_FS = `precision highp float; in vec2 uv; uniform vec2 radii; uniform float aspect; ${RIPPLE} void main() { float r = ripple(uv); if (r > radii.x && r < radii.y) discard; }`;
export const FAR_VS = `precision highp float; out vec2 uv; void main() { uv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(uv * 2. - 1., 1, 1); }`;

export const FINISH_FS = COMMON + `in vec2 uv; uniform sampler2D hdr; uniform vec2 res; out vec4 color;
vec3 open(vec3 c) { return c / max(1. - max(c.r, max(c.g, c.b)), .05); }
vec3 soft(float l) { vec2 e = exp2(l) / res * .75; return (textureLod(hdr, uv + e, l).rgb + textureLod(hdr, uv - e, l).rgb + textureLod(hdr, uv + vec2(e.x, -e.y), l).rgb + textureLod(hdr, uv + vec2(-e.x, e.y), l).rgb) * .25; }
void main() { vec3 c = open(texture(hdr, uv).rgb), b = max(open(soft(2.)) - 1.3, 0.) * .4 + max(open(soft(4.)) - 1.2, 0.) * .5; c += min(b, 1.) * .35; vec2 q = uv - .5; c *= 1. - dot(q, q) * .55; c = tonemap(c); c = mix(vec3(dot(c, vec3(.3, .59, .11))), c, 1.1); color = vec4(c + (hash(gl_FragCoord.xy) - .5) / 200., 1); }`;

// --- the sheets ---
export const SHEET_VS = `precision highp float; layout(location = 0) in vec3 position; layout(location = 1) in vec3 normal; layout(location = 2) in vec2 rest; layout(location = 3) in float bend;
uniform float aspect, lift, side; out vec3 P, N; out vec2 R; out float B;
void main() { P = position + normal * side * lift; N = normal; R = rest; B = bend; float w = (3.4 - P.z) / 3.4; gl_Position = vec4(P.x / aspect, P.y, -P.z * .2 * w, w); }`;
export const SHEET_FS = COMMON + `in vec3 P, N; in vec2 R; in float B; uniform sampler2D picture, print, shade; uniform vec2 axis; uniform vec3 set; /* print: length of a line, and where it starts */ uniform float kind, side, aspect, time, top; uniform vec2 res; out vec4 color;
vec3 rainbow(float t) { return .5 + .5 * cos(6.2831853 * (t + vec3(0, .33, .67))); }
void main() {
  vec3 n = normalize(N), V = normalize(vec3(0, 0, 3.4) - P), S = normalize(vec3(-.45, .6, .72)); bool front = gl_FrontFacing; float flatness = smoothstep(.014, .04, P.z);
  vec4 pic = texture(picture, R); vec3 f = front ? n : -n; float nl = dot(f, S), base = dot(vec3(0, 0, 1), S), nh = max(dot(f, normalize(S + V)), 0.);
  int k = int(kind); float gloss = k == 0 ? (front ? .1 : .26) : k == 1 ? .04 : k == 2 ? .8 : k == 3 ? .35 : k == 4 ? .25 : k == 5 ? .08 : .3, rough = k == 2 ? 180. : k == 0 ? 90. : 30.;
  float body = mix(1., clamp(.5 + .5 * nl / base, .34, 1.08), flatness), spec = pow(nh, rough) * gloss * flatness, grain = hash(floor(R * res * .5)); vec3 c; float a = 1.;
  vec2 sh = vec2(P.x / aspect, P.y) * .5 + .5; vec2 fall = texture(shade, sh).rg; float shadow = 1. - (top > 0. ? fall.g : fall.r) * (1. - smoothstep(.0, .07, P.z));
  if (front) { c = pic.rgb * body; a = mix(1., pic.a, flatness);
    if (k == 2) c = mix(c, c * (.6 + .8 * rainbow(dot(f, V) * 1.6 + R.x)), .5 * flatness);
    if (k == 1) { vec2 q = R * vec2(aspect, 1) * 16., g = floor(q), z = q - g; float d1 = 9., d2 = 9.; for (int i = 0; i < 9; i++) { vec2 o = vec2(i % 3 - 1, i / 3 - 1); float d = length(o + vec2(hash(g + o), hash(g + o + 7.)) - z); if (d < d1) { d2 = d1; d1 = d; } else d2 = min(d2, d); } c *= 1. - .75 * smoothstep(.05, .0, d2 - d1) * smoothstep(.04, .2, B); }
  } else { vec2 m = (R * 2. - 1.) * vec2(aspect, 1), q = vec2(dot(m, axis), dot(m, vec2(axis.y, -axis.x))) / .2; q.y += set.z; float row = floor(q.y), ratio = set.x; q = vec2((q.x + row * 2.7 + set.y) / ratio, q.y - row); float ink = textureGrad(print, vec2(fract(q.x), q.y), dFdx(m) / .2 / vec2(ratio, 1), dFdy(m) / .2 / vec2(ratio, 1)).r;
    vec3 paper = k == 0 ? vec3(.94, .925, .89) : k == 1 ? vec3(.8, .74, .67) : k == 2 ? vec3(.8, .82, .86) : k == 3 ? vec3(.1, .22, .85) : k == 4 ? vec3(.045, .05, .07) : k == 5 ? vec3(.93, .885, .79) : vec3(.95, .32, .12);
    vec3 letters = k == 0 ? vec3(.8, .22, .1) : k == 1 ? vec3(.42, .32, .25) : k == 2 ? vec3(.15) : k == 3 ? vec3(.92, .96, 1.) : k == 4 ? vec3(.85, .88, .95) : k == 5 ? vec3(.2, .18, .25) : vec3(.08, .03, .02);
    if (k == 2) paper = mix(paper, .35 + .75 * rainbow(dot(f, V) * 1.3 + f.x * .8 + R.y * .4), .72); if (k == 1) paper *= .86 + .28 * fbm(R * vec2(aspect, 1) * 26.); if (k == 5) paper = mix(paper, pic.rgb, .3);
    c = mix(paper * (.97 + .05 * grain), letters, ink * (k == 2 ? .98 : .88)) * body; if (k == 3) a = max(max(pic.a, ink), .93); if (k == 4) a = .95; }
  c = c * shadow + spec * (k == 2 ? rainbow(nh * 3.) + .4 : vec3(1, .97, .92)); color = vec4(c * a, a);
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
export const DUST_VS = `precision highp float; layout(location = 0) in vec4 a; layout(location = 1) in vec4 b; uniform float aspect, px; out vec4 D;
void main() { float w = (3.4 - a.z) / 3.4; gl_Position = vec4(a.x / aspect, a.y, -.5 * w, w); gl_PointSize = b.w * px / w; D = vec4(b.xy, a.w, b.z); }`;
export const DUST_FS = `precision highp float; in vec4 D; uniform sampler2D picture, glyphs; uniform float kind; out vec4 color;
void main() { vec2 q = gl_PointCoord; vec3 c = textureLod(picture, D.xy, 2.).rgb; float a = smoothstep(1., .6, length(q - .5) * 2.);
  if (kind == 6.) { float ch = floor(D.w * 95.); a = texture(glyphs, (vec2(mod(ch, 16.), floor(ch / 16.)) + q * vec2(.9, 1)) / vec2(16, 6)).r; c = c * 1.6 + .15; } else if (kind == 4.) c = c * 2.5 + .25; else if (kind == 1.) c = c * .8 + .1;
  a *= clamp(D.z * 2., 0., 1.); color = vec4(c * a, a); }`;
