// The first step down to the lagoon follows a line across the spherical
// plate. During acqua alta a shallow sheet of water covers the paving.
float tide(vec2 xy) {
  float edge = 2048. + 191.*cos((xy.x-5852.)/1303.797);
  float mask = smoothstep(-1.,2.,xy.y-edge);
  // Bases of the two cast-iron lamps, the seated visitor and the kiosk.
  vec2 foot = abs(xy-vec2(5302.,2216.));
  mask *= smoothstep(0.,2.,max(foot.x-33.,xy.y-2234.));
  foot = abs(xy-vec2(7086.,2152.));
  mask *= smoothstep(0.,2.,max(foot.x-21.,xy.y-2173.));
  vec2 visitor = (xy-vec2(7108.,2190.))/vec2(38.,49.);
  mask *= smoothstep(.91,1.08,length(visitor));
  mask *= 1.-smoothstep(6668.,6720.,xy.x)*(1.-smoothstep(2191.,2195.,xy.y))*(1.-smoothstep(6950.,6985.,xy.x));
  return mask*smoothstep(4290.,4550.,xy.x)*(1.-smoothstep(7126.,7260.,xy.x));
}

vec3 acquaAlta(vec3 base, vec3 d, vec2 xy, float wet) {
  float v = -d.y;
  vec2 plane = localFrame(d).xz/max(.02,v);
  // Long ripples from passing boats, broken by a crosswind. Disturb the
  // reflection in the plane of the quay, independent of the camera lens.
  vec2 flow = vec2(.021,-.043)*seconds;
  vec2 swell = texture(grain,plane*vec2(.007,.021)+flow*.29).xy-.5;
  vec2 wind = texture(grain,plane*vec2(.037,.135)+flow+.003*swell).zw-.5;
  vec2 capillary = texture(grain,plane*vec2(.107,.278)-flow*.83).xy-.5;
  vec2 wave = sin(plane.y*vec2(13.1,39.)+plane.x*vec2(4.,-7.)-seconds*vec2(2.4,4.7)+swell);
  vec2 slope = .009*swell+.015*wind+.011*capillary+.0025*wave;
  // The kiosk shelters the water immediately in front of it. Reduce
  // capillary chop there so the reflected roof keeps a continuous edge.
  float shelter = smoothstep(6610.,6710.,xy.x)*(1.-smoothstep(6960.,7050.,xy.x));
  slope *= 1.-.69*shelter;
  slope.x *= .48;
  if (dropCount>0) slope += wake(plane);
  vec3 n = normalize(vec3(slope.x*aim.z+slope.y*aim.w,1.,slope.y*aim.z-slope.x*aim.w));
  vec3 ray = reflect(d,n);
  float depth = ray.y/max(.1,length(ray.xz));
  vec3 image = filteredSky(ray,v);
  // Separate depths for close objects and the island across the canal.
  // Mirroring a lamp in water adds twice the eye-to-foot slope to its
  // elevation. A single flipped photograph would make the posts float.
  float x = xy.x + 1303.797*dot(ray.xz,vec2(d.z,-d.x));
  float dist = xy.y-2048.-191.*cos((xy.x-5852.)/1303.797);
  float nearEdge = 1.-smoothstep(9.,148.,dist);
  // Shallow posts break up the reflection at the waterline. The lower
  // rails overhang the paving by less than a metre.
  float dock = min(min(abs(x-5617.),abs(x-5731.)),min(abs(x-6075.),abs(x-6252.)));
  dock = min(dock,min(abs(x-5167.),abs(x-5273.)));
  float bollard = (1.-smoothstep(4.,8.,dock))*(1.-smoothstep(32.,108.,dist+wind.x*23.));
  float rail = max(1.-smoothstep(55.,60.,abs(x-5674.)),1.-smoothstep(85.,94.,abs(x-6163.)));
  rail = max(rail,1.-smoothstep(48.,58.,abs(x-5220.)));
  float reflectedRail = rail*(1.-smoothstep(1.,16.,dist+wind.x*14.));
  float stanchion = min(abs(x-5379.),min(abs(x-5712.),abs(x-6074.)));
  float poles = (1.-smoothstep(4.,7.,stanchion))*(1.-smoothstep(105.,148.,dist+wind.x*26.));
  image *= 1.-.84*max(max(reflectedRail,bollard),poles);
  image *= 1.-.54*nearEdge;
  float nearPost = 1.-smoothstep(81.,108.,abs(x-5302.));
  float rightPost = 1.-smoothstep(58.,70.,abs(x-7085.));
  float cabin = smoothstep(6670.,6740.,x)*(1.-smoothstep(6955.,7020.,x));
  // Do not interpolate depth across the cabin silhouette. That
  // stretched a narrow strip of roof over the full height of the hut.
  float shift = .284*nearPost+.194*rightPost;
  if (cabin>0.) shift=.194;
  vec2 at = vec2(x,2048.-atan(depth-shift)*1303.797);
  vec4 obj = textureLod(land,(at-vec2(left,1440.))/vec2(4096.,1536.),1.15+1.21*cabin);
  float opacity = obj.a;
  if (nearPost+rightPost+cabin > 0.) {
    // Limit the near layer to the upright and its ornate crown.
    float stem = 1.-smoothstep(8.,16.,min(abs(x-5302.),abs(x-7085.)));
    float crown = 1.-smoothstep(1920.,1942.,at.y-53.*rightPost);
    opacity *= max(cabin,max(stem,crown));
  }
  image = mix(image,obj.rgb*obj.rgb*(.034+.77*daylight),opacity);
  float dusk = 1.-smoothstep(-.116,.061,sun.y);
  if (dusk>0. && (abs(x-5302.)<580. || abs(x-7085.)<510.)) {
    bool leftLamp = x<6200.;
    vec2 lamp = vec2(x,2048.-atan(depth-(leftLamp?.284:.194))*1303.797);
    vec3 gleam = leftLamp ? lantern(lamp-vec2(5302.,1780.),2.9,.091)
               + lantern(lamp-vec2(5231.,1868.),2.3,.103)
               + lantern(lamp-vec2(5373.,1856.),2.3,.103)
           : lantern(lamp-vec2(7085.,1875.),1.85,.158)
           + lantern(lamp-vec2(7043.,1928.),1.57,.156)
           + lantern(lamp-vec2(7124.,1938.),1.57,.156);
    image += gleam*dusk;
  }
  // Stone still shows through the shallows in the gaps between ripples.
  float joint = textureLod(relief,(xy-vec2(left,1440.))/vec2(4096.,1536.),0.).b;
  float fresnel = (.21+.73*pow(1.-v,3.8))*(.77+.35*joint);
  return mix(base,base*(.3+.33*daylight)+image*fresnel,wet);
}
