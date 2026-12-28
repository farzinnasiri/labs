uniform vec3 pole;
uniform vec3 sun;
uniform vec3 starRot;
uniform sampler2D starlight;
uniform float seconds;
uniform float ringAmount;
uniform vec2 ringSun;
uniform float illumination;
uniform float castShadow;
uniform vec2 cloudOffset;
uniform int site;
uniform sampler2D bands;
uniform sampler2D clouds;
uniform sampler2D grain;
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
vec4 rings(vec3 ray, out vec3 halo) {
  halo = vec3(0.);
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
  float lod = max(0.,log2(float(textureSize(bands,0).x)*footprint*.73));
  vec3 profile = textureLod(bands,vec2(coord,.5),lod).rgb;
  float tau = profile.r / max(.05,1.-profile.r);
  float a = 1. - exp(-tau / max(.03,abs(plane)));
  if (missRing) a = 0.;

  // Occlusion of the sunlight by Earth. The width of the penumbra grows
  // with the ring particle's separation from the planet along the sun ray.
  float behind = max(0.,-dot(point,sun));
  float miss = length(point + sun*behind);
  float penumbra = .00465 * behind + .002;
  float visible = smoothstep(1.-penumbra,1.+penumbra,miss);
  // Grazing sunlight is reddened by the limb. Further from the edge
  // a cool secondary reflection remains on the underside of the ice.
  float limb = exp(-abs(miss-1.)*18.);
  float rim = exp(-abs(miss-1.)*92.);
  vec3 light = vec3(visible) * mix(vec3(1.),vec3(1.,.165,.028),limb)
             + vec3(1.13,.125,.012)*rim;

  // Bright ridges and dusty lanes scatter differently as the Sun moves.
  // The unlit face is brightest where the thinnest material transmits.
  float phase = dot(ray,sun);
  float glare = pow(max(0.,phase),15.);
  float opposition = pow(max(0.,-phase),6.);
  float thin = exp(-1.3*tau);
  float direct = mix((.19+1.48*thin)*(.58+.73*max(0.,phase)),1.,ringSun.x)*ringSun.y;
  direct += (.11+1.3*thin)*glare + 1.16*opposition*ringSun.x;
  vec3 ice = mix(vec3(.088,.315,.72),vec3(1.,.997,.957),smoothstep(.4,.96,profile.g));
  ice = mix(ice,vec3(1.,.41,.138),smoothstep(.28,.92,profile.b)*.87);
  float relief = .11 + 1.41*profile.g*profile.g;
  // Resolve the bright edges of ice rafts against the local mean density.
  vec2 mean = textureLod(bands,vec2(coord,.5),max(5.,lod+2.35)).rg;
  float edge = max(0.,profile.g-mean.y+.62*(profile.r-mean.x));
  float hot = edge*edge*12.;
  float y = max(ray.y,0.);
  float adaptation = daylight * (.43+.57*sqrt(illumination));
  float path = smoothstep(.032,.38,y);
  vec3 tint = mix(vec3(1.),vec3(1.6,.93,.58),twilight*(1.-path*.85));
  vec3 veil = vec3(.014,.028,.061)*(.34+.66*ringSun.y);
  vec3 colour = (ice*relief + vec3(1.,.92,.76)*hot) *
    (light*tint*direct*(1.16+.38*path) + veil);
  colour *= mix(vec3(1.),vec3(.93,1.,1.02)*(.44+.56*path),adaptation);
  // Fine, unresolved clusters light up in the less opaque lanes.
  // Local coordinates keep the facets fixed to the plane under zoom.
  vec2 qIce = vec2(point.x,point.y*(-pole.z)+point.z*pole.y);
  vec2 fleck = textureLod(grain,qIce*2.7,max(0.,lod-3.8)).rg;
  float flash = pow(max(0.,fleck.r*1.025),26.)*(.54+.46*sin(seconds*2.1+fleck.g*31.));
  colour += light*vec3(1.,.89,.63)*(flash*4.3*thin+flash*.72)*(1.-.78*daylight);
  // A low-angle luminous aureole and the blue rim occupy different lanes.
  // A broad opposition sheen moves with the anti-solar direction.
  float sheen = pow(max(0.,-phase),4.);
  vec3 iris = mix(vec3(.62,.918,1.29),vec3(1.47,1.045,.64),sheen);
  // Ice looks brightest near the backscatter peak. On the other side
  // a longer path through translucent ice extinguishes the blue first.
  iris *= .72 + .54*smoothstep(.03,.65,y) + .28*sheen;
  colour *= mix(iris,vec3(1.),daylight*.64);
  // Broad forward scattering in the air. Use a prefiltered optical
  // density so the glow continues into gaps and past the outer edges.
  float scatter = textureLod(bands,vec2(coord,.5),10.4).r;
  float hotLimb = exp(-abs(miss-1.)*16.);
  vec3 glow = mix(vec3(.17,.43,.98),vec3(1.,.51,.196),1.-smoothstep(.41,.97,coord));
  halo = smoothstep(0.,.09,coord)*(1.-smoothstep(.93,1.,coord))*ringAmount*scatter*ringSun.y*(1.-daylight*.82)*smoothstep(.0,.11,abs(pole.y))
       * (.22*glow*visible + vec3(1.15,.236,.038)*hotLimb);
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
  return exp(-vec3(.066,.109,.196) * mass);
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
  vec3 galactic = vec3(.41,.72,1.26)*city*min(.084,radiance*radiance*1.35);
  vec3 resolved = vec3(.96,.922,1.)*1.68*pow(radiance,3.5)*flicker;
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
  vec3 multi = vec3(.017,.068,.134)*(.33+low*.51)*smoothstep(-.105,.18,sun.y);
  vec3 dusk = mix(vec3(.84,.186,.035),vec3(2.45,.64,.103),towards*towards);
  multi += dusk * sunset * exp(-y*12.);
  multi += vec3(.25,.099,.034)*twilight*exp(-abs(y-.075)*18.);
  multi += vec3(.003,.069,.205)*twilight;
  vec3 ambient = mix(vec3(.00048,.0039,.013),vec3(.008,.049,.114),low*low);
  ambient += vec3(.043,.024,.016)*low*low*night;
  // A polarising filter deepens the sky away from the Sun. The veil of
  // air overhead is thinner than at the horizon, even over bright ice.
  float polar = 1.-clamp(dot(d,sun)*dot(d,sun),0.,1.);
  vec3 single = c*c*mix(vec3(.97,1.,1.02),vec3(.345,.623,1.),daylight);
  single *= 1.-.52*daylight*polar*smoothstep(.04,.44,y);
  vec3 scattered = single + multi*mix(vec3(.21,.32,.54),vec3(1.),sqrt(illumination)) + ambient;
  scattered += vec3(.64,.21,.046)*pow(towards,17.)*sunset*exp(-y*6.);
  return scattered;
}

