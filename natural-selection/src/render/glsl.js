import * as THREE from 'three';
// Uniforms shared by every material in the scene.
export const U = {
  uTime: { value: 0 }, uSea: { value: 0 }, uChop: { value: 0 }, uTemp: { value: 15 }, uAsh: { value: 0 }, uSnow: { value: 0 }, uDry: { value: 0 },
  uGlow: { value: new THREE.Vector3(0, 0.1, -1) }, uClear: { value: new THREE.Vector4(0, 0, 0, 0) }, uFire: { value: new THREE.Vector4(0, 0, 0, 0) }, uBlast: { value: new THREE.Vector4(0, 0, 0, 0) }, uSun: { value: new THREE.Vector3(0.5, 0.5, 0.4) }, uSunCol: { value: new THREE.Color() }, uSkyTop: { value: new THREE.Color() }, uSkyLow: { value: new THREE.Color() }, uBounce: { value: new THREE.Color() },
  uShadowMap: { value: null }, uShadowMat: { value: new THREE.Matrix4() }, uHeight: { value: null }, uFood: { value: null }, uWind: { value: 1 }, uRush: { value: 0 }, uNight: { value: 0 }, uStars: { value: 0 }, uPress: { value: null }, uA2C: { value: 1 },
};

export const COMMON = /* glsl */ `
precision highp float; precision highp sampler2D; precision highp sampler2DShadow;
uniform float uTime, uSea, uChop, uTemp, uAsh, uSnow, uDry, uWind, uRush, uNight, uStars, uA2C;
uniform vec3 uSun, uGlow, uSunCol, uSkyTop, uSkyLow, uBounce;
uniform vec4 uFire, uBlast, uClear; uniform sampler2D uHeight, uFood, uPress;
float hash1(float n){ return fract(sin(n * 127.1) * 43758.5453); }
float hash2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float hash3(vec3 p){ p = fract(p * vec3(443.897, 441.423, 437.195)); p += dot(p, p.yzx + 19.19); return fract((p.x + p.y) * p.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hash2(i), hash2(i+vec2(1,0)), f.x), mix(hash2(i+vec2(0,1)), hash2(i+vec2(1,1)), f.x), f.y); }
float noise3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x), mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x), mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm2(vec2 p){ float a=.5,f=0.; for(int i=0;i<4;i++){ f+=a*vnoise(p); p=p*2.03+17.; a*=.5; } return f; }
// How much p stands between the lens and what is being looked at, 0..1.
float blocks(vec3 p){ if (uClear.w < .01) return 0.; vec3 a = uClear.xyz - cameraPosition; float L = length(a); a /= L; float t = dot(p - cameraPosition, a); return (1. - smoothstep(L - .2, L + 1.6, t))*smoothstep(uClear.w*1.5, uClear.w*.95, length(p - cameraPosition - a*t)); }
float wave(vec2 p){ float t = uTime; vec2 q = p + 3.*vec2(vnoise(p*.21 + t*.05), vnoise(p*.19 - t*.06 + 5.)); float set = .35 + 1.1*vnoise(p*.11 + t*.09); return ((sin(q.x*.62+t*1.1+sin(q.y*.4+t*.5))*.05 + sin(q.x*1.7-t*1.7+q.y*1.9)*.014 + sin(q.y*1.3+t*1.3+q.x*.9)*.018)*set + (vnoise(p*1.4+t*.6)-.5)*.045) * (1.+uChop*6.); }
float press(vec2 p){ return texture(uPress, vec2((p.x+64.)/128., (p.y+20.)/20.)).r; } // where animals stand
float ground(vec2 p){ return texture(uHeight, vec2((p.x+96.25)/192.5, (p.y+72.25)/72.5)).r; }
`;

