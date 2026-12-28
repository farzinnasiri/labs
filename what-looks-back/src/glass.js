import * as T from 'three';
import { COMMON } from './glsl.js';

const FSQ = 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy*2.,0.,1.);}';
export const quad = (fragmentShader, uniforms, extra = {}) => new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({ vertexShader: FSQ, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra }));

// The words the mirror says, drawn into a texture that covers the glass: x -0.92..0.92, y 0.52..3.32.
export class Words {
  constructor(r) { this.c = document.createElement('canvas'); this.c.width = 1312; this.c.height = 2000; this.x = this.c.getContext('2d'); this.t = new T.CanvasTexture(this.c); this.t.colorSpace = T.NoColorSpace; this.t.generateMipmaps = true; this.t.minFilter = T.LinearMipmapLinearFilter; this.t.anisotropy = r.capabilities.getMaxAnisotropy(); this.k = 2000 / 2.8; }
  // lines: [{ t, y, s, dim, it }] with y and s in metres on the glass. Red: letters. Green: which option (index / 8).
  draw(lines) {
    const { x, k, c } = this; x.globalCompositeOperation = 'source-over'; x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.textAlign = 'center'; x.textBaseline = 'middle'; x.globalCompositeOperation = 'lighter';
    for (const l of lines) { x.font = `${l.it ? 'italic ' : ''}${l.s * k}px Fell, Georgia, serif`; const w = x.measureText(l.t).width, m = (l.max || 1.30) * k; if (w > m) x.font = `${l.it ? 'italic ' : ''}${(l.s * k * m) / w}px Fell, Georgia, serif`; const v = Math.round(255 * (l.dim ?? 1)); x.fillStyle = `rgb(${v},0,0)`; x.fillText(l.t, c.width / 2 + (l.x || 0) * k, (3.32 - l.y) * k); l.w = Math.min(w, m) / k; }
    this.t.needsUpdate = true;
  }
}

