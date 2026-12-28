import * as THREE from 'three';
import { COMMON, U, material } from './glsl.js';
import { G, phenotype } from '../sim/genome.js';
import { bones } from './bones.js';
import { clamp, mix, ease, smooth, walk } from '../motion.js';

export const W = 56;            // texels per animal: 12 spine points, 8 legs x 4 joints, then genes and state
export const MAX = 420;
const SP = 12, LEG = 12, PAR = 44;

// ---------------------------------------------------------------- template mesh
// One skin for every body: rings along the spine and down each leg. The vertex shader pulls them onto the animal.
function template(rings, sides, legRings, legSides) {
  const part = [], uv = [], idx = [];
  const tube = (kind, id, R, S, u0, u1) => {
    const b = part.length / 2;
    for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) { part.push(kind, id); uv.push(u0 + (u1 - u0) * i / R, j / S); }
    for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) { const a = b + i * (S + 1) + j, c = a + S + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); }
  };
  tube(0, 0, rings, sides, 0, 11);
  for (let l = 0; l < 8; l++) tube(1, l, legRings, legSides, 0, 3);
  tube(2, 0, 8, 12, 0, 1); tube(2, 1, 8, 12, 0, 1);         // eyes
  tube(3, 0, 22, 5, 0, 1);                                   // sail / dorsal fin
  tube(4, 0, 8, 6, 0, 1);                                    // tail fin
  for (let k = 0; k < 6; k++) tube(5, k, 7, 2, 0, 1);        // gill fronds
  for (let k = 0; k < 11; k++) tube(6, k, 3, 5, 0, 1);       // dorsal plates
  tube(7, 0, 5, 4, 0, 1); tube(7, 1, 5, 4, 0, 1);           // ears
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(part.length / 2 * 3), 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 2));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const row = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1); row.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aRow', row);
  g.instanceCount = 0;
  return g;
}

