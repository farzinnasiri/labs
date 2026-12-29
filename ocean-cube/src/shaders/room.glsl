// Fixed studio axes. The window casts the same oblique bands across the oak
// throughout a gesture. Only the cube's shadow and the pool of caustics move.
uniform vec2 uRoomForward;
uniform float uRoomScale;
uniform vec3 uWindow;
// A curved foot spreads the escaping rays between the water and air
// directions. Weight the centre of that fan towards the denser medium.
vec3 exitRay(){
  return normalize(1.37*uSun+transpose(uFrame)*normalize(uWindowRay));
}
uniform sampler2D uCasters;
uniform mat4 uLightClip;
vec2 roomPlan(vec2 p) {
  vec2 across=vec2(uRoomForward.y,-uRoomForward.x);
  return vec2(dot(p,across),dot(p,uRoomForward));
}

float softBox(vec2 p, vec2 halfSize, float blur){
  vec2 q=abs(p)-halfSize;
  float dist=length(max(q,0.))+min(0.,max(q.x,q.y));
  return 1.-smoothstep(-blur,blur,dist);
}

// Projection onto the plane of the bay, relative to the brightest pane.
// The same frame divides the direct light, its reflection and the shafts.
vec2 paneAt(vec3 room,vec3 direction){
  vec2 p=roomPlan(room.xz), d=roomPlan(direction.xz);
  float t=(uWindow.z-p.y)/min(-.001,d.y);
  return vec2(p.x,room.y)+t*vec2(d.x,direction.y)-uWindow.xy;
}
vec2 incoming(vec3 point){
  return paneAt(uFrame*point+uCenter,uWindowRay);
}
vec2 windowSize(){
  return vec2(1.17/uRoomScale,.94);
}
float muntin(vec2 p,float blur){
  float bar=strip(p.x-.48/uRoomScale,.036/uRoomScale,blur);
  vec2 wall=p+uWindow.xy;
  float upper=smoothstep(-2.01/uRoomScale,-1.91/uRoomScale,wall.x)*max(strip(wall.x+.79/uRoomScale,.02,blur),strip(wall.y-1.82,.016,blur));
  float lower=strip(wall.y-.37/uRoomScale,.024,blur);
  return max(max(bar,upper),lower);
}
float opening(vec2 p,float blur){
  vec2 size=windowSize();
  float base=-uWindow.y-1.6;
  float bay=softBox(p-vec2(0.,(size.y+base)*.5),vec2(size.x,(size.y-base)*.5),blur);
  // A high row of panes continues over the desk, visible in the lid.
  vec2 wall=p+uWindow.xy;
  float upper=softBox(wall-vec2(-1.12/uRoomScale,1.96),vec2(1.28/uRoomScale,.72),blur);
  return max(bay,upper);
}
float sunlight(vec2 p){
  vec2 d=p*vec2(.76,1.21);
  float core=exp(-dot(d,d)*1.46);
  float width=windowSize().x;
  float aperture=(1.-smoothstep(width-.08,width+.32,abs(p.x)))*(1.-smoothstep(.76,1.03,p.y));
  return aperture*(1.-.43*strip(p.x-.48/uRoomScale,.031/uRoomScale,.13))*(.24+.76*core);
}
vec3 skyColor(){
  return mix(vec3(1.,.91,.73),vec3(.31,.63,1.),uNight);
}
vec3 transmittedColor(){
  return mix(vec3(.055,.582,.95),vec3(.043,.289,.73),uNight);
}

// Out-of-focus foliage outside the window. Several depths move through
// each other as the camera rises with a tilted piece of glass.
float blurNoise(vec2 p){
  vec2 q=fract(p);
  q=q*q*(3.-2.*q);
  return textureLod(uNoise,(floor(p)+q+.5)/256.,0.).x;
}

float greenery(vec2 p){
  vec2 r=mat2(.825,.565,-.565,.825)*p;
  float n=.46*blurNoise(r*1.52)+.32*blurNoise(p*3.23+12.)+.22*blurNoise(r*5.6);
  return smoothstep(.18,.71,n+.06*sin(p.y*3.1));
}

