uniform vec4 uCracks[3];

uniform sampler2D uFracture;
vec2 breakLines(vec2 p){
  vec2 result=vec2(0.);
  for(int j=0;j<3;j++){
    vec4 strike=uCracks[j];
    if(strike.w<.5)continue;
    vec2 v=p-strike.xy;
    float distance=length(v);
    float front=1.-smoothstep(-.018,.021,distance-strike.z*3.47);
    if(front<=.0||distance>.94)continue;
    if(j==1)v=mat2(-.61,.792,.792,.61)*v*1.12;
    if(j==2)v=mat2(.28,.96,-.96,.28)*v*1.29;
    vec2 q=v/1.88+.5;
    vec2 trace=textureLod(uFracture,q,.32).rg;
    result=max(result,trace*front);
  }
  return result;
}

vec3 crystalline(vec3 under,vec3 p,vec3 d,vec3 n,float material){
  bool piece=material>1.003;
  float locked=piece?1.:iceAt(p.xz);
  if(locked<.002)return under;
  vec2 q=p.xz/(2.*edge)+.5;
  vec4 grain=noise4(p.xz*172.);
  vec4 rime=noise4(p.xz*26.);
  vec3 frost=texture2D(uFrost,q).rgb;
  // The cut face sees blue water through the whole solid plate. A
  // hairline bright bevel separates the wet top from the darker side.
  if(piece){
    float facet=sat(dot(n,uSun));
    float lit=pow(sat(dot(normalize(-d+uSun),n)),31.);
    float chalk=material>2.?material-2.:material-1.;
    vec3 clear=mix(vec3(.094,.343,.412),vec3(.554,.808,.871),facet);
    if(material>2.){
      clear=mix(clear,vec3(.25,.611,.685),.29+chalk*.34);
      clear=mix(under,clear,.64);
      clear*=.71+.39*chalk+.11*rime.g;
      clear+=vec3(.83,.94,.97)*smoothstep(.32,.68,chalk)*.53;
    }else{
      float fresnel=pow(1.-sat(dot(-d,n)),3.);
      vec3 window=studio(reflect(d,n));
      vec3 through=mix(under,clear,.47+.19*rime.w);
      clear=mix(through,vec3(.77,.898,.919),sat(.153+chalk*1.04));
      clear=mix(clear,window*.64+clear*.42,.067+.2*fresnel);
      clear+=vec3(.46,.51,.5)*(lit*.59+.16*chalk);
      clear+=.081*grain.r+.11*chalk*rime.b;
      clear+=pale*.082*chalk*(1.-smoothstep(.16,.65,uThermal.y));
    }
    vec3 moon=clear*vec3(.116,.47,.79);
    moon+=vec3(.057,.415,.56)*chalk*(.55+facet*.54);
    return mix(clear,moon,uNight);
  }
  vec3 deepFrost=texture2D(uFrost,q+d.xz*.023).rgb;
  float margin=1.-smoothstep(.0,.221,edge-max(abs(p.x),abs(p.z)));
  float branches=frost.r;
  float drift=smoothstep(.15,.83,noise(p.xz*6.7+frost.r*.08));
  float veins=frost.g;
  float sparkle=smoothstep(.72,.93,grain.z)*smoothstep(.34,.81,rime.y);
  float dendrite=smoothstep(.021,.84,branches+.131*rime.x);
  float front=4.*locked*(1.-locked);
  float whiteness=.089+.089*rime.b+.077*grain.x+.041*frost.b;
  whiteness+=(.31+.243*drift)*dendrite+.029*veins+.113*deepFrost.r;
  whiteness+=front*(.29+.14*drift)+margin*(.086+.113*drift);
  float glint=pow(1.-sat(dot(-d,n)),2.3);
  vec3 winter=mix(vec3(.147,.504,.612),vec3(.864,.966,.98),sat(whiteness));
  winter+=vec3(.21,.306,.357)*glint*(.28+whiteness);
  winter-=vec3(.052,.073,.064)*deepFrost.g;
  winter+=vec3(.54,.65,.59)*sparkle*.54;
  winter*=.79+.18*sat(n.y)+.08*rime.g;
  vec3 tint=mix(vec3(.963,1.,1.),vec3(.33,.72,1.08),uNight);
  winter*=tint;
  vec3 col=mix(under,winter,sat(.47+.57*whiteness));
  col+=pale*(.092*veins+.12*front*branches)*tint;
  if(uNight>.0)col+=vec3(.008,.064,.172)*(margin+dendrite)*uNight;
  // A thin dark fault with one pearl edge, below the scattering skin.
  vec2 cracks=breakLines(p.xz);
  col=mix(col,vec3(.027,.131,.174)*tint,cracks.x*.88);
  col=mix(col,vec3(.85,.96,.976)*tint,cracks.y*.88);
  return mix(under,col,smoothstep(.0,.74,locked));
}

// A pale, thick broken edge at the waterline and delicate ice flowers that
// grow slowly up the inside of a cold pane.
vec3 iceLine(vec3 bg,vec3 p,float dist){
  float ice=iceAt(p.xz);
  if(ice<.002 || abs(p.y)>.956||abs(dist)>.245)return bg;
  float x=abs(p.z)>abs(p.x)?p.x:p.z;
  vec2 uv=vec2(x,p.y-.57);
  vec4 fog=noise4(uv*16.);
  vec4 grains=noise4(uv*96.);
  vec3 frost=texture2D(uFrost,vec2(.5+x/(2.*edge),.005+abs(dist)*.79)).rgb;
  float thickness=.032+.014*fog.r+.007*grains.z;
  float d=dist+.014;
  float collar=1.-smoothstep(thickness*.56,thickness*.83,abs(d));
  float crust=line(d-.016,.0052)+.55*line(d+thickness*.77,.0049);
  float limit=(.044+.061*fog.b+.103*fog.g)*smoothstep(.039,.89,uThermal.x);
  float flower=(1.-smoothstep(.009,max(.01,limit),abs(dist)))*smoothstep(-.037,.005,dist);
  vec3 shade=mix(vec3(.448,.754,.793),vec3(.058,.339,.626),uNight);
  vec3 color=mix(bg,shade*(.798+.22*fog.r+.23*grains.g),collar*.86);
  color=mix(color,shade*1.19,flower*(.11+.69*frost.r));
  color+=mix(pale,vec3(.089,.61,.787),uNight)*(.22*crust+.44*flower*frost.r);
  return mix(bg,color,ice);
}
