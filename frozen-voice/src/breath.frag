#version 300 es
precision highp float;
in vec4 fleck;
out vec4 color;
void main(){
  vec2 at=gl_PointCoord*2.-1.;
  float alpha=exp(-dot(at,at)*3.6)*fleck.x;
  vec3 c=mix(vec3(.32,.68,.94),vec3(.82,.96,1.),fleck.y);
  c=mix(c,vec3(.32,.96,.93),fleck.w*.39);
  color=vec4(c*alpha,1.);
}
