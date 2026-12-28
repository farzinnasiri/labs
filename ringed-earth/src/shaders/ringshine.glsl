uniform vec3 arcEnergy[3];
uniform vec3 arcDirection[3];
uniform sampler2D relief;
uniform float arcGain;

// Convert a direction into the fixed frame of the landscape. Turning the
// camera doesn't change either the illumination or the projected shadows.
vec3 localFrame(vec3 d) {
  return vec3(d.x*aim.z-d.z*aim.w,d.y,d.x*aim.w+d.z*aim.z);
}

// A soft penumbra cast by an upright object. The three broad portions of
// the arch illuminate it independently. As a source moves behind the Earth,
// its colour, angular centre and its contribution to the shadow change.
float occlusion(vec2 p, vec3 light, vec2 base, float radius, float height) {
  vec2 v = base-p;
  float t = max(0.,dot(v,light.xz)/max(.02,dot(light.xz,light.xz)));
  float sep = length(v-light.xz*t);
  float blur = (site==0?.063:.22)*t+.012;
  float shape = 1.-smoothstep(radius-blur,radius+blur,sep);
  float rise = (site==0?.065:.16)*t;
  float top = 1.-smoothstep(height-rise,height+rise+.002,light.y*t);
  return shape * top * radius/(radius+.58*blur);
}

// The white shingle sits in front of a raised headland. Cast from the
// tower and its attached houses onto that foreground in camera-height
// units. Each sector has a soft edge and its own position in the sky.
float cottage(vec2 p,vec3 l,vec2 span,float depth,float height) {
  float t = (depth-p.y)/max(.04,l.z);
  float x = p.x+t*l.x;
  float blur = .22+abs(t)*.083;
  float inside = min(x-span.x,span.y-x);
  float side = smoothstep(-blur,blur,inside);
  float top = smoothstep(-blur,blur,height-t*l.y);
  return side*top*smoothstep(-11.,4.,t)*smoothstep(.0,.11,l.z);
}

float beachShadow(vec2 p, vec3 l) {
  // At the house a low bank raises the horizon above a level beach.
  // Project the curved shaft, then the low annex and taller gable.
  vec2 delta = vec2(.78,46.)-p;
  float t = max(0.,dot(delta,l.xz)/max(.02,dot(l.xz,l.xz)));
  float distanceToShaft = length(delta-t*l.xz);
  float width = .085+.043*t;
  float tower = 1.-smoothstep(1.7-width,1.7+width,distanceToShaft);
  tower *= 1.-smoothstep(20.-width,20.+width,t*l.y);
  float house = max(cottage(p,l,vec2(-5.4,1.65),28.8,6.65),
                    cottage(p,l,vec2(1.1,7.46),28.2,7.49));
  float shade = max(tower,house);
  if (p.y<23.) {
    // Measured positions of the boulders on the shoreline.
    shade += occlusion(p,l,vec2(-.2,19.74),.61,.91);
    shade += occlusion(p,l,vec2(-20.1,16.9),1.32,.82);
    shade += occlusion(p,l,vec2(7.39,13.21),.34,.32);
  }
  if (p.y<14.) {
    shade += occlusion(p,l,vec2(1.41,11.22),.203,.46);
    shade += occlusion(p,l,vec2(-4.408,7.795),.139,.207);
    shade += occlusion(p,l,vec2(-4.35,10.66),.34,.18);
    shade += occlusion(p,l,vec2(-1.11,9.35),.23,.174);
    shade += occlusion(p,l,vec2(3.55,6.8),.19,.25);
  }
  if (p.y<2.2) {
    shade += occlusion(p,l,vec2(-4.36,1.063),.226,.32);
    shade += occlusion(p,l,vec2(-.168,1.677),.164,.211);
    shade += occlusion(p,l,vec2(-1.655,1.067),.17,.155);
    shade += occlusion(p,l,vec2(-1.422,1.361),.135,.121);
    shade += occlusion(p,l,vec2(1.776,.743),.166,.212);
  }
  return 1.-.978*min(1.,shade);
}