export function makeGlass(U) {
  const mat = new T.ShaderMaterial({
    uniforms: { ...U },
    vertexShader: 'varying vec3 vP;varying vec4 vC;void main(){vP=position;vC=projectionMatrix*viewMatrix*vec4(position,1.);gl_Position=vC;}',
    fragmentShader: /* glsl */`${COMMON}
uniform sampler2D tRefl,tWords;uniform float uTime,uWorld,uDay,uMist,uWordsA,uPulse;uniform vec3 uFlame,uCandle,uMoon,uGlow,uCam,uMistC;uniform vec4 uRip[3];uniform vec4 uHot;uniform vec4 uTile[4];uniform vec2 uVeil;uniform sampler2D tTile;uniform vec3 uZm;varying vec3 vP;varying vec4 vC;
void main(){vec2 p=vP.xy;float gd=glassD(p);if(gd>.03)discard;vec2 s=vC.xy/vC.w*.5+.5;s=uZm.xy+(s-uZm.xy)/uZm.z;
 float edge=smoothstep(-.24,0.,gd);float n=fbm(p*5.),n2=fbm(p*27.);
 // rings where the glass was touched
 vec2 wv=vec2(0.);float ring=0.;for(int i=0;i<3;i++){vec4 r=uRip[i];if(r.w<=0.)continue;vec2 q=p-r.xy;float d=length(q)+1e-4,t=r.z;float w=exp(-pow((d-t*.75)/.085,2.))*exp(-t*1.7)*r.w;wv+=q/d*sin((d-t*.75)*60.)*w*.010;ring+=w;}
 vec2 wob=(vec2(vnoise(p*2.6),vnoise(p*2.6+9.))-.5)*.0030+wv+vec2(fbm(p*4.+uTime*.10)-.5,fbm(p*4.-uTime*.08+5.)-.5)*.0035*uMist;
 vec4 a0=textureLod(tRefl,s+wob,0.);vec3 r=a0.rgb;
 if(uWorld>.3){vec4 b0=textureLod(tRefl,s+wob,.8),a1=textureLod(tRefl,s+wob,1.6),a2=textureLod(tRefl,s+wob,3.4),a3=textureLod(tRefl,s+wob,5.4);float body=1.-b0.a;r+=body*(a1.rgb*a1.a*a1.a*.34+a2.rgb*a2.a*a2.a*.52+a3.rgb*a3.a*.05)*smoothstep(.3,1.,uWorld);}
 // old silver, clouded towards the edge
 float rot=smoothstep(mix(.60,.68,uWorld),.90,n*.58+edge*.56+n2*.18);vec3 c=r*vec3(.93,.94,.90)*(1.-rot*mix(.80,.5,uWorld));
 vec3 toF=uFlame-vP;float fl=1./(dot(toF,toF)+.2);vec3 film=uCandle*fl*.0022+uMoon*(.006+.010*n)+uGlow*.004;c+=film*(.4+edge*1.6+rot);
 // mist that opens
 if(uMist>.001){float o=opened(p);float sw=fbm(p*2.2+vec2(uTime*.05,-uTime*.09)+fbm(p*3.-uTime*.06));vec3 m=uMistC*(.35+1.1*sw)+textureLod(tRefl,s+wob*2.,5.5).rgb*.45;c=mix(c,m,clamp(uMist*(1.-o)*(.72+.45*sw),0.,1.));float rim=o*(1.-o)*4.;c+=uMistC*rim*1.6*uMist;}
 c+=(uCandle*.012+uMoon*.05+uMistC*.25)*ring;
 {float l=dot(c,vec3(.33));c=mix(c,c*.62/(1.+2.6*l),uWordsA*uVeil.y*smoothstep(uVeil.x,uVeil.x+.50,p.y));}
 // words, in the light of old gold
 if(uWordsA>.001){vec2 w=vec2(p.x/1.84+.5,(p.y-.52)/2.8);float show=smoothstep(0.,.35,uWordsA*1.5-.5*fbm(p*7.));float hot=smoothstep(uHot.y,uHot.y*.75,abs(p.y-uHot.x))*uHot.z*step(uHot.w,-.5);
  float sh=max(textureLod(tWords,w,3.6).r,textureLod(tWords,w,4.6).r*1.2);c*=1.-min(sh*2.,.80)*show;float k=texture2D(tWords,w).r,h=textureLod(tWords,w,3.).r+textureLod(tWords,w,5.).r*1.3;
  vec3 gold=mix(vec3(1.,.80,.48),vec3(1.,.90,.70),hot);c=mix(c,gold*(.82+1.1*hot+.35*uPulse*(1.-hot)),k*show);c+=vec3(1.,.55,.16)*h*show*(.10+.34*hot+.14*uPulse);}
 // answers as small windows
 for(int i=0;i<4;i++){vec4 t=uTile[i];if(t.w<=.001)continue;float hw=t.z;vec2 q=p-t.xy;float a=abs(q.x);float d=q.y>.02?length(vec2(a+.35*hw,q.y-.02))-1.35*hw:max(a-hw,-.21-q.y);if(d>.09)continue;
  float hot=abs(float(i)-uHot.w)<.5?uHot.z:0.;vec2 uv=vec2((float(i)+.5+q.x/hw*.47)/4.,(q.y+.215)/.455);vec3 im=texture2D(tTile,uv).rgb;c*=1.-.55*t.w*smoothstep(.07,.0,d);
  c=mix(c,im*(1.+.55*hot)*(.9+.1*t.w),smoothstep(.003,-.003,d)*t.w);float rim=smoothstep(.013,.009,abs(d-.008));c=mix(c,vec3(1.,.72,.34)*(.55+1.3*hot+.5*uPulse),rim*t.w);c+=vec3(1.,.55,.18)*exp(-max(d,0.)*32.)*step(0.,d)*(.05+.42*hot+.16*uPulse)*t.w;}
 c*=smoothstep(.02,-.012,gd)*.9+.1;gl_FragColor=vec4(c,1.);}`,
  });
  const g = new T.PlaneGeometry(1.9, 2.9); g.translate(0, 1.93, 0); const m = new T.Mesh(g, mat); m.frustumCulled = false; return m;
}

