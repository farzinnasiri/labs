#version 300 es
precision highp float;
uniform vec2 center;
uniform vec2 extent;
uniform float time;
uniform float strength;
uniform float growth;
uniform float unitSize;
uniform vec4 sound[40];
out vec4 fleck;

// A sub-audible trace of the measured voice, sampled at the 20 ms analysis
// cadence. A pitch-dependent phase is slowed down enough to be legible.
vec3 hash(float x){
  vec3 p=fract(vec3(x)*vec3(.1031,.103,.0973));
  p+=dot(p,p.yzx+33.33);
  return fract((p.xxy+p.yxx)*p.zyx);
}

void main(){
  vec3 rnd=hash(float(gl_VertexID)+1.);
  vec3 jitter=hash(float(gl_VertexID)+317.);
  float side=rnd.x>.5?1.:-1.;
  float u=fract(rnd.y-time*(.57+jitter.x*.079));
  float delay=(1.-u)*30.;
  int n=int(floor(delay));
  vec4 s=mix(sound[n],sound[n+1],fract(delay));
  float level=smoothstep(.03,.81,pow(s.x,.9));
  float strand=floor(rnd.z*6.);
  float shape=strand*.2-.5;
  float mist=step(4.,strand);
  float phase=s.y+shape*1.35+side*.21;
  float ripple=sin(phase)+sin(phase*2.08+.3)*.33;
  float y=ripple*(.073+.121*level)*level;
  y+=shape*(.038+.014*level)*cos(phase*.47);
  y+=(jitter.z-.5)*(.012+.04*s.w+mist*.155)*(.3+level*1.3);
  float reach=max(.096,growth*.7);
  float x=mix(reach,1.14/extent.x,pow(u,1.14));
  float taper=smoothstep(.0,.082,u)*(1.-smoothstep(.72,1.,u));
  y*=taper;
  y+=sin(u*6.28+time*.67+side*.76)*.048;
  y+=side*growth*.089*cos(u*3.1+time*.45);
  vec2 p=vec2(x*side,y);
  gl_Position=vec4(center+p*extent,0.,1.);
  float bright=(.008+.266*level)*(.37+jitter.x*.63);
  bright*=mix(1.,.51,mist);
  bright+=.66*step(.985,jitter.y)*level;
  gl_PointSize=clamp(unitSize*(.0031+.0051*jitter.x+mist*.003),1.25,8.);
  fleck=vec4(bright*strength*taper,.45+.44*rnd.z,level,s.z);
}
