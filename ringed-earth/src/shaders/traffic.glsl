// The painted lane lines in the photograph constrain the vanishing point,
// road grade and the ratio of lane width to eye height. The projected
// ground plane is in metres. Traffic keeps left on this road.
const float eyeHeight = 10.4;
// Unwrap the local solar clock at noon so late shifts cross midnight.
uniform float nightHour;

float series(float n) {
  vec3 p = fract(vec3(n)*vec3(.1031,.1030,.0973));
  p += dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}

vec3 paint(float id) {
  vec3 c = id<.22 ? vec3(.43,.451,.48) :
           id<.41 ? vec3(.18,.22,.266) :
           id<.58 ? vec3(.028,.036,.049) :
           id<.69 ? vec3(.185,.036,.023) :
           id<.79 ? vec3(.012,.036,.062) : vec3(.62,.605,.56);
  return c;
}

// Treat the shutter interval as a length of road swept by the car. For
// each piece of the car, solve for the interval of vehicle positions at
// which this pixel sees it. Its overlap with the shutter gives coverage,
// without repeated ray tests, grain or ghost copies of the moving vehicle.
float overlap(vec2 range,vec2 shutter) {
  // A soft shutter avoids drawing a hard copy of the number plate or
  // roof at either end of a long exposure. Clamp empty intervals.
  vec2 cdf = smoothstep(vec2(shutter.x),vec2(shutter.y),range);
  return max(0.,cdf.y-cdf.x);
}

// Expose a horizontal strip on the end facing the viewer. The visible
// interval shrinks at the rounded body edges or when seen from above.
float trim(vec2 heights,vec2 span,vec2 shutter,float distance,float inset) {
  vec2 zone = (1.-heights.yx/eyeHeight)*distance-inset;
  return overlap(vec2(max(zone.x,span.x),min(zone.y,span.y)),shutter);
}

