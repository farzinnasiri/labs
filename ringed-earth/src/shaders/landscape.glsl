uniform sampler2D reflectedSky;
uniform vec3 drops[5];
uniform int dropCount;

// A moving packet of capillary waves. Its slope perturbs the reflected
// direction, so a disturbance carries the actual sky and lights with it.
vec2 wake(vec2 p) {
  vec2 slope = vec2(0.);
  for (int i=0;i<dropCount;i++) {
    vec2 delta = p-drops[i].xy;
    float age = seconds-drops[i].z;
    float radius = length(delta);
    float path = radius-age*1.17;
    float band = exp(-path*path*14.-age*1.75)*smoothstep(0.,.066,age);
    slope += .135*band*cos(path*38.)*delta/max(.025,radius);
  }
  return slope;
}

// At grazing angles a pixel sees more variation in elevation than azimuth.
// Sample the combined radiance at a continuous roughness, with two softer
// flanking taps across the elevation of the reflected band.
vec3 filteredSky(vec3 ray, float v) {
  vec2 uv = vec2(.5+atan(ray.x,ray.z)/TAU,asin(min(ray.y,1.))*(2./PI));
  float spread = smoothstep(.015,.26,v);
  // A nearly still patch of lake still contains many unresolved
  // capillary waves. Integrate over those slopes before projecting them
  // onto the water, or the dark ring divisions trace contour lines.
  float level = site==2 ? mix(2.13,1.77,spread) : mix(1.48,.76,spread)+(site==3?.36:0.);
  vec2 delta = vec2(0.,site==2?mix(.013,.0097,spread):mix(.0092,.0053,spread));
  vec3 a = textureLod(reflectedSky,uv,level).rgb;
  vec3 b = textureLod(reflectedSky,uv+delta,level+.42).rgb;
  vec3 c = textureLod(reflectedSky,uv-delta,level+.42).rgb;
  return 2.*a*a+b*b+c*c;
}

vec2 cityUV(vec2 xy) {
  return (xy-vec2(3850.,1536.))/vec2(4096.,1024.);
}