export const BODY = /* glsl */ `
in vec2 aPart, aUv; in float aRow;
uniform sampler2D uData;
vec4 T(int i){ return texelFetch(uData, ivec2(i, int(aRow)), 0); }
vec3 F, R; float S, K;
// Smooth union of round cones, accumulated as exp(-d/k); also carries the gradient and a rest-pose coordinate for the skin pattern.
float acc; vec3 gr, rq;
void cone(vec3 p, vec4 a, vec4 b, vec3 ra, vec3 rb, float flat_){
  vec3 q = p + R * dot(p - a.xyz, R) * flat_ , ab = b.xyz - a.xyz;
  float h = clamp(dot(q - a.xyz, ab) / max(dot(ab, ab), 1e-6), 0., 1.);
  vec3 v = q - a.xyz - ab*h; float l = max(length(v), 1e-5), w = exp(-(l - mix(a.w, b.w, h)) / K);
  acc += w; gr += w * v / l; rq += w * (mix(ra, rb, h) + vec3(dot(v, F), v.y, dot(v, R)) / S);
}
vec3 restSpine(float i){ return vec3((i - 6.) * .62, 0., 0.); }
float field(vec3 p, int kind, int id, float u){
  acc = 1e-9; gr = vec3(0.); rq = vec3(0.);
  int c = kind == 0 ? int(clamp(floor(u), 0., 10.)) : 5;
  int lo = kind == 0 ? max(c - 2, 0) : 3, hi = kind == 0 ? min(c + 2, 10) : 7;
  vec4 a = T(lo);
  for (int i = lo; i <= hi; i++) { vec4 b = T(i + 1); cone(p, a, b, restSpine(float(i)), restSpine(float(i) + 1.), i < 9 ? .2 : .12); a = b; }
  for (int l = 0; l < 8; l++) {
    if (kind == 1 && l != id) continue;
    if (kind == 0 && (u < 2.5 || u > 8.5)) break;
    int j = 12 + l*4; vec4 h = T(j); if (h.w < .004) continue;
    vec4 k = T(j + 1); float side = (l & 1) == 0 ? -1. : 1.;
    vec3 r0 = vec3((float(l / 2) - 1.2) * -1., -.3, side*.35);
    cone(p, h, k, r0, r0 + vec3(0,-.8,0), 0.);
    if (kind == 1) { vec4 m = T(j + 2), n = T(j + 3); cone(p, k, m, r0 + vec3(0,-.8,0), r0 + vec3(0,-1.6,0), 0.); cone(p, m, n, r0 + vec3(0,-1.6,0), r0 + vec3(.3,-1.7,0), 0.); }
  }
  rq /= acc; return -K * log(acc);
}
struct Vtx { vec3 p, n, rest, head; float ao, kind, u, v; };
vec4 spineAt(float u, out vec3 t){ int i = int(clamp(floor(u), 0., 10.)); vec4 a = T(i), b = T(i+1); t = normalize(b.xyz - a.xyz); return mix(a, b, u - float(i)); }

Vtx body(int iters){
  Vtx o; vec4 g3 = T(47), fr = T(48); S = g3.x; F = vec3(fr.x, 0., fr.y); R = vec3(-fr.y, 0., fr.x); K = S * .10;
  vec4 g1 = T(45), g2 = T(46), g4 = T(49);
  int kind = int(aPart.x + .5), id = int(aPart.y + .5); float u = aUv.x, v = aUv.y, a = v * 6.28318;
  o.kind = aPart.x; o.u = u; o.v = v; o.ao = 1.; o.rest = vec3(0.); o.head = vec3(9.);
  vec4 sk = T(10), sn = T(11); vec3 hf = normalize(sn.xyz - sk.xyz), HR = normalize(R - hf*dot(R, hf)), hu = normalize(cross(HR, hf)); if (hu.y < 0. && abs(hf.y) < .9) hu = -hu;
  float hr = sk.w;
  if (kind <= 1) {
    vec3 t; vec4 c; vec3 side = R;
    if (kind == 0) c = spineAt(u, t);
    else { int j = 12 + id*4 + int(clamp(floor(u), 0., 2.)); vec4 A = T(j), B = T(j+1); t = normalize(B.xyz - A.xyz + vec3(0,1e-4,0)); c = mix(A, B, fract(min(u, 2.999))); if (T(12 + id*4).w < .004) { o.p = c.xyz; o.n = vec3(0,1,0); return o; } }
    vec3 up = normalize(cross(side, t)); if (kind == 0 && up.y < 0.) up = -up; vec3 sd = normalize(cross(t, up));
    float end = kind == 0 ? min(smoothstep(0., .35, u), smoothstep(11., 10.55, u)) : smoothstep(3., 2.6, u);
    vec3 cap = kind == 0 ? (u > 10. ? t : u < 1. ? -t : vec3(0.)) * (1. - end) : t * (1. - end);
    vec3 p = c.xyz + (up*sin(a) + sd*cos(a)) * c.w * max(end, .02) + cap * c.w * .8;
    for (int i = 0; i < iters; i++) { float d = field(p, kind, id, u); vec3 n = normalize(gr); p -= n * d * .92; }
    float d = field(p, kind, id, u); vec3 n = normalize(gr); o.rest = rq;
    float hh = S * .22; float d2 = field(p + n*hh, kind, id, u); o.ao = clamp(d2 / hh, 0., 1.); o.ao = mix(.3, 1., o.ao);
    if (kind == 1) { // feet widen into paddles
      float w = smoothstep(1.0, 2.6, u) * smoothstep(.12, .9, g2.x) * S * .95 * mix(.5, 1., fr.z); vec3 ax = normalize(cross(t, R) + 1e-4); p += ax * dot(n, ax) * w; p += n * smoothstep(2.1,2.5,u)*.012*S;
    }
    float arm = g1.w * smoothstep(-.1, .5, n.y) * step(2., u) * (kind == 0 ? 1. : 0.); p += n * arm * S * .05;
    if (kind == 0) { float wool = smoothstep(.28, .95, g1.z), tuft = noise3(o.rest*vec3(6.,6.,6.)), hang = .55 + .75*smoothstep(.2,-.8,n.y); p += (n + vec3(0.,-.35,0.) - F*.25) * wool * S * .30 * (.35 + .9*tuft) * hang * smoothstep(.2,2.5,u) * smoothstep(9.9,8.6,u); }
    o.p = p; o.n = n; vec3 q = p - sk.xyz; o.head = kind == 0 && u > 8.5 ? vec3(dot(q, hf), dot(q, hu), dot(q, HR)) / hr : vec3(9.);
    return o;
  }
  if (kind == 2) {
    float s = id == 0 ? -1. : 1., r = hr * mix(.40, .33, g2.w); float th = u * 3.14159;
    vec3 out_ = normalize(HR*s + hf*mix(.62, .95, g2.w) + hu*.26), e2 = normalize(cross(out_, hu)), e3 = cross(e2, out_);
    vec3 n = out_*cos(th) + (e2*cos(a) + e3*sin(a))*sin(th);
    r = max(r, S*.072); vec3 ec = sk.xyz + hf*hr*.50 + hu*hr*.50 + HR*s*hr*.62; for (int i = 0; i < 3; i++) ec += out_*(-r*.46 - field(ec, 0, 0, 10.)); o.p = ec + n*r; o.n = n; vec3 gz = normalize(cameraPosition - o.p); gz = normalize(mix(out_, gz, fr.w*.8*smoothstep(-.35, .3, dot(gz, out_)))); vec3 gu = normalize(hu - gz*dot(hu, gz)); o.head = vec3(dot(n, gz), dot(n, gu), dot(n, cross(gu, gz))); return o;
  }
  vec3 t; float h; vec3 n = R;
  if (kind == 3) {
    float uu = mix(3.2, 7.35, u); vec4 c = spineAt(uu, t); t = normalize(mix(t, F, .7)); float prof = pow(sin(3.14159*pow(u,.85)), .7);
    float dors = g2.x * .95 * exp(-pow((u - .5)*4.6, 2.)); h = (g2.y * 2.35 * prof * (1. - .12*abs(sin(u*31.4))) + dors) * S;
    vec3 up = normalize(vec3(0,1,0) - t*t.y); o.p = c.xyz + up*(c.w*.55 + h*v) - F*h*v*.32 + R*sin(uTime*1.6 + u*5. + aRow)*h*v*.05; o.rest = vec3(u, v, h/S); o.n = R; if (h < .05*S) o.p = c.xyz; return o;
  }
  if (kind == 4) {
    vec4 c = spineAt(.25, t); h = g2.x * S * 1.75; float y = v*2. - 1.; vec3 up = normalize(vec3(0,1,0) - t*t.y);
    float lead = abs(y)*.85; o.p = c.xyz + t*(.35 - u*(1.0 - .45*(1.-abs(y))) - lead*.35)*h + up*y*h*.72*mix(.25,1.,u); o.rest = vec3(u, y, h/S); o.n = R; if (h < .06*S) o.p = c.xyz; return o;
  }
  if (kind == 5) {
    float s = id < 3 ? -1. : 1., k = float(id % 3); vec4 c = spineAt(8.1, t); h = g2.z < .36 ? 0. : S*mix(.55, 1.25, smoothstep(.36, .95, g2.z));
    vec3 dir = normalize(R*s*1. + vec3(0,.75 - k*.55,0) - F*.55); float sw = sin(uTime*2. + k + aRow*3. + u*2.)*.16;
    vec3 ac = normalize(cross(dir, F)); o.p = c.xyz + R*s*c.w*.5 + dir*u*h + vec3(0,sw*u*h,0) - F*u*u*h*.35 + ac*(v-.5)*h*.42*sin(3.14*min(1.,u*.9+.12)); o.n = normalize(cross(dir, ac)); o.rest = vec3(u, v, 0.); if (h < .03*S) o.p = c.xyz; return o;
  }
  if (kind == 6) {
    float uu = mix(1.6, 8.6, float(id) / 10.); vec4 c = spineAt(uu, t); h = smoothstep(.12, .9, g1.w) * S * .82 * (.45 + .75*sin(3.14*(float(id)+.7)/11.5));
    vec3 up = normalize(vec3(0,1,0) - t*t.y); float w = (1. - u) * h * .55; vec3 off = t*cos(a)*w + R*sin(a)*w*.35;
    o.p = c.xyz + up*(c.w*.72 + u*h) - F*u*u*h*.3 + off; o.n = normalize(t*cos(a)*.6 + R*sin(a) + up*.35); o.rest = vec3(u, v, 0.); if (h < .02*S) o.p = c.xyz; return o;
  }
  float s = id == 0 ? -1. : 1.; h = hr * mix(1.05, .5, g2.x) * mix(1., .75, g1.z); float tw = sin(uTime*.7 + aRow*2.1 + s) ; tw = smoothstep(.93, 1., tw)*.35;
  vec3 dir = normalize(hu*1. + HR*s*(.75 + tw) - hf*.6); vec3 ac = normalize(cross(dir, HR*s + hf*.4));
  o.p = sk.xyz + hu*hr*.55 + HR*s*hr*.55 - hf*hr*.3 + dir*u*h + ac*(v-.5)*h*.62*sin(3.14*pow(u*.88+.1,.7)); o.n = normalize(cross(dir, ac)); o.rest = vec3(u, v, 0.); return o;
}
`;

