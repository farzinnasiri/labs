uniform vec4 uTaps[4];
varying vec3 vPoint;
varying float vBreaker;
#ifdef SHEET
attribute vec4 aBirth;
attribute vec4 aKick;
varying vec3 vFilm;
#endif
void main(){
#ifdef SHEET
  float t=uTime-aBirth.w;
  float span=position.x*2.;
  float lip=position.y+.5;
  float age=t/.39;
  vec2 velocity=aKick.xy;
  vec2 side=normalize(vec2(-velocity.y,velocity.x)+vec2(.0001));
  float rib=sin(14.*span+aBirth.w*17.)+.36*sin(32.*span+4.);
  vec2 up=vec2(uFrame[0].y,uFrame[2].y);
  vec2 xz=aBirth.xz+side*span*aKick.w*(.39+.22*age);
  float flight=t*(.19+.81*lip);
  vec2 turn=velocity*(.4+1.24*lip)*flight-3.05*up*flight*flight;
  xz=clamp(xz+turn,vec2(-.953),vec2(.953));
  float launch=aKick.z*(1.-.49*span*span+.13*rib);
  float y=aBirth.y+launch*flight-3.05*uFrame[1].y*flight*flight;
  float footing=sea(xz);
  float curl=uSplashes*.054*sin(3.14*lip)*sin(age*3.14);
  float rise=uSplashes*min(.16,y-footing)*smoothstep(.0,.79,lip);
  y=footing-.007+(rise+curl)*(1.-smoothstep(.53,1.,age));
  vPoint=vec3(xz.x,min(.95,y),xz.y);
  vBreaker=1.;
  vFilm=vec3(span,lip,age);
  gl_Position=projectionMatrix*viewMatrix*vec4(vPoint,1.);
  if(t<0.||age>1.)gl_Position=vec4(-5.,-5.,0.,1.);
#else
  vec2 p=position.xy*(2.*edge);
  vec4 f=water(p);
  float calm=smoothstep(.15,.55,uEnergy);
  float rim=smoothstep(.0,.112,edge-max(abs(p.x),abs(p.y)));
  float activeWave=calm*rim*smoothstep(.014,.42,f.a);
  float crest=smoothstep(.54,.77,f.r);
  // Press the rising side of a breaking wave toward its crest. The steep
  // face can fold back over itself and the depth test selects the nearer lip.
  vec2 slope=f.gb;
  float sharp=activeWave*(.29+crest*.71);
  float amount=sharp*(.064+.017*cos(27.*p.x+24.*p.y+uTime*4.));
  vec2 q=p-amount*slope/(.53+length(slope));
  vec2 textureFlow=p*vec2(21.,29.)+vec2(1.7,-1.7)*uTime;
  vec2 rough=noise4(textureFlow).rg-.5;
  float ruffle=rough.r+.42*(noise4(textureFlow*2.7).g-.5);
  q+=.013*rough*sharp;
  // A tap displaces a little water. The cavity collapsing sends up a
  // short rebound jet that is too narrow for the main wave grid.
  float jet=0.;
  for(int i=0;i<4;i++){
    float age=uTaps[i].w;
    if(age>.35)continue;
    float r=length(p-uTaps[i].xz);
    float pinch=exp(-sq((age-.113)/.052));
    jet+=.083*pinch*exp(-sq(r/.039))*smoothstep(.0,.11,rim);
  }
  float climb=.012*exp(-max(0.,edge-max(abs(q.x),abs(q.y)))*91.);
  float y=min(.957,f.x+climb+sharp*(.031+.072*ruffle)+jet);
  vPoint=vec3(q.x,y,q.y);
  vBreaker=sharp;
  gl_Position=projectionMatrix*viewMatrix*vec4(vPoint,1.);
#endif
}
