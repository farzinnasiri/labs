import * as T from 'three';
import { COMMON } from './glsl.js';
import { Figure } from './figures.js';

const VS = /* glsl */`
#include <common>
#include <skinning_pars_vertex>
varying vec3 vP,vN;varying vec2 vUv;uniform vec2 uSqueeze;uniform float uLift;
void main(){vUv=uv;
#include <beginnormal_vertex>
#ifdef USE_SKINNING
#include <skinbase_vertex>
#include <skinnormal_vertex>
#endif
#include <begin_vertex>
#ifdef USE_SKINNING
#include <skinning_vertex>
#endif
vec4 w=modelMatrix*vec4(transformed,1.);vN=mat3(modelMatrix)*objectNormal;w.z=-w.z;vN.z=-vN.z;w.xyz*=1.+uSqueeze.x;w.x*=1.+uSqueeze.y;w.y+=uLift;vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`;
const FS = /* glsl */`
${COMMON}
uniform sampler2D map;uniform vec3 tint,uFlame,uCandle,uMoon,uCam,uVSun,uVSunDir,uHaze;uniform vec3 uSH[9];uniform float uWorld,uHair,uHazeK,uGrass,uSkin;varying vec3 vP,vN;varying vec2 vUv;
vec3 sh(vec3 n){return max(vec3(0.),uSH[0]*.886227+2.*.511664*(uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x)+2.*.429043*(uSH[4]*n.x*n.y+uSH[5]*n.y*n.z+uSH[7]*n.x*n.z)+uSH[6]*(.743125*n.y*n.y-.247708)+uSH[8]*.429043*(n.x*n.x-n.z*n.z));}
void main(){vec4 t=vec4(1.);
#ifdef MAP
t=texture2D(map,vUv);
#endif
#ifdef HAIR
 if(t.a<.42)discard;
#endif
 vec3 a=t.rgb*tint;vec3 V=normalize(uCam-vP),N=normalize(vN+vec3(0.,1e-5,0.));if(dot(N,V)<0.)N=-N;float fr=clamp(1.-dot(N,V),0.,1.);vec3 c;
 if(uWorld<.5){ // the attic, seen in the glass: candle on the visitor's side of it
  vec3 f=vec3(uFlame.xy,-uFlame.z);vec3 d=f-vP;float r2=dot(d,d);vec3 L=d/sqrt(r2);float nl=max(dot(N,L)*.85+.15,0.);
  float g=dot(a,vec3(.33));a=mix(a,vec3(g)*vec3(1.,.9,.8),.5)*.55;a=min(a,vec3(.060))*(uSkin<-.5?1.:mix(.42,1.,smoothstep(.885,.90,vP.y+.012*vnoise(vP.xz*30.))));if(uSkin<.5){vec2 w=vec2(fbm(vP.xy*vec2(17.,9.)+vP.z*6.)-.47,fbm(vP.yx*vec2(15.,8.)+vP.z*6.+4.)-.47);N=normalize(N+vec3(w,0.)*.95);nl=max(dot(N,L)*.85+.15,0.);}else a=vec3(.105,.07,.05)*mix(1.,.16,smoothstep(1.24,1.33,vP.y)*smoothstep(-.22,-.34,vP.z));float wrap=pow(nl,1.6);float edge=pow(fr,2.2)*smoothstep(-.1,.7,dot(N,normalize(vec3(L.x,.15,-.2))));
  float side=pow(max(dot(N,normalize(vec3(L.x,L.y*.5,L.z*.35))),0.),1.4);c=a*(uCandle*(side*.40/(r2+.35)*mix(1.,.26,smoothstep(1.36,1.46,vP.y))+.016)+uMoon*(uSkin>.5?.10:.05)*(.4+.6*max(N.y,0.)));c+=uCandle*edge*.05/(r2+.5)*(.2+a);float mr=pow(fr,2.4)*smoothstep(-.15,.6,dot(N,normalize(vec3(.85,.55,-.15))));c+=vec3(.50,.66,1.)*mr*(.050+.075*uHair)*uMoon.b;c+=uCandle*pow(fr,2.6)*smoothstep(.1,.8,-N.x)*(.010+.012*uHair);
 }else{
  float gr=uGrass>.1?.35+.65*vnoise(vec2(vP.x*150.,vP.z*40.))*(.6+.8*vnoise(vP.xz*9.)):.7+.6*vnoise(vP.xz*14.);if(vP.y<uGrass*gr)discard;
  vec3 L=uVSunDir;vec3 amb=sh(N)/PI;amb=mix(amb,vec3(dot(amb,vec3(.33))),.4);float lo=smoothstep(0.,.55,vP.y);
  a=min(a,vec3(.20));c=mix(vec3(dot(a,vec3(.33))),a,.6)*amb*.20*(.65+.35*lo);c+=uVSun*a*pow(max(dot(N,normalize(L+vec3(0.,.9,0.))),0.),2.)*.10;
  float dist=length(uCam-vP);float h=1.-exp(-max(dist-4.,0.)*uHazeK*1.6);c=mix(c,uHaze*.9,h);
 }
 gl_FragColor=vec4(clamp(c,0.,30.),uWorld>.5?0.:1.);}`;