const SKIN = /* glsl */ `
vec3 oklch(float L, float C, float h){ h *= 6.28318; float a = C*cos(h), b = C*sin(h);
  float l = L+.3963377774*a+.2158037573*b, m = L-.1055613458*a-.0638541728*b, s = L-.0894841775*a-1.291485548*b; l=l*l*l; m=m*m*m; s=s*s*s;
  return max(vec3(0.), vec3(4.0767416621*l-3.3077115913*m+.2309699292*s, -1.2684380046*l+2.6097574011*m-.3413193965*s, -.0041960863*l-.7034186147*m+1.707614701*s)); }
vec3 cell(vec3 p){ vec3 i = floor(p), f = fract(p); float a = 9., b = 9., id = 0.;
  for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) for (int z=-1;z<=1;z++) { vec3 g = vec3(x,y,z); float h = hash3(i+g+3.7); vec3 o = vec3(h, fract(h*57.3), fract(h*113.7)); float d = length(g+o*.85-f); if (d<a){ b=a; a=d; id=h; } else if (d<b) b=d; } return vec3(a, b-a, id); }
// Skin colours come from genes that have no effect on survival, so a shared coat means shared ancestry.
vec3 coat(vec3 r, vec4 g0, vec4 g1, out float dark){ // r is the rest pose, so the pattern is painted on and moves with the skin
  vec3 A = oklch(mix(.40,.76,g0.y), mix(.045,.095,fract(g0.z*7.3)), g0.x), B = oklch(mix(.20,.36,1.-g0.y), .055, g0.z);
  float sc = mix(1.6, 4.2, g1.x), ty = g1.y * 3.; vec3 q = r*sc + 7.;
  vec3 w = q + (noise3(q*.7) - .5)*1.6;
  float stripes = smoothstep(.1, .5, sin(w.x*4.2 + noise3(q*1.3)*2.4)*.5 + .28*r.y);
  vec3 c = cell(w*vec3(1.,1.,1.)); float spots = smoothstep(.46, .34, c.x), net = smoothstep(.05, .17, c.y);
  float m = mix(mix(stripes, spots, smoothstep(.7,1.3,ty)), net, smoothstep(1.8,2.4,ty));
  m *= smoothstep(-.55, .12, r.y + .12); dark = m;
  vec3 belly = mix(A, vec3(.62,.52,.38), .55);
  vec3 base = mix(belly, A, smoothstep(-.42, .12, r.y));
  return mix(base, B, m * mix(.35, .95, g0.w));
}
`;

const vert = /* glsl */ `
out vec3 vP, vN, vR, vH; out vec2 vK; flat out float vRow; out float vAo, vUu;
void main(){ Vtx o = body(ITERS); vP = o.p; vN = o.n; vR = o.rest; vH = o.head; vAo = o.ao; vK = vec2(o.kind, o.v); vUu = o.u; vRow = aRow; gl_Position = projectionMatrix * viewMatrix * vec4(o.p, 1.); }`;

