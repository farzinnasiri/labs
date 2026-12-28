#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
out vec4 outColor;
uniform vec2 viewport;
uniform vec4 aim;
uniform vec2 tilt;
uniform float lens;
uniform float left;
uniform sampler2D land;
uniform sampler2D lightMap;
uniform sampler2D lastScene;
uniform float dissolve;

#include sky
#include ringshine
#include landscape
#ifdef BRIDGE
#include traffic
#else
#include sailboat
#include quay
#endif

void main() {
  vec2 p = (uv-.5)*viewport;
  // Panini projection limits stretching at wide horizontal angles. A shift
  // lens keeps the horizon level and buildings upright in the initial view.
  vec3 d = normalize(vec3(p.x,p.y+lens,1.-p.x*p.x*.25));
  d.yz = mat2(tilt.x,-tilt.y,tilt.y,tilt.x)*d.yz;
  d.xz = mat2(aim.x,-aim.y,aim.y,aim.x)*d.xz;

  float rel = atan(d.x*aim.z - d.z*aim.w, d.x*aim.w + d.z*aim.z);
  vec2 pos = vec2(left+2048.,2048.) + 1303.79729 * vec2(rel,-asin(clamp(d.y,-1.,1.)));
  vec2 tex = (pos-vec2(left,1440.))/vec2(4096.,1536.);
  // Derivatives must be taken before the branch. Otherwise some GPUs
  // select the smallest mip along the curved upper edge of the panorama.
  vec2 dx = dFdx(tex), dy = dFdy(tex);
  vec4 photo = vec4(0.);
  if (site != 3 && d.y < .41 && abs(rel)<1.5708) photo = textureGrad(land,tex,dx,dy);
  setSkyLight();
  vec3 emission = vec3(0.);
#ifdef BRIDGE
  emission = textureGrad(lightMap,tex,dx,dy).rgb;
#else
  if (site == 1 && pos.y > 1536. && pos.y < 2559.) {
    emission = textureGrad(lightMap,cityUV(pos),dx*vec2(1.,1.5),dy*vec2(1.,1.5)).rgb;
    photo.a *= 1. - (.68+.24*daylight)*emission.g;
  }

#endif
  vec3 rgb = vec3(0.);
  if (photo.a < .999) {
#ifdef BRIDGE
    rgb = sky(d,false);
#else
    vec3 ray = d;
    if (d.y < 0.) {
      vec2 slope;
      ray = reflectionRay(d,slope);
      rgb = water(filteredSky(ray,-d.y),d,ray,pos,slope);
    } else {
      rgb = sky(d,false);
    }
    if (site == 3) rgb = drawBoat(rgb,d,ray);
#endif
  }
  if (photo.a > .001) rgb = mix(rgb,ground(photo.rgb,d,pos),photo.a);
#ifdef BRIDGE
  rgb = bridge(rgb,photo.rgb,emission,pos);
#else
  rgb += lights(pos,d,photo.a);
  if (site == 1) {
    float dusk = 1.-smoothstep(-.105,.033,sun.y);
    rgb += vec3(1.,.51,.18) * dusk * (emission.r*emission.r*5.6 +
      emission.b*emission.b*photo.a*photo.g*photo.g*1.35);
    if (pos.y>2070.) {
      float wet = tide(pos);
      if (wet>.001) rgb = acquaAlta(rgb,d,pos,wet);
    }
  }
#endif
  float vig = dot(uv-.5,uv-.5);
  rgb *= 1.14 - .94*vig;
  // Cool shadows, a neutral white point and a soft shoulder keep the
  // pale sunlit B ring distinct from the dusty inner strands.
  float value = dot(rgb,vec3(.22,.69,.09));
  rgb *= mix(vec3(.83,.97,1.065),vec3(1.),smoothstep(.0,.173,value));
  // Filmic toe and a gently compressed shoulder retain narrow ice lanes.
  vec3 x = max(vec3(0.),rgb);
  rgb = (x*(1.85*x+.59))/(x*(1.69*x+1.36)+.52);
  rgb = pow(max(rgb,vec3(0.)),vec3(.4545));
  rgb = mix(vec3(dot(rgb,vec3(.23,.66,.11))),rgb,1.108);
  rgb = .009 + rgb * (.992 + .19 * (1.-rgb) * (2.*rgb-1.));
  rgb += (texelFetch(grain,ivec2(gl_FragCoord.xy)&255,0).w-.5)*.0039;
  if (dissolve>0.) rgb = mix(rgb,textureLod(lastScene,uv,0.).rgb,dissolve);
  outColor = vec4(rgb,1.);
}
