import * as THREE from 'three';
import { material } from './glsl.js';
// A skeleton for any body, read from the same joints as its skin: long neck, short flipper, tall sail spines, thick or thin
// limb bones all come from the animal that died there.
function geometry(MAX) {
  const part = [], uv = [], idx = [];
  const tube = (kind, id, sub, R, S) => { const b = part.length / 3; for (let i = 0; i <= R; i++) for (let j = 0; j <= S; j++) { part.push(kind, id, sub); uv.push(i / R, j / S); } for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) { const a = b + i * (S + 1) + j, c = a + S + 1; idx.push(a, a + 1, c, a + 1, c + 1, c); } };
  for (let i = 0; i < 40; i++) { tube(0, i, 0, 5, 7); tube(1, i, 0, 4, 5); }
  for (let i = 0; i < 10; i++) for (let s = 0; s < 2; s++) tube(2, i, s, 10, 5);
  for (let l = 0; l < 8; l++) { for (let b = 0; b < 3; b++) tube(3, l, b, 10, 7); for (let t = 0; t < 4; t++) tube(4, l, t, 9, 5); tube(5, l, 0, 5, 7); }
  tube(6, 0, 0, 16, 16); tube(7, 0, 0, 10, 8); for (let i = 0; i < 11; i++) tube(8, i, 0, 3, 5);
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(part.length), 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 3)); g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const row = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1); row.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aRow', row); g.instanceCount = 0; return g;
}
export function bones(scene, uniforms, MAX) {
  const mesh = new THREE.Mesh(geometry(MAX), material({ uniforms, side: THREE.DoubleSide, vertexShader: /* glsl */ `in vec3 aPart; in vec2 aUv; in float aRow; uniform sampler2D uData; out vec3 vP, vN, vH; out vec2 vU; flat out float vK, vRow;
    vec4 T(int i){ return texelFetch(uData, ivec2(i, int(aRow)), 0); }
    vec4 at(float u, out vec3 t){ int i = int(clamp(floor(u), 0., 9.)); vec4 a = T(i), b = T(i+1), z = T(max(i-1,0)), y = T(min(i+2,11)); float f = u - float(i); vec4 c = .5*((2.*a) + (b - z)*f + (2.*z - 5.*a + 4.*b - y)*f*f + (3.*a - z - 3.*b + y)*f*f*f); t = normalize(mix(b.xyz - z.xyz, y.xyz - a.xyz, f)); c.w = mix(a.w, b.w, f); return c; }
    void main(){
      int k = int(aPart.x + .5), id = int(aPart.y + .5), sub = int(aPart.z + .5); float v = aUv.x, a = aUv.y*6.28318; vec4 g1 = T(45), g2 = T(46), g3 = T(47), fr = T(48); float S = g3.x; vec3 F = vec3(fr.x,0.,fr.y), Z = vec3(0,0,1), t; vec3 p = vec3(0), n = vec3(0,0,1); vH = vec3(9.);
      if (k <= 1) { float u = mix(.05, 9.75, float(id)/39.); vec4 c = at(u, t); vec3 up = normalize(vec3(-t.y, t.x, 0.)); if (up.y < 0.) up = -up; float r = c.w*.20 + S*.034, gap = length(at(min(u + .249, 9.99), t).xyz - c.xyz); at(u, t); float hl = max(r*.62, gap*.40);
        if (k == 0) { float th = v*3.14159; n = t*cos(th) + (up*cos(a) + Z*sin(a))*sin(th); float waist = .78 + .3*abs(cos(th)); p = c.xyz + t*cos(th)*hl + (up*cos(a) + Z*sin(a))*sin(th)*r*waist; }
        else { float q = clamp((u - 3.2)/4.15, 0., 1.), prof = pow(sin(3.14159*pow(q,.85)), .7); float len = r*(1.3 + .9*smoothstep(3.,5.,u)*smoothstep(8.5,7.,u)) + S*g2.y*2.35*prof*step(.12, g2.y); float w = r*mix(.42,.16,v)*(1. + .5*smoothstep(.8,1.,v)); vec3 d = normalize(up - t*.22); p = c.xyz + up*r*.5 + d*len*v + (t*cos(a)*1.3 + Z*sin(a))*w; n = t*cos(a) + Z*sin(a); } }
      else if (k == 2) { float u = mix(4.25, 7.25, float(id)/9.); vec4 c = at(u, t); vec3 up = normalize(vec3(-t.y, t.x, 0.)); if (up.y < 0.) up = -up; float s = sub == 0 ? 1. : -1.; float L = 1. - .35*pow(abs(float(id)/9. - .62)*1.7, 2.); float an = mix(1.5, -1.25*L, v), an2 = an - .02; float rr = c.w*.92;
        vec3 o = c.xyz - up*c.w*.12, q0 = o + (up*sin(an) + Z*s*cos(an))*rr - t*v*v*c.w*.55, tn = normalize((up*cos(an) - Z*s*sin(an))*-1. - t*v*.8); vec3 e1 = normalize(cross(tn, Z + t*.01)), e2 = cross(tn, e1); float w = S*.034*(1.15 - .5*v); n = e1*cos(a) + e2*sin(a); p = q0 + n*w; }
      else if (k == 3 || k == 4 || k == 5) { int j = 12 + id*4; vec4 h = T(j); if (h.w < .004) { gl_Position = vec4(2.,2.,2.,1.); return; }
        if (k == 3) { vec4 A = T(j+sub), B = T(j+sub+1); t = normalize(B.xyz - A.xyz + vec3(0,1e-4,0)); vec3 e1 = normalize(cross(t, Z)), e2 = cross(e1, t); float en = pow(abs(v*2.-1.), 3.5), r = mix(A.w, B.w, v)*(sub == 0 ? .30 : .36)*(1. + .95*en) + S*.012; n = normalize(e1*cos(a) + e2*sin(a) + t*(v-.5)*en*1.6); p = mix(A.xyz, B.xyz, mix(.04, .96, v)) + (e1*cos(a) + e2*sin(a))*r*sqrt(max(0., 1. - pow(abs(v*2.-1.), 14.))); }
        else if (k == 4) { vec4 A = T(j+2), B = T(j+3); float fin = g2.x, sp = (float(sub) - 1.5); vec3 fw = normalize(B.xyz - A.xyz + F*.6 - vec3(0,fin*.8,0)), dn = vec3(-fw.y, fw.x, 0.); vec3 d = normalize(fw + dn*sp*mix(.20,.24,fin)); float len = A.w*1.5 + S*(.10 + .95*fin*(1. - .1*sp*sp)); vec3 e1 = vec3(-d.y, d.x, 0.); float seg = .72 + .5*pow(abs(sin(v*3.14159*3.)), .6)*-.45 + .2; float w = (B.w*.26 + S*.012)*seg*(1.-.55*v); n = e1*cos(a) + Z*sin(a); p = A.xyz + dn*sp*B.w*.45 + d*len*v + n*w; }
        else { vec4 c = at(id < 2 ? 7.2 : 4.1, t); vec3 up = c.xyz - h.xyz; float l = length(up); t = up/l; vec3 e1 = normalize(vec3(-t.y, t.x, 0.)); float w = S*(.05 + .11*sin(v*2.6)); n = normalize(e1*cos(a)*.4 + Z*sin(a)); p = h.xyz + t*l*v*.9 + e1*cos(a)*w + Z*sin(a)*S*.025; } }
      else if (k == 6 || k == 7) { vec4 sk = T(10), sn = T(11); vec3 hf = normalize(sn.xyz - sk.xyz), hu = normalize(vec3(-hf.y, hf.x, 0.)); if (hu.y < 0.) hu = -hu; float hr = sk.w, L = length(sn.xyz - sk.xyz) + sn.w*.9 + hr*.75;
        if (k == 6) { float th = v*3.14159, x = (1. - cos(th))*.5; float hgt = mix(.74, .30, smoothstep(.28,.95,x))*pow(sin(th), .55), ctr = mix(.10, -.10, smoothstep(.2,.9,x)); p = sk.xyz - hf*hr*.75 + hf*L*x + hu*(ctr + sin(a)*hgt)*hr + Z*cos(a)*hgt*hr*.62; n = normalize(hu*sin(a) + Z*cos(a)*1.4 - hf*cos(th)*.7); vH = vec3(x, sin(a)*hgt, cos(a)); }
        else { float x = mix(.22, .93, v); p = sk.xyz - hf*hr*.75 + hf*L*x - hu*hr*(mix(.62,.50,v) + .10*sin(v*3.1)) + (hu*sin(a)*mix(.15,.07,v) + Z*cos(a)*.10)*hr*sqrt(max(0.,1.-pow(abs(v*2.-1.),8.))); n = normalize(hu*sin(a) + Z*cos(a)); } }
      else { float u = mix(1.6, 8.6, float(id)/10.); vec4 c = at(u, t); float h = smoothstep(.12,.9,g1.w)*S*.8*(.45+.75*sin(3.14*(float(id)+.7)/11.5)); if (h < .03*S) { gl_Position = vec4(2.,2.,2.,1.); return; } vec3 up = normalize(vec3(-t.y,t.x,0.)); if (up.y<0.) up=-up; float w = (1.-v)*h*.5; p = c.xyz + up*(c.w*.8 + v*h) + t*cos(a)*w + Z*sin(a)*w*.3; n = normalize(t*cos(a)*.5 + Z*sin(a) + up*.3); }
      vP = p; vN = n; vK = aPart.x; vU = aUv; vRow = aRow; gl_Position = projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: /* glsl */ `in vec3 vP, vN, vH; in vec2 vU; flat in float vK, vRow; uniform sampler2D uData;
    void main(){ vec4 st = texelFetch(uData, ivec2(49, int(vRow)), 0); float d = st.z, kin = texelFetch(uData, ivec2(47, int(vRow)), 0).z; vec2 q = vP.xy + vRow*3.7; float g = fbm2(q*5.), f = fbm2(q*17.), z = vP.z;
      if (z < -.01 + .10*smoothstep(.52,.74,g) + .02*f + (1. - st.x)*(.10 + .30*g)) discard;                                                  // stone still covering part of it
      vec3 n = normalize(vN); if (n.z < 0.) n = -n; n = normalize(n + vec3(f-.47, fbm2(q*17.+9.)-.47, 0.)*.9);
      float crack = smoothstep(.030,.0,abs(vnoise(q*6.+f*1.5)-.5)) ; vec3 c = mix(vec3(.34,.25,.17), vec3(.72,.62,.48), smoothstep(.25,.75,g*.6+f*.5)); c = mix(c, vec3(.33,.20,.12), smoothstep(.58,.75,f)*.6); c *= 1. - .55*crack;
      if (vK > 5.5 && vK < 6.5) { float eye = length((vH.xy - vec2(.36,.20))/vec2(.115,.25)), nos = length((vH.xy - vec2(.86,.06))/vec2(.045,.09)), fen = length((vH.xy - vec2(.62,.06))/vec2(.07,.12)); float hole = max(max(smoothstep(1.,.78,eye), smoothstep(1.,.7,nos)), smoothstep(1.,.7,fen)*.8); c = mix(c, vec3(.035,.02,.013), hole); c *= 1. - .5*smoothstep(1.35,1.,eye)*(1.-hole); float jaw = smoothstep(.03,.0,abs(vH.y + .30)); c *= 1. - .3*jaw; }
      vec3 L = normalize(vec3(uSun.x*1.1, .75, .42)); float nl = max(0., dot(n, L)), edge = smoothstep(.0,.10, z)*.6 + .4;
      c = mix(c, c*vec3(1.25,1.02,.72)+vec3(.05,.03,.0), kin); vec3 o = c*(vec3(1.10,.85,.62)*uNight*(.25 + nl)*(.7+.5*kin) + uSunCol*nl*.85 + mix(uSkyLow, uSkyTop, .5)*.45 + uBounce*.4)*mix(.25,1.,smoothstep(.0,.6,n.z))*edge; o *= mix(1., .30, smoothstep(4., 13., d)); outColor = vec4(o, 1.); }` }));
  mesh.frustumCulled = false; scene.add(mesh); return mesh;
}