vec3 rearWall(vec3 ro,vec3 rd){
  vec2 o=roomPlan(ro.xz), d=roomPlan(rd.xz);
  float t=(-7.4-o.y)/min(-.05,d.y);
  vec2 p=vec2(o.x+t*d.x,ro.y+t*rd.y);
  p*=uRoomScale;
  float x=p.x,y=p.y;
  float bay=1.-smoothstep(-4.65,-2.14,x);
  float shade=greenery(p*.42);
  vec3 wall=mix(vec3(.172,.147,.116),vec3(.043,.062,.071),smoothstep(-3.,4.,x));
  wall+=vec3(.115,.087,.054)*exp(-sq((x-3.38)/1.12));
  wall*=.64+.32*smoothstep(-2.,.65,y)+.095*blurNoise(p*vec2(1.81,.49));
  vec2 pane=paneAt(ro,rd);
  float sill=softBox(pane+vec2(0.,uWindow.y),vec2(1.17/uRoomScale,2.15),.19/uRoomScale);
  float bars=muntin(pane,.18/uRoomScale);
  float leaves=greenery(p*.83);
  vec3 sky=mix(vec3(.274,.373,.368),vec3(.991,.92,.758),.47+.36*shade+.12*leaves);
  sky*=.84+.16*smoothstep(-.74,.47,pane.y);
  wall+=vec3(.16,.131,.086)*bay;
  wall=mix(wall,sky*(1.-sat(bars)*.66),sill);
  wall+=vec3(.093,.092,.068)*opening(pane,.84/uRoomScale);
  wall*=.88-.69*smoothstep(-.72,1.32,y);
  float radiance=exp(-sq(pane.x/.57)-sq(pane.y/.63));
  wall+=vec3(.416,.337,.226)*sill*radiance*(1.-sat(bars)*.8);
  wall+=sill*vec3(.068,.063,.056)*greenery(p*.44+.61);
  if(uNight<.001)return wall;
  float recess=smoothstep(2.07,2.38,x);
  float shelf=1.-smoothstep(-.83,-.65,y);
  vec3 day=wall;
  wall+=vec3(.12,.068,.018)*recess;
  float lampX=x-3.82;
  float height=y+.112;
  float stem=softBox(vec2(lampX,y+.36),vec2(.016,.247),.097);
  float base=softBox(vec2(lampX,y+.607),vec2(.201,.039),.099);
  vec2 dome=vec2(lampX/.472,(height-.025)/.396);
  float hood=(1.-smoothstep(.81,1.21,length(dome)))*smoothstep(-.097,.064,height);
  float glow=exp(-2.51*length(vec2(lampX,height+.071)));
  float disc=softBox(vec2(lampX,height+.033),vec2(.409,.019),.113);
  float gilding=softBox(vec2(lampX,height-.027),vec2(.408,.013),.061);
  // A soft key rolls across the brass dome, dimming toward its right
  // shoulder. Reflections arc with the normal, even at the silhouette.
  vec3 normal=normalize(vec3(dome,sqrt(max(.036,1.-dot(dome,dome)))));
  float key=sat(.46+.54*dot(normal,vec3(-.788,.44,.407)));
  float oval=exp(-sq((normal.x+.48-.31*normal.y)/.35)-sq((dome.y-.34)/.73));
  float rim=exp(-sq((length(dome)-.87)/.23));
  vec3 brass=mix(vec3(.305,.192,.117),vec3(.692,.477,.249),key);
  brass+=vec3(.192,.156,.099)*(oval+.42*rim+.28*sat(dome.y));
  brass+=vec3(.151,.079,.026)*exp(-sq(height/.128));
  wall=mix(wall,vec3(.79,.613,.322),(.57*stem+.81*base)*recess);
  wall=mix(wall,brass,hood);
  wall*=1.-.088*gilding;
  wall+=vec3(.918,.674,.343)*(glow*.136+disc*.422);
  // A warm pool downlights the shelf, with a thin reflected highlight
  // along the shade. Keep the fixture dimmer than the moving water.
  vec3 dusk=wall*mix(vec3(.18,.22,.314),vec3(.094,.16,.28),bay);
  dusk+=vec3(.037,.096,.204)*sill*(1.-sat(bars)*.88)*(.47+.53*leaves);
  dusk+=vec3(.13,.29,.49)*sill*radiance*(1.-sat(bars)*.8);
  float lampCone=softBox(vec2(lampX,height+.358),vec2(.417-.44*height,.278),.204);
  dusk+=vec3(.344,.181,.076)*lampCone;
  float halo=exp(-2.9*length(vec2(lampX,height+.23)));
  dusk+=vec3(.589,.286,.098)*(glow*.25+halo*.37);
  dusk=mix(dusk,brass*vec3(.521,.46,.437)+vec3(.113,.06,.021)*oval,hood*.89);
  dusk+=vec3(.946,.623,.314)*(disc*.63+.15*base+.095*stem);
  dusk+=vec3(.229,.106,.049)*shelf*recess*exp(-abs(lampX)*1.34);
  return mix(day,dusk,uNight);
}

