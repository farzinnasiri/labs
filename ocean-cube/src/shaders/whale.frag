varying vec3 vPaint;
varying vec3 vInfo;
varying vec3 vLocal;
varying vec3 vNormal;
varying vec3 vPoint;
void main(){
  vec3 p=vPoint;
  vec3 q=vLocal;
  vec3 n=normalize(vNormal);
  vec3 eye=normalize(cameraPosition-p);
  if(dot(n,eye)<0.)n=-n;
  // Skin markings are sampled in rest space, so scars, barnacles and
  // pigmentation stay attached while the spine, fins and flukes bend.
  vec2 uv=q.xy+q.z*vec2(.31,.77);
  vec4 grain=noise4(uv*583.);
  vec4 cloud=noise4(uv*32.);
  vec4 detail=noise4(uv*168.);
  vec3 paint=vPaint*(.81+.21*cloud.x+.12*grain.x+.08*detail.x);
  float part=vInfo.x;
  if(part<.5){
    float chin=vInfo.y;
    float fold=cos(36.*atan(q.z,q.y+.013)+q.x*3.);
    paint*=1.-chin*.31*(.5+.5*fold);
    float mouth=abs(q.y-(-.019+.005*cos(21.*q.x)+.051*smoothstep(.424,.577,q.x)));
    float lip=(1.-smoothstep(.0012,.0045,mouth))*smoothstep(.23,.317,q.x);
    paint=mix(paint,vec3(.039,.059,.069),lip*.84);
    paint+=.066*vec3(.71,.81,1.)*smoothstep(.49,.79,cloud.w);
    vec2 scar=vec2(q.x-q.y*.44,q.y+.12*q.x+.017);
    float healed=smoothstep(.69,.85,noise(scar*vec2(22.,780.)));
    paint+=vec3(.27,.29,.26)*healed*smoothstep(.29,.72,cloud.y);
  }
  if(part<3.5){
    float freckles=smoothstep(.75,.95,detail.z)*smoothstep(.38,.75,cloud.y);
    float barnacles=smoothstep(.64,.89,grain.y)*smoothstep(.56,.86,detail.w);
    paint+=vec3(.49,.46,.39)*(freckles*.39+barnacles*.88);
    if(part>1.5)paint*=1.-.17*smoothstep(.54,.91,detail.z*cloud.y*1.31);
    n=normalize(n+.064*(grain.xyz-.5)+.043*(detail.xyz-.5));
  }
  float lit=sat(dot(n,uSun));
  float facing=sat(dot(n,eye));
  float rim=pow(1.-facing,3.8);
  float ca=caustic(focusUV(p));
  float up=sat(n.y*.5+.5);
  vec3 ambient=mix(vec3(.26,.34,.43),vec3(.54,.77,.94),up);
  vec3 key=vec3(1.,.959,.86)*(.37+ca*2.7)*lit;
  vec3 h=normalize(eye+uSun);
  float spec=pow(sat(dot(h,n)),43.)*(.39+ca*2.);
  float satin=pow(sat(dot(h,n)),8.)*.095;
  if(part>1.5 && part<2.5)key*=.57;
  if(part>2.5 && part<3.5)key*=.74;
  vec3 col=paint*(ambient+key)+vec3(.55,.78,.87)*(satin+spec);
  col+=rim*vec3(.32,.68,.77)*(.31+up*.48);
  col+=vec3(.09,.24,.286)*ca*(.12+lit);
  if(uNight>.001){
    float plankton=texture2D(uLume,toField(p.xz)).r;
    vec3 night=col*vec3(.21,.49,.79);
    night+=vec3(.063,.59,.79)*rim*(.52+plankton*.64);
    night+=vec3(.014,.34,.54)*ca*lit*(.5+plankton);
    col=mix(col,night,uNight);
  }
  gl_FragColor=vec4(col,.23);
}
