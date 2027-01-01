// Everything the glass is drawn with. Lengths on the glass are millimetres, light is linear.

const NOISE = `
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f*=f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){return .5*noise(p)+.27*noise(p*2.1+7.)+.15*noise(p*4.3+3.)+.08*noise(p*8.7+1.);}`;

// The ride is stored with its two halves above each other, as light to the power 1/2.4, 3 being white.
export const UNPACK = `
uniform sampler2D ride;uniform float half_;in vec2 u;out vec4 o;
void main(){vec2 p=vec2(u.x,clamp(1.-u.y,.002,.998));p.y=(p.y+half_)*.5;o=vec4(pow(texture(ride,p).rgb,vec3(2.4))*3.,1.);}`;

// ---- the height of the water, drawn as the cube of it, so that what touches flows together when added up
const PLACE = `uniform vec4 view;vec4 place(vec2 p){vec2 q=(p-view.xy)*view.zw-1.;return vec4(q.x,-q.y,0.,1.);}
const vec2 C[4]=vec2[4](vec2(-1,-1),vec2(1,-1),vec2(-1,1),vec2(1,1));`;
export const BEAD_V = `${PLACE}layout(location=0)in vec2 at;layout(location=1)in vec2 rk;out vec2 q;flat out vec2 rs;
void main(){vec2 c=C[gl_VertexID]*1.45;q=c;rs=rk;gl_Position=rk.x>0.?place(at+c*rk.x):vec4(2.,2.,2.,1.);}`;
export const BEAD_F = `in vec2 q;flat in vec2 rs;out vec4 o;
void main(){float a=atan(q.y,q.x),k=rs.y*6.2832,w=(.04+.17*fract(rs.y*17.3))*smoothstep(.06,.5,rs.x),l=length(q);float c2=w*cos(2.*a+k),c3=w*.8*cos(3.*a+k*5.),c5=w*.3*cos(5.*a+k*11.);
float d=l/(1.+c2+c3+c5);if(d>=1.)discard;d=l/(1.+c2+c3*d+c5*d*d*d);if(d>=1.)discard;float h=rs.x*(.38+.20*fract(rs.y*7.7))*(1.-d*d)*(1.+.28*q.y)*1.06;h*=4.;o=vec4(h*h*h,0.,0.,1.);}`;
export const DROP_V = `${PLACE}layout(location=0)in vec4 a;layout(location=1)in vec4 b;layout(location=2)in vec4 r0;layout(location=3)in vec4 r1;layout(location=4)in vec4 r2;layout(location=5)in vec4 r3;
out vec2 q;flat out vec4 R[4];flat out vec4 A,B;
void main(){q=C[gl_VertexID]*a.w*1.08;R[0]=r0;R[1]=r1;R[2]=r2;R[3]=r3;A=a;B=b;gl_Position=place(a.xy+q);}`;
// Under surface tension alone a drop that is not quite round has the height of a round one plus its harmonics, the nth fading inwards as r^n.
export const DROP_F = `in vec2 q;flat in vec4 R[4];flat in vec4 A,B;out vec4 o;
void main(){float l=length(q);vec2 z=l>1e-5?q/l:vec2(1.,0.),c=z;float e0=0.,t[7];
for(int n=0;n<7;n++){int i=1+n*2,j=i+1;t[n]=c.x*R[i>>2][i&3]+c.y*R[j>>2][j&3];e0+=t[n];c=vec2(c.x*z.x-c.y*z.y,c.x*z.y+c.y*z.x);}
float d=l/max(R[0].x+e0,.1);if(d>=1.)discard;float e=R[0].x+t[0]+t[1],w=d;for(int n=2;n<7;n++){e+=t[n]*w;w*=d;}d=l/max(e,.1);if(d>=1.)discard;
float s=dot(q,B.xy)/A.w;              // it hangs: fuller towards where it is pulled
float h=A.z*(1.-d*d)*(1.+.14*(1.-d*d))*(1.+B.z*s);h=max(h,0.)*4.;o=vec4(h*h*h,0.,0.,1.);}`;
export const THREAD_V = `${PLACE}layout(location=0)in vec4 a;layout(location=1)in vec4 b;out vec2 q;flat out vec4 S;out float w;
void main(){vec2 d=b.xy-a.xy;float l=max(length(d),1e-4);d/=l;vec2 n=vec2(-d.y,d.x);float m=max(a.z,b.z)*.5;vec2 c=C[gl_VertexID];q=vec2(c.x>0.?l+m:-m,c.y*m);S=vec4(l,a.z*.5,b.z*.5,0.);w=0.;gl_Position=place(a.xy+d*q.x+n*q.y);}`;
export const THREAD_F = `in vec2 q;flat in vec4 S;out vec4 o;
void main(){float t=clamp(q.x/S.x,0.,1.),r=mix(S.y,S.z,t);float d=length(vec2(q.x-t*S.x,q.y))/r;if(d>=1.)discard;float h=r*.40*(1.-d*d)*4.;o=vec4(0.,h*h*h,0.,1.);}`;

