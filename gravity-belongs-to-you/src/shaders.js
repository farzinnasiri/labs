const NOISE = `
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float h13(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h13(i),h13(i+vec3(1,0,0)),f.x),mix(h13(i+vec3(0,1,0)),h13(i+vec3(1,1,0)),f.x),f.y),mix(mix(h13(i+vec3(0,0,1)),h13(i+vec3(1,0,1)),f.x),mix(h13(i+vec3(0,1,1)),h13(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=0.,w=.5;for(int i=0;i<4;i++){a+=w*vn(p);p=p*2.03+7.1;w*=.5;}return a;}`;
const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler3D;precision highp sampler2DArray;precision highp sampler2DShadow;precision highp samplerCubeShadow;
`;
const XF = md => `#version 300 es
${md ? '#extension GL_ANGLE_multi_draw : require' : ''}
precision highp float;precision highp int;precision highp sampler2D;
layout(location=0) in vec3 aP;layout(location=1) in vec3 aN;layout(location=2) in float aL;layout(location=3) in vec2 aT;
uniform sampler2D uXf;uniform int uBase;
vec3 rot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
vec4 X(int k){int i=${md ? 'gl_DrawID+' : ''}uBase;return texelFetch(uXf,ivec2((i&127)*4+k,i>>7),0);}
`;
export const gbufV = md => XF(md) + `
uniform mat4 uVP,uVP0,uPV0;out vec3 vP,vN;out vec2 vT;flat out float vL;out vec4 vC,vQ;flat out float vF,vG;out float vB;out vec3 vO;
void main(){vO=aP;vB=step(aN.z,-.5);vec4 a=X(0),q=X(1),b=X(2),r=X(3);vP=rot(q,aP)+a.xyz;vN=rot(q,aN);vT=aT;vL=aL;vF=a.w;vG=b.w;gl_Position=uVP*vec4(vP,1);vC=uVP0*vec4(vP,1);vQ=uPV0*vec4(rot(r,aP)+b.xyz,1);}`;
export const gbufF = m => HEAD + (m ? '#define MASK\n' : '') + NOISE + `
in vec3 vP,vN;in vec2 vT;flat in float vL;in vec4 vC,vQ;flat in float vF,vG;in float vB;in vec3 vO;
layout(location=0) out vec4 o0;layout(location=1) out vec4 o1;layout(location=2) out vec2 o2;
uniform sampler2DArray uA,uN,uS,uSN;uniform float uTime,uLamp,uChaos;uniform vec3 uCam;
vec2 oct(vec3 n){n/=abs(n.x)+abs(n.y)+abs(n.z);return n.z>=0.?n.xy:(1.-abs(n.yx))*vec2(n.x>=0.?1.:-1.,n.y>=0.?1.:-1.);}
vec3 bump(vec3 n,vec3 p,vec2 uv,vec2 m){vec3 a=dFdx(p),b=dFdy(p);vec2 c=dFdx(uv),d=dFdy(uv);vec3 e=cross(b,n),f=cross(n,a);vec3 T=e*c.x+f*d.x,B=e*c.y+f*d.y;float k=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20));return normalize(n*sqrt(max(.05,1.-dot(m,m)))+T*k*m.x+B*k*m.y);}
vec3 sq(vec3 c){return c*c*(c*.305+.682)+c*.0125;}
void main(){
  vec3 n=normalize(vN);if(!gl_FrontFacing)n=-n;vec3 g=n,gN=n;vec3 al;float ro,me=0.,em=0.;
  if(vL<63.||vL<99.){
    float l=vL>=64.?vL-64.:vL;l=floor(l+.5);vec3 nm=texture(uN,vec3(vT,l)).xyz;
#ifdef MASK
    if(nm.x<.075)discard;
#endif

    al=sq(texture(uA,vec3(vT,l)).rgb);float m=nm.z*255.;me=smoothstep(118.,136.,m);ro=clamp(m<127.?m/126.:(255.-m)/126.,.05,1.);
    vec2 bm=nm.xy*2.-1.;float den=1024.*sqrt((dot(dFdx(vT),dFdx(vT))+dot(dFdy(vT),dFdy(vT)))/max(1e-12,dot(dFdx(vP),dFdx(vP))+dot(dFdy(vP),dFdy(vP))));
    n=bump(n,vP,vT,bm);
    if(vF>3.5){vec3 on=normalize(cross(dFdx(vO),dFdy(vO)));if(abs(on.z)>.8&&vO.z<.004&&vB>.5){ // the back of a picture: linen on a wooden stretcher
      vec2 h=vec2(floor(vG)*.01,fract(vG)*10.),q=vec2(abs(vO.x),abs(vO.y-h.y*.5)),e=h*.5-q;float edge=min(e.x,e.y);float bar=edge<.062||abs(vO.x)<.022?1.:0.;vec2 s=edge<.062&&e.y<e.x?vO.xy:vO.yx;vec3 g=sq(texture(uS,vec3(s*1.4,1)).rgb);float gl=dot(g,vec3(.4,.5,.1))/.085;vec2 wv=vO.xy*900.;float we=.86+.14*sin(wv.x)*sin(wv.y);
      float sh=smoothstep(.0,.02,edge-.062)*smoothstep(0.,.02,abs(vO.x)-.022);vec3 lin=vec3(.36,.29,.19)*we*(.8+.35*vn(vO*14.))*mix(.45,1.,sh);al=mix(lin,vec3(.30,.18,.09)*(.45+.6*min(gl,2.)),bar);if(abs(e.x-e.y)<.0012&&edge<.062)al*=.3;ro=.85;n=gN;}}
    else if(vF>2.5&&me<.5){float k=smoothstep(400.,255.,den);if(k>.01){vec3 on=abs(normalize(cross(dFdx(vO),dFdy(vO))));vec2 u=on.x>on.y&&on.x>on.z?vO.yz:on.y>on.z?vO.xz:vO.yx;
      float w=.128,pl=floor(u.y/w),e=abs(fract(u.y/w)-.5)*2.;float flat_=step(.93,max(on.x,max(on.y,on.z)));vec2 s=vec2(u.x*1.15+pl*.37,u.y*1.15+pl*.21);vec3 g=sq(texture(uS,vec3(s,1)).rgb),gn=texture(uSN,vec3(s,1)).xyz;float gl=dot(g,vec3(.4,.5,.1))/.085;
      vec3 tone=sq(textureLod(uA,vec3(vT,l),4.).rgb);tone=mix(tone,vec3(dot(tone,vec3(.3,.6,.1)))*vec3(1.75,1.,.52),.55);float seam=mix(1.,smoothstep(1.,.965,e),flat_);vec3 wd=tone*(.42+.62*min(gl,2.2))*(.86+.28*h12(vec2(pl,3.)))*mix(.16,1.,seam);
      al=mix(al,clamp(wd,.004,.8),k);ro=mix(ro,.62-.12*gn.z,k);n=normalize(mix(n,bump(gN,vP,s,(gn.xy*2.-1.)*.8),k));}}if(vL>=64.){em=uLamp*vF;al=vec3(.8,.68,.5);}
    if(abs(vF-2.)<.1)em=-1.; if(me>.5)al=max(al,vec3(.02));
  }else{
    int m=int(vL-99.5);vec3 a=abs(g);vec2 uv=a.y>.6?vP.xz:a.x>a.z?vP.zy:vP.xy;vec2 s=uv;float k=1.;int L=3;vec3 tint=vec3(1);float mix_=1.;ro=.6;
    if(m==0){L=0;s=vP.xz*.42;}
    else if(m==6){L=4;s=(vP.xz-vec2(0,-.62))/vec2(3.9,2.64)+.5;}
    else if(m==3||m==13){L=3;s=uv*.9;}
    else s=uv*.55;
    vec3 t=sq(texture(uS,vec3(s,L)).rgb),nn=texture(uSN,vec3(s,L)).xyz;float bs=.5;
    if(m==0){al=t*vec3(.80,.60,.44);ro=mix(.16,.42,smoothstep(.2,.75,nn.z))+.05*vn(vP*7.);bs=.35;}
    else if(m==6){al=t*1.05;ro=.96;bs=.9;em=-2.;}
    else if(m==1){al=vec3(.043,.108,.083)*(.75+.8*t.g);ro=.5;bs=.16;}
    else if(m==3){al=vec3(.030,.075,.058)*(.8+.7*t.g);ro=.36;bs=.09;}
    else if(m==13){al=vec3(.13,.075,.04)*(.7+t.g);ro=.7;}
    else if(m==2){al=vec3(.72,.66,.56)*(.86+.3*t.g);ro=.85;bs=.3;}
    else if(m==11){al=vec3(.66,.60,.50);ro=.4;bs=.12;}
    else if(m==4){vec3 q=vP*2.3;q+=1.4*(vec3(fbm(q*1.3),fbm(q*1.3+9.),fbm(q*1.3+4.))-.5);float v=abs(fbm(q*1.6)-.47),w=abs(fbm(q*3.7+3.)-.48);al=mix(vec3(.20,.19,.185),vec3(.80,.755,.68),smoothstep(.0,.07,v));al*=mix(.82,1.,smoothstep(0.,.035,w));ro=.2;bs=.0;}
    else if(m==5){al=vec3(.028,.022,.018)*(.5+fbm(vP*9.));ro=.95;bs=.6;}
    else if(m==7){al=vec3(.83,.56,.25);me=1.;ro=.3;bs=0.;}
    else if(m==10){al=vec3(.19,.013,.018)*(.8+.4*t.g);ro=.9;bs=.3;em=-1.;}
    else if(m==12){float e=fbm(vP*vec3(9,22,22));al=vec3(.055,.036,.024)*e*1.6;ro=1.;bs=1.;em=smoothstep(.45,.68,fbm(vP*17.+vec3(0,-uTime*.12,uTime*.05)))*smoothstep(.36,.12,vP.y)*7.;}
    else if(m==9){vec3 v=normalize(vP-uCam);float y=vP.y+(uCam.y-1.5)*.3;float tr=fbm(vec3(vP.z*1.1,y*1.5,2.));float tree=smoothstep(.42,.6,tr+.25-.13*y);al=mix(vec3(1.,.93,.80),vec3(.52,.60,.34),tree*.62)*(.85+.25*tr);em=3.4;ro=1.;bs=0.;}
    n=bump(n,vP,s,(nn.xy*2.-1.)*bs*2.);
  }
  vec3 dx=dFdx(n),dy=dFdy(n);ro=sqrt(sqrt(clamp(ro*ro*ro*ro+min(.18,(dot(dx,dx)+dot(dy,dy))*.35),0.,1.)));
  o0=vec4(sqrt(clamp(al,0.,1.)),me);o1=vec4(oct(n),ro,em);o2=(vC.xy/vC.w-vQ.xy/vQ.w)*.5;
}`;
export const shadV = md => XF(md) + `uniform mat4 uVP;out vec3 vT;void main(){vec4 a=X(0),q=X(1);vT=vec3(aT,aL);gl_Position=uVP*vec4(rot(q,aP)+a.xyz,1);if(aL>108.5&&aL<109.5)gl_Position=vec4(2,2,2,1);}`;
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
export const lightF = HEAD + NOISE + `in vec2 uv;out vec4 o;uniform sampler2D uD,uG0,uG1,uAO,uHist;uniform sampler3D uVol;uniform float uSSR,uSeep;` + COMMON + LIGHTS + `
const vec3 LO=vec3(-3.4,0,-3.2),HI=vec3(3.4,3.4,3.);const vec2 WZ0=vec2(-2.62,-1.42),WZ1=vec2(-.72,.48),WY=vec2(.5,2.86);
vec4 slab(vec3 q,int c){return texture(uVol,vec3(q.xy,(clamp(q.z*26.,.5,25.5)+float(c)*26.)/130.));}
void amb(vec3 p,vec3 n,vec3 r,out vec3 E,out vec3 S){vec3 q=clamp((p+n*.12-LO)/(HI-LO),0.,1.);vec4 a=slab(q,0),b=slab(q,1),c=slab(q,2),f=slab(q,3),l=slab(q,4);vec4 N=vec4(1,2.*n),M=vec4(1,3.*r*.8);
 vec3 fl=uFireC,ll=uLampC;E=max(vec3(dot(a,N),dot(b,N),dot(c,N)),.12*vec3(a.x,b.x,c.x))*uDim+max(dot(f,N),0.)*fl+max(dot(l,N),0.)*ll;S=max(vec3(dot(a,M),dot(b,M),dot(c,M)),.1*vec3(a.x,b.x,c.x))*uDim+max(dot(f,M),0.)*fl+max(dot(l,M),0.)*ll;}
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
 float d=textureLod(uD,uv,0.).x;vec4 g0=textureLod(uG0,uv,0.),g1=textureLod(uG1,uv,0.);if(d>=1.){o=vec4(0,0,0,1);return;}
 vec3 p=wpos(uv,d),v=normalize(uCam-p),n=deoct(g1.xy),al=g0.rgb*g0.rgb;float me=g0.a,ro=g1.z,em=g1.w;
 if(em>2.9&&em<3.9&&p.x<-3.5){o=vec4(al*em*2.3*mix(.12,1.,uDim),1);return;}
 bool cloth=em<-.5;float curt=g0.r>.3&&g0.g<.16&&em>-1.5?1.:0.;float trans=(em<-.5&&em>-1.5)?1.:0.;em=max(em,0.);
 vec3 f0=mix(vec3(.04),al,me),df=al*(1.-me);float nv=max(dot(n,v),.03);vec3 r=reflect(-v,n);
 vec2 aoz=textureLod(uAO,uv,0.).xy;float ao=aoz.x;ao=mix(ao,ao*ao,.35);vec3 mao=max(vec3(ao),((ao*2.0404*al-.3324*al)*ao+(-4.7951*al*.0+.6417*al))*0.+ao+ao*(1.-ao)*al*.9);
 vec3 E,S;amb(p,n,normalize(mix(r,n,ro*ro)),E,S);float jit=ign(gl_FragCoord.xy);
 // sun
 vec3 L=E*df*mao;float nl=dot(n,uSunD);float sun=0.;{vec4 q=uSunM*vec4(p+n*.018,1);vec3 s=q.xyz*.5+.5;float a0=jit*6.283;for(int i=0;i<8;i++){float a=a0+float(i)*2.4,rr=sqrt((float(i)+.5)/8.)*.0021;sun+=texture(uSun,vec3(s.xy+vec2(cos(a),sin(a))*rr,s.z-.0006));}sun*=.125;}
 L+=brdf(n,v,uSunD,df,f0,ro,cloth?.35:0.,.0)*uSunC*sun;if(trans>0.)L+=df*uSunC*sun*max(-nl,0.)*.22+df*uSunC*sun*.05;if(trans>0.&&curt>0.)L+=df*vec3(1.9,1.5,1.2)*(.35+.65*abs(n.x))*uDim*ao;
 // fire
 {vec3 l=uFireP-p;float d2=dot(l,l);l/=sqrt(d2);vec4 q=uFireM*vec4(p+n*.03,1);float s=0.;if(q.w>0.){vec3 t=q.xyz/q.w*.5+.5;for(int i=0;i<4;i++){float a=jit*6.283+float(i)*1.5708;s+=texture(uFire,vec3(t.xy+vec2(cos(a),sin(a))*.007,t.z-.0015));}s*=.25;if(t.x<0.||t.x>1.||t.y<0.||t.y>1.)s=0.;}else s=0.;if(q.w>0.){vec2 b=abs(q.xy/q.w);s*=smoothstep(1.,.55,max(b.x,b.y));}if(p.z<-2.75&&abs(p.x)<.6&&p.y<1.)s=1.;L+=brdf(n,v,l,df,f0,ro,0.,.12)*uFireC*s/max(.08,d2);}
 // lamp
 {vec3 l=uLampP-p;float d2=dot(l,l);l/=sqrt(d2);L+=brdf(n,v,l,df,f0,ro,0.,.10)*uLampC*ao/max(.12,d2);}
 // well: light of the singularity, shadowed by whatever is packed around it
 if(uWellC.r+uWellC.b>.001){vec3 l=uWell-p;float d2=dot(l,l),dl=sqrt(d2);l/=dl;float s=0.;vec3 w=-(uWell-(p+n*.02));vec3 tx=normalize(cross(l,vec3(.3,.9,.1))),ty=cross(l,tx);for(int i=0;i<5;i++){float a=jit*6.283+float(i)*2.4,rr=sqrt((float(i)+.5)/5.)*.022*dl;s+=cubeSh(w+(tx*cos(a)+ty*sin(a))*rr,.00035);}s*=.2;L+=(brdf(n,v,l,df,f0,ro,0.,.05)*s+df*(.02+.03*d2/(1.+d2)))*uWellC/(d2+.30);}
 if(uSeep>.01){vec3 w=p-uWell;float r=length(w);float cr=1.-aoz.x;float g=smoothstep(1.15,.45,r);L+=uWellC*uSeep*g*(cr*cr*cr*.26+.02*g)*(.4+al);}
 // reflections
 vec3 F=f0+(max(vec3(1.-ro),f0)-f0)*pow(1.-nv,5.);if(cloth)F*=.35;vec3 R=S;R+=vec3(1.,.93,.80)*6.5*win(p,r,ro)*uDim*mix(ao,1.,.25);float h=0.;if(uSSR>.5&&ro<.5&&me<.5||uSSR>.5&&ro<.35){vec3 rj=normalize(r+(vec3(h13(vec3(gl_FragCoord.xy,uFrame)),h13(vec3(gl_FragCoord.yx,uFrame+7.)),h13(vec3(gl_FragCoord.xy,uFrame+13.)))-.5)*ro*ro*.55);vec3 c=ssr(p,n,rj,ro,h);h*=smoothstep(.5,.3,ro);R=mix(R*mix(1.,ao,.6),c,h);}else R*=mix(ao*ao,1.,.15);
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
export const taaF = HEAD + `in vec2 uv;out vec4 o;uniform sampler2D uC,uH,uV,uD;uniform vec2 uRes;uniform float uReset;
vec3 Y(vec3 c){c=c/(1.+max(c.r,max(c.g,c.b)));return vec3(dot(c,vec3(.25,.5,.25)),dot(c,vec3(.5,0,-.5)),dot(c,vec3(-.25,.5,-.25)));}vec3 IY(vec3 c){float t=c.x-c.z;vec3 r=vec3(t+c.y,c.x+c.z,t-c.y);return r/max(1e-3,1.-max(r.r,max(r.g,r.b)));}
vec3 cub(vec2 p){vec2 s=p*uRes,c=floor(s-.5)+.5,f=s-c;vec2 w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f);vec2 w=w1+w2,t0=(c-1.)/uRes,t3=(c+2.)/uRes,t=(c+w2/w)/uRes;vec4 r=vec4(textureLod(uH,vec2(t.x,t0.y),0.).rgb,1)*w.x*w0.y+vec4(textureLod(uH,vec2(t0.x,t.y),0.).rgb,1)*w0.x*w.y+vec4(textureLod(uH,t,0.).rgb,1)*w.x*w.y+vec4(textureLod(uH,vec2(t3.x,t.y),0.).rgb,1)*w3.x*w.y+vec4(textureLod(uH,vec2(t.x,t3.y),0.).rgb,1)*w.x*w3.y;return max(r.rgb/r.a,0.);}
void main(){vec2 px=1./uRes;vec3 m=vec3(0),q=vec3(0),c=vec3(0);vec2 best=uv;float bd=2.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 u=uv+vec2(x,y)*px;vec3 s=Y(textureLod(uC,u,0.).rgb);m+=s;q+=s*s;if(x==0&&y==0)c=s;float d=textureLod(uD,u,0.).x;if(d<bd){bd=d;best=u;}}
 m/=9.;q=sqrt(max(q/9.-m*m,0.));vec2 v=textureLod(uV,best,0.).xy,h=uv-v;if(uReset>.5||h.x<0.||h.y<0.||h.x>1.||h.y>1.){o=vec4(IY(c),1);return;}
 vec3 H=Y(cub(h));vec3 e=q*1.25+.0015;vec3 k=(H-m)/e;float mx=max(abs(k.x),max(abs(k.y),abs(k.z)));if(mx>1.)H=m+(H-m)/mx;float sp=length(v*uRes);o=vec4(IY(mix(H,c,mix(.07,.2,clamp(sp*.06,0.,1.)))),1);}`;
