// Lengths on the glass are millimetres, y up. Light is linear until the last line.
export const NOISE = `
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h2(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float ns(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return .53*ns(p)+.27*ns(p*2.03+7.)+.13*ns(p*4.1+3.)+.07*ns(p*8.2+1.);}
`;
// What stands before the mirror, as the mirror shows it: the room, the visitor now, or the visitor a moment ago.
export const SCENE = `${NOISE}
in vec2 u;out vec4 o;uniform sampler2D tRoom,tLive,tPast;uniform float uRoom,uPast,uTime,uGain,uDim;uniform vec4 uCropL,uCropP,uCropR;uniform vec2 uGrid;uniform float uW[10],uAir;
vec3 layer(int k,vec2 q){vec2 c=vec2(float(k%2),float(k/2));q=clamp(q,vec2(.0012),vec2(.9988));q.y=1.-q.y;vec2 s=(c+q)/uGrid;s.y=1.-s.y;vec3 v=texture(tRoom,s).rgb;return v*v*sqrt(max(v,1e-5));}
// a camera picture is already developed; this takes the development back, so that light can be added and scattered properly
vec3 raw(vec3 c){vec3 y=min(pow(c,vec3(2.2)),vec3(.93)),a=2.51-2.43*y,b=.03-.59*y;return(sqrt(b*b+.56*a*y)-b)/(2.*a);}
void main(){vec3 c=vec3(0.);
 if(uRoom>0.){vec2 q=uCropR.xy+u*uCropR.zw;q.x=1.-q.x;
  // the curtain breathes: only the strip where it hangs moves
  float cu=smoothstep(.515,.53,q.x)*smoothstep(.60,.575,q.x)*smoothstep(.80,.70,q.y)*smoothstep(.20,.30,q.y);q.x+=cu*uAir*(.0045*sin(uTime*.9+q.y*7.)+.003*sin(uTime*1.7-q.y*13.))*(1.2-q.y);
  vec3 r=vec3(0.);for(int k=0;k<10;k++)if(uW[k]>.001){vec3 l=layer(k,q)*uW[k];if(k==1)l=mix(vec3(dot(l,vec3(.5,.4,.1))),l,.72)*vec3(1.,1.04,1.10);r+=l;}c+=r*uRoom*vec3(1.045,1.,.955);}
 if(uRoom<1.){vec3 a=vec3(0.),b=vec3(0.);if(uPast<1.){vec2 q=uCropL.xy+u*uCropL.zw;q.x=1.-q.x;a=raw(texture(tLive,q).rgb);}if(uPast>0.){vec2 q=uCropP.xy+u*uCropP.zw;q.x=1.-q.x;b=raw(texture(tPast,q).rgb);}c+=mix(a,b,uPast)*uGain*(1.-uRoom);}
 o=vec4(c*uDim,1.);}`;
