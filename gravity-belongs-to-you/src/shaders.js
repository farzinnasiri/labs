const NOISE = `
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=0.,w=.5;for(int i=0;i<4;i++){a+=w*vn(p);p=p*2.03+7.1;w*=.5;}return a;}`;
const SPACE = `
vec3 space(vec3 d){vec3 c=vec3(0);for(int i=0;i<3;i++){float S=58.+float(i)*61.;vec3 q=d*S,g=floor(q);float h=h13(g+float(i)*17.);if(h>.955){vec3 o=vec3(h13(g+3.1),h13(g+5.7),h13(g+9.2))*.6+.2;float r=length(q-g-o);float b=pow((h-.955)/.045,7.)*16.+.55;c+=mix(vec3(1.,.70,.44),vec3(.62,.78,1.),h13(g+1.3))*b*smoothstep(.17,.0,r)*smoothstep(.17,.0,r);}}
 float n=fbm(d*2.3+4.),m=fbm(d*5.1+n*2.),w=fbm(d*13.+m*3.);float band=exp(-pow(dot(d,normalize(vec3(.52,.80,.30)))*3.2+.35+(n-.5)*1.1,2.));float lane=smoothstep(.40,.62,m*.6+w*.4);
 c+=band*(vec3(.050,.062,.105)*m*m*1.1+vec3(.26,.125,.06)*pow(m,5.)*2.6)*(1.-.92*lane);return c+vec3(.0012,.0018,.0042);}
`;

const RINGS = `
uniform vec3 uWallC;
// the rings: oak, plaster, a wide gap, brick, a thread of wall paint. The same profile places the grains in main.js
float ringD(float R){float a=smoothstep(1.60,1.64,R)*smoothstep(1.985,1.965,R),b=smoothstep(2.055,2.075,R)*smoothstep(2.365,2.345,R),c=smoothstep(2.57,2.59,R)*smoothstep(2.955,2.935,R),d=smoothstep(3.045,3.06,R)*smoothstep(3.135,3.12,R);float r=.62+.38*sin(R*61.)*sin(R*23.7+1.)+.22*sin(R*171.+2.*sin(R*40.));return (a*.95+b+c*.95+d*.7)*clamp(r,.06,1.);}
vec3 ringC(float R){return R<2.02?vec3(.43,.235,.10):R<2.46?vec3(.74,.67,.56):R<3.?vec3(.50,.185,.105):uWallC*1.7;}
float planetSh(vec3 p,vec3 w,vec3 S,float r){vec3 q=p-w;float t=dot(q,S);return t<0.?smoothstep(r*.90,r*1.07,length(q-S*t)):1.;}
`;
const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler3D;precision highp sampler2DArray;precision highp sampler2DShadow;precision highp samplerCubeShadow;
`;
// a room in the making (settle.js): a line through the place of the thing shortens, slides home and widens. U runs from 0 to 1; above 1.5 everything has long been in its place
const MAKE = `
uniform sampler2D uMk;uniform float uMake,uMakeP,uPxM;uniform vec3 uEyeM;float mkS;
vec3 made(vec3 P,vec3 c,int i,float U){mkS=0.;if(uMake>1.5)return P;ivec2 t=ivec2((i&127)*2,i>>7);vec4 A=texelFetch(uMk,t,0),B=texelFetch(uMk,t+ivec2(1,0),0);float u=clamp((U-A.w)/max(B.x,.01),0.,1.),k=1.-u,s=fract(float(i)*.61803);if(u>=1.)return P;if(u<=0.)return c;
 vec3 q=P-c;float a=dot(q,A.xyz),L=mix(13.,24.,s)*k*k*k*k*1.15,D=B.z*k*k*k;vec3 x=q-A.xyz*a;float r=max(length(x),1e-4),ap=smoothstep(0.,.30,u),w=mix(.03+.07*s*s,1.,smoothstep(.60,.98,u))*ap,px=uPxM*distance(P,uEyeM);w=min(1.,max(w,px*.8*ap/max(r,.004)));mkS=1.-smoothstep(.60,1.,u);
 vec3 n=abs(A.x)>.5?vec3(0,1,1):abs(A.y)>.5?vec3(1,0,1):vec3(1,1,0);return c+x*w+A.xyz*(a+step(0.,a)*L+D)+n*(fract(s*vec3(7.,13.,29.))-.5)*.05*k*k;}
`;
const XF = md => `#version 300 es
${md ? '#extension GL_ANGLE_multi_draw : require' : ''}
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in float aL;layout(location=3) in vec2 aT;
uniform sampler2D uXf;uniform int uBase;uniform vec3 uWell;uniform float uCol;
vec3 rot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
vec3 warp(vec3 l,vec3 c){if(uCol<.01)return l;vec3 d=uWell-c;float r=length(d)+1e-4;d/=r;float st=uCol*3.4*pow(smoothstep(1.75,.35,r),1.4),a=dot(l,d);vec3 n=l-d*a;l=(n/(1.+.55*st)+d*a*(1.+st*(1.+.9*clamp(a*1.6,-.6,1.))))*mix(1.,smoothstep(.05,.9,r),uCol);return l;}
uniform float uShrink;float big(float w,float g){return w>3.5?uShrink:g;}
vec4 X(int k){int i=${md ? 'gl_DrawID+' : ''}uBase;return texelFetch(uXf,ivec2((i&127)*4+k,i>>7),0);}
${MAKE}
int ID(){return ${md ? 'gl_DrawID+' : ''}uBase;}
vec3 mid(vec4 a,vec4 q){return uMake>1.5?a.xyz:a.xyz+rot(q,vec3(0,texelFetch(uMk,ivec2((ID()&127)*2+1,ID()>>7),0).y,0));}
`;
// Pieces of the shell: state textures written by simF. Cloth: control points in a texture, smoothed by a cubic B-spline.
const RELEASE = `
uniform vec3 uWell;uniform float uE;
float relT(vec3 h,float kind,float s){vec2 q=h.xz-uWell.xz;float d=length(h-uWell),f=length(q);
 if(kind<.5)return 6.5+max(0.,d-1.6)*.52+s*1.1;bool rug=h.y<.05&&abs(h.x)<2.15&&abs(h.z+.62)<1.55;if(kind<1.5)return rug?6.15+f*.22+s*.6:5.35+f*.40+s*.7;if(kind>7.5&&kind<8.5&&rug)return 6.3+d*.35+s*2.6;if(kind<2.5)return 7.7+d*.30+s*.9;if(kind<3.5)return 7.7+max(0.,d-1.6)*.42+s*1.3;if(kind<4.5)return 7.9+d*.25+s*1.2;if(kind<5.5)return 5.9+s*.35+abs(h.z)*.12;if(kind<6.5)return 1.5+d*.35+s*s*7.;if(kind<7.5)return 5.+s*4.;if(kind<8.5)return 4.7+d*.6+s*3.;if(kind<9.5)return 8.1+f*.33+s*1.;return 7.8+s*1.4;}
