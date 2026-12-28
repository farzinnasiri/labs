uniform sampler2D scene, lightMap;
void main(){
  vec2 source=sceneUV(sun);
  vec2 px=1./vec2(textureSize(scene,0));
  vec3 radiance=vec3(0.);
  float depth=0.;
  // Four bilinear taps integrate the 4x4 footprint before extracting bloom.
  for(int i=-1;i<=1;i+=2)for(int j=-1;j<=1;j+=2){
    vec4 tap=texture(scene,uv+vec2(i,j)*px);
    vec3 c=unpackLight(tap.rgb);
    depth+=tap.a*.25;
    float bright=max(c.r,max(c.g,c.b));
    radiance+=c*smoothstep(.094,.68,bright);
  }
  float visibility=0.;
  float energy=0.;
  if(sun.y<H+.028){
    float jitter=hash(floor(uv*size*.25));
    for (int i=0;i<12;i++) {
      vec2 pos=mix(uv,source,(float(i)+jitter)/12.);
      vec2 projected=pos*vec2(1.,cover);
      visibility+=texture(lightMap,projected).g*step(projected.y,H);
    }
    visibility/=12.;
    // The shafts already scatter over a much wider area than one pixel.
    // Calculate their angular profile here, once per 4 × 4 display pixels.
    Sunlight L=lighting();
    vec2 d=metric((uv*vec2(1.,cover)-sun)*view);
    float r=length(d);
    float mask=mix(.035,1.,smoothstep(.021,.23,depth));
    float land=1.-smoothstep(.425,.51,depth);
    vec2 angle=d/max(.0001,r);
    float coarse=noise(angle*.718+time*.0018);
    float fine=noise(angle*2.15-time*.0055);
    float beams=smoothstep(.22,.852,coarse*.65+fine*.35);
    float rays=visibility*exp(-r*4.86)*mask;
    float strength=land*(.46+1.27*beams)+.074;
    energy=rays*strength*(1.08-.81*L.day);
    energy+=sq(visibility)*exp(-r*10.)*(.44*beams+.074);
    energy*=L.direct;
  }
  outColor=vec4(packLight(radiance*.25),energy*.417);
}
