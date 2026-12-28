#version 300 es
precision highp float;
layout(location=0) in vec3 corner; // edge sign, cut index, height
layout(location=1) in vec4 spine;  // origin, cosine, sine
layout(location=2) in vec4 form;   // length, radius, elevation, half thickness
layout(location=3) in vec4 bud;    // pattern, variation, growth interval

layout(location=4) in vec4 taper;

uniform vec2 extent;
uniform vec2 center;
uniform mat3 orientation;
uniform float growth;
uniform float perspective;

out vec3 localOverW;
out vec4 worldOverW;
flat out vec4 dimensions;
flat out vec4 detail;
flat out vec2 axis;
flat out vec4 cuts;

void main() {
  float open = clamp((growth-bud.z)/(bud.w-bud.z),0.,1.);
  float rod = 1.-taper.w;
  float reach = mix(sqrt(open), open, rod);
  float len = form.x * reach;
  float w = min(form.y*smoothstep(0.0,0.19,open),len*0.4330127);
  vec2 radii=w*taper.xy;
  vec2 heights=min(radii*vec2(.57735027,taper.z),vec2(len*.49));
  cuts=vec4(radii,heights);
  vec2 p = vec2(corner.x*(corner.y<1.5?radii.x:radii.y), corner.y < 0.5 ? 0. :
      corner.y < 1.5 ? heights.x : corner.y < 2.5 ? len-heights.y : len);
  float dz = form.w * smoothstep(0.0,0.4,open);
  vec3 local = vec3(p, corner.z*dz);
  p.y += (1.0-rod)*(form.x-len)*0.5;
  mat2 basis = mat2(spine.z, -spine.w, spine.w, spine.z);
  vec3 world = vec3(spine.xy+basis*p, form.z+local.z);
  vec3 eye = orientation*world;
  dimensions = vec4(len, w, dz, form.x);
  detail = vec4(bud.xy, open, growth-bud.w);
  axis = spine.zw;
  float proj = 1.0-eye.z*perspective;
  // The lens stays above every prism even at the drag limits. Along a
  // sightline, greater crystal height therefore means nearer ice. Set W
  // to one so equal-height tops write exactly the same depth at any tilt.
  // Interpolate position/W and 1/W separately for the optical shader.
  localOverW = local/proj;
  worldOverW = vec4(world,1.)/proj;
  // Quantize only the depth key. A layer spans 1/262144 of a radius.
  // Broader plates win ties, then the first instance (GL_LESS).
  // Bound the rank so it never spills into the next layer.
  float layer = round((form.z+dz)*262144.);
  float rank = min(127.,floor(form.y*256.))/128.;
  float height = (layer + rank)/262144.;
  // Pointed tips can share a wall even with different roof heights.
  // Bias wall depth 5–6% toward its roof. A fixed per-instance fraction
  // also separates coincident walls that share a roof. XY is untouched.
  float wallDepth = .94 + .008*fract(float(gl_InstanceID)*.618034);
  height += (local.z-dz)*wallDepth;
  gl_Position = vec4(eye.xy*extent/proj+center, -16.*height, 1.);
}
