export const COMMON = /* glsl */`
#define PI 3.14159265
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vnoise(p);p=p*2.03+17.;a*=.5;}return s;}
// signed distance-ish to the glass outline (negative inside)
float glassD(vec2 p){float a=abs(p.x)-.75,b=.32-p.y;float side=max(a,b);if(p.y>1.72){vec2 q=vec2(p.x/.75,(p.y-1.72)/.82);return (length(q)-1.)*.75;}return side;}
vec2 glassUV(vec2 p){return vec2(p.x/1.6+.5,(p.y-.27)/2.4);}
`;
// Light from the other side: a sun far behind the glass, cut by the outline, the fog still on the glass, and whoever stands there.
export const SUN = /* glsl */`
uniform vec3 uSunP,uSunC;uniform float uSunI;uniform mat4 uGoboVP;uniform sampler2D tGobo,tMask;uniform float uFogA;
float sunMask(vec3 P){if(uSunI<=0.||P.z<0.)return 0.;vec3 d=uSunP-P;float t=P.z/-d.z;vec2 m=P.xy+d.xy*t;float e=.006+.006*P.z;float s=smoothstep(e,-e,glassD(m));if(s<=0.)return 0.;
 float fog=uFogA*(1.-clamp(textureLod(tMask,glassUV(m),3.).g,0.,1.));s*=1.-.965*fog;
 vec4 g=uGoboVP*vec4(P,1.);vec2 u=g.xy/g.w*.5+.5;
#ifdef SOFT
 float k=0.,R=.00062*P.z+.0007;for(int i=0;i<16;i++){float a=float(i)*2.39996,q=sqrt((float(i)+.5)/16.);k+=textureLod(tGobo,u+vec2(cos(a),sin(a))*q*R,1.6).r;}return s*(1.-k/16.);
#else
 return s*(1.-textureLod(tGobo,u,1.+log2(1.+P.z*.7)).r);
#endif
}
`;
