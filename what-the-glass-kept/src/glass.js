import * as T from 'three';
import { COMMON } from './glsl.js';

const FSQ = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy*2.,0.,1.);}';
export const quad = (fragmentShader, uniforms, extra = {}) => new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ vertexShader: FSQ, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra }));

// What touches the glass. R: dust wiped off, G: fog wiped off, B: writing.
export class Mask {
  constructor(r) {
    const o = { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, depthBuffer: false };
    this.r = r; this.a = new T.WebGLRenderTarget(768, 1152, o); this.b = this.a.clone(); this.n = 0; this.MAX = 48;
    this.seg = Array.from({ length: this.MAX }, () => new T.Vector4()); this.par = Array.from({ length: this.MAX }, () => new T.Vector4());
    this.u = { t: { value: null }, seg: { value: this.seg }, par: { value: this.par }, n: { value: 0 }, decay: { value: new T.Vector3() }, grow: { value: 0 }, clr: { value: 0 }, time: { value: 0 } };
    this.scene = new T.Scene(); this.cam = new T.Camera();
    this.scene.add(quad(`${COMMON}uniform sampler2D t;uniform vec4 seg[48];uniform vec4 par[48];uniform int n;uniform vec3 decay;uniform float grow,clr,time;varying vec2 u;
void main(){vec2 p=(u-.5)*vec2(1.6,2.4)+vec2(0.,1.47);vec4 c=texture2D(t,u);c.rgb=max(c.rgb-decay,0.);
 if(grow>0.){float m=0.;float w=fbm(p*5.+3.);float R=(.45+w*1.5)*grow;for(int i=0;i<8;i++){float a=float(i)*.785+w*6.;m=max(m,texture2D(t,u+vec2(cos(a)/1.6,sin(a)/2.4)*R).g);}c.g=max(c.g,m-.002);c.g=min(1.,c.g*(1.+grow*1.6));}
 for(int i=0;i<48;i++){if(i>=n)break;vec4 s=seg[i],q=par[i];vec2 pa=p-s.xy,ba=s.zw-s.xy;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-7),0.,1.);float d=length(pa-ba*h);
  float e=q.x*(1.+(q.y<.5?.35*(vnoise(p*38.)-.5):0.));float v=smoothstep(e,e*(q.y<.5?.45:.62),d)*q.z;if(q.y<.5)c.r=max(c.r,v*(.82+.18*vnoise(p*vec2(90.,20.))));else if(q.y<1.5)c.g=max(c.g,v);else c.b=max(c.b,v);}
 if(clr>.5)c=vec4(0.);gl_FragColor=c;}`, this.u));
  }
  add(x0, y0, x1, y1, rad, ch, v = 1) { if (this.n >= this.MAX) this.flush(); this.seg[this.n].set(x0, y0, x1, y1); this.par[this.n].set(rad, ch, v, 0); this.n++; }
  flush(dt = 0) {
    this.u.t.value = this.a.texture; this.u.n.value = this.n; this.r.setRenderTarget(this.b); this.r.render(this.scene, this.cam); this.r.setRenderTarget(null);
    [this.a, this.b] = [this.b, this.a]; this.n = 0; this.u.decay.value.set(0, 0, 0); this.u.clr.value = 0; this.u.grow.value = 0;
  }
  get tex() { return this.a.texture; }
}

