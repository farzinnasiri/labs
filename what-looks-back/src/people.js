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
uniform sampler2D map;uniform vec3 tint,uFlameP,uCandle,uMoon,uCam,uVSun,uVSunDir,uHaze;uniform vec3 uSH[9];uniform vec3 uAt;uniform sampler2D tFace;uniform mat4 uHeadM;uniform vec4 uBox;uniform float uFaceK;uniform float uWorld,uDay,uHair,uHazeK,uGrass,uSkin,uFade,uFar,uFill,uLamp;varying vec3 vP,vN;varying vec2 vUv;
vec3 sh(vec3 n){return max(vec3(0.),uSH[0]*.886227+2.*.511664*(uSH[1]*n.y+uSH[2]*n.z+uSH[3]*n.x)+2.*.429043*(uSH[4]*n.x*n.y+uSH[5]*n.y*n.z+uSH[7]*n.x*n.z)+uSH[6]*(.743125*n.y*n.y-.247708)+uSH[8]*.429043*(n.x*n.x-n.z*n.z));}
void main(){
 if(uFade<.999&&uFade<hash(floor(gl_FragCoord.xy)+3.)*.6+.4*fbm(vP.xy*3.))discard;
 vec4 t=vec4(1.);
#ifdef MAP
 t=texture2D(map,vUv);
#ifndef HAIR
 t.rgb=pow(t.rgb,vec3(1.));
#endif
#endif
#ifdef HAIR
 if(t.a<.42)discard;
#endif
 vec3 a=t.rgb*tint;if(uSkin>.5&&dot(tint,vec3(1.))>1.)a=mix(vec3(dot(a,vec3(.3,.6,.1))),a,.7)*.72;vec3 V=normalize(uCam-vP),N=normalize(vN+vec3(0.,1e-5,0.));if(dot(N,V)<0.)N=-N;float fr=clamp(1.-dot(N,V),0.,1.);
 float fm=0.;
#ifdef HOLE
 if(uFaceK>.01){vec3 h=(uHeadM*vec4(vP.xy,-vP.z,1.)).xyz-vec3(0.,.046,0.);float o=length(h.xy*vec2(1./.072,1./.100));if(h.z>0.&&o<uFaceK)discard;a*=mix(1.,smoothstep(1.,1.35,o)*.7+.3,step(0.,h.z));}
#endif
#ifdef FACE
 if(uFaceK>.001){vec3 h=(uHeadM*vec4(vP.xy,-vP.z,1.)).xyz-vec3(0.,.050,0.);float o=length(h.xy*vec2(1./.082,1./.112));fm=smoothstep(1.,.68,o)*smoothstep(-.01,.04,h.z)*uFaceK;vec2 q=vec2(uBox.x+h.x/.185*uBox.z/uBox.w,1.-uBox.y+h.y/.185*uBox.z);vec3 k=pow(texture2D(tFace,q).rgb,vec3(2.2));float l=dot(k,vec3(.3,.6,.1));k=mix(vec3(l),k,.75)/(.30+l);a=mix(a,k*.34,fm);}
#endif
 // by lantern and moon
 vec3 d=vec3(uFlameP.xy,-uFlameP.z)-vP;float r2=dot(d,d);vec3 L=d/sqrt(r2);float wrap=max(dot(N,L)*.80+.20,0.);
 vec3 c=a*(uCandle*pow(wrap,1.35)*.150/(r2+.75)+uMoon*(.035+.16*max(dot(N,normalize(vec3(-.8,.5,.2))),0.)));
 c+=uMoon*pow(fr,3.)*smoothstep(.0,.8,dot(N,normalize(vec3(-.9,.3,-.2))))*.07+uCandle*pow(fr,3.)*max(dot(N,L),0.)*.010/(r2+.6);
 
#ifdef FACE
 c+=a*fm*(uCandle*vec3(.030,.040,.055)+uMoon*.05);
#endif
 if(uWorld>.001){
  float gr=uGrass>.1?.35+.65*vnoise(vec2(vP.x*150.,vP.z*40.))*(.6+.8*vnoise(vP.xz*9.)):.7+.6*vnoise(vP.xz*14.);if(uWorld>.5&&vP.y<uGrass*gr)discard;
  vec3 amb=sh(N)/PI;amb=mix(amb,vec3(dot(amb,vec3(.33))),.4);float lo=smoothstep(0.,.55,vP.y);vec3 aw=mix(a,a*(.115/(dot(a,vec3(.33))+.03)),.72*(1.-fm));aw=min(aw,vec3(.22+.4*fm));
  vec3 w=mix(vec3(dot(aw,vec3(.33))),aw,.7)*amb*.17*(.65+.35*lo)*uDay;w+=uVSun*aw*pow(max(dot(N,normalize(uVSunDir+vec3(0.,.9,0.))),0.),2.)*.12*uDay;
  w+=mix(aw,vec3(dot(aw,vec3(.33))),.25)*uHaze*(uFill+1.6*fm)*pow(max(dot(N,V),0.),1.5)*uDay;
  float dist=length(uCam-vP);float h=1.-exp(-max(dist-7.2,0.)*uHazeK*1.6);w=mix(w,uHaze*.9*uDay,h);
  c=mix(c,w+c*(1.-h)*uFar*mix(1.,.8,uWorld),uWorld);
 }
 if(uLamp>.5){float q=length((vP-uAt)*vec3(1.,.8,.35));c=uCandle*(vec3(1.,.55,.22)*.020+vec3(1.,.80,.50)*.13*exp(-q*q/.0011)+vec3(1.,.62,.30)*.060*exp(-q/.045));}
 gl_FragColor=vec4(clamp(c,0.,30.),uWorld>.5?0.:1.);}`;
const FSG = /* glsl */`
#ifdef MAP
uniform sampler2D map;
#endif
uniform float uOp,uFade;varying vec2 vUv;varying vec3 vP;
void main(){
#ifdef HAIR
if(texture2D(map,vUv).a<.35)discard;
#endif
gl_FragColor=vec4(uOp,-vP.z*uOp,0.,1.);}`;

const MAXB = { blending: T.CustomBlending, blendEquation: T.MaxEquation, blendSrc: T.OneFactor, blendDst: T.OneFactor, transparent: true, depthTest: false, depthWrite: false };
export function makePerson(gltf, mocap, U, tints = {}) {
  const f = new Figure(gltf.scene, mocap); f.op = { value: 1 }; f.fade = { value: 1 }; f.fill = { value: 0.10 }; f.far = { value: 1 }; f.calm = 0.7;
  for (const m of f.meshes) {
    const src = m.material, hair = /afro|bob|braid|long|ponytail|short0/.test(src.name) ? 1 : 0, map = src.map || null; const defines = {};
    if (map) { defines.MAP = 1; map.anisotropy = 4; } if (hair) defines.HAIR = 1; if (tints.face && src.name.startsWith('skin')) defines.FACE = 1; if (tints.face && /hood/i.test(src.name)) defines.HOLE = 1;
    const col = new T.Color(1, 1, 1); if (!map) col.copy(src.color); for (const k in tints) if (k !== 'face' && src.name.startsWith(k)) col.set(tints[k]);
    const uniforms = { ...U, map: { value: map }, tint: { value: col }, uHair: { value: hair }, uSkin: { value: src.name.startsWith('skin') ? 1 : 0 }, uFade: f.fade, uFar: f.far, uFill: f.fill, uLamp: { value: 0 }, uSqueeze: { value: new T.Vector2() }, ...(tints.face || {}) };
    m.userData.mat = m.material = new T.ShaderMaterial({ defines, uniforms, vertexShader: VS, fragmentShader: FS, side: T.DoubleSide });
    m.userData.gob = new T.ShaderMaterial({ defines, uniforms: { map: { value: map }, uSqueeze: U.uSqueezeG, uOp: f.op }, vertexShader: VS, fragmentShader: FSG, side: T.DoubleSide, ...MAXB });
  }
  return f;
}
export const setGobo = (f, on) => { for (const m of f.meshes) m.material = on ? m.userData.gob : m.userData.mat; };

export function makeDog(gltf, U) {
  const root = gltf.scene, meshes = []; root.traverse((o) => { if (o.isMesh) { meshes.push(o); o.frustumCulled = false; } });
  const op = { value: 1 }, fade = { value: 1 }, wrap = new T.Group(), b = new T.Box3().setFromObject(root), s = b.getSize(new T.Vector3()); const k = 0.62 / s.y; root.scale.multiplyScalar(k); wrap.add(root);
  for (const m of meshes) {
    const c = m.material.color.clone(); const l = (c.r + c.g + c.b) / 3; const col = l < 0.02 ? new T.Color(0.02, 0.015, 0.01) : new T.Color(0.34, 0.2, 0.09).multiplyScalar(0.6 + l * 1.6);
    m.geometry = smooth(m.geometry);
    m.userData.mat = m.material = new T.ShaderMaterial({ uniforms: { ...U, map: { value: null }, tint: { value: col }, uHair: { value: 1 }, uSkin: { value: 0 }, uFade: fade, uFar: { value: 1 }, uFill: { value: 0.1 }, uLamp: { value: 0 }, uSqueeze: { value: new T.Vector2() } }, vertexShader: VS, fragmentShader: FS, side: T.DoubleSide });
    m.userData.gob = new T.ShaderMaterial({ uniforms: { uSqueeze: U.uSqueezeG, uLift: U.uDogLift, uOp: op }, vertexShader: VS, fragmentShader: FSG, side: T.DoubleSide, ...MAXB });
  }
  const mixer = new T.AnimationMixer(root), act = {}; for (const a of gltf.animations) { const n = a.name.split('|').pop(); if (!act[n]) act[n] = mixer.clipAction(a); }
  // a wolf by birth: shorter ears that fold, a tail that is carried high and wagged
  const B = {}; root.traverse((o) => { if (o.isBone) B[o.name.replace(/\W/g, '')] = o; }); const q = new T.Quaternion(), qp = new T.Quaternion(), X = new T.Vector3(1, 0, 0), Y = new T.Vector3(0, 1, 0);
  const turn = (b, ax, a) => { if (!b) return; b.parent.getWorldQuaternion(qp); const inv = wrap.getWorldQuaternion(new T.Quaternion()); q.setFromAxisAngle(ax.clone().applyQuaternion(inv), a); b.quaternion.premultiply(qp.clone().invert().multiply(q).multiply(qp)); b.updateMatrixWorld(true); };
  const after = (t) => { root.updateMatrixWorld(true); for (const s of ['L', 'R']) { B['Ear1' + s]?.scale.setScalar(0.72); turn(B['Ear2' + s], X, 0.9); turn(B['Ear3' + s], X, 0.9); } for (let i = 1; i < 6; i++) turn(B['Tail' + i], X, i < 3 ? 0.42 : 0.22), turn(B['Tail' + i], Y, Math.sin(t * 7.5 - i * 0.5) * 0.13); };
  return { root: wrap, meshes, mixer, act, op, fade, after, dog: true };
}

// The dog is a faceted CC0 model; averaging normals by position rounds it off.
function smooth(g0) { const g = g0.clone(), P = g.attributes.position, N = g.attributes.normal, M = new Map(), out = new Float32Array(P.count * 3); const key = (i) => `${P.getX(i).toFixed(3)},${P.getY(i).toFixed(3)},${P.getZ(i).toFixed(3)}`; for (let i = 0; i < P.count; i++) { const k = key(i), a = M.get(k) || [0, 0, 0]; a[0] += N.getX(i); a[1] += N.getY(i); a[2] += N.getZ(i); M.set(k, a); } for (let i = 0; i < P.count; i++) out.set(M.get(key(i)), i * 3); g.setAttribute('normal', new T.BufferAttribute(out, 3)); return g; }

// Lantern, cup and ship: same light as the people.
export function makeProp(meshes, U, opts = {}) {
  const g = new T.Group(), fade = { value: 1 };
  for (const o of meshes) { const map = o.material.map, m = new T.Mesh(o.geometry, new T.ShaderMaterial({ defines: map ? { MAP: 1 } : {}, uniforms: { ...U, map: { value: map }, tint: { value: new T.Color(opts.tint ?? 0xffffff) }, uHair: { value: 0 }, uSkin: { value: 0 }, uFade: fade, uFar: { value: 1 }, uFill: { value: 0.35 }, uLamp: { value: /glass/i.test(o.material.name) ? 1 : 0 }, uSqueeze: { value: new T.Vector2() }, uAt: { value: new T.Vector3() }, uLift: { value: 0 }, ...(opts.uniforms || {}) }, vertexShader: VS, fragmentShader: FS, side: T.DoubleSide })); o.updateWorldMatrix(true, false); m.matrixAutoUpdate = false; m.matrix.copy(o.matrixWorld); m.frustumCulled = false; g.add(m); }
  return { root: g, fade };
}
