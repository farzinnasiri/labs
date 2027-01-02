import * as T from 'three';
import { NOISE, WORLD, CODEC, SKY } from './glsl.js';
// Lens: haze, temporal antialiasing, depth of field, bloom, film response. View depth travels in the alpha channel of the scene buffer.
// The canvas keeps one size. Only the buffers behind it change when the machine is slow, and never between drawing and showing.
const V = 'varying vec2 u;void main(){u=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
export class Post {
  constructor(r, U) {
    this.r = r; this.U = U; this.fr = 0; this.cut = 2; this.pvp = new T.Matrix4(); this.vp = new T.Matrix4(); this.cam = new T.Camera(); this.tri = new T.Mesh(new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))); this.tri.frustumCulled = false; this.scene = new T.Scene(); this.scene.add(this.tri);
    const rt = (s = 0, depth = false) => new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: s, depthBuffer: depth, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    this.main = rt(4, true); this.haze = rt(); this.hist = [rt(), rt()]; this.half = rt(); this.dof = rt(); this.down = [rt(), rt(), rt(), rt(), rt()]; this.up = [rt(), rt(), rt(), rt()];
    const mk = (f, u) => new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: V, fragmentShader: 'precision highp float;varying vec2 u;' + f, uniforms: u });
    const C = `uniform float zf,ap,mr,slab;float coc(float z){float d=z-zf;d=sign(d)*max(0.,abs(d)-slab);return clamp(ap*d/max(z,.01),-1.,1.)*mr;}`; this.lens = { zf: { value: 200 }, ap: { value: 1 }, mr: { value: 10 }, slab: { value: 0 } };   // slab: depth either side of the focus that stays sharp
    const view = { inv: { value: new T.Matrix4() }, tn: { value: new T.Vector2() } }; this.view = view;
    // what the air in there does with light: the glow around the bright pixels, and sun standing between the towers
    this.mHaze = mk(`uniform sampler2D a;uniform mat4 inv;uniform vec2 tn;uniform vec3 camW;uniform float wallH;
#define STEPS 1
#define RSTEPS 1
${CODEC}${NOISE}${SKY}${WORLD}
void main(){if(rise<.05){gl_FragColor=vec4(0.);return;}float z=texture2D(a,u).a;vec3 rv=vec3((u*2.-1.)*tn,-1.);vec3 d=(inv*vec4(rv,0.)).xyz;float l=length(d);d/=l;float D=min(z*l,90.);if(d.y>.001)D=min(D,max(0.,wallH-camW.y)/d.y);vec3 c=vec3(0.);
 for(int i=0;i<3;i++){if(glow[i].w<=0.)continue;vec3 q=camW-glow[i].xyz;float b=dot(d,q),h=sqrt(max(dot(q,q)-b*b,.35));c+=vec3(.62,1.,.22)*glow[i].w*.030*(atan((D+b)/h)-atan(b/h))/h;}
 float ph=.07+1.5*pow(max(0.,dot(d,sunW)),6.);float j=ign(gl_FragCoord.xy+fr*5.588238),st=D/7.,s=0.;for(int i=0;i<7;i++){vec3 p=camW+d*st*(float(i)+j);float o=1.;for(int k=1;k<5;k++){vec3 q=p+sunW*float(k)*2.1;o*=1.-smoothstep(0.,1.2,hgt(q.xz)-q.y);}s+=o*exp(-max(p.y,0.)*.05)*inside(p.xz);}
 c+=sunC*ph*s*st*.00042+(ambC*.0002+glowCol*back*.0009)*D*.5;gl_FragColor=vec4(c*rise,1.);}`, { a: { value: this.main.texture }, ...view, ...U });
    // each frame is drawn a fraction of a pixel off and folded into the ones before it
    this.mTaa = mk(`uniform sampler2D a,h,v;uniform vec2 px;uniform mat4 inv,pvp,mi,mo;uniform vec2 tn;uniform vec3 eye;uniform float cut,hz;
vec3 y(vec3 c){c/=1.+max(c.r,max(c.g,c.b));return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0.,-.5)),dot(c,vec3(-.25,.5,-.25)));}vec3 iy(vec3 c){float t=c.x-c.z;c=vec3(t+c.y,c.x+c.z,t-c.y);return c/max(1.-max(c.r,max(c.g,c.b)),.004);}
vec4 S(vec2 p){vec4 s=texture2D(a,p);if(any(isnan(s))||any(isinf(s)))s=vec4(0.,0.,0.,1e3);return s;}
vec3 cr(vec2 p){vec2 q=p/px,c=floor(q-.5)+.5,f=q-c,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2;vec2 o=(c+w2/w)*px,m=(c-1.)*px,n=(c+2.)*px;
 vec4 s=vec4(texture2D(h,vec2(o.x,m.y)).rgb,1.)*w.x*w0.y+vec4(texture2D(h,vec2(m.x,o.y)).rgb,1.)*w0.x*w.y+vec4(texture2D(h,o).rgb,1.)*w.x*w.y+vec4(texture2D(h,vec2(n.x,o.y)).rgb,1.)*w3.x*w.y+vec4(texture2D(h,vec2(o.x,n.y)).rgb,1.)*w.x*w3.y;return max(s.rgb/s.a,0.);}
void main(){vec4 c=S(u);vec3 m,q,lo,hi,cy=y(c.rgb);float z=c.a;m=cy;q=cy*cy;lo=hi=cy;for(int i=0;i<4;i++){vec2 e=i<2?vec2(i*2-1,0):vec2(0,i*2-5);vec4 s=texture2D(a,u+e*px);if(!(s.r<1e5))s=c;vec3 k=y(s.rgb);m+=k;q+=k*k;lo=min(lo,k);hi=max(hi,k);z=min(z,s.a);}m/=5.;q=sqrt(max(q/5.-m*m,0.));
 vec3 w=(inv*vec4((u*2.-1.)*tn*z,-z,0.)).xyz+eye;{vec3 l=(mi*vec4(w,1.)).xyz;if(abs(l.x)<25.&&abs(l.y)<58.&&abs(l.z)<15.)w=(mo*vec4(l,1.)).xyz;}vec4 p=pvp*vec4(w,1.);vec2 o=p.xy/p.w*.5+.5;vec3 r=iy(cy);if(cut<.5&&p.w>0.&&o.x>0.&&o.y>0.&&o.x<1.&&o.y<1.){vec3 e=y(cr(o)),x=q*1.25+.002;vec3 a0=max(lo,m-x),a1=min(hi,m+x);vec3 mid=(a0+a1)*.5,ex=(a1-a0)*.5+1e-4,d=e-mid,t=abs(d/ex);float k=max(t.x,max(t.y,t.z));if(k>1.)e=mid+d/k;
  float sp=length((o-u)/px);r=iy(mix(e,cy,clamp(.075+sp*.004,.075,.16)));}
 gl_FragColor=vec4(r,c.a);}`, { a: { value: this.main.texture }, h: { value: null }, v: { value: this.haze.texture }, px: { value: new T.Vector2() }, pvp: { value: this.pvp }, mi: { value: new T.Matrix4() }, mo: { value: new T.Matrix4() }, eye: { value: new T.Vector3() }, cut: { value: 1 }, hz: { value: 0 }, ...view });
    this.mAdd = new T.ShaderMaterial({ depthTest: false, depthWrite: false, transparent: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, vertexShader: V, fragmentShader: 'precision highp float;varying vec2 u;uniform sampler2D a;void main(){gl_FragColor=vec4(texture2D(a,u).rgb,0.);}', uniforms: { a: { value: this.haze.texture } } });
    this.mHalf = mk(`uniform sampler2D a;uniform vec2 px;${C}void main(){vec4 s=vec4(0);float w=0.,z=1e9;for(int i=0;i<4;i++){vec4 t=texture2D(a,u+(vec2(i&1,i>>1)-.5)*px);t.rgb=min(t.rgb,vec3(7.));float k=1./(1.+max(t.r,max(t.g,t.b))*.25);s.rgb+=t.rgb*k;w+=k;z=min(z,t.a);}gl_FragColor=vec4(s.rgb/w,coc(z));}`, { a: { value: this.main.texture }, px: { value: new T.Vector2() }, ...this.lens });
    this.mDof = mk(`uniform sampler2D a;uniform vec2 px;uniform float mr;${NOISE}void main(){vec4 c=texture2D(a,u);float cs=abs(c.a);vec3 col=c.rgb;float tot=1.,big=cs,r=.7;float an=0.;float sc=mr*mr/92.;for(int i=0;i<64;i++){if(r>=mr)break;an+=2.39996323;vec4 s=texture2D(a,u+vec2(cos(an),sin(an))*px*r);float ss=abs(s.a);if(s.a>c.a)ss=min(ss,cs*2.);float m=smoothstep(r-.7,r+.7,ss);col+=mix(col/tot,s.rgb,m);tot+=1.;if(s.a<-1.)big=max(big,ss*m);r+=sc/r;}gl_FragColor=vec4(col/tot,big);}`, { a: { value: this.half.texture }, px: { value: new T.Vector2() }, mr: this.lens.mr });
    this.mDown = mk(`uniform sampler2D a;uniform vec2 px;uniform float th;void main(){vec3 s=texture2D(a,u).rgb*4.;for(int i=0;i<4;i++){vec2 o=(vec2(i&1,i>>1)*2.-1.)*px;s+=texture2D(a,u+o).rgb*2.+texture2D(a,u+vec2(o.x,0.)*(i<2?1.5:0.)+vec2(0.,o.y)*(i<2?0.:1.5)).rgb;}s/=16.;float l=max(s.r,max(s.g,s.b));s*=max(0.,l-th)/max(l,1e-4);gl_FragColor=vec4(s,1.);}`, { a: { value: null }, px: { value: new T.Vector2() }, th: { value: 0 } });
    this.mUp = mk(`uniform sampler2D a,b;uniform vec2 px;void main(){vec3 s=texture2D(b,u).rgb*4.;for(int i=0;i<4;i++){vec2 o=(vec2(i&1,i>>1)*2.-1.)*px;s+=texture2D(b,u+o).rgb*2.+texture2D(b,u+vec2(o.x,0.)*(i<2?1.5:0.)+vec2(0.,o.y)*(i<2?0.:1.5)).rgb;}gl_FragColor=vec4(texture2D(a,u).rgb+s/16.*.85,1.);}`, { a: { value: null }, b: { value: null }, px: { value: new T.Vector2() } });
    this.grade = { exposure: { value: 1 }, seed: { value: 0 }, asp: { value: 1 }, fade: { value: 1 }, flash: { value: 0 }, ab: { value: 0 }, warm: { value: new T.Vector3(1, 1, 1) } };
    this.mOut = mk(`uniform sampler2D a,d,b;uniform vec2 px;uniform float exposure,seed,asp,fade,flash,ab;uniform vec3 warm;${C}${NOISE}
vec3 agx(vec3 c){const mat3 m=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);const mat3 k=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
 c=m*c;c=clamp((log2(max(c,1e-10))+12.47393)/16.5,0.,1.);vec3 x2=c*c,x4=x2*x2;c=15.5*x4*x2-40.14*x4*c+31.96*x4-6.868*x2*c+.4298*x2+.1191*c-.00232;float l=dot(c,vec3(.2126,.7152,.0722));c=l+(pow(max(c,0.),vec3(1.16))*1.03-l)*1.22;return max(k*c,0.);}
vec3 A(vec2 v){return texture2D(a,v).rgb;}
void main(){vec2 q=u-.5;float r2=dot(q*vec2(min(asp,1.6),1.),q*vec2(min(asp,1.6),1.));vec2 o=q*r2*(.004+ab);
 vec4 f=texture2D(a,u),d0=texture2D(d,u),h=d0*.2;vec2 e=px*2.2;for(int i=0;i<8;i++){float t=float(i)*.7853982;h+=texture2D(d,u+vec2(cos(t),sin(t))*e*(i%2==0?1.5:1.))*(i%2==0?.08:.12);}if(any(isnan(f))||any(isinf(f)))f=vec4(h.rgb,zf);
 float k=smoothstep(.45,1.6,max(abs(coc(f.a)),h.a));vec3 c=mix(f.rgb,h.rgb,k);c.r+=mix(A(u-o).r-f.r,texture2D(d,u-o).r-d0.r,k);c.b+=mix(A(u+o).b-f.b,texture2D(d,u+o).b-d0.b,k);
 {vec3 b4=(A(u+vec2(px.x,0.))+A(u-vec2(px.x,0.))+A(u+vec2(0.,px.y))+A(u-vec2(0.,px.y)))*.25,sh=(f.rgb-b4)/(1.+f.rgb+b4);c=max(c+clamp(sh*.55,-.12,.12)*(1.+f.rgb)*(1.-k),0.);}c+=texture2D(b,u).rgb*.055;c*=warm*exposure*(1.-.42*smoothstep(.12,.95,r2*1.5));
 c=agx(c);c=pow(c,vec3(2.2));c=mix(c,vec3(.80,.93,.55),flash);float g=hash(gl_FragCoord.xy+seed)+hash(gl_FragCoord.yx+seed*1.7)-1.;c=pow(max(c,0.),vec3(1./2.2));c+=g*.0045;gl_FragColor=vec4(c*fade,1.);}`, { a: { value: this.main.texture }, d: { value: this.dof.texture }, b: { value: this.up[0].texture }, px: { value: new T.Vector2() }, ...this.lens, ...this.grade });
  }
  size(w, h) { if (w === this.w && h === this.h) return; this.w = w; this.h = h; this.cut = 2; this.main.setSize(w, h); this.hist.forEach(t => t.setSize(w, h)); const s = (t, k) => t.setSize(Math.max(2, w >> k), Math.max(2, h >> k)); s(this.haze, 1); s(this.half, 1); s(this.dof, 1); this.down.forEach((t, i) => s(t, i + 2)); this.up.forEach((t, i) => s(t, i + 2)); this.lens.mr.value = h * .0125; this.grade.asp.value = w / h; }
  pass(m, t) { this.tri.material = m; this.r.setRenderTarget(t); this.r.render(this.scene, this.cam); }
  render(scene, cam, inside) {
    const r = this.r, U = this.U, { w, h } = this, tv = Math.tan(cam.fov * Math.PI / 360); this.fr = (this.fr + 1) % 64; U.fr.value = this.fr;
    // the unjittered view, for finding where each pixel was last frame
    this.pvp.copy(this.vp); this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); const hl = (i, b) => { let f = 1, x = 0; for (; i > 0; i = i / b | 0) { f /= b; x += f * (i % b); } return x - .5; }, n = this.fr % 16 + 1, P = cam.projectionMatrix.elements, p8 = P[8], p9 = P[9]; P[8] += hl(n, 2) * 2 / w; P[9] += hl(n, 3) * 2 / h; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    r.setRenderTarget(this.main); r.clear(); r.render(scene, cam); P[8] = p8; P[9] = p9; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    this.view.tn.value.set(tv * cam.aspect, tv); this.view.inv.value.copy(cam.matrixWorld);
    if (inside) { this.view.inv.value.premultiply(U.w2l.value); this.pass(this.mHaze, this.haze); this.view.inv.value.copy(cam.matrixWorld); const ac = r.autoClear; r.autoClear = false; this.pass(this.mAdd, this.main); r.autoClear = ac; }
    const t = this.mTaa.uniforms; if (this.body) { t.mo.value.copy(this.was ??= this.body.matrixWorld.clone()); this.was.copy(this.body.matrixWorld); t.mi.value.copy(this.was).invert(); } // the phone can shake or be picked up, so follow where it was
     t.h.value = this.hist[0].texture; t.px.value.set(1 / w, 1 / h); t.eye.value.copy(cam.position); t.cut.value = this.cut > 0 ? 1 : 0; this.cut--; this.pass(this.mTaa, this.hist[1]); this.hist.reverse(); const src0 = this.hist[0].texture;
    this.mHalf.uniforms.a.value = this.mOut.uniforms.a.value = src0; this.mHalf.uniforms.px.value.set(1 / w, 1 / h); this.pass(this.mHalf, this.half); this.mDof.uniforms.px.value.set(2 / w, 2 / h); this.pass(this.mDof, this.dof);
    let src = this.dof; this.down.forEach((t, i) => { const m = this.mDown.uniforms; m.a.value = src.texture; m.px.value.set(1 / src.width, 1 / src.height); m.th.value = i ? 0 : .6; this.pass(this.mDown, t); src = t; });
    for (let i = 3; i >= 0; i--) { const m = this.mUp.uniforms; m.a.value = this.down[i].texture; m.b.value = src.texture; m.px.value.set(1 / src.width, 1 / src.height); this.pass(this.mUp, this.up[i]); src = this.up[i]; }
    this.mOut.uniforms.px.value.set(1 / w, 1 / h); this.grade.seed.value = Math.random() * 50; this.pass(this.mOut, null);
  }
}