vec3 ground(vec3 rgb, vec3 ray, vec2 xy) {
  float y = ray.y;
  vec3 c = rgb;
  if (site == 1) {
    // Neutralise the original warm reflected sunlight in the lagoon.
    float gold = smoothstep(.08,.27, c.r-c.b);
    c = mix(c,vec3(c.g)*vec3(.87,.97,1.),gold*.82);
    c = mix(c,c.bgr,.13);
    // The source is shot towards a sunrise. Lift the warm veil off the
    // island at midday and preserve local stonework and tile contrast.
    float island = 1.-smoothstep(2045.,2054.,xy.y);
    float east = 1.-smoothstep(4610.,6170.,xy.x);
    vec3 veil = vec3(.234,.246,.279) + east*vec3(.177,.133,.091);
    vec3 stone = max(.46*c,(c-veil)*1.48);
    vec3 broad = textureLod(land,(xy-vec2(left,1440.))/vec2(4096.,1536.),2.3).rgb;
    stone += (rgb-broad)*.29;
    c = mix(c,stone,daylight*island);
    c *= mix(vec3(1.),vec3(1.098,1.046,.947),daylight);
    c *= 1.-.172*daylight*(1.-island)*(1.-smoothstep(2052.,2166.,xy.y));

  }
  if (site == 2) {
    c *= vec3(.91,.97,1.05);
    float mist = smoothstep(3860.,4660.,xy.x) * (1.-smoothstep(2052.,2075.,xy.y));
    c = mix(c, clamp(c*.91 - .21,0.,1.),mist);
    c *= mix(vec3(1.),vec3(.85,.96,1.025),mist*daylight);
  }
  vec3 albedo = pow(max(c,vec3(.0)),vec3(2.16));
  float facing = dot(ray.xz,sun.xz);
  vec3 ambient = mix(vec3(.006,.014,.033),vec3(.38,.57,.83),daylight);
  float nearDusk = smoothstep(-.156,.027,sun.y) * (1.-smoothstep(.0,.3,sun.y));
  ambient += vec3(.11,.055,.073) * nearDusk;
  vec3 key = mix(vec3(1.,.34,.12),vec3(1.,.885,.70),smoothstep(.0,.48,sun.y));
  float strength = smoothstep(-.038,.20,sun.y)*(.74-.32*facing)*illumination;
  vec3 color = albedo * (ambient*(.39+.61*illumination) + key*strength);
  if (site == 1) {
    // Narrow band of open water between the gondolas and the far shore.
    float water = smoothstep(2043.,2058.,xy.y) * (1.-smoothstep(2120.,2146.,xy.y)) *
                  smoothstep(.42,.81,c.g);
    color += water*(ambient*.12 + nearDusk*vec3(.2,.07,.042))*(.94+.06*sin(2.*seconds+xy.y));
  }
  float horizon = exp(-abs(y)*18.);
  if (site == 2) {
    horizon *= .52;
    // The sheltered side of the breakwater is in the original plate.
    // Keep the boat, rope and stone revetment out of the skylight tint.
    vec2 p = xy-vec2(2500.,2045.);
    float bank = 707.-.68*max(0.,p.y-217.)-.00034*pow(max(0.,p.y-217.),2.);
    bank -= .88*max(0.,213.-p.y);
    float inlet = smoothstep(146.,184.,p.y)*(1.-smoothstep(bank-48.,bank,p.x));
    float grey = smoothstep(.06,.27,c.g)*(1.-smoothstep(.085,.20,abs(c.r-c.b)));
    color = mix(color,color*vec3(.53,1.19,1.34)+vec3(.008,.074,.10),inlet*grey*daylight);
  }
  if (site == 0) {
    // The white tower and limewashed gable pick up a cool ambient fill.
    float tower = 1.-smoothstep(41.,65.,abs(xy.x-5051.));
    float cottage = smoothstep(4730.,4880.,xy.x)*(1.-smoothstep(5230.,5461.,xy.x));
    float pool = exp(-.000186*dot(xy-vec2(4958.,1971.),xy-vec2(4958.,1971.)));
    color += albedo*night*(vec3(.029,.086,.164)*max(tower,cottage*.51)
      *(1.-smoothstep(1990.,2051.,xy.y)) + vec3(.77,.324,.09)*pool);
  }
  if (site == 1) horizon *= 1.-.65*daylight;
  color += vec3(.002,.003,.006) + horizon * (vec3(.024,.037,.057)*daylight + vec3(.04,.023,.023)*nearDusk);
  if (site == 1) {
    // Reflected blue skylight and small pools of sodium light separate
    // the cross-bracing of the gondola piers from the distant island.
    float near = smoothstep(2043.,2075.,xy.y)*(1.-smoothstep(2198.,2236.,xy.y));
    float late = (1.-daylight);
    color += albedo*vec3(.027,.121,.257)*late*(.24+.76*near);
    float spots = exp(-abs(xy.x-5380.)*.017) + exp(-abs(xy.x-5713.)*.017)
                + exp(-abs(xy.x-6075.)*.017) + .43*exp(-abs(xy.x-6785.)*.005);
    color += vec3(1.,.44,.095)*albedo*late*1.12*spots*near;
    color *= mix(vec3(1.),vec3(1.09,1.052,.885),daylight);
  }
  return color + reflectedIce(albedo,ray,xy);
}

vec3 lantern(vec2 delta, float intensity, float scale) {
  float d = length(delta)*scale;
  // Faint diffraction from the lens iris remains visible around a
  // clipped lamp. Keep its long spikes much dimmer than the glass.
  vec2 offset = abs(delta)*scale;
  float spike = exp(-min(offset.x,offset.y)*6.7-d*.29);
  return vec3(1.,.455,.127)*intensity*(3.12/(.19+d*d)+.065*exp(-d*.16)+.28*spike);
}

uniform vec4 beaconAxis;
uniform vec4 beaconOptics;

float shaft() {
  vec2 q = (uv-.5)*viewport - beaconAxis.xy;
  float along = dot(q,beaconAxis.zw);
  if (along<=0.) return 0.;
  float across = abs(dot(q,vec2(-beaconAxis.w,beaconAxis.z)));
  float travel = along * beaconOptics.y;
  float width = beaconOptics.x * (.0041 + travel*.021);
  float r = across/width;
  if (r>7.) return 0.;
  float phase = beaconOptics.z;
  float lobe = .35+.65*max(0.,phase)*max(0.,phase);
  float profile = 1.-smoothstep(.32,1.52,r)+.18*exp(-.112*r*r);
  return lobe * profile * exp(-.9*travel) / (1.+3.6*travel);
}

