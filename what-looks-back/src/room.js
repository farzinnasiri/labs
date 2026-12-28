import * as T from 'three';
import { COMMON, SUN } from './glsl.js';

const VS = /* glsl */`
#ifdef LM
attribute vec2 uv1;varying vec2 vL;
#else
attribute vec4 color;varying vec4 vL;
#endif
uniform float uMir;varying vec3 vP,vN;varying vec2 vUv;
void main(){vUv=uv;
#ifdef LM
vL=uv1;
#else
vL=color;
#endif
vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vN=mat3(modelMatrix)*normal;w.z*=uMir;gl_Position=projectionMatrix*viewMatrix*w;}`;

const FS = /* glsl */`
#define SOFT
#ifdef GILT
#define LIM 60.
#else
#define LIM 3.
#endif
${COMMON}${SUN}
uniform sampler2D map,nmap,lm;uniform vec3 uScale,uFlame,uCandle,uMoon,uGlow,uCam,tint;uniform float uMir,uTime;varying vec3 vP,vN;varying vec2 vUv;
#ifdef LM
varying vec2 vL;
#else
varying vec4 vL;
#endif
vec3 spec(vec3 N,vec3 V,vec3 L,vec3 f0,float r){vec3 H=normalize(V+L+1e-5);float nh=max(dot(N,H),0.),nl=max(dot(N,L),0.),nv=max(dot(N,V),.05);float a=r*r,a2=a*a;float d=nh*nh*(a2-1.)+1.;float D=a2/(PI*d*d);float k=(r+1.)*(r+1.)/8.;float G=1./((nl*(1.-k)+k)*(nv*(1.-k)+k)*4.);return min(D*G*nl,30.)*(f0+(1.-f0)*pow(clamp(1.-dot(H,V),0.,1.),5.));}
void main(){
 if(uMir<0.&&vP.z<.012)discard;
 vec3 cam=vec3(uCam.xy,uCam.z*uMir);vec3 V=normalize(cam-vP);
#ifdef LM
 vec3 b=texture2D(lm,vL).rgb;vec3 N=normalize(cross(dFdx(vP),dFdy(vP)));
#else
 vec3 b=vL.rgb;vec3 N=normalize(vN+vec3(0.,1e-5,0.));
#endif
 if(dot(N,V)<0.)N=-N;
 vec3 alb=tint;
#ifdef MAP
 vec4 tx=texture2D(map,vUv);if(tx.a<.4)discard;alb*=tx.rgb;
#endif
 vec3 G=N;
#ifdef NMAP
 vec3 q0=dFdx(vP),q1=dFdy(vP);vec2 s0=dFdx(vUv),s1=dFdy(vUv);vec3 q1p=cross(q1,N),q0p=cross(N,q0);vec3 Tn=q1p*s0.x+q0p*s1.x,Bn=q1p*s0.y+q0p*s1.y;float dt=max(dot(Tn,Tn),dot(Bn,Bn));float sc=dt==0.?0.:inversesqrt(dt);vec3 mn=texture2D(nmap,vUv).xyz*2.-1.;mn.xy*=1.05;G=normalize(Tn*(mn.x*sc)+Bn*(mn.y*sc)+N*mn.z);
#endif
 b=max(b,vec3(0.));vec3 L=pow(b,vec3(1.75))*uScale;float occ=clamp(b.r*b.r,0.,1.);
#ifdef LM
 if(vP.x<-3.6)L.b*=.22;
#endif
 vec3 fd=uFlame-vP;float d2=dot(fd,fd);vec3 lc=fd/sqrt(d2),lg=normalize(vec3(0.,1.9,0.)-vP),lm_=normalize(vec3(-.62,.62,-.48));
 float at=1./(d2+.18);float kg=clamp(1.+1.4*(dot(G,lg)-dot(N,lg)),.1,2.2),km=clamp(1.+1.5*(dot(G,lm_)-dot(N,lm_)),.1,2.);
#ifdef GILT
 {vec2 h=vec2(fbm(vP.xy*60.+vP.z*50.),fbm(vP.yx*60.+vP.z*50.+9.))-.47;G=normalize(G+vec3(h.x,h.y,0.)*.20);}
#endif
 vec3 irr=uCandle*(max(dot(G,lc),0.)*at*(.25+.75*occ)*1.5+.010*occ)+uGlow*L.g*kg+uMoon*(L.b*km*2.3+.060*occ);
 vec3 c=vec3(0.);float sm=sunMask(vP);vec3 ls=normalize(uSunP-vP);irr+=uSunC*uSunI*sm*max(dot(G,ls),0.);
#ifdef GILT
 // old gold leaf: bright where hands and cloths reached it, umber in the hollows
 float n=fbm(vP.xy*22.+vP.z*31.);float ao=occ;float wear=clamp(.40*n+.72*b.r+.10,0.,1.);
 vec3 gold=mix(vec3(.13,.052,.018),mix(vec3(.62,.33,.09),vec3(1.0,.70,.30),smoothstep(.70,.95,wear)),smoothstep(.38,.68,wear));float r=mix(.62,.30,smoothstep(.45,.9,wear))+.06*n;
 // the inscription runs over dark blue enamel, sown with small stars below the arch
 float od=glassD(vP.xy);float en=smoothstep(.108,.113,od)*smoothstep(.236,.231,od)*step(.045,vP.z);vec2 sc=vP.xy*11.;vec2 sq=fract(sc)-.5;float st=step(vP.y,1.93)*smoothstep(.16,.05,abs(sq.x)*abs(sq.y)*14.+length(sq)*.55)*step(.45,hash(floor(sc)));en*=1.-st;gold=mix(gold,vec3(.012,.016,.040),en);r=mix(r,.34,en);
 alb=mix(gold*.10,vec3(.010,.014,.034),en);vec3 f0=mix(gold,vec3(.05),en);
 c+=uCandle*spec(G,V,lc,f0,r)*at*.85*(.1+.9*ao);
 c+=uMoon*spec(G,V,normalize(vec3(.62,.62,.52)),f0,r+.08)*.12*ao+uMoon*spec(G,V,normalize(vec3(-.85,.42,.35)),f0,r+.05)*.22*ao;
 c+=uSunC*uSunI*sm*spec(G,V,ls,f0,r)*.5;
 vec3 R=reflect(-V,G);float up=R.y*.5+.5;
 // what the leaf mirrors: a dark hall, a row of blue windows on one side, the lantern's warmth on the other
 float win=smoothstep(.45,.9,-R.x)*smoothstep(-.1,.35,R.y)*(.5+.5*smoothstep(-.2,.6,sin(atan(R.z,R.x)*9.)));
 vec3 env=uMoon*(.045*up+.55*win+.20*pow(max(dot(R,normalize(vec3(.7,.5,.5))),0.),5.))+uCandle*(.016+.10*pow(max(dot(R,lc),0.),4.)*min(at,1.5))+uGlow*(.16*smoothstep(-.2,-1.,R.z)+.05*up+.10);
 c+=env*f0*(.12+.88*ao);
#endif
 c+=alb*irr;
#ifndef GILT
 {float r=.50;c+=uCandle*spec(G,V,lc,vec3(.04),r)*at*occ*.8+uGlow*spec(G,V,lg,vec3(.04),.45)*L.g*.8+uMoon*spec(G,V,lm_,vec3(.04),.45)*L.b*.7+uSunC*uSunI*sm*spec(G,V,ls,vec3(.04),.45)*.5;}
#endif
 gl_FragColor=vec4(clamp(c,0.,uMir<0.?10.:LIM),1.);}`;

