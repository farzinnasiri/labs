import * as T from 'three';
import { COMMON, SUN } from './glsl.js';

const VS = /* glsl */`
#ifdef LM
attribute vec2 uv1;
#else
attribute vec4 color;
#endif
uniform float uMir;varying vec3 vP,vN;varying vec2 vUv;
#ifdef LM
varying vec2 vL;
#else
varying vec4 vL;
#endif
void main(){vUv=uv;
#ifdef LM
vL=uv1;
#else
vL=color;
#endif
vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vN=mat3(modelMatrix)*normal;w.z*=uMir;gl_Position=projectionMatrix*viewMatrix*w;}`;

const FS = /* glsl */`
#define SOFT
${COMMON}${SUN}
uniform sampler2D map,nmap,lm;uniform vec3 uScale,uFlame,uCandle,uMoon,uGlow,uCam,tint;uniform float uMir,uPick,uTime;
varying vec3 vP,vN;varying vec2 vUv;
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
 vec3 b=vL.rgb;float occ=clamp(vL.a,0.,1.);vec3 N=normalize(vN+vec3(0.,1e-5,0.));
#endif
 if(dot(N,V)<0.)N=-N;
 vec3 alb=tint;
#ifdef MAP
 vec4 tx=texture2D(map,vUv);if(tx.a<.4)discard;alb*=tx.rgb;
#endif
 vec3 G=N;
#ifdef NMAP
 vec3 q0=dFdx(vP),q1=dFdy(vP);vec2 s0=dFdx(vUv),s1=dFdy(vUv);vec3 q1p=cross(q1,N),q0p=cross(N,q0);vec3 Tn=q1p*s0.x+q0p*s1.x,Bn=q1p*s0.y+q0p*s1.y;float dt=max(dot(Tn,Tn),dot(Bn,Bn));float sc=dt==0.?0.:inversesqrt(dt);vec3 mn=texture2D(nmap,vUv).xyz*2.-1.;mn.xy*=1.5;G=normalize(Tn*(mn.x*sc)+Bn*(mn.y*sc)+N*mn.z);
#endif
 b=max(b,vec3(0.));vec3 L=pow(b,vec3(1.62))*uScale;
 vec3 lc=normalize(uFlame-vP),lm_=normalize(vec3(0.,1.4,0.)-vP),lo=normalize(vec3(-.5,.62,-1.));
 float kc=clamp(1.+1.6*(dot(G,lc)-dot(N,lc)),.1,2.2),kg=clamp(1.+1.4*(dot(G,lm_)-dot(N,lm_)),.1,2.2),km=clamp(1.+1.5*(dot(G,lo)-dot(N,lo)),.1,2.);
#ifdef GILT
 L.r=mix(L.r,uScale.r*.20*occ/(.35+dot(uFlame-vP,uFlame-vP)*.5),.45);
 {vec2 h=vec2(fbm(vP.xy*70.+vP.z*50.),fbm(vP.yx*70.+vP.z*50.+9.))-.47;G=normalize(G+vec3(h.x,h.y,0.)*.9);}
#endif
 vec3 irr=uCandle*L.r*kc+uGlow*L.g*kg+uMoon*L.b*km;
#ifndef LM
#ifndef GILT
 L*=.45+.55*occ;
#endif
#endif
 vec3 c=vec3(0.);float sm=sunMask(vP);vec3 ls=normalize(uSunP-vP);
 irr+=uSunC*uSunI*sm*max(dot(G,ls),0.);
#ifdef GILT
 // worn gold leaf over dark gesso
 float wear=fbm(vP.xy*26.+vP.z*31.)*.72+.28*fbm(vP.yx*130.+vP.z*90.);float ao=occ*occ;wear=wear*.62+.42*occ;vec3 gold=mix(vec3(.115,.045,.022),mix(vec3(.44,.225,.075),vec3(.86,.56,.23),smoothstep(.62,.86,wear)),smoothstep(.36,.60,wear));float r=mix(.66,.24,smoothstep(.42,.82,wear))+.1*hash(floor(vP.xy*240.));
 alb=gold*.15*(.25+.75*ao);vec3 f0=gold;float dc=length(uFlame-vP);
 c+=uCandle*spec(G,V,lc,f0,r)*.21/(dc*dc+.12)*smoothstep(0.,.16,b.r)*(.15+.85*ao);
 c+=uMoon*spec(G,V,normalize(vec3(-.75,.5,.45)),f0,r+.1)*.020;
 c+=uSunC*uSunI*sm*spec(G,V,ls,f0,r)*.5;
 vec3 R=reflect(-V,G);float up=R.y*.5+.5;vec3 env=uCandle*(.055*smoothstep(.3,-1.,R.x)*(.4+up)+.010)+uMoon*(.05*up+.16*pow(max(dot(R,normalize(vec3(.75,.45,.55))),0.),6.))+uGlow*.16*smoothstep(-.2,-1.,R.z)+uGlow*.05*up;
 c+=env*f0*(.25+.75*ao);
#endif
 c+=alb*irr;
#ifndef GILT
 {float r=.55;vec3 R=normalize(vec3(uFlame-vP));c+=uCandle*spec(G,V,lc,vec3(.04),r)*L.r*.5+uGlow*spec(G,V,lm_,vec3(.04),.5)*L.g*.7+uSunC*uSunI*sm*spec(G,V,ls,vec3(.04),.5)*.4;}
#endif
 c+=uPick*alb*vec3(1.,.62,.28)*(.5+.5*pow(clamp(1.-dot(N,V),0.,1.),2.));
 gl_FragColor=vec4(clamp(c,0.,uMir<0.?10.:60.),1.);}`;

