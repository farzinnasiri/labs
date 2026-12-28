in vec2 vPoint;
in vec4 vEdges;
in float vCrest;
in vec2 vWater;
in float vSlip;
uniform sampler2D uShadow;

const vec3 VIEW = vec3(0.,0.,1.);

// A rotation frame shared by the limbus, cap, stroma and conjunctiva.
// A little torsion makes oblique pursuit feel less mechanical.
mat3 eyeBasis(vec3 gaze) {
  vec3 right = normalize(cross(vec3(0.,1.,0.), gaze));
  vec3 down = cross(gaze, right);
  float c = cos(uMotion.z), s = sin(uMotion.z);
  return mat3(c * right + s * down, c * down - s * right, gaze);
}

vec3 sclera(vec3 n, vec3 local, vec2 p, float spot) {
  vec2 chart = R * vec2(atan(local.x, local.z), asin(clamp(local.y,-1.,1.)));
  vec2 detail = texture(uGrain,chart / vec2(1429.,1221.)).rg-.5;
  float vessels = texture(uVessels, (chart+1.53*detail)/vec2(1800.,1000.)+.5, -.11).r;
  vec3 cloud = texture(uGrain, chart/vec2(2384.,1580.)).rgb-.5;
  vec3 depth = texture(uGrain,chart / vec2(9140.,6710.)).rgb-.5;
  float fiber = noiseAt(chart*.77)*.031 + noiseAt(chart*.23)*.026;
  float red = smoothstep(168., 496., abs(p.x-CENTER.x) + 45.*cloud.r) * .28;
  vec3 ivory = vec3(.815,.772,.733) + cloud.r * vec3(.026,.043,.054) + fiber;
  // Slightly blue, translucent tissue around the limbus gives way to
  // warmer, uneven sclera. Color stays fixed to the turning globe.
  float veil = 1.-smoothstep(228.,326.,length(chart)+19.*depth.g);
  ivory += vec3(-.052,-.026,.007)*veil;
  ivory += depth.r * vec3(.034,.048,.063) + depth.b * vec3(.025,.013,-.009);
  ivory *= 1. - red*vec3(.11,.84,1.04);
  ivory *= 1. - vessels*vec3(.09,.35,.416);
  ivory += vec3(.064,.037,.006)*vessels;
  // A convex, translucent white lit from the left. The reddish return
  // near the folds comes from light scattered through nearby tissue.
  float wrap = max(0.,dot(n,normalize(vec3(-.68,-.34,.93))));
  float penumbra = (.62+.38*smoothstep(282.,439.,p.x)) * (1.-.46*smoothstep(905.,1240.,p.x));
  float facing = smoothstep(.49,.985,n.z);
  vec3 room = vec3(.37,.356,.352) + vec3(.685,.691,.702)*wrap;
  room *= penumbra * (.61 + .39*facing);
  room += vec3(.188,.071,.042) * (1.-facing) * (.8+.2*wrap);
  vec3 result = ivory * (room + spot*vec3(.53,.604,.681)*(.39+.61*n.z));
  float nasal = 1.-smoothstep(292.,494.,p.x-.17*(p.y-584.)+28.*depth.b);
  result *= 1.-nasal*vec3(.0,.292,.39);
  return result + nasal*vec3(.084,.028,.018);
}