// coming home: the floor unrolls from the hearth, bricks and plaster climb from it, the ceiling closes, the windows last
float landT(vec3 h,float kind,float s){float f=length(h.xz-vec2(0.,-2.8));if(kind<.5)return h.y>3.36?.66+f*.026+s*.03:.40+h.y*.075+abs(h.x)*.012+s*.03;if(kind<1.5)return .13+f*.045+s*.012;if(kind<2.5)return .50+h.y*.07+s*.03;if(kind<3.5)return .24+h.y*.072+s*.035;if(kind<4.5)return .36+h.y*.09+s*.03;if(kind<5.5)return .74+s*.05;if(kind<6.5)return .30+s*.35;if(kind<8.5)return .06+s*.16;if(kind<9.5)return h.y>3.36?.50+f*.02+s*.03:.09+f*.03;return .60+s*.05;}
`;
const SHELL = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in float aL;layout(location=4) in float aI;
uniform sampler2D uPA,uPB,uQA,uQB,uHT;uniform float uTime,uHideDay,uCol,uVoid,uRw;
vec3 rot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}${RELEASE}${MAKE}
vec3 gP,gPrev,gN;float gFly,gGlow;
bool place(){int i=int(aI+.5);gP=gPrev=aP;gN=aN;gFly=0.;gGlow=0.;if(i>65000)return !(i==65534&&uHideDay>.5)&&!(i==65535&&(uVoid>.98||uMake<.40));ivec2 t=ivec2(i&127,i>>7);vec4 A=texelFetch(uPA,t,0),h=texelFetch(uHT,t,0);float k=floor(h.w),s=fract(h.w)*1.0001;
 if(A.w<.5){if(k>4.5&&k<8.5)return false;if(uRw>=0.)gGlow=exp(-max(0.,uRw-landT(h.xyz,k,s))*30.)*step(.02,uRw);float st=smoothstep(4.4,0.,relT(h.xyz,k,s)-uE)*step(.1,uE);if(k<1.5&&h.y<.05&&abs(h.x)<2.15&&abs(h.z+.62)<1.55)st*=smoothstep(5.75,6.3,uE);gGlow-=st*st*(k<1.5?1.:k>8.5&&k<9.5?.16:0.);vec3 dir=normalize(uWell-h.xyz);gP=aP+dir*st*st*(.006+.05*s)+vec3(sin(uTime*61.+s*90.),sin(uTime*73.+s*40.),sin(uTime*67.+s*70.))*.0022*st;gPrev=gP;if(uMake<1.5&&k>.5){gPrev=made(aP,h.xyz,i,uMakeP);gP=made(aP,h.xyz,i,uMake);}return true;}
 if(A.w>2.5)return false;gFly=1.;if(uRw>=0.)gGlow=smoothstep(.09,.0,landT(h.xyz,k,s)-uRw);vec4 B=texelFetch(uPB,t,0),C=texelFetch(uQA,t,0),D=texelFetch(uQB,t,0);float gr=mix(1.,k>8.5?.24:k>7.5?.7:k>4.5?.6:k>2.5?.42:k>1.5?.12:k<.5?.30:.40,(uRw>=0.?smoothstep(.0,.10,landT(h.xyz,k,s)-uRw):smoothstep(.1,2.3,uE-relT(h.xyz,k,s))));vec3 lp=rot(B,aP-h.xyz)*gr;vec3 vd=A.xyz-C.xyz;if(C.w>.5&&C.w<2.5&&uCol>.01&&dot(vd,vd)>1e-9){vd=normalize(vd);lp+=vd*dot(lp,vd)*min(7.,uCol*5.*smoothstep(2.,.35,length(A.xyz-uWell)));}gP=lp+A.xyz;gN=rot(B,aN);gPrev=C.w<.5||C.w>2.5?gP:(uCol>.01?lp:rot(D,aP-h.xyz)*gr)+C.xyz;return true;}
`;
const CLOTH = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec3 aP;uniform sampler2D uCA,uCB;uniform ivec4 uCl;uniform float uClM;uniform vec2 uUnused;
void bs(float t,out vec4 w,out vec4 d){float t2=t*t,t3=t2*t;w=vec4(1.-3.*t+3.*t2-t3,4.-6.*t2+3.*t3,1.+3.*t+3.*t2-3.*t3,t3)/6.;d=vec4(-(1.-t)*(1.-t),3.*t2-4.*t,-3.*t2+2.*t+1.,t2)*.5;}
void ev(sampler2D T,vec2 p,out vec3 P,out vec3 U,out vec3 V){vec2 q=p*vec2(uCl.yz-1),b=min(floor(q),vec2(uCl.yz-2));vec2 f=q-b;vec4 wx,dx,wy,dy;bs(f.x,wx,dx);bs(f.y,wy,dy);P=U=V=vec3(0);for(int j=0;j<4;j++){vec3 r=vec3(0),s=vec3(0);for(int i=0;i<4;i++){ivec2 c=clamp(ivec2(b)+ivec2(i-1,j-1),ivec2(0),uCl.yz-1);vec3 v=texelFetch(T,c+ivec2(0,uCl.x),0).xyz;r+=v*wx[i];s+=v*dx[i];}P+=r*wy[j];U+=s*wy[j];V+=r*dy[j];}}
`;
const GOUT = `uniform mat4 uVP,uVP0,uPV0;out vec3 vP,vN;out vec2 vT;flat out float vL;out vec4 vC,vQ;flat out float vF,vG,vS;out float vB;out vec3 vO,vH,vM;`;
export const gbufV = md => XF(md) + GOUT + `
void main(){vO=aP;vB=step(aN.z,-.5);vec4 a=X(0),q=X(1),b=X(2),r=X(3);float bg=big(a.w,b.w);vP=warp(rot(q,aP)*bg,a.xyz)+a.xyz;vM=vN=rot(q,aN);vH=vP;vec3 pP=warp(rot(r,aP)*bg,b.xyz)+b.xyz;if(uMake<1.5){vec3 c=mid(a,q);pP=made(vP,c,ID(),uMakeP);vP=made(vP,c,ID(),uMake);}vS=mkS;vT=aT;vL=aL;vF=a.w;vG=b.w;gl_Position=uVP*vec4(vP,1);vC=uVP0*vec4(vP,1);vQ=uPV0*vec4(pP,1);}`;
export const gbufSV = SHELL + GOUT + `
void main(){vO=vH=aP;vM=aN;vT=vec2(0);vL=aL;vG=aI;if(!place()){gl_Position=vec4(2,2,2,1);return;}vF=gFly;vB=gGlow;vS=mkS;vP=(gP);vN=(gN);gl_Position=uVP*vec4(vP,1);vC=uVP0*vec4(vP,1);vQ=uPV0*vec4((gPrev),1);}`;
// ground-down room: stateless grains on circular orbits
export const gbufGV = `#version 300 es
precision highp float;layout(location=0) in vec4 aG;layout(location=1) in vec2 aH;uniform vec3 uWell,uAxis,uWellP;uniform float uSpin,uSpinP,uGrain,uCol,uHole,uRing;` + GOUT + `
vec3 at(vec3 w,float T,out vec3 er){float R=aG.x,th=aG.y*6.2831853+T*1.55/pow(R,1.5);vec3 e1=normalize(cross(uAxis,vec3(.31,.2,.93))),e2=cross(uAxis,e1);float RC=mix(R*uRing,uHole*2.4+(R-1.5)*1.32,uCol);er=e1*cos(th)+e2*sin(th);return w+er*RC+uAxis*aG.z;}
void main(){vec3 T=vec3[4](vec3(1,1,1),vec3(-1,-1,1),vec3(-1,1,-1),vec3(1,-1,-1))[gl_VertexID];vec3 er,e0;vec3 c=at(uWell,uSpin,er),p0=at(uWellP,uSpinP,e0);float sc=aG.w*smoothstep(aH.y,min(1.,aH.y+.25),uGrain);if(sc<.0002){gl_Position=vec4(2,2,2,1);return;}float a=aH.y*31.+uSpin*(1.+3.*aH.y);vec3 k=normalize(vec3(sin(aH.y*91.),cos(aH.y*57.),sin(aH.y*23.)));vec3 l=T*vec3(1.,.55,.8);l=l*cos(a)+cross(k,l)*sin(a)+k*dot(k,l)*(1.-cos(a));l*=sc;vS=0.;vO=vec3(0);vH=T*.05+aH.y*9.;vM=T;vB=0.;vT=vec2(0);vL=100.+aH.x;vF=1.;vG=aH.y*997.;vP=(c+l);p0=(p0+l)-l;vN=(normalize(l));gl_Position=uVP*vec4(vP,1);vC=uVP0*vec4(vP,1);vQ=uPV0*vec4(p0+l,1);}`;
export const gbufCV = CLOTH + GOUT + `
void main(){vec3 P,U,V,P1,U1,V1;ev(uCA,aP.xy,P,U,V);ev(uCB,aP.xy,P1,U1,V1);vO=vH=uClM<9.?vec3(-1.95+3.9*aP.x,0.,-1.94+2.64*aP.y):vec3(0.,-aP.y*3.,aP.x*.9);vM=uClM<9.?vec3(0,1,0):vec3(1,0,0);vB=vG=vF=vS=0.;vT=aP.xy;vL=100.+uClM;P=(P);P1=(P1);vP=P;vN=(normalize(cross(V,U)+1e-9));gl_Position=uVP*vec4(P,1);vC=uVP0*vec4(P,1);vQ=uPV0*vec4(P1,1);}`;
// make: with the weaving of a room in the making. It throws pixels away, which costs the GPU its hidden-surface removal, so it is a program of its own
export const gbufF = (m, make, whole) => HEAD + (m ? '#define MASK\n' : '') + (make ? '#define WEAVE\n' : '') + (whole ? '#define WHOLE\n' : '') + NOISE + `
in vec3 vP,vN;in vec2 vT;flat in float vL;in vec4 vC,vQ;flat in float vF,vG,vS;in float vB;in vec3 vO,vH,vM;
layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;layout(location=2) out vec2 o2;
uniform sampler2DArray uA,uN,uS,uSN;uniform float uTime,uLamp,uChaos,uVoid,uAge,uSnow,uMake,uBias;uniform vec3 uWallC,uJoinC,uCurtC,uRugT,uSkyC;uniform vec3 uCam;
vec2 oct(vec3 n){n/=abs(n.x)+abs(n.y)+abs(n.z);return n.z>=0.?n.xy:(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.);}
vec3 bump(vec3 n,vec3 p,vec2 uv,vec2 m){vec3 a=dFdx(p),b=dFdy(p);vec2 c=dFdx(uv),d=dFdy(uv);vec3 e=cross(b,n),f=cross(n,a);vec3 T=e*c.x+f*d.x,B=e*c.y+f*d.y;float k=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20));return normalize(n*sqrt(max(.05,1.-dot(m,m)))+T*k*m.x+B*k*m.y);}
vec3 sq(vec3 c){return c*c*(c*.305+.682)+c*.0125;}
// real herringbone: the same rule that cuts the blocks in room.js. Returns along, across, id, distance to the joint
vec4 herring(vec2 p){p=vec2(p.x+p.y,p.y-p.x)*.70710678/.07;vec2 g=floor(p);float d=mod(g.x-g.y,12.);vec2 o;bool hz=d<5.5;o=hz?vec2(g.x-d,g.y):vec2(g.x,g.y-(11.-d));vec2 f=p-o;vec2 q=hz?f:f.yx;vec2 e=min(q,vec2(6,1)-q)*.07;return vec4(q*.07,fract(sin(dot(o,vec2(12.9898,78.233)))*43.7585),min(e.x,e.y));}
void main(){
  vec3 n=normalize(vN);if(vL<99.?!gl_FrontFacing:dot(n,vP-uCam)>0.)n=-n;vec3 g=n,gN=n;vec3 al;float ro,me=0.,em=0.;int m_=-1;vec3 H=vH;
  if(vL<63.||vL<99.){
    float l=vL>=64.?vL-64.:vL;l=floor(l+.5);vec3 nm=texture(uN,vec3(vT,l),uBias).xyz;
#ifdef MASK
    if(nm.x<.075)discard;
#endif

    al=sq(texture(uA,vec3(vT,l),uBias).rgb);float m=nm.z*255.;me=smoothstep(118.,136.,m);ro=clamp(m<127.?m/126.:(255.-m)/126.,.05,1.);
    vec2 bm=nm.xy*2.-1.;float den=1024.*sqrt((dot(dFdx(vT),dFdx(vT))+dot(dFdy(vT),dFdy(vT)))/max(1e-12,dot(dFdx(vP),dFdx(vP))+dot(dFdy(vP),dFdy(vP))));
    n=bump(n,vP,vT,bm);
    if(vF>3.5){vec3 on=normalize(cross(dFdx(vO),dFdy(vO)));if(abs(on.z)>.8&&vO.z<.004&&vB>.5){ // the back of a picture: linen on a wooden stretcher
      vec2 h=vec2(floor(vG)*.01,fract(vG)*10.),q=vec2(abs(vO.x),abs(vO.y-h.y*.5)),e=h*.5-q;float edge=min(e.x,e.y);float bar=edge<.062||abs(vO.x)<.022?1.:0.;vec2 s=edge<.062&&e.y<e.x?vO.xy:vO.yx;vec3 g=sq(texture(uS,vec3(s*1.4,1),uBias).rgb);float gl=dot(g,vec3(.4,.5,.1))/.085;vec2 wv=vO.xy*900.;float we=.86+.14*sin(wv.x)*sin(wv.y);
      float sh=smoothstep(.0,.02,edge-.062)*smoothstep(0.,.02,abs(vO.x)-.022);vec3 lin=vec3(.36,.29,.19)*we*(.8+.35*vn(vO*14.))*mix(.45,1.,sh);al=mix(lin,vec3(.30,.18,.09)*(.45+.6*min(gl,2.)),bar);if(abs(e.x-e.y)<.0012&&edge<.062)al*=.3;ro=.85;n=gN;}}
    else if(vF>2.5&&me<.5){float k=smoothstep(400.,255.,den);if(k>.01){vec3 on=abs(normalize(cross(dFdx(vO),dFdy(vO))));vec2 u=on.x>on.y&&on.x>on.z?vO.yz:on.y>on.z?vO.xz:vO.yx;
      float w=.128,pl=floor(u.y/w),e=abs(fract(u.y/w)-.5)*2.;float flat_=step(.93,max(on.x,max(on.y,on.z)));vec2 s=vec2(u.x*1.15+pl*.37,u.y*1.15+pl*.21);vec3 g=sq(texture(uS,vec3(s,1),uBias).rgb),gn=texture(uSN,vec3(s,1),uBias).xyz;float gl=dot(g,vec3(.4,.5,.1))/.085;
      vec3 tone=sq(textureLod(uA,vec3(vT,l),4.).rgb);tone=mix(tone,vec3(dot(tone,vec3(.3,.6,.1)))*vec3(1.75,1.,.52),.55);float seam=mix(1.,smoothstep(1.,.965,e),flat_);vec3 wd=tone*(.42+.62*min(gl,2.2))*(.86+.28*h12(vec2(pl,3.)))*mix(.16,1.,seam);
      al=mix(al,clamp(wd,.004,.8),k);ro=mix(ro,.62-.12*gn.z,k);n=normalize(mix(n,bump(gN,vP,s,(gn.xy*2.-1.)*.8),k));}}if(vL>=64.){em=uLamp*vF;al=vec3(.8,.68,.5);}
    if(abs(vF-2.)<.1)em=-1.; if(me>.5)al=max(al,vec3(.02));
  }else{
    int m=int(vL-99.5);m_=m;vec3 a=abs(vM);vec2 uv=a.y>.6?H.xz:a.x>a.z?H.zy:H.xy;vec2 s=uv;float k=1.;int L=3;vec3 tint=vec3(1);float mix_=1.;ro=.6;
    vec4 blk=vec4(0);if(m==0){L=1;blk=herring(H.xz);s=blk.xy*vec2(1.25,2.1)+blk.z*17.;}
    else if(m==17||m==12){L=1;s=uv*1.3+fract(vG*.137)*7.;}
    else if(m==6){L=4;s=(H.xz-vec2(0,-.62))/vec2(3.9,2.64)+.5;}
    else if(m==3||m==13){L=3;s=uv*.9;}
    else s=uv*.55;
    vec3 t=sq(texture(uS,vec3(s,L),uBias).rgb),nn=texture(uSN,vec3(s,L),uBias).xyz;float bs=.5;
    if(m==0){float gr=dot(t,vec3(.4,.5,.1))/.085,tn=h12(vec2(blk.z*91.,7.));vec3 oak=mix(vec3(.27,.118,.043),vec3(.37,.178,.070),tn);if(tn>.86)oak*=.66;al=oak*(.55+.50*min(gr,1.9));float gp=smoothstep(.0,.0022+blk.w*0.,min(blk.w,1.));al*=mix(.22,1.,gp);ro=.20+.16*clamp(1.5-gr,0.,1.)+.07*vn(H*7.);bs=.22;}
    else if(m==17){float gr=dot(t,vec3(.4,.5,.1))/.085;al=vec3(.34,.21,.115)*(.45+.55*min(gr,1.9))*(.7+.5*fract(vG*.317));ro=.8;bs=.5;}
    else if(m==15){float q=fbm(H*31.);al=vec3(.56,.52,.46)*(.62+.6*q);ro=.96;bs=.7;}
    else if(m==16){float q=fbm(H*46.),r=fract(vG*.713);al=mix(vec3(.30,.105,.062),vec3(.40,.185,.11),r)*(.55+.8*q);al=mix(al,vec3(.42,.39,.35),smoothstep(.60,.72,q)*.6);ro=.93;bs=.6;}
    else if(m==18){
#ifndef WHOLE
if(h12(gl_FragCoord.xy+fract(uTime*7.)*91.)<.42)discard;
#endif
al=vec3(.74,.84,.86);me=1.;ro=.045;bs=0.;}
    else if(m==19){vec2 q=vec2(H.x,H.z)*vec2(1.,1.);float ln=step(.42,fract(H.z*95.))*step(h12(floor(vec2(H.x*160.,H.z*95.))),.8);al=vec3(.80,.74,.60)*(1.-.55*ln*.8);ro=.9;bs=.1;em=-1.;}
    else if(m==20){al=vec3(.86,.84,.80);ro=.95;bs=0.;em=-1.;}
    else if(m==6){al=min(t*1.05*uRugT,vec3(.9));ro=.96;bs=.9;em=-2.;}
    else if(m==1){al=uWallC*(.75+.8*t.g);ro=.5;bs=.16;}
    else if(m==3){al=uJoinC*(.8+.7*t.g);ro=.36;bs=.09;}
    else if(m==13){al=vec3(.13,.075,.04)*(.7+t.g);ro=.7;}
    else if(m==2){al=vec3(.72,.66,.56)*(.86+.3*t.g);ro=.85;bs=.3;}
    else if(m==11){al=vec3(.66,.60,.50);ro=.4;bs=.12;}
    else if(m==4){vec3 q=H*2.3;q+=1.4*(vec3(fbm(q*1.3),fbm(q*1.3+9.),fbm(q*1.3+4.))-.5);float v=abs(fbm(q*1.6)-.47),w=abs(fbm(q*3.7+3.)-.48);al=mix(vec3(.20,.19,.185),vec3(.80,.755,.68),smoothstep(.0,.07,v));al*=mix(.82,1.,smoothstep(0.,.035,w));ro=.2;bs=.0;}
    else if(m==5){al=vec3(.028,.022,.018)*(.5+fbm(H*9.));ro=.95;bs=.6;}
    else if(m==7){al=vec3(.83,.56,.25);me=1.;ro=.3;bs=0.;}
    else if(m==10){al=uCurtC*(.8+.4*t.g);ro=.9;bs=.3;em=-1.3;}
    else if(m==12){float e=fbm(H*vec3(9,22,22));al=vec3(.055,.036,.024)*e*1.6;ro=1.;bs=1.;em=smoothstep(.45,.68,fbm(H*17.+vec3(0,-uTime*.12,uTime*.05)))*smoothstep(.36,.12,vP.y)*7.;}
    else if(m==9){float y=H.y+(min(uCam.y,3.)-1.5)*.3;float tr=fbm(vec3(H.z*1.1,y*1.5,2.));float tree=smoothstep(.42,.6,tr+.25-.13*y);al=mix(vec3(1.,.93,.80),vec3(.52,.60,.34),tree*.62)*(.85+.25*tr);al=mix(al,vec3(.95),uSnow*.75);al=min(al*uSkyC,vec3(1.));em=3.4;ro=1.;bs=0.;}
    n=bump(n,vP,s,(nn.xy*2.-1.)*bs*2.);
    if(m==10)al*=mix(1.,.5,uVoid);if(em>-.5&&m!=9&&m!=12){if(vB>.02){float q=vB*vB;float wd=m==3||m==1||m==2?.45:1.;al=mix(al,vec3(1.,.50,.15),q*.40*wd);em=min(1.2,q*1.2*wd);}else if(vB<-.01&&(m==15||m==17)&&vF<.5){al=mix(al,vec3(.55,.76,1.),.8);em=min(2.6,-vB*4.);}}
  }
  bool rug=em<-1.9;

#ifdef WEAVE
  if(uMake<1.5){float ms=vS;if(vF>3.5){float hh=max(.05,fract(vG)*10.),r=.5*h12(vec2(floor(vO.x*14.),3.))+.5*h12(vec2(floor(vO.x*190.),7.)),f=smoothstep(.44,.74,uMake)*1.65-.6*r,a=1.-vO.y/hh;if(a>f)discard;ms=.55*smoothstep(.22,0.,f-a)*(1.-smoothstep(.66,.78,uMake));} // cloth, walls and ceiling are not moved but woven, thread by thread, with a bright head on every thread
   if(m_==9&&vG>65000.){float q=(-3.4-uCam.x)/min(vP.x-uCam.x,-1e-3);vec3 w=mix(uCam,vP,q);if(w.y<.5||w.y>2.86||!(w.z>-2.62&&w.z<-1.42||w.z>-.72&&w.z<.48))discard;} // the sky is only behind the windows
   if(m_==15&&uMake<.72)discard; // cut edges of the plaster, never seen in a finished room
   if(m_==6||m_==10||(m_==1||m_==2)&&vG<64999.){vec3 a=abs(vM);bool cu=m_==10,pl=m_<3,bk=pl&&a.z>.6;float ac=cu?H.z*1.3:m_==6?H.z:bk?H.x:a.y>.6?H.x:H.y,al_=cu?-H.y/3.:m_==6?H.x/3.9+.5:bk?H.y/3.4:(H.z+3.2)/8.8;
    float r=.62*h12(vec2(floor(ac*11.),3.+a.y))+.38*h12(vec2(floor(ac*83.),7.+a.x));if(r<.5&&!cu&&!pl)al_=1.-al_;float f=smoothstep(cu?.30:pl?.03:.24,cu?.76:pl?(bk?.42:.56):.62,uMake)*1.62-.60*r;if(al_>f)discard;ms=smoothstep(pl?.30:.45,0.,f-al_)*smoothstep(1.45,.8,f)*(1.-smoothstep(.62,.80,uMake));}
   if(vP.z<-2.7&&abs(vP.x)<.62&&vP.y<.62)ms=0.;if(m_==9)al*=smoothstep(.30,.72,uMake);if(m_==12)em*=smoothstep(.80,.97,uMake);if(ms>.003&&m_!=9){float g=dot(al,vec3(.3,.6,.1)),v=h12(vec2(floor(vG*13.7)+(m_==1||m_==2?floor((abs(vM.x)>.6?H.y:H.x)*83.):0.),7.)),e=ms*(.16+.46*v+3.6*pow(v,8.))*.30/(.10+g*1.1);al*=mix(1.,.55,ms);em=min(2.8,max(em,0.)+e);}}

#endif
  if(uAge>.01&&!rug){ // a hundred years: dust on everything that faces up, moss where the light falls
    vec3 q=vL<99.?vO*1.0:vH;float up=smoothstep(.15,.85,gN.y),f=fbm(q*4.1+2.),h=fbm(q*17.);float mo=smoothstep(.53,.62,f*.74+h*.28+up*.13-.12*step(vL,98.))*uAge;al=mix(al,mix(dot(al,vec3(.34))*vec3(1.05,1.,.86),al,.45)*.9+vec3(.035,.032,.025),uAge*.8);al=mix(al,vec3(.30,.28,.22),up*.30*uAge*h*1.6);al=mix(al,mix(vec3(.030,.075,.012),vec3(.15,.23,.035),h*h*1.9),mo);ro=mix(ro,.95,max(mo,.55*uAge));me*=1.-mo;n=normalize(mix(n,normalize(gN+(vec3(vn(q*60.),vn(q*60.+7.),vn(q*60.+13.))-.5)*1.1),mo));}
  vec3 dx=dFdx(n),dy=dFdy(n);ro=sqrt(sqrt(clamp(ro*ro*ro*ro+min(.18,(dot(dx,dx)+dot(dy,dy))*.35),0.,1.)));
  o0=vec4(sqrt(clamp(al,0.,1.)),me);o1=vec4(oct(n),ro,em);o2=(vC.xy/vC.w-vQ.xy/vQ.w)*.5;
}`;
export const shadV = md => XF(md) + `uniform mat4 uVP;out vec3 vT;void main(){vec4 a=X(0),q=X(1);vT=vec3(aT,aL);vec3 P=warp(rot(q,aP)*big(a.w,X(2).w),a.xyz)+a.xyz;if(uMake<1.5)P=made(P,mid(a,q),ID(),uMake);gl_Position=uVP*vec4(P,1);}`;
export const shadSV = SHELL + `uniform mat4 uVP;uniform float uOnlyFly;out vec3 vT;void main(){vT=vec3(0,0,aL);if((aL>108.5&&aL<109.5)||(aL>117.5&&aL<118.5)||!place()||(uOnlyFly>.5&&gFly<.5)){gl_Position=vec4(2,2,2,1);return;}gl_Position=uVP*vec4(gP,1);}`;
export const shadCV = CLOTH + `uniform mat4 uVP;out vec3 vT;void main(){vec3 P,U,V;ev(uCA,aP.xy,P,U,V);vT=vec3(aP.xy,100);gl_Position=uVP*vec4(P,1);}`;
export const shadF = m => HEAD + (m ? `in vec3 vT;uniform sampler2DArray uN;void main(){if(vT.z<63.&&textureLod(uN,vec3(vT.xy,floor(vT.z+.5)),1.).x<.075)discard;}` : 'void main(){}');
export const fsV = `#version 300 es
out vec2 uv;void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0,1);}`;
const COMMON = `
uniform mat4 uIVP,uVP0,uPV0;uniform vec3 uCam;uniform vec2 uRes;uniform float uTime,uFrame;
vec3 deoct(vec2 e){vec3 n=vec3(e,1.-abs(e.x)-abs(e.y));float t=max(-n.z,0.);n.xy+=vec2(n.x>=0.?-t:t,n.y>=0.?-t:t);return normalize(n);}
vec3 wpos(vec2 uv,float d){vec4 p=uIVP*vec4(uv*2.-1.,d*2.-1.,1);return p.xyz/p.w;}
float ign(vec2 p){p+=5.588238*mod(uFrame,16.);return fract(52.9829189*fract(.06711056*p.x+.00583715*p.y));}
`;
export const aoF = HEAD + `in vec2 uv;out vec2 o;uniform sampler2D uD,uG1;uniform float uFocal;` + COMMON + `
const float N=.1,F=30.;float lin(float d){return N*F/(F-d*(F-N));}
void main(){float d=textureLod(uD,uv,0.).x;if(d>=1.){o=vec2(1,30);return;}vec3 p=wpos(uv,d),n=deoct(textureLod(uG1,uv,0.).xy);float z=lin(d);p+=n*.004;
 float R=.55,nz=ign(gl_FragCoord.xy),nr=fract(nz*7.31+h(0.));vec3 v=normalize(uCam-p);float vis=0.;
 for(int s=0;s<3;s++){float a=(float(s)+nz)*1.0472;vec2 dir=vec2(cos(a),sin(a));float rp=min(R*uFocal/z,.22);
  vec3 T=normalize(wpos(uv+dir*.002*vec2(uRes.y/uRes.x,1),d)-wpos(uv,d));vec3 ax=normalize(cross(T,v));T=cross(v,ax);vec3 pn=n-ax*dot(n,ax);float nl=length(pn)+1e-5;float gam=sign(dot(pn,T))*acos(clamp(dot(pn,v)/nl,-1.,1.));
  float hz[2];for(int k=0;k<2;k++){float sg=k==0?-1.:1.,c=-1.;for(int i=1;i<=5;i++){float t=(float(i)-1.+nr)/5.;t=t*t*rp+.0016*float(i);vec2 q=uv+dir*sg*t*vec2(uRes.y/uRes.x,1);vec3 w=wpos(q,textureLod(uD,q,0.).x)-p;float l=length(w);float f=clamp(1.-l*l/(R*R),0.,1.);c=max(c,mix(-1.,dot(w/l,v),f));}hz[k]=acos(clamp(c,-1.,1.));}
  float h1=-hz[0],h2=hz[1];h1=gam+max(h1-gam,-1.5708);h2=gam+min(h2-gam,1.5708);
  vis+=nl*.25*(-cos(2.*h1-gam)+cos(gam)+2.*h1*sin(gam)-cos(2.*h2-gam)+cos(gam)+2.*h2*sin(gam));}
 o=vec2(clamp(vis/3.,0.,1.),z);}`.replace('h(0.)', 'uFrame*.618');
export const aoBlurF = HEAD + `in vec2 uv;out vec2 o;uniform sampler2D uS;uniform vec2 uDir;void main(){vec2 c=textureLod(uS,uv,0.).xy;float a=c.x,w=1.;for(int i=-2;i<=2;i++){if(i==0)continue;vec2 s=textureLod(uS,uv+uDir*float(i)*1.5,0.).xy;float k=exp(-abs(s.y-c.y)*24./c.y*2.)*(1.-abs(float(i))*.25);a+=s.x*k;w+=k;}o=vec2(a/w,c.y);}`;
const LIGHTS = `
uniform sampler2DShadow uSun,uFire;uniform samplerCubeShadow uCube;uniform mat4 uSunM,uFireM;uniform vec3 uSunD,uSunC,uWell,uWellC,uFireP,uFireC,uLampP,uLampC;uniform float uDim;
float cubeSh(vec3 d,float bias){vec3 a=abs(d);float z=max(a.x,max(a.y,a.z));const float n=.06,f=12.;float D=(f+n)/(f-n)-2.*f*n/((f-n)*z);return texture(uCube,vec4(d,D*.5+.5-bias));}`;
export const lightF = HEAD + NOISE + `in vec2 uv;out vec4 o;uniform sampler2D uD,uG0,uG1,uAO,uHist;uniform sampler3D uVol;uniform vec3 uDayC;uniform float uStar;uniform float uSSR,uSeep,uVoid,uHeat,uHole,uCol,uPR,uSunV;` + COMMON + LIGHTS + SPACE + RINGS + `
const vec3 LO=vec3(-3.4,0,-3.2),HI=vec3(3.4,3.4,3.);const vec2 WZ0=vec2(-2.62,-1.42),WZ1=vec2(-.72,.48),WY=vec2(.5,2.86);
vec4 slab(vec3 q,int c){return texture(uVol,vec3(q.xy,(clamp(q.z*26.,.5,25.5)+float(c)*26.)/130.));}
void amb(vec3 p,vec3 n,vec3 r,out vec3 E,out vec3 S){vec3 q=clamp((p+n*.12-LO)/(HI-LO),0.,1.);vec4 a=slab(q,0),b=slab(q,1),c=slab(q,2),f=slab(q,3),l=slab(q,4);vec4 N=vec4(1,2.*n),M=vec4(1,3.*r*.8);
 vec3 fl=uFireC,ll=uLampC;E=max(vec3(dot(a,N),dot(b,N),dot(c,N)),.12*vec3(a.x,b.x,c.x))*uDim*uDayC+max(dot(f,N),0.)*fl+max(dot(l,N),0.)*ll;S=max(vec3(dot(a,M),dot(b,M),dot(c,M)),.1*vec3(a.x,b.x,c.x))*uDim*uDayC+max(dot(f,M),0.)*fl+max(dot(l,M),0.)*ll;}