export function buildHall(gltf, tex, meta, U) {
  const g = new T.Group(), tints = { floor: 0x8d8c94, wall: 0x9a968f, trim: 0xa9a49a };
  const list = []; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse((o) => o.isMesh && list.push(o));
  for (const o of list) {
    const lm = !!o.geometry.attributes.uv1, n = o.material.name || '', arch = tex[n], map = arch || o.material.map, nmap = arch ? tex[n + '_n'] : o.material.normalMap;
    const defines = {}; if (lm) defines.LM = 1; if (map) defines.MAP = 1; if (nmap) defines.NMAP = 1; if (n === 'gilt') defines.GILT = 1;
    for (const t of [map, nmap]) if (t) { t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; }
    o.material = new T.ShaderMaterial({ defines, vertexShader: VS, fragmentShader: FS, side: T.DoubleSide, uniforms: { ...U, map: { value: map || null }, nmap: { value: nmap || null }, lm: { value: tex.lm }, uScale: { value: new T.Vector3(...meta.scale) }, tint: { value: new T.Color(arch ? tints[n] : n === 'stone' ? 0x4a4742 : /statue/.test(n) ? 0xa8a49c : 0xffffff) } } });
    o.frustumCulled = false; o.matrixAutoUpdate = false;
  }
  g.add(gltf.scene);
  // the night outside
  const sky = (w, h, x, y, z, ry) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.ShaderMaterial({ side: T.DoubleSide, uniforms: U, vertexShader: 'uniform float uMir;varying vec3 p;void main(){vec4 w=modelMatrix*vec4(position,1.);p=w.xyz;w.z*=uMir;gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: `${COMMON}uniform vec3 uMoon;uniform float uMir,uTime;varying vec3 p;void main(){if(uMir<0.&&p.z<0.)discard;vec2 q=vec2(p.x+p.z*.7,p.y);float c=fbm(q*vec2(.9,1.6)+vec2(uTime*.012,3.));float d=length(q-vec2(-2.75,3.9));vec3 s=uMoon*(.20+.50*smoothstep(.35,.8,c))*(.5+.16*p.y)+uMoon*(2.2*smoothstep(.17,.15,d)+.55*exp(-d*1.7))*(1.-.55*smoothstep(.4,.75,c));gl_FragColor=vec4(s,1.);}` })); m.position.set(x, y, z); m.rotation.y = ry; m.frustumCulled = false; g.add(m); };
  sky(12, 9, 0, 3, -2.3, 0); sky(16, 9, -5.2, 3, 6, Math.PI / 2);
  return g;
}

// Raised letters that climb the arch. Each is its own small plate, so it can turn over.
export function makeInscription(text, atlas, U) {
  const geo = new T.InstancedBufferGeometry(), q = new T.PlaneGeometry(1, 1); geo.index = q.index; geo.attributes.position = q.attributes.position; geo.attributes.uv = q.attributes.uv;
  const n = text.length, pos = new Float32Array(n * 4), uvw = new Float32Array(n * 4), st = new Float32Array(n * 2); const R = 1.2426 + 0.172, C = 0.3226, e = Math.acos(C / R), half = R * e, H = 0.135; const items = [];
  let w = 0; const adv = [...text].map((c) => atlas.g[c].w * H * 1.0 + 0.012); w = adv.reduce((a, b) => a + b, 0); let s = -w / 2;
  [...text].forEach((c, i) => { const m = s + adv[i] / 2; s += adv[i]; const sg = Math.sign(m) || 1, a = e - (Math.abs(m) / half) * e, x = sg * (-C + R * Math.cos(Math.max(a, -1))), y = 2.10 + R * Math.sin(a), ang = -sg * (Math.PI / 2 - a); pos.set([x, y, ang, atlas.g[c].w * H], i * 4); uvw.set([atlas.g[c].u0, 0, atlas.g[c].u1, 1], i * 4); st.set([Math.PI, 0], i * 2); items.push({ x, y, turn: 0, heat: 0, c }); });
  geo.setAttribute('ip', new T.InstancedBufferAttribute(pos, 4)); geo.setAttribute('iu', new T.InstancedBufferAttribute(uvw, 4)); const sa = new T.InstancedBufferAttribute(st, 2); geo.setAttribute('is', sa); geo.instanceCount = n;
  const m = new T.Mesh(geo, new T.ShaderMaterial({ side: T.DoubleSide, transparent: true, uniforms: { ...U, tA: { value: atlas.tex }, uH: { value: H } }, vertexShader: 'attribute vec4 ip,iu;attribute vec2 is;uniform float uH;varying vec2 u;varying vec3 vP;varying float hot,lit;void main(){vec3 p=vec3(position.x*ip.w,position.y*uH,0.);float c=cos(is.x),s=sin(is.x);p=vec3(p.x*c,p.y,p.x*s);float a=cos(ip.z),b=sin(ip.z);p.xy=vec2(p.x*a-p.y*b,p.x*b+p.y*a);vP=p+vec3(ip.xy,.074);hot=is.y;lit=abs(c);u=mix(iu.xy,iu.zw,uv);gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}', fragmentShader: `uniform sampler2D tA;uniform vec3 uFlame,uCandle,uMoon;varying vec2 u;varying vec3 vP;varying float hot,lit;void main(){float t=texture2D(tA,u).r;float a=smoothstep(.35,.6,t);if(a<.02)discard;vec3 d=uFlame-vP;float at=1./(dot(d,d)+.12);vec3 g=vec3(1.,.72,.32);vec3 c=g*(uCandle*at*.16+uMoon*.30+uCandle*.022)*(.6+.4*lit)+vec3(1.,.62,.24)*hot*2.6;gl_FragColor=vec4(c,a);}` }));
  m.frustumCulled = false; m.renderOrder = 4; return { mesh: m, items, set() { items.forEach((q, i) => { sa.array[i * 2] = Math.PI * (1 - q.turn); sa.array[i * 2 + 1] = q.heat; }); sa.needsUpdate = true; } };
}