export function makeGlass(U, worlds) {
  const mat = new T.ShaderMaterial({
    uniforms: { ...U, w0: { value: worlds[0] }, w1: { value: worlds[1] }, w2: { value: worlds[2] }, w3: { value: worlds[3] } },
    vertexShader: 'varying vec3 vP;varying vec4 vC;void main(){vP=position;vC=projectionMatrix*viewMatrix*vec4(position,1.);gl_Position=vC;}',
    fragmentShader: /* glsl */`${COMMON}
uniform sampler2D tRefl,tMask,w0,w1,w2,w3;uniform float uDust,uFogA,uFogF,uTime,uWorld,uBreath,uHint;uniform vec3 uFlame,uCandle,uMoon,uGlow,uCam;uniform vec4 uBulb[4];uniform vec4 uFace;uniform vec3 uBehind;varying vec3 vP;varying vec4 vC;
vec3 dec(vec3 c){return pow(c,vec3(2.2))*4.;}
void main(){vec2 p=vP.xy;float gd=glassD(p);if(gd>.03)discard;vec2 s=vC.xy/vC.w*.5+.5;vec4 m=texture2D(tMask,glassUV(p));
 float edge=smoothstep(-.20,0.,gd);float n=fbm(p*7.),n2=fbm(p*31.);
 float front=smoothstep(0.,.35,uFogF*1.9-length((p-vec2(0.,1.25))*vec2(1.,.72))-.25*n);
 vec2 eps=vec2(.0035,0.);vec2 gg=vec2(texture2D(tMask,glassUV(p+eps.xy)).g+texture2D(tMask,glassUV(p+eps.xy)).b-m.g-m.b,texture2D(tMask,glassUV(p+eps.yx)).g+texture2D(tMask,glassUV(p+eps.yx)).b-m.g-m.b);
 float clear=clamp(max(m.g,m.b),0.,1.);if(uWorld>.5){float k=textureLod(tMask,glassUV(p),4.3).g;clear=smoothstep(.10,.92,k)*(.85+.15*n);}float fog=uFogA*front*(1.-clear);fog*=.90+.10*vnoise(p*160.);
 // breath: it always gathers where the face would be
 float br=uFace.w*smoothstep(1.9,.2,length((p-uFace.xy)*vec2(1.,.80))/uFace.z+.45*(n-.45)+.10*(n2-.5));fog=max(fog,br*.62);
 vec2 wob=(vec2(vnoise(p*3.),vnoise(p*3.+9.))-.5)*.0035;vec2 wet=gg*.02*uFogA;
 vec3 r=textureLod(tRefl,s+wob+wet,0.).rgb;vec3 rb=vec3(0.);float bw=mix(.016,.034,br);for(int i=0;i<6;i++){float a=float(i)*1.047+n*3.;rb+=textureLod(tRefl,s+vec2(cos(a),sin(a)*1.7)*bw,4.+br).rgb;}rb/=6.;
 r=mix(r,rb,clamp(fog*1.5,0.,1.));
 if(uWorld>.5){vec4 a0=textureLod(tRefl,s,.8),a1=textureLod(tRefl,s,1.6),a2=textureLod(tRefl,s,3.4),a3=textureLod(tRefl,s,5.4);float body=1.-a0.a;r+=body*(1.-fog)*(a1.rgb*pow(a1.a,2.)*.38+a2.rgb*a2.a*a2.a*.62+a3.rgb*a3.a*.05);}
 // lost silver
 float rot=smoothstep(.56,.80,n*.62+edge*.52+n2*.18);vec3 c=r*vec3(.90,.92,.87)*(uWorld>.5?1.:1.55)*(1.-rot*(uWorld>.5?.6:.88));c=mix(c,vec3(dot(c,vec3(.3,.6,.1)))*vec3(1.,.93,.80),.10+.25*edge);
 vec3 toF=uFlame-vP;float fl=1./(dot(toF,toF)+.10);
 vec3 lit=uCandle*(.0088*fl+.0034)+uMoon*.045*(.6+.4*n)+uGlow*.02;
 vec3 fogC=lit*(.80+.35*n)+rb*.50;if(uWorld>.5){vec3 g=(textureLod(tRefl,s,7.).rgb+textureLod(tRefl,vec2(.5,.55),8.).rgb)*.5;fogC=lit*.5+mix(rb,g,.80)*(.62+.25*n);}
 // four lights a long way behind the fog
 for(int i=0;i<4;i++){vec4 b=uBulb[i];if(b.z<=.001)continue;vec2 q=p-b.xy;float d=length(q);vec2 su=vec2(.5,.5+(i==0?.0242:i==1?.0989:i==2?.0374:.0461))+vec2(q.x*.95,q.y*.95);
  vec3 w=dec(i==0?textureLod(w0,su,4.).rgb:i==1?textureLod(w1,su,4.).rgb:i==2?textureLod(w2,su,4.).rgb:textureLod(w3,su,4.).rgb);float rad=.125*(1.+.02*sin(uTime*1.7+b.x*9.));
  float disc=smoothstep(rad,rad*.35,d+.012*(n2-.5));vec3 avg=w/(max(max(w.r,w.g),w.b)+.05);fogC+=(w*.62*disc+avg*(.055*exp(-d*d/.030)+.012*exp(-d/.16)))*b.z*(1.+.9*b.w);}
 c=mix(c,fogC,clamp(fog,0.,1.)*.985);
 c+=uFogA*(lit*2.+rb*.35)*clamp(dot(gg,normalize(vec2(-.6,.8)))*1.4,0.,.5)*front;
 // dust: grey felt that catches the candle and the moon
 float D=uDust*(1.-clamp(m.r,0.,1.));float lay=.95+.05*smoothstep(.25,.75,n);vec3 dc=(uCandle*(.0088*fl+.0040)+uMoon*.022)*vec3(1.,.94,.84)*(.72+.22*n+.55*(vnoise(p*260.)-.5)+.30*(vnoise(p*90.)-.5)+.25*(fbm(p*vec2(5.,16.)+4.)-.5));
 c=mix(c,dc,clamp(D*lay,0.,.995));c+=lit*uDust*.9*smoothstep(.05,.35,m.r)*smoothstep(.8,.4,m.r);
 {float q=length((p-uBehind.xy)*vec2(1.,.9));float open=smoothstep(.12,.98,m.r);c+=uBehind.z*vec3(1.,.50,.16)*(open*(2.5*exp(-q*q/.012)+.85*exp(-q/.16)+.05)*(.62+.55*vnoise(p*75.))+(1.-open)*uDust*(.050*exp(-q*q/.05)+.022*exp(-q/.35))*(.55+.9*vnoise(p*120.)));}
 c+=uHint*lit*2.;c*=smoothstep(.02,-.012,gd)*.9+.1;gl_FragColor=vec4(c,1.);}`,
  });
  const g = new T.PlaneGeometry(1.62, 2.4); g.translate(0, 1.44, 0); const m = new T.Mesh(g, mat); m.frustumCulled = false; return m;
}

