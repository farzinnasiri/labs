uniform sampler2D uWet;
uniform mat4 uDiveClip;
uniform sampler2D uDiveScene;
uniform sampler2D uDiveDepth;

// A second, steeper projection follows the mean refracted viewing direction.
// Reproject once using its depth to avoid painting a second copy of the scene
// onto the surface when a trough passes in front of a nearby fish.
vec3 submerged(vec3 p,vec3 ray,float travel){
  vec3 start=(uDiveClip*vec4(p,1.)).xyz*.5+.5;
  vec3 stepDir=(uDiveClip*vec4(ray,0.)).xyz*.5;
  vec2 guess=start.xy+stepDir.xy*(travel*.57);
  float z=texture2D(uDiveDepth,guess).r;
  float t=clamp((z-start.z)/max(.001,stepDir.z),.0,travel);
  vec2 uv=start.xy+stepDir.xy*t;
  vec4 hit=texture2D(uDiveScene,uv);
  float depth=texture2D(uDiveDepth,uv).r;
  float path=(depth-start.z)/max(.001,stepDir.z);
  bool found=hit.a>.05 && path<min(travel+.015,3.) && path>.0;
  vec3 endPoint=p+ray*travel;
  float deep=1.-smoothstep(-.86,.46,endPoint.y);
  vec3 fog=mix(vec3(.066,.637,.702),vec3(.008,.127,.28),deep);
  // A ray terminating on a side wall sees the refracted room through the
  // second pane, softened by extinction across the water column.
  float rear=1.-smoothstep(.0,.11,edge-max(abs(endPoint.x),abs(endPoint.z)));
  vec3 farSide=texture2D(uBackdrop,project(endPoint)).rgb;
  fog=mix(fog,fog*.64+farSide*vec3(.155,.18,.129),rear*.68);
  vec3 transmitted=found?hit.rgb:fog;
  float len=found?path:travel;
  vec3 tint=mix(vec3(.008,.196,.366),vec3(.014,.54,.631),smoothstep(-.32,.93,p.y));
  vec3 absorb=found?vec3(1.34,.566,.398):vec3(1.29,.681,.527);
  vec3 col=mix(tint,transmitted,exp(-absorb*len));
  col+=vec3(.12,.426,.372)*caustic(endPoint.xz+ray.xy*.36)*.38;
  return col;
}
vec3 skyInWater(vec3 d){
  vec3 v=uFrame*d;
  float x=dot(v,vec3(.891,0.,-.453));
  float y=v.y;
  // Intense, narrow reflections of broken daylight against the darker room.
  float window=strip(x+.112,.16,.152)*strip(y-.473,.029,.153);
  float tall=strip(x+.203,.053,.019)*strip(y-.61,.146,.11);
  float lintel=strip(y-.258,.014,.022)*strip(x+.17,.225,.12);
  float black=strip(y-.141,.035,.16);
  vec3 sky=mix(vec3(.071,.192,.238),vec3(.29,.488,.55),smoothstep(-.17,.73,y));
  sky+=pale*window*.61+warm*tall*1.06+pale*lintel*.53;
  sky+=vec3(.28,.65,.82)*strip(x-.29,.069,.168);
  sky*=1.-.24*black;
  vec2 pane=(vec2(x,y)-vec2(.121,.49))*mat2(.912,.41,-.41,.912);
  float reflection=softBox(pane,vec2(.148,.173),.054);
  float mullion=strip(pane.x-.036,.003,.022)+strip(pane.y-.011,.006,.02);
  sky+=vec3(.49,.645,.692)*reflection*(1.-sat(mullion));
  sky+=vec3(.461,.481,.452)*strip(pane.x+.224,.003,.027)*strip(pane.y-.12,.213,.042);
  return sky;
}

