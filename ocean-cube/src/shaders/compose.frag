varying vec2 vUv;
uniform sampler2D uScene;
uniform int uRimSamples;
uniform int uBeamSteps;
uniform sampler2D uBackdrop;
uniform sampler2D uDrift;
uniform sampler2D uDepth;
uniform sampler2D uWave;
uniform vec3 uEye;

uniform vec3 uCenter;
uniform vec2 uSize;
uniform vec2 uInteriorScale;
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
float strip(float d,float width,float blur){return 1.-smoothstep(width,width+blur,abs(d));}

// ROOM

vec3 glassFilm(vec3 bg,vec3 p,float dist);
float microFoam(vec2 p,float amount);

vec2 interior(vec2 uv){return (uv-.5)*uInteriorScale+.5;}

vec3 terminate(vec3 eye,vec3 d,vec3 p,float wet,float dist){
  vec3 n=glassNormal(p,.009,edge);
  float l=edgeAt(p,edge);
  float sky=linstep(-1.,1.,p.y);
  float across=abs(n.x);
  float base=abs(n.y);
  vec3 dry=texture2D(uBackdrop,project(eye+d)).rgb*vec3(.987,.995,1.014);
  dry*=.948+.027*sky;
  dry+=vec3(.019,.032,.026)*(1.-base)*caustic(p.xz+p.y*.34);
  if(uReflections>0.)dry+=studio(reflect(d,n))*.048*uReflections;
  vec3 waterCol=mix(vec3(.001,.043,.125),vec3(.025,.462,.664),sky*sky);
  waterCol+=vec3(.16,.68,.59)*pow(sky,6.);
  waterCol*=1.-across*.32;
  waterCol+=vec3(.25,.63,.54)*caustic(p.xz+p.y*.3)*.38;
  waterCol=mix(waterCol,vec3(.26,.45,.43),base*.78);
  waterCol*=mix(white,vec3(.18,.21,.38),uNight);
  // The grazing ray at a side wall sees a dim reflection of the reef.
  float glance=1.-smoothstep(.38,.72,abs(dot(d,n)));
  if(wet>.01 && glance>.0 && uReflections>0.){
    vec3 bounce=reflect(d,n);
    float reach=min(1.13,slab(p,1./bounce,edge).y*.81);
    vec2 ghostUV=interior(project(p+bounce*reach));
    vec4 reflected=texture2D(uScene,ghostUV);
    vec3 mirror=reflected.rgb*vec3(.38,.61,.72);
    float strength=glance*smoothstep(.08,.81,reflected.a)*smoothstep(.0,.71,reach);
    waterCol=mix(waterCol,mirror,.39*strength*uReflections);
  }

  vec4 edgeWave=water(p.xz);
  float dh=p.y-edgeWave.r;
  float wall=1.-base;
  float submerged=1.-smoothstep(-.004,.003,dh);
  float reach=max(0.,-dh);
  float glow=exp(-reach*5.2);
  waterCol*=.69+.31*glow;
  waterCol+=vec3(.035,.249,.36)*glow*(.5+.32*caustic(p.xz))*(1.-.7*uNight);
  vec3 col=mix(dry,waterCol,mix(wet,submerged,wall));
  col*=1.-.23*line(l,.025);


  vec3 unlit=col;
  if(wall>.1 && abs(dh)<.12){
    float foam=microFoam(vec2(p.x+p.z,p.y),edgeWave.a);
    col=mix(col,pale,foam*line(dh+.025,.053)*.84);
    col+=pale*(.64*line(dh-.002,.0042)+.18*line(dh+.018,.015))*(1.-.49*uNight);
  }
  if(wall>.1 && dh>.0)col=glassFilm(col,p,dh);
  return mix(col,unlit,smoothstep(.845,.945,p.y));
}

// SURFACE



