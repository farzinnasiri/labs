// The place inside the hole. Everything in the room, drawn out along what happened to it: fine straight strands in three directions, coloured by the room itself.
// Where all three cross at one instant, the room stands there. One ray per pixel walks through the bundles from front to back; every line is filtered to the size of the pixel, so nothing flickers.
import * as S from './shaders.js'; import { G, H, MOMENTS, FUTURE, momentAt } from './journey.js'; import { norm, cross } from './math.js';
export const LAYERS = 12, PW = 1536, PH = 864; const FW = 2048, FH = 64, MX = 16, MY = 16, MZ = 24;
const v3 = a => `vec3(${a.map(v => v.toFixed(4)).join(',')})`;
export const latticeF = `#version 300 es
precision highp float;precision highp int;precision highp sampler2DArray;precision highp sampler2D;
in vec2 uv;layout(location=0) out vec4 o;layout(location=1) out vec4 oT;uniform sampler2DArray uPic,uFib;uniform sampler2D uMap,uC;uniform vec2 uRes;uniform vec3 uCam,uX,uY,uZ,uCamP,uXP,uYP,uZP,uHoleD;uniform vec4 uProj[${LAYERS}];uniform float uGlow[5];uniform sampler2D uD;uniform mat4 uIVP;uniform vec3 uEye;uniform float uPull,uBack,uAim,uTime,uFind,uOpen,uLen,uRoom,uLive,uGain,uIn;
const vec3 G=${v3(G)},H=${v3(H)};
float h1(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float pos(float n,float g,float h){float k=floor(n*.5);return k*g+(n-2.*k>.5?h:-h);}
vec4 info(vec3 id){ivec3 c=ivec3(id)+ivec3(8,8,14);if(any(lessThan(c,ivec3(0)))||any(greaterThan(c,ivec3(15,15,23))))return vec4(0);return texelFetch(uMap,ivec2(c.x,c.y+16*c.z),0);}
// colour of a point of the room (relative to its middle), as the picture taken from the front shows it
vec2 seen(vec3 p,float L){float d=max(.4,4.85-p.z);vec4 j=uProj[int(L)];return vec2(p.x*j.z,p.y+.18)/d/j.xy*.5+.5;}
vec3 pic(vec2 u,float L,float lod){return textureLod(uPic,vec3(clamp(u,.004,.996),L),lod).rgb;}
// one bundle on one face. across: q[ax], along: q[al] (0 = the crossing). B names the bundle
vec3 tone(vec3 c){c=c*c*.8+c*.2;float g=dot(c,vec3(.3,.6,.1));c=mix(vec3(g),c,.92);return c/(.16+g*1.15)*.26;}
const float ED[48]=float[48](-3.40,-3.31,-2.17,-0.97,0.97,2.17,3.31,3.40,-1.70,-1.53,-0.86,-0.47,-0.07,0.33,0.74,1.50,-3.30,-3.30,-2.72,-1.52,-0.82,0.38,2.60,3.20,-1.70,-1.70,-1.20,-0.61,-0.02,0.57,1.16,1.50,-3.40,-3.40,-1.95,-1.95,1.95,1.95,3.40,3.40,-3.30,-3.30,-2.04,-2.04,0.60,0.60,3.20,3.20); // back wall: uprights, shelves. side walls: window frames, sills and rails. floor and ceiling: corners and rug
vec3 edge(float q,int set){float e=ED[set*8],lo=-9.,hi=9.;for(int i=1;i<8;i++){float n=ED[set*8+i];if(n-e<.001)continue;float m=.5*(e+n);if(q<m){hi=m;break;}lo=m;e=n;}return vec3(e,max(lo,-H.x),min(hi,H.x));}
vec4 strand(vec3 q,int ax,int al,vec3 B,vec3 id,float foot,float ftl,vec4 inf){
 if((int(inf.b*255.+.5)>>al&1)==0)return vec4(0);float main_=inf.a,hq=H[ax],hl=H[al],Q=q[ax],l=q[al],a=max(0.,abs(l)-hl),gh=G[al]*.5-hl;if(a>uLen)return vec4(0);
 float ec=1.;if(uFind>0.){int fa=3-ax-al,set=fa==2?(ax==0?0:1):fa==0?(ax==2?2:3):(ax==0?4:5);vec3 e=edge(Q,set);float u=min(uFind,.985),v=1.-u,wd=(e.z-e.y)*v,s0=e.x+(Q-e.x)/v;if(s0<e.y-foot/v||s0>e.z+foot/v)return vec4(0);ec=clamp(min(s0-e.y,e.z-s0)*v/foot+.5,0.,1.)*min(1.,wd/foot);foot/=mix(1.,v,.5);Q=clamp(s0,-hq,hq);}
 float r=h1(B+.5),row=floor(h1(B+3.3)*64.),w=(Q+hq)*.13+r*7.;vec2 g=vec2(foot*.13,0);
 vec4 f=textureGrad(uFib,vec3(w,.5,row),g,g*0.),k=textureGrad(uFib,vec3(w*.17+r*3.,.5,mod(row+9.,64.)),g*.17,g*0.);
 float side=l<0.?-1.:1.,end=min(abs(l),hl*(.10+.86*f.b));vec3 p=q;p[al]=side*end;if(al!=2&&ax!=2)p.z=min(p.z,.4);if(al==2)p.z=min(p.z,1.9);
 float L=floor(inf.g*255.+.5),lo=log2(max(max(foot,ftl*step(a,0.))*110.,1.));vec3 c=tone(pic(seen(p,L),L,lo));float u=a/gh,lit=inf.r;
 if(u>.25){vec3 nb=id;nb[al]+=side;vec4 i2=info(nb);float m=.5*smoothstep(.25,1.,u);main_=mix(main_,i2.a,m);float L2=floor(i2.g*255.+.5);vec3 p2=p;p2[al]=-p[al];c=mix(c,tone(pic(seen(p2,L2),L2,lo)),m);lit=mix(lit,i2.r,m);}
 float near=exp(-a*.12),broad=smoothstep(.42,.80,k.g),fine=f.g*f.g,fall=.16+(.35+.95*lit)*near;fall*=mix(.45,1.,main_);
 float fade=1./(1.+foot*foot*1600.),run=fract(l*.012-uTime*.05*(r>.5?1.:-1.)+f.a*2.+r*9.),pulse=exp(-pow((run-.5)*11.,2.))*fade;
 vec3 tint=mix(vec3(1.,.84,.66),vec3(.66,.82,1.),smoothstep(.45,.75,f.a)),lum=c*(.30+2.4*fine)*fall+(c*.7+tint*.35)*broad*(.6+.9*f.g)*fall*(1.-.6*smoothstep(0.,1.2,hl-abs(l)))*(.35+.9*f.b)+tint*(pow(f.g,4.)*1.1*fall+pulse*fine*1.5*(.10+fall));
 float e=smoothstep(hq,hq-foot*1.5-.02,abs(Q)),cover=mix(f.r,1.,broad*.9);if(uLen<50.)e*=smoothstep(uLen,uLen*.5,a)*smoothstep(0.,14.,uLen);
 cover*=ec;if(al==2)cover*=l>0.?mix(.62,.34,lit):.62;return vec4(lum,cover*e*mix(.16,1.,max(main_*main_,lit*exp(-a*.10))));}
vec4 drawn(vec2 u){ // the live picture as a long exposure: everything leaves a trail on its way round and in. Trails begin at the shadow and reach further out with time
 vec3 h=vec3(dot(uHoleD,uX)/dot(uX,uX),dot(uHoleD,uY)/dot(uY,uY),dot(uHoleD,uZ));vec2 as=vec2(length(uX)/length(uY),1),c=h.xy/h.z,d=(u-c)*as;float r=max(length(d),1e-3),R=tan(min(uOpen,1.35))/length(uY),x=max(r/R,.35),k=smoothstep(0.,1.,uPull*2.5-.26*max(0.,log(x))),an=atan(d.y,d.x);
 float LL=1.75*k*uPull,tw=.75*k,cy=an/6.2831853+.10*log(max(r,.02)*3.)*k,ft=.55/(uRes.y*max(r,.02));vec4 f=textureGrad(uFib,vec3(cy*3.,.5,21.),vec2(ft*3.,0),vec2(0)),g=textureGrad(uFib,vec3(cy*9.,.5,40.),vec2(ft*9.,0),vec2(0));
 float lod=clamp(log2(r*(LL+tw)*uRes.y*.5/18.+1.)+.2,0.,3.6);vec3 a=vec3(0);float ws=0.;for(int i=0;i<18;i++){float s=(float(i)+.5)/18.,q=r*exp(LL*(s*(.7+.6*f.b)+.55*(g.b-.5)+.45*(f.a-.5))),A=an+tw*s*.5,w0=1.-.75*s;vec2 w=(c+vec2(cos(A),sin(A))*q/as)*.5+.5;vec2 e=smoothstep(vec2(-.15),vec2(.05),w)*smoothstep(vec2(1.15),vec2(.95),w);w0*=e.x*e.y+1e-4;a+=min(textureLod(uC,clamp(w,.002,.998),lod).rgb,vec3(7.))*w0;ws+=w0;}
 a/=ws;float line=.07+2.3*g.g+4.*f.g*f.g;float live=(1.-smoothstep(0.,.22,k))*step(uPull,.75);return vec4(a*mix(1.,line*(.55+.45*g.r)*1.25,k*.9)*exp(-uPull*uPull*.35*max(0.,log(x))*k)*(1.-live),live);}
uniform vec2 uJ;void main(){vec2 u=uv*2.-1.+uJ;vec3 D=normalize(uZ+uX*u.x+uY*u.y);vec3 dD=uOpen<3.1?vec3(0):D-normalize(uZP+uXP*u.x+uYP*u.y);D+=vec3(1.3e-5);vec4 back=vec4(0);if(uLive>0.)back=uPull>0.?drawn(u):vec4(0,0,0,1);oT=vec4(0);float far=1e9;if(uLive>1.5){float dz=textureLod(uD,uv,0.).x;if(dz<1.){vec4 e=uIVP*vec4(u,dz*2.-1.,1);far=distance(e.xyz/e.w,uEye);}}float m=uIn;
 if(uOpen<3.1){float an=acos(clamp(dot(D,uHoleD),-1.,1.));float ring=exp(-pow((an/uOpen-1.02)*mix(30.,9.,smoothstep(.3,1.4,uOpen)),2.))*(1.-smoothstep(1.,2.2,uOpen));vec3 pp=D-uHoleD*dot(D,uHoleD);back*=mix(1.,smoothstep(uOpen*.90,uOpen*1.0,an),smoothstep(.0,.35,uPull));back.rgb+=vec3(1.,.80,.58)*ring*smoothstep(.25,.7,uPull)*(2.4+2.*dot(normalize(pp+1e-5),normalize(uX)*-.8+normalize(uY)*.4));m*=smoothstep(uOpen,uOpen*.90,an);if(m<.003){oT=vec4(back.a);o=vec4(back.rgb,-1);return;}float a2=an*max(1.,1.25/uOpen);D=normalize(uHoleD*cos(a2)+normalize(pp+1e-6)*sin(a2)+vec3(1.3e-5));}
 float px=2.*length(uY)/uRes.y*(uOpen<1.25?1.25/uOpen:1.);vec3 sg=sign(D),n;for(int a=0;a<3;a++){float k=floor((uCam[a]+H[a])/G[a]),r=uCam[a]-(k*G[a]-H[a]),up=2.*k+1.+(r>=2.*H[a]?1.:0.);n[a]=D[a]>0.?up:up-1.;}
 vec3 col=vec3(0);float T=1.;vec2 dw=vec2(0);
 for(int i=0;i<44;i++){vec3 t3=vec3((pos(n.x,G.x,H.x)-uCam.x)/D.x,(pos(n.y,G.y,H.y)-uCam.y)/D.y,(pos(n.z,G.z,H.z)-uCam.z)/D.z);int a=t3.x<t3.y?(t3.x<t3.z?0:2):(t3.y<t3.z?1:2);float t=t3[a],nn=n[a];n[a]+=sg[a];if(t>150.||T<.02)break;float hid=t>far?1.-uBack:1.;if(hid<.01)break;if(t<.05)continue;
  vec3 P=uCam+D*t,id=floor(P/G+.5);id[a]=floor(nn*.5);vec3 q=P-id*G;int b=(a+1)%3,c=(a+2)%3;bool ib=abs(q[b])<H[b],ic=abs(q[c])<H[c];if(!ib&&!ic)continue;
  float hi=mod(nn,2.),ft=px*t/max(abs(D[a]),.06),coc=abs(1./t-1./22.)*.004*t;vec4 inf=info(id),s;float glow=1.;float LL=floor(inf.g*255.+.5);if(inf.r>.1)glow=LL==3.?1.8:LL==1.?2.1:1.;if(id.z<-6.5&&inf.r>.1){int w=id.y==0.?2:id.x<0.?(id.y>0.?0:1):(id.y>0.?4:3);glow*=1.35*mix(1.,.50+1.0*uGlow[w],uAim);}bool out_=(D[a]>0.)==(hi>.5);
  vec3 V=((uCam-uCamP)+dD*t)*.42;V-=D*(V[a]/D[a]);vec3 F=vec3(px*t)+abs(D)*(ft-px*t)+coc+abs(V);
  vec4 s1=vec4(0),s2=vec4(0);if(ib){vec3 B=id;B[c]=-40.-float(c);B[a]+=.37*hi;s1=strand(q,b,c,B,id,F[b],F[c],inf);if(ic&&a==1)s1.a*=.3*(1.-min(1.,inf.r*3.));}
  if(ic){vec3 B=id;B[b]=-40.-float(b);B[a]+=.37*hi;s2=strand(q,c,b,B,id,F[c],F[b],inf);if(ib&&a!=1)s2.a*=.3*(1.-min(1.,inf.r*3.));} // where two bundles share a face, one direction leads: never a grid
  s=vec4((s1.rgb*s1.a+s2.rgb*s2.a)/max(s1.a+s2.a,1e-3),1.-(1.-s1.a)*(1.-s2.a));
  if(ib&&ic&&inf.r>.01){ // the crossing: looking in, the strands thin out; behind them stands the room, its edges still running out into them
   float lf=log2(max(max(F[b],F[c])*230.,2.)),in_=smoothstep(0.,.9,min(H[b]-abs(q[b]),H[c]-abs(q[c])));if(!out_)s.a*=1.-min(1.,inf.r*1.6)*in_;else if(a!=2||hi<.5){float L=floor(inf.g*255.+.5),j1=textureLod(uFib,vec3(q[c]*.11+L*.3,.5,11.),lf).r,j2=textureLod(uFib,vec3(q[b]*.11+L*.3,.5,12.),lf).r,k=smoothstep(1.,.80,(a==1?-q.z:abs(q[b]))/H[b]+.50*(j1-.62))*smoothstep(1.,.80,(a==0?-q.z:abs(q[c]))/H[c]+.50*(j2-.62));
    k=mix(k,1.,smoothstep(.15,.65,uFind));if(a!=2)k*=smoothstep(3.2,.8,q.z);
    vec2 w=seen(q,L);float dd=max(.4,4.85-q.z);vec3 pc=pic(w,L,log2(max((px*t+.35*length(V))/dd/uProj[int(L)].y*.5*${PH}.,1.)));pc=(pc*pc*1.3+pc*.35)*1.75*glow*exp(min(t,90.)*.016);k*=smoothstep(.0,.03,w.x)*smoothstep(1.,.97,w.x)*smoothstep(-.30,-.02,w.y)*smoothstep(1.30,1.02,w.y)*min(1.,inf.r*2.)*uRoom;s=vec4(mix(s.rgb*s.a,pc,k),mix(s.a,1.,k));s.rgb/=max(s.a,.01);}}
  float fog=exp(-t*.026),nr=smoothstep(.15,2.6,t);s.a*=nr*hid;vec3 ad=T*s.a*s.rgb*fog;col+=ad;{float w=ad.r+ad.g+ad.b+.004*T*s.a;dw+=vec2(w*min(t,150.),w);}T*=1.-s.a*.97;}
 col=col*uGain+T*vec3(.0010,.0014,.0026)*(1.-uLive);oT=vec4(uLive>1.5?uBack*mix(1.,T,m):back.a*(1.-m));o=vec4(uLive>1.5?col*m:mix(back.rgb,col,m),dw.y>0.?dw.x/dw.y:150.);}`;
