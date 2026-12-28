attribute vec4 aSeed;
uniform vec2 uSize;
uniform vec4 uTaps[4];
varying vec3 vGlow;
void main(){
  vec3 p=position;
  float phase=aSeed.y, size=aSeed.z;
  float state=texture2D(uLume,toField(p.xz)).r;
  float twinkle=.5+.5*sin(phase*13.+uTime*(1.9+size));
  float power=0.;
  float halo=0.;
  vec3 color=mix(vec3(.008,.33,1.25),vec3(.044,1.21,.98),.5+.5*sin(phase*11.));
  if(aSeed.x<.5){
    p+=vec3(cos(uTime*.69+phase),sin(uTime*.34+phase*6.),sin(uTime*.63+phase))*.036;
    p.y+=min(.085,uEnergy*.11)*sin(phase+p.x*6.);
    power=.058+.23*twinkle*twinkle+.62*state;
    for(int i=0;i<4;i++){
      float age=uTaps[i].w;
      float r=length(p-uTaps[i].xyz);
      power+=1.38*exp(-sq((r-age*1.41)/.16)-age*1.36);
    }
    if(p.y>sea(p.xz)-.01)power=0.;
  }else if(aSeed.x<1.5){
    p.xz+=.026*vec2(cos(phase+.71*uTime),sin(phase+.45*uTime));
    vec4 f=water(p.xz);
    p.y=f.r-.013-.043*size;
    power=.066+state*.99+f.a+.31*twinkle*twinkle;
    halo=state;
  }else{
    float age=uTime-aSeed.w;
    power=1.-smoothstep(.0,1.3,age);
    power*=.66+.39*twinkle;
    p+=age*vec3(sin(phase*4.),cos(phase*2.)+.54,sin(phase*.82))*.056;
    if(any(greaterThan(abs(p),vec3(.94)))||p.y>sea(p.xz))power=0.;
    color=mix(color,vec3(.37,1.28,1.),.43);
  }
  vGlow=color*power*uNight*(.53+.67*size);
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  float r=.008+.03*pow(size,3.)+.005*halo;
  gl_PointSize=clamp(r*uSize.y*projectionMatrix[1].y/gl_Position.w,4.,32.);
  if(power<.004)gl_Position=vec4(-4.,-4.,0.,1.);
}