vec3 weather(vec3 base, vec3 air, vec3 d, vec3 backlight) {
  float lon = atan(d.x,d.z) / TAU;
  float lat = asin(min(1.,d.y)) / (PI*.5);
  vec2 wind = lon + cloudOffset - vec2(.00081,.00127)*seconds;
  float high = texture(clouds,vec2(wind.x,1.-lat)).r;
  vec2 low = texture(clouds,vec2(wind.y+.177,1.-lat*1.11)).gb;
  float shade = clamp(low.g / max(.078,low.r),0.,1.);
  float haze = smoothstep(.0,.102,d.y) * (1.-smoothstep(.72,.93,d.y));
  float sunward = max(0.,dot(d,sun));
  float warm = smoothstep(-.168,-.032,sun.y)*(1.-smoothstep(.03,.25,sun.y));
  vec3 diffuse = mix(vec3(.019,.046,.11),vec3(.87,.95,1.),daylight);
  vec3 sunlight = mix(vec3(1.,.32,.11),vec3(1.,.97,.91),smoothstep(.01,.38,sun.y));
  float direct = smoothstep(-.067,.02,sun.y) * (1.+sunward*sunward*.77) * (.13+.87*illumination);
  diffuse *= .44+.56*illumination;
  vec3 upper = .29*air + .24*diffuse + sunlight * (1.11*direct+.66*warm);
  upper += vec3(.8,.165,.052)*twilight*(.19+.57*high);
  vec3 lower = .19*air + .185*diffuse + sunlight*(.02+1.79*shade*shade)*direct;
  float silver = (1.-low.r)*low.r;
  lower += twilight*vec3(.52,.165,.053)*shade*shade;
  // Thick cloud cores block the fine bands. The diffuse ice light
  // reaches their edges even after the ground has gone dark.
  lower += backlight*(.34+2.6*silver)*(1.-daylight);
  lower += vec3(.54,.65,1.)*silver*(.018+.11*twilight);
  lower += warm * mix(vec3(.033,.039,.096),vec3(1.35,.396,.125),shade*shade) * (.32+sunward*.6);
  base = mix(base,upper, high*.31*haze);
  return mix(base,lower, low.r*.972*haze);
}

vec3 sky(vec3 d, bool reflected) {
  float facing = dot(d.xz,sun.xz) * inversesqrt(max(.0000001,dot(d.xz,d.xz)*dot(sun.xz,sun.xz)));
  vec3 air = atmosphere(d,clamp(facing,-1.,1.));
  vec3 halo;
  vec4 ring = rings(d,halo);
  vec3 beyond = ring.rgb * ring.a + halo;
  if (night > 0.) beyond += stars(d) * night * (1.-ring.a);
  float sep = distance(d,sun);
  float disk = reflected ? 0. : 1. - smoothstep(.0037,.00535,sep);
  vec3 glow = vec3(1.,.81,.59) * (.006/(.003+sep*sep) + .36*exp(-8.*sep));
  vec3 sunlight = vec3(278.,222.,177.)*disk*(1.-ring.a) + glow*illumination;
  vec3 result = air + (beyond+sunlight) * extinct(d.y);
  return weather(result,air,d,halo);
}