float D(float a2,float nh){float d=nh*nh*(a2-1.)+1.;return a2/(3.14159*d*d);}
float V(float a,float nl,float nv){float k=a*.5+.0001;return .25/((nl*(1.-k)+k)*(nv*(1.-k)+k));}
vec3 brdf(vec3 n,vec3 v,vec3 l,vec3 al,vec3 f0,float ro,float sh,float size){float nl=dot(n,l);if(nl<=0.)return vec3(0);vec3 h=normalize(v+l);float nh=max(dot(n,h),0.),nv=max(dot(n,v),.05),vh=max(dot(v,h),0.);float a=clamp(ro*ro+size,.002,1.);vec3 F=f0+(1.-f0)*pow(1.-vh,5.);return (al/3.14159*(1.-F)+D(a*a,nh)*V(a,nl,nv)*F*min(1.,ro*ro/a*ro*ro/a+.15*0.)+sh*al*pow(1.-nv,3.)*.5)*nl;}
float win(vec3 p,vec3 r,float ro){if(r.x>=-.01)return 0.;float t=(-3.55-p.x)/r.x;vec3 h=p+r*t;float b=.012+ro*ro*t*.75;vec2 e=vec2(b);float y=smoothstep(WY.x-b,WY.x+b,h.y)*smoothstep(WY.y+b,WY.y-b,h.y);float z=smoothstep(WZ0.x-b,WZ0.x+b,h.z)*smoothstep(WZ0.y+b,WZ0.y-b,h.z)+smoothstep(WZ1.x-b,WZ1.x+b,h.z)*smoothstep(WZ1.y+b,WZ1.y-b,h.z);
 float bar=1.;if(b<.12){float w=h.z<-1.?(h.z+2.02):(h.z+.12);bar*=mix(1.,smoothstep(.035-b,.05+b,abs(w)),1.-b/.12);float yy=fract((h.y-.5)/.59+.5)-.5;bar*=mix(1.,smoothstep(.01,.03+b*2.,abs(yy)*.59),1.-b/.12);}
 return y*z*bar*smoothstep(.0,-.12,r.x);}