// Small features under the rounded vertical edge compress to less than
// one pixel. Integrate along its tangent before the final Fresnel blend.
vec4 ribbon(vec2 uv,vec2 axis){
  vec4 c=texture2D(uScene,uv)*.18;
  for(int i=1;i<=4;i++){
    vec2 delta=axis*float(i);
    c+=(texture2D(uScene,uv-delta)+texture2D(uScene,uv+delta))*(.165-.025*float(i));
  }
  return c;
}

vec3 ocean(vec3 ro,vec3 rd,vec3 inner,vec2 uv,float start,float end,float focus,float shoulder){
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
    float pixels=length((project(join)-uv)*uSize);
    float offset=length((target-uv)*uSize);
    float blend=1.-exp(-.30*pixels/(.5+offset));
    img=mix(uv,target,blend);
  }
  vec4 pixel=texture2D(uScene,interior(img));
  float softened=focus*smoothstep(.018,.105,-dist);
  if(softened>.001){
    vec2 axis=(project(inner+vec3(0.,.012,0.))-uv)*uInteriorScale;
    vec4 blur=ribbon(interior(img),axis);
    // Keep an isolated fish from painting the full width of the corner.
    pixel.rgb=mix(pixel.rgb,blur.rgb,softened);
    pixel.a*=1.-softened*(1.-smoothstep(.06,.29,blur.a));
  }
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
    float stride=1./float(uBeamSteps);
    vec3 start=ro+rd*nearAlong, delta=rd*waterLen;
    vec3 shadowPos=(uLightClip*vec4(start,1.)).xyz*.5+.5;
    vec3 shadowStep=(uLightClip*vec4(delta,0.)).xyz*.5;
    // The sample phase is fixed to the screen. A restrained jitter breaks
    // up depth bands without a random flicker from one frame to the next.
    float phase=.5+.092*(hash(gl_FragCoord.xy)-.5);
    vec3 surface=toSurface(start);
    vec3 span=toSurface(start+delta)-surface;
    vec2 windowStart=incoming(surface);
    vec2 windowSpan=incoming(surface+span)-windowStart;
    if(uBeams>0.)for(int i=0;i<18;i++){
      if(i>=uBeamSteps)break;
      float t=(float(i)+phase)*stride;
      vec3 pt=start+t*delta;
      vec3 projected=shadowPos+t*shadowStep;
      float visible=1.;
      if(uShadows>0.){
      float blocker=1.-textureLod(uCasters,projected.xy,1.3).a;
      visible=smoothstep(-.012,.003,blocker-projected.z);
      float softDepth=1.-textureLod(uCasters,projected.xy,3.56).a;
      visible=mix(visible,smoothstep(-.024,.027,softDepth-projected.z),.74);
      visible=mix(1.,visible,uShadows);
      }
      vec2 q=surface.xz+span.xz*t;
      float depth=sat((.6-pt.y)*.71);
      float focus=textureLod(uFoci,q/3.6+.5,2.51+depth*1.54).r;
      float field=textureLod(uFoci,q/3.6+.5,4.87).r;
      float aperture=1.-smoothstep(.66,1.14,max(abs(q.x),abs(q.y)));
      float power=(.149+2.35*smoothstep(.138,.204,field))*aperture;
      float light=sunlight(windowStart+t*windowSpan);
      power*=light*mix(2.31,3.12,uNight);
      shafts+=focus*visible*stride*(.35+light);
      beams+=visible*power*(.16+focus*3.1)*(1.-depth*.74)*stride;
    }
    shafts*=uBeams;
    beams*=uBeams;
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
    float intensity=(.19+.45*height)*min(1.52,waterLen)*beams/(1.+.47*beams);
    bg+=mix(vec3(.73,1.04,.84),vec3(.27,.72,1.36),uNight)*intensity*(1.-animal*.43);
    if(uNight>0.){
      float glow=texture2D(uLume,toField(inner.xz)).r;
      float crest=exp(-abs(dist)*4.3);
      bg+=vec3(.005,.302,.61)*crest*(.29+glow*.72)*uNight;
      bg+=vec3(.082,.069,.29)*glow*uNight*.22;
    }
  }
  if(hasSurface){
    bg=topLight(top,rd,ns,surf.w-start,wet,bg);
    // Even from the dry side the final surface sample may be on
    // the back pane. Lay the meniscus on that actual last triangle.
    float margin=edge-max(abs(top.x),abs(top.z));
    if(margin<.19 && wet<.5 && uThermal.x<.97){
      float tide=exp(-max(0.,margin)*16.);
      vec4 wallWave=water(top.xz);
      float froth=microFoam(top.xz,wallWave.a);
      float shimmer=.36+.64*noise(top.xz*26.+uTime*.13);
      bg+=vec3(.023,.155,.238)*tide*shimmer;
      bg+=pale*(.64*shimmer*line(margin,.009)+.57*froth*tide)*(1.-.7*uNight);
    }
    float foam=surf.z<=1.?microFoam(top.xz,surf.z):0.;
    bg=mix(bg,vec3(.80,.977,.964),foam*.87*uSplashes);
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
    float pool=sunlight(incoming(top));
    bg+=uLight*skyColor()*pool*(.14+.34*caustic(top.xz))*(1.-.76*uThermal.x);
    if(uThermal.x>.0 || surf.z>1.003)bg=crystalline(bg,top,rd,ns,surf.z);
  }
  if(wet<.5 && uBeams>.0){
    float dryLength=max(0.,min(hasSurface?surf.w:hit,hit)-start);
    vec3 dry=inner+rd*dryLength*.5;
    float light=sunlight(incoming(dry));
    bg+=uBeams*uLight*skyColor()*light*min(1.,dryLength)*.22;
  }
  vec4 dust=texture2D(uDrift,interior(hasSurface?mix(uv,img,.22):img));
  // The lens along the front of the lid can stretch one bubble over
  // its entire thickness. Fade unresolved particles at that radius.
  bg=mix(bg,bg*(1.-dust.a)+dust.rgb,(1.-softened)*(1.-shoulder));
  // Only the side walls carry a wet film. Looking through the lid,
  // the projected contact line otherwise expands into a bright sheet.
  if(inner.y>.90 && level>.90){
    float contact=smoothstep(.90,.953,level)*smoothstep(.90,.95,inner.y);
    vec3 fill=mix(vec3(.026,.26,.33),vec3(.01,.096,.21),uNight);
    bg=mix(bg,fill+bg*.33,contact*.68);
  }
  if(inner.y>=edge-.001)return bg;
  vec3 dry=bg;
  // Meniscus, refraction discontinuity, and the bright wet contact highlight.
  float lip=.003+.006*noise(inner.xz*14.+uTime*.43);
  float meniscus=dist-lip;
  float bead=exp(-sq((dist-.0055)/.0078));
  vec3 rimLight=mix(vec3(.33,.731,.771),vec3(.046,.531,.746),uNight);
  bg=mix(bg,rimLight,bead*(.46+.33*noise(inner.xz*14.))*(1.-.72*focus));
  bg+=pale*(1.-.82*focus)*line(meniscus,.0031)*(.081+.48*noise(inner.xz*21.))*(1.-uNight*.63);
  if(abs(dist)<.078 && uSplashes>0.){
    vec4 wave=water(inner.xz);
    float collar=microFoam(vec2(inner.x+inner.z,inner.y),wave.a);
    bg=mix(bg,pale,uSplashes*collar*line(dist+.016,.033));
  }
  bg+=vec3(.022,1.1,1.36)*line(meniscus,.009)*uNight*.28;
  if(uThermal.x>.0)bg=iceLine(bg,inner,dist);
  return mix(glassFilm(bg,inner,dist),dry,smoothstep(edge-.043,edge-.002,inner.y));
}