// ---- what the eye gets
export const GLASS = `
uniform sampler2D field,soft,sharp,mist,mean;uniform vec4 view;uniform vec2 px,size,eye,turn;uniform float dist,time,bend,focus,expose,shade,fog,grime,lampx,speed;uniform vec4 mark[2];uniform vec3 frame;uniform float zoom;
in vec2 u;out vec4 o;${NOISE}
#define F (vec2(.84375,1.5)*zoom)
const float N=1.333;
float height(vec2 p){vec2 h=texture(field,p).rg;return pow(max(h.x+h.y,0.),1./3.)*.25;}
// the street in any direction, also where the picture ends
vec3 street(vec2 d,float lod,float crisp){
  vec2 p=.5+d*F,c=clamp(p,vec2(.012),vec2(.988)),e=abs(p-c);float out_=max(e.x*.9,e.y*1.3);
  vec2 m=abs(mod(p+1.,2.)-1.);m.y=c.y;                         // to the sides it goes on much the same
  vec3 a=mix(textureLod(soft,vec2(m.x,1.-m.y),max(lod-1.,0.)).rgb,textureLod(sharp,vec2(m.x,1.-m.y),lod).rgb,crisp);
  vec3 sky=vec3(.040,.074,.150)*(1.15-.25*clamp(-d.y,0.,1.5)),road=vec3(.006,.009,.016)+.20*textureLod(soft,vec2(m.x,.30),5.).rgb;
  vec3 far=d.y<0.?sky:road;a=mix(a,far,smoothstep(.0,.42,e.y)*(d.y<0.?.94:.97));a*=1.-.35*smoothstep(.1,1.2,e.x);
  // the lamps over the road, above what the camera sees
  for(int i=0;i<2;i++){float x=(float(i)*1.5-lampx)*1.1;vec2 q=(d-vec2(x,-.66-.1*float(i)))*vec2(1.,1.5);float r=.035+.02*lod;a+=vec3(3.,1.9,.95)*6.*(.0012/(r*r))*exp(-dot(q,q)/(r*r));}
  return a*shade;}
void main(){
  vec2 s=vec2(u.x,1.-u.y),g=view.xy+s*2./view.zw;vec2 d=(g-eye)/dist+turn;
  vec2 bg=d*F+.5;float wl=0.;
  // the lower seal and the rear edge of the window
  vec2 c=vec2(frame.x-g.x,frame.y-g.y);float R=22.;float in_=(c.x<R&&c.y<R)?R-length(R-c):min(c.x,c.y);
  // water
  vec2 t=px;float h=height(u);
  float a=height(u+t*vec2(-1,-1)),b=height(u+t*vec2(0,-1)),e=height(u+t*vec2(1,-1)),f=height(u+t*vec2(-1,0)),i=height(u+t*vec2(1,0)),j=height(u+t*vec2(-1,1)),k=height(u+t*vec2(0,1)),l=height(u+t*vec2(1,1));
  vec2 mm=2./view.zw*t;vec2 G=vec2((e+2.*i+l)-(a+2.*f+j),-((j+2.*k+l)-(a+2.*b+e)))/(8.*mm);
  // a line of water always stands on the seal
  float pool=(.34+.5*noise(vec2(g.x*.23,time*.05))+.25*noise(vec2(g.x*.9,4.)));float y=in_/pool;if(y<1.6&&in_>0.){float q=exp(-y*2.2)*pool*.75;h=max(h,q*step(.02,q));if(q>.05)G+=normalize(vec2(c.x<c.y?1.:0.,c.x<c.y?0.:1.))*q*2.2*.5;}
  float bendy=abs(a+b+e+f+i+j+k+l-8.*h)/(3.*mm.x*mm.y);
  vec3 dry=street(d,focus>1.?1.+(focus-1.)*1.3:0.,clamp(1.-focus,0.,1.)),col=dry;
  float cover=(4.*min(h,.03)+2.*(min(b,.03)+min(f,.03)+min(i,.03)+min(k,.03))+min(a,.03)+min(e,.03)+min(j,.03)+min(l,.03))/.48;cover=max(smoothstep(.06,.92,cover),step(.0001,h)*smoothstep(1.6,.9,y)*step(0.,in_)*smoothstep(.02,.07,h));
  // the glass is not clean
  float dirt=fbm(g*.33)*.6+.6*pow(fbm(g*1.7+9.),2.);float streak=noise(vec2(g.x*1.3+noise(g*.2)*2.,g.y*.045));float speck=smoothstep(.80,.96,noise(g*5.3))*noise(g*.9);
  vec3 wide=textureLod(soft,vec2(bg.x,1.-bg.y),4.).rgb*shade,near_=textureLod(soft,vec2(bg.x,1.-bg.y),2.5).rgb*shade;
  float veil=grime*(.020+.055*dirt*streak+.10*speck);col=col*(1.-veil*1.3)+(wide*.8+near_*.7)*veil;
  
  if(cover>0.){
    vec3 n=normalize(vec3(-G*bend,1.)),v=normalize(vec3(d/N,1.));float ci=dot(n,v);vec3 r=refract(v,-n,N);vec3 w;
    if(dot(r,r)<.5){vec3 q=reflect(v,-n);w=vec3(.004,.006,.010)*shade+.10*textureLod(soft,vec2(.5+.2*q.x,.5),6.).rgb*shade;}
    else{vec2 q=r.xy/max(r.z,.12);vec2 fx=dFdx(q),fy=dFdy(q);float foot=max(length(fx*F*vec2(960,540)),length(fy*F*vec2(960,540)));float lod=clamp(log2(max(foot,1e-3))-.35,0.,7.);
      float crisp=smoothstep(.05,.30,bendy*.5);w=street(q,lod,crisp);float co=max(-dot(r,-n),0.);float fr=.02+.98*pow(1.-co,5.);w*=1.-fr;w+=fr*vec3(.010,.015,.026)*shade;}
    w*=.97;col=mix(col,w,cover);}
  // breath and cold on the inside, in front of the water
  float ed=min(in_,g.x-view.x+1./view.z+6.);float M=fog*(smoothstep(13.,0.,in_+5.*fbm(g*.16)-1.)*.55+.05*fbm(g*.07+2.));vec4 ms=texture(mist,vec2(g.x/size.x+.5,g.y/size.y));M=clamp(M*(1.-ms.g)+ms.r*(.80+.25*fbm(g*.22)),0.,.94);
  if(M>.002){float fine=.88+.24*noise(g*9.);vec3 m=(textureLod(soft,vec2(bg.x,1.-bg.y),3.6).rgb*.58+textureLod(soft,vec2(bg.x,1.-bg.y),5.6).rgb*.42)*shade*fine*.92+vec3(.0035,.0045,.006)+ms.r*fine*vec3(.030,.038,.052)*(.35+.65*shade);col=mix(col,m,M);}
  // the faintest trace of the inside of the car on the glass
  vec2 ir=s-vec2(.68,.42)+eye*.004;float seat=smoothstep(.30,.0,length(ir*vec2(1.1,1.)))*.6+smoothstep(.02,.0,abs(ir.y+.28+.1*ir.x))*.35*smoothstep(.5,.1,abs(ir.x));col+=vec3(.0024,.0021,.0019)*seat;
  // which one is yours
  for(int m=0;m<2;m++){vec2 q=g-mark[m].xy;float r=mark[m].z,z=length(q);vec3 tint=m==0?vec3(1.,.93,.80):vec3(.72,.86,1.);float ring=exp(-pow((z-r*1.35)/(.42*r),2.));col+=mark[m].w*tint*(ring*.042+.045*exp(-z*z/(r*r*1.4)))+col*mark[m].w*.9*exp(-z*z/(r*r*1.3));}
  // the rubber, and the door under it
  if(in_<.9){float w=-in_;vec3 glow=(textureLod(soft,vec2(bg.x,.62),5.).rgb*.55+textureLod(soft,vec2(bg.x,.25),4.).rgb*.45)*shade;float gr=noise(g*vec2(7.,16.))*.5+noise(g*23.)*.5;
    float lip=exp(-pow((w-1.5)/.9,2.)),lip2=exp(-pow((w-5.2)/.55,2.)),groove=smoothstep(3.1,3.9,w)*(1.-smoothstep(4.1,5.,w));
    vec3 rub=vec3(.0042,.0046,.0055)*(.8+.4*gr)+glow*(.050*lip*(.75+.5*gr)+.022*lip2)+vec3(.02,.03,.05)*shade*.10*lip;rub*=1.-.75*groove;
    float cloth=.5+.5*noise(g*vec2(2.6,3.1))*noise(g*9.);vec3 door=(vec3(.0030,.0031,.0036)+glow*.012*smoothstep(26.,5.,w))*cloth;
    rub=mix(rub,door,smoothstep(5.6,6.6,w));float wet=smoothstep(.2,.8,w)*(1.-smoothstep(1.0,2.0,w))*pow(noise(vec2(g.x*.31,2.))*(.4+.6*noise(vec2(g.x*1.7,w*1.3))),2.);rub+=glow*wet*.16;
    col=mix(col,rub,smoothstep(-.55,.45,w));col*=1.-.55*smoothstep(-.9,0.,w)*(1.-smoothstep(0.,.9,w));}
  o=vec4(max(col,0.)*expose,1.);}`;

