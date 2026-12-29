uniform vec4 uTaps[4];
varying vec3 vPoint;
varying float vBreaker;
#ifdef SHEET
varying vec3 vFilm;
#endif
void main(){
  vec4 f = water(vPoint.xz);
  float choppy=smoothstep(.075,.6,uEnergy);
  float windScale=.22+.78*choppy;
  vec2 normalXZ = f.gb + wind(vPoint.xz,uTime)*.68*windScale;
  vec2 p = vPoint.xz;
  vec2 fine = wind(p*2.33+.13*sin(9.*p.yx-uTime*.77),uTime*.93);
  normalXZ+=windScale*((.42+.44*f.a)*fine+(.015+.042*f.a)*(noise4(p*50.+uTime*2.).xy-.5));
  // Capillary wave trains scatter the long window highlights into
  // little broken flecks, with extra roughness ahead of a breaking crest.
  vec2 flow=p*vec2(1.11,.932)+.029*normalXZ;
  vec2 ripples=wind(flow*4.86+fine*.19,uTime*1.41);
  normalXZ+=ripples*(.24+.27*choppy+.39*f.a);
  normalXZ+=.011*windScale*sin(p.xy*47.+1.9*sin(13.*p.yx-uTime*1.05)+uTime*3.1);
  vec3 bent=normalize(cross(dFdx(vPoint),dFdy(vPoint)));
  if(bent.y<0.)bent=-bent;
  vec2 edgeSlope=bent.xz/max(.33,bent.y);
  normalXZ=mix(normalXZ,edgeSlope,.61*vBreaker);
  vec4 boil=noise4(p*61.+vec2(.88,-1.15)*uTime);
  normalXZ+=(.069*choppy+.227*vBreaker)*(boil.zw-.5);
  float foam=min(1.,f.a+.32*vBreaker+.20*vBreaker*boil.r);
  // Short dispersive capillaries trail the resolved gravity wave.
  // They bend the reflected light only where the wave reaches the surface.
  for(int i=0;i<4;i++){
    float age=uTaps[i].w;
    if(age>=.86)continue;
    vec2 delta=p-uTaps[i].xz;
    float r=length(delta);
    float phase=r-1.11*age;
    float strength=.284*exp(-age*2.47-sq(phase/(.098+.17*age)));
    normalXZ=mix(normalXZ,edgeSlope,.74*(1.-smoothstep(.017,.108,r))*(1.-smoothstep(.16,.29,age)));
    normalXZ+=delta/max(.021,r)*strength*sin(phase*(96.-36.*age)+.27*boil.r);
  }
  if(uThermal.x>.0){
    float locked=iceAt(p);
    normalXZ=mix(normalXZ,.04*(noise4(p*17.).xy-.5),locked);
    foam*=1.-locked;
  }
  #ifdef SHEET
    vec2 stretch=vFilm.xy*vec2(4.5,2.4);
    float holes=noise(stretch+vPoint.xz*4.)+.36*noise(stretch*2.7);
    if(holes < 1.45*smoothstep(.28,1.,vFilm.z)+.49*pow(abs(vFilm.x),4.))discard;
    normalXZ=edgeSlope+.14*(boil.xy-.5);
    foam=.36+.55*smoothstep(.65,.94,vFilm.y);
  #endif
  gl_FragColor=vec4(normalXZ,foam,length(cameraPosition-vPoint));
}