// A single tall window, reflected in the faces and refracted at the radius.
vec3 studio(vec3 d){
  d=uFrame*d;
  vec3 col=mix(vec3(.082,.053,.035),vec3(.035,.056,.067),smoothstep(-.57,.14,d.y));
  vec2 pane=paneAt(uCenter,d);
  float window=opening(pane,.072);
  float frame=muntin(pane,.035);
  col+=vec3(.562,.624,.641)*window*(1.-sat(frame)*.96);
  float edgeLight=exp(-sq((d.y-.448)/.054))*smoothstep(-.6,.09,d.z);
  col+=vec3(1.96,2.15,2.24)*edgeLight;
  col+=skyColor()*1.8*pow(sat(dot(normalize(uWindowRay),d)),62.);
  col+=vec3(1.84,1.96,2.13)*exp(-sq((d.z-.13)/.055))*smoothstep(.2,.82,d.x);
  return col*mix(white,vec3(.29,.48,.68),uNight);
}

// The outside ray travels through air to the first actual glass face.
// At that exit, continue toward the surface along the underwater ray.
// Coordinates on the table and on the glass then share the same footprint.
vec3 transmission(vec3 hit,vec3 timber,float penumbra){
  if(penumbra<.001)return vec3(0.);
  vec3 air=exitRay();
  vec2 outer=slab(hit,1./air,1.);
  float travel=max(0.,outer.x);
  if(outer.y<=travel)return vec3(0.);
  vec3 exitPoint=hit+air*travel;
  vec3 source=toSurface(exitPoint);
  vec2 limits=slab(exitPoint,1./uSun,edge);
  float thick=max(.0,min(limits.y,dot(source-exitPoint,uSun))-limits.x);
  float aperture=sqrt(penumbra)*smoothstep(.0,.48,thick)*smoothstep(.0,.39,outer.y-travel);
  aperture*=1.-smoothstep(.72,1.19,max(abs(source.x),abs(source.z)));
  aperture*=sunlight(incoming(source));
  // Taper the image at grazing incidence instead of cutting a sharp
  // rectangle into the wood where a ray just clips the glass.
  vec3 separation=abs(cross(hit,air))/max(vec3(.001),abs(air.yzx)+abs(air.zxy));
  aperture*=1.-smoothstep(.73,1.,max3(separation));
  if(aperture<=.0)return vec3(0.);
  vec4 w=water(source.xz);
  vec2 bend=w.gb/(1.+length(w.gb)*1.5);
  vec2 q=source.xz+.067*bend;
  float distance=travel*.55;
  aperture*=1.-smoothstep(.61,1.35,distance);
  float softness=2.74+min(2.4,distance*.79)+1.55*uThermal.x;
  vec2 uv=(uLightClip*vec4(exitPoint,1.)).xy*.5+.5;
  uv+=.0047*bend;
  vec3 occlusion=vec3(0.);
  if(uShadows>0.)occlusion=textureLod(uCasters,uv,softness).rgb*.66
    +textureLod(uCasters,uv,softness+1.25).rgb*.34;
  float shade=uShadows*dot(occlusion,vec3(.36,.98,.85))*(1.-.33*uThermal.x);
  float rim=max(abs(q.x),abs(q.y));
  float lens=1.-smoothstep(.58,1.38,rim);
  float concentrated=textureLod(uFoci,q/3.6+.5,1.38+distance*.79).r;
  float glow=textureLod(uFoci,q/3.6+.5,3.8+distance).r;
  float caustics=(.067+.51*glow+1.45*concentrated+.34*smoothstep(.31,.67,concentrated))*lens;
  float energy=aperture*(.29+caustics*1.94)*(1.-shade)*exp(-.27*distance);
  vec3 color=transmittedColor();
  if(uThermal.x>.0){
    float frost=.48*blurNoise(source.xz*4.5)+.33*blurNoise(source.xz*11.)+.19*blurNoise(source.xz*28.);
    energy*=mix(1.,(.29+.91*frost)*(1.-smoothstep(.43,1.1,length(source.xz))),uThermal.x);
    color=mix(color,vec3(.54,.83,1.),uThermal.x);
  }
  vec2 fringe=vec2(.0038,.0014);
  vec2 tex=q/3.6+.5;
  if(uRainbow==0.)return color*energy*(.47+timber*1.14);
  float red=textureLod(uFoci,tex-fringe,1.49+distance*.78).r;
  float blue=textureLod(uFoci,tex+fringe,1.49+distance*.78).r;
  vec3 spectral=vec3(red-concentrated,.0,blue-concentrated)*vec3(.92,0.,.77);
  return (color*energy+spectral*uRainbow*aperture*lens*(1.-shade)*(1.-uThermal.x)*(1.-.66*uNight))*(.47+timber*1.14);
}