export const tileF = HEAD + `in vec2 uv;out vec2 o;uniform sampler2D uV;uniform vec2 uPx;uniform float uN;void main(){vec2 b=vec2(0);float m=-1.;float h=(uN-1.)*.5;for(float y=0.;y<uN;y++)for(float x=0.;x<uN;x++){vec2 v=textureLod(uV,uv+(vec2(x,y)-h)*uPx,0.).xy;float l=dot(v,v);if(l>m){m=l;b=v;}}o=b;}`;
export const mbF = HEAD + `in vec2 uv;out vec4 o;uniform sampler2D uC,uV,uT,uD;uniform float uAmt;` + COMMON + `float lz(vec2 u){return 3./(30.-textureLod(uD,u,0.).x*29.9);}
void main(){vec3 c=textureLod(uC,uv,0.).rgb;float j=ign(gl_FragCoord.xy)-.5;vec2 T=textureLod(uT,uv+(vec2(h1(gl_FragCoord.xy),h1(gl_FragCoord.yx+3.))-.5)*.018,0.).xy*uAmt;float l=length(T);if(l>.045)T*=.045/l;if(length(T*uRes)<1.){o=vec4(c,1);return;}
 vec2 v0=textureLod(uV,uv,0.).xy*uAmt;float z0=lz(uv),s0=length(v0*uRes);vec3 a=c;float w=1.;const int N=10;for(int i=0;i<N;i++){float t=(float(i)+.5+j)/float(N)-.5;vec2 u=uv+T*t;float z=lz(u);vec2 v=textureLod(uV,u,0.).xy*uAmt;float sv=length(v*uRes),dist=length(T*t*uRes);float fr=clamp(1.+(z0-z)*12.,0.,1.),bk=clamp(1.+(z-z0)*12.,0.,1.);float k=fr*clamp(1.5-dist*2./max(sv,.5),0.,1.)+bk*clamp(1.5-dist*2./max(s0,.5),0.,1.);a+=textureLod(uC,u,0.).rgb*k;w+=k;}o=vec4(a/w,1);}`.replace('float lz(', 'float h1(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}float lz(');
