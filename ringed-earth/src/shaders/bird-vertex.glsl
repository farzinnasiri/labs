#version 300 es
uniform vec2 windowSize;
uniform vec3 box;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1)*2.-1.;
  gl_Position = vec4((box.xy + box.z*corner)*2./windowSize-1., 0., 1.);
}