vec3 ssr(vec3 p,vec3 n,vec3 r,float ro,out float hit){hit=0.;vec4 a=uVP0*vec4(p+n*.01,1),b=uVP0*vec4(p+n*.01+r*2.6,1);if(b.w<.1)return vec3(0);vec3 A=a.xyz/a.w*.5+.5,B=b.xyz/b.w*.5+.5;vec3 d=B-A;float mx=max(abs(d.x),abs(d.y));if(mx>1.4)d*=1.4/mx;const int S=22;float j=ign(gl_FragCoord.xy+17.);float pt=0.;
 for(int i=0;i<S;i++){float t=(float(i)+j)/float(S);t*=mix(t,1.,.35);vec3 q=A+d*t;if(q.x<0.||q.x>1.||q.y<0.||q.y>1.||q.z>1.)return vec3(0);float z=textureLod(uD,q.xy,0.).x;if(q.z>z+.00002){float lo=pt,hi=t;for(int k=0;k<5;k++){float m=(lo+hi)*.5;vec3 e=A+d*m;if(e.z>textureLod(uD,e.xy,0.).x)hi=m;else lo=m;}q=A+d*hi;z=textureLod(uD,q.xy,0.).x;float lz=3./(30.-z*29.9),lq=3./(30.-q.z*29.9);if(lq-lz>.22){pt=t;continue;}
  vec2 ed=smoothstep(0.,.08,q.xy)*smoothstep(1.,.92,q.xy);hit=ed.x*ed.y*(1.-.6*t);vec4 w=uPV0*vec4(wpos(q.xy,z),1);return min(textureLod(uHist,w.xy/w.w*.5+.5,ro*4.).rgb,vec3(12.));}pt=t;}return vec3(0);}