// Closest approach of the viewing ray to a bundle of parallel rays.
// Truncate the soft cross-section at the glass and tabletop. This gives
// a little airborne scatter without another volume march.
float scatter(vec3 eye,vec3 view,vec3 axis,float cut,float signAlong){
  float cosine=dot(view,axis);
  float t=(cosine*dot(eye,axis)-dot(eye,view))/max(.001,1.-cosine*cosine);
  vec3 p=eye+view*t;
  float along=dot(p,axis);
  float visible=smoothstep(-.28,.31,cut-t)*smoothstep(-.15,.42,signAlong*along);
  if(visible<.001)return 0.;
  float r=dot(eye,normalize(cross(view,axis)));
  float band=exp(-sq(r/.58))*.37+exp(-sq((r+.08)/.145))*.48+exp(-sq((r-.16)/.073))*.26;
  band+=.19*exp(-sq((r+.31)/.036))+.11*exp(-sq((r-.28)/.025));
  return band*visible;
}

vec3 airLight(vec3 ro,vec3 rd,float cut){
  vec3 view=uFrame*rd;
  vec3 eye=uFrame*ro+uCenter;
  vec3 axis=normalize(uWindowRay);
  float limit=(-1.-eye.y)/min(-.001,view.y);
  limit=min(limit,cut);
  float start=scatter(eye-vec3(0.,.57,0.),view,axis,limit,1.);
  // Fade at the window so the shaft cannot continue up the wall.
  vec2 eyePlan=roomPlan(eye.xz), viewPlan=roomPlan(view.xz);
  float crossWindow=(uWindow.z-eyePlan.y)/min(-.001,viewPlan.y);
  start*=smoothstep(-.35,.49,uWindow.y-(eye.y+crossWindow*view.y));
  // Back-project the centre of the window bundle to the mean water
  // plane, then trace it to the downstream face.
  vec3 surface=transpose(uFrame)*(vec3(0.,.57,0.)+axis*(uCenter.y+.57*uFrame[1].y-.57)/axis.y-uCenter);
  vec2 section=slab(surface,-1./uSun,1.);
  vec3 exitPoint=surface-uSun*section.y;
  float clear=smoothstep(.03,.47,section.y)*smoothstep(-1.,-.66,exitPoint.y);
  clear*=smoothstep(.0,.32,section.y-max(0.,section.x));
  float end=scatter(ro-exitPoint,rd,exitRay(),limit,-1.)*clear;
  return skyColor()*start*.29+transmittedColor()*end*.16*(1.-uThermal.x*.76);
}