// The wood and its pores use room coordinates, so the grain stays
// anchored when the cube rolls, the viewpoint moves or the lens zooms.
vec2 oakAxes(vec2 p){
  vec2 q=vec2(p.x-.314*p.y,p.y+.314*p.x);
  float bend=.087*sin(q.x*.896+.97*q.y)+.034*sin(q.x*1.89-.45*q.y);
  float figure=blurNoise(q*vec2(.54,3.8));
  q.y+=bend+.051*(figure-.5);
  // Growth rings bow around two small pin knots in the cut. One has been
  // cut through, the other only disturbs the direction of the fibers.
  vec2 a=(q-vec2(-1.813,.686))*vec2(1.48,5.51);
  vec2 b=(q-vec2(2.26,-.46))*vec2(.953,4.16);
  q.y-=.91*(q.y-.686)*exp(-dot(a,a));
  q.y+=.107*exp(-dot(b,b));
  return q;
}

vec3 oak(vec2 p){
  vec2 q=oakAxes(p);
  float growth=blurNoise(q*vec2(.79,7.9));
  float ray=blurNoise(q*vec2(4.2,38.3));
  float wide=blurNoise(q*vec2(.37,2.4));
  float late=blurNoise(q*vec2(1.7,22.7));
  float cut=.33*wide+.37*growth+.15*late+.15*ray;
  float focus=smoothstep(-3.12,.05,p.y);
  float tone=.55+(cut-.5)*(.319+.51*focus);
  vec3 timber=mix(vec3(.34,.214,.137),vec3(.704,.522,.361),tone);
  vec2 knot=(q-vec2(-1.813,.686))*vec2(6.6,38.);
  float center=dot(knot,knot);
  timber*=1.-.166*exp(-center*2.7)-.067*exp(-sq((center-.82)/.32));
  return timber*(1.+focus*(.081*(ray-.5)+.057*(late-.5)));
}

// Sample the close fibers at image resolution, while the broad color,
// soft shadows, caustics and defocused background stay in the room pass.
vec3 oakDetail(vec3 color,vec3 o,vec3 d){
  vec3 rd=uFrame*d;
  if(rd.y>=-.025)return color;
  vec3 ro=uFrame*o+uCenter;
  float t=-(ro.y+1.)/rd.y;
  vec2 p=roomPlan((ro+rd*t).xz);
  float focus=smoothstep(-2.2,-.18,p.y)*(1.-smoothstep(2.11,4.69,abs(p.x)));
  if(focus<.001)return color;
  vec2 q=oakAxes(p);
  vec4 fibers=noise4(q*vec2(29.4,181.));
  float undulation=blurNoise(q*vec2(1.46,7.32));
  float phase=q.y*21.73+undulation*1.14+.21*blurNoise(q*vec2(3.47,20.8));
  // Irregular annual boundaries. Widen the band by the pixel footprint
  // beyond the focal plane to avoid moire on a low-resolution display.
  float footprint=t*2.*uFov.y/(uSize.y*max(.13,-rd.y));
  float width=.054+footprint*14.;
  float dark=(1.-smoothstep(.015,width,abs(fract(phase)-.64)))*.142/width;
  float light=(1.-smoothstep(.008,width,abs(fract(phase)-.82)))*.104/width;
  float flow=blurNoise(vec2(q.x*3.93,q.y*57.6));
  vec4 pores=noise4(vec2(q.x*51.,q.y*184.+flow*.83));
  float flecks=smoothstep(.71,.95,pores.w)*(.36+.64*flow);
  float grain=(fibers.r-.5)*.118+(pores.y-.5)*.155+.087*(flow-.5);
  float lineWeight=.39+.47*blurNoise(vec2(q.x*2.,q.y*13.))+.18*fibers.g;
  grain+=lineWeight*(.055*light-.119*dark)-.239*flecks;
  return color*(1.+focus*vec3(1.21,1.36,1.52)*grain);
}

