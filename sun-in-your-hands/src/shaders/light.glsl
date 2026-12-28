uniform sampler2D normalMap;

// Long, soft shadows vary far more slowly across the screen than individual
// trunks or windows. Evaluate their projected footprints on a coarser grid.
// Keep the lake and the land separate to avoid leakage across the shoreline.
void main(){
  Sunlight L=lighting();
  vec2 p=point(uv);
  if(L.direct==0.) {
    outColor=vec4(1.,1.,0.,1.);
    return;
  }
  float land=1.,water=0.,depth=0.;
  if (p.y>=.06 && p.y<.9) {
    vec2 coord=(p-vec2(-1.2,.06))/vec2(2.4,.84);
    ivec2 texel=ivec2(coord*vec2(textureSize(normalMap,0)));
    depth=texelFetch(normalMap,texel,0).a;
    if(depth>0.)land=mountainLight(p,linearDepth(depth),L);
  }
  // Above the horizon the water channel can carry sky visibility.
  // Read rays from this compact field instead of the full HDR scene.
  if(p.y<=H && depth==0.) {
    vec2 drift=weatherPoint(p);
    float curls=fbm(drift*vec2(4.6,6.1)+windPhase()*.32);
    float opacity=cloudOpacity(bankAt(drift).a,drift,curls,L);
    outColor=vec4(1.,1.-opacity*(1.-.31*L.night),0.,1.);
    return;
  }
  if(p.y>H)water=mountainLight(p,.032/max(.0001,p.y-H),L);

  // Project the moving cloud field back onto the valley on oblique rays.
  float phi=clamp(2.81*L.p.x-1.62*p.x,-2.16,2.16);
  float elev=.145+1.52*L.e;
  vec2 shadowPoint=p+vec2(.338*sin(phi),-.374-.122*sin(elev));
  vec2 flow=weatherPoint(shadowPoint);
  float cloud=bankAt(flow).a;
  float clearing=noise(flow*vec2(1.94,1.28)+.023*sin(phi*4.));
  float cloudCover=smoothstep(.32,.68,.67*cloud+.33*clearing);
  float shaft=1.-(.48+.385*L.day)*cloudCover;
  outColor=vec4(land,water,depth,shaft);
}