// A contractile diaphragm: the inner collarette follows the pupil much
// further than the outer furrows. Sample a second, deeper layer based on
// transmitted direction, so the stroma has relief when the globe turns.
vec3 stroma(vec2 iris, vec3 ray, float r, float spot) {
  // A small eccentricity and uneven pupillary ruff. Both diminish toward
  // the anchoring ring, independent of the cornea's projected ellipse.
  iris += vec2(.014,-.017) * sq(1.-r);
  r = length(iris);
  vec2 radial = iris/max(.001,r);
  float triple = radial.x*(4.*radial.x*radial.x-3.);
  float pupil = uGaze.z * (1. + .009*triple + .014*radial.x*radial.y);
  vec3 aperture = vec3(.012,.008,.006) + spot * vec3(.041,.019,.008);
  if (r < pupil-.012) return aperture;
  float rest = .281;
  float fromEdge = (r - pupil) / max(.3, 1.-pupil);
  float fraction = clamp(fromEdge, 0., 1.);
  float pulled = r + (rest-pupil)*sq(1.-fraction);
  vec2 uv = vec2(.4973,.4967) + vec2(.4865,.4887)*radial*max(0.,pulled);
  vec3 strands = texture(uStroma, uv, -.37).rgb;
  vec2 offset = ray.xy * (.004 + .014*(1.-strands.g));
  vec3 deep = texture(uStroma, uv + offset, .34).rgb;
  vec2 torch = (uTorch.xy-CENTER-uGaze.xy*PLANE)/384.;
  vec2 incident = mix(vec2(-.54,-.84),normalize(torch-.53*iris+.0001),saturate(spot));
  vec3 detail = texture(uStroma,uv+.00198*incident).rgb;
  float relief = clamp((strands.g-detail.g)*(.49+.38*spot),-.079,.107);
  vec3 pigment = mix(strands, deep*vec3(.92,.97,.99), .165) + relief;
  pigment *= vec3(.934,1.031,1.057);
  float amber = smoothstep(.074,.236,pigment.r-pigment.b);
  pigment *= mix(vec3(1.),vec3(1.102,.967,.92),amber);
  float caustic = saturate(.49 + dot(iris, vec2(-.37,.49)));
  float edge = smoothstep(.83,1.,r);
  float rim = smoothstep(.265,.33,pulled);
  float sector = smoothstep(.0,.67,fromEdge);
  vec3 base = pigment * (.592 + .395*caustic + .067*sector) * (.8+.2*rim);
  base += vec3(.03,.055,.06)*smoothstep(.62,.95,r)*(1.-edge);
  float causticEdge = exp(-sq((r-.737)/.208)) * saturate(.05-dot(iris,torch));
  base += spot * (pigment * vec3(.63,.561,.491) + .068*vec3(.64,.82,.92));
  base += uTorch.z * pigment * vec3(.36,.29,.2) * causticEdge;
  base *= 1. - .23 * edge;
  base *= 1. - .17*smoothstep(.71,.95,r);
  base += vec3(.044,.045,.038)*edge;
  float opening = smoothstep(pupil-.009, pupil+.012, r + .0013*noiseAt(iris*86.));
  return mix(aperture, base, opening);
}

// Project the actual reflected ray into a window with depth and mullions.
// The silhouettes crossing it are a second occluder, close to the cornea.
vec3 reflection(vec3 reflected, vec2 delta, float cover) {
  vec2 uv = windowCoord(reflected);
  if (max(abs(uv.x-.5), abs(uv.y-.5)) > .74) return vec3(0.);
  vec2 inset = min(uv, 1.-uv);
  float diffuse = (1.-cover)*.095;
  float panel = smoothstep(-.032-diffuse, .027+diffuse, min(inset.x, inset.y));
  vec3 day = textureLod(uWindow, uv, 2.67 + 2.97*(1.-cover)).rgb;
  float blocked = smoothstep(.002,.35,uv.y + .16*uv.x + .0013*(delta.x-80.));
  float ghost = exp(-8.*squareLength(uv-.5));
  return panel * day * blocked + vec3(.057,.061,.071)*ghost;
}

// The visitor is reflected by the same surface as the window. Roll the
// peripheral rays off gently to avoid a visible rectangular video boundary.
vec3 visitor(vec3 reflected, float cover) {
  vec2 q = vec2(-.487,.649)*reflected.xy/max(.14,reflected.z);
  float mask = 1.-smoothstep(.046,.248,dot(q,q));
  vec3 video = texture(uVisitor,clamp(q+.5,.01,.99)).rgb;
  float luma = dot(video,vec3(.23,.71,.06));
  vec3 softened = mix(vec3(luma),video,.68)*vec3(.85,.932,1.);
  float adapt = clamp(.283/(.31+uPresence.y),.245,.78);
  return softened * adapt * mask * cover * uPresence.x;
}

