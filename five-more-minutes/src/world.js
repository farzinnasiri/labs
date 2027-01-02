import * as T from 'three';
import { CODEC, NOISE, SKY, GOBO, WORLD } from './glsl.js';
import { W, H, N } from './lcd.js';
import { PX, LCD_CY, LCD_Z } from './phone.js';

export const SX = W, SZ = H * 1.2, HW = W * 4, HH = H * 4, TOP = 32;
// a unit block whose bevel keeps its size however the block is stretched
function block(ang) {
  const n = ang.length, P = [], Nn = [], I = [];
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) { const o = P.length / 3;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = i < n / 2 ? -1 : 1, b = j < n / 2 ? -1 : 1, v = [0, 0, 0], m = [0, 0, 0], ta = Math.tan(ang[i]) * a, tb = Math.tan(ang[j]) * b; v[ax] = s; v[(ax + 1) % 3] = a; v[(ax + 2) % 3] = b; m[ax] = s; m[(ax + 1) % 3] = ta; m[(ax + 2) % 3] = tb; const l = Math.hypot(...m); P.push(...v); Nn.push(...m.map(q => q / l)); }
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = o + j * n + i; s > 0 ? I.push(a, a + 1, a + n, a + 1, a + n + 1, a + n) : I.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); } }
  const g = new T.InstancedBufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(Nn, 3)); g.setIndex(I); return g;
}
const q45 = Math.PI / 4, q22 = Math.PI / 8;
const VB = `in vec3 iC,iH;in vec4 iQ,iM;uniform vec3 camW;out vec3 vW,vN,vLp;flat out vec3 fC,fH;flat out vec4 fM;flat out mat3 fR;out float vZ;
mat3 rot(vec4 q){vec3 a=q.xyz*q.w*2.,b=q.xyz*q.xyz*2.;float xy=q.x*q.y*2.,xz=q.x*q.z*2.,yz=q.y*q.z*2.;return mat3(1.-b.y-b.z,xy+a.z,xz-a.y,xy-a.z,1.-b.x-b.z,yz+a.x,xz+a.y,yz-a.x,1.-b.x-b.y);}
void main(){mat3 R=rot(iQ);float bv=min(.16*iM.w,min(iH.x,min(iH.y,iH.z))*.48);vec3 l=position*(iH-bv)+normal*bv;vLp=l;vW=iC+R*l;vN=R*normal;fC=iC;fH=iH;fM=iM;fR=R;vec4 v=viewMatrix*modelMatrix*vec4(vW,1.);vZ=-v.z;gl_Position=projectionMatrix*v;}`;
const FB = `precision highp float;in vec3 vW,vN,vLp;flat in vec3 fC,fH;flat in vec4 fM;flat in mat3 fR;in float vZ;uniform vec3 camW;out vec4 o;
#define STEPS 22
#define RSTEPS 20
${CODEC}${NOISE}${SKY}${WORLD}
void main(){vec3 n=normalize(vN),rd=normalize(vW-camW);float j=ign(gl_FragCoord.xy+fr*5.588238),dark=min(fM.x,1.);if(dot(n,rd)>0.)n=reflect(n,rd);
 float F=.045+.955*pow(1.-max(0.,-dot(n,rd)),5.);vec3 R=reflect(rd,n);vec3 refl=min(trace(vW+n*.35,R,j,2.2),vec3(7.));
 vec3 ld=refract(rd,n,.66)*fR;vec3 tt=(sign(ld)*fH-vLp)/(ld+sign(ld)*1e-5);float t=min(tt.x,min(tt.y,tt.z))*max(1.,fM.x);vec3 ex=fC+fR*(vLp+ld*min(tt.x,min(tt.y,tt.z))),wd=fR*ld;
 vec3 L;if(wd.y<-.02){vec2 q=ex.xz+wd.xz/max(-wd.y,.03)*max(ex.y,0.);L=emis(q)*inside(q)+ambC*.02;}else L=sky(wd,4.5)*.55+panel(ex.xz)*.12;
 vec3 sg=mix(vec3(.10,.03,.26),vec3(1.15,.80,1.45),dark);vec3 c=L*exp(-sg*t);
 float sh=shade(vW+n*.3,j);float ao=occ(vW,n);float fl=exp(-max(vW.y,0.)*.16);
 c+=sunC*sh*mix(vec3(.055,.075,.022),vec3(.0045,.0065,.0025),dark)*(.35+1.6*pow(max(0.,dot(rd,sunW)),5.))*(.4+.6*max(0.,n.y+.3));
 c+=mix(vec3(.16,.2,.08),vec3(.008,.011,.008),dark)*(sunC*.32*sh*max(0.,dot(n,sunW))+ambC*ao*(.55+.45*n.y)+panel(vW.xz+n.xz*2.)*fl*(.55-.45*n.y)*(1.-.7*lev(vW.xz+n.xz*2.)));
 if(fM.x>1.5){c*=.07;refl*=.6;}c=c*(1.-F)*mix(.55,1.,ao)+refl*F*mix(.5,1.,ao);vec3 h=normalize(sunW-rd);c+=min(sunC*sh*(pow(max(0.,dot(n,h)),420.)*1.2+pow(max(0.,dot(n,h)),40.)*.022),vec3(2.6));
 c+=points_(vW,n,.3)*mix(.22,.07,dark)+points_(vW,R,0.)*F*.6;
 if(fM.y>0.){float e=pow(max(0.,-dot(n,rd)),.6);c=mix(c,vec3(.78,1.,.30)*(1.2+2.6*e)*fM.y,min(1.,fM.y));}
 o=vec4(c,vZ);}`;