void main(){
 float d=textureLod(uD,uv,0.).x;vec4 g0=textureLod(uG0,uv,0.),g1=textureLod(uG1,uv,0.);if(d>=1.){o=vec4(uVoid>.0?space(normalize(wpos(uv,.5)-uCam))*uVoid:vec3(0),1);return;}
 vec3 p=wpos(uv,d),v=normalize(uCam-p),n=deoct(g1.xy),al=g0.rgb*g0.rgb;float me=g0.a,ro=g1.z,em=g1.w;
 if(em>2.9&&em<3.9&&p.x<-3.5){o=vec4(mix(al*em*2.3*mix(.12,1.,uDim),space(normalize(p-uCam)),max(uVoid,uStar)),1);return;}
 bool cloth=em<-.5;float curt=em<-1.2&&em>-1.45?1.:0.;float trans=(em<-.5&&em>-1.5)?1.:0.;em=max(em,0.);
 vec3 f0=mix(vec3(.04),al,me),df=al*(1.-me);float nv=max(dot(n,v),.03);vec3 r=reflect(-v,n);
 vec2 aoz=textureLod(uAO,uv,0.).xy;float ao=aoz.x;ao=mix(ao,ao*ao,.35);vec3 mao=max(vec3(ao),((ao*2.0404*al-.3324*al)*ao+(-4.7951*al*.0+.6417*al))*0.+ao+ao*(1.-ao)*al*.9);
 vec3 E,S;amb(p,n,normalize(mix(r,n,ro*ro)),E,S);float jit=ign(gl_FragCoord.xy);
 // sun
 vec3 L=E*df*mao;float nl=dot(n,uSunD);float sun=0.;{vec4 q=uSunM*vec4(p+n*.018,1);vec3 s=q.xyz*.5+.5;float a0=jit*6.283;for(int i=0;i<8;i++){float a=a0+float(i)*2.4,rr=sqrt((float(i)+.5)/8.)*.0021;sun+=texture(uSun,vec3(s.xy+vec2(cos(a),sin(a))*rr,s.z-.0006));}sun*=.125;if(uSunV>.3&&length(p-uWell)>uPR*1.45)sun*=mix(1.,planetSh(p,uWell,uSunD,uPR),smoothstep(.3,.8,uSunV));}
 L+=brdf(n,v,uSunD,df,f0,ro,cloth?.35:0.,.0)*uSunC*sun;if(trans>0.)L+=df*uSunC*sun*max(-nl,0.)*.22+df*uSunC*sun*.05;if(trans>0.&&curt>0.)L+=df*vec3(1.1,.8,.6)*max(0.,.15-n.z)*uDim*ao*(1.-uVoid);
 // fire
 {vec3 l=uFireP-p;float d2=dot(l,l);l/=sqrt(d2);vec4 q=uFireM*vec4(p+n*.03,1);float s=0.;if(q.w>0.){vec3 t=q.xyz/q.w*.5+.5;for(int i=0;i<4;i++){float a=jit*6.283+float(i)*1.5708;s+=texture(uFire,vec3(t.xy+vec2(cos(a),sin(a))*.007,t.z-.0015));}s*=.25;if(t.x<0.||t.x>1.||t.y<0.||t.y>1.)s=0.;}else s=0.;if(q.w>0.){vec2 b=abs(q.xy/q.w);s*=smoothstep(1.,.55,max(b.x,b.y));}if(p.z<-2.75&&abs(p.x)<.6&&p.y<1.)s=1.;L+=brdf(n,v,l,df,f0,ro,0.,.12)*uFireC*s/max(.08,d2);}
 // lamp
 {vec3 l=uLampP-p;float d2=dot(l,l);l/=sqrt(d2);L+=brdf(n,v,l,df,f0,ro,0.,.10)*uLampC*ao/max(.12,d2);}
 // well: light of the singularity, shadowed by whatever is packed around it
 if(uWellC.r+uWellC.b>.001){vec3 l=uWell-p;float d2=dot(l,l),dl=sqrt(d2);l/=dl;float s=0.;vec3 w=-(uWell-(p+n*.02));vec3 tx=normalize(cross(l,vec3(.3,.9,.1))),ty=cross(l,tx);for(int i=0;i<5;i++){float a=jit*6.283+float(i)*2.4,rr=sqrt((float(i)+.5)/5.)*.022*dl;s+=cubeSh(w+(tx*cos(a)+ty*sin(a))*rr,.00035);}s*=.2;L+=(brdf(n,v,l,df,f0,ro,0.,.05)*s+df*(.02+.03*d2/(1.+d2)))*uWellC/(d2+.30);}
 if(uSeep>.01){vec3 w=p-uWell;float r=length(w);float cr=1.-aoz.x;float g=smoothstep(1.15,.45,r);L+=uWellC*uSeep*g*(cr*cr*cr*.26+.02*g)*(.4+al);}
 if(uHeat>.01){vec3 w=p-uWell;float r=length(w);float g=exp(-r*r*.85)*uHeat,cr=clamp(1.-aoz.x,0.,1.);L+=vec3(1.,.27,.055)*g*(cr*cr*2.6+.06*al)+vec3(1.,.66,.30)*g*g*cr*cr*cr*6.;if(uCol>.01){float T=clamp(uHole*3.4/max(r,uHole)-.25,0.,2.2);L+=(vec3(1.,.24,.045)*T+vec3(1.,.62,.28)*T*T*T*1.6)*uCol*(.12+al)*1.5;}}
 L+=al*vec3(.30,.42,.75)*uVoid*.10*(.5+.5*n.y)*ao;
 // reflections
 vec3 F=f0+(max(vec3(1.-ro),f0)-f0)*pow(1.-nv,5.);if(cloth)F*=.35;vec3 R=S*(1.-uVoid)+space(r)*uVoid*2.;R+=vec3(1.,.93,.80)*uDayC*6.5*win(p,r,ro)*uDim*(1.-uVoid)*mix(ao,1.,.25);float h=0.;if(uSSR>.5&&ro<.5&&me<.5||uSSR>.5&&ro<.35){vec3 rj=normalize(r+(vec3(h13(vec3(gl_FragCoord.xy,uFrame)),h13(vec3(gl_FragCoord.yx,uFrame+7.)),h13(vec3(gl_FragCoord.xy,uFrame+13.)))-.5)*ro*ro*.55);vec3 c=ssr(p,n,rj,ro,h);h*=smoothstep(.5,.3,ro);R=mix(R*mix(1.,ao,.6),c,h);}else R*=mix(ao*ao,1.,.15);
 L+=R*F*(1.-ro*.35);
 L+=al*em*(vL_(p));
 o=vec4(min(L,vec3(60.)),1);}`.replace('(vL_(p))', '1.').replace('L+=al*em*1.;', 'L+=(em>0.?mix(al,vec3(1.,.33,.07),step(p.z,-2.7)*step(abs(p.x),.6)*step(p.y,.6)):al)*em;');
export const volF = HEAD + `in vec2 uv;out vec4 o;uniform sampler2D uD;uniform float uHaze,uSteps,uWellFog;` + COMMON + LIGHTS + `
void main(){float d=textureLod(uD,uv,0.).x;vec3 p=wpos(uv,d),r=p-uCam;float L=min(length(r),11.);r=normalize(r);int N=int(uSteps);float j=ign(gl_FragCoord.xy),t0=1.4,dt=(L-t0)/uSteps;vec3 a=vec3(0);
 for(int i=0;i<N;i++){vec3 q=uCam+r*(t0+dt*(float(i)+j));vec4 s=uSunM*vec4(q,1);float sh=texture(uSun,vec3(s.xy*.5+.5,s.z*.5+.4994));a+=uSunC*sh*.0105;if(uWellC.r+uWellC.b>.001){vec3 w=q-uWell;float d2=dot(w,w);float jj=fract(j*7.13+float(i)*.618)*6.283;a+=uWellC*cubeSh(w+(vec3(cos(jj),sin(jj),cos(jj*2.3)))*.018*sqrt(d2),.0004)*uWellFog/(d2+.06)*exp(-d2*.16);}}
 o=vec4(a*max(dt,0.)*uHaze,3./(30.-d*29.9));}`;
export const volBlurF = HEAD + `in vec2 uv;out vec4 o;uniform sampler2D uS;uniform vec2 uDir;void main(){vec4 c=textureLod(uS,uv,0.);vec3 a=c.rgb;float w=1.;for(int i=-4;i<=4;i++){if(i==0)continue;vec4 s=textureLod(uS,uv+uDir*float(i),0.);float k=exp(-float(i*i)*.09)*exp(-abs(s.a-c.a)*5.);a+=s.rgb*k;w+=k;}o=vec4(a/w,c.a);}`;
export const addF = HEAD + `in vec2 uv;out vec4 o;uniform sampler2D uS,uD;uniform vec2 uPx;uniform mat4 uIVP;uniform vec3 uCam;void main(){float d=3./(30.-textureLod(uD,uv,0.).x*29.9);vec4 a=vec4(0);float w=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec4 s=textureLod(uS,uv+vec2(x,y)*uPx,0.);float k=1./(.05+abs(s.a-d));a+=s*k;w+=k;}o=vec4(a.rgb/w,1);}`;
// the singularity itself, traced analytically so that objects in front of it hide it
export const wellF = HEAD + NOISE + `in vec2 uv;out vec4 o;uniform sampler2D uD;uniform vec3 uWell,uWellTint;uniform float uWellR,uWellG,uMode;` + COMMON + `
void main(){vec3 p=wpos(uv,textureLod(uD,uv,0.).x),r=p-uCam;float L=length(r);r/=L;vec3 c=uWell-uCam;float t=dot(c,r);float b=length(c-r*t);float vis=smoothstep(-.12,.12,L-t+ .1);if(t<0.||b>uWellR*9.){o=vec4(0);return;}float x=b/uWellR;float ring=exp(-pow((x-1.12)*7.,2.))*2.6+exp(-pow((x-1.0)*22.,2.))*5.;float glow=.32/(x*x*x+.25)*step(1.,x)+.05*exp(-x*.7);float edge=smoothstep(9.,5.,x);
 vec3 u=normalize(cross(c,vec3(0,1,0)));float an=atan(dot(cross(u,normalize(c)),r*t-c),dot(u,r*t-c));float fl=.65+.7*vn(vec3(cos(an)*2.5,sin(an)*2.5,uTime*2.4-x*1.5));float dark=smoothstep(1.06,.94,x);
 vec3 col=uWellTint*(ring*fl+glow*fl)*uWellG*edge;o=vec4(col*vis,dark*vis*.97);}`;
export const flameV = `#version 300 es
precision highp float;layout(location=0) in vec4 aI;layout(location=1) in vec4 aJ;uniform mat4 uVP;uniform vec3 uRight;out vec2 q;out vec4 vI;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1);q=c*2.-1.;vI=aJ;vec3 p=aI.xyz+uRight*q.x*aI.w*(aJ.w>1.5?.95:.36)+vec3(aJ.x,1.,aJ.y)*(c.y*2.-.35)*aI.w;gl_Position=uVP*vec4(p,1);}`;
export const flameF = HEAD + NOISE + `in vec2 q;in vec4 vI;out vec4 o;uniform float uTime;void main(){float y=q.y*.5+.5;vec3 c;
 if(vI.w>1.5){float t=uTime;vec2 s=vec2(q.x*1.5,y*2.2);float n=fbm(vec3(s.x*2.2,s.y*1.9-t*2.1,t*.5+vI.z)),m=fbm(vec3(s.x*4.6+4.,s.y*3.4-t*3.6,t*.8));float w=(1.-q.x*q.x*1.15);float f=w*1.15-y*1.02+(n-.5)*1.5*(.35+y)+(m-.5)*.6;f*=smoothstep(0.,.1,y+.04);float k=clamp(f*1.7,0.,1.);c=mix(vec3(1.,.13,.012),vec3(1.,.55,.14),k)*k*k*5.5;c*=smoothstep(1.,.82,abs(q.x));}
 else{float fl=vn(vec3(uTime*7.,vI.z*9.,0.));float yy=y*(1.12+fl*.16);float x=q.x+sin(uTime*5.+vI.z*20.)*.10*yy*yy;float w=.52*sqrt(max(yy,0.))*pow(max(1.-yy,0.),.62)*1.55;float k=smoothstep(w,w*.35,abs(x))*step(yy,1.);c=mix(vec3(1.,.42,.09),vec3(1.,.80,.42),k)*k*11.*smoothstep(0.,.22,yy);c+=vec3(.05,.16,.6)*k*smoothstep(.26,.05,yy);float g=exp(-dot(vec2(q.x*1.1,(y-.42)*2.),vec2(q.x*1.1,(y-.42)*2.))*3.8);c+=vec3(1.,.42,.12)*g*.22*smoothstep(1.,.7,abs(q.x));}
 o=vec4(c*vI.w*(vI.w>1.5?.5:1.),0);}`;
export const dustV = `#version 300 es
precision highp float;precision highp sampler2DShadow;layout(location=0) in vec4 aI;layout(location=1) in vec4 aJ;uniform mat4 uVP,uSunM;uniform vec3 uRight,uUp,uCam,uWell,uWellC,uSunC,uAmb,uFireP,uFireC;uniform sampler2DShadow uSun;out vec2 q;out vec4 c;
void main(){vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=k;vec4 s=uSunM*vec4(aI.xyz,1);float sh=texture(uSun,vec3(s.xy*.5+.5,s.z*.5+.499));vec3 w=aI.xyz-uWell,f=aI.xyz-uFireP;vec3 l=uAmb+uSunC*sh*.30+uWellC*.06/(dot(w,w)+.08)+uFireC*.04/(dot(f,f)+.1);float z=aI.w;vec4 p=uVP*vec4(aI.xyz,1);float px=z*900./p.w;float a=aJ.w;if(px<1.1){a*=px*px/1.21;z*=1.1/px;}c=vec4(aJ.xyz*l,1)*a;gl_Position=uVP*vec4(aI.xyz+(uRight*k.x+uUp*k.y)*z,1);}`;
export const dustF = HEAD + `in vec2 q;in vec4 c;out vec4 o;void main(){float r=dot(q,q);float a=max(0.,1.-r);o=c*a*a;}`;
// Temporal upsampling, shared by the room and the strands. The inner picture is smaller than the screen and shifted a little in every frame; each of its samples counts for
// the screen pixel it really hits. The history has the size of the screen; its alpha counts how much a pixel has seen so far.
export const UPS = `uniform sampler2D uC,uH;uniform vec2 uRes,uOut,uJit;
vec3 Y(vec3 c){c=c/(1.+max(c.r,max(c.g,c.b)));return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0,-.5)),dot(c,vec3(-.25,.5,-.25)));}vec3 IY(vec3 c){float t=c.x-c.z;vec3 r=max(vec3(t+c.y,c.x+c.z,t-c.y),0.);return r/max(1e-3,1.-max(r.r,max(r.g,r.b)));}
vec3 cub(vec2 p){vec2 s=p*uOut,c=floor(s-.5)+.5,f=s-c;vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f);vec2 w=w1+w2,t0=(c-1.)/uOut,t3=(c+2.)/uOut,t=(c+w2/w)/uOut;vec4 r=vec4(textureLod(uH,vec2(t.x,t0.y),0.).rgb,1)*w.x*w0.y+vec4(textureLod(uH,vec2(t0.x,t.y),0.).rgb,1)*w0.x*w.y+vec4(textureLod(uH,t,0.).rgb,1)*w.x*w.y+vec4(textureLod(uH,vec2(t3.x,t.y),0.).rgb,1)*w3.x*w.y+vec4(textureLod(uH,vec2(t.x,t3.y),0.).rgb,1)*w.x*w3.y;return max(r.rgb/r.a,0.);}
struct Near{vec3 m,q,fine,soft;float b;};
void take(inout Near n,vec3 k,vec2 d,float r,inout vec3 w){float dd=dot(d,d),a=exp(-dd*r*r*1.9),b=exp(-dd*1.5),c=exp(-dd*.7);n.fine+=k*a;n.soft+=k*b;n.m+=k*c;n.q+=k*k*c;w+=vec3(a,b,c);n.b=max(n.b,a);}
vec4 settle(Near n,vec3 w,vec2 h,float cap,float wide){n.fine/=w.x;n.soft/=w.y;n.m/=w.z;n.q=sqrt(max(n.q/w.z-n.m*n.m,0.));if(cap<=0.||h.x<0.||h.y<0.||h.x>1.||h.y>1.)return vec4(IY(n.soft),n.b);
 float N=min(textureLod(uH,h,0.).a,cap);vec3 H=Y(cub(h)),e=n.q*wide+.0012,k=(H-n.m)/e;float mx=max(abs(k.x),max(abs(k.y),abs(k.z))),gone=0.;if(mx>1.){H=n.m+(H-n.m)/mx;gone=clamp((mx-1.)*1.4,0.,1.);N*=mix(1.,.42,gone);}
 float t=smoothstep(1.,5.,N)*(1.-gone),bw=mix(.7,n.b,t),a=N<.05?1.:bw/(N+bw);return vec4(IY(mix(H,mix(n.soft,n.fine,t),a)),N+bw);} // a pixel whose past was thrown away takes the soft picture, evenly with its neighbours: otherwise edges in motion look perforated
