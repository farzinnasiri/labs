#version 300 es
precision highp float;
layout(location=1) in vec4 spine;
layout(location=2) in vec4 form;
layout(location=3) in vec4 bud;
layout(location=4) in vec4 taper;
uniform vec2 extent;
uniform vec2 center;
uniform mat3 orientation;
uniform float time;
uniform float growth;
uniform float pulse;
uniform vec2 cadence;
uniform float unitSize;
uniform float aperture;
uniform float focus;
uniform int mode;
uniform sampler2D image;
uniform vec4 crop;
out vec4 flash;

float random(float x){
  vec3 p=fract(vec3(x)*vec3(.1031,.103,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}

void main(){
  float i=float(gl_InstanceID)+float(gl_VertexID)*1789.375;
  float q=random(i+131.);
  float phase=random(i+42.);
  float born=clamp((growth-bud.z)/(bud.w-bud.z),0.,1.);
  vec2 axis=spine.wz;
  vec2 offset=vec2(spine.z,-spine.w);
  vec2 pos=spine.xy+axis*(form.x*(.72+.25*q))*born;
  float size,amp,star;
  if(mode==0){
    // Crystals catch a grazing light as the lens or the flake turns.
    float phaseAngle=phase*6.2831853+time*(.62+q*.5)+dot(orientation[2].xy,vec2(4.,-5.));
    float sweep=pow(max(0.,cos(phaseAngle)),64.);
    float birth=1.-smoothstep(.0,.091,abs(growth-bud.w));
    float strength=smoothstep(.003,.019,form.y);
    float choice=smoothstep(.6,.91,q);
    amp=(sweep*(.35+.91*strength)+birth*(.17+.59*pulse))*
      choice*smoothstep(.48,.97,born);
    pos+=offset*form.y*(q>.86?.76:-.77)*taper.y;
    float wave=abs(length(pos)-(cadence.y*1.49-.22));
    float glint=(1.-smoothstep(.0,.11,wave))*step(.0001,cadence.y);
    amp+=(.82*cadence.x*birth+glint*1.48)*smoothstep(.806,.976,q)*born*(.33+.67*strength);
    size=(.036+.113*strength+q*.039)*unitSize*(1.+.38*glint);
    star=1.;
  } else {
    // Suspended specks condense along the advancing crystal front.
    float ahead=bud.w-growth;
    float t=clamp(ahead*(2.5+q*3.),0.,1.);
    float a=phase*6.2831853+t*2.2+sin(time*.88+phase*6.28)*.23;
    vec2 drift=axis*(.17+.18*cos(a))+offset*sin(a)*.33;
    pos=spine.xy+axis*form.x+drift*(.42+.86*q)*t;
    amp=(.066+.74*pulse+.78*cadence.x)*smoothstep(0.,.19,t)*(1.-smoothstep(.44,1.,t));
    size=(.003+.011*(1.-q)*q*4.)*unitSize;
    star=0.;
  }
  vec3 eye=orientation*vec3(pos,form.z+form.w);
  float proj=1.-.14*eye.z;
  gl_Position=vec4(eye.xy*extent+center*proj,.0,proj);
  if(mode==0 && amp>.012){
    vec2 uv=gl_Position.xy/proj*.5*crop.xy+vec2(.5)+crop.zw;
    vec3 light=textureLod(image,uv,1.3).rgb;
    amp*=.22+.93*smoothstep(.04,.31,light.g);
  }
  if(amp<.018) gl_Position=vec4(4.,4.,4.,1.);
  gl_PointSize=clamp(size,1.,186.);
  float coc=max(0.,abs(eye.z-focus)-.018)*34.*aperture;
  flash=vec4(amp,phase,star,smoothstep(.18,8.,coc));
}