vec4 shadePixel(vec2 coord,out float softness){
  softness=0.;
  float edgeSample=.0;
  vec2 screen=(coord*2.-1.);
  vec3 ro=uEye;
  vec3 rd=normalize(uView*vec3((screen+uPan)*uFov,-1.));
  vec2 hit=slab(ro,1./rd,1.);
  float stop=100.;
  vec3 col;
  if(hit.y<=hit.x){
    col=oakDetail(texture2D(uBackdrop,coord).rgb,ro,rd);
  }else{
    vec3 outside=ro+rd*hit.x;
    float rim=max(0.,edgeAt(outside,1.));
    float coverage=1.;
    edgeSample=1.-step(.074,rim);
    vec3 face=step(vec3(.999997),abs(outside))*sign(outside);
    vec3 normal=face;
    const float radius=.072;
    if(rim<radius){
      vec3 offset=abs(outside)-(1.-radius);
      vec3 delta=max(offset,vec3(0.));
      vec3 vel=rd*sign(outside)*step(vec3(0.),offset);
      float a=dot(vel,vel),halfB=dot(delta,vel);
      float disc=halfB*halfB-a*(dot(delta,delta)-radius*radius);
      float t=(-halfB-sqrt(max(0.,disc)))/max(a,.001);
      float edgeDist=radius-sqrt(max(.0,dot(delta,delta)-halfB*halfB/max(.0001,a)));
      float span=2.*uFov.y*hit.x/uSize.y;
      // At a corner a ray can leave the spherical cap for a cylinder
      // before reaching the glass. Re-evaluate the active axes there.
      if(min3(offset)>-.18){
        t=0.;
        for(int i=0;i<6;i++){
          vec3 q=outside+rd*t;
          vec3 s=sign(q)*max(abs(q)-(1.-radius),vec3(0.));
          float len=length(s);
          float approach=-dot(rd,s)/max(.001,len);
          edgeDist=radius-len;
          if(approach<=0.||edgeDist>-.000002)break;
          t+=min(.14,-edgeDist/max(.015,approach));
        }
        edgeDist+=.65*span;
      }
      coverage=smoothstep(-.64*span,.64*span,edgeDist);
      if(coverage<=.0||halfB>=0.){
        col=oakDetail(texture2D(uBackdrop,coord).rgb,ro,rd);
        col+=uBeams*uLight*airLight(ro,rd,stop);
        return vec4(col*(1.022-.068*dot(screen,screen)),edgeSample);
      }
      outside+=rd*t;
      normal=glassNormal(outside,radius,1.);
    }
    stop=length(outside-ro);
    float vertical=1.-smoothstep(.86,.939,abs(outside.y));
    float focus=vertical*(1.-smoothstep(.058,.148,rim));
    float lid=smoothstep(.855,.97,outside.y)*(1.-smoothstep(.062,.134,rim));
    softness=max(focus*mix(.61,.88,smoothstep(-.91,-.6,outside.y)),lid*(.19+.56*uThermal.x));
    vec3 optical=normalize(mix(face,normal,smoothstep(.0,.034,radius-rim)));
    vec3 ray=refract(rd,optical,1./1.492);
    // A flat sheet has little parallax. Keep the two sides of the
    // refracted ice image registered under the lid.
    ray=normalize(mix(ray,rd,.47*uThermal.x*smoothstep(.74,.97,outside.y)));
    // Map the whole scene, including the depth and surface passes, into
    // the inner cavity. Its bottom sits on a double thickness of glass.
    const vec3 center=vec3(0.,.056,0.);
    const vec3 scale=vec3(.888,.832,.888)/edge;
    vec3 origin=(outside-center)/scale;
    vec3 through=ray/scale;
    vec2 inside=slab(origin,1./through,edge);
    vec3 bounce=reflect(rd,normal);
    vec3 refl=uReflections>0.?studio(bounce):vec3(0.);
    float F=.038+.962*pow5(1.-sat(dot(-rd,normal)));
    float path=inside.x;
    // Ease the transition as the dominant inner plane switches. The
    // projection otherwise changes slope abruptly along the inner seam.
    if(rim<.19){
      vec3 nearPlane=-origin/through-edge/abs(through);
      float gap=path-median3(nearPlane);
      path+=.025*sq(max(0.,1.-gap/.10))*(1.-smoothstep(.125,.19,rim));
    }
    vec3 entry=origin+through*path;
    vec3 n=glassNormal(entry,.041,edge);
    float incidence=-dot(n,normalize(through));
    if(inside.y>inside.x && incidence>.18){
      vec2 uv=project(entry);
      vec3 d=normalize(entry-ro);
      vec2 seg=slab(ro,1./d,edge);
      vec3 inner=ro+d*seg.x;
      col=ocean(ro,d,inner,uv,seg.x,seg.y,focus,lid);
      // Through the crown the displaced surface is seen at a grazing
      // angle. Resolve its footprint across the far waterline before
      // adding the sharp highlights of the glass itself.
      if(outside.y>.88){
        vec3 far=ro+d*seg.y;
        float depth=sea(far.xz)-far.y;
        float spread=mix(1.,.43,smoothstep(.255,.416,-d.y));
        float cover=smoothstep(-.039,.078,depth/spread);
        float detail=smoothstep(.061,.227,depth/spread);
        vec3 room=texture2D(uBackdrop,uv).rgb*vec3(.94,.97,.99);
        vec3 tint=mix(vec3(.022,.226,.324),vec3(.032,.116,.242),uNight);
        tint=mix(tint,vec3(.156,.322,.401)*(1.-.6*uNight),uThermal.x);
        vec3 diffuse=mix(room,tint,cover*.54);
        float crown=smoothstep(.88,.928,outside.y);
        // The turning edge is a strong cylindrical lens. Preserve
        // broad colours there, suppress a second stretched silhouette.
        float resolved=.89-.24*smoothstep(.37,.84,normal.y)-.54*lid;
        col=mix(col,diffuse,crown*(1.-detail*resolved));
        float submerged=smoothstep(.88,.954,sea(entry.xz))*smoothstep(.85,.947,entry.y);
        col=mix(col,tint+col*.39,.56*submerged*crown);
      }
      // The dry shoulder has a second glass/air interface.
      if(uReflections>0.){
      float critical=mix(.449,.741,smoothstep(-.018,.032,entry.y-sea(entry.xz)));
      float mirror=1.-smoothstep(critical-.105,critical+.058,incidence);
      vec3 back=reflect(normalize(through),n);
      vec3 ghost=min(studio(back),vec3(.94,1.08,1.1));
      col=mix(col,ghost*.39+col*.56,uReflections*.72*mirror);
      }
    }else{
      // Through a rounded corner or the sole the first ray can miss the
      // cavity. Follow it to the opposite face and trace its internal echo.
      path=slab(outside,1./ray,1.).y;
      vec3 far=outside+ray*path;
      vec3 backNormal=glassNormal(far,.073,1.);
      vec3 second=reflect(ray,backNormal);
      float reach=min(.86,slab(far,1./second,1.).y*.64);
      vec3 sampleAt=clamp((far+second*reach-center)/scale,vec3(-edge),vec3(edge));
      vec2 reflected=interior(project(sampleAt));
      vec4 coral=texture2D(uScene,reflected);
      float below=1.-smoothstep(-.85,-.71,outside.y);
      if(below>.0)coral=mix(coral,ribbon(reflected,vec2(.003,.005)),below*.77);
      vec3 transmitted=texture2D(uBackdrop,project(far)).rgb;
      float waterline=1.-smoothstep(-.018,.018,sampleAt.y-sea(sampleAt.xz));
      vec3 tide=mix(transmitted,mix(vec3(.021,.164,.203),vec3(.082,.49,.537),sat(.51+second.x*.57)),waterline);
      tide*=.65+.47*smoothstep(-.76,.56,sampleAt.y)+.41*caustic(sampleAt.xy+sampleAt.z*.5);
      tide=mix(tide,coral.rgb,(.78-.41*below)*smoothstep(.03,.38,coral.a));
      vec3 escapeRay=refract(ray,-backNormal,1.492);
      col=mix(tide*.71+studio(second)*.23,transmitted,.73*step(.01,dot(escapeRay,escapeRay)));
      // Near the top, the short path through dry glass mostly sees
      // the far wall, with a much fainter reflected image of the sea.
      col=mix(col,transmitted*vec3(.67,.84,.91)+vec3(.021,.055,.073)*(1.-.6*uNight),
        smoothstep(.71,.95,outside.y)*.71);
      float sole=1.-smoothstep(-.935,-.73,outside.y);
      vec3 foot=texture2D(uBackdrop,mix(coord,project(far),.14)).rgb;
      float horizon=exp(-sq((outside.y+.856)/.074));
      foot=foot*vec3(.54,.78,.91)+vec3(.027,.083,.101)*(.53+.62*horizon)*(1.-.58*uNight);
      col=mix(col,foot,sole*.97);
    }
    col*=exp(-vec3(.54,.158,.218)*max(0.,path-.105));
    if(outside.y<-.657){
      float boundary=1.-smoothstep(-.788,-.657,outside.y);
      // The thick sole carries a displaced image of the oak, including
      // the narrow second reflection from its inside bevel.
      vec3 originRoom=uFrame*outside+uCenter;
      vec3 down=uFrame*ray;
      float gap=clamp((-1.-originRoom.y)/min(-.085,down.y),0.,1.4);
      vec2 grain=roomPlan(originRoom.xz+down.xz*gap);
      vec3 wood=oak(grain)*vec3(.368,.515,.627);
      float angle=1.-smoothstep(-.44,-.06,down.y);
      float shine=exp(-sq((outside.y+.913)/.053));
      vec3 reflected=texture2D(uBackdrop,coord).rgb*vec3(.53,.73,.96);
      vec3 clear=mix(reflected,wood,.73*angle)+vec3(.004,.056,.078)*(.62+.52*shine);
      clear+=vec3(.15,.23,.26)*(.44*line(outside.y+.957,.004)+.19*line(outside.y+.931,.009));
      col=mix(col,clear*mix(white,vec3(.31,.47,.59),uNight),boundary*.93);
    }
    // Two interfaces define the thickness of the sealed top. Project
    // the window from the actual specular hit, fixed in room space.
    float top=smoothstep(.47,.98,normal.y);
    if(top>.0){
      vec3 light=uFrame*bounce;
      vec3 at=uFrame*outside+uCenter;
      vec2 pane=paneAt(at,light);
      float sky=opening(pane,.098)*(1.-.83*muntin(pane,.037));
      vec3 key=mix(vec3(.88,.945,.99),vec3(.24,.57,1.04),uNight);
      vec3 window=key*(.12+.15*opening(pane,1.25)+sky*.57);
      // Sky reflected from above the window remains visible when the
      // top turns toward the viewer and the pane goes out of sight.
      window+=key*.26*smoothstep(.15,.83,light.y);
      refl=mix(refl,window,top*smoothstep(.19,.62,-roomPlan(light.xz).y));
      vec2 q=abs(outside.xz)-.846;
      float border=length(max(q,0.))+min(0.,max(q.x,q.y))-.045;
      float back=.43+.57*sat(dot(outside,transpose(uFrame)*normalize(uWindowRay)));
      float thickness=smoothstep(-.01,.018,border);
      float lampFalloff=smoothstep(.12,.95,roomPlan(at.xz).x);
      col+=uNight*uReflections*top*lampFalloff*vec3(.083,.043,.017)*(.28+thickness);
      col*=1.-top*(.24*line(border,.01)+.09*thickness);
      float seam=.39*line(border-.009,.006)+.104*line(border+.017,.009);
      col+=top*key*(.031+.072*thickness+back*seam);
      col+=top*vec3(.016,.064,.084)*(1.-.7*uNight)*(.64+.36*light.y);
      F=mix(F,min(.64,F*1.14+.027),top);
    }
    col=mix(col,refl,F*uReflections);
    vec3 beforeKey=col;
    if(uLight>.0){
      // The window hits the rear edge first. Its lit bevel is visible
      // through the dry upper chamber, even with the near face in shade.
      if(outside.y>.53){
        vec3 far=ro+rd*hit.y;
        float dry=smoothstep(.03,.24,far.y-sea(far.xz));
        vec2 gate=incoming(far);
        float beam=sunlight(gate);
        float rimGlow=exp(-max(0.,edgeAt(far,1.))*14.);
        float sunward=sat(dot(uFrame*glassNormal(far,.09,1.),normalize(uWindowRay)));
        col+=uLight*skyColor()*beam*dry*sunward*(.19+.44*rimGlow)*smoothstep(.53,.82,outside.y);
      }
      vec3 roomN=uFrame*normal;
      float lit=dot(roomN,normalize(uWindowRay));
      if(lit>.0){
        float beam=sunlight(incoming(outside));
        float scatter=.43+2.18*exp(-rim*24.)+.78*line(rim-.109,.012);
        col+=uLight*skyColor()*lit*beam*scatter;
      }
      float outgoing=smoothstep(.0,.63,-dot(normal,exitRay()));
      if(outgoing>.0){
        vec3 source=toSurface(outside);
        float beam=sunlight(incoming(source))*(1.-smoothstep(.72,1.19,max(abs(source.x),abs(source.z))));
        float wet=smoothstep(.0,.29,sea(outside.xz)-outside.y);
        float grit=textureLod(uFoci,source.xz/3.6+.5,1.65).r;
        float bevel=.13+.63*exp(-rim*22.)+.49*line(outside.y+.772,.068);
        col+=uLight*transmittedColor()*beam*outgoing*wet*bevel*(.63+grit*3.)*(1.-.56*uThermal.x);
      }
    }
    // Glancing sky light falls across the crown and into the curved fillet.
    float crown=smoothstep(.57,.98,normal.y)*smoothstep(.03,.28,normal.x);
    col+=pale*crown*.083*(1.-uNight*.45);
    if(rim<radius && uReflections>0.){
      vec3 glint=uFrame*bounce;
      // The soft shoulder and the small bright core share a light direction.
      float key=pow(sat(dot(normalize(uWindowRay),glint)),41.);
      float rail=exp(-sq((glint.y-.67)/.067))*smoothstep(-.25,.84,-glint.x);
      key+=rail*.63;
      float side=exp(-sq((glint.x-.378)/.081))*smoothstep(.15,.83,glint.z);
      float fill=exp(-sq((glint.z+.49)/.19))*smoothstep(.03,.28,length(normal-face));
      fill+=2.1*exp(-sq((glint.y-.14)/.052))*smoothstep(.25,.68,normal.y)*smoothstep(.02,.52,normal.x);
      vec3 keyColor=mix(vec3(.91,.87,.802),vec3(.132,.368,.691),uNight);
      col+=uReflections*keyColor*key;
      vec3 at=uFrame*outside+uCenter;
      vec2 delta=vec2(3.82,-7.4)-roomPlan(at.xz);
      vec3 lamp=normalize(vec3(delta.x,-.11-at.y,delta.y));
      vec2 r=roomPlan(glint.xz);
      col+=uNight*uReflections*vec3(.81,.394,.156)*exp(-125.*(1.-dot(lamp,vec3(r.x,glint.y,r.y))));
      col+=uReflections*pale*(.79*side+.16*fill)*(1.-uNight*.45);
    }
    softness*=1.-smoothstep(.046,.27,max3(col-beforeKey));
    if(coverage<1.)col=mix(texture2D(uBackdrop,coord).rgb,col,coverage);
  }
  if(uBeams*uLight>.0)col+=uBeams*uLight*airLight(ro,rd,stop);
  col*=1.022-.068*dot(screen,screen);

  return vec4(col,edgeSample);
}

// A window or mullion can cross the entire rounded bevel within one pixel.
// Resolve four subpixel samples only at the rim. Keep one ray everywhere else.
void main(){
  vec3 sum=vec3(0.);
  int count=1;
  float soft=0.;
  vec2 offset=vec2(.375,.125);
  for(int i=0;i<5;i++){
    if(i>=count)break;
    vec2 shift=i==0?vec2(0.):offset/uSize;
    float blur;
    vec4 result=shadePixel(vUv+shift,blur);
    soft+=blur;
    if(i==0 && result.a>.5)count=uRimSamples;
    sum+=result.rgb;
    offset=count==3?-offset:vec2(-offset.y,offset.x);
  }
  gl_FragColor=vec4(sum,soft)/float(count);
}