`;
export const velF = HEAD + `in vec2 uv;out vec2 o;uniform sampler2D uV,uD;uniform vec2 uRes;uniform mat4 uIVP,uPV0;uniform vec3 uCam;uniform vec2 uJit;uniform float uFar;
void main(){vec2 best=uv;float bd=2.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 u=uv+vec2(x,y)/uRes;float d=textureLod(uD,u,0.).x;if(d<bd){bd=d;best=u;}}o=textureLod(uV,best,0.).xy;if(bd>=1.){vec4 q=uIVP*vec4(uv*2.-1.,0.,1);vec4 z=uPV0*vec4(uCam+normalize(q.xyz/q.w-uCam)*uFar,1);o=uv+uJit-(z.xy/z.w*.5+.5);}}`; // sky and hole move with the camera
export const taaF = HEAD + UPS + `in vec2 uv;out vec4 o;uniform sampler2D uV;uniform float uReset,uWide;
void main(){vec2 s=(uv-uJit)*uRes,b=floor(s)+.5;float r=uOut.y/uRes.y;Near n=Near(vec3(0),vec3(0),vec3(0),vec3(0),0.);vec3 w=vec3(1e-5);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=b+vec2(x,y),u=c/uRes;take(n,Y(textureLod(uC,u,0.).rgb),c-s,r,w);}
 vec2 v=textureLod(uV,b/uRes,0.).xy;
 float sp=length(v*uOut),k=clamp(sp*.05,0.,1.);o=settle(n,w,uv-v,uReset>.5?0.:mix(18.,7.,k),mix(uWide,1.4,clamp(sp*.4,0.,1.)));}`;
export const tileF = HEAD + `in vec2 uv;out vec2 o;uniform sampler2D uV;uniform vec2 uPx;uniform float uN;void main(){vec2 b=vec2(0);float m=-1.;float h=(uN-1.)*.5;for(float y=0.;y<uN;y++)for(float x=0.;x<uN;x++){vec2 v=textureLod(uV,uv+(vec2(x,y)-h)*uPx,0.).xy;float l=dot(v,v);if(l>m){m=l;b=v;}}o=b;}`;
const mb = hole => HEAD + (hole ? '#define HOLE\n' + NOISE : '') + `in vec2 uv;out vec4 o;uniform sampler2D uC,uV,uT,uD;uniform float uAmt;uniform vec2 uJit;` + COMMON + `float lz(vec2 u){return 3./(30.-textureLod(uD,u-uJit,0.).x*29.9);}
/* edges that have just come into view have no past to smooth them: they are smoothed along their own direction */
vec3 edge(vec4 q){vec2 e=1./uRes;vec3 a=textureLod(uC,uv+vec2(e.x,0),0.).rgb,b=textureLod(uC,uv-vec2(e.x,0),0.).rgb,d=textureLod(uC,uv+vec2(0,e.y),0.).rgb,f=textureLod(uC,uv-vec2(0,e.y),0.).rgb;vec4 l=vec4(dot(a,vec3(.25,.5,.25)),dot(b,vec3(.25,.5,.25)),dot(d,vec3(.25,.5,.25)),dot(f,vec3(.25,.5,.25)));l/=1.+l;vec2 g=vec2(l.x-l.y,l.z-l.w);float k=length(g);if(k<.012)return q.rgb;vec2 t=vec2(-g.y,g.x)/k*e;vec3 s=q.rgb*.28+(textureLod(uC,uv+t*.9,0.).rgb+textureLod(uC,uv-t*.9,0.).rgb)*.22+(textureLod(uC,uv+t*2.1,0.).rgb+textureLod(uC,uv-t*2.1,0.).rgb)*.14;return mix(q.rgb,s,smoothstep(.012,.05,k)*(1.-smoothstep(2.,5.,q.a)));}
#ifdef HOLE
// The hole, finished at the size of the screen: its edge and the ring of light follow from the ray alone, the threads of the disk from the place the bent ray hit
uniform sampler2D uI;uniform mat4 uIV0;uniform vec3 uWell;uniform float uHole,uDisk,uRim;
vec4 I;float bc,gr,ds,fR,R;vec2 gd;
vec4 at(vec2 u){vec2 z=vec2(textureSize(uI,0)),s=(u-uJit)*z-.5,i=floor(s),f=s-i;ivec2 a=ivec2(clamp(i,vec2(0),z-1.)),b=ivec2(clamp(i+1.,vec2(0),z-1.));return mix(mix(texelFetch(uI,a,0),texelFetch(uI,ivec2(b.x,a.y),0),f.x),mix(texelFetch(uI,ivec2(a.x,b.y),0),texelFetch(uI,b,0),f.x),f.y);}
vec2 rim(){vec4 q=uIV0*vec4(uv*2.-1.,0.,1);vec3 d=normalize(q.xyz/q.w-uCam);bc=length(cross(uWell-uCam,d))/uHole;gd=vec2(dFdx(bc),dFdy(bc));gr=max(length(gd),1e-5);ds=(bc-2.6)/gr;I=bc<9.?at(uv):vec4(0);R=length(I.xy);fR=length(vec2(dFdx(R),dFdy(R)));
 float band=min(1.7*uRes.x/float(textureSize(uI,0).x),.6/gr);if(abs(ds)>band*2.)return uv;float to=(ds<0.?-1.:1.)*(band+abs(ds)*.5);return uv+gd/gr*(to-ds)*uRim*smoothstep(.1,.6,I.w)/uRes;}
vec4 fin(vec4 c){if(bc>=9.)return c;float nr=smoothstep(5.,16.,ds),a=nr*(1.-smoothstep(.16,.5,fR*30.)),b=nr*(1.-smoothstep(.16,.5,fR*78.));if(I.z>.01&&a>0.){float t=uTime*7.04/pow(max(R,1.),1.5),ct=cos(t),st=sin(t);I.xy=mat2(ct,st,-st,ct)*I.xy;c.rgb*=max(1.+I.z*uRim*(1.1*(vn(vec3(R*30.,I.xy*.45))-.5)*a+1.0*(vn(vec3(R*78.,I.xy*.7+9.))-.5)*b),.2);}
 float out_=smoothstep(-.7,.7,ds),kk=min(110.,.75/gr),x=(bc-2.6)*kk-.75,y=(bc-2.62)*9.;c.rgb+=vec3(1.,.80,.56)*(exp(-x*x)*13.*kk/50.+exp(-y*y)*.9)*out_*uDisk*I.w*uRim;float dark=(1.-out_)*I.w;c.rgb*=1.-(1.-out_)*uRim*smoothstep(.985,1.,I.w);return vec4(c.rgb,dark>.004?1.+dark:c.a);}
