import * as T from 'three';
import { CODEC } from './glsl.js';
// The bedroom is path traced from one spot and projected back onto the geometry it was made from: a wide picture for
// the edges and the way in, and a sharp one through a longer lens for what you look at. The phone has a third of its own.
export const SHOT = { pos: new T.Vector3(10, 130, 212), aim: new T.Vector3(2, 40, -30), hfov: 88, w: 2176, h: 1578 };
export const HERO = { pos: SHOT.pos, aim: new T.Vector3(1, 30, -7), hfov: 60, w: 2880, h: 1620 };
export function projector(s) {
  const cam = new T.PerspectiveCamera(T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(s.hfov / 2)) * s.h / s.w)), s.w / s.h, 1, 9000); cam.position.copy(s.pos); cam.lookAt(s.aim); cam.updateMatrixWorld();
  return new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
}
export function makeRoom(geo, U) {
  const m = new T.ShaderMaterial({
    side: T.DoubleSide, uniforms: { plate: U.plate, plate2: U.plate2, hero: U.hero, hero2: U.hero2, bare: U.bare, mixT: U.mixT, pm: { value: projector(SHOT) }, hm: { value: projector(HERO) }, lift: U.lift, lcdGlow: U.lcdGlow },
    vertexShader: 'uniform mat4 pm,hm;varying vec4 vP,vH;varying vec3 vV,vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vP=pm*w;vH=hm*w;vec4 v=viewMatrix*w;vV=v.xyz;gl_Position=projectionMatrix*v;}',
    fragmentShader: `precision highp float;varying vec4 vP,vH;varying vec3 vV,vW;uniform sampler2D plate,plate2,hero,hero2,bare;uniform float lift,mixT;uniform vec3 lcdGlow;${CODEC}
void main(){vec3 c=dec(texture2D(plate,vP.xy/vP.w*.5+.5).rgb);if(mixT>0.)c=mix(c,dec(texture2D(plate2,vP.xy/vP.w*.5+.5).rgb),mixT);
 vec2 q=vH.xy/vH.w,e=1.-abs(q);float k=vH.w>0.?smoothstep(.01,.12,min(e.x,e.y)):0.;q=q*.5+.5;
 if(k>0.){vec3 h=dec(texture2D(hero,q).rgb);if(mixT>0.)h=mix(h,dec(texture2D(hero2,q).rgb),mixT);if(lift>.001)h=mix(h,dec(texture2D(bare,q).rgb),lift);c=mix(c,h,k);}
 vec3 d=vW-vec3(0.,34.,-8.);c+=lcdGlow*vec3(.5,.35,.2)/(1.+dot(d,d)*.0016)*step(vW.y,60.);gl_FragColor=vec4(c,-vV.z);}` });
  const o = new T.Mesh(geo, m); o.frustumCulled = false; return o;
}
