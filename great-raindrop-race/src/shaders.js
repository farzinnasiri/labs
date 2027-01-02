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
void main(){float a=atan(q.y,q.x),k=rs.y*6.2832,w=(.02+.10*fract(rs.y*17.3))*smoothstep(.06,.5,rs.x),l=length(q);float c2=w*cos(2.*a+k),c3=w*.8*cos(3.*a+k*5.),c5=w*.3*cos(5.*a+k*11.);
float d=l/(1.+c2+c3+c5);if(d>=1.)discard;d=l/(1.+c2+c3*d+c5*d*d*d);if(d>=1.)discard;float h=rs.x*(.38+.20*fract(rs.y*7.7))*(1.-d*d)*(1.+.28*q.y)*1.06;h*=4.;o=vec4(h*h*h,0.,0.,1.);}`;
// the liquid: every parcel a soft spot; where they add up to enough there is water. In G, a thinner spot for what it leaves behind
const ON = `uniform vec4 glass;vec4 on(vec2 p){vec2 q=(p-glass.xy)*glass.zw-1.;return vec4(q,0.,1.);}const vec2 C[4]=vec2[4](vec2(-1,-1),vec2(1,-1),vec2(-1,1),vec2(1,1));`;
export const SPOT_V = `${ON}layout(location=0)in vec4 a;out vec2 q;flat out float v;void main(){q=C[gl_VertexID];v=a.w;gl_Position=on(a.xy+q*a.z);}`;
export const SPOT_F = `in vec2 q;flat in float v;out vec4 o;void main(){float d=1.-dot(q,q);if(d<=0.)discard;o=vec4(1.,clamp((v-6.)/30.,0.,1.),max(v,0.)*.01,1.)*d*d*d;}`;
// what stays wet where water ran, all the way it came since the last picture, and the smear under a hand. Dries, and breaks up as it does
export const FILM = `uniform sampler2D a,spots,press_;uniform vec4 glass;uniform float dt,time;uniform vec4 pad[10];uniform vec2 padr[10];uniform float press;uniform vec2 way;in vec2 u;out vec4 o;${NOISE}
void main(){vec2 f=texture(a,u).rg;vec2 g=glass.xy+u*2./glass.zw;vec2 e_=1./vec2(textureSize(a,0));f.r=mix(f.r,.25*(texture(a,u+vec2(e_.x,0.)).r+texture(a,u-vec2(e_.x,0.)).r+texture(a,u+vec2(0.,e_.y)).r+texture(a,u-vec2(0.,e_.y)).r),.55);float s=0.,far=max(.4,48.*dt);for(int i=0;i<6;i++){float t=float(i)*far;vec2 p=u+vec2(0.,t*glass.w*.5);vec3 sp=texture(spots,p).rgb;if(sp.r<.28||(i>0&&sp.b*100.*dt<(t-.5*far)*sp.r))continue;vec2 pm=textureLod(press_,p,3.).rg;s=max(s,smoothstep(.45,1.15,texture(press_,p).r/(1.6*pm.r/max(pm.g,.04)+.08))*clamp(sp.g/sp.r,0.,1.));}f.r=max(f.r*exp(-dt*.5)-dt*(.45+.55*noise(g*vec2(.5,.35))),min(s,1.));f.r=max(f.r,0.);f.g*=exp(-dt*(.55+.5*noise(g*.7)));
if(press>0.){float d=9.;for(int i=0;i<10;i++){vec2 e=pad[i].zw-pad[i].xy,w=g-pad[i].xy;float t=clamp(dot(w,e)/dot(e,e),0.,1.);d=min(d,length(w-e*t)-mix(padr[i].x,padr[i].y,t));}
float in_=smoothstep(.3,-.5,d)*press;float l=length(way);vec2 c=l>1.?way/l:vec2(0.,1.);float k=dot(g,vec2(-c.y,c.x)),streak=smoothstep(.52,.86,noise(vec2(k*2.6,dot(g,c)*.05))*.6+.4*noise(vec2(k*6.5,dot(g,c)*.11+9.)));f.r*=1.-in_;f.g=mix(f.g,.25+.75*streak,in_*min(1.,l*.02+.1));}o=vec4(f,0.,1.);}`;
// the outline pulls itself smooth: blurred and cut again, which is how a tense edge moves
export const TENSE = `uniform sampler2D a;uniform vec2 way;uniform float first;in vec2 u;out vec4 o;void main(){float s=0.,n=0.;for(int i=-6;i<=6;i++){float w=exp(-float(i*i)/11.);float v=texture(a,u+way*float(i)).r;s+=w*(first>.5?smoothstep(.22,.345,v):v);n+=w;}o=vec4(s/n,0.,0.,1.);}`;
export const MASK = `uniform sampler2D a;in vec2 u;out vec4 o;void main(){o=vec4(smoothstep(.34,.56,texture(a,u).r),0.,0.,1.);}`;
// the surface of a body of water under its own tension: -curvature = pressure, and flat on top once it is wide enough for its weight to matter
export const RELAX = `uniform sampler2D a,mask;uniform vec2 px;uniform float d2,first;in vec2 u;out vec4 o;void main(){float m=texture(mask,u).r;if(m<=0.){o=vec4(0.);return;}float s=first>.5?0.:texture(a,u+vec2(px.x,0.)).r+texture(a,u-vec2(px.x,0.)).r+texture(a,u+vec2(0.,px.y)).r+texture(a,u-vec2(0.,px.y)).r;o=vec4((s+d2)/(4.+d2/9.)*m,m,0.,1.);}`;
// everything wet, as a height in mm, in the picture
export const SURFACE = `uniform sampler2D beads,spots,press_,film;uniform vec4 view,glass;uniform vec2 dim;uniform float time;in vec2 u;out vec4 o;${NOISE}
vec2 cubic(sampler2D t,vec2 p,float lod){vec2 dim=dim/exp2(lod);vec2 q=p*dim-.5,f=fract(q);q-=f;vec2 f2=f*f,f3=f2*f,w0=(1.-3.*f+3.*f2-f3)/6.,w1=(4.-6.*f2+3.*f3)/6.,w3=f3/6.,w2=1.-w0-w1-w3,g0=w0+w1,g1=w2+w3,h0=(q-.5+w1/g0)/dim,h1=(q+1.5+w3/g1)/dim;
return (textureLod(t,h0,lod).rg*g0.x+textureLod(t,vec2(h1.x,h0.y),lod).rg*g1.x)*g0.y+(textureLod(t,vec2(h0.x,h1.y),lod).rg*g0.x+textureLod(t,h1,lod).rg*g1.x)*g1.y;}
void main(){vec2 g=view.xy+vec2(u.x,1.-u.y)*2./view.zw,p=(g-glass.xy)*glass.zw*.5;vec2 s=cubic(spots,p,0.),f=cubic(film,p,0.);float h=0.;
if(s.x>.28){float q=max(cubic(press_,p,0.).r,0.);vec2 m=cubic(press_,p,3.);float top=1.6*m.r/max(m.g,.04)+.02;h=.60*q/sqrt(q+.34*top);h*=smoothstep(.30,.42,s.x);}
float ch=noise(g*vec2(.35,.42)+7.);float t=.24*smoothstep(.02+.42*ch*ch,1.1,f.r)*(1.-smoothstep(.28,.42,s.x));
float b=texture(beads,u).r;h=pow(h*h*h+t*t*t+b/64.,1./3.);o=vec4(h,f.g,f.r,1.);}`;

// ---- what the eye gets
export const GLASS = `
uniform sampler2D field,soft,sharp,hand;uniform vec4 hat,hturn;uniform float lift;uniform vec4 view;uniform vec2 px,size,eye,turn;uniform float dist,time,bend,focus,expose,shade,fog,grime,lampx,speed;uniform vec3 frame;uniform float zoom;
in vec2 u;out vec4 o;${NOISE}
#define F (vec2(.84375,1.5)*zoom)
const float N=1.333;
float height(vec2 p){return texture(field,p).r;}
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
// a palm against the window, lit by the street behind us and a little by the car
vec4 palm(vec2 g,float soft_){if(lift>=.999)return vec4(0.);vec2 q=g-hat.xy,p=hat.zw+vec2(dot(q,hturn.xy),dot(q,hturn.zw));if(p.x<0.||p.x>1.||p.y<0.)return vec4(0.);p.y=min(p.y,.995);vec4 c=textureLod(hand,p,lift*5.5+soft_);float a=c.a*(1.-smoothstep(.55,1.,lift));
vec3 k=pow(c.rgb/max(c.a,.02),vec3(2.2));vec2 b=(g-eye)/dist*F*.6+.5;vec3 around=textureLod(soft,vec2(clamp(b.x,.08,.92),.55),7.).rgb*shade;around/=1.+1.6*max(around.r,max(around.g,around.b));vec3 L=vec3(.120,.115,.118)+around*1.05;return vec4(k*L*(1.15-.6*lift),a);}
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
  float smear=texture(field,u).g;col=mix(col,near_*.96+wide*.10,smear*.42);
  vec4 hnd=palm(g,0.);col=mix(col,hnd.rgb,hnd.a);
  
  if(cover>0.){
    vec3 n=normalize(vec3(-G*bend,1.)),v=normalize(vec3(d/N,1.));float ci=dot(n,v);vec3 w;
    // near the rim the light cannot get out straight and comes round from inside instead; the one goes over into the other
    float k2=max(1.-N*N*(1.-ci*ci),0.),co=sqrt(k2),fr=.02+.98*pow(1.-co,4.);vec3 dir=normalize(vec3(N*v.xy-(N*ci-co)*n.xy,max(N*v.z-(N*ci-co)*n.z,.25)));vec2 q=dir.xy/dir.z;q*=min(1.,1.5/max(length(q),1e-3));
    float foot=bendy*.34*length(mm)*(1.+2.*fr)*length(F*vec2(960,540))*.7;float lod=clamp(log2(max(foot,1e-3))+.15,1.,5.5);
    w=street(q,lod,.85);vec3 in2=street(vec2(-q.x,q.y*.6)*.8,4.,.4)+vec3(.006,.009,.016)*shade;w=mix(w,in2*.62,fr)+in2*.05;
    vec4 hq=palm(g+q*4.5,1.5);w=mix(w,hq.rgb*1.15,hq.a);
    float glow=max(w.r,max(w.g,w.b));w*=1.+.45*smoothstep(.5,2.,glow);
    col=mix(col,w*.98,cover);}
  // breath and cold on the inside, in front of the water
  float ed=min(in_,g.x-view.x+1./view.z+6.);float M=fog*(smoothstep(13.,0.,in_+5.*fbm(g*.16)-1.)*.55+.05*fbm(g*.07+2.));M=clamp(M,0.,.94);
  if(M>.002){float fine=.88+.24*noise(g*9.);vec3 m=(textureLod(soft,vec2(bg.x,1.-bg.y),3.6).rgb*.58+textureLod(soft,vec2(bg.x,1.-bg.y),5.6).rgb*.42)*shade*fine*.92+vec3(.0035,.0045,.006);col=mix(col,m,M);}
  // the faintest trace of the inside of the car on the glass
  vec2 ir=s-vec2(.68,.42)+eye*.004;float seat=smoothstep(.30,.0,length(ir*vec2(1.1,1.)))*.6+smoothstep(.02,.0,abs(ir.y+.28+.1*ir.x))*.35*smoothstep(.5,.1,abs(ir.x));col+=vec3(.0024,.0021,.0019)*seat;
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