vec3 bodywork(vec3 asphalt,vec2 ground,float lateral,float z,float seed,float darkness,float approach,float trail) {
  float width = .772+.111*seed;
  float carLength = 3.72+.916*seed;
  float roof = seed>.88?1.64:1.286+.165*seed;
  vec2 shutter = vec2(z)+vec2(approach-1.,approach)*trail;
  // Parameter along the eye ray. The road is at 1, the observer at 0.
  float side = (lateral-width)/ground.x;
  float bonnet = 1.-.91/eyeHeight;
  float lower = max(side,bonnet);
  float upper = min((lateral+width)/ground.x,1.-.096/eyeHeight);
  float edge = min(1.,abs(ground.x*lower-lateral)/width);
  float inset = edge*edge*(.073+.165*smoothstep(.63,1.,edge));
  vec2 chassis = vec2(lower*ground.y-carLength+inset,upper*ground.y-inset);
  vec2 fascia = vec2(lower*ground.y-inset,chassis.y);
  float flank = smoothstep(-.001,.002,upper-lower);
  float body = overlap(chassis,shutter)*flank;
  float front = overlap(fascia,shutter)*flank;
  // Narrow the cabin towards the roof. Rake the glass towards the rear
  // on the approaching side and vary the rear slope on the other.
  float screen = mix(seed>.5?.54:1.27,1.42,approach);
  float start = mix(seed>.5?.3:.61,1.09,approach);
  float cabinSide = (lateral-width+.074+.29*(eyeHeight-.91))/(ground.x+.29*eyeHeight);
  float backSide = (lateral+width-.074-.29*(eyeHeight-.91))/max(.001,ground.x-.29*eyeHeight);
  float a = max(cabinSide,1.-roof/eyeHeight);
  float b = min(backSide,bonnet);
  float paneX = abs(ground.x*a-lateral);
  float rake = start+.151*smoothstep(.38,.84,paneX);
  vec2 cabin = vec2(a*(ground.y-1.11*eyeHeight)+1.11*(eyeHeight-.91)-carLength+.5,
                    b*(ground.y+screen*eyeHeight)-screen*(eyeHeight-.91)-rake);
  float visible = smoothstep(-.001,.002,b-a);
  float glass = overlap(cabin,shutter)*visible;
  float both = overlap(vec2(max(cabin.x,chassis.x),min(cabin.y,chassis.y)),shutter)*visible*flank;
  float cover = clamp(body+glass-both,0.,1.);
  if (cover<=0.) return asphalt;
  float glassStart = a*(ground.y+screen*eyeHeight)-screen*(eyeHeight-.91)-rake;
  float pane = overlap(vec2(glassStart,cabin.y),shutter)*visible;
  float roofPart = max(.0,glass-pane)*(1.-smoothstep(.0,.012,cabinSide-(1.-roof/eyeHeight)));
  vec3 tint = paint(series(seed*130.1));
  float sidePanel = smoothstep(0.,.012,side-bonnet);
  float seam = smoothstep(.72,.817,edge)*(1.-smoothstep(.83,.949,edge));
  vec3 enamel = mix(tint*(.98-.61*edge*edge)+vec3(.039,.052,.082)+.117*seam,tint*.31+.009,sidePanel);
  float face = min(front,max(.0,body-both));
  float x = abs(ground.x*.94-lateral);
  float heel = trim(vec2(.12,.32),fascia,shutter,ground.y,inset);
  float opening = trim(vec2(.36,.732),fascia,shutter,ground.y,inset);
  float plate = trim(vec2(.429,.549),fascia,shutter,ground.y,inset);
  float lamps = trim(vec2(.613,.81),fascia,shutter,ground.y,inset);
  vec3 grille = vec3(.012,.017,.024)+tint*(.39-.22*edge);
  vec3 colour = enamel * max(.0,body-both-face) + grille*face;
  colour -= grille*(.71*heel+.83*opening*approach*(1.-smoothstep(.35,.52,x)))*flank;
  colour += vec3(.071,.069,.061)*plate*(1.-smoothstep(.21,.276,x))*flank;
  colour += mix(vec3(.282,.011,.004),vec3(.264,.281,.306),approach)*lamps*smoothstep(.459,.68,x)*flank;
  float trimEdge = smoothstep(.43,.64,paneX);
  vec3 glassColour = vec3(.028,.046,.078)*(.7+.99*seed);
  glassColour += vec3(.051,.077,.101)*smoothstep(.0,.94,(glassStart-shutter.x)/trail+.69);
  glassColour = mix(glassColour,vec3(.011,.018,.026),trimEdge);
  glassColour += .34*tint*smoothstep(.645,.79,paneX);
  vec3 roofColour = tint*(.6+.4*exp(-paneX*paneX*6.))+vec3(.049,.073,.107);
  roofColour += .12*smoothstep(.39,.54,paneX)*(1.-trimEdge);
  colour += glassColour*(glass-roofPart)+roofColour*roofPart;
  float sideHeight = eyeHeight*(1.-side);
  float wheels = overlap(vec2(side*ground.y-.82-.31,side*ground.y-.82+.31),shutter);
  wheels += overlap(vec2(side*ground.y-carLength+.51,side*ground.y-carLength+1.13),shutter);
  wheels *= 1.-smoothstep(.23,.36,abs(sideHeight-.345));
  colour *= 1.-.81*wheels;
  vec3 ambient = mix(vec3(.015,.021,.046),vec3(.81,.928,1.06),daylight) * (.44+.56*illumination);
  ambient += vec3(.112,.05,.058)*twilight;
  ambient += vec3(.99,.53,.224)*darkness*.048;
  float fog = smoothstep(38.,210.,z);
  return asphalt+(colour*ambient-asphalt*cover)*(.98-.37*darkness)*(1.-fog*.79);
}