vec3 topLight(vec3 p,vec3 d,vec3 n,float approach,float wet,vec3 behind){
  vec3 incident=wet>.5?-n:n;
  float f=sat(dot(-d,incident));
  float fresnel=.026+.974*pow5(1.-f);
  vec3 bounce=reflect(d,incident);
  vec3 ray=refract(d,incident,.751);
  float lengthInside=max(.001,slab(p,1./ray,edge).y);
  vec3 col;
  if(wet>.5){
    vec3 gleam=vec3(.03,.31,.45)+vec3(.25,.55,.49)*caustic(p.xz);
    gleam+=vec3(.06,.33,.31)*smoothstep(.0,.51,n.x+n.z);
    col=mix(behind,gleam,max(fresnel,1.-smoothstep(.60,.71,f)));
  }else{
    col=submerged(p,ray,lengthInside);
    vec3 shine=skyInWater(bounce);
    // Diffuse daylight from the high window. Keep the fine mullion
    // reflections without tracing black bands across the quiet surface.
    float soft=(1.-smoothstep(.0,.32,uEnergy))*.48;
    shine=mix(shine,vec3(.27,.58,.67)+.39*vec3(.4,.69,.74)*sat(bounce.y),soft);
    col=mix(col,shine,min(.99,.105+fresnel));
    col+=.36*warm*pow(sat(dot(bounce,uSun)),110.);
    float sun=dot(uFrame*bounce,normalize(vec3(-.72,.565,-.78)));
    col+=vec3(1.,.945,.84)*pow(sat(sun),122.)*1.1;
    col+=pale*.12*line(approach,.052);
  }
  return col;
}

float microFoam(vec2 p,float amount){
  if(amount<.015)return 0.;
  // The first two scales break the foam into ribbons. A finer layer
  // picks out the lit side of individual bubbles as the ribbons stretch.
  vec2 warp = noise4(p*11.7 + vec2(.38,-.31)*uTime).rg-.5;
  vec2 uv = p + .051*warp + .011*sin(21.*p.yx+.78*uTime);
  vec4 bank = noise4(uv*vec2(24.,38.));
  vec4 bead = noise4(uv*vec2(123.,147.));
  float lace = 1.-smoothstep(.006,.114,abs(bank.r-.51));
  float clusterValue = .52*bank.g+.29*bead.b+.19*bank.b;
  float foam = smoothstep(.44,.81,clusterValue+.54*amount-.11);
  float veil = (.35+.63*bead.r)*foam + lace*.43;
  float rim=1.-smoothstep(.016,.11,abs(bead.g-.49));
  float lather=smoothstep(.15,.55,amount)*smoothstep(.23,.71,bank.g+.16*bead.w);
  return min(1.,veil+.23*lather+.14*lather*rim)*smoothstep(.032,.59,amount)*.96;
}