#else
vec2 rim(){return uv;}
vec4 fin(vec4 c){return c;}
#endif
void main(){vec4 q=textureLod(uC,rim(),0.);vec3 c=q.a<5.?edge(q):q.rgb;float j=ign(gl_FragCoord.xy)-.5;vec2 T=textureLod(uT,uv+(vec2(ign(gl_FragCoord.xy+17.),ign(gl_FragCoord.yx+43.))-.5)*.018,0.).xy*uAmt;float l=length(T);if(l>.045)T*=.045/l;float tl=length(T*uRes);if(tl<1.5){o=fin(vec4(c,0));return;}T*=smoothstep(1.,5.,tl);
 vec2 v0=textureLod(uV,uv-uJit,0.).xy*uAmt;float z0=lz(uv),s0=length(v0*uRes);vec3 a=c;float w=1.;const int N=10;for(int i=0;i<N;i++){float t=(float(i)+.5+j)/float(N)-.5;vec2 u=uv+T*t;float z=lz(u);vec2 v=textureLod(uV,u-uJit,0.).xy*uAmt;float sv=length(v*uRes),dist=length(T*t*uRes);float fr=clamp(1.+(z0-z)*12.,0.,1.),bk=clamp(1.+(z-z0)*12.,0.,1.);float k=fr*clamp(1.5-dist*2./max(sv,.02),0.,1.)+bk*clamp(1.5-dist*2./max(s0,.02),0.,1.);a+=textureLod(uC,u,0.).rgb*k;w+=k;}o=fin(vec4(a/w,smoothstep(1.2,3.5,w)*smoothstep(1.5,4.,tl)));}`.replace('float lz(', 'float h1(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}float lz(');
export const mbF = mb(false), mbHF = mb(true);
export const downF = HEAD + `in vec2 uv;out vec4 o;uniform sampler2D uS;uniform vec2 uPx;uniform float uFirst;vec3 t(float x,float y){vec3 c=textureLod(uS,uv+vec2(x,y)*uPx,0.).rgb;if(uFirst>.5){c=min(c,vec3(30.));c/=1.+max(c.r,max(c.g,c.b))*.06;}return c;}void main(){vec3 c=t(0.,0.)*.125;c+=(t(-1.,-1.)+t(1.,-1.)+t(-1.,1.)+t(1.,1.))*.125;c+=(t(-2.,0.)+t(2.,0.)+t(0.,2.)+t(0.,-2.))*.0625;c+=(t(-2.,-2.)+t(2.,-2.)+t(-2.,2.)+t(2.,2.))*.03125;o=vec4(c,1);}`;
export const upF = HEAD + `in vec2 uv;out vec4 o;uniform sampler2D uS;uniform vec2 uPx;uniform float uK;vec3 t(float x,float y){return textureLod(uS,uv+vec2(x,y)*uPx,0.).rgb;}void main(){o=vec4((t(0.,0.)*4.+(t(-1.,0.)+t(1.,0.)+t(0.,1.)+t(0.,-1.))*2.+t(-1.,-1.)+t(1.,-1.)+t(-1.,1.)+t(1.,1.))/16.*uK,1);}`;
export const compV = `#version 300 es
precision highp float;out vec2 uv;flat out float vSeen;uniform float uMir;uniform sampler2D uD;uniform vec2 uRes,uWellS;uniform float uWellZ;void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0,1);float s=0.;for(int i=0;i<16;i++){float a=float(i)*2.4,r=sqrt(float(i)/16.)*.035;s+=step(uWellZ-.1,3./(30.-textureLod(uD,uWellS+vec2(cos(a)*uRes.y/uRes.x,sin(a))*r,0.).x*29.9));}vSeen=s*s/256.;if(uMir>.5)uv.x=1.-uv.x;}`;
export const compF = HEAD + `in vec2 uv;out vec4 o;uniform sampler2D uC,uB,uD,uM;uniform float uDark;uniform float uWellZ;uniform vec2 uRes,uWellS;uniform float uVd,uLens,uExp,uTime,uShock,uShockA,uRew,uFade,uSharp,uSoftA;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+uTime*7.13)*43758.5453);}
vec3 agx(vec3 v){const mat3 m=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);v=m*v;v=clamp(log2(max(v,1e-10)),-12.47393,4.026069);v=(v+12.47393)/16.5;vec3 x2=v*v,x4=x2*x2;v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;
 float l=dot(v,vec3(.2126,.7152,.0722));v=pow(max(v,0.),vec3(1.24));v=mix(vec3(dot(v,vec3(.2126,.7152,.0722))),v,1.32);const mat3 k=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);v=k*v;return clamp(v,0.,1.);}