vec3 lights(vec2 xy,vec3 ray,float coverage) {
  float dusk = 1.-smoothstep(-.12,.076,sun.y);
  vec3 c = vec3(0.);
  if (dusk<=0.) return c;
  if (site == 0) {
    vec2 p = xy-vec2(5050.5,1589.5);
    float sweep = beaconOptics.w;
    // When the optic is turned away the shaft passes behind the tower.
    float occlusion = coverage*(1.-smoothstep(-.28,.07,beaconOptics.z));
    c += vec3(1.,.945,.84)*shaft()*smoothstep(.0,.11,ray.y)*(1.-occlusion);
    c += lantern(p,.31+2.6*sweep,.109);
    c += vec3(1.,.93,.79) * (2.31*exp(-dot(p,p)*.008)
      + exp(-abs(p.y)*.45-abs(p.x)*.011)*sweep*.35);
    c += lantern(xy-vec2(4958.,1971.),.41,.2);
  }
  if (site == 1 && xy.y > 1460.) {
    // Outside their pool of light these lamps contribute less than
    // a display level. Limit the expensive glass and diffraction work.
    if (abs(xy.x-5302.)<510. && xy.y<2250.) {
      c += lantern(xy-vec2(5302.,1780.),1.41,.148);
      c += lantern(xy-vec2(5231.,1868.),1.13,.147);
      c += lantern(xy-vec2(5373.,1856.),1.13,.147);
    }
    if (abs(xy.x-7085.)<360. && xy.y<2230.) {
      c += lantern(xy-vec2(7085.,1875.),1.2,.21);
      c += lantern(xy-vec2(7043.,1928.),.93,.23);
      c += lantern(xy-vec2(7124.,1938.),.93,.23);
    }
    if (abs(xy.y-1984.)<185. && abs(xy.x-5764.)<520.) {
      c += lantern(xy-vec2(6103.,1984.),.48,.29);
      c += lantern(xy-vec2(5749.,1982.),.48,.29);
      c += lantern(xy-vec2(5425.,1985.),.48,.29);
    }
    c *= smoothstep(1460.,1650.,xy.y);
    // Warm glass panes retain their cool metal caps and filigree.
    if (xy.y<1920. && xy.y>1740. && abs(xy.x-5302.)<105.) {
      vec3 glass = textureLod(land,(xy-vec2(left,1440.))/vec2(4096.,1536.),0.).rgb;
      float pane = smoothstep(.5,.85,glass.r)*coverage;
      vec2 top = xy-vec2(5302.,1780.);
      vec2 arm = vec2(abs(top.x)-71.,top.y-82.+6.*sign(top.x));
      float lens = min(length(top/vec2(24.,30.)),length(arm/vec2(21.,28.)));
      c += vec3(1.55,.47,.064)*pane*(1.-smoothstep(.76,1.24,lens));
    }
  }
  return c*dusk;
}

