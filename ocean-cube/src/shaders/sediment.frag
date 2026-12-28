uniform sampler2D uDepth;
varying vec4 vHaze;
varying vec3 vPattern;
void main(){
  vec2 p=gl_PointCoord*2.-1.;
  float r2=dot(p,p);
  if(r2>1.) discard;
  float dz=texture2D(uDepth,gl_FragCoord.xy/uInteriorSize).r-gl_FragCoord.z;
  if(dz<.0)discard;
  float density=1.-smoothstep(.29,1.,r2);
  if(vPattern.x>.5){
    vec2 uv=p*2.35+vPattern.y+vec2(.28,-.35)*vPattern.z;
    vec4 billows=noise4(uv);
    float eddy=.46+billows.x*.43+.33*noise(uv*3.1+billows.yz);
    density=exp(-3.64*r2)*eddy*smoothstep(.0,.008,dz);
  }
  gl_FragColor=vec4(vHaze.rgb,vHaze.a*density);
}
