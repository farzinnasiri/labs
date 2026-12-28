varying vec3 vPoint;
varying float vBreaker;
void main(){
  vec2 p=position.xy*(2.*edge);
  vec4 f=water(p);
  float calm=smoothstep(.15,.55,uEnergy);
  float rim=smoothstep(.0,.112,edge-max(abs(p.x),abs(p.y)));
  float activeWave=calm*rim*smoothstep(.024,.55,f.a);
  float crest=smoothstep(.54,.77,f.r);
  // Press the rising side of a breaking wave toward its crest. The steep
  // face can fold back over itself and the depth test selects the nearer lip.
  vec2 slope=f.gb;
  float sharp=activeWave*(.29+crest*.71);
  float amount=sharp*(.048+.025*cos(45.*p.x+33.*p.y+uTime*4.));
  vec2 q=p-amount*slope/(.53+length(slope));
  float ruffle=noise4(p*38.+vec2(1.7,-1.7)*uTime).r-.5;
  float y=min(.957,f.x+sharp*(.026+.036*ruffle));
  vPoint=vec3(q.x,y,q.y);
  vBreaker=sharp;
  gl_Position=projectionMatrix*viewMatrix*vec4(vPoint,1.);
}
