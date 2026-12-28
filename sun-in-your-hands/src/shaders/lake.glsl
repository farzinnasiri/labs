uniform sampler2D scene, shafts, glow, mirrorMap, wavesMap, lightMap;
uniform vec4 rings[6];
uniform sampler2D smallWaves, smallMirror;
uniform float reveal;

vec4 waveSample(vec2 st) {
  vec4 slope=texture(wavesMap,st);
  if(reveal<1.)slope=mix(texture(smallWaves,st),slope,reveal);
  return slope;
}
vec4 mirrorSample(vec2 st) {
  vec4 ray=texture(mirrorMap,st);
  if(reveal<1.)ray=mix(texture(smallMirror,st),ray,reveal);
  return ray;
}

vec3 radiance(vec2 coord,vec4 sampleData,Sunlight L) {
  vec3 c=unpackLight(sampleData.rgb);
  vec2 q=sceneUV(coord);
  vec4 shaft=texture(shafts,q);
  vec3 warm=unpackLight(texture(glow,q).rgb);
  vec3 bloom=warm*(.104+.49*L.night)+unpackLight(shaft.rgb)*(.061+.45*L.night);
  c+=L.color*(shaft.a/.417);
  return c+bloom;
}
vec2 coast(vec2 p) {return (p-vec2(-1.2,H))/vec2(2.4,.575);}
vec3 water(vec2 p,Sunlight L) {
  float depth=max(.001,p.y-H);
  float near=smoothstep(.021,.422,depth);
  vec2 lake=vec2(p.x,1.)*.032/depth;
  vec4 bank=mirrorSample(coast(p));
  float toShore=max(0.,depth-bank.b*.25);
  float wind=.69+.42*noise(lake*2.7+time*.0035);
  vec4 longWave=waveSample(lake*vec2(1.48,2.1)+time*vec2(.0034,-.014))-.5;
  vec4 crossWave=waveSample(lake*vec2(3.71,6.17)+time*vec2(-.0084,.022)+longWave.b*.008)-.5;
  vec4 fineWave=waveSample(lake*vec2(6.96,12.41)+time*vec2(.004,.033)-crossWave.b*.004)-.5;
  // Capillary waves ride obliquely on the longer swells. Mip filtering
  // removes them at a distance, leaving the far water almost still.
  vec2 capAxis=mat2(.962,-.273,.273,.962)*lake;
  vec4 cap=waveSample(capAxis*vec2(17.27,29.06)+time*vec2(.031,-.052)+fineWave.b*.009)-.5;
  float shortChop=near*(.73+.55*wind+.42*longWave.a);
  vec2 slopes=(longWave.rg*.68+crossWave.rg+.77*fineWave.rg+.54*shortChop*cap.rg)*wind;
  // Project a disturbance into the plane of the lake. A small depth
  // offset keeps it legible just as the hand crosses the far shoreline.
  float pressure=held*(1.-smoothstep(-.009,.034,L.e));
  float wake=0.,pool=0.,fleck=0.,afterglow=0.;
  if(pressure>.001 || rings[0].w>0.) {
    vec2 tilt=vec2(-.69*p.x,.83)/(depth+.095);
    vec2 difference=p-L.p;
    vec2 touch=metric(vec2(difference.x,0.)+tilt*difference.y);
    float distanceToHand=length(touch);
    float irregular=.008*longWave.z+.014*crossWave.z+.006*fineWave.a;
    if(pressure>.001 && distanceToHand<.49) {
      wake=pressure*exp(-sq(distanceToHand/.158));
      // The leading ring and smaller returning waves have different speeds.
      float radius=distanceToHand+irregular;
      float crest=sin(145.*radius-7.5*time)+.37*sin(231.*radius-11.61*time+longWave.z*2.);
      slopes+=.266*crest*wake*touch/max(.007,distanceToHand);
      vec2 caustic=touch+vec2(.017*slopes.x,.048*slopes.y+.031*cap.y);
      float r=dot(caustic,caustic);
      pool=pressure*exp(-r/.00253);
      fleck=pressure*exp(-r/.00034);
    }
    // Old crests carry light away from the contact point. Tilt each wave
    // about its own centre rather than a single screen-aligned ellipse.
    for(int i=0;i<6;i++) {
      vec4 ring=rings[i];
      if(ring.w<=0.)break;
      float age=ring.z;
      vec2 d=p-point(ring.xy);
      vec2 offset=metric(vec2(d.x,0.)+tilt*d.y);
      float radius=.019+.268*age;
      if(max(abs(offset.x),abs(offset.y))>radius+.084)continue;
      float r=length(offset);
      float delta=r-radius+irregular;
      float envelope=ring.w*smoothstep(.0,.081,age)*(1.-smoothstep(.102,.72,age));
      float wave=envelope*exp(-sq(delta/.032));
      float lobe=cos(delta*188.);
      slopes+=.214*wave*lobe*offset/max(.004,r);
      afterglow+=wave*sq(.5+.5*lobe);
    }
  }
  float amplitude=(.046+.122*near)*smoothstep(.0,.053,toShore);
  vec2 shift=vec2(.27*slopes.x,slopes.y)*amplitude;
  vec2 lookup=p+vec2(shift.x,-shift.y);
  vec4 reflection=mirrorSample(coast(lookup));
  float src=dot(reflection.rg,vec2(65280.,255.))/65535.;
  vec2 srcUV=screen(vec2(lookup.x,src));
  vec2 coord=sceneUV(srcUV);
  vec4 reflected=texture(scene,coord);
  vec3 sky=radiance(srcUV,reflected,L);
  float span=(.002+.014*near)/view.y;
  vec3 rough=unpackLight(texture(scene,coord+vec2(.00091,span)).rgb);
  rough+=unpackLight(texture(scene,coord-vec2(.00091,span)).rgb);
  sky=mix(sky,rough*.5,.135+.197*near);
  float fresnel=.821-.567*smoothstep(.0,.415,depth-.072*slopes.y);
  fresnel+=shortChop*(.109*cap.y+.046*fineWave.a);
  vec3 tint=mix(vec3(.002,.007,.017),vec3(.007,.032,.048),L.dawn);
  tint=mix(tint,vec3(.008,.142,.159),L.day);
  vec3 c=sky*vec3(.778,.853,.94)*fresnel+tint*(.17+.897*near)*(.95+.73*slopes.y);
  // A second, narrower lobe resolves short brilliant flashes on broken water.
  float facet=slopes.y*1.14+fineWave.y*.41-.094;
  float glint=smoothstep(.019,.22,facet);
  float beam=0.;
  if(L.direct>0.) {
    vec4 projected=texture(lightMap,screen(p));
    float sunlit=projected.g*mix(.72,1.,projected.a);
    beam=L.direct*sunlit;
    float shade=L.direct-beam;
    c*=mix(vec3(1.),vec3(.501,.618,.769),shade);
    // Suspended sediment only receives the direct beam on the lit side of
    // a moving shadow. The sky reflection remains on both sides.
    vec3 litLake=mix(vec3(.049,.018,.006),vec3(.009,.093,.076),L.day);
    c+=L.direct*sunlit*litLake*(.31+.8*near)*(.69+.33*slopes.y);
    vec2 mirror=vec2(p.x,2.*H-p.y);
    vec2 err=mirror-L.p;
    float disc=texelFetch(glow,ivec2(0),0).a;
    float visibility=smoothstep(.002,.57,disc);
    // A rough lake spreads light vertically even when a ridge obscures the
    // ideal mirror point. Keep the specular axis under the hand, distinct
    // from the broad reflection of the illuminated valley in the middle.
    float width=.021+.096*near;
    float path=exp(-sq((err.x+.032*slopes.x)/width)*1.21-abs(err.y)*4.27);
    float sparkle=cap.y+.63*cap.a+.64*fineWave.a+.34*slopes.y;
    float sparks=shortChop*pow(smoothstep(.166,.55,sparkle),3.);
    float glitter=exp(-sq((err.x+.101*slopes.x)/(width*1.67))-abs(err.y)*5.29);
    float trough=smoothstep(-.105,.271,slopes.y+.29*fineWave.y);
    float specular=path*(.099+.39*trough+4.14*glint*glint)+glitter*sparks*12.7;
    float ridge=mix(.52,1.,sunlit);
    float along=exp(-sq(err.x/.281));
    c*=1.-.264*visibility*(1.-along)*L.direct*(1.-L.day)*near;
    c+=L.color*L.direct*ridge*visibility*specular*smoothstep(.0,.032,toShore);
  }
  c*=mix(.86-.286*near,1.,smoothstep(.0,.008,toShore));
  if(L.night>0.) {
    // Stretch the warm sources along the crests that face the quay. The
    // church and every roof determine their own shimmer in the bloom map.
    vec2 lamps=screen(vec2(lookup.x+shift.x,.666+shift.y*.96));
    vec3 fall=unpackLight(texture(glow,sceneUV(lamps)).rgb);
    float lamp=max(0.,fall.r-.77*fall.b);
    float exposed=smoothstep(.011,.096,toShore);
    float crest=smoothstep(.005,.271,slopes.y+.237*cap.a+.36*fineWave.y);
    float sparks=sq(crest)*sq(crest);
    float streak=exposed*exp(-toShore*4.86)*(.143+.42*crest+2.14*sparks);
    float dark=smoothstep(-.046,.164,-L.e);
    c+=dark*lamp*vec3(1.,.409,.141)*streak;
    // The projected lake already reflects the actual sky. The wider
    // roughness lobe also catches stars above the top of the mirror view.
    float scatter=near*(.44+crest+2.42*sparks);
    float moon=exp(-sq((p.x+.54-.26*slopes.x)/.32));
    c+=dark*scatter*vec3(.0033,.0069,.0144)*(.66+moon);
    float flecks=smoothstep(.492,.807,cap.g+.66*fineWave.a+.58*longWave.a);
    c+=dark*near*flecks*vec3(.067,.093,.132)*(.22+.78*moon);
    c+=dark*near*sky*vec3(.13,.185,.217);
  }
  // A soft glow below the surface with finer white-hot facets on top.
  float caustic=smoothstep(.04,.44,cap.y+.67*fineWave.a+.34*slopes.y);
  c+=vec3(1.,.325,.061)*(wake*(.031+.138*glint+.123*caustic)+pool*.279);
  c+=vec3(1.,.641,.201)*(fleck*1.35+pool*(.287*glint+1.15*caustic*caustic));
  c+=vec3(.086,.042,.009)*afterglow*(.5+.69*glint+.87*caustic);
  float aerial=(1.-smoothstep(.008,.066,depth));
  c+=aerial*mix(vec3(.002,.006,.017),mix(vec3(.062,.025,.016),vec3(.05,.101,.153),L.day),L.dusk);
  return shore(vessel(c,p,shift,L,beam),shift,L,beam);
}
vec3 film(vec3 x){
  x=max(vec3(0.),x);
  x=x*(2.51*x+.03)/(x*(2.43*x+.59)+.14);
  return pow(clamp(x,0.,1.),vec3(.4545));
}
void main() {
  vec2 p=point(uv);
  Sunlight L=lighting();
  vec4 sampleData=vec4(0.);
  if(uv.y<cover)sampleData=texture(scene,sceneUV(uv));
  vec3 c;
  if(sampleData.a<.004&&p.y>=H) c=water(p,L);
  else {
    c=radiance(uv,sampleData,L);
    if(held>.001 && sampleData.a<.47) {
      float r=length(metric(p-L.p));
      // Diffuse the touch cue in distant haze. A second bright core just
      // below a ridge would look like another Sun shining through the rock.
      float focus=(1.-smoothstep(-.018,.068,L.e))*(1.-smoothstep(.15,.31,sampleData.a));
      float touchLight=held*(.094*exp(-r*27.)+.242*focus*exp(-r*94.));
      c+=vec3(1.,.324,.065)*touchLight;
    }
  }
  float vignette=dot(uv-.5,uv-.5);
  c*=1.-.884*vignette;
  c=film(c);
  c+=(hash(gl_FragCoord.xy)-.5)*.009;
  outColor=vec4(c,1.);
}
