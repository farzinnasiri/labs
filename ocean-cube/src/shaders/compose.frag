varying vec2 vUv;
uniform sampler2D uScene;
uniform int uRimSamples;
uniform sampler2D uBackdrop;
uniform sampler2D uDrift;
uniform sampler2D uDepth;
uniform sampler2D uWave;
uniform vec3 uEye;
uniform vec4 uTaps[4];
uniform vec3 uCenter;
uniform vec2 uSize;
uniform vec2 uPan;
uniform mat3 uView;
uniform mat4 uClip;
uniform vec2 uFov;
uniform vec2 uRange;

const vec3 jade = vec3(.38,1.,.94);
const vec3 pale = vec3(.83,.99,1.);
const vec3 warm = vec3(1.,.95,.79);

float hash(vec2 p){
  vec3 q = fract(vec3(p.xyx)*.1031);
  q += dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float max3(vec3 p){return max(max(p.x,p.y),p.z);}
float min3(vec3 p){return min(min(p.x,p.y),p.z);}
float median3(vec3 p){return max(min(p.x,p.y),min(max(p.x,p.y),p.z));}
float edgeAt(vec3 p, float b){return b-median3(abs(p));}
vec2 slab(vec3 eye, vec3 inv, float b){
  vec3 q=-eye*inv;
  vec3 span=abs(inv)*b;
  return vec2(max3(q-span),min3(q+span));
}
vec3 glassNormal(vec3 p, float radius, float b){
  return normalize(sign(p)*max(abs(p)-b+radius,vec3(0.)));
}
vec2 project(vec3 p){
  vec4 c=uClip*vec4(p,1.);
  return c.xy/c.w*.5+.5;
}
float line(float d,float w){return exp(-abs(d)/w);}
float polished(float d,float w,float pixel){
  float spread=sqrt(w*w+.31*pixel*pixel);
  return w/spread*exp(-abs(d)/spread);
}
float strip(float d,float width,float blur){return 1.-smoothstep(width,width+blur,abs(d));}

// ROOM

vec3 glassFilm(vec3 bg,vec3 p,float dist);

vec2 interior(vec2 uv){return (uv-.5)*uSize/uInteriorSize+.5;}

vec3 terminate(vec3 eye,vec3 d,vec3 p,float wet,float dist){
  vec3 n=glassNormal(p,.009,edge);
  float l=edgeAt(p,edge);
  float sky=linstep(-1.,1.,p.y);
  float across=abs(n.x);
  float base=abs(n.y);
  vec3 dry=texture2D(uBackdrop,project(eye+d)).rgb*vec3(.987,.995,1.014);
  dry*=.948+.027*sky;
  dry+=vec3(.019,.032,.026)*(1.-base)*caustic(p.xz+p.y*.34);
  dry+=studio(reflect(d,n))*.048;
  vec3 waterCol=mix(vec3(.001,.043,.125),vec3(.025,.462,.664),sky*sky);
  waterCol+=vec3(.16,.68,.59)*pow(sky,6.);
  waterCol*=1.-across*.32;
  waterCol+=vec3(.25,.63,.54)*caustic(p.xz+p.y*.3)*.38;
  waterCol=mix(waterCol,vec3(.26,.45,.43),base*.78);
  waterCol*=mix(white,vec3(.18,.21,.38),uNight);
  // The grazing ray at a side wall sees a dim reflection of the reef.
  float glance=1.-smoothstep(.38,.72,abs(dot(d,n)));
  if(wet>.01 && glance>.0){
    vec3 bounce=reflect(d,n);
    float reach=min(1.13,slab(p,1./bounce,edge).y*.81);
    vec2 ghostUV=interior(project(p+bounce*reach));
    vec4 reflected=texture2D(uScene,ghostUV);
    vec3 mirror=reflected.rgb*vec3(.38,.61,.72);
    float strength=glance*smoothstep(.08,.81,reflected.a)*smoothstep(.0,.71,reach);
    waterCol=mix(waterCol,mirror,.39*strength);
  }

  float dh=p.y-sea(p.xz);
  vec3 col=mix(dry,waterCol,wet);
  col*=1.-.43*line(l,.019);
  col=mix(col,studio(reflect(d,n))*.51,.32*(line(l-.013,.003)+.7*line(l,.005)));
  col*=1.-.33*line(l-.035,.008);
  col+=pale*(.28*line(dh,.005)+.074*line(dh+.018,.01));
  if(wet<.5 && dh>.0)col=glassFilm(col,p,dh);
  return col;
}

// SURFACE



vec3 ocean(vec3 ro,vec3 rd,vec3 inner,vec2 uv,float start,float end){
  float level = sea(inner.xz);
  float dist = inner.y-level;
  float wet = 1.-smoothstep(-.002,.002,dist);
  vec4 surf = texture2D(uWave,interior(uv));
  bool hasSurface=surf.w>0. && surf.w>=start-.025 && surf.w<end+.025;
  vec3 ns=normalize(vec3(surf.x,1.,surf.y));
  vec3 top=ro+surf.w*rd;
  vec2 img=uv;
  // Screen-space projection of the weaker second bend, glass into water.
  // Limit parallax close to the floor and wet line where depth changes fast.
  if(wet>.0 && !hasSurface){
    vec3 wall=glassNormal(inner,.005,edge);
    vec3 bent=refract(rd,wall,.751);
    float reach=min(1.21,max(0.,end-start)*.68);
    float fade=smoothstep(.0,.22,-dist)*smoothstep(-.66,-.32,inner.y);
    vec2 shift=project(inner+bent*reach)-img;
    vec2 target=img+.106*fade*shift;
    // Near a vertical join, limit the bend to a fraction of the projected
    // distance to the join. World-space ramps can fold on a foreshortened
    // pane, producing a second copy of an eye as a fish swims past it.
    vec3 join=vec3(sign(inner.x)*edge,inner.y,sign(inner.z)*edge);
    float pixels=length((project(join)-vUv)*uSize);
    float offset=length((target-vUv)*uSize);
    float blend=1.-exp(-.30*pixels/(.5+offset));
    img=mix(vUv,target,blend);
  }
  float rings=0.;
  for(int i=0;i<4;i++){
    float age=uTaps[i].w;
    if(age<.75){
      vec3 v=inner-uTaps[i].xyz;
      float r=length(v);
      float lead=r-.048-age*1.17;
      float front=exp(-sq(lead/(.046+age*.068)));
      float amplitude=front*(1.-smoothstep(.0,.75,age));
      vec2 dir=project(uTaps[i].xyz)-uv;
      img+=dir*(amplitude*.095*sin(lead*57.)*wet);
      rings+=amplitude*(.17+.13*cos(lead*85.));
    }
  }
  vec4 pixel=texture2D(uScene,interior(img));
  float depth=texture2D(uDepth,interior(img)).x;
  float viewDistance = (uRange.x*uRange.y)/(uRange.y-depth*(uRange.y-uRange.x));
  float objDist=viewDistance*length(vec3((2.*img-1.+uPan)*uFov,1.));
  bool blocked = pixel.a>.05 && objDist<=end+.06 && objDist>start-.03;
  float hit=blocked?min(objDist,end):end;
  vec3 back=ro+rd*end;
  float waterLen=wet*max(0.,hit-start);
  float nearAlong=start;
  float farAlong=hit;
  float wetExit=wet;
  if(hasSurface && surf.w<hit+.012){
    if(wet>.5){
      waterLen=max(0.,surf.w-start);
      farAlong=surf.w;
      wetExit=0.;
    }else{
      waterLen=max(0.,hit-surf.w);
      nearAlong=surf.w;
      wetExit=1.;
    }
  }else hasSurface=false;
  vec3 bg;
  if(blocked)bg=pixel.rgb;
  else bg=terminate(ro,rd,back,wetExit,end);
  if(waterLen>.001){
    vec3 middle=ro+rd*(nearAlong+farAlong)*.5;
    float height=linstep(-1.,.60,middle.y);
    vec3 ambient=mix(vec3(.003,.060,.16),vec3(.017,.505,.73),pow(height,1.69));
    float glow=exp(-1.32*length(middle.xz+vec2(.58,.42)));
    ambient+=vec3(.036,.258,.25)*glow*height;
    // Integrate light shafts along the segment inside the water.
    float shafts=0.;
    float beams=0.;
    vec2 sideways=normalize(vec2(uEye.z,-uEye.x));
    for(int i=0;i<8;i++){
      vec3 pt=ro+rd*mix(nearAlong,farAlong,(float(i)+.5)*.125);
      vec2 uvLight=focusUV(pt);
      float projector=dot(uvLight,sideways);
      float fan=projector/(1.32-.19*pt.y);
      float ca=caustic(uvLight);
      shafts+=ca*.104;
      float bank=exp(-sq((fan-.125)*2.65));
      float ripple=noise(vec2(fan*15.+uTime*.22,uvLight.y*.85-uTime*.29));
      float stria=noise(vec2(fan*58.+ripple*1.7,uTime*.41));
      beams+=bank*(.07+.79*ripple*ripple+.28*stria*stria+ca*.78)*.125;
    }
    ambient+=vec3(.078,.39,.39)*shafts*(.5+.5*height);
    ambient*=mix(white,vec3(.25,.18,.39),uNight);
    float animal = blocked ? 1.-smoothstep(.43,.58,pixel.a) : 0.;
    float coral = blocked ? 1.-smoothstep(.73,.88,pixel.a) : 0.;
    // Red light disappears first. A longer path through the dim lower
    // channel merges far silhouettes into the in-scattered blue.
    float falloff=smoothstep(.44,1.82,waterLen)*(1.-.53*height);
    vec3 bottom=mix(vec3(.002,.047,.155),vec3(.002,.018,.091),uNight);
    ambient=mix(ambient,bottom,.65*falloff);
    vec3 absorption=vec3(.808-.472*coral,.492-.314*animal,.326-.195*animal);
    absorption+=falloff*vec3(.55,.35,.13);
    vec3 trans=exp(-absorption*waterLen);
    bg=bg*trans+ambient*(1.-trans);
    bg+=vec3(.038,.125,.11)*shafts*min(1.5,waterLen);
    float intensity=(.006+.205*height*height)*min(1.75,waterLen)*beams;
    bg+=mix(vec3(.73,1.04,.84),vec3(.09,.39,.87),uNight)*intensity*(1.-animal*.43);
    if(uNight>0.){
      float glow=texture2D(uLume,toField(inner.xz)).r;
      float crest=exp(-abs(dist)*4.3);
      bg+=vec3(.005,.302,.61)*crest*(.29+glow*.72)*uNight;
      bg+=vec3(.082,.069,.29)*glow*uNight*.22;
    }
  }
  if(hasSurface){
    bg=topLight(top,rd,ns,surf.w-start,wet,bg);
    float foam=surf.z<=1.?microFoam(top.xz,surf.z):0.;
    bg=mix(bg,vec3(.80,.977,.964),foam*.87);
    if(uNight>.0){
      float pulse=texture2D(uLume,toField(top.xz)).r;
      float ridge=pow(1.-sat(dot(-rd,ns)),4.36);
      float cap=caustic(top.xz+ns.xz*.19);
      float streak=.21*noise(top.xz*113.+ns.xz*9.)+.52*cap+.27*noise(top.xz*32.);
      vec3 midnight=bg*vec3(.16,.29,.61);
      midnight+=vec3(.003,.48,.95)*pulse*(.13+.61*ridge+streak);
      midnight+=vec3(.018,.73,.92)*(.29*ridge*ridge+foam*.57);
      bg=mix(bg,midnight,uNight);
    }
    if(uThermal.x>.0 || surf.z>1.003)bg=crystalline(bg,top,rd,ns,surf.z);
  }
  vec4 dust=texture2D(uDrift,interior(hasSurface?mix(uv,img,.22):img));
  bg=bg*(1.-dust.a)+dust.rgb;
  // Meniscus, refraction discontinuity, and the bright wet contact highlight.
  float meniscus=dist+.008;
  bg*=1.-.32*line(meniscus+.008,.006);
  bg+=vec3(.60,.97,1.)*(line(meniscus,.0025)*.53+.15*line(dist-.003,.009));
  if(abs(dist)<.078){
    vec4 wave=water(inner.xz);
    float collar=microFoam(vec2(inner.x+inner.z,inner.y),wave.a);
    bg=mix(bg,pale,collar*line(dist+.016,.033));
  }
  bg+=vec3(.022,1.1,1.36)*line(meniscus,.009)*uNight*.28;
  if(uThermal.x>.0)bg=iceLine(bg,inner,dist);
  return glassFilm(bg,inner,dist)+mix(vec3(.39,.92,.89),vec3(.06,2.24,2.49),uNight)*rings;
}

vec4 shadePixel(vec2 coord){
  float edgeSample=.0;
  vec2 screen=(coord*2.-1.);
  vec3 ro=uEye;
  vec3 rd=normalize(uView*vec3((screen+uPan)*uFov,-1.));
  vec2 hit=slab(ro,1./rd,1.);
  vec3 col;
  if(hit.y<=hit.x){
    col=oakDetail(texture2D(uBackdrop,coord).rgb,ro,rd);
  }else{
    vec3 outside=ro+rd*hit.x;
    float rim=max(0.,edgeAt(outside,1.));
    float coverage=1.;
    edgeSample=1.-step(.032,rim);
    vec3 face=step(vec3(.999997),abs(outside))*sign(outside);
    float px=2.*uFov.y*hit.x/max(.12,abs(dot(rd,face)))/uSize.y;
    vec3 normal=face;
    const float radius=.019;
    if(rim<radius){
      vec3 delta=max(abs(outside)-(1.-radius),vec3(0.));
      vec3 vel=rd*sign(outside)*step(vec3(1.-radius),abs(outside));
      float a=dot(vel,vel),halfB=dot(delta,vel);
      float disc=halfB*halfB-a*(dot(delta,delta)-radius*radius);
      float edgeDist=radius-sqrt(max(.0,dot(delta,delta)-halfB*halfB/max(.0001,a)));
      float span=2.*uFov.y*hit.x/uSize.y;
      coverage=smoothstep(-.64*span,.64*span,edgeDist);
      if(coverage<=.0||halfB>=0.){
        col=oakDetail(texture2D(uBackdrop,coord).rgb,ro,rd);
        return vec4(col*(1.022-.068*dot(screen,screen)),edgeSample);
      }
      outside+=rd*((-halfB-sqrt(max(0.,disc)))/max(a,.001));
      normal=glassNormal(outside,radius,1.);
    }
    vec3 ray=refract(rd,normal,1./1.492);
    vec2 inside=slab(outside,1./ray,edge);
    vec3 entrance=outside+max(0.,inside.x)*ray;
    vec2 uv=project(entrance);
    vec3 d=normalize(entrance-ro);
    vec2 seg=slab(ro,1./d,edge);
    vec3 refl=studio(reflect(rd,normal));
    float eyeAngle=sat(dot(-rd,normal));
    float F=.041+.959*pow5(1.-eyeAngle);
    if(inside.y>inside.x && seg.y>seg.x){
      vec3 inner=ro+d*seg.x;
      float innerRim=edgeAt(inner,edge);
      float thick=inside.x;
      col=ocean(ro,d,inner,uv,seg.x,seg.y);
      // Seen end on, the much longer path through the glass absorbs red.
      float path=thick+.19*line(innerRim,.028);
      col*=exp(-vec3(1.053,.333,.63)*path);
      col*=1.-.37*line(innerRim,.009);
      col+=refl*(.17*line(innerRim-.009,.003)+.13*line(innerRim,.002));
    }else{
      col=studio(ray)*vec3(.31,.628,.531);
      col+=texture2D(uBackdrop,coord).rgb*.36;
    }
    // The room occupies much more of a grazing face than a frontal one.
    col=mix(col,refl,min(.985,F));
    vec3 shineDir=uFrame*reflect(rd,normal);
    float side=abs(face.x);
    float topFace=abs(face.y);
    float paneAngle=abs(dot(rd,normal));
    float pathLength=.042/max(.079,paneAngle);
    col*=exp(-vec3(.26,.061,.17)*pathLength);
    col*=1.-.092*side-.031*topFace;
    if(rim<.16){
      // Catch a grazing internal image of the liquid against the second
      // facet. Along the corner the tint reverses at the actual waterline.
      vec3 planeDist=abs(outside);
      vec3 axis=step(vec3(.99995-rim),planeDist);
      vec3 adjacent=normalize(sign(outside)*max(axis-abs(face),vec3(.00001)));
      float border=line(rim-.036,.018);
      float wetCorner=1.-smoothstep(-.032,.04,outside.y-sea(outside.xz));
      vec3 second=reflect(ray,adjacent);
      vec3 internal=studio(second)*vec3(.293,.561,.451);
      vec2 reflectedUv=interior(project(outside+second*.49));
      vec4 echo=texture2D(uScene,reflectedUv);
      vec3 wetGlass=mix(vec3(.025,.176,.202),echo.rgb*vec3(.453,.71,.64),echo.a);
      internal=mix(internal,wetGlass,wetCorner*.72);
      col=mix(col,internal,border*.29);
      float walk=.375+.625*pow(sat(dot(normal,normalize(vec3(.121,.939,.333)))),2.);
      float stripeLight=.54+.36*sin(dot(outside,vec3(4.44,2.1,3.54))+.8*shineDir.y);
      vec3 stripGlass=mix(vec3(.61,.72,.631),vec3(.139,.452,.579),uNight);
      col+=stripGlass*(.16+.42*walk)*stripeLight*polished(rim-.034,.0032,px);
      float chamfer=polished(rim-.005,.0022,px);
      float bevel=polished(rim-.016,.0027,px);
      float corner=pow(sat(min3(abs(outside))),14.);
      float stripe=strip(shineDir.y-.16,.19,.24)*strip(shineDir.x+.44,.12,.19);
      float caught=smoothstep(.15,.83,dot(refl,vec3(.28,.61,.11)));
      // Grazing softbox kicks. The polished radius sees different strips of
      // light along its length, alternating between dark glass and silver.
      float sweep=smoothstep(.44,.9,stripeLight);
      col+=mix(vec3(.869,.939,.934),vec3(.49,.735,.883),uNight)
           *(.024+.69*sweep+.21*caught)*polished(rim-.013,.0034,px);
      col*=1.-.36*line(rim-.021,.0043)-.19*line(rim-.045,.0034);
      col*=1.-.39*line(rim,.010);
      col=mix(col,vec3(.028,.119,.092),(.34-.18*caught)*line(rim-.061,.008));
      col+=refl*(.57*chamfer+.32*bevel);
      col+=mix(vec3(.62,.741,.664),vec3(.33,.56,.67),uNight)*chamfer*(.12+.92*corner+.41*stripe);
      col+=warm*corner*polished(rim-.011,.0022,px)*(.33+.47*caught);
      col+=vec3(.25,.349,.26)*polished(rim-.063,.0022,px)*(.23+.75*caught);
    }
    float foot=outside.y+1.;
    if(foot<.089){
      float over=strip(outside.x+.39,.48,.47);
      col*=1.-.62*line(foot-.027,.013)-.21*line(foot-.064,.004);
      col+=vec3(.53,.73,.604)*line(foot-.039,.0025)*(.26+.52*over);
      col*=vec3(.94,.99,.96);
    }
    if(coverage<1.)col=mix(texture2D(uBackdrop,coord).rgb,col,coverage);
  }
  col*=1.022-.068*dot(screen,screen);

  return vec4(col,edgeSample);
}

// A window or mullion can cross the entire rounded bevel within one pixel.
// Resolve four subpixel samples only at the rim. Keep one ray everywhere else.
void main(){
  vec3 sum=vec3(0.);
  int count=1;
  vec2 offset=vec2(.375,.125);
  for(int i=0;i<5;i++){
    if(i>=count)break;
    vec2 shift=i==0?vec2(0.):offset/uSize;
    vec4 result=shadePixel(vUv+shift);
    if(i==0 && result.a>.5)count=uRimSamples;
    sum+=result.rgb;
    offset=count==3?-offset:vec2(-offset.y,offset.x);
  }
  gl_FragColor=vec4(sum/float(count),1.);
}