// The pictures inside those windows: a place, a group of people or a thing, drawn from the same models as the vision.
export class Tiles {
  constructor(r) {
    this.r = r; this.t = new T.WebGLRenderTarget(1024, 288, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, samples: 4 }); this.m = new T.WebGLRenderTarget(256, 288, { type: T.HalfFloatType, samples: 4 }); this.cam = new T.Camera(); this.s = new T.Scene();
    this.u = { w: { value: null }, m: { value: this.m.texture }, kind: { value: 0 }, tint: { value: new T.Vector3(1, 1, 1) }, gold: { value: 0 }, el: { value: 0 } };
    this.s.add(quad(`${COMMON}uniform sampler2D w,m;uniform float kind,gold,el;uniform vec3 tint;varying vec2 u;void main(){vec2 q=u-.5;vec3 c;if(kind<.5){vec2 a=vec2(q.x*25.,q.y*29.+3.);c=pow(texture2D(w,vec2(a.x/88.+.5,(a.y+40.)/80.)).rgb,vec3(2.2))*4.*tint;float d=length(vec2(a.x,a.y-el));c+=vec3(1.4,.9,.55)*(2.*exp(-d*d/3.)+.3*exp(-d/3.));c*=.62;}
else{vec4 k=texture2D(m,u);float g=length(q*vec2(1.,.9)-vec2(0.,-.02));c=mix(vec3(.62,.36,.15),vec3(.05,.04,.07),smoothstep(.05,.62,g))*(.75+.5*fbm(u*4.));vec3 b=mix(vec3(.010,.009,.014),vec3(1.05,.62,.20)*(.10+1.2*k.g),gold);c=mix(c,b,clamp(k.r,0.,1.));c+=vec3(2.4,1.3,.45)*k.b;}
gl_FragColor=vec4(clamp(c,0.,1.),1.);}`, this.u));
    const vs = 'varying vec3 n;void main(){n=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}';
    this.shape = new T.ShaderMaterial({ side: T.DoubleSide, vertexShader: vs, fragmentShader: 'varying vec3 n;void main(){vec3 k=normalize(n+vec3(0.,1e-5,0.));if(!gl_FrontFacing)k=-k;float l=pow(max(dot(k,normalize(vec3(-.5,.6,.7))),0.),3.)+.25*pow(1.-abs(k.z),2.);gl_FragColor=vec4(1.,l,0.,1.);}' }); this.lit = new T.ShaderMaterial({ side: T.DoubleSide, depthTest: false, vertexShader: vs, fragmentShader: 'void main(){gl_FragColor=vec4(1.,0.,1.,1.);}' });
    this.o = new T.OrthographicCamera(-1, 1, 1, -1, -400, 400);
  }
  // each item: { world, tint, el } or { draw(renderer, camera), h, y, gold }
  make(items) {
    const { r } = this, ac = r.autoClear; items.forEach((it, i) => {
      if (it.draw) { const hw = (it.h * 256) / 288 / 2; Object.assign(this.o, { left: -hw, right: hw, top: it.h / 2, bottom: -it.h / 2 }); this.o.position.set(it.x || 0, it.y, 0); this.o.updateProjectionMatrix(); this.o.updateMatrixWorld(); r.setRenderTarget(this.m); r.setClearColor(0, 0); r.autoClear = false; r.clear(); it.draw(r, this.o); r.setClearColor(0, 1); }
      this.u.kind.value = it.draw ? 1 : 0; this.u.w.value = it.world || null; if (it.tint) this.u.tint.value.set(...it.tint); this.u.el.value = it.el || 0; this.u.gold.value = it.gold ? 1 : 0; this.t.viewport.set(i * 256, 0, 256, 288); this.t.scissor.set(i * 256, 0, 256, 288); this.t.scissorTest = true; r.setRenderTarget(this.t); r.autoClear = false; r.render(this.s, this.cam);
    }); r.setRenderTarget(null); r.autoClear = ac;
  }
}