export const DOWN = `in vec2 u;out vec4 o;uniform sampler2D t;uniform vec2 px;void main(){vec3 c=texture(t,u).rgb*4.;for(int i=0;i<4;i++){vec2 d=vec2((i&1)*2-1,(i>>1)*2-1);c+=texture(t,u+d*px).rgb*2.;c+=texture(t,u+vec2(i<2?float(i*2-1)*2.:0.,i<2?0.:float(i*2-5)*2.)*px).rgb;}o=vec4(c/16.,1.);}`;
export const UP = `in vec2 u;out vec4 o;uniform sampler2D t,t2;uniform vec2 px;uniform float k;void main(){vec3 c=vec3(0.);for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)c+=texture(t2,u+vec2(i,j)*px).rgb*(i==0?2.:1.)*(j==0?2.:1.)/16.;o=vec4(mix(texture(t,u).rgb,c,k),1.);}`;
// The state of the glass. r: how much steam has settled, g: the film a hand leaves, b: how recently it was wiped.
export const GLASS = `${NOISE}
in vec2 u;out vec4 o;uniform sampler2D t;uniform vec2 uMM;uniform float dt,uSteam,uDry,uTime,uReset;uniform sampler2D tTouch;uniform vec4 uH[2],uH2[2];uniform vec4 uWarm;uniform float uCreep;
void main(){vec4 s=texture(t,u);vec2 p=u*uMM;float n=fb(p*.021+vec2(0.,-uTime*.03)),n2=fb(p*.11);
 // warm air rises: the top closes first, and cold patches of glass before warm ones
 float place=.35+1.3*smoothstep(.25,.75,n)+.5*(u.y-.5)+.35*(n2-.5);s.r+=uSteam*dt*max(place,.1)*(1.04-s.r)*(1.-.5*s.b);{vec2 e=vec2(2.6)/uMM;float nb=.25*(texture(t,u+vec2(e.x,0.)).r+texture(t,u-vec2(e.x,0.)).r+texture(t,u+vec2(0.,e.y)).r+texture(t,u-vec2(0.,e.y)).r);s.r+=max(nb-s.r,0.)*dt*(.030*uCreep+uSteam*2.2)*(1.-uDry*4.)*step(uDry,.02);}s.r-=uDry*dt*(.25+1.5*smoothstep(.75,.2,n))*(.35+.65*s.r+.2);s.r=clamp(s.r,0.,1.);
 if(uWarm.w>0.){float k=smoothstep(1.,.45,length((p-uWarm.xy)/vec2(uWarm.z,uWarm.z*1.12))+(n-.5)*.7+(n2-.5)*.25);s.r-=uWarm.w*dt*k*(.4+s.r);s.r=max(s.r,0.);}s.g*=exp(-dt*(.022+.25*uDry));s.b*=exp(-dt*.22);
 // hands. The touch map says how far inside the outline of each hand, on its way since the last picture, this point lies (mm)
 float held=0.;{vec4 tc=texture(tTouch,u);for(int i=0;i<2;i++){float inside=i==0?tc.r:tc.g;if(uH2[i].z<.5||inside<-7.5)continue;vec2 nr=uH[i].zw,fw=vec2(nr.y,-nr.x),q=p-uH[i].xy;float r=uH2[i].x,x=dot(q,nr)/r,way=uH2[i].y+dot(q,fw);
  float firm=i==0?tc.b:tc.a,light=uH2[i].w;float rag=(fb(p*.42)-.5)*2.0+(fb(p*.11+11.)-.5)*3.2;float brush=mix(.45,3.0,smoothstep(.35,.72,fb(p*.06+31.)));float in_=smoothstep(-1.2*brush,1.0*brush,inside+rag);if(in_<=0.)continue;
  // how much steam lay here when the hand came: a second pass finds less and leaves less, but never nothing
  s.a=max(s.a,s.r);float load=.46+.54*smoothstep(.12,.75,s.a);
  // Skin is not a squeegee. What it leaves runs with the hand: broad soft bands where it lay lightly, and threads of water that waver, swell, thin out and break
  float wob=(ns(vec2(way*.012,x*1.3))-.5)*.34+(ns(vec2(way*.040,x*3.+9.))-.5)*.11,y=x+wob;float pr=clamp(firm*(.62+.76*ns(vec2(way*.011,x*1.9+3.)))-light*.35,0.,1.);
  float band=smoothstep(.42,.88,ns(vec2(y*2.6+3.,way*.006)))*.6+smoothstep(.50,.92,ns(vec2(y*7.5+40.,way*.010)))*.5;float t1=pow(ns(vec2(y*12.,way*.014)),2.4)*smoothstep(.36,.74,ns(vec2(way*.026,y*4.))),t2=pow(ns(vec2(y*29.+7.,way*.024)),3.)*smoothstep(.44,.78,ns(vec2(way*.050,y*7.+4.)));t1*=1.-.55*light;t2*=1.-.85*light;
  float miss=smoothstep(.50,.80,fb(vec2(way*.009,y*1.9+17.)))*(1.-.8*pr);float ln=band*(1.-.45*pr)*.86+t1*.62+t2*.34;float left=clamp((.045+.56*ln*(1.1-.4*pr)+.40*miss)*load,.03,.46),film=clamp((.10+.80*ln+.30*miss)*load,0.,.85);
  {float k=in_*smoothstep(-1.,6.5,inside+rag);s.r=mix(min(s.r,mix(s.a,left,in_)),left,k);s.g=mix(mix(s.g,max(s.g,film),in_),film,k);}s.b=max(s.b,in_);held=max(held,in_);}}
 s.a*=held>0.?1.:exp(-dt*2.5);
 if(uReset>=0.)s=vec4(uReset,0.,0.,0.);o=s;}`;