// keeps the fine lines still: earlier frames are laid under this one where the strands really were
const holdF = `#version 300 es
precision highp float;precision highp sampler2D;${S.UPS}in vec2 uv;out vec4 o;uniform sampler2D uT,uB;uniform vec3 uCam,uX,uY,uZ,uCamP,uXP,uYP,uZP;uniform float uKeep;
void main(){vec2 s=(uv-uJit)*uRes,b=floor(s)+.5;float r=uOut.y/uRes.y,dm=0.,dn=0.;vec3 B=textureLod(uB,uv,0.).rgb,w=vec3(1e-5);Near n=Near(vec3(0),vec3(0),vec3(0),vec3(0),0.);float still_=textureLod(uC,uv,0.).a;
 for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=b+vec2(x,y),u=c/uRes;vec4 q=textureLod(uC,u,0.);vec3 k=Y(q.rgb+B*textureLod(uT,u,0.).r);take(n,k,c-s,r,w);float z=k.x+.002;dm+=q.a*z;dn+=z;}
 vec2 u=uv*2.-1.;vec3 P=uCam+normalize(uZ+uX*u.x+uY*u.y)*(dm/dn)-uCamP;float z=dot(P,uZP);vec2 h=vec2(dot(P,uXP)/dot(uXP,uXP),dot(P,uYP)/dot(uYP,uYP))/z*.5+.5;if(still_<0.){h=uv;z=1.;}
 o=settle(n,w,h,z<.05?0.:uKeep,1.25);}`;
