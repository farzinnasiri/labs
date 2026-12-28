uniform vec3 pole;
uniform vec3 sun;
uniform vec3 starRot;
uniform sampler2D starlight;
uniform float seconds;
uniform float ringAmount;
uniform vec2 ringSun;
uniform float illumination;
uniform float castShadow;
uniform float cloudOffset;
uniform int site;
uniform sampler2D bands;
uniform sampler2D clouds;
uniform sampler2D skyView;
const float PI = 3.14159265359;
const float TAU = 2.*PI;
float night, daylight, twilight;

void setSkyLight() {
  night = 1.-smoothstep(-.235,-.063,sun.y);
  daylight = smoothstep(-.066,.3,sun.y);
  twilight = smoothstep(-.224,-.075,sun.y)*(1.-smoothstep(-.03,.157,sun.y));
}

// The equatorial plane passes through Earth's centre. Distances are in Earth
// radii, with the eye at (0,1,0) in the frame used by ephemeris().
vec4 rings(vec3 ray) {
  if (ringAmount <= 0.) return vec4(0.);
  float plane = dot(ray,pole);
  float t = -pole.y / (sign(plane) * max(.000001,abs(plane)) + 1e-8);
  vec3 point = vec3(0.,1.,0.) + t * ray;
  float r = length(point);
  float coord = (r - 1.09) / 1.26;
  float footprint = max(fwidth(coord),1./8192.);
  float angleWidth = max(.00045, fwidth(plane));
  // Determine the footprint before any per-pixel exit. Most sky rays
  // miss the annulus. Only a near-equatorial observer needs the separate
  // line-of-sight treatment below even when the planar test misses.
  bool edgeOn = abs(pole.y) < .003;
  bool missRing = t<=0. || coord<0. || coord>1.;
  if (missRing && !edgeOn) return vec4(0.);
  vec3 profile = textureLod(bands, vec2(coord,.5), max(0.,log2(float(textureSize(bands,0).x)*footprint*.73))).rgb;
  float tau = profile.r / max(.05,1.-profile.r);
  float a = 1. - exp(-tau / max(.03,abs(plane)));
  if (missRing) a = 0.;

  // Occlusion of the sunlight by Earth. The width of the penumbra grows
  // with the ring particle's separation from the planet along the sun ray.
  float behind = max(0.,-dot(point,sun));
  float miss = length(point + sun*behind);
  float penumbra = .00465 * behind + .002;
  float visible = smoothstep(1.-penumbra,1.+penumbra,miss);
  float redRim = exp(-abs(miss-.999)*41.);
  vec3 light = vec3(visible) * mix(vec3(1.),vec3(1.,.51,.22),redRim)
             + vec3(.24,.041,.009) * redRim;

  float phase = max(0.,dot(ray,sun));
  float backlight = (.20 + .83*exp(-tau*1.6))*(.62 + .61*phase*phase);
  float direct = mix(backlight, 1.,ringSun.x) * ringSun.y;
  direct += (.18+.7*exp(-tau*1.8)) * pow(phase,12.);
  vec3 ice = mix(vec3(.975,.99,1.),vec3(.9,.65,.38),profile.b);
  vec3 colour = ice*profile.g * (light * direct * 1.45 + vec3(.006,.012,.026));
  colour *= mix(vec3(1.), vec3(1.35,.86,.72), twilight*.79);
  colour *= mix(vec3(1.),vec3(.97,1.,1.16),night);

  // The eye adapts to a much brighter sky by day. Broad ice lanes are
  // cooler and lower in contrast, but keep the resolved albedo variations.
  // Atmospheric haze gives the lowest arc a longer, softer falloff.
  float adaptation = daylight * (.54+.46*sqrt(illumination));
  float high = .26+.74*smoothstep(.018,.25,ray.y);
  vec3 dayIce = vec3(.399,.408,.448)*high*(.42+.962*profile.g);
  colour *= mix(vec3(1.),dayIce,adaptation);

  // At zero latitude the disc degenerates into a line through the zenith.
  // Keep the unresolved edge just visible at one display pixel.
  if (edgeOn) {
    float along = sqrt(ray.y*ray.y + 1.84*1.84-1.) - ray.y;
    float offset = abs(plane + pole.y/along);
    float edge = 1. - smoothstep(.00032,.00053+angleWidth*.83,offset);
    vec3 q = vec3(0.,1.,0.)+ray*along;
    float clearance = length(q-sun*min(0.,dot(q,sun)));
    float lit = smoothstep(.914,1.064,clearance);
    float f = smoothstep(.0004,.003,abs(pole.y));
    colour = mix(vec3(1.45,1.27,1.03)*(.023+.977*lit),colour,f);
    a = mix(edge,a,f);
  }
  return vec4(colour,a*ringAmount);
}

vec3 extinct(float y) {
  float mass = inversesqrt(y*y + .0013);
  return exp(-vec3(.078,.132,.247) * mass);
}

