uniform sampler2D uWet;
uniform mat4 uDiveClip;
uniform sampler2D uDiveScene;
uniform sampler2D uDiveDepth;

// Keep the image on one continuous refracted projection. Depth controls
// visibility and attenuation only, never the offset of a silhouette.
vec4 diveSample(vec2 uv,float start,float slope,float travel,float lod){
  float depth=texture2D(uDiveDepth,uv).r;
  float path=(depth-start)/slope;
  float visible=(1.-smoothstep(.992,1.,depth))*smoothstep(-.04,.04+.18*lod,path)
    *(1.-smoothstep(travel-.095-.13*lod,travel+.075+.11*lod,path));
  vec3 hit=textureLod(uDiveScene,uv,lod).rgb;
  vec3 shade=mix(vec3(.008,.309,.454),hit,exp(-vec3(.69,.31,.17)*max(.0,path)));
  return vec4(shade,1.)*visible;
}

vec3 submerged(vec3 p,vec3 ray,float travel){
  vec3 start=(uDiveClip*vec4(p,1.)).xyz*.5+.5;
  vec3 stepDir=(uDiveClip*vec4(ray,0.)).xyz*.5;
  vec2 uv=start.xy+stepDir.xy*(.78+.22*min(travel,1.35));
  // Blur over the footprint of a refracted pixel. Near a fold the
  // second projection no longer resolves a silhouette at all.
  float stretch=max(length(dFdx(uv)),length(dFdy(uv)))*704.;
  float activity=smoothstep(.04,.44,uEnergy);
  float lod=clamp(log2(max(1.,stretch))+.96*activity,0.,5.6);
  vec2 r=vec2(.00098,.00049)*(1.+lod);
  float slope=max(.001,stepDir.z);
  vec4 image=diveSample(uv,start.z,slope,travel,lod)*.32;
  image+=.17*(diveSample(uv+r,start.z,slope,travel,lod)+diveSample(uv-r,start.z,slope,travel,lod));
  r=vec2(-r.y,r.x);
  image+=.17*(diveSample(uv+r,start.z,slope,travel,lod)+diveSample(uv-r,start.z,slope,travel,lod));
  vec3 endPoint=p+ray*travel;
  float deep=1.-smoothstep(-.86,.46,endPoint.y);
  vec3 fog=mix(vec3(.025,.367,.471),vec3(.008,.162,.287),deep);
  vec3 farSide=texture2D(uBackdrop,project(endPoint)).rgb;
  fog=mix(fog,fog*.64+farSide*vec3(.155,.18,.129),.68*(1.-deep));
  vec3 col=image.rgb+fog*(1.-image.a);
  col=mix(col,fog,.16+.28*activity+.46*smoothstep(1.7,5.25,lod));
  col+=vec3(.075,.296,.29)*caustic(endPoint.xz+ray.xy*.36)*.13;
  return col;
}
vec3 skyInWater(vec3 p,vec3 d){
  vec3 v=uFrame*d;
  float glimmer=pow(sat(dot(v,normalize(uWindowRay))),52.);
  vec2 pane=paneAt(uFrame*p+uCenter,v);
  float daylight=opening(pane,.24)*(1.-.7*muntin(pane,.12));
  return vec3(.083,.184,.217)+pale*(.35*daylight+glimmer*.76);
}

vec3 topLight(vec3 p,vec3 d,vec3 n,float approach,float wet,vec3 behind){
  vec3 incident=wet>.5?-n:n;
  float f=sat(dot(-d,incident));
  float fresnel=.026+.974*pow5(1.-f);
  vec3 bounce=reflect(d,incident);
  // Short capillaries carry highlights, broad waves bend the scene below.
  float moving=smoothstep(.04,.44,uEnergy);
  vec2 swell=wind(p.xz*.49,uTime*.53)*.51;
  vec3 broad=normalize(vec3(swell.x,1.,swell.y));
  vec2 slope=water(p.xz).gb;
  vec3 swellNormal=normalize(vec3(slope.x,1.+length(slope)*.87,slope.y));
  vec3 transmitted=normalize(mix(broad,swellNormal,.23+.39*moving));
  float detail=smoothstep(.025,.25,length(n.xz-slope));
  vec3 ray=refract(d,normalize(mix(transmitted,n,.089+.21*detail)),.534);
  float lengthInside=max(.001,slab(p,1./ray,edge).y);
  vec3 col;
  if(wet>.5){
    vec3 gleam=vec3(.03,.31,.45)+vec3(.25,.55,.49)*caustic(p.xz);
    gleam+=vec3(.06,.33,.31)*smoothstep(.0,.51,n.x+n.z);
    col=mix(behind,gleam,max(fresnel,1.-smoothstep(.60,.71,f)));
  }else{
    col=submerged(p,ray,lengthInside);
    if(uReflections>0.){
    vec3 reflection=reflect(d,normalize(mix(broad,n,.38+.39*moving)));
    vec3 shine=skyInWater(p,reflection);
    // Short waves reflect narrow patches of the bright upper window.
    float flash=exp(-sq(((uFrame*bounce).y-.51)/.113));
    shine+=vec3(.69,.86,.92)*flash*smoothstep(.049,.31,length(n.xz));
    col=mix(col,shine,uReflections*min(.84,fresnel*(.87-.32*moving)));
    float sun=dot(uFrame*bounce,normalize(uWindowRay));
    col+=uReflections*warm*1.2*pow(sat(sun),390.);
    }
    col+=pale*.082*line(approach,.034);
  }
  return col;
}

float microFoam(vec2 p,float amount){
  if(uSplashes==0. || amount<.015)return 0.;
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
  float film=smoothstep(.15,.83,amount)*smoothstep(.28,.61,clusterValue);
  return min(1.,.52*lace+.82*rim+.09*veil)*film;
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
  if(uSplashes==0. || abs(p.y)>.956||dist<.003)return bg;
  vec3 original=bg;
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
  return mix(original,dropLayer(drops,uv+vec2(17.,.016*uTime),coverage*.69,25.9),uSplashes);
}
