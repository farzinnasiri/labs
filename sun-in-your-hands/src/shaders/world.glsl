uniform sampler2D normalMap, materialMap, horizonMap, lightMap;

float horizonAngle(vec2 p,float a) {
  float cell=clamp((a+2.2)*2.5,0.,10.9999);
  float index=floor(cell);
  vec2 base=vec2(p.x,p.y/3.);
  vec4 low=texture(horizonMap,base+vec2(0.,floor(index*.25)/3.));
  int channel=int(mod(index,4.));
  // Four horizon angles share one texel. Only the last one interpolates
  // with an angle in the next strip.
  float x=low[channel],y;
  if(channel<3)y=low[channel+1];
  else y=texture(horizonMap,base+vec2(0.,floor((index+1.)*.25)/3.)).r;
  return mix(x,y,fract(cell))*1.8-.2;
}
float mist(vec2 p,float z,Sunlight L) {
  if(z<.42||p.y<.27||p.y>.69)return 0.;
  vec2 flow=p*vec2(1.11,4.52)+vec2(time*.0031,.54);
  float drift=noise(flow*vec2(1.31,.57))-.5;
  float veils=noise(flow*vec2(1.23,1.83)+vec2(time*.0014,drift*.51));
  float wisps=fbm(flow*vec2(2.84,2.38)+drift*.48);
  float cloud=smoothstep(.331,.768,veils*.726+wisps*.287+.114*drift);
  float band=.513-.087*abs(p.x)+.041*drift;
  float profile=exp(-sq((p.y-band)/.048));
  float floorMist=exp(-sq((p.y-.606+.042*drift)/.029));
  float layer=mix(.66,1.,smoothstep(1.37,3.8,z));
  return smoothstep(.42,1.86,z)*(.93-.55*L.day)*layer*
    (profile*(.15+1.06*cloud)+floorMist*(.32+.76*veils));
}
vec4 terrain(vec2 p,vec2 coord,vec4 data,Sunlight L) {
  ivec2 texel=ivec2(coord*vec2(textureSize(materialMap,0)));
  vec4 albedo=texelFetch(materialMap,texel,0);
  // A low-resolution canvas can cover multiple needles and stone facets per
  // pixel. Filter their colors and normals only on the same depth layer.
  bool compact=textureSize(normalMap,0).x<2048;
  if(compact||size.y/view.y<1550.) {
    vec4 smoothSurface=texture(normalMap,coord);
    float weight=(compact?1.:1.-smoothstep(965.,1550.,size.y/view.y))*
      (1.-smoothstep(.007,.036,abs(smoothSurface.a-data.a)));
    data.rgb=mix(data.rgb,smoothSurface.rgb,weight*.76);
    albedo.rgb=mix(albedo.rgb,texture(materialMap,coord).rgb,weight*.79);
  }
  float code=floor(albedo.a*255.+.5);
  float z=linearDepth(data.a);
  vec2 slope=data.rg*2.-1.;
  vec3 n=vec3(slope.x,sqrt(max(.0,1.-dot(slope,slope))),slope.y);
  float ao=data.b;
  float sky=.34+.66*n.y;
  float snow=1.-step(.4,abs(code-22.));
  float tree=1.-step(.4,abs(code-50.));
  float building=step(69.,code);
  float sunDist=length(L.p-p);
  float forward=exp(-sunDist*3.17);
  float altitude=sat((H-p.y)*2.5);
  float density=.093-.033*L.day+.023*L.night;
  vec3 base=albedo.rgb*albedo.rgb;
  vec3 ambient=mix(vec3(.009,.015,.029),vec3(.069,.092,.157),L.dusk);
  ambient=mix(ambient,vec3(.104,.163,.262),L.dawn);
  ambient=mix(ambient,vec3(.23,.361,.512),L.day);
  ambient*=mix(.48,1.,sky)*(.54+.46*ao);
  // Plaster facing the open sky receives warm reflected light. The return
  // wall, facing the wooded bank, has a smaller, cooler view of the sky.
  if(code==70. || code==73.) {
    float opening=sat(.49+.48*n.x-.284*n.z);
    ambient*=mix(vec3(.432,.536,.672),vec3(1.17,1.098,.994),opening);
  }
  // Below the last alpenglow there is no direct light. The decision is
  // uniform across the entire draw, so we can skip the shadow lookups.
  vec3 light=vec3(0.);
  float diff=0.,shadow=0.,exposure=1.;
  if (L.e>-.095) {
    float phi=clamp(2.81*L.p.x-1.62*p.x,-2.16,2.16);
    float elev=.145+1.52*L.e;
    vec3 dir=vec3(sin(phi)*cos(elev),sin(elev),cos(phi)*cos(elev));
    float cutoff=horizonAngle(coord,phi);
    diff=sat((dot(n,dir)+.102)*.93);
    shadow=smoothstep(cutoff-.182,cutoff+.088,elev+.092);
    if (L.direct>0.) {
      vec4 projected=texture(lightMap,screen(p));
      float sunlit=projected.r;
      // At depth discontinuities the filtered light belongs to a different
      // surface. Trace that narrow edge at display resolution.
      if(abs(projected.b-data.a)>.019)sunlit=mountainLight(p,z,L);
      float sunny=L.direct*(.96+L.dawn*1.54-.37*L.day);
      exposure=(.068+.932*sunlit)*projected.a;
      float sunlight=(.095+.905*shadow)*diff;
      // The local horizon describes rock and bough self-shadow. The long
      // shadow independently covers whole forest stands and village streets.
      light=sunny*L.color*(sunlight+.099*sky*ao)*exposure;
      ambient*=mix(vec3(1.),mix(vec3(.64,.77,.94),vec3(1.),exposure),L.direct);
      light*=1.-snow*(.09+.21*L.day);
    }
  }
  vec3 c=base*(ambient+light)*(.62+.38*ao);
  c*=1.-snow*.41*(1.-smoothstep(.04,.39,n.y));
  // Shaded snow reflects the blue dome. Preserve crystalline warm ridgelines.
  c*=mix(vec3(1.),vec3(.766,.881,.989),snow*L.day*(1.-.63*diff*exposure));
  c+=base*tree*(.11+.18*forward)*L.color*L.direct*pow(ao,3.)*(.22+.78*exposure);
  c+=base*building*(.021+.057*L.dawn)*vec3(1.,.839,.77);
  float alpine=smoothstep(-.095,.043,L.e)*(1.-smoothstep(.145,.39,L.e));
  c+=base*vec3(.92,.165,.047)*alpine*altitude*(.153+diff)*(.29+.71*shadow);
  // An off-screen moon to the upper left. Test the rock's local horizon
  // again so only the snow on exposed faces catches its cool side light.
  if(L.night>.001) {
    float moonFace=sat(dot(n,vec3(-.727,.478,-.496)));
    float open=smoothstep(-.115,.12,.527-horizonAngle(coord,-2.16));
    float bounce=(.27+.73*open)*moonFace*L.night*ao;
    c+=vec3(.091,.123,.174)*bounce*base*(.53+.47*snow);
    c*=1.-.23*L.night*(1.-moonFace)*snow;
  }
  float fog=1.-exp(-density*z*(1.16-.71*altitude));
  vec3 fogColor=mix(vec3(.019,.041,.08),vec3(.084,.059,.093),L.dusk);
  fogColor=mix(fogColor,vec3(.146,.111,.144),L.dawn);
  fogColor=mix(fogColor,vec3(.194,.389,.635),L.day);
  float nearSun=exp(-4.6*abs(p.x-L.p.x)-5.35*abs(p.y-L.p.y));
  fogColor+=L.color*nearSun*(1.15-.84*L.day)*mix(.187*L.dusk,1.,L.dawn)*(.59+.41*smoothstep(.116,.218,L.e));
  fogColor+=vec3(.054,.078,.099)*L.dawn*altitude;
  fogColor*=1.-.19*L.direct*(1.-exposure)*smoothstep(.032,.21,fog);
  c=mix(c,fogColor,fog);
  c+=mist(p,z,L)*fogColor*(.221+.165*L.dawn);
  c+=vec3(.0022,.0042,.0071)*(.5+L.dawn);
  // At blue hour a low, warm wash climbs the masonry of the belfry.
  float lanterns=1.-smoothstep(-.072,.043,L.e);
  if(abs(code-73.)<.1) {
    float uplight=exp(-abs(p.y-.617)*19.);
    c+=lanterns*vec3(.269,.091,.022)*uplight*(.76+.18*n.x);
  }
  c+=lanterns*building*base*vec3(.058,.024,.009);
  // Windows wake individually. Their thermal light survives the reflected pass.
  if(code>100.5) {
    float on=1.-smoothstep(-.048,.025,L.e+(fract(code*.61482)-.5)*.177);
    float warmth=fract(code*.4311);
    vec3 lamp=mix(vec3(1.,.205,.034),vec3(1.,.589,.207),warmth);
    float intensity=code>240.?3.7:(code>230.?.55:.49+1.69*fract(code*.71256));
    if(z>.52)intensity*=.57;
    c+=lamp*intensity*on*(1.-fog);
  }
  return vec4(c,.02+.36*smoothstep(.15,6.3,z));
}

void main(){
  vec2 p=point(uv*vec2(1.,cover));
  Sunlight L=lighting();
  vec2 coord=(p-vec2(-1.2,.06))/vec2(2.4,.84);
  ivec2 cell=ivec2(clamp(coord,vec2(0.),vec2(.99999))*vec2(textureSize(normalMap,0)));
  vec4 data=texelFetch(normalMap,cell,0);
  vec4 world;
  if(data.a>0. && coord.y>=0. && coord.y<1.) world=terrain(p,coord,data,L);
  else if(p.y<=H) world=atmosphere(p,L);
  else world=vec4(0.);
  swifts(world,p,L);
  outColor=vec4(packLight(world.rgb),world.a);
}
