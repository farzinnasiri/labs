#version 300 es
precision highp float;
uniform vec2 resolution;
uniform vec2 pan;
uniform float time;
layout(location=0) in vec4 origin;
layout(location=1) in vec4 drift;
out vec4 tint;
out vec2 offAxis;
void main(){
  float t=time*0.015;
  float z=origin.z;
  vec2 p=origin.xy+drift.xy*t;
  p.x += sin(t*2.0+drift.w*12.0)*.021;
  p=fract(p)*2.34-1.17+pan*.04*z;
  float d = origin.w*min(resolution.x,resolution.y);
  gl_PointSize = max(1.12,d);
  offAxis=p*vec2(1.,-1.);
  gl_Position=vec4(p,0.,1.);
  tint=vec4(drift.z*(.85+.15*sin(t*9.0+drift.w*16.0)),drift.w,z,d);
}