// Project two scales of wind-driven waves onto the water plane, then trace
// the perturbed reflection through the same sky as the direct view.
vec3 reflectionRay(vec3 d, out vec2 f) {
  float v = max(.001,-d.y);
  vec2 p = d.xz / v;
  vec2 wind = seconds*vec2(.014,.019);
  f = texture(grain,p*vec2(.035,.076)+wind).xy-.5;
  f += .72*(texture(grain,p*vec2(.084,.169)-wind*.73).yz-.5);
  f += .4*(texture(grain,p*vec2(.24,.365)+wind*.87).xw-.5);
  f *= (site == 2 ? .059 : .109) * smoothstep(.0,.045,v);
  if (site==2) {
    // A crosswind breaks the clean edges of the longer facets.
    vec2 diag = vec2(.866*p.x+.5*p.y,-.5*p.x+.866*p.y);
    f += (texture(grain,diag*vec2(.36,.63)+wind*1.07).zx-.5)*.029*smoothstep(.038,.19,v);
  }
  // Long ripples survive the minification of the capillary waves in the
  // distance. Anchor both in the world so the water stays put while panning.
  vec2 swell = texture(grain,p*vec2(.0021,.0055)+wind*vec2(.12,-.14)).zw-.5;
  f += swell * (site==3 ? .044 : .017) * smoothstep(0.,.04,v);
  // Two travelling wave trains break the repeated grain into patches
  // with different slopes and winds. Filter them out at long distance.
  vec2 wave = vec2(dot(p,vec2(1.3,4.7)),dot(p,vec2(-2.2,7.3)));
  wave = sin(wave+seconds*vec2(-2.2,-2.8)+2.4*swell);
  f += vec2(wave.x-wave.y,wave.x+wave.y) * vec2(.0018,.0032)*smoothstep(.032,.118,v);
  if (dropCount>0) {
    vec2 ripple = wake(localFrame(d).xz/v);
    f += mat2(aim.z,-aim.w,aim.w,aim.z)*ripple;
  }
  vec3 ray = reflect(d,normalize(vec3(f.x,1.,f.y)));
  ray.y = max(.001,ray.y);
  return ray;
}

vec3 water(vec3 reflectance, vec3 d, vec3 ray, vec2 pos, vec2 f) {
  float v = max(.001,-d.y);
  if (site == 3) {
    // At sea, crests occlude part of the horizon reflection. A low
    // horizon line gives distance and keeps the solar path distinct.
    reflectance *= mix(vec3(.735,.806,.866),vec3(.67,.75,.81),smoothstep(.0,.016,v));
  }
  if (sun.y>-.012 && illumination>.001) {
    // At a grazing angle a pixel can cover many small wave crests. Spread
    // the solar disc over the unresolved distribution of facet normals to
    // keep the glitter path bright and stable as the camera moves.
    vec3 delta = ray - sun;
    float sx = .007 + .025*v;
    float sy = mix(.053,.016,smoothstep(.01,.17,v));
    float q = dot(delta.xz,delta.xz)/(sx*sx)+delta.y*delta.y/(sy*sy);
    float glint = exp(-.5*q)*(.00465*.00465)/(2.*sx*sy);
    glint *= smoothstep(-.012,.003,sun.y)*illumination;
    reflectance += vec3(278.,222.,177.)*extinct(max(0.,sun.y))*glint;
  }
  if (site == 2 && ray.y<.21) {
    vec2 ref = vec2(pos.x - f.x*160.,2048.-asin(min(.99,ray.y))*1303.797);
    vec4 farShore = textureLod(land,(ref-vec2(left,1440.))/vec2(4096.,1536.),3.8);
    if (farShore.a>.001) reflectance = mix(reflectance,ground(farShore.rgb,ray,ref),farShore.a*.85);
  }
  if (site == 1) {
    float wave = texture(grain,vec2(pos.x*.00091, v*8.-seconds*.028)).x-.5;
    vec2 sampleAt = vec2(pos.x+wave*11.+f.x*112.,2048.-v*275. + f.y*225.+wave*9.);
    vec3 shine = textureLod(lightMap,cityUV(sampleAt),1.).rgb;
    vec4 reflected = textureLod(land,(sampleAt-vec2(left,1440.))/vec2(4096.,1536.),1.8);
    float dusk = 1.-smoothstep(-.105,.033,sun.y);
    reflectance *= 1.-.56*reflected.a;
    reflectance += vec3(.19,.21,.23)*reflected.a*reflected.rgb*reflected.rgb*daylight;
    reflectance += vec3(1.,.48,.19)*dusk*(shine.r*1.35+.057*shine.b);
  }
  float grazing = 1.-clamp(.5*length(ray-d),0.,1.);
  float fresnel = site==3 ? .044+.925*pow(grazing,5.) : .25+.77*pow(grazing,4.);
  vec3 deep = mix(vec3(.001,.007,.015),vec3(.016,.095,.134),daylight);
  if (site==2) {
    deep = mix(deep,vec3(.001,.117,.141),daylight);
    reflectance *= mix(vec3(1.),vec3(.66,.93,1.),daylight);
  }
  return mix(deep,reflectance,min(1.,fresnel))*(1.+f.y*2.);
}