// A travelling drop stretches behind its head. The space it has just
// passed holds a thin refracting track. Velocity differs between columns.
vec3 dropLayer(vec3 col,vec2 p,float amount,float frequency){
  vec2 uv=p*frequency;
  vec4 column=textureLod(uNoise,(vec2(floor(uv.x),frequency)+.5)/256.,0.);
  float speed=.043+.31*column.x*column.x;
  uv.y=uv.y*.63+column.z*24.+uTime*frequency*speed;
  vec4 rnd=textureLod(uNoise,(floor(uv)+.5)/256.,0.);
  vec2 q=fract(uv)-.5;
  q.x+=.59*(rnd.x-.5)+.043*sin(uv.y*5.25+column.y*17.);
  q.y+=.21;
  float w=.037+.149*rnd.z*rnd.z;
  float stretch=.78+.48*column.x;
  float tail=smoothstep(.0,.13,q.y);
  vec2 local=q*vec2(1.+.8*tail,1./stretch)/w;
  float r=length(local);
  float mask=(1.-smoothstep(.73,1.14,r))*smoothstep(.18,.79,rnd.w)*amount;
  float glint=1.-smoothstep(.07,.55,length(local-vec2(-.26,.32)));
  float edge=smoothstep(.38,1.,r);
  float track=tail*line(q.x-min(.02,w*.29),.010+.11*w)*(1.-smoothstep(.11,.69,q.y));
  track*=amount*(1.-column.w*.84)*smoothstep(.37,.84,rnd.w);
  vec3 bead=mix(col,vec3(.026,.079,.084),.043+.49*edge);
  bead+=vec3(.126,.143,.151)*sat(local.y)*edge;
  bead+=mix(pale,vec3(.41,.725,.96),uNight)*(glint*1.24+max(0.,-local.y)*.65*edge);
  return mix(col,bead,mask)+vec3(.3,.6,.72)*track*.235;
}
vec3 glassFilm(vec3 bg,vec3 p,float dist){
  if(abs(p.y)>.956||dist<.003)return bg;
  bool front=abs(p.z)>abs(p.x);
  float x=front?p.x:p.z;
  float row=front?(p.z>0.?.125:.625):(p.x>0.?.375:.875);
  vec4 wet=texture2D(uWet,vec2(toField(vec2(x)).x,row));
  if(wet.w<p.y-.016)return bg;
  float slope=front?uFrame[0].y:uFrame[2].y;
  float h0=p.y-dist;
  float height=max(.0,wet.r-h0);
  vec2 uv=vec2(x+slope*(.92-p.y)*.33,p.y);
  float fresh=smoothstep(.04,.38,wet.b)*smoothstep(.026,.147,height);
  if(fresh>.001){
    // A very thin transparent layer leaves most of the view undisturbed.
    // The clearest signs of it are the reflected curls at the rim and
    // the fine streaks it leaves as gravity pulls it back to the sea.
    vec2 sampleAt=vec2(toField(vec2(x)).x,row);
    vec2 above=vec2(1.63/112.,0.);
    vec4 lo=texture2D(uWet,sampleAt-above), hi=texture2D(uWet,sampleAt+above);
    float level=.39*wet.x+.305*(lo.x+hi.x);
    float reach=max(.0,level-h0);
    float flux=smoothstep(.04,.51,wet.b+.13*max(.0,wet.g));
    vec2 slide=vec2(uv.x,uv.y+uTime*.173);
    vec4 bank=noise4(slide*vec2(10.2,4.6));
    vec4 streak=noise4(slide*vec2(48.,6.4)+bank.rg*1.6);
    vec2 bands=noise4(slide*vec2(118.,12.)+streak.rg).rg;
    float run=clamp(reach*(.7+.23*bank.y),.004,.26);
    float amount=dist/run;
    float rim=amount-.93+.11*streak.g+.045*bands.y;
    float tear=smoothstep(.34,.72,.68*bank.b+.47*streak.w+.09*bands.y+.44-amount*.57);
    float mask=tear*fresh*smoothstep(.003,.032,dist)*(1.-smoothstep(-.05,.05,rim));
    float lip=line(rim*run,.0022)*tear*fresh*smoothstep(.005,.04,dist);
    float stripe=smoothstep(.58,.88,.57*streak.x+.31*bands.y+.15*bank.w);
    vec2 bend=vec2(streak.r-.5,(bands.x-.5)*.51)+vec2(.17,slope)*stripe;
    vec2 screen=project(p)+bend*(.008+.017*flux);
    vec3 refracted=texture2D(uBackdrop,screen).rgb;
    float tilt=smoothstep(.15,.83,streak.z*.62+bank.r*.38);
    vec3 glint=mix(vec3(.84,.896,.902),vec3(.46,.656,.847),uNight);
    vec3 clear=mix(bg,refracted,.043+.065*stripe);
    clear*=1.-.091*bank.b-.064*stripe;
    clear+=glint*(.086*stripe+.019*bands.y);
    bg=mix(bg,clear,mask);
    bg*=1.-.064*lip;
    bg+=glint*lip*(.06+.29*tilt)*flux;
  }
  float coverage=smoothstep(-.008,.036,wet.w-p.y)*smoothstep(.013,.072,dist);
  vec3 drops=dropLayer(bg,uv,coverage,10.36);
  return dropLayer(drops,uv+vec2(17.,.016*uTime),coverage*.69,25.9);
}
