#version 300 es
precision highp float;
in vec4 flash;
out vec4 color;
void main(){
  vec2 p=gl_PointCoord*2.-1.;
  float r=length(p);
  vec3 c=mix(vec3(.39,.84,1.),vec3(.88,.96,1.),flash.y);
  if(flash.z<.5) {
    color=vec4(c*exp(-5.4*r*r)*flash.x,1.);
    return;
  }
  // Diffraction spikes are fixed to the aperture, not painted on the object.
  p=mat2(.9816,.1908,-.1908,.9816)*p;
  float core=exp(-r*r*842.)*3.1;
  float bloom=exp(-r*6.22)*.86;
  float rays=(exp(-abs(p.x)*118.)+exp(-abs(p.y)*118.))*exp(-r*3.33);
  vec3 hue=mix(c,vec3(1.,.79,.57),smoothstep(.76,.97,flash.y));
  vec3 sharp=vec3(core)+hue*(bloom+rays*1.19);
  vec3 soft=hue*(.21*exp(-r*r*39.)+.096*(1.-smoothstep(.12,.25,r)));
  color=vec4(mix(sharp,soft,flash.w)*flash.x*(1.-smoothstep(.79,1.,r)),1.);
}