vec3 stars(vec3 d) {
  // Hour angle minus sidereal time equals negative right ascension.
  // The NASA map has 0h at its centre and RA increases towards the left.
  vec2 h = vec2(d.x*starRot.z,dot(d,vec3(0.,-pole.z,pole.y)));
  vec2 eq = mat2(starRot.x,starRot.y,-starRot.y,starRot.x)*h;
  float dec = asin(clamp(dot(d,pole)*starRot.z,-1.,1.));
  vec2 p = vec2(.5+atan(eq.x,eq.y)/TAU, .5-dec/PI);
  float radiance = texture(starlight,p).r;
  float flicker = .93+.07*sin(seconds*2.7 + 1450.*eq.x + 1856.*eq.y);
  float city = site == 1 ? .44 : 1.;
  vec3 galactic = vec3(.32,.425,.63)*city*min(.055,radiance*radiance);
  vec3 resolved = vec3(.96,.922,1.)*pow(radiance,3.8)*flicker;
  return galactic + resolved;
}

vec3 atmosphere(vec3 d, float facing) {
  float y = max(.0,d.y);
  vec2 p = vec2(sqrt(clamp(.5-.5*facing,0.,1.)), sqrt(y));
  if (castShadow>0.) p.x = .5+.5*p.x*(d.x*sun.z>=d.z*sun.x ? 1. : -1.);
  vec3 c = textureLod(skyView,p,0.).rgb;
  c /= max(vec3(.05),1.0-c);
  float low = exp(-y*4.8);
  float towards = .5+.5*facing;
  float sunset = smoothstep(-.195,-.04,sun.y) * (1.-smoothstep(.0,.21,sun.y));
  // Approximate light that has scattered more than once, with a warmer
  // aerosol layer underneath a cool blue upper atmosphere.
  vec3 multi = vec3(.039,.096,.219) * (.43+low*.39)*smoothstep(-.105,.18,sun.y);
  vec3 dusk = mix(vec3(.24,.094,.109),vec3(1.61,.388,.058),towards*towards);
  multi += dusk * sunset * exp(-y*8.9);
  multi += vec3(.159,.042,.062)*twilight*exp(-abs(y-.115)*9.);
  multi += vec3(.012,.029,.102)*twilight;
  vec3 ambient = mix(vec3(.001,.0035,.014),vec3(.026,.05,.106),low*low);
  ambient += vec3(.015,.013,.024)*low*night;
  vec3 scattered = c*c * vec3(.89,1.,1.10) +
                   multi*mix(vec3(.21,.32,.54),vec3(1.),sqrt(illumination)) + ambient;
  scattered += vec3(.46,.13,.026)*pow(towards,17.)*sunset*exp(-y*6.);
  return scattered * (1.-.094*daylight*smoothstep(.03,.34,y));
}

vec3 weather(vec3 base, vec3 air, vec3 d, float facing) {
  float lon = atan(d.x,d.z) / TAU;
  float lat = asin(min(1.,d.y)) / (PI*.5);
  vec2 p = vec2(lon + cloudOffset - .00081*seconds, 1. - lat);
  float high = texture(clouds,p).r;
  vec2 low = texture(clouds,vec2(p.x+.177 - seconds*.00046,1.-lat*1.11)).gb;
  float shade = clamp(low.g / max(.078,low.r),0.,1.);
  float haze = smoothstep(.0,.045,d.y) * (1.-smoothstep(.72,.93,d.y));
  float sunward = max(0.,dot(d,sun));
  float warm = smoothstep(-.14,-.024,sun.y)*(1.-smoothstep(.03,.25,sun.y));
  vec3 diffuse = mix(vec3(.013,.02,.052),vec3(.87,.95,1.),daylight);
  vec3 sunlight = mix(vec3(1.,.32,.11),vec3(1.,.97,.91),smoothstep(.01,.38,sun.y));
  float direct = smoothstep(-.067,.02,sun.y) * (1.+sunward*sunward*.77) * (.13+.87*illumination);
  diffuse *= .44+.56*illumination;
  vec3 upper = .55*air + .37*diffuse + sunlight * (.76*direct+.39*warm);
  vec3 lower = .27*air + .21*diffuse + sunlight*(.055+.92*shade)*direct;
  lower += warm * mix(vec3(.085,.028,.066),vec3(.83,.23,.054),shade) * (.32+sunward*.6);
  base = mix(base,upper, high*.285*haze);
  return mix(base,lower, low.r*.81*haze);
}

vec3 sky(vec3 d, bool reflected) {
  float facing = dot(d.xz,sun.xz) * inversesqrt(max(.0000001,dot(d.xz,d.xz)*dot(sun.xz,sun.xz)));
  vec3 air = atmosphere(d,clamp(facing,-1.,1.));
  vec4 ring = rings(d);
  vec3 beyond = ring.rgb * ring.a;
  if (night > 0.) beyond += stars(d) * night * (1.-ring.a);
  float sep = distance(d,sun);
  float disk = reflected ? 0. : 1. - smoothstep(.0037,.00535,sep);
  vec3 glow = vec3(1.,.81,.59) * (.006/(.003+sep*sep) + .36*exp(-8.*sep));
  vec3 sunlight = vec3(278.,222.,177.)*disk*(1.-ring.a) + glow*illumination;
  vec3 result = air + (beyond+sunlight) * extinct(d.y);
  return weather(result,air,d,facing);
}