export class World {
  constructor(U, lcd) {
    this.U = U; this.lcd = lcd; this.h = new Float32Array(N); this.vel = new Float32Array(N); this.waves = []; this.debris = []; this.letters = null; this.group = new T.Group();
    this.group.matrixAutoUpdate = false; this.sink(0);
    this.lcdData = new Uint8Array(N); this.lcdT = new T.DataTexture(this.lcdData, W, H, T.RedFormat); this.hd = new Uint8Array(HW * HH); this.hmap = new T.DataTexture(this.hd, HW, HH, T.RedFormat); for (const t of [this.lcdT, this.hmap]) { t.minFilter = t.magFilter = T.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; }
    U.lcdT.value = this.lcdT; U.hmap.value = this.hmap; this.camW = U.camW;
    const bm = new T.ShaderMaterial({ glslVersion: T.GLSL3, uniforms: U, vertexShader: VB, fragmentShader: FB });
    const inst = (g, max) => { const b = new T.InstancedInterleavedBuffer(new Float32Array(max * 14), 14); b.setUsage(T.DynamicDrawUsage); [['iC', 3, 0], ['iH', 3, 3], ['iQ', 4, 6], ['iM', 4, 10]].forEach(([n, s, o]) => g.setAttribute(n, new T.InterleavedBufferAttribute(b, s, o))); const m = new T.Mesh(g, bm); m.frustumCulled = false; m.buf = b; m.max = max; m.n = 0; this.group.add(m); return m; };
    this.field = inst(block([q45, 0, 0, q45]), 4600); this.fine = inst(block([q45, q22, 0, 0, q22, q45]), 90);
    this.floor = this.makeFloor(); this.walls = this.makeWalls(); this.ceil = this.makeCeiling(); this.motes = this.makeMotes();
  }
  // the floor drops away under the glass as you come closer, so the walls are already there when you pass through
  sink(units) { this.group.matrix.set(PX, 0, 0, -42 * PX, 0, 0, -PX, LCD_CY + SZ / 2 * PX, 0, PX, 0, LCD_Z - units * PX, 0, 0, 0, 1); this.group.matrixWorldNeedsUpdate = true; }
  put(m, x, y, z, a, b, c, q, dark, em = 0, bev = 1) { if (m.n >= m.max) return; const d = m.buf.array, o = m.n++ * 14; d[o] = x; d[o + 1] = y; d[o + 2] = z; d[o + 3] = a; d[o + 4] = b; d[o + 5] = c; d[o + 6] = q[0]; d[o + 7] = q[1]; d[o + 8] = q[2]; d[o + 9] = q[3]; d[o + 10] = dark; d[o + 11] = em; d[o + 12] = 0; d[o + 13] = bev; }
  makeFloor() {
    const g = new T.PlaneGeometry(99, 70, 30, 22); g.rotateX(-Math.PI / 2); g.translate(42, 0, SZ / 2);
    const m = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: this.U, vertexShader: 'uniform float inOn,sunk;varying vec3 vW,vR;varying float vZ;void main(){vW=position;vec3 q=position;if(inOn<.5){vec2 m=vec2((q.x-42.)*.375,15.3-(q.z-28.8)*.375);q.y-=max(0.,(8.45-(9.5-.0052*m.x*m.x-.00052*(m.y+6.)*(m.y+6.)))/.375-sunk);}vec4 w=modelMatrix*vec4(q,1.);vR=w.xyz;vec4 v=viewMatrix*w;vZ=-v.z;gl_Position=projectionMatrix*v;}',
      fragmentShader: `precision highp float;varying vec3 vW,vR;varying float vZ;uniform vec3 camW;uniform float sunOut,inOn,lift;
#define STEPS 26
#define RSTEPS 24
${CODEC}${NOISE}${SKY}${GOBO}${WORLD}
float cell(vec2 q,out float gap){vec2 fw=max(fwidth(q),1e-4),p=q-.5,i=floor(p),f=clamp((p-i-.5)/fw+.5,0.,1.);vec2 e=abs(fract(q)-.5);vec2 g=smoothstep(.5-.045-fw*.5,.5-.045+fw*.5,e);gap=max(g.x,g.y)*(1.-smoothstep(.25,.9,max(fw.x,fw.y)));return texture2D(lcdT,(i+f+.5)/vec2(84.,48.)).r;}
void main(){if(inOn<.5){vec2 m=vec2((vW.x-42.)*.375,15.3-(vW.z-28.8)*.375);if(abs(m.x)>18.||m.y>28.||m.y<1.8)discard;}
 vec3 rd=normalize(vW-camW);vec2 q=vW.xz/vec2(1.,1.2);float j=ign(gl_FragCoord.xy+fr*5.588238);vec2 inA=step(vec2(0.),q)*step(q,vec2(84.,48.));float A=inA.x*inA.y;
 float gap,g2;float l=cell(q,gap)*A;gap*=A;vec2 par=-rd.xz/max(.25,-rd.y)*.16;float ls=texture2D(lcdT,(q-vec2(par.x,par.y/1.2)*1.5+vec2(.12,.2))/vec2(84.,48.)).r*A;
 float near=1.-smoothstep(.04,.3,fwidth(q.x));vec2 sp=vW.xz*9.;float gr=mix(1.,.94+.10*vn(vW.xz*3.1)+.05*vn(sp),near);
 vec3 base=(panel(vW.xz)+(1.-rise)*lift*sunC*.018*vec3(.92,1.,.62))*gr;float on=l*(1.-gap*.9);float off=(1.-on*.93)*(1.-.20*ls*(1.-on))*(1.-gap*.10)*(1.-.045*A*(1.-gap));
 float sh=mix(gobo(vR)*(1.-.5*smoothstep(0.,1.,max(abs(vW.x-42.)-44.,abs(vW.z-28.8)-29.))),shade(vW+vec3(0,.03,0),j),rise);
 float ao=mix(1.,occ(vW,vec3(0,1,0)),rise);vec3 c=base*off*mix(.35,1.,ao);c+=sunC*sh*max(0.,sunW.y)*vec3(.33,.40,.16)*.318*off*sunOut*gr;
 c+=points_(vW,vec3(0,1,0),0.)*vec3(.5,.6,.2)*off;
 vec3 n=normalize(vec3((vn(vW.xz*.7)-.5)*.012,1.,(vn(vW.xz*.7+9.)-.5)*.012));vec2 ed=(fract(q)-.5)*on*near;n=normalize(n+vec3(pow(abs(ed.x)*2.,8.)*sign(ed.x),0.,pow(abs(ed.y)*2.,8.)*sign(ed.y))*.35);
 float F=(.035+.965*pow(1.-max(0.,-dot(n,rd)),5.));if(rise>.01){vec3 R=reflect(rd,n);R.y=max(R.y,.01);c=c*(1.-F)+min(trace(vW+vec3(0,.05,0),R,j,2.5),vec3(6.))*F*rise;vec3 h=normalize(sunW-rd);c+=min(sunC*sh*pow(max(0.,dot(n,h)),700.)*.5,vec3(3.))*rise;}
 c*=1.+.05*near*A*sin(vec3(0.,2.1,4.2)+dot(rd.xz,vec2(9.,7.))+vW.x*.2)*(1.-on);
 float fr=max(abs(vW.x-42.)-42.,abs(vW.z-28.8)-28.8);c*=mix(1.,.80,smoothstep(.0,.3,fr)*(1.-smoothstep(.3,.6,fr)));if(inOn<.5){vec2 e=vec2(46.6,32.4)-abs(vW.xz-vec2(42.,29.700));c*=mix(mix(.30,1.,smoothstep(.0,2.8,min(e.x,e.y))),1.,rise);}gl_FragColor=vec4(c,vZ);}` }));
    this.group.add(m); return m;
  }
  makeWalls() {
    const g = new T.BufferGeometry(), P = [], I = [], x0 = -4.5, x1 = 88.5, z0 = -3.5, z1 = 61.1, B = 70, quad = (...v) => { const o = P.length / 3; v.forEach(a => P.push(...a)); I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    const side = (ax, az, bx, bz) => { for (let i = 0; i < 16; i++) { const p = k => [ax + (bx - ax) * k / 16, az + (bz - az) * k / 16], [a, b] = p(i), [c, d] = p(i + 1); quad([a, 0, b], [c, 0, d], [c, 1, d], [a, 1, b]); } };
    // in short pieces, because seen from outside their tops follow the curve of the glass
    side(x0, z0, x1, z0); side(x0, z1, x0, z0); side(x1, z0, x1, z1); side(x1, z1, x0, z1);
    quad([x0 - B, 1, z0 - B], [x0 - B, 1, z0], [x1 + B, 1, z0], [x1 + B, 1, z0 - B]); quad([x0 - B, 1, z1], [x0 - B, 1, z1 + B], [x1 + B, 1, z1 + B], [x1 + B, 1, z1]); quad([x0 - B, 1, z0], [x0 - B, 1, z1], [x0, 1, z1], [x0, 1, z0]); quad([x1, 1, z0], [x1, 1, z1], [x1 + B, 1, z1], [x1 + B, 1, z0]);
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I);
    const m = new T.Mesh(g, new T.ShaderMaterial({ side: T.DoubleSide, uniforms: this.U, vertexShader: 'uniform float wallH,inOn,sunk;varying vec3 vW;varying float vZ,vY;void main(){vec3 q=position;if(inOn<.5)q.xz=mix(vec2(-5.6,-4.6),vec2(89.6,64.2),clamp((q.xz-vec2(-4.5,-3.5))/vec2(93.,64.6),0.,1.));vec2 m=vec2((q.x-42.)*.375,15.3-(q.z-28.8)*.375);float lip=(mix(8.4,9.55,smoothstep(1.,5.,sunk))-.0052*m.x*m.x-.00052*(m.y+6.)*(m.y+6.)-7.8)/.375;vW=vec3(q.x,inOn<.5?(q.y>.5?max(lip+sunk,.02):-3.):q.y*wallH,q.z);vY=position.y;vec4 v=viewMatrix*modelMatrix*vec4(vW,1.);vZ=-v.z;gl_Position=projectionMatrix*v;}',
      fragmentShader: `precision highp float;varying vec3 vW;varying float vZ,vY;uniform vec3 camW;uniform float wallH,inOn,sunk;
#define STEPS 8
#define RSTEPS 8
${CODEC}${NOISE}${SKY}${WORLD}
void main(){if(inOn<.5?sunk<1.:camW.z>61.&&vW.z>61.09)discard;vec3 rd=normalize(vW-camW);vec3 n=vW.y>wallH*.999&&inOn>.5?vec3(0,1,0):vW.x<-4.49&&vW.z>-4.59&&vW.z<64.1?vec3(1,0,0):vW.x>88.49&&vW.z>-4.59&&vW.z<64.1?vec3(-1,0,0):vW.z<0.?vec3(0,0,1):vec3(0,0,-1);
 vec2 uv=n.y>.5?vW.xz:vec2(dot(vW.xz,abs(n.zx)),vW.y);float gr=vn(uv*2.3)*.5+vn(uv*9.)*.5;n=normalize(n+.035*(vec3(vn(uv*5.),vn(uv*5.+7.),vn(uv*5.+19.))-.5));
 vec3 alb=vec3(.020,.027,.058)*(.8+.4*gr);if(n.y<.5){float gk=smoothstep(.1,-.1,abs(vW.y-4.6)-.7),ln=smoothstep(.22,.0,abs(abs(vW.y-4.6)-.95));alb=mix(alb,vec3(.010),gk);alb*=1.-.85*ln;alb*=1.-.5*smoothstep(.16,.0,abs(vW.y-wallH+1.6));}vec2 fp=clamp(vW.xz+n.xz*3.,vec2(0.),vec2(84.,57.6));vec3 c=alb*(panel(fp)*2.2*exp(-vW.y*.10)*(n.y>.5?0.:1.)+ambC*(.4+.6*n.y)+sunC*.318*max(0.,dot(n,sunW))*(n.y>.5?1.:.5));
 float F=.045+.955*pow(1.-max(0.,-dot(n,rd)),5.);vec3 R=reflect(rd,n);{float ky=smoothstep(.10,-.10,R.y);vec3 sk=sky(normalize(vec3(R.x,max(R.y,.02),R.z)),5.);c+=mix(sk,emis(vW.xz+R.xz/max(-R.y,.12)*vW.y),ky)*F*.34;}
 // the little side LEDs that light the display
 if(abs(vW.x-42.)>46.&&n.y<.5){float a=abs(mod(vW.z,19.2)-9.6);float d=length(max(vec2(a-1.,abs(vW.y-2.2)-.45),0.))-.35;float b=smoothstep(.2,-.2,d);c=mix(c,vec3(.10,.12,.06)+vec3(.62,1.,.16)*back*6.,b);c+=vec3(.5,.9,.12)*back*.5*exp(-max(d,0.)*.7);}
 c*=mix(.5,1.,smoothstep(0.,1.5,vW.y));if(inOn<.5)c=mix(panel(fp)*(.62-.16*clamp(vW.y/4.6,0.,1.)),c,smoothstep(.3,3.,sunk));gl_FragColor=vec4(c,vZ);}` }));
    m.frustumCulled = false; this.group.add(m); return m;
  }
  makeCeiling() { // underside of the window: a mirror at grazing angles, with years of scratches
    const g = new T.PlaneGeometry(93, 64.6); g.rotateX(-Math.PI / 2); g.translate(42, 0, SZ / 2);
    const m = new T.Mesh(g, new T.ShaderMaterial({ side: T.DoubleSide, transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, uniforms: this.U, vertexShader: 'uniform float wallH;varying vec3 vW;void main(){vW=vec3(position.x,wallH-.3,position.z);gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(vW,1.);}',
      fragmentShader: `precision highp float;varying vec3 vW;uniform vec3 camW;uniform sampler2D scrT;uniform float glass;
#define STEPS 8
#define RSTEPS 8
${CODEC}${NOISE}${SKY}${WORLD}
void main(){vec3 rd=normalize(vW-camW);float c0=abs(rd.y);float F=.04+.96*pow(1.-c0,5.);F=min(F,.20);vec2 q=vW.xz+rd.xz/max(c0,.05)*vW.y;vec3 c=emis(clamp(q,vec2(0.),vec2(84.,57.6)))*inside(q)*F*.8;
 vec2 u=vW.xz/62.;float s=texture2D(scrT,u).r+texture2D(scrT,u*2.3+.4).r*.5,d=texture2D(scrT,u.yx*.7).g;float f=pow(max(0.,dot(rd,sunW)),3.);
 c+=(sunC*(.02+.35*f)+ambC*.25+glowCol*back*.2)*(s*.35+d*.6);float sm=smoothstep(.5,.9,vn(vW.xz*.09))*.7+vn(vW.xz*.6)*.25;c+=(sunC*(.004+.06*f)+ambC*.03)*sm;
 float du=step(.94,hash(floor(vW.xz*.42)))*smoothstep(.28,.05,length(fract(vW.xz*.42)-.5+.3*(hash(floor(vW.xz*.42)+3.)-.5)));c+=(sunC*.14*(f+.15)+ambC*.3)*du;
 gl_FragColor=vec4(c*glass,min(.9,F+du*.5)*glass);}` }));
    m.frustumCulled = false; m.renderOrder = 6; this.group.add(m); return m;
  }
  makeMotes() {
    const n = 260, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { p[i * 3] = Math.random() * 90 - 3; p[i * 3 + 1] = Math.random() * 17 + 1; p[i * 3 + 2] = Math.random() * 62 - 2; }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(p, 3));
    const m = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, uniforms: this.U, vertexShader: `uniform float time,focusZ,resY,rise;uniform vec3 camW,sunW;varying float a;void main(){vec3 p=position;float s=position.x*3.1+position.z;p+=vec3(sin(time*.21+s),sin(time*.17+s*1.7)*.7,cos(time*.19+s*.6))*2.2;vec4 v=viewMatrix*modelMatrix*vec4(p,1.);float z=-v.z;float c=abs(z-focusZ)/z*.020*resY;float d=.05*.375/z*resY;gl_PointSize=min(90.,d+c+1.5);a=rise*min(1.,pow((d+1.)/(d+c+1.5),2.)*2.)*(.15+1.6*pow(max(0.,dot(normalize(p-camW),sunW)),3.))*smoothstep(.8,2.,z);gl_Position=projectionMatrix*v;}`,
      fragmentShader: 'precision highp float;varying float a;uniform vec3 sunC,glowCol;uniform float back;void main(){float r=length(gl_PointCoord-.5);float d=smoothstep(.5,.42,r)*(.7+.6*smoothstep(.3,.48,r));gl_FragColor=vec4((sunC*.10+glowCol*back*.10)*a*d,0.);}' }));
    m.frustumCulled = false; m.renderOrder = 7; this.group.add(m); return m;
  }
  wave(x, y, amp = 2.2, speed = 34) { this.waves.push({ x, z: y * 1.2, amp, speed, t: 0 }); if (this.waves.length > 6) this.waves.shift(); }
  burst(px, { power = 1, dir = [0, 0], drift = false } = {}) { for (const [x, y, h = 2] of px) { const n = drift ? Math.min(3, 1 + h / 5 | 0) : 1; for (let k = 0; k < n; k++) { if (this.debris.length > 1100) this.debris.shift(); const a = Math.random() * 6.28, s = (3 + Math.random() * 11) * power; this.debris.push({ p: [x + .5, .6 + k * (h / n), (y + .5) * 1.2], v: [Math.cos(a) * s * .6 + dir[0] * 9, (drift ? 2 : 7) * Math.random() * power + 1, Math.sin(a) * s * .6 + dir[1] * 9], r: [Math.random() - .5, Math.random() - .5, Math.random() - .5], q: [0, 0, 0, 1], s: .48 - Math.random() * .1, life: (drift ? 5 : 1.6) + Math.random() * 2, drift }); } } }
  // gather loose pixels into letters standing in the sky
  spell(cells, size) { this.letters = cells.map(([x, y]) => { const t = [x * size, y * size, 0], a = Math.random() * 6.28; return { t, p: [Math.random() * 84, .5, Math.random() * 57], v: [Math.cos(a) * 9, 16 + Math.random() * 30, Math.sin(a) * 9], d: Math.random() * .30, size }; }); this.lt = 0; }
  // cpu half of the frame: heights, loose pixels, and the height map the shaders march through
  update(dt, { rise, game, buzz, t }) {
    const l = this.lcd, { h, field, fine } = this, I = [0, 0, 0, 1]; field.n = fine.n = 0;
    for (const w of this.waves) w.t += dt; this.waves = this.waves.filter(w => w.t < 1.7);
    for (let i = 0; i < N; i++) this.lcdData[i] = l.level[i] * 255; this.lcdT.needsUpdate = true;
    if (rise < .002) { this.hd.fill(0); this.hmap.needsUpdate = true; field.geometry.instanceCount = fine.geometry.instanceCount = 0; this.letters = null; this.yaw = null;
      // the camera is already on its way in, so it has to know where this game's snake is
      if (game?.kind === 'snake') { const [x, y] = game.at(0); this.head = [x, .26, y * 1.2]; } return; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; let to = l.tall[i] ? l.level[i] * l.tall[i] * .62 : 0;
      for (const w of this.waves) { const d = Math.hypot(x + .5 - w.x, (y + .5) * 1.2 - w.z), f = d - w.t * w.speed; if (f < 2 && f > -9) to += w.amp * Math.exp(-w.t * 2.3) * Math.max(0, Math.sin((2 - f) * .571)) * (d < 1 ? .5 : 1); }
      if (buzz > 0) { const u = (x + .5) / 84 * Math.PI, v = (y + .5) / 48 * Math.PI, a = 5 + Math.sin(t * .9) * .6, c = Math.cos(a * u) * Math.cos(3 * v) - Math.cos(3 * u) * Math.cos(a * v); to += buzz * Math.abs(c) * (1.5 + 1.3 * Math.sin(t * 61 + i * 2.4)) * 1.15; }
      this.vel[i] += ((to - h[i]) * 420 - this.vel[i] * 30) * dt; h[i] = Math.max(0, h[i] + this.vel[i] * dt); const k = h[i] * rise;
      if (k > .035) this.put(field, x + .5, k / 2, (y + .5) * 1.2, .485, k / 2, .585, I, Math.min(1, l.level[i] * 1.2), 0, .55);
      const b = Math.min(255, h[i] / TOP * 255); for (let q = 0; q < 4; q++) { const o = (y * 4 + q) * HW + x * 4; this.hd[o] = this.hd[o + 1] = this.hd[o + 2] = this.hd[o + 3] = b; }
    }
    if (game) this.actors(game, dt, rise, t);
    this.loose(dt, rise, buzz, t); this.hmap.needsUpdate = true;
    for (const m of [field, fine]) { m.geometry.instanceCount = m.n; m.visible = m.n > 0; m.buf.clearUpdateRanges(); m.buf.addUpdateRange(0, m.n * 14); m.buf.needsUpdate = true; }
  }
  stamp(x, z, a, c, top) { const b = Math.min(255, top / TOP * 255), x0 = Math.max(0, (x - a) * 4 | 0), x1 = Math.min(HW - 1, (x + a) * 4 | 0), y0 = Math.max(0, (z - c) / 1.2 * 4 | 0), y1 = Math.min(HH - 1, (z + c) / 1.2 * 4 | 0); for (let y = y0; y <= y1; y++) for (let q = x0; q <= x1; q++) { const o = y * HW + q; if (this.hd[o] < b) this.hd[o] = b; } }
  actors(g, dt, rise, t) {
    const { fine } = this;
    const G = this.U.glow.value; G[0].w = G[1].w = G[2].w = 0; const hop = .15 + .85 * rise;
    if (g.kind === 'snake') {
      const n = g.body.length;
      for (let i = n - 1; i >= 0; i--) { const [x, y] = g.at(i), z = y * 1.2, [ax, ay] = i ? g.at(i - 1) : [x + (g.body[0][0] - g.prev[0][0] || 0), y + (g.body[0][1] - g.prev[0][1] || 0)], yaw = Math.atan2(ax - x, (ay - y) * 1.2); this.yaw ??= []; let k = this.yaw[i] ?? yaw; let d = ((yaw - k + Math.PI * 3) % (Math.PI * 2)) - Math.PI; k += d * (1 - Math.exp(-dt * 22)); this.yaw[i] = k;
        const s = i ? 1.52 - .55 * Math.max(0, (i - n + 5) / 5) : 1.85, hh = s * (i ? .82 : .92) * hop, lift = .25 * rise + .22 * rise * (1 + Math.sin(t * 9 - i * .95)), q = [0, Math.sin(k / 2), 0, Math.cos(k / 2)];
        this.put(fine, x, lift + hh, z, s, hh, s * 1.06, q, 1, 0, 2.6 * s / 1.5); this.stamp(x, z, s * .98, s * .98, lift + hh * 2);
        if (!i) { const c = Math.cos(k), e = Math.sin(k); for (const o of [-1, 1]) this.put(fine, x + c * o * .95 + e * 1.55, lift + hh * 1.72, z - e * o * .95 + c * 1.55, .36, .36, .36, q, 0, 1.25, 1.6); this.head = [x, lift + hh, z]; this.headYaw = k; }
        else if (i < n) { const mx = (x + ax) / 2, mz = (z + ay * 1.2) / 2; this.put(fine, mx, lift + hh * .8, mz, s * .5, hh * .5, 1.0, q, 1, 0, 1); } }
      const [fx, fy] = g.food, X = 2 + fx * 4 + 1.5, Z = (10 + fy * 4 + 1.5) * 1.2, a = Math.min(1, (g.time - g.born) * 3), y = (2.6 + Math.sin(t * 2.3) * .45) * rise, r = t * 1.4, c = Math.cos(.62), e = Math.sin(.62);
      this.put(fine, X, y, Z, .95 * a, .95 * a, .95 * a, [e * Math.cos(r) * .7, Math.sin(r / 2) * .75, e * Math.sin(r) * .7, c * Math.cos(r / 2)].map((v, _, w) => v / Math.hypot(...w)), 0, 1.5, 1.6); G[0].set(X, y, Z, 3.4 * a * rise);
    } else {
      const z = 45 * 1.2; this.put(fine, g.pad, 1.1 * hop, z, 7, 1.0 * hop, 1.15, [0, 0, 0, 1], 1, 0, 2.4); this.stamp(g.pad, z, 7, 1.15, 2.1); for (const o of [-1, 1]) this.put(fine, g.pad + o * 5.9, 2.15 * hop, z, .5, .12, .5, [0, 0, 0, 1], 0, 1.1, .6);
      const X = g.x, Z = g.y * 1.2, r = t * 5; this.put(fine, X, 1.5 * rise + .2, Z, .85, .85, .85, [Math.sin(r) * .5, Math.cos(r) * .5, .5, .5].map((v, _, w) => v / Math.hypot(...w)), 0, 1.8, 3); G[0].set(X, 1.9, Z, 4.5 * rise); this.head = [X * .25 + g.pad * .75, 1, z]; this.headYaw = Math.PI;
    }
  }
  loose(dt, rise, buzz, t) {
    const { field } = this, keep = [];
    for (const d of this.debris) { d.life -= dt; if (d.life <= 0) continue; const damp = d.drift ? Math.exp(-dt * .9) : 1; if (!d.drift) d.v[1] -= 34 * dt; for (let k = 0; k < 3; k++) { d.v[k] *= damp; d.p[k] += d.v[k] * dt; } const s = d.s * Math.min(1, d.life * 2); if (d.p[1] < s) { d.p[1] = s; d.v[1] = Math.abs(d.v[1]) * .42; d.v[0] *= .8; d.v[2] *= .8; } if (d.p[1] > 17) { d.p[1] = 17; d.v[1] *= -.6; } for (const [k, a, b] of [[0, -4, 88], [2, -3, 60.5]]) if (d.p[k] < a || d.p[k] > b) { d.p[k] = Math.max(a, Math.min(b, d.p[k])); d.v[k] *= -.6; }
      const w = Math.hypot(...d.v) * dt * .25 + (d.drift ? dt * .5 : 0), q = d.q, [a, b, c] = d.r.map(v => v * w * 2); const nq = [q[0] + a * q[3] + b * q[2] - c * q[1], q[1] + b * q[3] + c * q[0] - a * q[2], q[2] + c * q[3] + a * q[1] - b * q[0], q[3] - a * q[0] - b * q[1] - c * q[2]], L = Math.hypot(...nq); d.q = nq.map(v => v / L);
      this.put(field, ...d.p, s * rise, s * rise, s * rise, d.q, .75, 0, .5); if (d.p[1] < 3) this.stamp(d.p[0], d.p[2], s, s, d.p[1] + s); keep.push(d); }
    this.debris = keep;
    if (this.letters) { this.lt += dt; for (const c of this.letters) { const u = Math.max(0, this.lt - c.d); const k = 30 * Math.min(1, u * 1.8); for (let a = 0; a < 3; a++) { c.v[a] += ((this.letterAt[a] + c.t[a] - c.p[a]) * k - c.v[a] * (u > .05 ? 7.5 : 0)) * dt; c.p[a] += c.v[a] * dt; } const s = c.size * .47, j = buzz * .13; this.put(field, c.p[0] + Math.sin(t * 70 + c.t[0]) * j, c.p[1] + Math.cos(t * 83 + c.t[1] * 3) * j, c.p[2], s, s, s * 1.6, this.letterQ, 2.4, this.letterGlow * Math.min(1, u), .8); } }
  }
}
