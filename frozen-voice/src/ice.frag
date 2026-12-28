#version 300 es
precision highp float;
uniform sampler2D grain;
uniform sampler2D mold;
uniform sampler2D background;
uniform mat3 orientation;
uniform vec2 screenScale;
uniform vec2 screenCenter;
uniform vec2 lightColor;
uniform float time;
uniform vec2 cadence;
uniform float growth;
uniform float perspective;
in vec3 localOverW;
in vec4 worldOverW;
flat in vec4 dimensions;
flat in vec4 cuts;
flat in vec4 detail;
flat in vec2 axis;
out vec4 color;
#include <nucleus>

float sq(float x) { return x*x; }
float line(float d,float halfWidth,float px) {
  return 1.-smoothstep(max(0.,halfWidth-px),halfWidth+px,abs(d));
}

// Long diffusers subtend wide solid angles, while narrow breaks in those
// diffusers track across the facets as the crystal turns.
vec3 studio(vec3 r) {
  float stripe = r.y*.78-r.x*.625;
  float across = r.y*.625+r.x*.78;
  float rim = 1.-abs(r.z);
  vec3 c = vec3(.009,.025,.048)+vec3(.11,.18,.24)*rim;
  c+=vec3(.63,.78,.85)*smoothstep(.19,.81,stripe);
  c+=vec3(.96,1.14,1.24)*exp(-sq((stripe-.59)*6.));
  c+=vec3(2.24,2.16,1.79)*exp(-sq((stripe-.29)*23.))*(.36+.64*smoothstep(-.4,.4,across));
  c+=vec3(.115,.36,.48)*smoothstep(.41,.89,-across);
  c+=vec3(.82,1.56,1.99)*exp(-sq((across+.63)*15.));
  c+=vec3(.52,.61,.92)*exp(-sq((stripe+.67)*9.));
  c+=vec3(3.06,2.66,2.12)*exp(-sq((across-.64)*21.))*smoothstep(-.2,.3,-stripe);
  return c;
}

vec2 slope(vec2 pos,float d,vec2 weights) {
  vec2 a=vec2(d,0.);
  vec2 dx=textureLod(mold,pos-a,0.).rg-textureLod(mold,pos+a,0.).rg;
  vec2 dy=textureLod(mold,pos-a.yx,0.).rg-textureLod(mold,pos+a.yx,0.).rg;
  return vec2(dot(dx,weights),dot(dy,weights));
}

// Air lenses are under the surface. The two rims refract in opposite
// directions and the clear cap catches a tiny reflection of the softbox.
vec3 inclusions(vec3 c,vec2 p,float width,float footprint) {
  vec2 cell=p*24.;
  vec3 bubble=texelFetch(grain,ivec2(floor(cell))&255,0).xyz;
  vec2 bp=fract(cell)-.19-.61*bubble.xy;
  float diameter=.024+.078*sq(bubble.z);
  float aa=clamp(footprint*13.,.009,.069);
  float gap=length(bp)-diameter;
  float strength=smoothstep(.36,.86,bubble.x)*smoothstep(.01,.038,width);
  c*=1.-strength*.83*(1.-smoothstep(-aa,aa,gap));
  c+=strength*line(gap-.005,.012,aa)*(.6+clamp((bp.y-bp.x)*8.,-.6,.89));
  return c;
}