const FSG = /* glsl */`
#ifdef MAP
uniform sampler2D map;
#endif
uniform float uOp;varying vec2 vUv;varying vec3 vP;
void main(){
#ifdef HAIR
if(texture2D(map,vUv).a<.35)discard;
#endif
gl_FragColor=vec4(uOp,-vP.z*uOp,0.,1.);}`;

const MAXB = { blending: T.CustomBlending, blendEquation: T.MaxEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor, transparent: true, depthTest: false, depthWrite: false };
export function makePerson(gltf, mocap, U, tints = {}) {
  const f = new Figure(gltf.scene, mocap); f.op = { value: 1 }; f.calm = 0.7;
  for (const m of f.meshes) {
    const src = m.material, hair = /afro|bob|braid|long|ponytail|short0/.test(src.name) ? 1 : 0, map = src.map || null; const defines = {};
    if (map) { defines.MAP = 1; map.anisotropy = 4; } if (hair) defines.HAIR = 1;
    const col = new T.Color(1, 1, 1); if (!map) col.copy(src.color); for (const k in tints) if (src.name.startsWith(k)) col.set(tints[k]);
    const uniforms = { ...U, map: { value: map }, tint: { value: col }, uHair: { value: hair }, uSkin: { value: src.name.startsWith('skin') ? 1 : /dress|scarf/.test(src.name) ? -1 : 0 }, uSqueeze: { value: new T.Vector2() } };
    m.userData.mat = m.material = new T.ShaderMaterial({ defines, uniforms, vertexShader: VS, fragmentShader: FS, side: T.DoubleSide });
    m.userData.gob = new T.ShaderMaterial({ defines, uniforms: { map: { value: map }, uSqueeze: U.uSqueezeG, uOp: f.op }, vertexShader: VS, fragmentShader: FSG, side: T.DoubleSide, ...MAXB });
  }
  return f;
}
export const setGobo = (f, on) => { for (const m of f.meshes) m.material = on ? m.userData.gob : m.userData.mat; };

export function makeDog(gltf, U) {
  const root = gltf.scene, meshes = []; root.traverse((o) => { if (o.isMesh) { meshes.push(o); o.frustumCulled = false; } });
  const op = { value: 1 }, wrap = new T.Group(), b = new T.Box3().setFromObject(root), s = b.getSize(new T.Vector3()); const k = 0.62 / s.y; root.scale.multiplyScalar(k); wrap.add(root);
  for (const m of meshes) {
    const c = m.material.color.clone(); const l = (c.r + c.g + c.b) / 3; const col = l < 0.02 ? new T.Color(0.02, 0.015, 0.01) : new T.Color(0.34, 0.2, 0.09).multiplyScalar(0.6 + l * 1.6);
    m.geometry = smooth(m.geometry);
    m.userData.mat = m.material = new T.ShaderMaterial({ uniforms: { ...U, map: { value: null }, tint: { value: col }, uHair: { value: 1 }, uSkin: { value: 0 }, uSqueeze: { value: new T.Vector2() } }, vertexShader: VS, fragmentShader: FS, side: T.DoubleSide });
    m.userData.gob = new T.ShaderMaterial({ uniforms: { uSqueeze: U.uSqueezeG, uLift: U.uDogLift, uOp: op }, vertexShader: VS, fragmentShader: FSG, side: T.DoubleSide, ...MAXB });
  }
  const mixer = new T.AnimationMixer(root), act = {}; for (const a of gltf.animations) { const n = a.name.split('|').pop(); if (!act[n]) act[n] = mixer.clipAction(a); }
  // a wolf by birth: shorter ears that fold, a tail that is carried high and wagged
  const B = {}; root.traverse((o) => { if (o.isBone) B[o.name.replace(/\W/g, '')] = o; }); const q = new T.Quaternion(), qp = new T.Quaternion(), X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0);
  const turn = (b, ax, a) => { if (!b) return; b.parent.getWorldQuaternion(qp); const inv = wrap.getWorldQuaternion(new T.Quaternion()); q.setFromAxisAngle(ax.clone().applyQuaternion(inv), a); b.quaternion.premultiply(qp.clone().invert().multiply(q).multiply(qp)); b.updateMatrixWorld(true); };
  const after = (t) => { root.updateMatrixWorld(true); for (const s of ['L', 'R']) { B['Ear1' + s]?.scale.setScalar(0.72); turn(B['Ear2' + s], X, 0.9); turn(B['Ear3' + s], X, 0.9); } for (let i = 1; i < 6; i++) turn(B['Tail' + i], X, i < 3 ? 0.42 : 0.22), turn(B['Tail' + i], Y, Math.sin(t * 7.5 - i * 0.5) * 0.13); };
  return { root: wrap, meshes, mixer, act, op, after, dog: true };
}

// The dog is a faceted CC0 model; averaging normals by position rounds it off.
function smooth(g0) { const g = g0.clone(), P = g.attributes.position, N = g.attributes.normal, M = new Map(), out = new Float32Array(P.count * 3); const key = (i) => `${P.getX(i).toFixed(3)},${P.getY(i).toFixed(3)},${P.getZ(i).toFixed(3)}`; for (let i = 0; i < P.count; i++) { const k = key(i), a = M.get(k) || [0, 0, 0]; a[0] += N.getX(i); a[1] += N.getY(i); a[2] += N.getZ(i); M.set(k, a); } for (let i = 0; i < P.count; i++) out.set(M.get(key(i)), i * 3); g.setAttribute('normal', new T.BufferAttribute(out, 3)); return g; }
