uniform sampler2D crestsMap;
float linearDepth(float code){return .126*exp((code*255.-1.)*(4.961845/253.));}

// The world-space shadow ray intersects each ridge at a different fraction
// of the distance to the Sun. Sample visibility for that projected disc size.
const float depthOf[9]=float[9](.241,.421,.745,1.38,2.28,4.05,6.62,10.5,15.21);
float mountainLight(vec2 p,float z,Sunlight L) {
  float visible=1.;
  for(int i=0;i<9;i++) {
    float frac=z/depthOf[i];
    if(frac>.978)continue;
    vec2 hit=mix(L.p,p,frac);
    float h=clamp((H-hit.y+.1825)/.84,.003,.997);
    vec4 coverage=texture(crestsMap,vec2(.5+hit.x/2.4,(float(i)+h)/9.));
    float size=clamp((L.radius*(1.-frac)-.002)/.014,0.,3.);
    vec4 weight=max(vec4(0.),1.-abs(vec4(0.,1.,2.,3.)-size));
    float light=dot(coverage,weight);
    visible=min(visible,mix(light,1.,smoothstep(.783,.978,frac)));
    if(visible==0.)return 0.;
  }
  return visible;
}