export const DOWN = `uniform sampler2D a;uniform vec2 px;uniform float first;in vec2 u;out vec4 o;
vec3 s(vec2 p){vec3 c=texture(a,u+p*px).rgb;return first>.5?c/(1.+max(c.r,max(c.g,c.b))*.12):c;}
void main(){vec3 c=s(vec2(0))*.25+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625;o=vec4(c,1.);}`;
export const UP = `uniform sampler2D a,b;uniform vec2 px;uniform float k;in vec2 u;out vec4 o;
void main(){vec3 c=texture(a,u).rgb*.25;for(int i=0;i<4;i++){float t=float(i)*1.5708+.785;vec2 q=vec2(cos(t),sin(t))*px;c+=texture(a,u+q*1.4).rgb*.125+texture(a,u+vec2(q.x-q.y,q.x+q.y)*.9).rgb*.0625;}o=vec4(c*k+texture(b,u).rgb,1.);}`;
// how bright it has been lately
export const METER = `uniform sampler2D a,b;uniform float k;in vec2 u;out vec4 o;void main(){vec3 c=vec3(0);for(int i=0;i<16;i++)c+=min(textureLod(a,vec2(float(i&3)+.5,float(i>>2)+.5)/4.,3.).rgb,vec3(1.2));c/=16.;o=vec4(mix(texture(b,vec2(.5)).rgb,c,k),1.);}`;