vec3 desk(vec3 o,vec3 d){
  vec3 rd=uFrame*d;
  vec3 ro=uFrame*o+uCenter;
  float t=-(ro.y+1.)/min(-.002,rd.y);
  vec3 hit=o+d*t;
  vec2 p=roomPlan((ro+rd*t).xz);
  float boundary=p.y+.093*p.x+4.15;
  if(boundary<-.35 || rd.y>=0.)return rearWall(ro,rd);
  vec3 timber=oak(p);
  vec2 gate=incoming(hit);
  float sun=opening(gate,.81)*(1.-smoothstep(.15,1.43,gate.y));
  float blind=muntin(gate,.36);
  float leaf=greenery(p*vec2(.85,.76)+vec2(.71,.18));
  float dappling=(.29+.63*leaf)*sun+.13*exp(-sq((gate.x+1.14)/1.31));
  vec3 daylight=mix(vec3(.316,.36,.404),vec3(1.42,1.22,1.02),dappling);
  daylight*=1.-.23*blind;
  daylight+=vec3(.112,.09,.08)*smoothstep(1.1,3.4,-p.x);
  vec3 night=vec3(.134,.216,.372)+vec3(.06,.099,.156)*dappling;
  night+=vec3(.21,.105,.038)*exp(-.32*length(p-vec2(2.4,-4.)));
  vec3 col=timber*mix(daylight,night,uNight);
  float contact=max(0.,length(max(abs(hit)-.928,0.))-.072);
  vec3 sunRay=transpose(uFrame)*uWindowRay;
  // Project the box onto the three separating axes perpendicular
  // to the sun. This keeps the soft silhouette continuous at any tilt.
  vec3 extent=abs(sunRay.yzx)+abs(sunRay.zxy);
  vec3 delta=(abs(cross(hit,sunRay))-extent)/max(extent,vec3(.01));
  float width=.122+.247*smoothstep(.08,1.8,contact);
  float occlusion=1.-smoothstep(-width,width,max3(delta));
  vec2 offset=p-roomPlan(uCenter.xz)-vec2(.14,.02);
  float diffuse=exp(-.69*dot(offset,offset)-.94*uCenter.y);
  col*=1.-.68*occlusion-.21*diffuse;
  float ao=1.-.55*exp(-contact*26.)-.44*exp(-contact*4.51);
  if(uLight>.0)col+=uLight*transmission(hit,timber,occlusion);
  float spill=exp(-3.37*contact)*smoothstep(-.4,.77,-dot(hit,sunRay)*.64)*smoothstep(.0,.13,contact)*sunlight(incoming(toSurface(hit)));
  col+=uLight*mix(vec3(.026,.216,.204),vec3(.018,.083,.176),uNight)*spill*(.52+2.32*caustic(hit.xz));
  col*=ao;
  if(contact<.72 && uReflections>0.){
    vec3 up=vec3(uFrame[0].y,uFrame[1].y,uFrame[2].y);
    vec3 mirror=reflect(d,up);
    vec2 echo=slab(hit,1./mirror,1.);
    float span=smoothstep(-.089,.21,echo.y-max(0.,echo.x))*(1.-smoothstep(.08,.69,contact));
    float high=hit.y+mirror.y*max(echo.x,0.)+1.;
    float whisper=exp(-abs(high-.048)*17.)+.31*exp(-abs(high-.26)*7.);
    col*=1.-uReflections*span*.31*exp(-contact*2.7);
    col+=uReflections*mix(vec3(.19,.254,.215),vec3(.021,.086,.157),uNight)*whisper*span*.36;
  }
  if(boundary<.37)col=mix(rearWall(ro,rd),col,smoothstep(-.35,.37,boundary));
  return col;
}
