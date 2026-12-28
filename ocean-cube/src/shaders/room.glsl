// Fixed studio axes. The window casts the same oblique bands across the oak
// throughout a gesture. Only the cube's shadow and the pool of caustics move.
uniform vec2 uRoomForward;
uniform float uRoomScale;
vec2 roomPlan(vec2 p) {
  vec2 across=vec2(uRoomForward.y,-uRoomForward.x);
  return vec2(dot(p,across),dot(p,uRoomForward));
}

float softBox(vec2 p, vec2 halfSize, float blur){
  vec2 q=abs(p)-halfSize;
  float dist=length(max(q,0.))+min(0.,max(q.x,q.y));
  return 1.-smoothstep(-blur,blur,dist);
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
  vec3 wall=mix(vec3(.43,.354,.269),vec3(.75,.7,.603),(1.-smoothstep(-3.3,5.4,x)));
  wall*=.96+.054*blurNoise(p*1.6)+.14*smoothstep(-1.6,1.4,y);
  float bay=1.-smoothstep(-1.88,-1.46,x);
  float shade=greenery(p+vec2(.31,-.34));
  vec3 garden=mix(vec3(1.13,1.18,1.018),vec3(.394,.479,.341),shade);
  garden+=vec3(.39,.39,.33)*smoothstep(.57,.98,blurNoise(p*4.9))*.27;
  // Scattered backlit leaves take on the rounded aperture of the lens.
  for(int i=0;i<7;i++){
    vec2 h=vec2(-4.83,1.18)+vec2(2.61,-2.36)*textureLod(uNoise,vec2(float(i)*.367,.548),0.).xy;
    garden+=vec3(.115,.126,.095)*(1.-smoothstep(.051,.191,length(p-h)));
  }
  garden=mix(garden,vec3(.994,.988,.948),smoothstep(-1.7,.84,y)*.62);
  float muntin=strip(x+4.41,.054,.21)+strip(x+2.38,.038,.15)+strip(y+1.04,.025,.17);
  garden=mix(garden,vec3(.355,.37,.31),min(1.,muntin)*.72);
  float frame=strip(x+1.969,.126,.176);
  garden=mix(garden,vec3(.276,.241,.179),frame*.85);
  wall=mix(wall,garden,bay);
  // A shallow oak recess and a brushed brass reading lamp.
  float recess=smoothstep(2.07,2.38,x);
  vec3 timber=mix(vec3(.25,.173,.104),vec3(.47,.35,.244),exp(-.614*abs(x-3.71)));
  timber*=.92+.094*sin(x*18.)+.063*blurNoise(vec2(x*31.,y*.44));
  float shelf=1.-smoothstep(-.83,-.65,y);
  timber*=1.-shelf*.62;
  timber+=vec3(.16,.104,.062)*strip(y+.7,.041,.12);
  wall=mix(wall,timber,recess);
  float book=softBox(p-vec2(4.859,-.403),vec2(.36,.297),.173);
  wall=mix(wall,vec3(.61,.53,.42),book*.73);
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
  float lampCone=softBox(vec2(lampX,height+.358),vec2(.417-.44*height,.278),.204);
  dusk+=vec3(.344,.181,.076)*lampCone;
  float halo=exp(-2.9*length(vec2(lampX,height+.23)));
  dusk+=vec3(.589,.286,.098)*(glow*.25+halo*.37);
  dusk=mix(dusk,brass*vec3(.521,.46,.437)+vec3(.113,.06,.021)*oval,hood*.89);
  dusk+=vec3(.946,.623,.314)*(disc*.63+.15*base+.095*stem);
  dusk+=vec3(.229,.106,.049)*shelf*recess*exp(-abs(lampX)*1.34);
  return mix(wall,dusk,uNight);
}

// Reflection field with two tall banks of windows, a dark ceiling and warm
// practicals. It is sampled again by the internal faces of the polished bevel.
vec3 studio(vec3 d){
  d=uFrame*d;
  vec2 v=roomPlan(d.xz);
  vec3 col=mix(vec3(.065,.067,.068),vec3(.45,.413,.34),smoothstep(-.24,.47,d.y));
  col=mix(col,vec3(.612,.53,.446),smoothstep(.33,.86,-d.y));
  vec2 q=vec2(v.y,d.y)/max(.001,-v.x);
  float bay=softBox(q-vec2(-.156,.116),vec2(.86,.61),.051);
  float bar=strip(q.x+.52,.019,.018)+strip(q.x-.09,.02,.026)+strip(q.y-.36,.016,.018);
  col=mix(col,vec3(2.82,3.04,3.16)*(1.-.91*min(1.,bar)),bay);
  vec2 w=vec2(d.x,d.y)/max(.001,d.z);
  float tall=softBox(w-vec2(-.612,-.079),vec2(.316,.291),.033);
  float mullion=strip(w.x+.608,.014,.013)+strip(w.y+.187,.008,.014);
  col+=vec3(1.26,1.41,1.51)*tall*(1.-.91*sat(mullion));
  // Static bright sources travel once across a pane as its angle changes.
  vec2 door=vec2(w.x+.705,w.y-.27*w.x+.127);
  float reflection=softBox(door,vec2(.114,.112),.021);
  float panes=strip(door.x-.027,.007,.004)+strip(door.y+.031,.009,.007);
  col+=vec3(2.18,2.38,2.41)*reflection*(1.-sat(panes)*.92);
  vec2 ceiling=vec2(d.x,d.y)/max(.001,-d.z);
  float skylight=softBox(ceiling-vec2(-.562,.276),vec2(.15,.077),.033);
  float rib=strip(ceiling.x+.53,.012,.008)+strip(ceiling.y-.241,.009,.007);
  col+=vec3(.876,.972,1.04)*skylight*(1.-sat(rib)*.92);
  vec2 r=vec2(d.z,-d.y)/max(.001,d.x);
  float stand=softBox(r-vec2(-2.586,.819),vec2(.108,.34),.091);
  float specular=strip(r.x+2.886,.012,.039)*strip(r.y-.736,.189,.14);
  col+=vec3(.637,.563,.439)*stand+vec3(1.53,1.66,1.68)*specular;
  float key=softBox(w-vec2(.718,.574),vec2(.076,.48),.035);
  col+=vec3(1.91,1.75,1.39)*key;
  col+=vec3(1.47,1.51,1.43)*strip(d.y-.897,.046,.017)*strip(d.x+.12,.31,.06);
  float spot=pow(sat(dot(d,normalize(vec3(.16,.56,.779)))),214.);
  col+=vec3(2.79,1.84,.85)*spot;
  return mix(col,col*vec3(.24,.337,.497)+vec3(1.18,.625,.24)*spot+vec3(.34,.18,.072)*stand,uNight);
}