// One part of a hand (a stretch of finger, a spoke of the palm), swept from where it was to where it is.
export const TOUCH_V = `#version 300 es
layout(location=0) in vec4 a;layout(location=1) in vec4 b;layout(location=2) in vec4 c;uniform vec2 uMM;out vec2 p;flat out vec4 A;flat out vec4 B;flat out vec4 C;void main(){vec2 k=vec2(gl_VertexID&1,gl_VertexID>>1);float r=max(c.x,c.y)+8.;vec2 lo=min(min(a.xy,a.zw),min(b.xy,b.zw))-r,hi=max(max(a.xy,a.zw),max(b.xy,b.zw))+r;p=mix(lo,hi,k);A=a;B=b;C=c;gl_Position=vec4(p/uMM*2.-1.,0.,1.);}`;
export const TOUCH_F = `in vec2 p;flat in vec4 A;flat in vec4 B;flat in vec4 C;out vec4 o;
// distance to a stretch whose width changes from one end to the other
float cone(vec2 a,vec2 b){vec2 d=b-a,q=p-a;float l=clamp(dot(q,d)/max(dot(d,d),1e-5),0.,1.);return mix(C.x,C.y,l)-length(q-d*l);}
float side(vec2 a,vec2 b){return (b.x-a.x)*(p.y-a.y)-(b.y-a.y)*(p.x-a.x);}
float edge(vec2 a,vec2 b,float r){vec2 d=b-a,q=p-a;return r-length(q-d*clamp(dot(q,d)/max(dot(d,d),1e-5),0.,1.));}
bool in3(vec2 a,vec2 b,vec2 c){float x=side(a,b),y=side(b,c),z=side(c,a);return(x>0.&&y>0.&&z>0.)||(x<0.&&y<0.&&z<0.);}
void main(){float v=max(max(cone(A.xy,A.zw),cone(B.zw,B.xy)),max(edge(A.xy,B.zw,C.x),edge(A.zw,B.xy,C.y)));if(in3(A.xy,A.zw,B.xy)||in3(A.xy,B.xy,B.zw)||in3(A.xy,A.zw,B.zw)||in3(A.zw,B.xy,B.zw))v=max(v,min(C.x,C.y));float f=C.w*smoothstep(-2.,2.5,v);o=C.z<.5?vec4(v,-60.,f,0.):vec4(-60.,v,0.,f);}`;
// Water that runs clears a path through the steam.
export const TRACK_V = `#version 300 es
layout(location=0) in vec4 a;layout(location=1) in vec4 b;uniform vec2 uMM;out vec2 p;flat out vec4 s;flat out float r;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;vec2 d=a.zw-a.xy;float L=length(d);vec2 t=L>1e-4?d/L:vec2(0.,-1.),n=vec2(-t.y,t.x);r=b.x;float w=r*1.5+.6;p=mix(a.xy,a.zw,c.y*.5+.5)+n*c.x*w+t*c.y*w;s=a;gl_Position=vec4(p/uMM*2.-1.,0.,1.);}`;
// written with a minimum, so that a path crossed often is not cut any harder
export const TRACK_F = `${NOISE}
in vec2 p;flat in vec4 s;flat in float r;out vec4 o;void main(){vec2 d=s.zw-s.xy,q=p-s.xy;float l=clamp(dot(q,d)/max(dot(d,d),1e-6),0.,1.);float R=r*(.62+.34*ns(vec2(p.x*.05,p.y*.16)));float e=length(q-d*l)+(ns(p*2.3)-.5)*.42;float k=smoothstep(R+.40,R-.45,e);o=vec4(1.-k*(.56+.34*ns(vec2(p.x*.5,p.y*.16))),1.,1.,1.);}`;
// Drops: a lens each. rg: slope of the surface, b: thickness, a: covered or not.
export const DROP_V = `#version 300 es
layout(location=0) in vec4 a;layout(location=1) in vec4 b;uniform vec2 uMM;out vec2 q;flat out vec4 s;void main(){vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;q=c*1.25;s=b;float r=a.z;vec2 p=a.xy+vec2(c.x,c.y*(1.+a.w*.55)+a.w*.28)*r*1.25;gl_Position=vec4(p/uMM*2.-1.,0.,1.);}`;
export const DROP_F = `in vec2 q;flat in vec4 s;out vec4 o;uniform float uPx;void main(){vec2 p=q;float run=s.y;
 p.x*=1.+run*.42*smoothstep(-.35,1.05,p.y);float an=atan(p.y,p.x);float w=1.+s.w*(.085*sin(an*2.+s.x*40.)+.060*sin(an*3.+s.x*91.)+.035*sin(an*5.+s.x*17.));float d=length(p)/w;float aa=1.6/max(s.z*uPx,1.);if(d>1.+aa)discard;
 float c=smoothstep(1.+aa*.5,1.-aa,d);d=min(d,.995);vec2 n=p/max(length(p),1e-3)*d;n.y-=.10*s.z*(1.-d*d)*.5;float h=pow(1.-d*d,.62);o=vec4(n*c,h*c,c);}`;