const copyF = `#version 300 es\nprecision highp float;in vec2 uv;out vec4 o;uniform sampler2D uP;void main(){vec3 c=textureLod(uP,uv,0.).rgb;c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14);o=vec4(clamp(c,0.,1.),1);}`;
// bundles of fine lines, each row another one. r: how much it covers, g: how bright
export function fibres() { const f = new Uint8Array(FW * FH * 4); let s = 11; const R = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; for (let j = 0; j < FH; j++) { let i = 0; while (i < FW) { const gap = R() < .72 ? 0 : Math.floor(R() ** 2 * 26), w = 2 + Math.floor(R() ** 2.6 * 22), cov = R() < .1 ? .3 : .85 + .15 * R(), l = R() < .07 ? .75 + .25 * R() : .06 + R() ** 1.8 * .45, e = R(), h = R(); for (let k = 0; k < gap && i < FW; k++, i++) f.set([0, 0, 255 * e, 255 * h], (j * FW + i) * 4); for (let k = 0; k < w && i < FW; k++, i++) { const m = 1 - .35 * Math.abs((k + .5) / w * 2 - 1) ** 2; f.set([255 * cov, 255 * l * m, 255 * e, 255 * h], (j * FW + i) * 4); } } } return f; }
export class Lattice {
  constructor(R) { const gl = R.gl; this.R = R; R.progs.lattice = R.program('lattice', S.fsV, latticeF); R.progs.keep = R.program('keep', S.fsV, copyF); R.progs.hold = R.program('hold', S.fsV, holdF);
    const arr = (fmt, w, h, d) => { const id = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, id); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, Math.floor(Math.log2(Math.max(w, h))) + 1, fmt, w, h, d); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return { id, w, h, t: gl.TEXTURE_2D_ARRAY }; };
    this.pic = arr(gl.SRGB8_ALPHA8, PW, PH, LAYERS); for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D_ARRAY, p, gl.CLAMP_TO_EDGE);
    this.fib = arr(gl.RGBA8, FW, 1, FH); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, 0, FW, 1, FH, gl.RGBA, gl.UNSIGNED_BYTE, fibres()); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    this.fb = Array.from({ length: LAYERS }, (_, i) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, this.pic.id, 0, i); return { f, w: PW, h: PH }; }); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.map = R.tex(MX, MY * MZ, gl.RGBA8, gl.NEAREST); this.cells = new Uint8Array(MX * MY * MZ * 4); this.proj = new Float32Array(LAYERS * 4).fill(1); }
  // keeps the picture that was just drawn. Layers 0 to 5: the six rooms. 6 to 11: moments of this visit
  keep(layer, fov, mirror, mips = true) { const R = this.R, gl = R.gl; gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(R.vaoEmpty); R.fs(this.fb[layer], 'keep', { uP: R.tM }); const t = Math.tan(fov / 2); this.proj.set([t * R.W / R.H, t, mirror ? -1 : 1, 0], layer * 4); if (mips) this.mips(); }
  mips() { const gl = this.R.gl; gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.pic.id); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); }
  // which crossing shows what. l: { home, rooms: the five others, lit: [5], past: layers of the moments }
  chart(l) { cells(this.cells, l); const gl = this.R.gl; gl.bindTexture(gl.TEXTURE_2D, this.map.id); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, MX, MY * MZ, gl.RGBA, gl.UNSIGNED_BYTE, this.cells); }
}
// per crossing. r: how much of a room stands there, g: which picture, b: which of its three bundles exist, a: how much it is part of the way
export function cells(c, l) { let s = 99; const R = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296, at = (x, y, z) => (x + 8 + 16 * (y + 8) + 256 * (z + 14)) * 4, S = new Map(); const line = (a, x, y, z) => a === 0 ? `x${y},${z}` : a === 1 ? `y${x},${z}` : `z${x},${y}`;
  for (let k = 0; k < MOMENTS; k++) S.set(momentAt(k).join(), [k ? l.past?.[k] ?? 6 + k : l.home, 1]); FUTURE.forEach((f, i) => S.set(f.join(), [l.rooms[i], l.lit[i]])); const has = new Map(); for (const k of S.keys()) { const [x, y, z] = k.split(',').map(Number); for (const a of [0, 1, 2]) has.set(line(a, x, y, z), z < -6 ? (a === 2 ? .3 : .45) : 1); } has.set('z0,0', 1); for (const z of [-5, -6]) for (const x of [-1, 0, 1]) { has.set('x' + x + ',' + z, 0); has.set('y' + x + ',' + z, 0); } for (let z = 1; z < 10; z++) { has.set('x0,' + z, 0); has.set('y0,' + z, 0); }
  for (let z = -14; z < 10; z++) for (let y = -8; y < 8; y++) for (let x = -8; x < 8; x++) { const o = at(x, y, z), k = S.get([x, y, z].join()); let bits = 0, m = 0; for (const a of [0, 1, 2]) { const n = line(a, x, y, z); if (!has.has(n)) { const q = Math.abs(x) + Math.abs(y); has.set(n, R() < (z < -6 ? .13 : a === 2 ? (q > 1 ? .30 : 0) : .30) ? .5 : 0); } const v = has.get(n); if (v && !(a === 2 && x === 0 && y === 0 && z === -6) && !(a === 2 && z > -6 && Math.abs(x) === 1 && Math.abs(y) === 1)) { bits |= 1 << a; m = Math.max(m, v); } } c[o] = k ? 255 * k[1] : 0; c[o + 1] = k ? k[0] : z < -6 ? l.rooms[Math.floor(R() * 5)] : R() < .5 ? l.home : 6 + Math.min(MOMENTS - 1, Math.max(1, -z)); c[o + 2] = bits; c[o + 3] = 255 * (!k && !x && !y && z === -5 ? .25 : m); /* the way ends here and divides */ } return c; }

// the description of a frame inside, for the renderer. p: place(), q: place() a frame earlier. axes: camera axes of the live picture, if it is still to be seen
// mir: -1 in the mirrored room, whose finished picture is turned over at the very end
export function view(p, asp, look, mir = 1) { const z = look ? look.z : norm(p.tgt.map((v, i) => v - p.cam[i])), x0 = norm(cross(z, [0, 1, 0])), y0 = cross(x0, z), c = Math.cos(p.roll), s = Math.sin(p.roll), th = Math.tan(p.fov / 2), x = look ? look.x : x0.map((v, i) => v * c + y0[i] * s), y = look ? look.y : y0.map((v, i) => v * c - x0[i] * s); return { uCam: p.cam, uZ: z, uX: x.map(v => v * th * asp * mir), uY: y.map(v => v * th), uHoleD: [0, 0, -1], uOpen: 9, uLen: 200, uRoom: 1, uLive: 0, uPull: 0, uBack: 1, uGlow: [0, 0, 1, 0, 0], uFind: 0, uAim: 0, uGain: 3.5, uIn: 1 }; }