float tableLight(vec2 p){
  vec2 q=p*1.09;
  if(max(abs(q.x),abs(q.y))>1.79)return 0.;
  float c=caustic(q)*.24;
  c+=.19*(caustic(q+vec2(.008,.003))+caustic(q-vec2(.008,.003)));
  c+=.19*(caustic(q+vec2(-.003,.009))+caustic(q-vec2(-.003,.009)));
  return c*(1.-smoothstep(1.48,1.78,max(abs(q.x),abs(q.y))));
}

// The wood and its pores use room coordinates, so the grain stays
// anchored when the cube rolls, the viewpoint moves or the lens zooms.
vec2 oakAxes(vec2 p){
  vec2 q=vec2(p.x+.194*p.y,p.y-.194*p.x);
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
  vec3 timber=mix(vec3(.625,.526,.414),vec3(.907,.839,.731),tone);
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
  float focus=smoothstep(-3.08,.12,p.y)*(1.-smoothstep(2.11,4.69,abs(p.x)));
  if(focus<.001)return color;
  vec2 q=oakAxes(p);
  vec4 fibers=noise4(q*vec2(14.4,102.));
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
  float grain=(fibers.r-.5)*.098+(pores.y-.5)*.119+.067*(flow-.5);
  float lineWeight=.39+.47*blurNoise(vec2(q.x*2.,q.y*13.))+.18*fibers.g;
  grain+=lineWeight*(.055*light-.119*dark)-.239*flecks;
  return color*(1.+focus*vec3(.78,.97,1.08)*grain);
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
  float ray=p.x*.48-p.y*.87;
  float sun=strip(ray-.51,1.27,1.3);
  float blind=strip(ray-.34,.024,.32)+strip(ray-1.42,.074,.45);
  float leaf=greenery(p*vec2(.85,.76)+vec2(.71,.18));
  float dappling=(.44+.56*leaf)*sun;
  vec3 daylight=mix(vec3(.68,.705,.744),vec3(1.178,1.15,1.075),dappling);
  daylight*=1.-.23*blind;
  daylight+=vec3(.18,.178,.14)*smoothstep(1.1,3.4,-p.x);
  vec3 night=vec3(.094,.128,.213)+vec3(.06,.099,.156)*dappling;
  night+=vec3(.21,.105,.038)*exp(-.32*length(p-vec2(2.4,-4.)));
  vec3 col=timber*mix(daylight,night,uNight);
  float contact=length(max(abs(hit)-.994,0.));
  // A displaced shadow of the footprint and a softer one cast by the reef.
  vec3 incident=uSun/max(.28,uSun.y);
  vec2 foot=hit.xz+incident.xz*(-.847-hit.y);
  vec2 mid=hit.xz+incident.xz*(-.51-hit.y);
  float shade=1.-smoothstep(.84,1.24,max(abs(foot.x),abs(foot.y)));
  float penumbra=1.-smoothstep(.66,1.407,max(abs(mid.x),abs(mid.y)));
  float diffuse=exp(-.64*dot(p-vec2(.14,.02),p-vec2(.14,.02)));
  col*=1.-.27*shade-.19*penumbra-.18*diffuse;
  float ao=1.-.64*exp(-contact*26.)-.26*exp(-contact*4.21);
  vec2 refracted=hit.xz+incident.xz*(-.047-hit.y);
  float falloff=exp(-3.59*length(max(abs(refracted)-.84,0.)));
  float pool=tableLight(refracted*.856+vec2(.12,-.17));
  pool+=.36*tableLight(refracted*vec2(.91,.859)-vec2(.21,.192));
  float scatter=falloff*(.185+pool*.76)*exp(-.81*contact);
  col+=mix(vec3(.176,.478,.421),vec3(.033,.456,.745),uNight)*scatter;
  col+=mix(vec3(.018,.062,.047),vec3(.025,.092,.218),uNight)*exp(-3.21*contact);
  col*=ao;
  if(contact<.72){
    vec3 up=vec3(uFrame[0].y,uFrame[1].y,uFrame[2].y);
    vec3 mirror=reflect(d,up);
    vec2 echo=slab(hit,1./mirror,1.);
    float span=smoothstep(-.089,.21,echo.y-max(0.,echo.x))*(1.-smoothstep(.08,.69,contact));
    float high=hit.y+mirror.y*max(echo.x,0.)+1.;
    float whisper=exp(-abs(high-.048)*17.)+.31*exp(-abs(high-.26)*7.);
    col*=1.-span*.31*exp(-contact*2.7);
    col+=mix(vec3(.19,.254,.215),vec3(.021,.086,.157),uNight)*whisper*span*.36;
  }
  if(boundary<.37)col=mix(rearWall(ro,rd),col,smoothstep(-.35,.37,boundary));
  return col;
}