// The torch is a small lens just above the plane of the spectator's hand.
// Project its hot centre, glass rim and the fainter internal return. The
// separation of the two reflections changes with the lamp's angle.
vec3 penlight(vec3 n, vec3 point, float cap, vec3 gaze) {
  vec3 dir = normalize(vec3((uTorch.xy-CENTER)*1.12 + CENTER-point.xy, 814.-point.z));
  vec3 halfVector = normalize(dir+VIEW);
  vec2 q = (n-halfVector).xy;
  float d2 = dot(q,q);
  float glow = .51*exp(-d2*679.) + .112*exp(-d2*65.);
  float core = 1.-smoothstep(.00051,.00157,d2);
  float rim = .24*exp(-sq((d2-.0019)/.00081))*(.76+.22*sin(184.*q.x));
  float hot = core*2.75 + glow + rim + .12*exp(-d2*94.);
  vec2 bounce = q + .31*(halfVector.xy-gaze.xy) - vec2(.021,-.054);
  float ghost = .37*exp(-squareLength(bounce)*3171.);
  vec3 bulb = vec3(1.,.959,.86)*hot + vec3(.57,.74,.96)*ghost;
  return bulb * (.31+.69*cap)*uTorch.z;
}

// A thin, uneven reservoir against the lower lid. A wave travels out
// from the nasal corner as the lids separate and the tear film settles.
vec3 meniscus(vec3 c, vec2 p, vec2 d, float spot, float shade) {
  if (d.x > 14. && d.y > vCrest + 46.) return c;
  float x = p.x;
  float wet = uMotion.w;
  float noise = noiseAt(vec2(x*.09, .3));
  float h = d.y-vCrest-1.08*noise;
  float occlusion = 1. - .12*exp(-.144*d.y);
  vec3 water = c * occlusion;
  float bead = noiseAt(vec2(x*.032, .8)) + .35*noise;
  float sparkle = .48 + .32 * sin(.0165*x - .85) + .38 * bead;
  float reflected = exp(-sq((x - 563. + 24.*uGaze.x)/123.));
  float side = exp(-sq((x - 1021.)/93.));
  float pen = exp(-sq((x-uTorch.x)/88.))*spot;
  float specks = smoothstep(.16,.42,noiseAt(vec2(x*.31,45.)));
  float strength = .046 + .74*reflected + .15*side + .91*pen + specks*.083;
  strength *= 1.-.176*vWater.x-.142*vWater.y;
  float trail = .35*exp(-sq((h-2.7)/3.2));
  float line = exp(-sq(h / (1.08+.54*wet+bead*.91))) + trail;
  water += line * strength * vec3(.92,.976,1.) * (.57+.59*sparkle);
  // A fuller trough catches a second compressed view of the same
  // window below its bright crest. The intervening liquid goes dark.
  if (d.y < vCrest+6. && vWater.x+vWater.y>.008) {
    float q = d.y/vCrest;
    float dx = (x-uTear.x)/117.;
    float wave = vWater.y;
    float trough = exp(-sq((q-.58)/.24));
    water *= 1.-.33*trough*vWater.x;
    vec2 uv = vec2(.492+dx+.065*wave,.45+3.46*(q-.43)+.86*dx*dx+.144*bead+.034*noise);
    float pane = 1.-smoothstep(.41,.54,max(abs(uv.x-.5),abs(uv.y-.5)));
    vec3 caustic = textureLod(uWindow,uv,4.42).rgb;
    water += caustic*pane*vec3(.334,.38,.406)*vWater.x;
    float focus = exp(-sq((q-.81+.037*bead)/.061)) * exp(-sq((dx+.17)/.119));
    water += vec3(.51,.605,.71)*focus*vWater.x*(.72+spot);
    float crest = exp(-sq((h-.7*bead)/1.46));
    water += vec3(.45,.534,.606)*crest*wave*(.51+wet*.49);
  }
  // A soft film under the tarsal plate picks up a faint, continuous
  // streak. Its thickness varies over much longer arcs than a lash.
  float sweep = noiseAt(vec2(x*.017,11.3));
  float rim = exp(-sq((d.x-4.8-.68*bead-.79*sweep)/(1.46+.47*sweep)));
  float top = exp(-sq((x-667.+uGaze.x*57.)/124.));
  water += rim * vec3(.71,.81,.94) * (.009+.104*top+.112*pen) * (.81+.34*sweep);
  float pool = smoothstep(3.,12.,vCrest);
  float glint = exp(-sq((d.y-1.6)/1.19));
  water += pool * vec3(.97,.89,.76) * glint * (.19+specks*.24+pen*.5);
  water *= 1.-.21*pool*exp(-sq((h+3.1)/2.6));
  float glimmer = smoothstep(.15,.43,noiseAt(vec2(x*.103,-91.)));
  water += glimmer * exp(-sq((h-1.48-2.22*noise)/.95)) * (.19 + pen*.76)
    * vec3(.91,.97,.99)*shade;
  return water;
}