export const DEVELOP = `
uniform sampler2D a,bloom,mean;uniform vec2 px;uniform float time,grain,glow,wide;in vec2 u;out vec4 o;${NOISE}
vec3 film(vec3 x){x*=.66;float m=max(x.r,max(x.g,x.b));vec3 h=x/(1.+max(m-.42,0.)*1.05);return clamp((h*(2.35*h+.05))/(h*(2.05*h+.62)+.16),0.,1.);}
void main(){vec2 c=u-.5;c.x*=wide;float r2=dot(c,c);vec2 q=(u-.5)*r2*.0018;
  vec3 x=vec3(texture(a,u-q).r,texture(a,u).g,texture(a,u+q).b);vec3 b=texture(bloom,u).rgb;
  vec3 m=texture(mean,vec2(.5)).rgb;float L=dot(m,vec3(.25,.6,.15));float ex=clamp(pow(.075/max(L,.004),.34),.72,1.45);
  vec3 wb=mix(vec3(1),vec3(L)/max(m,1e-4),.10);x=mix(x,b,glow)*ex*wb;x*=1.-.30*smoothstep(.15,1.05,r2);
  x=film(x);x=pow(x,vec3(1./2.2));
  // a small sensor in the dark: noise in the shadows, a little of it coloured
  vec2 p=gl_FragCoord.xy;float t=mod(time*61.,97.);vec3 n=vec3(hash(p+t*7.3),hash(p+t*3.1+50.),hash(p+t*5.7+90.))+vec3(hash(floor(p*.5)+t*2.3),hash(floor(p*.5)+t*4.9+20.),hash(floor(p*.5)+t*6.1+70.))-1.;float y=dot(n,vec3(.33));n=mix(vec3(y),n,.35);
  x+=n*grain*(.030-.018*dot(x,vec3(.33)));o=vec4(x,1.);}`;