export function makeWorld(U) {
  const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    depthTest: false, depthWrite: false, uniforms: { ...U },
    vertexShader: 'varying vec3 d;uniform mat4 uInvVP;void main(){vec4 a=uInvVP*vec4(position.xy,1.,1.);d=a.xyz/a.w-cameraPosition;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: /* glsl */`${COMMON}varying vec3 d;uniform sampler2D tWorld,tGobo;uniform vec3 uCam,uVSun,uHaze,uWTint,uFeet[8];uniform vec4 uLive;uniform float uYaw,uZoom,uSunEl0,uWExp,uTime,uSnow;uniform mat4 uGoboVP;
vec3 tap(float az,float el){return pow(textureLod(tWorld,vec2(az/88.+.5,(el+40.)/80.),0.).rgb,vec3(2.2))*4.;}
// The plates are photographs. Two half-overlapping phases of a slow warp let the clouds drift and the water roll without ever sliding away.
vec3 live(float az,float el){float t=uTime;vec2 dir=vec2(0.);float rate=.05;
 if(el>uLive.x){dir=vec2(1.5,.12)*uLive.z*smoothstep(uLive.x,uLive.x+5.,el);}
 else if(uLive.y<0.&&el>uLive.y){float k=smoothstep(uLive.x,uLive.x-1.2,el)*smoothstep(uLive.y,uLive.y+1.6,el);rate=.16;dir=vec2(.25*sin(el*3.+t*.5),-1.15*(.35+.65*smoothstep(uLive.x,uLive.y,el)))*k;az+=k*.22*sin(el*9.-t*1.6+az*.7);el+=k*.10*sin(az*2.1+t*1.3);}
 else return tap(az,el);
 float p=fract(t*rate),p2=fract(t*rate+.5);return mix(tap(az+dir.x*(p-.5),el+dir.y*(p-.5)),tap(az+dir.x*(p2-.5),el+dir.y*(p2-.5)),abs(p*2.-1.));}
void main(){vec3 r=normalize(d),q=r;float sh=1.;vec3 h=vec3(0.);if(r.y<-.002){float t=uCam.y/-r.y;h=uCam+r*t;q=normalize(h-vec3(0.,1.5,2.4));
  if(h.z<0.){vec4 g=uGoboVP*vec4(h,1.);vec2 u=g.xy/g.w*.5+.5;float w=0.;for(int i=0;i<4;i++){vec4 k=textureLod(tGobo,u+(vec2(float(i&1),float(i>>1))-.5)*.004,1.6);w+=k.r*smoothstep(.02,.16,h.z+k.g/max(k.r,.01));}sh=1.-.62*w*.25*smoothstep(-30.,-6.,h.z);
   for(int i=0;i<8;i++){vec2 e=(h.xz-uFeet[i].xy)/vec2(.24,.17)/max(uFeet[i].z,.01);sh*=1.-step(.01,uFeet[i].z)*(.50*exp(-dot(e,e))+.42*exp(-dot(e,e)*5.));}}}
 float az=(atan(q.x,-q.z)*57.2958-uYaw)*uZoom,el=asin(q.y)*57.2958*uZoom;vec3 c=live(az,el);
 if(uLive.w>0.){float m=exp(-pow((el-.5)/3.2,2.))*uLive.w;c=mix(c,uHaze*1.5,m*smoothstep(.35,.8,fbm(vec2(az*.06-uTime*.035,el*.22+uTime*.01)))*.55);}c*=mix(vec3(.60,.72,1.),vec3(1.),sh)*mix(.55,1.,sh);
 float a=length(vec2(az,el-uSunEl0));c+=uVSun*(3.5*exp(-a*a/3.5)+.34*exp(-a/3.2)+.10*exp(-a/11.));
 gl_FragColor=vec4(c*uWExp*uWTint,1.);}`,
  }));
  m.frustumCulled = false; m.renderOrder = -10; return m;
}
