uniform sampler2D shoreMap;

// The near shore is attached to the camera. The two halves of the atlas are
// an orthographic intersection with the rocks and a flexible layer of sedge.
vec3 shore(vec3 water,vec2 wave,Sunlight L,float beam) {
  float aspect=size.x/size.y;
  vec2 q=vec2(uv.x*aspect,1.-uv.y)/(vec2(.42,.25846)*min(1.,aspect/1.08));
  if(q.x>.899 || q.y>.856)return water;
  float azimuth=atan(L.p.x-point(uv).x);
  float elevation=.093+L.e*1.78;
  vec3 light=vec3(sin(azimuth)*cos(elevation),sin(elevation),-cos(azimuth)*cos(elevation));
  vec3 indirect=mix(vec3(.021,.039,.078),vec3(.113,.148,.212),L.dusk);
  indirect=mix(indirect,vec3(.33,.47,.628),L.day);
  vec3 c=water;
  if(q.y<.34) {
    vec4 reflected=texture(shoreMap,(q+wave*vec2(1.13,.91))*vec2(1.,.5));
    float darkness=.64*smoothstep(.015,.274,reflected.a);
    c=mix(c,indirect*.031,darkness);
    vec4 rock=texture(shoreMap,q*vec2(1.,.5));
    vec2 side=rock.rg*2.-1.;
    vec3 n=vec3(side.x,sqrt(max(0.,1.-dot(side,side))),side.y);
    float wet=1.-smoothstep(.76,.97,rock.a);
    float base=.107*rock.b*rock.b;
    vec3 stone=base*indirect*(.42+.58*n.y);
    float diffuse=max(0.,dot(n,light));
    stone+=base*vec3(1.,.78,.53)*L.color*diffuse*beam*1.18;
    vec3 halfVector=normalize(light+vec3(0.,.317,.948));
    float flash=pow(max(0.,dot(halfVector,n)),41.);
    stone+=beam*L.color*flash*(.173+.87*wet);
    stone+=indirect*wet*.033*sq(n.y);
    float moonFace=max(0.,dot(n,vec3(-.727,.478,-.496)));
    stone+=vec3(.025,.045,.086)*L.night*moonFace*(.285+wet*sq(moonFace));
    c=mix(c,stone,smoothstep(.411,.695,rock.a));
  }
  if(q.x<.612){
    float wind=sin(1.46*time+q.x*12.)+.43*sin(2.17*time-19.*q.x);
    q.x+=.014*wind*sq(q.y);
    // Focus is on the mountain. A little optical softness on the nearest
    // bristles also keeps the subpixel tips steady as they bend in the wind.
    vec2 plant=vec2(q.x,.5+.5*q.y);
    vec2 texel=.774/vec2(textureSize(shoreMap,0));
    vec4 grass=texture(shoreMap,plant)*.32;
    grass+=.17*(texture(shoreMap,plant+texel)+texture(shoreMap,plant-texel));
    texel.x*=-1.;
    grass+=.17*(texture(shoreMap,plant+texel)+texture(shoreMap,plant-texel));
    vec3 stalk=grass.rgb/max(.001,grass.a);
    vec3 pigment=mix(vec3(.185,.22,.031),vec3(.581,.379,.137),stalk.y);
    float back=.38+.62*stalk.r;
    vec3 leaf=indirect*pigment*(.093+.6*stalk.r);
    vec3 transmitted=back*stalk.r*pigment+stalk.b*vec3(.583,.419,.247);
    leaf+=beam*sqrt(L.color)*transmitted*(1.34-.28*L.day)*(.47+.79*smoothstep(.04,.39,q.y));
    leaf+=L.night*vec3(.028,.046,.069)*(.141+.51*stalk.b+.46*stalk.r)*smoothstep(.0,.37,q.y);
    c=mix(c,leaf,grass.a);
  }
  return c;
}
