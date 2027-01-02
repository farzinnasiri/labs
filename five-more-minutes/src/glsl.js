// Shader pieces shared by the phone, the display and the world inside it.
// World space: 1 unit = one display pixel (0.375 mm), x across, y out of the glass, z down the screen. Pixels are 1 x 1.2.
export const CODEC = `
vec3 dec(vec3 c){c=min(c,vec3(.9925));c=pow(c,vec3(2.2));return c/(1.-c);}`;
export const NOISE = `
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}`;
export const SKY = `
uniform sampler2D pano;uniform mat3 toRoom;uniform float skyMix;uniform sampler2D pano2;
vec3 sky(vec3 d,float lod){d=toRoom*d;vec2 uv=vec2(atan(d.x,-d.z)*.15915494+.5,asin(clamp(d.y,-1.,1.))*.31830989+.5);vec3 c=dec(textureLod(pano,uv,lod).rgb);if(skyMix>0.)c=mix(c,dec(textureLod(pano2,uv,lod).rgb),skyMix);return c;}`;
// Sunlight through the bedroom window: glazing bars and curtain edges, softened by the sun's size. Room millimetres.
export const GOBO = `
uniform vec3 sunRoom;uniform float lampOn;   // at night the key light is the desk lamp, which has no window in front of it
float bar(float x,float c,float w,float s){return 1.-smoothstep(-s,s,x-(c-w))*(1.-smoothstep(-s,s,x-(c+w)));}
float gobo(vec3 p){if(sunRoom.z>-.01||lampOn>.999)return 1.;float t=(-595.-p.z)/sunRoom.z;vec2 h=p.xy+sunRoom.xy*t;float s=9.;
 float a=bar(h.x,300.,25.,s)*bar(h.y,565.,21.,s)*bar(h.y,100.,21.,s);
 a*=mix(.22,1.,smoothstep(-20.,20.,h.x-52.))*mix(.22,1.,1.-smoothstep(-20.,20.,h.x-585.));
 return mix(a*smoothstep(73.,95.,h.y),1.,lampOn);}`;
export const WORLD = `
uniform sampler2D lcdT,hmap;uniform float fr;uniform vec3 sunW,sunC,glowCol,ambC;uniform float back,rise,time,night;uniform vec4 glow[3];
const float TOP=32.;
float hgt(vec2 p){return textureLod(hmap,vec2(p.x/84.,p.y/57.6),0.).r*TOP*rise;}
float lev(vec2 p){return textureLod(lcdT,vec2(p.x/84.,p.y/57.6),0.).r;}
float inside(vec2 p){vec2 q=max(vec2(-4.5,-3.5)-p,p-vec2(88.5,61.1));return 1.-smoothstep(-.2,.2,max(q.x,q.y));}
// light leaving the diffuser: backlight LEDs along both sides plus daylight bounced off the reflector
vec3 panel(vec2 p){float e=.72+.5*exp(-(p.x+4.)*.055)+.5*exp(-(88.-p.x)*.055);return glowCol*back*e+ambC*vec3(.30,.40,.155);}
vec3 emis(vec2 p){return panel(p)*(1.-.9*lev(p))*inside(p);}
float shade(vec3 p,float j){p.xz+=(vec2(j,fract(j*7.31))-.5)*.2;float t=.25+.5*j,r=1.;for(int i=0;i<STEPS;i++){vec3 q=p+sunW*t;if(q.y>TOP*.8)break;float h=hgt(q.xz);r=min(r,1.-clamp((h-q.y)/(t*.045+.12)+.3,0.,1.));t+=.45+t*.085;}return r;}
float occ(vec3 p,vec3 n){float o=0.;for(int i=0;i<8;i++){float a=float(i)*2.4,r=.5+float(i)*.42;vec2 d=vec2(cos(a),sin(a))*r;vec2 q=p.xz+n.xz*.6+d;float h=hgt(q)-p.y;o+=clamp(h/(r+.4),0.,1.);}return 1.-o/8.;}
vec3 points_(vec3 p,vec3 n,float wrap){vec3 c=vec3(0);for(int i=0;i<3;i++){vec3 d=glow[i].xyz-p;float r=dot(d,d);c+=vec3(.75,1.,.28)*glow[i].w*max(0.,(dot(n,d)/sqrt(r)+wrap)/(1.+wrap))/(1.+r*.22);}return c;}
// what a ray leaving p sees: other blocks first, then the bedroom
vec3 trace(vec3 p,vec3 d,float j,float lod){float t=.3+.4*j;for(int i=0;i<RSTEPS;i++){vec3 q=p+d*t;if(q.y>TOP*.7)break;if(q.y<0.){return emis(q.xz);}float h=hgt(q.xz);if(h>q.y){return emis(q.xz)*.05+panel(q.xz)*.07*exp(-q.y*.25);}t+=.4+t*.14;}return sky(d,lod);}`;
