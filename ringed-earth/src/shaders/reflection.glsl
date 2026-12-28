#version 300 es
precision highp float;
precision highp int;
in vec2 uv;
out vec4 outColor;
#include sky

// Angular map of the light available to each wave. Build mips after the
// ice, shadows, atmospheric extinction and clouds have been combined.
// The Sun's unresolved disc is integrated separately by the water shader.
void main() {
  setSkyLight();
  float latitude = uv.y*PI*.5;
  float longitude = (uv.x-.5)*TAU;
  vec3 ray = vec3(sin(longitude)*cos(latitude),sin(latitude),cos(longitude)*cos(latitude));
  vec3 radiance = sky(ray,true);
  outColor = vec4(sqrt(clamp(radiance*.25,0.,1.)),1.);
}