vec3 traffic(vec3 road, vec2 xy, float darkness) {
  float bearing = (xy.x-3601.)/1303.79729;
  float dip = (xy.y-2048.)/1303.79729;
  vec2 heading = vec2(abs(sin(bearing)),cos(bearing));
  vec2 ground = heading * eyeHeight / max(.002,tan(dip)-.037*heading.y);
  float approach = step(.0,bearing);
  vec2 lamp = ground*(1.-.666/eyeHeight);
  if (ground.x<1.6 || ground.x>20.7 || ground.y<7. || ground.y>234.) return road;
  // Thin film of rain on the highway. Break up the reflection on the
  // coarse tarmac. The road drops by 3.7% towards the vanishing point.
  vec2 headingAxis = vec2(.868*aim.w-.496*aim.z,.868*aim.z+.496*aim.w);
  vec2 crossAxis = vec2(headingAxis.y,-headingAxis.x);
  vec2 apart = ground*vec2(sign(bearing),1.);
  vec3 roadRay = normalize(vec3(apart.x,-eyeHeight-.037*ground.y,ground.y));
  vec3 grit = textureLod(grain,apart*vec2(.133,.041),1.85).rgb-.5;
  vec3 uneven = textureLod(grain,apart*vec2(.019,.003),.13).rgb-.5;
  vec3 slope = normalize(vec3(grit.x*.079,1.,.037+.125*grit.y+.074*uneven.y));
  vec3 mirror = reflect(roadRay,slope);
  vec3 dir = vec3(0.,max(.004,mirror.y),0.);
  dir.xz = headingAxis*mirror.z + crossAxis*mirror.x;
  vec3 streaks = filteredSky(dir,dir.y);
  float wet = smoothstep(.07,.20,dip)*(1.-smoothstep(17.,20.5,ground.x))*smoothstep(1.7,3.8,ground.x);
  float glaze = (.15+.075*uneven.z+.15*grit.x)*wet*(1.-.86*daylight);
  road = road*(1.-wet*.45)+streaks*glaze*vec3(.52,.72,1.);
  // Every cell has its own trail, finish and offset. A lane has a single
  // speed, so a car can never pass through the car ahead.
  float stripe = (ground.x*.912-2.88)/3.565;
  float lane = clamp(floor(stripe),0.,3.);
  float id = lane+approach*4.;
  float lateral = 4.666+lane*3.565;
  float direction = 1.-approach*2.;
  float speed = 18.7-1.82*lane+1.25*series(id+4.4);
  float gap = 35.+13.*series(id+8.7);
  float offset = seconds*speed*direction+gap*series(id+11.);
  float cell = (lamp.y-offset)/gap;
  float index = floor(cell+.5);
  float phase = index*8.+id;
  float service = series(phase+19.755);
  if (service<.188) return road;
  // As the commute thins out, keep the same car in the same lane. Let
  // its journey fade separately so scrubbing backwards is continuous.
  float trafficLevel = 1.;
  if (service<.651) {
    float pace = (service-.188)/.463;
    float end = 20.44+3.69*pace;
    float start = 30.72-2.53*pace;
    trafficLevel -= smoothstep(end,end+.57,nightHour)-smoothstep(start,start+.62,nightHour);
    if (trafficLevel<=0.) return road;
  }
  vec3 background = road;
  // Feather the illuminated patches into the surrounding pavement before
  // the next lane or vehicle takes over the radiance calculation.
  float fade = trafficLevel*(1.-smoothstep(.331,.499,abs(index-cell)));
  fade *= 1.-smoothstep(.36,.499,abs(stripe-lane-.5));
  fade *= 1.-smoothstep(153.,226.,ground.y);
  float seed = series(phase+8.41);
  float z = gap*index+offset + (series(phase+99.6)-.5)*gap*.268;
  if (z<1.) return road;
  lateral += (series(phase+33.1)-.5)*.24;
  float distance = lamp.y-z;
  float along = -distance*direction;
  float q = abs(lamp.x-lateral);
  float sharp = .835 + .165*series(phase+7.13);
  vec3 signal = mix(vec3(1.,.017,.002),mix(vec3(1.,.75,.48),vec3(.75,.89,1.),seed),approach);

  float trail = mix(3.1+.114*speed,4.73+.129*speed,darkness)*(.76+.39*seed);
  // Ground contact softens along the shutter, then the shadow lengthens
  // away from the Sun. The highway is 29.8° left of the panorama centre.
  vec2 axis = vec2(.868*aim.w-.496*aim.z,.868*aim.z+.496*aim.w);
  vec2 light = vec2(-direction*dot(sun.xz,vec2(axis.y,-axis.x)),dot(sun.xz,axis));
  vec2 shade = ground-vec2(lateral,z+2.14-.5*direction*trail);
  vec2 displaced = shade+light*.61/max(.42,sun.y);
  float softness = .61+.39*trail+.009*z;
  float contrast = 1.-.91*smoothstep(27.,116.,z);
  vec2 shadow = max(vec2(0.),abs(displaced)-vec2(.73,1.84))/vec2(.314,softness);
  vec2 occlusion = max(vec2(0.),abs(shade)-vec2(.72,1.83))/vec2(.254,softness);
  road *= 1.-.45*exp(-dot(shadow,shadow))*daylight*illumination*contrast;
  road *= 1.-.71*exp(-dot(occlusion,occlusion))*contrast;
  // Bound the *whole* projected body, from the road contact to the
  // roof at 1.64 m. A range centred on the lamps clips distant bumpers.
  float from = z-(1.-approach)*trail;
  float to = (z+approach*trail+4.7) * eyeHeight/(eyeHeight-1.64);
  if (ground.y>=from && ground.y<=to) {
    road = bodywork(road,ground,lateral,z,seed,darkness,approach,trail);
  }
  // The headlamps illuminate the asphalt ahead. Their reflection is
  // wider and rougher than the direct light streaks.
  float lead = z-ground.y;
  float haze = .073+.0016*z;
  float spread = .49+max(lead,0.)*.057;
  float shine = (abs(ground.x-lateral)-.644)/spread;
  float beam = exp(-.48*shine*shine-lead*lead*.0104) * smoothstep(-.55,1.55,lead);
  float rough = textureLod(grain,ground*vec2(.085,.021),1.45).x;
  road += signal*beam*darkness*(.04+.165*approach)*(.58+.67*rough);
  float smear = (abs(ground.x-lateral)-.68+grit.x*.23)/(.16+.002*z);
  float shineLength = lead-1.3;
  float sheen = exp(-.71*smear*smear-.018*shineLength*shineLength);
  road += signal*darkness*sheen*wet*(.33+.94*rough)*(.68+.46*grit.z);

  float width = .092+.0007*z;
  float front = .17+.0044*z+.000047*z*z;
  float crossDistance = abs(q-.67);
  float r = crossDistance/width;
  float end = max(-along,along-trail)/front;
  float streak = exp(-r*r-max(0.,end)*max(0.,end));
  float tip = exp(-r*r*.6-distance*distance/(front*front));
  float cone = crossDistance/(haze*2.52);
  float tail = end*.269;
  float glow = exp(-cone*cone-max(0.,tail)*max(0.,tail));
  float falloff = exp(-max(along,0.)*.83/trail)*(1.-smoothstep(.46,1.07,along/trail));
  float exposure = mix(.011,2.77,darkness)*sharp;
  float strength = 1.23*streak*falloff+.135*glow*falloff+tip*1.56;
  return mix(background,road+signal*strength*exposure,fade);
}

