attribute vec3 aSeed;
attribute vec3 aInfo;
varying vec3 vColor;
void main(){
  vec3 p=position;
  float flex=max(.13-p.x,0.);
  float phase=aSeed.y+11.*p.x-uTime*(12.+aSeed.z*3.72);
  p.z+=.208*flex*flex*sin(phase);
  vec3 world=(instanceMatrix*vec4(p,1.)).xyz;
  vec3 eye=normalize(cameraPosition-world);
  mat3 basis=mat3(instanceMatrix);
  vec3 n=normalize(basis*normal);
  if(dot(n,eye)<0.)n=-n;
  // Silver flank and dusky back. The whole school flashes as it banks,
  // but very small differences in heading break the reflection apart.
  float ca=caustic(focusUV(world));
  float lit=sat(dot(n,uSun));
  float mirror=abs(dot(normalize(basis[2]),normalize(eye+uSun)));
  float sheen=pow(mirror,8.);
  float sky=abs(dot(normalize(basis[2]),normalize(eye+vec3(-.25,.78,.42))));
  float blink=pow(sky,18.)*(.54+.46*sin(aSeed.y+uTime*2.7));
  float glint=pow(sat(dot(normalize(eye+uSun),n)),16.);
  vec3 back=vec3(.063,.339,.44);
  vec3 flank=mix(vec3(.75,.922,1.04),vec3(1.38,1.04,.47),step(.5,aSeed.x)*(1.-step(1.5,aSeed.x)));
  vec3 paint=mix(flank,back,smoothstep(.011,.091,p.y));
  paint=mix(paint,vec3(.31,.59,.63),aInfo.x*.55);
  vec3 c=paint*(.695+.39*lit+.44*ca)*aSeed.z;
  c+=vec3(.85,.96,1.)*(.59*glint+1.12*sheen+.97*blink);
  c=mix(c,c*vec3(.13,.49,.79)+vec3(.02,.24,.31)*(.15+sheen),uNight);
  vColor=c;
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}
