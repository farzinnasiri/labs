import * as T from 'three';
import { CODEC } from './glsl.js';
// The bedroom is one path-traced picture projected back onto the geometry it was made from.
export const SHOT = { pos: new T.Vector3(10, 130, 212), aim: new T.Vector3(2, 40, -30), hfov: 88, w: 2176, h: 1578 };
export function makeRoom(geo, U) {
  const cam = new T.PerspectiveCamera(T.MathUtils.radToDeg(2 * Math.atan(Math.tan(T.MathUtils.degToRad(SHOT.hfov / 2)) * SHOT.h / SHOT.w)), SHOT.w / SHOT.h, 1, 9000); cam.position.copy(SHOT.pos); cam.lookAt(SHOT.aim); cam.updateMatrixWorld();
  const pm = new T.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  const m = new T.ShaderMaterial({
    side: T.DoubleSide, uniforms: { plate: U.plate, bare: U.bare, plate2: U.plate2, mixT: U.mixT, pm: { value: pm }, lift: U.lift, crop: U.crop, lit: U.lit, lcdGlow: U.lcdGlow },
    vertexShader: 'uniform mat4 pm;varying vec4 vP;varying vec3 vV,vW;void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vP=pm*w;vec4 v=viewMatrix*w;vV=v.xyz;gl_Position=projectionMatrix*v;}',
    fragmentShader: `precision highp float;varying vec4 vP;varying vec3 vV,vW;uniform sampler2D plate,bare,plate2;uniform float lift,mixT,lit;uniform vec4 crop;uniform vec3 lcdGlow;${CODEC}
void main(){vec2 uv=vP.xy/vP.w*.5+.5;vec3 c=dec(texture2D(plate,uv).rgb);vec2 q=(uv-crop.xy)/crop.zw;if(lift>.001&&q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.)c=mix(c,dec(texture2D(bare,q).rgb),lift);
 if(mixT>0.)c=mix(c,dec(texture2D(plate2,uv).rgb),mixT);vec3 d=vW-vec3(0.,34.,-8.);c+=lcdGlow*vec3(.5,.35,.2)/(1.+dot(d,d)*.0016)*step(vW.y,60.);gl_FragColor=vec4(c,-vV.z);}` });
  const o = new T.Mesh(geo, m); o.frustumCulled = false; return o;
}