export function buildRoom(gltf, tex, meta, U, extra = false) {
  const g = new T.Group(); const things = {};
  const tints = { floor: 0xa89a90, plaster: 0x9a9088, roof: 0x8f7c6c, beam: 0x9c8672 };
  const mk = (m, lm) => {
    const n = m.name || '', gilt = n === 'gilt', wax = n === 'wax';
    const map = lm ? tex[n] : m.map, nmap = lm ? tex[n + '_n'] : m.normalMap;
    const defines = {}; if (lm) defines.LM = 1; if (map) defines.MAP = 1; if (nmap) defines.NMAP = 1; if (gilt) defines.GILT = 1;
    if (map) { map.wrapS = map.wrapT = T.RepeatWrapping; map.anisotropy = 8; }
    if (nmap) nmap.wrapS = nmap.wrapT = T.RepeatWrapping;
    return new T.ShaderMaterial({ defines, vertexShader: VS, fragmentShader: FS, side: T.DoubleSide, uniforms: { ...U, map: { value: map || null }, nmap: { value: nmap || null }, lm: { value: tex.lm }, uScale: { value: new T.Vector3(...meta.scale) }, uPick: { value: 0 }, tint: { value: new T.Color(lm ? tints[n] || 0xffffff : wax ? 0xd8c090 : map ? 0xffffff : 0x6b4c33) } } });
  };
  const list = []; gltf.scene.updateMatrixWorld(true); gltf.scene.traverse((o) => o.isMesh && list.push(o));
  for (const o of list) {
    const lm = !!o.geometry.attributes.uv1;
    o.material = mk(o.material, lm); o.frustumCulled = false; o.matrixAutoUpdate = false;
    let r = o; while (r.parent && r.parent !== gltf.scene) r = r.parent;
    const key = /ship/.test(r.name) ? 'ship' : /suitcase/.test(r.name) ? 'suitcase' : /Ukulele/i.test(r.name) ? 'ukulele' : null;
    if (key) (things[key] ||= { meshes: [], box: new T.Box3() }).meshes.push(o), things[key].box.expandByObject(o);
  }
  g.add(gltf.scene);
  if (extra) return { group: g, things };
  // night outside the round window
  const [wx, wy, wr] = meta.window;
  const sky = new T.Mesh(new T.PlaneGeometry(4, 3), new T.ShaderMaterial({ uniforms: U, vertexShader: 'uniform float uMir;varying vec2 u;void main(){u=uv;vec4 w=modelMatrix*vec4(position,1.);w.z*=uMir;gl_Position=projectionMatrix*viewMatrix*w;}', fragmentShader: `${COMMON}uniform vec3 uMoon;uniform float uMir;varying vec2 u;void main(){if(uMir<0.)discard;float c=fbm(u*vec2(7.,5.)+3.);gl_FragColor=vec4(uMoon*(.10+.24*smoothstep(.35,.75,c))*(.6+u.y),1.);}` }));
  sky.position.set(wx, wy, -1.1); sky.frustumCulled = false; g.add(sky);
  return { group: g, things };
}