vec3 bridge(vec3 color,vec3 photo,vec3 maps,vec2 xy) {
  float dusk = 1.-smoothstep(-.112,.045,sun.y);
  if (dusk>0.) {
    // The four luminaires above the central reservation.
    vec2 p = xy-vec2(3596.5,1538.8);
    vec2 core = vec2(abs(p.x)-41.,abs(p.y)-5.);
    core.x *= .48;
    float lens = 2.2/(.32+.0072*dot(core,core));
    float glow = exp(-length(p*vec2(.68,1.))*.0128);
    float flare = exp(-abs(p.y)*.4-abs(p.x)*.0063);
    vec3 bulbs = vec3(1.,.74,.44)*(lens+.179*glow+.125*flare);
    vec3 warmth = vec3(1.,.504,.185);
    if (abs(xy.x-3601.)<73. && xy.y>2070. && xy.y<2156.) {
      warmth = mix(vec3(1.,.027,.007),vec3(.84,.923,1.),step(3601.,xy.x));
    }
    // Distant street lights and the lamp over the road stay on. Each
    // window in the flats has a slightly different colour and bedtime.
    float lit=dusk, fill=dusk;
    if (xy.x>4210. && xy.y<2212.) {
      float phase=clamp((maps.g-.125)*1.16,0.,1.);
      float evening=20.29+4.73*phase;
      float dawn=28.16+2.76*phase;
      float asleep=smoothstep(evening,evening+.39,nightHour)-smoothstep(dawn,dawn+.49,nightHour);
      float on=smoothstep(.024+.37*phase,.40+.49*phase,dusk);
      float awake=1.-asleep*.986*(1.-smoothstep(.86,.95,phase));
      // Each pane turns off separately. The faint spill on shared
      // walls fades over the whole evening, with no hard boundary
      // between the illumination of neighbouring rooms.
      float block=smoothstep(4210.,4350.,xy.x)*(1.-smoothstep(2157.,2212.,xy.y));
      float night=smoothstep(20.3,24.7,nightHour)-smoothstep(28.,31.,nightHour);
      float interior=smoothstep(.031,.141,maps.r)*smoothstep(.03,.12,maps.g);
      fill = dusk*(1.-.73*night*block);
      lit = mix(fill,on*awake,interior);
      vec3 bulb = mix(vec3(1.,.85,.74),vec3(.93,1.14,1.6),phase);
      warmth *= mix(vec3(1.),bulb,interior);
    }
    vec3 windows = warmth*2.93*maps.r*maps.r;
    vec3 spill = vec3(1.,.504,.185)*1.03*maps.b*maps.b*photo.g*photo.g;
    color += bulbs*dusk + windows*lit + spill*mix(fill,lit,.14);
  }
  if (maps.g>.002 && (xy.x<=4300. || xy.y>=2180.)) color=mix(color,traffic(color,xy,dusk),maps.g);
  return color;
}
