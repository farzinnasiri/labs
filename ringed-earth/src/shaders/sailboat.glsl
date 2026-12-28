// A distant sloop at sea. Project onto its broadside in metres. The ray
// below the hull may reach the same plane after hitting the moving water.
uniform vec4 vessel; // sin and cos of bearing, heave, roll
uniform float pixelMetres;
const float DISTANCE = 143.;
const float EYE = 2.2;
vec3 boatSpace(vec3 ray) {
  return vec3(ray.x*vessel.y-ray.z*vessel.x, ray.y, dot(ray.xz,vessel.xy));
}

float cover(float dist, float pixel) {
  return 1.-smoothstep(-pixel,pixel,dist);
}

vec3 sloop(vec3 scene, vec2 q, float reflection) {
  if (abs(q.x)>7. || q.y>14.7 || q.y<-.4) return scene;
  float pixel = pixelMetres + .21*reflection;
  // The cut at the waterline stays level while the deck heels.
  float waterline = q.y;
  q.y -= vessel.z;
  q += vec2(q.y,-q.x)*vessel.w;
  float x=q.x, y=q.y;
  float gunwale = 1.03 + .014*x*x+.016*x;
  float shell = max(abs(x-.33*y)-4.25-.52*y,y-gunwale);
  float cabin = max(abs(x+.57)+.42*y-2.85,y-1.74);
  float hull = cover(max(-waterline,min(shell,cabin)),pixel);
  float mast = cover(max(abs(x-.28)-.055,abs(y-6.75)-5.87),pixel);
  float boom = cover(max(abs(y-2.66+.055*x)-.052,abs(x+1.88)-2.36),pixel);
  // A full mainsail and smaller headsail, with curved luffs.
  float a = max(x-.13,max(2.84-.065*x-y,(y-12.14-1.94*x+.058*x*x)*.45));
  float b = max(.52-x,max(2.36-.146*x-y,(y-11.94+2.42*x-.054*x*x)*.44));
  float sail = cover(min(a,b),pixel);
  float stay = cover(max(abs(10.98-y-2.28*(x-.77))*.4-.013,abs(y-6.19)-4.83),pixel)*.52;
  float lines = max(mast,max(boom,stay));
  float edge = smoothstep(.7,1.,1.-abs(y-gunwale+.12));
  float lit = smoothstep(-.075,.18,sun.y);
  vec3 dark = vec3(.005,.009,.021);
  vec3 wood = dark + lit*vec3(.039,.042,.053);
  vec3 cloth = mix(vec3(.026,.034,.064),vec3(.48,.53,.58),lit);
  cloth += vec3(.21,.084,.013)*twilight;
  cloth *= (x<.3 ? .78 : 1.)*(.92+.08*cos(x*2.35));
  // Backlit panels follow the cut of each sail. The seam becomes
  // narrower as it runs up toward the head.
  float panel = fract(y*.88+.071*x+.018*x*x);
  float seam = smoothstep(.47-.6*pixel,.5,abs(panel-.5));
  float rim = 1.-smoothstep(.0,.13+pixel,-min(a,b));
  float golden = exp(-24.*abs(dot(sun.xz,vec2(vessel.y,-vessel.x))))*twilight;
  cloth *= (1.-.19*seam)*(.92+.08*cos(panel*TAU));
  cloth += vec3(1.,.51,.155)*(.145*rim*lit+golden*.8);
  vec3 boat = mix(scene,wood,hull);
  boat = mix(boat,cloth*.67,hull*edge);
  float ports = smoothstep(.45,.52,abs(fract(x*.96)-.5))*(1.-smoothstep(.075,.17,abs(y-1.42)));
  boat = mix(boat,dark,max(lines,hull*ports));
  boat = mix(boat,cloth,sail);
  float nightLight = 1.-smoothstep(-.065,.047,sun.y);
  nightLight *= (1.-smoothstep(4.,7.,abs(q.x)))*(1.-smoothstep(13.,14.7,q.y));
  vec2 light = q-vec2(.28,12.58);
  vec2 warm = q-vec2(-1.32,1.52);
  boat += nightLight * (vec3(1.,.86,.64)*.065/(.038+dot(light,light)) +
                        vec3(1.,.45,.17)*.079/(.062+dot(warm,warm)));
  return mix(scene,boat,(.93-.54*reflection));
}

vec3 drawBoat(vec3 scene,vec3 d,vec3 reflection) {
  vec3 view = boatSpace(d);
  if (abs(view.x)>.125 || view.z<.98 || d.y>.10 || d.y<-.12) return scene;
  float t = DISTANCE/view.z;
  vec2 q = vec2(view.x*t,EYE+view.y*t);
  if (q.y>=0.) return sloop(scene,q,0.);
  vec3 origin = view*(-EYE/view.y);
  vec3 ray = boatSpace(reflection);
  float lengthToHull = (DISTANCE-origin.z)/max(.01,ray.z);
  return sloop(scene,vec2(origin.x,0.)+ray.xy*lengthToHull,1.);
}
