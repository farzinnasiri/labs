uniform vec2 uInteriorSize;
uniform float uLight;
uniform float uShadows;
uniform float uBeams;
uniform float uSplashes;
uniform float uReflections;
uniform float uRainbow;
uniform float uTime;
uniform vec4 uThermal;
uniform sampler2D uIceGrid;
uniform sampler2D uFrost;
uniform float uNight;
uniform sampler2D uLume;
uniform sampler2D uField;
uniform sampler2D uNoise;
uniform sampler2D uFoci;
uniform vec3 uSun;
uniform vec3 uWindowRay;
uniform mat3 uFrame;
uniform float uEnergy;

const float edge = .958;
const vec3 white = vec3(1.);
float sat(float v){return clamp(v,0.,1.);}
float sq(float v){return v*v;}
float pow5(float v){float a = v*v;return a*a*v;}
float linstep(float a, float b, float v){return sat((v-a)/(b-a));}
vec2 toField(vec2 p){return p*(111./112.)/(2.*edge)+.5;}
float iceAt(vec2 p){return texture2D(uIceGrid,toField(p)).r;}
vec4 water(vec2 p){return texture2D(uField,toField(p));}
float sea(vec2 p){return water(p).r;}
vec4 noise4(vec2 p){return texture2D(uNoise,p*(1./256.));}
float noise(vec2 p){return noise4(p).x;}
float caustic(vec2 p){
  float spread=.72+1.24*smoothstep(.13,.74,uEnergy);
  return textureLod(uFoci,p/3.6+.5,spread).r;
}
// Every point on a submerged ray samples the same patch of the
// mean water surface, including when that plane cuts a tilted cube.
vec3 toSurface(vec3 p){
  vec3 up=vec3(uFrame[0].y,uFrame[1].y,uFrame[2].y);
  return p+uSun*((.57*up.y-dot(p,up))/dot(up,uSun));
}
vec2 focusUV(vec3 p){
  return toSurface(p).xz;
}
// Fine, directional capillary waves ride the longer simulated swell.
vec2 wind(vec2 p, float t){
  vec4 a = vec4(dot(p,vec2(16.2,12.4)),dot(p,vec2(-11.3,19.5)),
                dot(p,vec2(31.,-4.1)),dot(p,vec2(18.,30.6)));
  a += vec4(-3.4,2.1,-4.65,3.8)*t;
  vec4 w = cos(a + .52*sin(a.zwxy*.54));
  return vec2(dot(w,vec4(.039,-.026,.028,.013)),dot(w,vec4(.027,.043,-.004,.022)));
}