const frag = /* glsl */ `
in vec3 vP, vN, vR, vH; in vec2 vK; flat in float vRow; in float vAo, vUu;
uniform sampler2D uData; uniform float uGhost;
vec4 T(int i){ return texelFetch(uData, ivec2(i, int(vRow)), 0); }
${SKIN}
void main(){
  vec4 g0 = T(44), g1 = T(45), g2 = T(46), g3 = T(47), g4 = T(49);
  if (g4.w > 1.5 && g4.x < .01) discard;
  
  vec3 V = normalize(cameraPosition - vP), n = normalize(vN); int kind = int(vK.x + .5); float S = g3.x;
  if (kind > 2 && dot(n, V) < 0.) n = -n;
  vec3 alb; float gloss = .25, trans = 0., dk, sunAmt, fur = g1.z, arm = g1.w;
  if (kind == 2 && g4.w > .5 && g4.w < 1.5) { outColor = vec4(vec3(.035,.02,.012)*(.4+.6*n.z), 1.); return; }
  if (kind == 2) {
    vec3 iris = oklch(.70, .13, mix(.09, .24, fract(g0.z*3.1))); float r = acos(clamp(vH.x, -1., 1.)); float slit = mix(1., 2.6, smoothstep(.35,.6,g2.w));
    float pr = length(vec2(vH.z*slit, vH.y)); alb = mix(vec3(.012), iris*mix(.45, 1.2, smoothstep(.3,.8,r)), smoothstep(.40, .47, pr)); alb = mix(alb, vec3(.05,.03,.02), smoothstep(.9,1.05,r));
    float lid = .80 - g3.w*1.75; bool shut = vH.y > lid || vH.y < -lid - .12;
    if (shut) { alb = oklch(mix(.30,.50,g0.y), .06, g0.x)*(.45 + .75*smoothstep(1.3,.2,r))*(1. - .75*smoothstep(.09,.03,abs(vH.y + .12 + vH.z*vH.z*.25))); }
    vec3 L = min(lit(vP, n, 1., .6, sunAmt), vec3(1.5)), h = reflect(-V, n); if (g4.w > 1.5) L = vec3(1.25)*g4.x*(1.-.6*g4.y); vec3 c = alb*L*.8;
    if (!shut) { c += pow(max(dot(h, uSun),0.), 400.)*uSunCol*.35 + skyColor(vec3(h.x, abs(h.y), h.z))*.10*smoothstep(-.1,.5,h.y); vec3 hl = normalize(vec3(.35,.8,.5)); c += smoothstep(.985,.993,dot(n,normalize(V*.62+hl*.55)))*.55*(g4.w > 1.5 ? g4.x : 1.-.97*uNight); }
    outColor = vec4(haze(c, vP), 1.); return;
  }
  if (kind <= 1) {
    vec3 rc = vR; rc.y = mix(rc.y, -.04, smoothstep(-.42, -1.0, rc.y)); alb = coat(rc, g0, g1, dk);
    vec3 q = vR * 9.; float bump = 0.;
    vec3 sc = cell(vR*mix(13., 7., arm)); float plate = smoothstep(.0, .22, sc.y); float A = max(arm, .12*(1.-fur));
    alb *= mix(1., mix(.55, 1.08, plate), A); alb = mix(alb, alb*vec3(.8,.75,.66)+.04, arm*.45);
    vec3 nb = vec3(noise3(q*3.) - .5, noise3(q*3.+9.) - .5, noise3(q*3.+21.) - .5); n = normalize(n + nb*mix(.10,.5,fur));
    if (fur > .15) { float st = noise3(vec3(vR.x*7., vR.y*34., vR.z*34.)); alb *= mix(1., .62 + .7*st, smoothstep(.15,.6,fur)); alb = mix(alb, vec3(.93,.92,.88), uSnow*.55*smoothstep(.3,.8,fur)); }
    gloss = mix(.34, .04, fur) + arm*.1;
    if (kind == 0 && vH.x < 5.) { // face
      float mouth = smoothstep(.055,.0,abs(vH.y + .26 - .05*sin(vH.x*2.))) * smoothstep(.45,.75,vH.x); alb *= 1. - .8*mouth;
      float nos = smoothstep(.13,.06,length(vec2(vH.y - .16, abs(vH.z) - .17))) * step(1.35, vH.x); alb *= 1. - .8*nos;
      alb = mix(alb, alb*.45, smoothstep(.62,.3,length(vH - vec3(.3,.3,sign(vH.z)*.72)))*.65);
    }
    if (kind == 1) alb *= mix(1., .5, smoothstep(2.15, 2.6, vUu)*(1.-g2.x*.7));
  } else if (kind == 3 || kind == 4) {
    float rib = kind == 3 ? abs(sin(vR.x*31.4)) : abs(sin(vR.y*14.)); vec3 A = oklch(.66,.13,fract(g0.z+.03)), B = oklch(mix(.4,.7,g0.y),.12,g0.x);
    float edge = kind == 3 ? vR.y : vR.x; alb = mix(B, A, smoothstep(.1,.9,edge)); alb *= mix(.55, 1., smoothstep(0.,.35,rib)); alb = mix(alb, alb*.35, smoothstep(.09,.0,abs(edge-.72))*.7); trans = .75; gloss = .3;
  } else if (kind == 5) { alb = mix(vec3(.5,.07,.09), vec3(1.,.36,.33), vR.x); alb *= .65+.5*abs(sin(vR.x*22.+abs(vR.y-.5)*9.)); trans = .6; }
  else if (kind == 6) { alb = mix(oklch(.4,.06,g0.x), vec3(.86,.78,.62), vR.x*.8); gloss = .5; }
  else { alb = coat(vec3(2.2,.2,0.), g0, g1, dk); alb = mix(alb*.8, vec3(.8,.5,.42), smoothstep(.35,.1,abs(vR.y-.5))*.45); trans = .5; }
  if (g4.w > .5 && g4.w < 1.5) { // fossil: bone in rock, still carrying a stain of its coat
    float d = g4.z, k = fbm2(vP.xy*6.), nl = max(0., dot(n, normalize(vec3(uSun.x*.8, .55, .45)))); float rib = kind == 0 && vUu > 4. && vUu < 7.6 ? smoothstep(.25,.75, abs(sin(vR.x*13. + vR.y*1.2)))*smoothstep(.45,.1,vR.y) : 0.; float spn = kind == 0 ? smoothstep(.3,.6,abs(sin(vUu*9.4)))*smoothstep(.1,.35,vR.y) : 0.; vec3 bone = mix(vec3(.50,.36,.21), vec3(.80,.66,.45), k) ; bone = mix(bone, alb*1.5, .30); float rim = smoothstep(.0,.55, dot(n, vec3(0.,0.,1.))); bone *= 1. - .62*max(rib, spn*.7);
    vec3 o = bone*(uSunCol*nl*.62 + mix(uSkyLow, uSkyTop, .5)*.6 + uBounce*.4)*mix(.25,1.,rim)*mix(.5,1.,vAo); o *= mix(1., .22, smoothstep(2., 11., d)); outColor = vec4(o, 1.); return; }
  if (g4.w > 1.5) { // a member of the line, remembered: g4.y is how far back it lies
    float f = 1. - max(dot(n, V), 0.), nl = clamp(dot(n, normalize(vec3(-.45,.75,.55)))*.6+.4, 0., 1.); vec3 day = mix(alb, vec3(dot(alb, vec3(.4))), .35)*(uSkyTop*1.4 + uSkyLow*.9 + uSunCol*.22*(.5+.5*dot(n, uSun)))*vAo + vec3(1.,.82,.6)*pow(f, 2.6)*.9;
    vec3 nite = alb*(vec3(.62,.60,.66)*nl + vec3(.10,.11,.16))*vAo*1.7 + mix(vec3(.55,.70,1.), vec3(1.,.72,.42), 1.-g4.y)*pow(f, 2.2)*smoothstep(1.02,.72,f)*mix(.95,.40,g4.y); nite = min(nite*mix(1., .42, g4.y), vec3(.85)); outColor = vec4(mix(day, nite, uNight)*g4.x, 1.); return; }
  float wet = g4.z; gloss = mix(gloss, .85, wet*.8); alb *= mix(1., .78, wet);
  vec3 L = lit(vP, n, vAo, mix(.28,.5,fur), sunAmt);
  vec3 c = alb * L;
  float nl = dot(n, uSun); float sh = kind <= 1 ? shadowAt(vP, n) : 1.;
  c += alb * vec3(1.,.42,.25) * uSunCol * .14 * smoothstep(-.45,.05,nl) * smoothstep(.45,.0,nl) * sh;                   // light bleeding through the terminator
  c += alb * uSunCol * trans * max(0., -nl) * .8;                                                                          // backlit membranes
  vec3 H = normalize(uSun + V); float nh = max(dot(n, H), 0.), fr = pow(1. - max(dot(n, V), 0.), 4.);
  c += uSunCol * sunAmt * pow(nh, mix(14., 90., gloss)) * gloss * .55;
  c += skyColor(reflect(-V, n) * vec3(1., .5, 1.) + vec3(0,.4,0)) * fr * mix(.24, .55, gloss) * vAo;
  c += vec3(1.,.62,.25) * g3.z * (1.-uNight) * (pow(1. - max(dot(n, V), 0.), 3.) * .9 + .02);                                        // the family you follow
  float back = pow(max(dot(-V, uSun), 0.), 3.); c += uSunCol * fr * back * mix(.5, 1.6, fur) * sh;
  c = mix(c, vec3(.55,.52,.46)*dot(c, vec3(.4)), g4.y);                                                                  // the dead lose their colour
  outColor = vec4(haze(c, vP), 1.);
}`;

