uniform sampler2D starMap;

vec3 galaxy(vec2 p,Sunlight L) {
  float theta=-.098+.72*(L.e+.216)+.092*L.p.x+.045*sin(time*.0051);
  vec2 pole=vec2(-.336,.55);
  vec2 q=mat2(cos(theta),sin(theta),-sin(theta),cos(theta))*(p-pole)+pole;
  q.x+=.057*sin(.0046*time)-.133*L.p.x;
  vec4 field=texture(starMap,(q+vec2(1.64,.907))/vec2(3.28,1.93));
  float dark=1.-smoothstep(-.241,-.141,L.e);
  float night=1.-smoothstep(-.212,.017,L.e);
  float intensity=field.a*field.a*3.58;
  // Bright stars appear first. Fainter points emerge as the background
  // darkens, with scintillation independent of the rotation of the sky.
  float limit=1.28*sq(1.-night);
  float visibility=smoothstep(limit*.52,limit+.021,intensity);
  vec2 air=texture(turbulenceMap,14.*q+time*vec2(.073,.051)).rg;
  float sparkle=.813+.345*air.x;
  vec3 tint=mix(vec3(.542,.727,1.),vec3(1.,.876,.709),air.y);
  vec3 stars=tint*(intensity*visibility*night*sparkle);
  vec3 band=.25*field.rgb*field.rgb;
  return stars+dark*band;
}
vec3 skyGradient(vec2 p,Sunlight L) {
  float altitude=max(0.,H-p.y);
  float a=sat(altitude/.666);
  float glow=exp(-abs(p.x-L.p.x)*2.09);
  vec3 zenith=mix(vec3(.0015,.0044,.0153),vec3(.008,.018,.062),L.dusk);
  zenith=mix(zenith,vec3(.018,.051,.097),L.dawn);
  zenith=mix(zenith,vec3(.008,.079,.218),smoothstep(.156,.318,L.e));
  vec3 horizon=mix(vec3(.04,.081,.144),vec3(.82,.176,.046),L.dusk);
  horizon=mix(horizon,vec3(.924,.295,.059),L.dawn);
  horizon=mix(horizon,vec3(.522,.833,1.138),smoothstep(.28,.479,L.e));
  vec3 mid=mix(vec3(.008,.017,.041),vec3(.061,.047,.108),L.dusk);
  mid=mix(mid,vec3(.298,.102,.075),L.dawn);
  mid=mix(mid,vec3(.046,.203,.454),smoothstep(.222,.374,L.e));
  float position=mix(.243,.49,L.dawn);
  vec3 c=mix(horizon,mid,smoothstep(.04,position+.14,a));
  c=mix(c,zenith,smoothstep(position-.12,.94,a));
  float lastBand=mix(.207,.34,L.dawn);
  c+=L.dusk*(1.-L.day)*vec3(.209,.051,.019)*exp(-sq((a-lastBand)/.129));
  c*=mix(1.,.57+.56*glow,L.dusk*(1.-L.day));
  if(L.e<.017) {
    // Cool diffuse light falls from well outside the upper left of frame.
    c+=vec3(.062,.092,.139)*L.night*exp(-length(p-vec2(-.786,-.234))*4.3);
    c+=galaxy(p,L)*smoothstep(.074,.329,altitude);
  }
  return c;
}
vec4 atmosphere(vec2 p,Sunlight L) {
  vec2 d=metric(p-L.p);
  float dist=length(d);
  // The lower limb of the setting Sun is refracted more strongly. The
  // apparent horizon is the saddle above the geometric lake horizon.
  float flatten=mix(.743,1.,smoothstep(.132,.223,L.e));
  vec2 disc=vec2(d.x,d.y/flatten)/L.radius;
  if(dist<.075 && L.e<.316){
    vec2 column=vec2(1.7*p.x+.038*time,23.*p.y-.047*time);
    float shimmer=noise(column)-.5;
    disc.y+=.057*(1.-smoothstep(.122,.316,L.e))*shimmer;
  }
  float solar=length(disc);
  float broad=exp(-5.4*dist);
  float warm=1.-L.day;
  float high=smoothstep(-.062,.17,L.e);
  float twilight=1.-L.dawn;
  float airHeight=sat((H-p.y)*1.62);
  float bankLight=smoothstep(-.187+.143*airHeight,.057+.110*airHeight,L.e);
  vec3 cloudSun=mix(vec3(.961,.319,.126),L.color,smoothstep(-.052,.147,L.e));
  vec3 c=skyGradient(p,L);
  // High filaments move on a separate current above the cumulus.
  vec2 wisps=p*vec2(.83,3.8)+vec2(-time*.003-windPhase()*.35,0.);
  wisps.y+=.58*noise(p*.74)+.168*fbm(p*1.64);
  float cirrus=smoothstep(.49,.919,noise(wisps+.05*fbm(wisps*1.67)))*.25;
  c+=cirrus*mix(vec3(.006,.011,.024),mix(vec3(.313,.079,.032),vec3(.61,.765,1.),L.day),bankLight);
  c+=L.color*broad*mix(.052,.37,warm*warm)*L.dawn;
  c+=vec3(1.,.32,.078)*exp(-abs(d.y)*13.4-abs(d.x)*2.56)*warm*L.dusk*.19;
  // The cloud atlas contains integrated in-scattering for three sun bearings.
  vec2 drift=weatherPoint(p);
  vec4 bank=bankAt(drift);
  float curls=fbm(drift*vec2(4.6,6.1)+windPhase()*.32);
  bank.rgb*=.92+.176*curls;
  float opacity=cloudOpacity(bank.a,drift,curls,L);
  bank.rgb*=opacity/max(.001,bank.a);
  float rim=mix(bank.r,bank.g,smoothstep(-.275,.275,L.p.x-p.x));
  rim=mix(rim,bank.b,.6*smoothstep(-.13,.37,p.y-L.p.y));
  vec3 shade=mix(vec3(.0019,.0048,.012),vec3(.031,.029,.054),L.dusk);
  shade=mix(shade,vec3(.068,.063,.098),L.dawn);
  shade=mix(shade,vec3(.084,.134,.226),L.day);
  shade+=L.color*.095*broad*L.dusk;
  vec3 cloudColor=shade*opacity;
  vec3 nightCloud=mix(vec3(.005,.011,.021),vec3(.037,.038,.071),L.dusk);
  vec3 sunlight=mix(nightCloud,cloudSun*vec3(1.17,.92,.79),bankLight);
  sunlight+=L.day*vec3(.094,.265,.5);
  // Cold diffuse light in the lower cloud separates it from snow. Narrow
  // sunward curls keep their silver edge, even above a shadowed base.
  float lower=smoothstep(.055,.309,p.y);
  float relief=.646+.199*smoothstep(.11,.76,rim)+.224*(curls-.5);
  relief*=1.-.315*lower;
  cloudColor+=sunlight*rim*(.46+.49*high+.81*broad+.77*L.day)*mix(1.,relief,L.day);
  cloudColor+=cloudSun*opacity*(1.-opacity)*bankLight*(.45+2.6*broad)*(1.-.28*L.day);
  cloudColor+=vec3(.196,.081,.062)*bankLight*twilight*opacity*(.41+rim);
  float veil=1.-.31*L.night;
  float transmission=1.-opacity*veil;
  // After sunset the atmosphere and star field still move. No photons from
  // the solar disc reach this sky, so avoid all lens and limb work.
  if(L.direct==0.)return vec4(c*transmission+cloudColor*veil,.5+.5*transmission);
  // The edge of a bank facing the disc catches a silver lining. Its dense
  // interior extinguishes the photosphere completely, even at noon.
  float lining=4.*opacity*(1.-opacity)*exp(-.445*solar);
  float veiled=L.day*opacity*exp(-.059*solar*solar);
  cloudColor*=mix(vec3(1.),vec3(.268,.342,.478),veiled);
  cloudColor+=L.color*L.direct*lining*(1.09+1.04*held)*(1.-.264*L.day);
  cloudColor+=L.color*L.direct*opacity*exp(-.47*solar)*(.084+.193*held+.227*warmth);
  float through=smoothstep(.018,.83,transmission)*transmission;

  float diffusion=exp(-solar*1.24)*1.97+.54*exp(-(.251+.13*L.day)*solar);
  vec3 haloColor=mix(vec3(1.,.092,.014),L.color,smoothstep(.125,.247,L.e));
  vec3 halo=haloColor*diffusion*(.84+.24*held+.69*warmth);
  vec2 unitD=d/max(.0001,dist);
  float twice=2.*unitD.x*unitD.y;
  float diffraction=pow(abs(twice*(3.-4.*twice*twice)),42.);
  halo+=L.color*diffraction*exp(-abs(solar-1.)*1.37)*.21;
  // Compose through the volume, never over it. The bright core appears
  // softened by hot air while the denser cloud carves into its contour.
  float lastLight=(1.-smoothstep(.126,.219,L.e))*L.direct;
  c*=mix(vec3(1.),vec3(.85,.46,.54),lastLight);
  c=c*transmission+cloudColor*veil;
  c+=halo*L.direct*(.03+.97*through);
  float width=view.y/(size.y*L.radius);
  if(solar<1.+width) {
    float limb=sqrt(max(0.,1.-solar*solar));
    float coverage=1.-smoothstep(1.-width,1.+width,solar);
    // The lower edge travels through a longer column of air. At the limb
    // we see cooler layers of the photosphere, especially in the blue band.
    float air=smoothstep(.139,.265,L.e-d.y*.93);
    vec3 core=mix(vec3(4.44,.242,.009),vec3(8.7,3.41,1.51),air);
    core=mix(core,vec3(9.3,6.17,4.14),L.day);
    vec3 edge=mix(vec3(.263,.126,.041),vec3(1.),limb);
    core*=edge*(.95+.19*held+.09*warmth);
    c+=core*coverage*L.direct*through;
  }
  return vec4(c,.5+.5*transmission);
}