void main() {
  vec2 p = vPoint;
  vec2 margins = vEdges.xy;
  vec2 d = vec2(p.y-margins.x, margins.y-p.y);
  d = max(d, 0.);
  vec2 xy = p - CENTER;
  // A cylindrical refracting wedge forms where the tear film meets skin.
  float level = d.y / max(1.,vCrest);
  float through = 1.-smoothstep(.15,1.58,level);
  xy.y -= sin(level*3.74)*vCrest*.87*through;
  vec3 gaze = axis();
  mat3 basis = eyeBasis(gaze);

  // Orthographic rays through the two intersecting spheres. The iris is
  // a disk behind the corneal dome, seen through the aqueous medium.
  vec3 globe = vec3(xy, sqrt(max(1.,R*R-dot(xy,xy))));
  vec2 capXY = xy - OFFSET*gaze.xy;
  vec3 capN = vec3(capXY, sqrt(max(.01, CAP*CAP-dot(capXY,capXY)))) / CAP;
  vec3 cornea = vec3(xy, capN.z*CAP + OFFSET*gaze.z);
  float elevation = cornea.z-globe.z;
  float cover = smoothstep(-8.5, 6.7, elevation)*step(dot(capXY,capXY),CAP*CAP);
  vec3 into = refract(-VIEW, normalize(capN), 1./1.336);
  float depth = (dot(cornea, gaze) - PLANE) / max(.22,-dot(into,gaze));
  vec2 iris = ((cornea + into*max(depth,0.)) * basis).xy / IRIS;
  float r = length(iris);

  float spot = beam(p);
  float overhang = 1.-smoothstep(-2., 102.+40.*uLid.y,d.x);
  float shade = (.288 + .712*smoothstep(-17., 173., d.x)) * (.87+.13*smoothstep(-1.,51.,d.y));
  shade = mix(shade, .21+.79*smoothstep(-6., 78.,d.x), spot*.68);
  shade *= .51 + .49*smoothstep(4.,76.,margins.y-margins.x);
  float veil = 0.;
  if (d.x < 185.) {
    vec2 sampleAt = vec2(p.x-260.-d.x*uGaze.w*.3,d.x/(1.+.42*uGaze.w));
    veil = textureLod(uShadow,sampleAt/vec2(1024.,192.),1.79+.018*d.x).r;
    veil *= 1.-smoothstep(117.,185.,d.x);
    shade *= 1.-.36*veil*(1.-.46*spot);
  }

  vec3 scleraN = normalize(globe);
  float limbus = (1.-smoothstep(.922,1.068,r + .012*noiseAt(xy*.16)))
                    * smoothstep(-18., -1., elevation);
  vec3 white = limbus < 1. ? sclera(scleraN, scleraN*basis, p, spot) : vec3(0.);
  vec3 irisColor = limbus > 0. ? stroma(iris, into*basis, r, spot) : vec3(0.);
  vec3 c = mix(white, irisColor, limbus);
  c *= shade * vec3(1., 1.-overhang*.062, 1.-overhang*.099);
  c *= 1.-.28*exp(-sq(d.x/14.));

  // Tear film with separate front and room reflections. It rides over the
  // opaque surface and is therefore visible over the black pupil as well.
  vec3 n = normalize(mix(scleraN, capN, cover));
  float shoulder = 4.*cover*(1.-cover);
  float rough = mix(.011, .0021, cover) + .008*shoulder;
  // A blink draws the water sheet up the eye. Let small parallel ripples
  // relax, most visibly across the reflected window, as the film settles.
  float sweep = exp(-max(0.,uLid.w-.13)*5.9);
  vec2 wrinkle = texture(uGrain, p/701. - vec2(0.,.019*sweep)).rg-.5;
  n.xy += rough * wrinkle;
  if (sweep > .01) {
    vec2 tide = texture(uGrain, p/vec2(13840.,1697.)-vec2(0.,.027*sweep)).gb-.5;
    n.xy += vec2(.003,.011) * tide * sweep;
  }
  vec3 reflected = reflect(-VIEW, normalize(n));
  vec3 sky = reflection(reflected,d,cover);
  float fresnel = (.682 + .55*pow(1.-n.z, 3.)) * (1.-.27*shoulder);
  vec3 result = vec3(0.);
  if (uPresence.x > .0) result += visitor(reflected,cover);
  // Keep the window visible in the thinner, more irregular peripheral
  // tear film. Small folds broaden the secondary highlight on the white.
  float sheen = .395 + .22*(1.-n.z);
  result += sky * fresnel * mix(sheen, 1., cover) * vec3(.86,.95,1.) * (1.-.67*veil);
  if (cover < .999) {
    float wet = 1.-cover;
    float arc = p.y+.00084*sq(p.x-720.)+.11*p.x;
    float fold = noiseAt(vec2(p.x*.109,arc*.228))+.35*wrinkle.y;
    float crescent = exp(-sq((reflected.x+.87+.015*fold)/.128)-sq((reflected.y+.07)/.33));
    float warm = exp(-sq((reflected.x-.89)/.147)-sq((reflected.y-.16+.04*fold)/.18));
    float glint = smoothstep(-.064,.44,fold);
    result += wet * (vec3(.109,.148,.182)*crescent + vec3(.097,.094,.089)*warm)
              * (.37+.42*glint) * smoothstep(12.,87.,d.x);
    // Folds in the conjunctiva carry a soft, broken image of the sill
    // below the main catchlight. The iris rotates underneath this film.
    vec2 uv = windowCoord(reflected);
    float ripple = noiseAt(vec2(p.x*.033,arc*.068));
    float ledge = uv.y-.823+.042*ripple+.033*fold+.16*sq(uv.x-.43);
    float reach = exp(-sq((uv.x-.385)/.296));
    float sill = exp(-sq(ledge/.032)) + .33*exp(-sq(ledge/.118));
    float folds = .32+.6*smoothstep(-.24,.32,fold+.59*ripple);
    result += wet*vec3(.183,.232,.262)*reach*sill*folds*(1.-.49*veil);
    result += wet*vec3(.126,.106,.094)*exp(-sq((reflected.x-.921+.014*ripple)/.064)
                         -sq((reflected.y-.092+.024*fold)/.128))*folds;
  }
  if (uTorch.z > .006) result += penlight(n, vec3(p, mix(globe.z,cornea.z,cover)), cover, gaze);
  result += vec3(.024,.035,.047)*(1.-smoothstep(-.52,.46,reflected.y)) * cover;
  float bounce = exp(-sq((reflected.x-.87)/.23)-sq((reflected.y-.13)/.37));
  result += vec3(.074,.046,.026)*bounce*(.55+.45*cover);
  result += vec3(.042,.051,.056)*exp(-sq((reflected.x+.88)/.22)-sq((reflected.y-.024)/.31));
  result += vec3(.063,.06,.053)*exp(-sq((reflected.y-.87)/.094))*cover
    * smoothstep(-.52,-.1,reflected.x);
  c += result * smoothstep(0.,23.,d.x) * (1.-min(c,1.)*.53);
  if (d.y < 10.) {
    float atLid = smoothstep(.0,1.,d.y/10.);
    vec3 wetSkin = wetRim(vec2(p.x,vEdges.z+5.5)/ATLAS,spot);
    c = mix(wetSkin, c, atLid);
  }
  // Soft reddish transmission through the opposing wet upper rim.
  c *= 1.-.53*exp(-d.x*.187);
  c += vec3(.042,.012,.006)*exp(-d.x*.074);
  // Continue the tarsal edge into the aperture. The very thin band of
  // transmitted light breaks up its silhouette under high magnification.
  if (d.x < 9.) {
    float depth = noiseAt(vec2(p.x*.122,70.2)) + .43*noiseAt(vec2(p.x*.041,93.));
    float lip = 3.8+depth*2.35;
    vec3 margin = textureLod(uOrbit, vec2(p.x,vEdges.w-2.1)/ATLAS,.73).rgb;
    margin = mix(margin,vec3(.132,.065,.044),smoothstep(.06,.32,uGaze.w));
    margin *= .925+.78*spot;
    c = mix(margin, c, smoothstep(-.4,lip,d.x));
    c += vec3(.047,.021,.015) * exp(-sq((d.x-lip+.7)/1.62)) * (.63+.7*depth+spot);
  }
  c = meniscus(c,p,d,spot,shade);

  // The caruncle stays attached to the socket, while the nearby fold is
  // carried a short distance by the lower lid. A catchlight can run
  // across both meshes without splitting when the waterline rises.
  if (p.x < 484.) {
    float tug = (vEdges.z-margins.y)*nasalPull(p.x)*(1.-smoothstep(0.,94.,d.y));
    vec2 q = p+vec2(0.,tug);
    float fold = q.x-.24*(q.y-584.)+.0023*sq(q.y-568.);
    float contour = 9.*noiseAt(q*.031)+4.*noiseAt(q*.088);
    float medial = smoothstep(298.,443.,fold+contour);
    vec3 duct = cornerSkin(q/ATLAS,spot);
    float join = (1.-smoothstep(358.,438.,p.x))*(1.-smoothstep(0.,19.,d.y));
    c = mix(duct,c,medial*(1.-join));
    // Keep fine wet reflections from the nasal fold over the moving
    // conjunctiva. The crease itself remains attached to the socket.
    float crescent = exp(-sq((fold-363.+.7*contour)/23.));
    float glisten = smoothstep(.54,.91,duct.g)*(1.-join);
    c += vec3(.22,.24,.253)*crescent*glisten*(.47+spot);
    float crease = fold-374.+.54*contour;
    float layer = exp(-sq((q.y-597.)/39.))*(1.-join);
    c *= 1.-vec3(.042,.083,.086)*layer*exp(-sq(crease/7.8));
    c += vec3(.077,.074,.071)*layer*exp(-sq((crease-9.)/5.4));
    float shading = smoothstep(.064,.374,uGaze.w)*(1.-smoothstep(358.,438.,p.x));
    c *= 1.-.69*shading*exp(-.051*d.x);
  } else if (p.x > 1084.) {
    // At the outer corner the sweeping lash fan uncovers new skin.
    // Taper the visible aperture into the same fold as the lower lid.
    float roll = smoothstep(.064,.374,uGaze.w);
    float outer = smoothstep(1120.-36.*roll,1220.-17.*roll,p.x);
    vec3 corner = cornerSkin(p/ATLAS,spot);
    if (roll>0.) {
      vec3 shut = textureLod(uFold,p/ATLAS,max(.17,log2(uView.z/uSize.x))).rgb;
      float crease = exp(-sq(d.x/25.))*(1.-smoothstep(1160.,1226.,p.x));
      corner = mix(corner,shut*(.929+.57*spot)*(1.-.57*crease),roll);
    }
    c = mix(c,corner,outer);
  }
  float leading = (1.-smoothstep(7.,32.+49.*uGaze.w,d.x))*vSlip;
  fragColor = vec4(finishColor(c,p),.24*leading);
}
