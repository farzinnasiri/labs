varying vec3 vPoint;
varying vec2 vRest;
varying vec3 vPlate;
varying float vLayer;
varying vec2 vSlope;

void main(){
  vec3 n=normalize(cross(dFdx(vPoint),dFdy(vPoint)));
  if(n.y<0.)n=-n;
  if(vPlate.y<.5)n=normalize(vec3(vSlope.x,1.,vSlope.y));
  vec3 frost=texture2D(uFrost,vRest/(2.*edge)+.5).rgb;
  float edgeLight=smoothstep(.839,1.,vPlate.x);
  float grain=noise4(vRest*173.).z;
  float density=.043+frost.r*.34+vPlate.z*.11+edgeLight*(.12+.19*grain);
  if(vPlate.y>.5){
    float bevel=1.-smoothstep(.0,.11,vLayer);
    float seam=1.-smoothstep(.0,.08,abs(vLayer-.27-frost.b*.19-.08*grain));
    float bubbles=smoothstep(.72,.93,grain)*smoothstep(.12,.43,vLayer);
    density=1.04+.123*vPlate.z+.079*frost.b+.46*bevel+.18*seam+.22*bubbles;
  }
  gl_FragColor=vec4(n.xz/max(.22,n.y),1.+density,length(cameraPosition-vPoint));
}