// The finest droplets, made once: which droplet lies here (rg: position inside it), when in the life of the steam it is born (b), its size (a).
export const GRAIN = `${NOISE}
in vec2 u;out vec4 o;uniform float uN;void main(){float bd=9.;vec4 best=vec4(0.);for(int l=0;l<4;l++){float N=floor(uN*(l==0?.42:l==1?.68:l==2?1.:1.6));vec2 g=u*N,i=floor(g);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 c=i+vec2(x,y),m=mod(c,N);vec2 r=h2(m+float(l)*37.);float z=h1(m+float(l)*91.+5.);if(l==0&&z<.45)continue;float R=.27+.27*z*z;vec2 q=(g-c-.5-(r-.5)*.9)/R;float an=atan(q.y,q.x);float d=length(q)/(1.+.12*sin(an*2.+z*50.)+.07*sin(an*3.+z*90.));if(d<1.&&bd>1.){bd=d;float k=smoothstep(1.,.86,d);best=vec4(q*k,k*sqrt(1.-d*d),k);}}}o=best;}`;
export const LOOK = `${NOISE}
in vec2 u;out vec4 o;uniform sampler2D tS,tNow,tB1,tB2,tB3,tG,tW,tN;uniform vec2 uMM;uniform float uTime,uFocus,uExp,uAsp,uGrainK,uMmPx;
vec3 S(vec2 q,float l){return textureLod(tS,q,l).rgb;}
// a drop shows the whole room upside down, darker towards its rim
float lensNow=1.;
vec3 lens(vec2 n,float l){float d=dot(n,n);vec2 r=.5+(u-.5)*.55-n*vec2(.42,.47)*(.62+.42*d);return mix(textureLod(tS,r,l).rgb,textureLod(tNow,r,l).rgb,lensNow)*(1.02-.50*smoothstep(.50,1.05,d));}
void main(){vec2 p=u*uMM;vec4 g=texture(tG,u);float fog=g.r;vec2 e=vec2(.8)/uMM;float fx=texture(tG,u+vec2(e.x,0.)).g-texture(tG,u-vec2(e.x,0.)).g,fy=texture(tG,u+vec2(0.,e.y)).g-texture(tG,u-vec2(0.,e.y)).g;
 vec3 b1=texture(tB1,u).rgb,b2=texture(tB2,u).rgb,b3=texture(tB3,u).rgb;
 // what a hand leaves is not clean glass but a thin film of water: it bends the picture a little, unevenly, along the stroke, and it carries a trace of the light of the steam
 float wet=smoothstep(.02,.35,g.b)*(1.-fog);float film=g.g*(1.-fog);vec2 e3=vec2(3.2)/uMM;float hz=.25*(texture(tG,u+vec2(e3.x,0.)).r+texture(tG,u-vec2(e3.x,0.)).r+texture(tG,u+vec2(0.,e3.y)).r+texture(tG,u-vec2(0.,e3.y)).r);
 float wv=fb(p*.045+3.)-.5,wv2=ns(p*.16)-.5;vec2 bend=vec2(fx,fy)*.0030+wet*(vec2(wv,wv2)*.0042+vec2(wv2,wv)*.0016);float soft=(1.-uFocus)*2.4+film*1.6+wet*(.55+.9*wv);vec3 m=S(u+bend,max(soft,0.));m=mix(m,b1,.03+.34*film*film+.10*wet*smoothstep(.45,.75,fb(p*.030)));
 {float haze=.045+.075*smoothstep(.35,.75,fb(p*.019+5.))+.42*hz*(1.-fog);m=mix(m,b1*.25+b2*.45+b3*.42,haze);}
 // where the film is thick its flank turns towards the light and shines a little, unevenly; its far side is darker
 {float gl=dot(vec2(fx,fy),vec2(.55,-.83))*(1.-fog);float un=smoothstep(.30,.75,ns(p*vec2(.09,.13)+5.));m+=(b2*.35+b3*.65)*clamp(gl,0.,.35)*.62*un*un;m*=1.-.20*clamp(-gl,0.,.5);}
 // every drop is seen twice: on the glass, and in the silver five millimetres behind it
 vec2 u2=.5+(u-.5)*1.006+vec2(0.,.0022);vec4 w2=textureLod(tW,u2,2.2+uFocus);{vec2 n=w2.rg/max(w2.a,.02);m=mix(m,m*.72,w2.a*.55);}
 // steam scatters what light there is and hands it back in all directions: it is brighter than the dark things behind it
 float l1=max(0.,log2(uMmPx*1024./62.))+uFocus*.7,l2=max(0.,log2(uMmPx*1024./37.))+uFocus*.7;vec4 f=textureLod(tN,p/62.,l1),f2=textureLod(tN,p.yx/37.+.37,l2);
 float part=4.*fog*(1.-fog);float body=max(f.a,f2.a*.8);float hand=smoothstep(.04,.30,max(g.b,g.g))*smoothstep(.62,.30,fog);fog=clamp(fog+(body-.62)*part*mix(1.15,.26,hand),0.,1.);
 float veil=1.-exp(-fog*fog*4.2-fog*.55);lensNow=smoothstep(.15,.75,veil);float air=dot(b3,vec3(.33));vec3 milk=b1*.20+b2*.42+b3*.42;milk=mix(milk,vec3(dot(milk,vec3(.3,.55,.15)))*vec3(.985,1.,1.015),.16)+air*.10;
 float cloud=fb(p*.030+9.),mott=fb(p*.42);milk*=.93+.10*cloud+.075*(mott-.5)*2.*fog;
 m=mix(m,milk,veil*.955);
 {float k=smoothstep(.04,.6,fog)*(1.-.75*hand);float ripe=.35+.65*smoothstep(.30,.68,fb(p*.017+21.));vec2 n=mix(f2.rg,f.rg,step(.5,f.a));float c=max(f.a*ripe,f2.a*.75);
  // each one is a lens: the bright top of the room lies in its lower half, and its rim is dark
  vec3 l=mix(lens(n,7.2),milk,.45);float up=dot(n,vec2(.18,-.98));l*=1.+.42*up;l+=milk*.55*smoothstep(.93,.995,max(f.b*ripe,f2.b*.9))*smoothstep(-.2,.3,-up);m=mix(m,l,k*c*(.20+.26*ripe));m*=1.-.13*k*(1.-c)*ripe;}
 {float k=smoothstep(.30,.75,g.g)*(1.-veil);if(k>.01){vec4 q=textureLod(tN,p/27.+.13,max(0.,log2(uMmPx*1024./27.))+uFocus*.6);float c=q.a*k;vec3 l=lens(q.rg/max(q.a,.05),5.2);m=mix(m,l,c*.55);m+=b3*.16*c*smoothstep(.75,.98,q.b);}}
 // water that a hand pushed gathers where clear glass ends and steam begins below it: one smooth bead, thick in places, gone in others
 {vec2 q=vec2(0.,1.5)/uMM,qx=vec2(1.5,0.)/uMM;float dn=.34*texture(tG,u-q).r+.33*texture(tG,u-q*1.5+qx*.7).r+.33*texture(tG,u-q*1.5-qx*.7).r,up=.34*texture(tG,u+q).r+.33*texture(tG,u+q*1.5+qx*.7).r+.33*texture(tG,u+q*1.5-qx*.7).r;
  float fresh=smoothstep(.05,.45,texture(tG,u+q*1.6).b),lie=smoothstep(.50,.80,.62*ns(vec2(p.x*.075,p.y*.05+4.))+.55*ns(vec2(p.x*.34,p.y*.30+9.)));float t=smoothstep(.22,.62,dn-up)*fresh*lie;
  if(t>.004){float n=clamp((g.r-.5*(dn+up))*2.6,-1.,1.);vec3 c=mix(S(u+vec2(0.,n*.012),1.8+uFocus),textureLod(tNow,vec2(u.x,.5+n*.28),4.5).rgb,.38);c*=1.-.22*smoothstep(-.1,-.9,n);c+=(b2*.10+b3*.10)*smoothstep(.2,.9,n);c+=b3*.45*exp(-pow((n+.30)/.18,2.))*smoothstep(.70,.86,ns(p*vec2(.55,.4)+2.));m=mix(m,c,t*.55);}}
 vec4 w=textureLod(tW,u,uFocus*1.35);if(w.a>.004){vec2 n=w.rg/max(w.a,.02);float d=length(n);vec3 c=mix(lens(n,6.0+uFocus*.5),b2,.30);
  c=mix(c,b1,.16);c+=(b2*.16+b3*.16)*smoothstep(-.25,-.80,n.y)*smoothstep(1.02,.72,d);vec2 h=n-vec2(-.30,.52);float gl=exp(-dot(h*vec2(1.,1.3),h)*150.);c+=(b3*1.0+b2*.5)*gl;m=mix(m,c,min(w.a,1.)*.97);}
 {float du=smoothstep(.945,.975,ns(p*2.1+5.))*ns(p*.05);m+=b3*.06*du*(1.-veil);}
 m*=uExp;vec2 v=(u-.5)*vec2(min(uAsp,1.7)/1.7,1.);m*=1.-.30*smoothstep(.14,.62,dot(v,v)*1.5);
 // a print-like curve: soft shoulder, a little lift in the shadows
 m=max(m,0.);vec3 c=m*(m*2.51+.03)/(m*(m*2.43+.59)+.14);c=pow(clamp(c,0.,1.),vec3(1./2.2));float l=dot(c,vec3(.3,.59,.11));
 float t=floor(uTime*24.);vec2 gp=gl_FragCoord.xy*uGrainK;float a=ns(gp*.72+t*vec2(17.3,9.1))+ns(gp*1.31+t*vec2(5.7,23.9))-1.;c+=a*(.030*(1.-l)*smoothstep(0.,.12,l)+.005);c+=(h1(gl_FragCoord.xy+t)-.5)/255.;o=vec4(c,1.);}`;