flat in float vSeen;float seen;float lz(vec2 u){return 3./(30.-textureLod(uD,u,0.).x*29.9);}
vec2 lens(vec2 u,float k){vec2 a=vec2(uRes.x/uRes.y,1),d=(u-uWellS)*a;float r=length(d)+1e-4;vec2 q=d/r;float e=uLens*k*seen*smoothstep(-.25,.05,lz(u)-uWellZ);float m=max(r-e*e/r*smoothstep(.42,.02,r),0.);float s=r-uShock;m-=uShockA*exp(-s*s*260.)*.05;return uWellS+q*m/a;}
void main(){seen=vSeen;vec2 c=uv-.5;float ca=.00035*(1.-uVd)+uShockA*.004*exp(-pow(length((uv-uWellS)*vec2(uRes.x/uRes.y,1))-uShock,2.)*200.)+uRew*.0018;vec3 x;vec2 l=lens(uv,1.);vec2 k=c*dot(c,c)*ca*8.+(l-uv)*.05;x.r=textureLod(uC,l+k,0.).r;x.g=textureLod(uC,l,0.).g;x.b=textureLod(uC,l-k,0.).b;
 vec3 mean=x;{vec2 e=1./uRes;vec3 a=textureLod(uC,l+vec2(e.x,0),0.).rgb,b=textureLod(uC,l-vec2(e.x,0),0.).rgb,d=textureLod(uC,l+vec2(0,e.y),0.).rgb,f=textureLod(uC,l-vec2(0,e.y),0.).rgb;mean=(a+b+d+f+x)*.2;a/=1.+a;b/=1.+b;d/=1.+d;f/=1.+f;vec3 y=x/(1.+x),lo=min(min(a,b),min(d,f)),hi=max(max(a,b),max(d,f)),q=max(-lo/(4.*hi+1e-4),(1.-hi)/(4.*lo-4.));float t=clamp(max(q.r,max(q.g,q.b)),-.1875,0.)*uSharp*(1.-uSoftA*clamp(textureLod(uC,l,0.).a,0.,1.));y=clamp((y+(a+b+d+f)*t)/(1.+4.*t),0.,.995);x=y/(1.-y);}
 /* the glow lifts a place as a whole; the fine texture in it keeps its contrast */
 {vec3 g=(textureLod(uB,l,0.).rgb-mean)*.045*(uDark>0.?1.-.9*uDark*clamp(textureLod(uM,l,0.).a-1.,0.,1.):1.),r=1.+g/max(mean,1e-4),k=clamp(r,.9,2.2);x=x*k+max(g-mean*(k-1.),0.);}x*=uExp;x*=1.-dot(c,c)*.75;x=agx(x);float g=dot(x,vec3(.33));x=mix(x,vec3(g)*vec3(.80,.95,1.12),uRew*.20);x+=(h(gl_FragCoord.xy)-.5)*.018*(1.-g*.6);o=vec4(x*uFade,1);}`;
export const lineV = `#version 300 es
precision highp float;layout(location=0) in vec3 aP;uniform mat4 uVP;void main(){gl_Position=uVP*vec4(aP,1);}`;

export const simF = HEAD + `layout(location=0) out vec4 oA;layout(location=1) out vec4 oB;layout(location=2) out vec4 oC;uniform sampler2D uPA,uPB,uPC,uHT;uniform vec3 uWellV,uAxis,uCam;uniform float uDt,uMode,uBurst,uCol,uHole,uTime,uRw,uRwDu,uKick,uRing,uGrav,uWave;${RELEASE}
float H(float n){return fract(sin(n*91.3458)*47453.5453);}
vec4 qm(vec4 a,vec4 b){return vec4(a.w*b.xyz+b.w*a.xyz+cross(a.xyz,b.xyz),a.w*b.w-dot(a.xyz,b.xyz));}
void main(){ivec2 t=ivec2(gl_FragCoord.xy);vec4 A=texelFetch(uPA,t,0),B=texelFetch(uPB,t,0),C=texelFetch(uPC,t,0),h=texelFetch(uHT,t,0);float k=floor(h.w),s=fract(h.w)*1.0001,id=float(t.x+t.y*128),s1=H(id+.5),s2=H(id+7.7),s3=H(id+31.1);oA=A;oB=B;oC=C;if(k>15.5)return;
 vec3 ax=normalize(vec3(s1-.5,s2-.5,s3-.5)+1e-4);
 if(uRw>=0.){ // time runs backwards: every piece flies home and lands on its own beat, last torn off first
  if(A.w<.5)return;float left=landT(h.xyz,k,s)-uRw;if(left<=uRwDu*1.01){oA=vec4(h.xyz,0);oB=vec4(0,0,0,1);oC=vec4(0);return;}
  if(A.w>2.5){if(left>.20)return;A.w=1.;vec3 u=normalize(vec3(s2-.5,(s3-.5)*.7,s1-.5));A.xyz=uWell+u*.12;C.xyz=u*(3.+6.*s2);}
  if(left>.20){vec3 rr=A.xyz-uWell;vec3 v=C.xyz*exp(-uDt*1.5)+cross(uAxis,rr)*uDt*.5;oA=vec4(A.xyz+v*uDt,1);oB=B;oC=vec4(v,0);return;}
  float f=min(1.,2.3*uRwDu/left);vec3 to=h.xyz-A.xyz;vec3 v=C.xyz*exp(-uDt*2.2);vec3 e=normalize(uWell-h.xyz)*min(.5,length(to)*.25);vec3 np=A.xyz+v*uDt*smoothstep(0.,.2,left)+(to+e*smoothstep(0.,.12,left))*f;{vec3 cw=normalize(uWell-uCam),qq=np-uCam;float t=dot(qq,cw);vec3 rr=qq-cw*t;float rl=length(rr)+1e-3,want=1.7*smoothstep(.0,.35,left);if(t>-1.&&t<4.2&&rl<want)np+=rr/rl*(want-rl)*min(1.,uDt*9.);}
  vec4 q=normalize(mix(dot(B,vec4(0,0,0,1))<0.?-B:B,vec4(0,0,0,1),min(1.,f*1.4)));oA=vec4(np,1);oB=q;oC=vec4(v,0);return;}
 if(A.w>2.5)return;
 if(A.w<.5){bool go=uMode>.5&&uE>relT(h.xyz,k,s)||(uKick>0.&&k>6.5&&k<7.5&&s1<uKick)||(uKick>.0&&k>5.5&&k<6.5&&s1<uKick*.35);if(!go)return;A=vec4(h.xyz,1);if(k>6.5&&k<7.5&&uKick>0.)A.xyz=uWell+(vec3(s1,s2,s3)-.5)*1.1;B=vec4(0,0,0,1);C=vec4((vec3(s1,s2,s3)-.5)*.5+normalize(uWell-h.xyz)*(k>4.5&&k<5.5?3.2:.35),(s1-.5)*(k<1.5?5.:9.));}
 vec3 p=A.xyz,v=C.xyz;float light=k>5.5&&k<7.5?1.:0.;vec3 r=p-uWell;float d=length(r)+1e-4;
 if(uMode>.5){float hh=dot(r,uAxis);vec3 rp=r-uAxis*hh;float rho=length(rp)+1e-4;vec3 er=rp/rho,et=cross(uAxis,er);
  // where in the ring this material lives: parquet inside, plaster next, a dark gap, then brick, glass outermost
  float R=k<.5?2.07+.28*s1:k<1.5?1.63+.33*s1:k<2.5?3.06+.06*s1:k<3.5?2.59+.34*s1:k<4.5?2.08+.27*s1:k<5.5?2.08+.27*s1:k<6.5?2.07+.29*s1:k<7.5?1.7+1.4*s1:k<8.5?(s1<.4?1.62+.9*s1:s1<.7?2.07+.95*(s1-.4):2.59+1.15*(s1-.7)):k<9.5?2.62+.3*s1:3.06;
  R*=uRing;float th=(s2-.5)*(light>.5?.14:.045);
  float RC=mix(R,uHole*2.4+(R-1.5)*1.32,uCol);if(uCol>.02)RC-=max(0.,uE-16.5-s3*13.)*.8*uCol;
  float sp=1.55/sqrt(max(RC,.18))*(1.+.75*uCol);v-=er*sp*sp/max(rho,.3)*uDt*smoothstep(3.6,2.6,rho);if(uWave>0.&&abs(rho-uWave)<.3)v+=uAxis*(.75+.5*s1)*13.*uDt+er*3.*uDt;vec3 vt=et*sp+er*clamp((RC-rho)*2.6,-3.6,3.6)-uAxis*clamp((hh-th*(1.-uCol))*4.2,-4.2,4.2)+uWellV*.6;if(d<1.02&&uCol<.1)vt+=r/d*3.;
  float kg=mix(1.9+2.2*s2,6.,uCol);v+=(vt-v)*(1.-exp(-uDt*kg));
  {vec3 cw=uWell-uCam;float cl=length(cw);cw/=cl;vec3 q=p-uCam;float t=dot(q,cw);vec3 rr=q-cw*t;float rl=length(rr)+1e-3,want=mix(1.45,1.02,clamp(t/cl/.7,0.,1.));if(t>-.6&&t<cl*.74&&rl<want)v+=rr/rl*(want-rl)*uDt*95.;}
  if(uCol>.3&&d<uHole*1.02){oA=vec4(uWell,3);oB=B;oC=vec4(0);return;}}
 else{float dr=light>.5?2.6:.25;v.y-=9.8*uGrav*uDt*(light>.5?.32:1.);v*=exp(-uDt*mix(.9,dr,uGrav));if(light>.5)v+=vec3(sin(uTime*2.+s1*40.+p.y*3.),sin(uTime*2.6+s3*30.)*.5,cos(uTime*1.7+s2*40.+p.y*3.))*uDt*2.2;}
 if(uMode<-.5)v+=r/d*uDt*26./(1.+d*d*.4);
 if(uBurst>0.)v+=(r/d+vec3(0,.15,0))*uBurst*(1.1+s1*.8)/(1.+d*d*.10);
 float vm=length(v);if(vm>16.)v*=16./vm;p+=v*uDt;float w=C.w;
 // the empty room still has a floor and walls to fall against
 if(uMode<.5&&uGrav>.5){float fl=.012+.02*s2;if(p.y<fl){p.y=fl;if(v.y<0.)v.y*=light>.5?0.:-.22;v.xz*=exp(-uDt*9.);w*=exp(-uDt*12.);}if(abs(p.x)>3.38){p.x=sign(p.x)*3.38;v.x*=-.3;}if(p.z<-2.8){p.z=-2.8;v.z*=-.3;}if(p.y>3.38){p.y=3.38;v.y*=-.2;}}
 float a=w*uDt;B=normalize(qm(vec4(ax*sin(a*.5),cos(a*.5)),B));oA=vec4(p,1);oB=B;oC=vec4(v,w);}`;
// Black hole: rays are bent step by step around the well, cross a glowing disc of what used to be the room, and end on the scene or in the hole
export const holeF = HEAD + NOISE + `in vec2 uv;layout(location=0) out vec4 o;layout(location=1) out vec4 oI;uniform float uRim;uniform sampler2D uC,uD;uniform vec3 uWell,uAxis;uniform vec3 uSunD,uSunC;uniform float uHole,uCol,uVoid,uDisk,uSpin,uGrain;` + COMMON + SPACE + RINGS + `
vec3 heat(float t){return vec3(1.,.36,.10)*t+vec3(1.,.72,.42)*t*t*1.4+vec3(.75,.88,1.)*t*t*t*t*1.6;}
void main(){vec3 far=wpos(uv,.5),d=normalize(far-uCam);vec3 c=(uCam-uWell);float b=length(cross(c,d));oI=vec4(0);if(b>uHole*16.){o=vec4(textureLod(uC,uv,0.).rgb,1);return;}vec3 dk=vec3(0);
 float t0=max(0.,-dot(c,d)-max(uHole*13.,3.4));vec3 p=c+d*t0,v=d;vec3 dir0=d;float h2=dot(cross(p,v),cross(p,v)),rs=uHole;vec3 col=vec3(0);float al=1.;bool in_=false;float zs=3./(30.-textureLod(uD,uv,0.).x*29.9);
 float zP=(uVP0*vec4(uWell,1)).w;vec3 e1=normalize(cross(uAxis,vec3(.31,.2,.93))),e2=cross(uAxis,e1);
 for(int i=0;i<88;i++){float r=length(p);if(r<rs){in_=true;break;}if(r>max(rs*13.5,3.4)&&dot(p,v)>0.)break;float dt=clamp(r*.13,rs*.05,rs*.9);vec3 a=-1.5*rs*h2*p/pow(r,5.);v+=a*dt;vec3 q=p+v*dt;float ha=dot(p,uAxis),hb=dot(q,uAxis);
  if(ha*hb<0.){vec3 x=mix(p,q,ha/(ha-hb));float R=length(x)/rs;float real=b<rs*2.6?1.-smoothstep(.15,.6,dot(normalize(x),d)):1.;/* rays that end in the hole meet the far disk in hair-thin images just inside the edge, too thin to draw. At the sides the disk is really there */if(real>0.&&R>1.55&&R<7.5){float an=atan(dot(x,e2),dot(x,e1)),w=2.2/pow(R,1.5);float ph=an+uTime*w*3.2;float f=fbm(vec3(cos(ph)*R*.55,sin(ph)*R*.55,R*3.4+uTime*.1)),g=vn(vec3(R*13.,cos(ph)*.8,sin(ph)*.8));float dn=smoothstep(1.55,2.5,R)*smoothstep(7.5,3.6,R)*(.25+1.5*f*f+.8*f*g)*uDisk*real;float dop=pow(max(.1,1.+.62*dot(normalize(cross(uAxis,x)),-normalize(v))*1.35/sqrt(R*.5)),3.);float T=pow(2.9/R,1.35);col+=al*heat(T)*dn*dop*2.5;float wg=al*(1.-exp(-dn*2.5));if(wg>dk.z)dk=vec3(vec2(cos(an),sin(an))*R,wg);al*=exp(-dn*1.25);}{float rw=length(x),RR=(rw-rs*2.4)/1.32+1.5,D2=ringD(RR)*smoothstep(1.5,1.7,RR)*real;if(D2>.002){float an=atan(dot(x,e2),dot(x,e1)),ph=an-uSpin*1.55/pow(RR,1.5);D2*=.62+.75*vn(vec3(RR*42.,cos(ph)*RR*7.,sin(ph)*RR*7.));float aa=clamp(1.-exp(-D2*.75/max(.18,abs(dot(normalize(v),uAxis)))),0.,.95)*uGrain;float T=clamp(rs*3.4/rw-.25,0.,2.2);float row=floor(RR*78.),nc=floor(row*3.1),cx=fract(ph/6.2831853)*nc;vec2 cf=vec2(fract(cx),fract(RR*78.));float gh=h12(vec2(floor(cx),row)),gt=h12(vec2(floor(cx)+7.,row+3.));float gr=(.28+1.25*gh*gh+1.1*smoothstep(.93,1.,gt))*smoothstep(.0,.22,min(min(cf.x,1.-cf.x),min(cf.y,1.-cf.y))+.10);vec3 rc=ringC(RR)*gr*(uSunC*planetSh(x,vec3(0),uSunD,rs*1.5)*.155+vec3(1.,.72,.42)*.55*uDisk/(rw*rw+.2)+.012)+(vec3(1.,.24,.045)*T+vec3(1.,.62,.28)*T*T*T)*uCol*.55;col+=al*rc*aa;al*=1.-aa;}}}
  p=q;}
 vec3 bg=vec3(0);if(!in_){vec3 w=normalize(v);float D=max(1.,dot(normalize(uWell-uCam),d)*length(c));vec3 hit=uWell+(p+w*3.);vec4 q=uVP0*vec4(hit,1);vec2 u=q.xy/q.w*.5+.5;vec2 ed=smoothstep(vec2(-.02),vec2(.03),u)*smoothstep(vec2(1.02),vec2(.97),u);float ok=q.w>0.?ed.x*ed.y:0.;{float du=textureLod(uD,clamp(u,.001,.999),0.).x,zu=3./(30.-du*29.9);ok*=du<1.?smoothstep(-.10,.10,zu-zP):0.;}bg=mix(space(w)*uVoid,textureLod(uC,clamp(u,.001,.999),0.).rgb,ok);}
 float bc=b/uHole;float ph=exp(-pow((bc-2.62)*9.,2.));in_=in_||bc<2.597;vec3 res=(bc<2.597?vec3(0):bg)*al+col+vec3(1.,.80,.56)*(exp(-pow((bc-2.63)*26.,2.))*7.+ph*.9)*uDisk*al*(1.-uRim);float k=smoothstep(uHole*16.,uHole*10.,b);
 // whatever is still in front of the hole stays in front
 float fr=1.-smoothstep(-.10,.10,zs-zP);vec3 sc=textureLod(uC,uv,0.).rgb;o=vec4(mix(sc,mix(res,sc,fr),k),1);oI=vec4(dk.xy,dk.z*(1.-fr)*k,al*(1.-fr)*k);}`;

export const sheetF = HEAD + NOISE + `in vec2 uv;out vec4 o;uniform sampler2D uD;uniform vec3 uWell,uAxis,uSunD,uSunC,uWellC;uniform float uSpin,uGrain,uCol,uHole,uRing,uPR;` + COMMON + RINGS + `
void main(){vec3 p=wpos(uv,textureLod(uD,uv,0.).x),r=p-uCam;float L=length(r);r/=L;float dn=dot(r,uAxis);float t=dot(uWell-uCam,uAxis)/dn;if(t<0.||t>L+.02){o=vec4(0);return;}vec3 q=uCam+r*t,w=q-uWell;float rho=length(w);float R=mix(rho/uRing,(rho-uHole*2.4)/1.32+1.5,uCol);float d=ringD(R);if(d<.002){o=vec4(0);return;}vec3 e1=normalize(cross(uAxis,vec3(.31,.2,.93))),e2=cross(uAxis,e1);float an=atan(dot(w,e2),dot(w,e1));float ph=an-uSpin*1.55/pow(R,1.5);d*=.72+.55*vn(vec3(R*42.,cos(ph)*R*5.,sin(ph)*R*5.));float al=clamp(1.-exp(-d*1.15/max(.16,abs(dn))*.62),0.,.93)*uGrain;float sh=planetSh(q,uWell,uSunD,uPR);vec3 c=ringC(R)*(uSunC*sh*.155+uWellC*.055/(rho*rho+.3)+.012);if(uCol>.01){float T=clamp(uHole*3.4/max(rho,uHole)-.25,0.,2.2);c+=(vec3(1.,.24,.045)*T+vec3(1.,.62,.28)*T*T*T)*uCol*.55;}o=vec4(c*al,al);}`;