export const downF = HEAD + `in vec2 uv;out vec4 o;uniform sampler2D uS;uniform vec2 uPx;uniform float uFirst;vec3 t(float x,float y){vec3 c=textureLod(uS,uv+vec2(x,y)*uPx,0.).rgb;if(uFirst>.5){c=min(c,vec3(30.));c/=1.+max(c.r,max(c.g,c.b))*.06;}return c;}void main(){vec3 c=t(0.,0.)*.125;c+=(t(-1.,-1.)+t(1.,-1.)+t(-1.,1.)+t(1.,1.))*.125;c+=(t(-2.,0.)+t(2.,0.)+t(0.,2.)+t(0.,-2.))*.0625;c+=(t(-2.,-2.)+t(2.,-2.)+t(-2.,2.)+t(2.,2.))*.03125;o=vec4(c,1);}`;
export const upF = HEAD + `in vec2 uv;out vec4 o;uniform sampler2D uS;uniform vec2 uPx;uniform float uK;vec3 t(float x,float y){return textureLod(uS,uv+vec2(x,y)*uPx,0.).rgb;}void main(){o=vec4((t(0.,0.)*4.+(t(-1.,0.)+t(1.,0.)+t(0.,1.)+t(0.,-1.))*2.+t(-1.,-1.)+t(1.,-1.)+t(-1.,1.)+t(1.,1.))/16.*uK,1);}`;
export const compV = `#version 300 es
precision highp float;out vec2 uv;flat out float vSeen;uniform sampler2D uD;uniform vec2 uRes,uWellS;uniform float uWellZ;void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0,1);float s=0.;for(int i=0;i<16;i++){float a=float(i)*2.4,r=sqrt(float(i)/16.)*.035;s+=step(uWellZ-.1,3./(30.-textureLod(uD,uWellS+vec2(cos(a)*uRes.y/uRes.x,sin(a))*r,0.).x*29.9));}vSeen=s*s/256.;}`;
export const compF = HEAD + `in vec2 uv;out vec4 o;uniform sampler2D uC,uB,uD;uniform float uWellZ;uniform vec2 uRes,uWellS;uniform float uLens,uExp,uTime,uShock,uShockA,uRew,uFade;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+uTime*7.13)*43758.5453);}
vec3 agx(vec3 v){const mat3 m=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);v=m*v;v=clamp(log2(max(v,1e-10)),-12.47393,4.026069);v=(v+12.47393)/16.5;vec3 x2=v*v,x4=x2*x2;v=15.5*x4*x2-40.14*x4*v+31.96*x4-6.868*x2*v+.4298*x2+.1191*v-.00232;
 float l=dot(v,vec3(.2126,.7152,.0722));v=pow(max(v,0.),vec3(1.24));v=mix(vec3(dot(v,vec3(.2126,.7152,.0722))),v,1.32);const mat3 k=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);v=k*v;return clamp(v,0.,1.);}
flat in float vSeen;float seen;float lz(vec2 u){return 3./(30.-textureLod(uD,u,0.).x*29.9);}
vec2 lens(vec2 u,float k){vec2 a=vec2(uRes.x/uRes.y,1),d=(u-uWellS)*a;float r=length(d)+1e-4;vec2 q=d/r;float e=uLens*k*seen*smoothstep(-.25,.05,lz(u)-uWellZ);float m=max(r-e*e/r*smoothstep(.42,.02,r),0.);float s=r-uShock;m-=uShockA*exp(-s*s*260.)*.05;return uWellS+q*m/a;}
void main(){seen=vSeen;vec2 c=uv-.5;float ca=.00035+uShockA*.004*exp(-pow(length((uv-uWellS)*vec2(uRes.x/uRes.y,1))-uShock,2.)*200.)+uRew*.0035;vec3 x;vec2 l=lens(uv,1.);vec2 k=c*dot(c,c)*ca*8.+(l-uv)*.05;x.r=textureLod(uC,l+k,0.).r;x.g=textureLod(uC,l,0.).g;x.b=textureLod(uC,l-k,0.).b;
 {vec2 e=1./uRes;vec3 b=(textureLod(uC,l+vec2(e.x,0),0.).rgb+textureLod(uC,l-vec2(e.x,0),0.).rgb+textureLod(uC,l+vec2(0,e.y),0.).rgb+textureLod(uC,l-vec2(0,e.y),0.).rgb)*.25;vec3 dl=(x-b)/(1.+b*.6);x+=clamp(dl*.75,-.25*x-.004,.25*x+.004);}
 x=mix(x,textureLod(uB,l,0.).rgb,.045);x*=uExp;x*=1.-dot(c,c)*.75;x=agx(x);float g=dot(x,vec3(.33));x=mix(x,vec3(g)*vec3(.80,.95,1.12),uRew*.45);x+=(h(gl_FragCoord.xy)-.5)*.018*(1.-g*.6);o=vec4(x*uFade,1);}`;
export const lineV = `#version 300 es
precision highp float;layout(location=0) in vec3 aP;uniform mat4 uVP;void main(){gl_Position=uVP*vec4(aP,1);}`;