// ---------------------------------------------------------------- posing (CPU)

// Presentation only: legs are drawn at least long enough to carry the belly, and whatever wool hangs from it, off the ground.
export const legOf = (p) => Math.max(p.leg, p.rad * 0.85 + p.s * (0.16 + 0.30 * smooth(0.28, 0.95, p.fur)));

export class Body {
  constructor() { this.genes = null; this.live = null; this.used = false; }
  reset(c) {
    this.genes = Float32Array.from(c.genes); this.p = phenotype(this.genes); this.x = c.x; this.z = c.z; this.y = c.y; this.dir = c.dir; this.gait = Math.random() * 6; this.stride = 0; this.elev = 0.8;
    this.grow = c.grow; this.swim = c.mode === 'swim' ? 1 : 0; this.pairs = c.p.pairs; this.fall = 0; this.grey = 0; this.alpha = 0; this.wet = 0; this.blink = 0; this.nextBlink = 1 + Math.random() * 4; this.seed = Math.random() * 100;
    this.speed = 0; this.turn = 0; this.sink = 0; this.live = c; this.used = true; this.jolt = 0; this.morph = 0; this.headLift = 0;
  }
}

export class Creatures {
  constructor(scene, quality = 1) {
    this.data = new Float32Array(W * MAX * 4);
    this.tex = new THREE.DataTexture(this.data, W, MAX, THREE.RGBAFormat, THREE.FloatType);
    this.tex.minFilter = this.tex.magFilter = THREE.NearestFilter;
    this.uniforms = { uData: { value: this.tex }, uGhost: { value: 0 } };
    this.geo = [template(72, 28, 18, 14), template(34, 12, 8, 7)];
    this.mat = material({ uniforms: this.uniforms, vertexShader: 'out float _x;\n'.slice(0, 0) + BODY + vert.replace('ITERS', '3'), fragmentShader: frag, side: THREE.DoubleSide });
    this.depthMat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, uniforms: { ...U, ...this.uniforms }, vertexShader: COMMON + BODY + 'void main(){ gl_Position = projectionMatrix * viewMatrix * vec4(body(2).p, 1.); }', fragmentShader: 'precision highp float; out vec4 o; void main(){ o = vec4(1.); }' });
    this.meshes = this.geo.map((g) => { const m = new THREE.Mesh(g, this.mat); m.frustumCulled = false; scene.add(m); return m; });
    this.cast = new THREE.Mesh(template(34, 12, 8, 7), this.depthMat); this.cast.frustumCulled = false; this.cast.visible = false; this.cast.userData = { depth: this.depthMat, only: true }; scene.add(this.cast);
    this.count = 0; this.quality = quality; this.bones = bones(scene, this.uniforms, MAX); this.nb = 0;
  }

  begin() { this.count = 0; this.nb = 0; this.nc = 0; this.n = [0, 0]; }

  // Writes one animal's skeleton. `h(x, z)` is ground height; b is a Body.
  put(b, dt, time, sea, h, near) {
    if (this.count >= MAX) return; if (b.rows && b.kind === 1) { this.copy(b); return; }
    const row = this.count++, D = this.data; let o = row * W * 4;
    const p = b.p, g = b.genes, rz = b.rise ?? 1, gr = b.grow * (0.22 + 0.78 * rz * rz * (3 - 2 * rz)), S = p.s * gr, c = b.live;
    const young = 1 - gr, half = p.half * gr, rad = p.rad * gr * (1 + 0.16 * young), leg = legOf(p) * gr, legR = p.legR * gr * (1 + 0.3 * young);
    const cx = Math.cos(b.dir), cz = Math.sin(b.dir), sw = b.swim, st = b.stride * (1 - sw), fall = b.fall;
    // world-space helper: f forward, u up, r right of the body
    const roll = fall * 1.35, cr = Math.cos(roll), sr = Math.sin(roll);
    const hipY = mix(leg * 0.93 + rad * 0.35, rad * 0.7, fall);
    const gaitB = Math.sin(b.gait * 12.566) * 0.03 * leg * st;
    const by = b.y + hipY + gaitB - b.sink, hf = h(b.x + cx * half, b.z + cz * half), hb = h(b.x - cx * half, b.z - cz * half);
    const slope = clamp((hf - hb) / (2 * half), -0.6, 0.6) * (1 - sw);
    const biped = clamp(2 - b.pairs, 0, 1), pitch = slope + biped * 0.32 * (1 - sw) * (1 - fall) + sw * 0.05 * Math.sin(time * 1.3 + b.seed) - sw * 0.12;
    const bx = b.x, bz = b.z;
    const wx = (f, u, r) => { const rr = r * cr - u * sr; return bx + cx * f - cz * rr; };
    const wz = (f, u, r) => { const rr = r * cr - u * sr; return bz + cz * f + cx * rr; };
    const wy = (u, r) => by + u * cr + r * sr;
    const wag = (u) => { // sideways travelling wave: strong in water, slight on land
      const amp = sw * (0.16 + 0.30 * p.fin) * S * ((11 - u) / 11) ** 1.5 * (0.35 + Math.min(1, b.speed * 0.6)) * 1.5 + (1 - sw) * 0.05 * S * Math.max(0, 5 - u) / 5 * (0.5 + st);
      return Math.sin((b.wave ?? time * 1.6) + u * 0.75 + b.seed) * amp - b.turn * ((u - 5.5) / 5.5) ** 2 * Math.sign(u - 5.5) * -0.5 * S;
    };
    const sp = (i, f, u, r, rd) => { const q = o + i * 4; D[q] = wx(f, u, r); D[q + 1] = wy(u, r); D[q + 2] = wz(f, u, r); D[q + 3] = rd; };
    const breathe = 1 + 0.018 * Math.sin(time * 2.1 + b.seed) * (1 - fall), fat = mix(0.94, 1.06, c ? clamp(c.energy / (p.store * c.grow), 0, 1) : 0.7);
    const tp = Math.tan(pitch);
    // trunk
    const trunk = [[4, -0.95, 0.80, 0.02], [5, -0.42, 0.98, 0.0], [6, 0.22, 1.0, -0.02], [7, 0.85, 0.86, 0.06]];
    for (const [i, f, r, u] of trunk) sp(i, f * half, f * half * tp + u * rad, wag(i), rad * r * (i === 5 || i === 6 ? fat * breathe : 1));
    // tail
    const tl = p.tail * gr, lift = mix(-0.25 + biped * 0.35, 0.02, sw) - fall * 0.2;
    for (let i = 0; i < 4; i++) { const t = (4 - i) / 4; sp(i, -half * 0.95 - tl * t, -half * 0.95 * tp + rad * 0.1 + tl * (lift * t - 0.18 * t * t * (1 - sw)), wag(i), rad * mix(0.62, 0.1, t ** 0.7)); }
    // neck and head
    const nl = p.neck * gr, e = b.elev, hs = S * 0.265 * p.head * (1 + 0.55 * young), nb = half * 0.85, nu = nb * tp + rad * 0.25;
    const e1 = clamp(e + mix(-0.12, 0.28, smooth(-0.25, 0.6, e)), -1.4, 1.5), e2 = e - 0.1, sway = Math.sin(time * 0.6 + b.seed) * 0.05 * nl + b.turn * nl * 0.5;
    const n1f = nb + Math.cos(e1) * nl * 0.5 + rad * 0.35, n1u = nu + Math.sin(e1) * nl * 0.5;
    const n2f = n1f + Math.cos(e2) * nl * 0.5, n2u = n1u + Math.sin(e2) * nl * 0.5, nr = Math.min(rad * 0.62, S * 0.26) / (1 + 0.24 * p.neck / p.s);
    sp(8, n1f, n1u, wag(8) * 0.6 + sway * 0.4, mix(rad * 0.6, nr, 0.6)); sp(9, n2f, n2u, sway, nr * 0.78);
    const ha = clamp(mix(mix(e * 0.95, -0.12, smooth(-0.35, 0.25, e)), (e - 0.75) * 0.8, smooth(0.8, 1.25, e)), -1.3, 1) + b.headLift, chew = b.chew ? Math.sin(time * 9 + b.seed) * 0.05 * b.chew : 0, sl = hs * mix(1.05, 1.65, p.carn);
    const hf0 = n2f + hs * 0.35, hu0 = n2u + hs * 0.3;
    sp(10, hf0, hu0, sway, hs); const lk = b.look || 0, hc = Math.cos(ha + chew) * sl; sp(11, hf0 + hc * Math.cos(lk), hu0 + Math.sin(ha + chew) * sl - hs * 0.1, sway + hc * Math.sin(lk), hs * mix(0.72, 0.5, p.carn));
    // Nothing of a body passes through the ground: every joint is held above the land it is over.
    if (b.kind !== 1 && !b.tumble && !(b.lift > 0)) for (let i = 0; i < 12; i++) { const q = o + i * 4, low = h(D[q], D[q + 2]) + D[q + 3] * (i < 4 ? 0.8 : i > 7 ? 1.05 : 0.92) - b.sink, k = 0.14 * S, x = (low - D[q + 1]) / k; if (x > -1) D[q + 1] += x > 1 ? low - D[q + 1] : k * (x + 1) * (x + 1) / 4; }
    b.hx = D[o + 40]; b.hy = D[o + 41]; b.hz = D[o + 42]; b.top = b.hy + hs * 1.6;

    // legs
    const planted = b.kind !== 1 && !b.tumble && !(b.lift > 0) && sw < 0.97 && fall < 0.97, pn = Math.max(1, Math.ceil(b.pairs - 0.01));
    const feet = planted ? walk(b, dt, (l) => { const k = l >> 1, sd = l & 1 ? 1 : -1, al = Math.max(1, b.pairs) > 1.02 ? mix(0.8, -0.82, Math.min(1, k / (Math.max(1, b.pairs) - 1))) : -0.12, f = al * half, r = sd * (rad * 0.62 + legR * 0.6 + 0.10 * S); return [wx(f, 0, r), wz(f, 0, r)]; }, pn, leg, S, b.vx || 0, b.vz || 0) : (b.feet = null);
    const n = Math.max(1, b.pairs), strideL = Math.min(leg * 1.35 + 0.1 * S, 0.9 * half * 2 / Math.max(1, n - 0.6) + leg * 0.4) * (0.35 + 0.65 * st);
    for (let l = 0; l < 8; l++) {
      const k = l >> 1, side = l & 1 ? 1 : -1, on = clamp(b.pairs - k, 0, 1), q = o + (12 + l * 4) * 4;
      if (on <= 0.01) { D[q + 3] = 0; continue; }
      const along = n > 1.02 ? mix(0.8, -0.82, Math.min(1, k / (n - 1))) : -0.12;
      const hx = along * half, hu = hx * tp - rad * 0.12, hr = side * rad * 0.52, R0 = legR * on;
      const ph = (b.gait + (n < 1.5 ? 0 : k * (n > 2.5 ? 0.33 : 0.27)) + (side > 0 ? 0.5 : 0)) % 1, duty = 0.62;
      let fx, lift2 = 0;
      if (ph < duty) fx = mix(0.5, -0.5, ph / duty); else { const t = (ph - duty) / (1 - duty); fx = mix(-0.5, 0.5, t * t * (3 - 2 * t)); lift2 = Math.sin(t * 3.1416) * 0.24 * leg * st; }
      const spread = side * (rad * 0.62 + legR * 0.6 + 0.10 * S);
      let tf = hx + fx * strideL * st, tr = spread, X = wx(tf, 0, tr), Z = wz(tf, 0, tr); if (feet) { X = feet[l].x; Z = feet[l].z; lift2 = feet[l].lift; } let Y = h(X, Z) + lift2 + R0 * 0.55 - b.sink;
      const pad = Math.sin((b.pad ?? 0) + k * 1.6 + (side > 0 ? 0.4 : 0) + b.seed) * 0.5;
      const HX = wx(hx, hu, hr), HY = wy(hu, hr), HZ = wz(hx, hu, hr);
      const L = leg * 1.06 * (0.3 + 0.7 * on) + 0.02;
      if (sw > 0.01 || fall > 0.01) {
        const a = Math.max(sw, fall), da = fall > sw ? -1.2 + 0.3 * along : -2.3 + pad * 0.7, L2 = L * 0.86;
        const PX = wx(hx + Math.cos(da) * L2, hu + Math.sin(da) * L2, hr + side * L2 * 0.42), PY = wy(hu + Math.sin(da) * L2, hr + side * L2 * 0.42), PZ = wz(hx + Math.cos(da) * L2, hu + Math.sin(da) * L2, hr + side * L2 * 0.42);
        X = mix(X, PX, a); Y = Math.max(mix(Y, PY, a), h(X, Z) - b.sink); Z = mix(Z, PZ, a);
      }
      let dx = X - HX, dy = Y - HY, dz = Z - HZ, d = Math.hypot(dx, dy, dz) || 1e-4;
      if (d > L * 0.995) { const s = L * 0.995 / d; dx *= s; dy *= s; dz *= s; d = L * 0.995; X = HX + dx; Y = HY + dy; Z = HZ + dz; }
      const up = L * 0.52, lo = L * 0.48, ca = clamp((up * up + d * d - lo * lo) / (2 * up * d), -1, 1), sa = Math.sqrt(1 - ca * ca), bend = k === 0 && n > 1.5 ? -1 : 1;
      // knee offset direction: perpendicular to the leg, in the fore-aft plane
      const ux = dx / d, uy = dy / d, uz = dz / d, fd = ux * cx + uz * cz; let kx = cx - ux * fd, ky = -uy * fd, kz = cz - uz * fd; const kl = Math.hypot(kx, ky, kz) || 1; kx /= kl; ky /= kl; kz /= kl;
      D[q] = HX; D[q + 1] = HY; D[q + 2] = HZ; D[q + 3] = R0 * 1.75;
      D[q + 4] = HX + ux * ca * up + kx * sa * up * bend; D[q + 5] = HY + uy * ca * up + ky * sa * up * bend; D[q + 6] = HZ + uz * ca * up + kz * sa * up * bend; D[q + 7] = R0 * 1.02;
      D[q + 8] = X; D[q + 9] = Y; D[q + 10] = Z; D[q + 11] = R0 * 0.72;
      const toe = R0 * 1.25 + (0.05 + 0.75 * p.fin ** 1.3) * S; D[q + 12] = X + cx * toe; D[q + 13] = Y - R0 * 0.12 - sw * toe * 0.4; D[q + 14] = Z + cz * toe; D[q + 15] = R0 * 0.78;
    }
    if (b.tumble) { const c0 = Math.cos(b.tumble), s0 = Math.sin(b.tumble), my = b.y + hipY; for (let i = 0; i < PAR; i++) { const q = o + i * 4, dx = D[q] - bx, dz = D[q + 2] - bz, f = dx * cx + dz * cz, u = D[q + 1] - my, r = -dx * cz + dz * cx, F = f * c0 - u * s0, U = f * s0 + u * c0; D[q] = bx + cx * F - cz * r; D[q + 1] = my + U; D[q + 2] = bz + cz * F + cx * r; } }
    // Whatever the pose, nothing reaches out over the cut: the whole body stands back by as much as its nearest part would.
    if (b.kind !== 1 && b.kind !== 2 && !(b.lift > 0)) { let m = -9; for (let i = 0; i < PAR; i++) if (D[o + i * 4 + 3] > 0.005) m = Math.max(m, D[o + i * 4 + 2] + D[o + i * 4 + 3] * 1.15); if (m > -0.06) for (let i = 0; i < PAR; i++) D[o + i * 4 + 2] -= m + 0.06; }
    o += PAR * 4;
    D[o] = g[G.hue]; D[o + 1] = g[G.light]; D[o + 2] = g[G.hue2]; D[o + 3] = g[G.patContrast];
    D[o + 4] = g[G.patScale]; D[o + 5] = g[G.patType]; D[o + 6] = p.fur; D[o + 7] = p.armor;
    D[o + 8] = p.fin; D[o + 9] = p.sail; D[o + 10] = p.gill; D[o + 11] = p.carn;
    D[o + 12] = S; D[o + 13] = hs; D[o + 14] = b.kin || 0; D[o + 15] = Math.max(b.blink, fall);
    D[o + 16] = cx; D[o + 17] = cz; D[o + 18] = sw; D[o + 19] = b.alert || 0;
    D[o + 20] = b.alpha; D[o + 21] = b.grey; D[o + 22] = b.wet; D[o + 23] = b.kind || 0;
    if (b.kind !== 1) this.cast.geometry.attributes.aRow.array[this.nc++] = row;
    const lod = near ? 0 : 1; this.geo[lod].attributes.aRow.array[this.n[lod]++] = row;
  }

  // Fossils never move, so their skeleton is posed once and only shifted down as rock builds up.
  copy(b) { const row = this.count++, o = row * W * 4, D = this.data; D.set(b.rows, o); const dy = b.y - b.y0; for (let i = 0; i < PAR; i++) D[o + i * 4 + 1] += dy; D[o + (PAR + 5) * 4] = b.alpha; D[o + (PAR + 5) * 4 + 2] = b.wet; this.bones.geometry.attributes.aRow.array[this.nb++] = row; }
  freeze(b, scale) { // the animal is replaced by its bones, pressed flat and scaled about its feet
    this.n[0]--; const row = this.count - 1, D = b.rows = this.data.slice(row * W * 4, (row + 1) * W * 4); b.y0 = b.y;
    for (let i = 0; i < PAR; i++) { D[i * 4] = b.x + (D[i * 4] - b.x) * scale; D[i * 4 + 1] = b.y + (D[i * 4 + 1] - b.y) * scale; D[i * 4 + 2] = 0.05 + (D[i * 4 + 2] - b.z) * 0.16 * scale; D[i * 4 + 3] *= scale; }
    D[(PAR + 3) * 4] *= scale; D[(PAR + 3) * 4 + 1] *= scale; this.data.set(D, row * W * 4); this.bones.geometry.attributes.aRow.array[this.nb++] = row;
  }

  end() {
    this.tex.needsUpdate = true; const B = this.bones; B.geometry.instanceCount = this.nb; B.visible = this.nb > 0; B.geometry.attributes.aRow.needsUpdate = true;
    this.cast.geometry.instanceCount = this.nc; this.cast.geometry.attributes.aRow.needsUpdate = true;
    this.geo.forEach((g, i) => { g.instanceCount = this.n[i]; this.meshes[i].visible = this.n[i] > 0; g.attributes.aRow.needsUpdate = true; });
  }
}

