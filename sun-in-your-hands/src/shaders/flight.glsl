// Distant swifts bank, flex at the wrist and alternate short flaps with glides.
// Everything below is in half-wingspans. The edges keep subpixel coverage.
float swift(vec2 p,float phase,float span,float bank) {
  float pixel=view.y/(size.y*span);
  vec2 q=mat2(cos(bank),-sin(bank),sin(bank),cos(bank))*p/span;
  float flap=smoothstep(-.55,.29,sin(phase*.191));
  float beat=sin(phase);
  float sweep=flap*(beat*.46+.051);
  float x=abs(q.x)/(1.-flap*.126*beat*beat+.074*sign(q.x));
  float bend=sin(x*pi);
  float wingLine=sweep*x-.275*bend+.105*x*flap*cos(phase-.69*x);
  float wingWidth=max(0.,(.062+.053*bend)*(1.-x*x*x));
  float wings=max(x-1.,abs(q.y-wingLine)-wingWidth);
  float body=length((q-vec2(.036,.011))*vec2(.76,1.))-.116;
  float tail=max(abs(q.x+.12+q.y*.48)-.075,abs(q.y-.106)-.107);
  return 1.-smoothstep(-.49*pixel,.71*pixel,min(wings,min(body,tail)));
}
void swifts(inout vec4 surface,vec2 p,Sunlight L) {
  if(L.dusk<.045 || p.y>.568)return;
  float clock=time*.0233+.44;
  float pass=floor(clock);
  float x=2.76*(fract(clock)-.5);
  float y=.311+.077*sin(4.3*x+.67+pass*4.4)+.012*sin(.88*time)+.046*hash(vec2(pass,7.));
  vec2 local=metric(p-vec2(x,y));
  if(abs(local.x)>.174||abs(local.y)>.104)return;
  float mask=0.;
  for(int i=0;i<6;i++) {
    float a=float(i);
    vec2 offset=vec2(.086-.0382*a,.029*sin(a*2.293)-.010*a);
    offset+=vec2(.009*sin(a*4.27+time*.56),.012*sin(a*a+time*.77));
    vec2 d=local-offset;
    if(abs(d.x)<.019 && abs(d.y)<.019){
      float k=hash(vec2(a+2.,pass+14.));
      float phase=time*(13.9+k*7.9)+a*47.3;
      float bankAngle=.28*sin(time*.89+a*3.1)+.26*cos(4.3*x+.67+pass*4.4);
      mask=max(mask,swift(d,phase,.0062+k*.0054,bankAngle));
    }
  }
  float glow=exp(-length(metric(p-L.p))*9.);
  vec3 dark=vec3(.014,.019,.027)+L.color*L.direct*glow*.052;
  surface.rgb=mix(surface.rgb,dark,mask*L.dusk*.961);
}
