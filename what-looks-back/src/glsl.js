export const COMMON = /* glsl */`
#define PI 3.14159265
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vnoise(p);p=p*2.03+17.;a*=.5;}return s;}
// signed distance-ish to the pointed glass (negative inside); same numbers as tools/hall.py
float glassD(vec2 p){float a=abs(p.x);float side=max(a-.92,.52-p.y);if(p.y>2.10)return length(vec2(a+.3226,p.y-2.10))-1.2426;return side;}
// how far the vision has opened at a point on the glass
uniform float uOpen;
float opened(vec2 p){return smoothstep(0.,.45,uOpen*2.6-length((p-vec2(0.,1.45))*vec2(1.15,.8))-.45*fbm(p*3.+4.));}
`;
// Light from the other side: a sun far behind the glass, cut by the outline, the mist still on the glass, and whoever stands there.
export const SUN = /* glsl */`
uniform vec3 uSunP,uSunC;uniform float uSunI;uniform mat4 uGoboVP;uniform sampler2D tGobo;
float sunMask(vec3 P){if(uSunI<=0.||P.z<0.)return 0.;vec3 d=uSunP-P;float t=P.z/-d.z;vec2 m=P.xy+d.xy*t;float e=.006+.006*P.z;float s=smoothstep(e,-e,glassD(m));if(s<=0.)return 0.;
 s*=opened(m);vec4 g=uGoboVP*vec4(P,1.);vec2 u=g.xy/g.w*.5+.5;
#ifdef SOFT
 float k=0.,R=.00045*P.z+.0007;for(int i=0;i<16;i++){float a=float(i)*2.39996,q=sqrt((float(i)+.5)/16.);k+=textureLod(tGobo,u+vec2(cos(a),sin(a))*q*R,1.6).r;}return s*(1.-k/16.);
#else
 return s*(1.-textureLod(tGobo,u,1.+log2(1.+P.z*.7)).r);
#endif
}
`;
// Moonlight through the five tall windows.
export const MOON = /* glsl */`
const vec3 MD=vec3(.62,-.62,.48);
float lanc(vec2 p,float c,float y0,float ys,float a){float u=abs(p.x-c);if(p.y<y0||u>a)return 0.;if(p.y<ys)return smoothstep(a,a-.08,u)*(.35+.65*smoothstep(.02,.07,u));return smoothstep(1.9*a,1.9*a-.08,length(vec2(u+.9*a,p.y-ys)));}
float moonMask(vec3 P){float s=0.;float t=(P.x+4.)/MD.x;vec3 q=P-MD*t;s+=lanc(q.zy,2.9,1.5,3.2,.62)+lanc(q.zy,6.3,1.5,3.2,.62)+lanc(q.zy,9.7,1.5,3.2,.62);t=(P.z+1.3)/MD.z;q=P-MD*t;s+=lanc(q.xy,-2.45,1.35,4.3,.52)+lanc(q.xy,2.45,1.35,4.3,.52);return s;}
`;