void main(){
  // Restore perspective-correct interpolation after the vertex divide.
  vec3 world=worldOverW.xyz/worldOverW.w;
  vec3 local=localOverW/worldOverW.w;
  vec3 eye=orientation*world;
  #include <cuts>
  vec2 uv=world.xy*.46+.5;
  float footprint=max(length(dFdx(world.xy)),length(dFdy(world.xy)));
  float px=max(.0001,fwidth(d)*.61);
  vec3 fine=texture(grain,world.xy*3.1).xyz-.5;
  vec3 cloudy=texture(grain,world.xy*.48).xyz-.5;
  vec3 crystal=texture(grain,world.xy*1.28).xyz-.5;
  vec4 field=textureLod(mold,uv,0.);
  vec4 body=textureLod(mold,uv,3.8);
  vec4 wide=textureLod(mold,uv,5.25);
  vec2 relief=slope(uv,.00101,vec2(4.5,.25));
  float shell=1.-smoothstep(.41,.95,body.a);
  float rim=smoothstep(.08,.84,length(relief));
  float growthBand=sin(field.r*118.+.7*cloudy.z);
  // Thin needles scatter the softboxes. Large plates preserve a crisp image.
  float polish=smoothstep(.021,.116,w)*(1.-.73*shell);
  vec2 rough=(fine.xy*.017+cloudy.xy*.041+crystal.zy*.016)*(1.-.63*polish);
  vec2 surface=relief+rough*(1.+shell*1.8);
  // A small residual planar normal keeps broad faces optically flat.
  mat2 basis=mat2(axis.x,-axis.y,axis.y,axis.x);
  float bevel=1.-smoothstep(.022,.14,d);
  float facet=.036+.094*detail.y+.008*growthBand;
  float reliefWeight=.63+shell*.21;
  surface+=basis*(outward*facet+vec2(.0,.053*(detail.y-.5)))*reliefWeight;
  vec3 normal=normalize(vec3(surface,1.));
  float side = 1.-step(dimensions.z*.998,local.z);
  if(side>.5) normal=normalize(vec3(basis*outward+rough,.12));
  vec3 n=orientation*normal;
  vec3 view=normalize(vec3(-eye.xy*perspective,1.-eye.z*perspective));
  float incidence=clamp(dot(n,view),0.,1.);
  vec3 r=reflect(-view,n);
  vec3 light=studio(r);
  // A black flag across the lower side of the studio interrupts the white
  // rim. Use the actual bevel orientation to let sections fall into shadow.
  vec3 wall=orientation*vec3(basis*outward,0.);
  float key=dot(wall.xy,vec2(-.81,.59))+.27*eye.y-.19*eye.x;
  float flag=smoothstep(-.68,.67,key+.18*r.y);
  float nearEdge=max(side,max(bevel, .75*rim)*(.26+.74*shell));
  float window=mix(1.,.18+1.014*flag,nearEdge);
  // A line of skylight on the far lip survives even on a shaded wall.
  float lowerLip=1.-smoothstep(-.96,-.38,local.z/max(.0001,dimensions.z));
  window+=.39*side*lowerLip*(1.-flag);

  // Snell at the front and back faces. Trace a short path in object space,
  // then intersect the outgoing ray with the actual moving background.
  const float ior=1.309;
  vec3 ray=transpose(orientation)*refract(-view,n,1./ior);
  float distanceInIce=(.003+.024*field.r+.014*field.g)/max(.24,-ray.z);
  vec2 exitUV=uv+ray.xy*.46*distanceInIce;
  vec4 bottom=textureLod(mold,exitUV,0.);
  vec2 bend=slope(exitUV,.00132,vec2(.44,3.38));
  vec3 lower=normalize(vec3(-bend+crystal.xy*.035,1.));
  vec3 bounce=orientation*reflect(ray,lower);
  // At the critical angle refract() jumps from a unit vector to zero.
  // Fade into internal reflection over a narrow range of exit angles.
  float cosine=dot(ray,lower);
  float k=1.-ior*ior*(1.-cosine*cosine);
  vec3 through=orientation*(ior*ray-(ior*cosine+sqrt(max(k,0.)))*lower);
  float tir=1.-smoothstep(-.064,.115,k);
  vec2 origin=screenCenter+eye.xy*screenScale/(1.-eye.z*perspective);
  vec2 deviation=through.xy/max(.35,-through.z)+view.xy/view.z;
  vec2 hit=origin+screenScale*(deviation*.84+(orientation*ray).xy*distanceInIce);
  vec3 back=texture(background,hit).rgb;
  vec3 absorption=exp(-vec3(8.7,5.3,3.8)*distanceInIce);
  vec3 transmitted=back*absorption*(1.14+.68*bottom.r);
  vec3 reflected=studio(bounce);
  float fresnel=.023+.977*pow(1.-incidence,5.);
  float gleam=.103+.32*rim+.43*fresnel+.108*side;
  float rays=.078+.125*smoothstep(.04,.31,bottom.b)+.035*shell+.22*tir;
  vec3 ice=vec3(.002,.006,.011);
  ice+=transmitted*(1.-tir)*.81;
  ice+=reflected*vec3(.87,.968,1.)*rays*absorption;
  // Keep the glare on the bevels. A broad almost-coplanar face picks up
  // a soft, wide reflection instead of turning uniformly paper white.
  float front=1.-smoothstep(.03,.24,length(surface));
  ice+=light*gleam*(1.-.25*front);
  float skylight=exp(-sq((r.y+.67*r.x+.076)*5.8));
  ice+=vec3(.043,.079,.092)*skylight*front;
  // A sloping rear face concentrates light. The higher-frequency inclusions
  // are locked to the lattice and reveal the motion of the broad highlights.
  float caustic=exp(-sq((abs(dot(bend,ray.xy))-.134)*18.));
  float directional=dot(eye.xy,vec2(-.76,.65));
  float glow=exp(-sq(length(eye.xy-vec2(-.33,.32))*1.65));
  float film=.5+.5*cos(field.r*11.+bottom.g*7.+eye.y*2.-eye.x*3.);
  vec3 fire=mix(vec3(.23,.94,1.),vec3(1.,.72,.42),film);
  ice+=fire*(.37*caustic+.033*tir);
  ice+=vec3(.72,.86,.98)*(field.b*.066+bottom.b*.11+rim*.047);
  // Bands just under the surface. Where the relief is already high, veins
  // disappear under the newer ice, leaving only the reflected crest.
  float sector=1.-step(.5,detail.x);
  float terrace=d+crystal.x*.011+cloudy.y*.028;
  float ledge=line(terrace-.19,.021,px);
  float tread=line(terrace-.25,.017,px);
  float groove=line(terrace-.54,.021,px);
  float face=1.-smoothstep(.63,.89,field.r);
  float rank=clamp(.17+shell*.36+.68*face-.14*sector,.13,1.);
  float layer=mix(rank,1.,step(1.5,detail.x));
  ice*=1.-layer*(.62*ledge+.27*groove+.17*tread);
  ice+=vec3(.72,.86,.99)*layer*(.39*line(terrace-.12,.013,px)
     +.19*line(terrace-.241,.01,px)+.12*line(terrace-.57,.012,px));
  float rib=abs(p.x)/w;
  float spine=step(2.5,detail.x);
  ice*=1.-spine*.43*line(rib-.46,.048,px);
  ice+=spine*(line(rib-.39,.014,px)*.29+.17*line(rib,.023,px));
  float spectral=.23+bottom.b*.45+.32*rim;
  vec3 fringe=.59+.41*cos(vec3(.0,2.1,4.2)+
    8.3*field.r+5.4*bottom.g+3.1*eye.y-3.54*eye.x+1.3*bounce.x);
  ice*=mix(vec3(1.),.26+1.46*fringe,spectral*.38);
  ice+=vec3(.036,.054,.072)*(glow+cloudy.y*.29+.23*wide.a);
  // The key diffuser can fill the entire basal plane for a moment.
  // Expose for that broad reflection while keeping the small glints bright.
  vec3 planeReflection=reflect(vec3(0.,0.,-1.),orientation[2]);
  float alignment=dot(planeReflection.xy,vec2(-.625,.78));
  float fill=smoothstep(.367,.586,alignment)*(1.-smoothstep(.72,.91,alignment));
  ice*=(.915+.071*directional+.06*glow)*(1.-fill*(.107+.119*front));
  // A tilted ribbon rolls across high faces. Its normal follows the crystal.
  float band=dot(r,vec3(-.72,.69,.0))+.084*eye.x-.06*eye.y;
  float streak=exp(-sq((band-.475-.083*sin(time*.27))*25.));
  ice+=vec3(1.22,1.17,1.03)*streak*(.085+.48*rim);
  ice*=mix(vec3(1.24,1.025,.929),vec3(.91,.995,1.075),smoothstep(-.73,.69,eye.x));
  float pin=pow(max(0.,dot(r,normalize(vec3(-.44,.5,.75)))),338.);
  ice+=vec3(.96,.96,1.)*pin*(.51+1.31*rim+.26*(1.-front));
  ice+=(fine.z*.035+crystal.z*.032+cloudy.z*.057)*(1.-.49*polish);
  ice*=window;
  // The cavity walls also bend the ray in the mold. A second, displaced
  // rim is seen through the crystal above the pocket as the lens tilts.
  if(dot(world.xy,world.xy)<1.17*nucleus.x*nucleus.x) {
    vec2 h=world.xy/nucleus.x;
    vec2 gap=pocket(h+ray.xy*.029+cloudy.xy*.017);
    float aa=footprint*.61/nucleus.x;
    float shadow=1.-smoothstep(-.025,.012,gap.x);
    float lip=line(gap.x-.021,.008,aa);
    float inner=line(gap.x+.032,.006,aa);
    ice*=1.-shadow*(.596+cloudy.x*.18+.12*abs(ray.z));
    ice+=(lip*.59+inner*.31)*vec3(.72,.94,1.);
    ice*=1.-.4*line(gap.y+.015,.009,aa);
    ice+=line(gap.y-.012,.006,aa)*vec3(.17,.24,.31);
  }
  ice=inclusions(ice,mix(world.xy,(exitUV-.5)/.46,.14),w,footprint);
  float luminance=dot(ice,vec3(.24,.62,.14));
  ice=mix(ice,vec3(luminance),.26+.26*smoothstep(.29,.98,luminance));
  ice*=.78+.38*smoothstep(.067,.61,luminance);
  float skyward=smoothstep(-.32,.68,directional);
  ice*=mix(vec3(1.),vec3(1.26,.978,.77),lightColor.x*skyward);
  ice*=mix(vec3(1.),vec3(1.18,.88,1.15),lightColor.y*skyward);
  float leading=1.-smoothstep(.0,.13,max(0.,detail.w));
  ice+=vec3(.42,.95,1.18)*leading*(.1+.4*bevel);
  if(cadence.x>.008 || (cadence.y>0. && cadence.y<1.)) {
    // At a syllable onset only the leading bevels catch the high light.
    // Once the voice falls quiet the reflection runs through all six ribs.
    float radius=length(world.xy);
    float strike=exp(-sq((radius-growth+.032)*11.))*cadence.x;
    float wave=radius-(cadence.y*1.49-.22)+directional*.061;
    float gate=step(.0001,cadence.y);
    float sun=gate*exp(-sq(wave*7.7));
    float crackle=gate*exp(-sq((wave+.024+.047*r.y)*31.));
    float faces=.16+.64*rim+.37*bevel+.18*caustic;
    // The thin branches of a fern may all catch the sweep at once.
    // Back off on narrow or already bright faces to keep them distinct.
    float limit=(1.-.53*smoothstep(.31,.86,luminance))*(.59+.41*smoothstep(.006,.046,w));
    ice+=limit*(vec3(.47,.89,1.14)*strike*(.28+faces*.69)
       +vec3(.72,.93,1.)*sun*(.16+.42*faces)
       +vec3(1.13,1.,.79)*crackle*(.068+.79*faces));
  }
  color=vec4(clamp(ice/2.4,0.,1.),1.);
}
