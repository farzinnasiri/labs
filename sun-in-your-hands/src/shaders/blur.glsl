uniform sampler2D source, scene;

// The glitter path needs the fraction of the photosphere visible above the
// mountains and through cloud, including when its centre is already hidden.
// Store this once in the unused first alpha texel of the bloom target.
float solarTransmission() {
  Sunlight L=lighting();
  if(L.direct==0.)return 0.;
  float flatten=mix(.743,1.,smoothstep(.132,.223,L.e));
  vec2 radius=L.radius*vec2(size.y/size.x,flatten)/view.y;
  vec2 axis=vec2(1.,0.);
  float sum=0.;
  const mat2 turn=mat2(-.737369,.67549,-.67549,-.737369);
  for(int i=0;i<61;i++) {
    vec2 samplePoint=sun+axis*radius*sqrt((float(i)+.5)/61.);
    float alpha=textureLod(scene,sceneUV(samplePoint),0.).a;
    sum+=max(0.,2.*alpha-1.);
    axis=turn*axis;
  }
  return sum/61.;
}
void main(){
  vec2 px=1./vec2(textureSize(source,0));
  vec3 light=vec3(0.);
  for(int x=-2;x<=2;x++)for(int y=-2;y<=2;y++){
    vec2 o=vec2(x,y);
    light+=unpackLight(texture(source,uv+o*px*1.35).rgb)*float((3-abs(x))*(3-abs(y)));
  }
  float transmission=0.;
  if(gl_FragCoord.x<1. && gl_FragCoord.y<1.)transmission=solarTransmission();
  outColor=vec4(packLight(light/81.),transmission);
}