export function makeWorld(U) {
  const m = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
    transparent: false, blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.OneFactor, blendDstAlpha: T.ZeroFactor, depthTest: false, depthWrite: false, uniforms: { ...U },
    vertexShader: 'varying vec3 d;uniform mat4 uInvVP;void main(){vec4 a=uInvVP*vec4(position.xy,1.,1.);d=a.xyz/a.w-cameraPosition;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: /* glsl */`${COMMON}varying vec3 d;uniform sampler2D tWorld,tGobo;uniform vec3 uCam,uVSun,uHaze,uWTint,uFeet[8];uniform vec4 uLive;uniform float uYaw,uZoom,uSunEl0,uWExp,uTime,uWorld,uDay;uniform mat4 uGoboVP;
vec3 tap(float az,float el){return pow(textureLod(tWorld,vec2(az/88.+.5,(el+40.)/80.),0.).rgb,vec3(2.2))*4.;}
// The plates are photographs. Two half-overlapping phases of a slow warp let the clouds drift and the water roll without ever sliding away.
vec3 live(float az,float el){float t=uTime;vec2 dir=vec2(0.);float rate=.05;
 if(el>uLive.x){dir=vec2(1.5,.12)*uLive.z*smoothstep(uLive.x,uLive.x+5.,el);}
 else if(uLive.y<0.&&el>uLive.y){float k=smoothstep(uLive.x,uLive.x-1.2,el)*smoothstep(uLive.y,uLive.y+1.6,el);rate=.16;dir=vec2(.25*sin(el*3.+t*.5),-1.15*(.35+.65*smoothstep(uLive.x,uLive.y,el)))*k;az+=k*.22*sin(el*9.-t*1.6+az*.7);el+=k*.10*sin(az*2.1+t*1.3);}
 else return tap(az,el);
 float p=fract(t*rate),p2=fract(t*rate+.5);return mix(tap(az+dir.x*(p-.5),el+dir.y*(p-.5)),tap(az+dir.x*(p2-.5),el+dir.y*(p2-.5)),abs(p*2.-1.));}
void main(){vec3 r=normalize(d),q=r;float sh=1.;vec3 h=vec3(0.);if(r.y<-.002){float t=uCam.y/-r.y;h=uCam+r*t;q=normalize(h-vec3(0.,1.5,2.1));
  if(h.z<0.){vec4 g=uGoboVP*vec4(h,1.);vec2 u=g.xy/g.w*.5+.5;float w=0.;for(int i=0;i<4;i++){vec4 k=textureLod(tGobo,u+(vec2(float(i&1),float(i>>1))-.5)*.004,1.6);w+=k.r*smoothstep(.02,.16,h.z+k.g/max(k.r,.01));}sh=1.-.62*w*.25*smoothstep(-30.,-6.,h.z);
   for(int i=0;i<8;i++){vec2 e=(h.xz-uFeet[i].xy)/vec2(.24,.17)/max(uFeet[i].z,.01);sh*=1.-step(.01,uFeet[i].z)*(.50*exp(-dot(e,e))+.42*exp(-dot(e,e)*5.));}}}
 float az=(atan(q.x,-q.z)*57.2958-uYaw)*uZoom,el=asin(q.y)*57.2958*uZoom;vec3 c=live(az,el);
 if(uLive.w>0.){float m=exp(-pow((el-.5)/3.2,2.))*uLive.w;c=mix(c,uHaze*1.5,m*smoothstep(.35,.8,fbm(vec2(az*.06-uTime*.035,el*.22+uTime*.01)))*.55);}c*=mix(vec3(.60,.72,1.),vec3(1.),sh)*mix(.55,1.,sh);
 float a=length(vec2(az,el-uSunEl0));c+=uVSun*uDay*(3.5*exp(-a*a/3.5)+.34*exp(-a/3.2)+.10*exp(-a/11.));
 c*=uWExp*uWTint;float lu=dot(c,vec3(.3,.6,.1));c=mix(mix(c,vec3(lu),.45)*vec3(.62,.74,1.)*.30,c,uDay);
 vec2 g2=vec2(az*.05,el*.05);float al=smoothstep(0.,.35,uWorld*1.5-.9*fbm(g2*2.4+uTime*.02)-.10*length(g2));gl_FragColor=vec4(c,al);}`,
  }));
  m.frustumCulled = false; m.renderOrder = -10; return m;
}