export const LIGHT = /* glsl */ `
uniform sampler2DShadow uShadowMap; uniform mat4 uShadowMat;
float shadowAt(vec3 p, vec3 n){
  vec4 q = uShadowMat * vec4(p + n*.06, 1.); vec3 c = q.xyz / q.w * .5 + .5;
  if (c.x < .0 || c.x > 1. || c.y < 0. || c.y > 1. || c.z > 1.) return 1.;
  float r = 0., s = 0.; vec2 e = 1.4 / vec2(textureSize(uShadowMap, 0));
  for (int i = 0; i < 9; i++) { float a = r + float(i) * 2.4, d = sqrt((float(i) + .5) / 9.) * 1.7; s += texture(uShadowMap, vec3(c.xy + vec2(cos(a), sin(a)) * d * e, c.z - .0012)); }
  return s / 9.;
}
float cloudShade(vec3 p){ vec2 q = p.xz*.035 + vec2(uTime*.02 + p.y*.02, 0.); return mix(1., .55 + .45*smoothstep(.36,.58,fbm2(q)), .8); }
vec3 skyColor(vec3 d){
  float h = clamp(d.y, 0., 1.);
  vec3 c = mix(uSkyLow, uSkyTop, 1. - exp(-h*9.));
  float s = max(dot(d, uGlow), 0.);
  return c + uSunCol * (pow(s, 6.)*.07 + pow(s, 30.)*.12);
}
vec3 haze(vec3 c, vec3 p){
  float d = length(p - cameraPosition), up = max(0., p.y);
  // Two layers of air: thin blue distance everywhere, and warm mist that lies in the valley floor.
  vec3 rd = (p - cameraPosition) / d; float far = 1. - exp(-pow(max(0., d - 34.) * .0062, 1.2));
  float mist = (1. - exp(-max(0., d - 44.) * .011)) * exp(-max(0., p.y - uSea) * .30) * (.55 + .6*vnoise(p.xz*.05 + uTime*.03));
  vec3 air = skyColor(normalize(vec3(rd.x, .02 + max(0., rd.y)*.6, rd.z)));
  vec3 blue = mix(air, uSkyTop*1.25 + uSkyLow*.22, .62); c = mix(c, blue, far*.90); return mix(c, air*.92, clamp(mist, 0., .5));
}
// Light that reaches a point: sun with shadow, sky from above, warm bounce from below; dimmed and rippled under water.
vec3 lit(vec3 p, vec3 n, float ao, float wrap, out float sunAmt){
  float sh = shadowAt(p, n) * cloudShade(p), nl = clamp((dot(n, uSun) + wrap) / (1. + wrap), 0., 1.);
  float under = uSea - p.y; float w = smoothstep(0., .3, under);
  if (under > 0.) {
    vec2 q = p.xz*.9 + uSun.xz*p.y*.5; float t = uTime*.7;
    float c1 = abs(vnoise(q + t*.5) - vnoise(q*1.3 - t*.4 + 7.)), c = pow(1. - clamp(c1*2.2, 0., 1.), 7.);
    sh *= mix(1., (.55 + c*1.5) * exp(-under*.13), w);
  }
  sunAmt = sh * nl; vec3 fire = vec3(0.);
  if (uFire.w > .01) { vec3 q = uFire.xyz - p; float d2 = dot(q, q); fire = vec3(1.,.42,.12)*uFire.w*(.25 + .75*max(0., dot(n, q)/sqrt(d2)))/(d2*.35 + 6.); }
  vec3 amb = mix(uBounce, mix(uSkyLow, uSkyTop, .6), n.y*.5+.5) * ao;
  return fire*ao + uSunCol * sunAmt + amb * mix(1., exp(-max(0., under)*.09), w);
}
`;

export function material(opts) {
  return new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, ...opts, uniforms: { ...U, ...(opts.uniforms || {}) },
    vertexShader: COMMON + opts.vertexShader, fragmentShader: COMMON + LIGHT + (opts.noOut ? '' : 'layout(location=0) out vec4 outColor;\n') + opts.fragmentShader });
}
