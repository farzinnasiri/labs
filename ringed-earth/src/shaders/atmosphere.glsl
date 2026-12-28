#version 300 es
precision highp float;
in vec2 uv;
out vec4 outColor;
uniform vec3 sun;
uniform vec3 pole;
uniform float castShadow;
uniform sampler2D solarTransmission;
uniform sampler2D transmittance;

// A small sky-view lookup table indexed by solar azimuth separation and
// elevation. Recompute when illumination or the shadow geometry changes.
const vec3 rayleigh = vec3(.0058, .0135, .0331);
const vec3 ozone = vec3(.00065, .00188, .000085);
const int STEPS = 30;
const float R = 6371.0;
const float TOP = R + 96.0;

// Trace the Sun from each sample of the air column. Finite angular size
// broadens the rings' penumbra as the shadow falls farther from the plane.
float visibility(vec3 point) {
  float sd = dot(sun,pole);
  float t = -dot(point,pole)/sd;
  if (t <= 0.) return 1.;
  vec3 hit = point + sun*t;
  float r = length(hit);
  if (r<1. || r>2.65) return 1.;
  float slope = dot(sun,hit)/(r*sd);
  float span = .00465*t*sqrt(1.+slope*slope);
  float width = float(textureSize(solarTransmission,0).x);
  float level = max(0.,log2(span*width*1.72/1.26));
  float v = textureLod(solarTransmission,vec2((r-1.09)/1.26,.5),level).r;
  return mix(1.,.075+.925*v,castShadow);
}

void main() {
  float sunHeight = sun.y;
  float y = uv.y * uv.y;
  // In winter the shadow breaks symmetry about the Sun, so use signed
  // azimuth. Squared half-angle concentrates samples around the solar disc.
  float halfSin = castShadow>0. ? 2.*uv.x-1. : uv.x;
  float az = 1.0 - 2.0 * halfSin * halfSin;
  vec3 ray = vec3(0.,y,0.);
  if (castShadow>0.) {
    float side = 2.*halfSin*sqrt(1.-halfSin*halfSin);
    vec2 h = sun.xz*inversesqrt(max(.0000001,dot(sun.xz,sun.xz)));
    ray.xz = (h*az+vec2(h.y,-h.x)*side)*sqrt(1.-y*y);
  }
  float mu = sunHeight * y + sqrt(max(0.,(1.-y*y)*(1.-sunHeight*sunHeight))) * az;
  float d = sqrt(TOP*TOP-R*R+R*R*y*y) - R*y;
  float pr = .0596831 * (1.0 + mu*mu);
  const float g = .79;
  float pm = .0795775 * (1.0-g*g) / pow(1.0+g*g-2.0*g*mu, 1.5);
  vec3 depth = vec3(0.), light = vec3(0.);
  for (int i = 0; i < STEPS; i++) {
    float a = (float(i)+.5)/float(STEPS);
    float t = a*a*d;
    float dt = a*2.0/float(STEPS)*d;
    float r = sqrt(R*R + t*(t + 2.0*R*y));
    float h = max(0.,r-R);
    float muSun = (R*sunHeight+t*mu)/r;
    vec3 tr = textureLod(transmittance,vec2((muSun+.2)/1.2,sqrt(h/96.)),0.).rgb;
    float m = exp(-h/1.22) * dt;
    vec3 b = rayleigh * (exp(-h/8.)*dt);
    vec3 extinction = b + .005*m + ozone*dt*max(0.,1.-abs(h-25.)/15.);
    float transmission = 1.;
    if (castShadow>0.) transmission = visibility(vec3(0.,1.,0.)+ray*(t/R));
    light += tr*tr * exp(-depth - .5*extinction) * (b*pr + .0045*m*pm)*transmission;
    depth += extinction;
  }
  // Square-root compression preserves the last light in the 8-bit path.
  vec3 rgb = sqrt(light * 14.5);
  outColor = vec4(rgb / (1. + rgb), 1.);
}
