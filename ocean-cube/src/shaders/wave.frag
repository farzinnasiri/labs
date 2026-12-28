varying vec3 vPoint;
varying float vBreaker;
void main(){
  vec4 f = water(vPoint.xz);
  float choppy=smoothstep(.075,.6,uEnergy);
  float windScale=.29+.71*choppy;
  vec2 normalXZ = f.gb + wind(vPoint.xz,uTime)*.68*windScale;
  vec2 p = vPoint.xz;
  vec2 fine = wind(p*2.33+.13*sin(9.*p.yx-uTime*.77),uTime*.93);
  normalXZ+=windScale*((.42+.44*f.a)*fine+(.015+.042*f.a)*(noise4(p*50.+uTime*2.).xy-.5));
  // Capillary wave trains scatter the long window highlights into
  // little broken flecks, with extra roughness ahead of a breaking crest.
  vec2 flow=p*vec2(1.11,.932)+.029*normalXZ;
  vec2 ripples=wind(flow*4.86+fine*.19,uTime*1.41);
  normalXZ+=ripples*(.112+.086*choppy+.62*f.a);
  normalXZ+=.011*windScale*sin(p.xy*47.+1.9*sin(13.*p.yx-uTime*1.05)+uTime*3.1);
  vec3 bent=normalize(cross(dFdx(vPoint),dFdy(vPoint)));
  if(bent.y<0.)bent=-bent;
  vec2 edgeSlope=bent.xz/max(.33,bent.y);
  normalXZ=mix(normalXZ,edgeSlope,.61*vBreaker);
  vec4 boil=noise4(p*61.+vec2(.88,-1.15)*uTime);
  normalXZ+=(.069*choppy+.227*vBreaker)*(boil.zw-.5);
  float foam=min(1.,f.a+.32*vBreaker+.20*vBreaker*boil.r);
  if(uThermal.x>.0){
    float locked=iceAt(p);
    normalXZ=mix(normalXZ,.04*(noise4(p*17.).xy-.5),locked);
    foam*=1.-locked;
  }
  gl_FragColor=vec4(normalXZ,foam,length(cameraPosition-vPoint));
}
