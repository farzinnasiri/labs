uniform sampler2D cloudsMap;

// Dragging time advances two currents across the valley. Keep the low bank
// moving faster than the high cirrus, with slower, independent motion at rest.
float windPhase() {
  return .69*(.417-sun.y)+.185*(.565-sun.x);
}
vec2 weatherPoint(vec2 p) {
  float phase=windPhase();
  float flow=.106*sin(.022*time+.66*p.y)-.018*sin(p.y*1.33);
  float shear=.64+.46*smoothstep(-.05,.51,p.y);
  vec2 q=p-vec2(flow+phase*shear,phase*.024);
  vec2 eddy=texture(turbulenceMap,q*1.24+vec2(.56*phase-.0025*time,.064*phase)).rg-.5;
  q+=eddy*(.012+abs(phase)*.121);
  q.y+=phase*(.045*sin(p.x*7.7+.019*time)+.071*eddy.x);
  return q;
}
vec4 bankAt(vec2 q){
  vec2 st=(q+vec2(1.4,.39))/vec2(2.8,1.05);
  // Reflect the outermost wisps into view on panoramic displays.
  vec4 bank=texture(cloudsMap,1.-abs(1.-abs(st)));
  bank.rgb*=bank.rgb;
  return bank;
}

// Low strands are seen nearly edge-on. Dense banks above stay opaque.
// Keep the cloud seen by the eye and the one occluding a light shaft alike.
float cloudOpacity(float alpha,vec2 drift,float curls,Sunlight L) {
  float lowBank=smoothstep(.291,.477,drift.y);
  float opacity=alpha*(1.-.77*lowBank);
  float growth=(curls-.42)*abs(windPhase())*2.7-.81*L.night;
  return sat(opacity+growth*opacity*(1.-opacity));
}
