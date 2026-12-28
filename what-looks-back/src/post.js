import * as T from 'three';
import { quad } from './glass.js';
import { COMMON, SUN, MOON } from './glsl.js';

export class Post {
  constructor(r, U) {
    this.r = r; this.cam = new T.Camera(); this.U = U; const hf = { type: T.HalfFloatType, depthBuffer: false };
    this.main = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4 }); this.main.depthTexture = new T.DepthTexture(4, 4, T.UnsignedIntType);
    this.refl = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter });
    this.rays = new T.WebGLRenderTarget(4, 4, hf); this.rays2 = this.rays.clone(); this.L = 6; this.dn = []; this.up = [];
    for (let i = 0; i < this.L; i++) { this.dn.push(new T.WebGLRenderTarget(4, 4, hf)); this.up.push(new T.WebGLRenderTarget(4, 4, hf)); }
    const pass = (f, u) => { const s = new T.Scene(), m = quad(f, u); s.add(m); return { s, u }; };
    this.pr = pass(`${COMMON}${SUN}${MOON}uniform vec3 uMoon;uniform sampler2D tD;uniform mat4 uInvVP;uniform vec3 uCam,uFlame,uCandle;uniform float uTime;uniform int uSteps;varying vec2 u;
void main(){float z=texture2D(tD,u).r;vec4 w=uInvVP*vec4(vec3(u,z)*2.-1.,1.);w.xyz/=w.w;vec3 d=w.xyz-uCam;float L=min(length(d),9.);d=normalize(d);float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))+uTime*7.13);vec3 a=vec3(0.);
 float s=0.,ms=0.;L=min(length(w.xyz-uCam),14.);float st=L/float(uSteps);for(int i=0;i<48;i++){if(i>=uSteps)break;vec3 P=uCam+d*(float(i)+j)*st;if(P.z<-1.3)break;float dust=.55+.9*vnoise(P.xy*1.7+P.z*1.3+uTime*.05);ms+=moonMask(P)*dust*smoothstep(-.2,1.2,P.y);if(uSunI>0.&&P.z>0.){float m=sunMask(P);if(m>0.)s+=m*dust*exp(-P.z*.12);}}
 float ph=dot(d,normalize(uSunP-uCam));ph=.42+.40*pow(max(ph,0.),5.);a+=uSunC*uSunI*s*st*ph*.0065+uMoon*ms*st*.050;
 if(w.z<.02&&w.z>-.06&&glassD(w.xy)<.0)a*=.10;
 vec3 f=uFlame-uCam;float t=clamp(dot(f,d),0.,L);float r=length(f-d*t);a+=uCandle*.0006/(r+.3);gl_FragColor=vec4(a,1.);}`, { ...U, tD: { value: this.main.depthTexture }, uSteps: { value: 28 } });
    this.bl = pass(`uniform sampler2D t;uniform vec2 px;varying vec2 u;void main(){vec3 c=vec3(0.);float w=0.;for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){float k=exp(-float(i*i+j*j)*.28);c+=texture2D(t,u+vec2(i,j)*px).rgb*k;w+=k;}gl_FragColor=vec4(c/w,1.);}`, { t: { value: null }, px: { value: new T.Vector2() } });
    this.d = pass(`uniform sampler2D t,t2;uniform vec2 px;uniform float first;varying vec2 u;vec3 s(vec2 o){vec3 c=texture2D(t,u+o*px).rgb;if(first>.5){c+=texture2D(t2,u+o*px).rgb;c=clamp(c,vec3(0.),vec3(24.));c/=1.+max(c.r,max(c.g,c.b))*.12;}return c;}
void main(){vec3 c=s(vec2(0.))*.25+(s(vec2(-1.))+s(vec2(1.))+s(vec2(1.,-1.))+s(vec2(-1.,1.)))*.125+(s(vec2(2.,0.))+s(vec2(-2.,0.))+s(vec2(0.,2.))+s(vec2(0.,-2.)))*.0625;gl_FragColor=vec4(c,1.);}`, { t: { value: null }, t2: { value: this.rays.texture }, px: { value: new T.Vector2() }, first: { value: 0 } });
    this.u = pass(`uniform sampler2D t,t2;uniform vec2 px;uniform float k;varying vec2 u;void main(){vec3 c=vec3(0.);for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)c+=texture2D(t2,u+vec2(i,j)*px).rgb*(i==0?2.:1.)*(j==0?2.:1.)/16.;gl_FragColor=vec4(texture2D(t,u).rgb+c*k,1.);}`, { t: { value: null }, t2: { value: null }, px: { value: new T.Vector2() }, k: { value: 0.95 } });
    this.f = pass(`${COMMON}uniform sampler2D tM,tB,tR;uniform float uExp,uTime,uFade,uAsp;varying vec2 u;
vec3 tm(vec3 x){x=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*x,0.,1.);}
void main(){vec2 q=u-.5;vec3 c=texture2D(tM,u).rgb;float a=dot(q,q)*.004;c.r=texture2D(tM,u+q*a).r;c.b=texture2D(tM,u-q*a).b;c+=texture2D(tR,u).rgb;c+=texture2D(tB,u).rgb*.040;
 c*=uExp*uFade;c*=mix(1.,.50,smoothstep(.25,.95,length(q*vec2(min(uAsp,1.8)*.72,1.))));c=tm(c*1.05);
 float l=dot(c,vec3(.3,.6,.1));c=mix(c,c*vec3(.93,.98,1.07),(1.-smoothstep(0.,.35,l))*.6);c=pow(c,vec3(1./2.2));c+=(hash(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.026*(1.-.6*l);gl_FragColor=vec4(c,1.);}`, { ...U, tM: { value: this.main.texture }, tB: { value: this.up[0].texture }, tR: { value: this.rays.texture }, uExp: { value: 1 }, uFade: { value: 1 }, uAsp: { value: 1.7 } });
  }
  size(w, h, reflK = 1) {
    this.main.setSize(w, h); this.refl.setSize(Math.round(w * reflK), Math.round(h * reflK)); this.rays.setSize(w >> 1, h >> 1); this.rays2.setSize(w >> 1, h >> 1); this.f.u.uAsp.value = w / h;
    for (let i = 0; i < this.L; i++) { const a = Math.max(2, w >> (i + 1)), b = Math.max(2, h >> (i + 1)); this.dn[i].setSize(a, b); this.up[i].setSize(a, b); }
  }
  go(p, to) { this.r.setRenderTarget(to); this.r.render(p.s, this.cam); }
  run() {
    this.go(this.pr, this.rays2); this.bl.u.t.value = this.rays2.texture; this.bl.u.px.value.set(1.3 / this.rays.width, 1.3 / this.rays.height); this.go(this.bl, this.rays);
    let s = this.main; for (let i = 0; i < this.L; i++) { this.d.u.t.value = s.texture; this.d.u.first.value = i ? 0 : 1; this.d.u.px.value.set(1 / s.width, 1 / s.height); this.go(this.d, this.dn[i]); s = this.dn[i]; }
    for (let i = this.L - 2; i >= 0; i--) { const b = i === this.L - 2 ? this.dn[i + 1] : this.up[i + 1]; this.u.u.t.value = this.dn[i].texture; this.u.u.t2.value = b.texture; this.u.u.px.value.set(1 / b.width, 1 / b.height); this.go(this.u, this.up[i]); }
    this.go(this.f, null);
  }
}
