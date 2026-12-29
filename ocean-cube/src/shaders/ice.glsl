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
  vec3 frost=textureLod(uFrost,q,1.3).rgb;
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
      vec3 through=mix(under,clear,.23+.23*rime.w);
      clear=mix(through,vec3(.77,.898,.919),sat(.056+chalk*.91));
      clear=mix(clear,window*.64+clear*.42,.067+.2*fresnel);
      clear+=vec3(.46,.51,.5)*(lit*.86+.16*chalk);
      clear+=.081*grain.r+.11*chalk*rime.b;
      clear+=pale*.082*chalk*(1.-smoothstep(.16,.65,uThermal.y));
    }
    vec3 moon=clear*vec3(.116,.47,.79);
    moon+=vec3(.057,.415,.56)*chalk*(.55+facet*.54);
    return mix(clear,moon,uNight);
  }
  // Use the fine needles of the fern atlas, keeping the clear regions
  // between them transparent. A few crystal boundaries catch the light.
  vec3 lens=textureLod(uFrost,q,.38).rgb;
  float margin=1.-smoothstep(.0,.147,edge-max(abs(p.x),abs(p.z)));
  float front=4.*locked*(1.-locked);
  float glint=pow(1.-sat(dot(-d,n)),2.3);
  float plume=smoothstep(.03,.93,lens.r)*(.24+.27*margin);
  float grainLight=smoothstep(.71,.95,grain.z)*smoothstep(.51,.81,rime.y);
  float rim=margin*(.155+.137*grain.x)+front*.22;
  vec3 tint=mix(vec3(.963,1.,1.),vec3(.33,.72,1.08),uNight);
  vec3 winter=vec3(.39,.729,.837)+pale*(glint*.25+.087*frost.b);
  vec3 col=mix(under,winter*tint,.21+.098*glint+.06*frost.b);
  float fault=lens.g*(.09+.51*smoothstep(.54,.91,noise(p.xz*2.7)));
  // A pair of stress fans reach inward from cold spots at opposite walls.
  vec2 root=p.x<0.?vec2(-.99,-.48):vec2(.99,.31);
  vec2 nearWall=(p.xz-root)*sign(root.x);
  float reach=1.-smoothstep(.17,.79,length(nearWall));
  vec2 vein=textureLod(uFracture,nearWall*.51+.5,.67).rg;
  fault+=reach*dot(vein,vec2(.78,.93));
  col=mix(col,pale*tint,sat(plume+rim+fault+.12*grainLight));
  // Air beads, with a bright arc on the side facing the window.
  vec2 grid=p.xz*vec2(16.,13.);
  vec4 seed=noise4(floor(grid)+.5);
  vec2 offset=fract(grid)-.5+.43*(seed.xy-.5);
  float radius=.085+.151*seed.w*seed.w;
  float r=length(offset)/radius;
  float visible=step(.73,seed.z)*(1.-smoothstep(.79,1.28,r));
  col=mix(col,vec3(.055,.269,.342)*tint,.52*visible);
  float highlight=.41+.52*smoothstep(-.4,.83,(offset.y-offset.x)/radius);
  col+=pale*tint*visible*(highlight*exp(-sq((r-.78)/.23))+.23*exp(-sq(r/.44)));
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
  vec4 grains=noise4(uv*96.);
  vec3 frost=textureLod(uFrost,vec2(.5+x/(2.*edge),.005+abs(dist)*.84),.5).rgb;
  float thickness=.032+.005*grains.z;
  float d=dist+.014;
  float collar=1.-smoothstep(thickness*.54,thickness*.83,abs(d));
  float crust=line(d-.016,.0032)+.55*line(d+thickness*.77,.0039);
  float flower=(1.-smoothstep(.012,.138,abs(dist)))*smoothstep(-.037,.005,dist);
  vec3 shade=mix(vec3(.509,.784,.85),vec3(.058,.339,.626),uNight);
  vec3 color=mix(bg,shade*(.836+.22*grains.g),collar*.72);
  color=mix(color,shade*1.14,flower*(.045+.61*frost.r));
  color+=mix(pale,vec3(.089,.61,.787),uNight)*(.29*crust+.17*flower*frost.r);
  return mix(bg,color,ice);
}
