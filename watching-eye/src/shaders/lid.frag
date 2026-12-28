in vec3 vSurface;
in vec2 vSkin;
in vec2 vRelaxed;
in vec4 vMargin;

vec3 tissueAt(sampler2D source, vec2 uv, float level, float gain) {
  vec3 skin = textureLod(source,uv,level).rgb;
  if (gain>.001) {
    // Recover contrast at the scale of a skin crease near focus, while
    // limiting the response of hairs and bright oil highlights.
    vec3 detail = skin-textureLod(source,uv,1.63).rgb;
    skin += gain*detail/(1.+10.*abs(detail));
  }
  return skin;
}

void main() {
  vec2 p = vSurface.xy;
  float edge = vMargin.y;
  bool upper = vMargin.x < 0.;
  float extent = smoothstep(213.,309.,p.x)*(1.-smoothstep(1224.,1510.,p.x));
  float roll = smoothstep(.064, .374, uGaze.w) * extent;
  float plate = smoothstep(235.,347.,p.x)*(1.-smoothstep(1075.,1253.,p.x));
  vec2 face = (p-CENTER)/vec2(596., 414.);
  float focus = smoothstep(.2, 1.5, dot(face, face));
  float bias = -.26 + 2.25*focus + .29*(uMotion.y-1.);
  // The lens stays on the stroma. Bring just the crest of the near
  // margin into focus and let the crease recede, even when magnification
  // alone would force every surface to sample the sharpest mip.
  float macro = smoothstep(1.17,2.38,uMotion.y);
  float away = focusLoss(vSurface);
  float blur = macro*2.35*away;
  float level = max(blur,bias+log2(uView.z/uSize.x));
  float gain = .88*macro*(1.-smoothstep(.0,.48,away));
  vec3 skin = tissueAt(uOrbit,vSkin,level,gain);
  vec3 open = skin;
  if (upper && roll > .0) {
    float unfold = roll * smoothstep(24., 163., p.y);
    float late = smoothstep(.03,.62,uGaze.w);
    unfold *= mix(1.,late,smoothstep(137.,349.,edge));
    vec3 fold = tissueAt(uFold,vRelaxed,level,gain);
    skin = mix(skin, fold, unfold);
    // Warm occlusion at the base of the emergent lashes.
    float follicle = noiseAt(vec2(p.x*.101,7.37));
    float thickness = 12.+5.7*follicle+4.4*roll+3.*sin(3.14159*uGaze.w);
    float root = exp(-sq((edge-5.8-3.1*follicle)/8.5));
    skin *= 1.-(.63+.21*follicle)*plate*roll*exp(-edge*.046);
    skin *= 1.-.395*plate*roll*root;
    float rim = exp(-sq((edge-thickness)/6.7))*plate*roll;
    skin += vec3(.105,.066,.048)*rim*(.77+.38*follicle);
    skin *= 1.-.139*roll*plate*exp(-sq((edge-thickness-19.)/23.));
  } else if (!upper && roll > .0) {
    // At the outer corner the pale skin beneath the lash fan is uncovered.
    float outer = smoothstep(1080.,1218.,p.x);
    vec3 temple = texture(uFold, p/ATLAS, bias).rgb;
    skin = mix(skin, temple, outer*roll*(1.-smoothstep(31.,123.,edge)));
  }
  if (uTorch.z > .001) {
    float spot = beam(p);
    // Follow the fine ridges of the skin instead of smearing a flat patch
    // of illumination across it. The derivative scales with pixel density.
    vec2 pores = vec2(dFdx(skin.g),-dFdy(skin.g)) * uSize / uView.zw;
    vec3 radial = vec3((p-CENTER) * vec2(.00142,.00112), .95);
    vec3 n = normalize(radial - vec3(clamp(pores*3.7,-.45,.45),.0));
    vec3 light = normalize(vec3(uTorch.xy-p, 890.-vSurface.z));
    float facing = max(dot(n, light), .0);
    float oil = smoothstep(.43, .83, skin.g);
    float spec = pow(max(dot(n, normalize(light + vec3(0.,0.,1.))),0.), 18.);
    float moist = exp(-edge*.144)*vMargin.z;
    vec3 extra = (skin + vec3(.056,.026,.014)) * vec3(.74,.924,.992);
    skin += spot * (.32 + .68*facing) * extra;
    skin += vec3(.9,.95,1.) * spot * spec * (.095 + oil*.59 + moist*.31);
    skin += spot * vec3(.046,.025,.014) * (1.-facing);
  }
  if (macro > .001) {
    // Surface relief follows the same deforming coordinates as the skin.
    // Narrow furrows catch light on one lip and occlude the other. The
    // penlight reaches inside them while the oblique window grazes them.
    vec2 uv = mix(vSkin,vRelaxed,upper ? roll : 0.) * ATLAS;
    vec2 flow = textureLod(uGrain,uv/vec2(2470.,3180.),.0).rg - .5;
    vec2 ridges = vec2(uv.x+.22*uv.y,uv.y-.18*uv.x) + 1.96*flow;
    vec2 cellSize = vec2(377.,768.);
    vec4 cells = textureLod(uGrain,ridges/cellSize,blur);
    vec2 flank = textureLod(uGrain,(ridges+vec2(.59,.51))/cellSize,blur).ga;
    vec2 scales = textureLod(uGrain,(ridges+cells.gb*.45)/vec2(216.,154.),blur).ra;
    float pits = smoothstep(.61,.93,cells.r) * smoothstep(.37,.84,cells.a);
    float crest = smoothstep(.41,.9,scales.x+.33*(cells.g-.5));
    float low = smoothstep(.19,.62,skin.g);
    float detail = (.088*(scales.y-.5) + .061*(cells.b-.5) - .24*pits);
    vec3 glint = vec3(.092,.092,.084)*crest*(.21+low)*(.24+.76*scales.y);
    float ridge = smoothstep(.47,.81,cells.g+.17*(cells.a-.5));
    float lip = smoothstep(.47,.81,flank.x+.17*(flank.y-.5));
    float sheen = max(0.,lip-ridge)*(.27+.73*low)*(.28+.77*scales.y);
    glint += vec3(.183,.174,.149)*sheen*(.67+.88*beam(p));
    detail -= .11*max(0.,ridge-lip);
    float layer = macro*(1.-away*.88)*smoothstep(.059,.25,skin.r);
    skin += layer*(skin*detail + glint);
  }
  // Shadow from the opposing lid during contact.
  if (!upper) {
    float contact = smoothstep(.48,.97,uGaze.w);
    skin *= 1. - .68 * contact*exp(-edge*.018)*plate;
    skin *= 1. - .51 * contact*exp(-edge*.071)*plate;
  }
  float high = clamp(open.r - open.g, .0, .4);
  skin *= vec3(.92,.923,.945) + .045*high;
  if (!upper && edge < 22.) {
    // Roll the tear duct side of the waterline into the warm skin.
    float band = 7.5+4.4*noiseAt(vec2(p.x*.095,6.38));
    float lip = (1.-smoothstep(0.,band,edge))*plate*(1.-smoothstep(.42,.85,uGaze.w));
    float spot = beam(p);
    skin = mix(skin,wetRim(vRelaxed,spot)*.88,lip);
    if (p.x < 438.) {
      float tissue = (1.-smoothstep(358.,438.,p.x))*(1.-smoothstep(0.,22.,edge));
      float dim = .69*roll*exp(-.051*(edge+vMargin.w));
      skin = mix(skin,cornerSkin(vSkin,spot)*(1.-dim),tissue);
    }
  }
  float slip = (1.-smoothstep(0.,upper ? 215. : 120.,edge))*vMargin.z;
  float speed = (upper ? .5 : -.25)*slip;
  if (!upper && edge < 82.) {
    // As the lashes cross the opposing rim, extend their motion past
    // the edge of the globe so the tips do not abruptly become sharp.
    float overlap = 1.-smoothstep(7.,32.+49.*uGaze.w,edge+vMargin.w);
    speed = mix(speed,.5*vMargin.z,overlap);
  }
  fragColor = vec4(finishColor(skin, p),.5+speed);
}