// Photographic relief supplies shallow normals and local occlusion. Larger
// architectural surfaces, such as the shaft, use their actual curved shape.
vec3 reflectedIce(vec3 albedo, vec3 ray, vec2 xy) {
  if (arcGain<=.0001) return vec3(0.);
  vec3 d = localFrame(ray);
  vec2 st = (xy-vec2(left,1440.))/vec2(4096.,1536.);
  vec3 m = textureLod(relief,st,0.).rgb;
  vec2 slope = m.rg-.502;
  float cavity = clamp(.20+1.23*m.b,.12,1.33);
  float wet = .025, gloss = 14., key = 1.;
  float plane = smoothstep(2043.,2115.,xy.y);
  vec3 normal = vec3(slope.x*d.z+slope.y*d.x,1.,slope.y*d.z-slope.x*d.x);
  float shade = 0.;
  if (site == 0) {
    float x = (xy.x-5050.)/(39.+.031*(xy.y-1650.));
    if (xy.y<1996.) {
      float tower = (1.-smoothstep(1.02,1.19,abs(x))) * (1.-smoothstep(1876.,1919.,xy.y));
      x=clamp(x,-1.,1.);
      vec3 shaft = vec3(x,.058,-sqrt(1.-x*x));
      shaft.y += .28*(1.-smoothstep(1626.,1650.,xy.y));
      vec3 facade = vec3(.24,.125,-1.);
      float ledge = .51*smoothstep(.02,.18,m.b-.56);
      normal = mix(mix(facade,normal,ledge),shaft,tower);
      key = 1.66+2.7*tower;
      wet = .02;
      plane = 0.;
    } else {
      // Tiny polished faces on the shingle catch the brightest sector.
      // Emphasise the lower-frequency grain without lighting the hollows.
      normal.xz *= 1.99;
      wet = .03 + .39*smoothstep(.15,.55,albedo.g);
      gloss = 24.;
      cavity = clamp((cavity-.64)*1.36+.56,.12,1.4);
      key = .98+plane*.16;
      shade = smoothstep(2043.,2093.,xy.y);
    }
  } else if (site == 4) {
    // The road dips away from the bridge. Paint and worn tarmac pick
    // up reflections of the arch, especially at a grazing angle.
    plane = smoothstep(2090.,2200.,xy.y);
    normal.xz *= .53;
    normal += vec3(-d.x,0.,-d.z)*(.8*(1.-plane));
    key = .83;
    wet = mix(.026,.45,plane)*smoothstep(.018,.19,albedo.g);
    gloss = 21.;
  } else if (site == 2) {
    // Sunken mountain faces form a broken rim of light above the water.
    float near = 1.-smoothstep(3590.,4170.,xy.x);
    normal.xz *= 2.;
    normal += vec3(-d.x,0.,-d.z)*(1.-plane)*(.35+.3*near);
    wet = mix(.008,.29,plane);
    gloss = 10.;
    key = mix(.82,1.5,near);
    cavity *= mix(.74,1.,near);
  } else if (site == 1) {
    // Worn stones are smoother than the boats or the distant island.
    float rel = (xy.x-5898.)/1303.797;
    float paving = smoothstep(-3.,9.,xy.y-2048.-186.*pow(max(.0001,cos(1.31*rel)),1.28));
    normal.xz *= mix(1.8,.46,paving);
    normal += vec3(-d.x,0.,-d.z)*(.66*(1.-paving));
    key = mix(.74,1.3,paving);
    wet = mix(.013,.64,paving)*smoothstep(.027,.27,albedo.g);
    gloss = 16.;
    shade = paving;
  }
  normal = normalize(normal);
  vec3 mirror = reflect(d,normal);
  vec2 p = d.xz/max(.009,-d.y);
  vec3 total = vec3(0.);
  for (int i=0;i<3;i++) {
    if (arcEnergy[i].g<.00028) continue;
    vec3 l = localFrame(arcDirection[i]);
    float direct = max(0.,dot(normal,l));
    float visibility = 1.;
    if (site==0 && shade>.001) visibility = mix(1.,beachShadow(p,l),shade);
    if (site==1 && shade>.001) {
      // The posts occlude broad strips of reflected sky on the stone quay.
      float post = occlusion(p,l,vec2(-2.87,5.86),.074,2.88);
      post += occlusion(p,l,vec2(1.53,6.52),.06,2.1);
      visibility = 1.-min(.94,post)*shade;
    }
    // Integrate an elongated highlight. Ice extends much farther along
    // the horizon than across it, so it leaves a band on wet stone.
    vec3 deviation = mirror-l;
    float specular = wet*exp(-gloss*(.31*dot(deviation.xz,deviation.xz)+deviation.y*deviation.y));
    vec3 diffuse = albedo*(.042+direct*key) * cavity;
    vec3 light = arcEnergy[i];
    if (site==0) {
      // The bright B ring gives a champagne edge to walls and stones.
      // The remaining sky fill is blue in the sheltered areas.
      light *= vec3(1.23,1.055,.865);
      vec3 deviationPlane = vec3(d.x,-d.y,d.z)-l;
      float sheen = exp(-8.6*dot(deviationPlane.xz,deviationPlane.xz)-11.*deviationPlane.y*deviationPlane.y);
      specular = 1.35*specular+wet*sheen*1.83*plane;
    }
    total += light * visibility * (diffuse + specular*cavity*cavity);
  }
  return total * arcGain * vec3(1.,1.02,1.13);
}
