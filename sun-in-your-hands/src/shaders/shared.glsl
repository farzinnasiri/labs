precision highp float;
precision highp sampler2D;

in vec2 uv;
out vec4 outColor;
uniform vec2 size, view, sun;
uniform float time, held, warmth;
uniform sampler2D turbulenceMap;
const float H = .635;
const float cover = .90;
const float pi=3.14159265359;
float sat(float v){return clamp(v,0.,1.);}
float sq(float v){return v*v;}
vec2 point(vec2 st){return (st-vec2(.5,H))*view+vec2(0.,H);}
vec2 screen(vec2 p){return (p-vec2(0.,H))/view+vec2(.5,H);}
vec2 metric(vec2 d){return d*vec2(view.y*size.x/(view.x*size.y),1.);}
vec2 sceneUV(vec2 st){return st/vec2(1.,cover);}
vec3 packLight(vec3 c){
  #ifdef FLOAT_TARGET
  return c;
  #else
  // Dither only when a float target is unavailable, before 8-bit encoding.
  float d=fract(52.982*.999*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
  return sqrt(clamp(c,0.,8.)/8.)+d/255.;
  #endif
}
vec3 unpackLight(vec3 c){
  #ifdef FLOAT_TARGET
  return c;
  #else
  return c*c*8.;
  #endif
}
float hash(vec2 p){
  vec3 p3=fract(p.xyx*vec3(.1031,.1030,.0973));
  p3+=dot(p3,p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){return texture(turbulenceMap,p).r;}
float fbm(vec2 p){return texture(turbulenceMap,p).g;}

struct Sunlight {
  vec2 p;
  float e, day, dawn, dusk, direct, night, radius;
  vec3 color;
};
Sunlight lighting() {
  Sunlight L;
  L.p=point(sun);
  L.e=H-sun.y;
  L.day=smoothstep(.202,.467,L.e);
  L.dawn=smoothstep(-.104,.169,L.e);
  L.dusk=smoothstep(-.225,-.021,L.e);
  L.direct=smoothstep(-.028,.116,L.e);
  L.night=1.-smoothstep(-.191,.019,L.e);
  L.color=mix(vec3(1.,.081,.011),vec3(1.,.394,.074),smoothstep(.007,.293,L.e));
  L.color=mix(L.color,vec3(1.,.905,.731),L.day);
  L.color.gb*=mix(vec2(.69,.58),vec2(1.),smoothstep(.103,.203,L.e));
  L.radius=.042*(1.+.049*held+.059*warmth+.009*held*sin(3.6*time))*mix(1.,.83,L.day);
  return L;
}
