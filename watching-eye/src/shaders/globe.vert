layout(location = 0) in vec2 aVertex;
out vec2 vPoint;
out vec4 vEdges;
out float vCrest;
out vec2 vWater;
out float vSlip;

void main() {
  float x = aVertex.x;
  vec4 band = section(x);
  vec2 e = edges(x,band);
  vPoint = vec2(x, mix(e.x-.82,e.y+.82,aVertex.y));
  vEdges = vec4(e,band.y,band.x);
  vSlip = marginMotion(x,smoothstep(0.,200.,band.y-band.x),true);
  float splash = .8*sin(x*.039 - 12.*uLid.w)*exp(-uLid.w*2.5);
  float nasal = exp(-sq((x - 524. + 13.*sin(uMotion.x*.93))/136.));
  float pool = (3.4 + 8.3*nasal)*uMotion.w;
  float width = mix(44.,77.,smoothstep(-52.,78.,x-uTear.x));
  float rise = uTear.y*exp(-sq((x-uTear.x)/width));
  float front = uTear.w*exp(-sq((x-uTear.z)/51.));
  vCrest = 2.9 + pool + splash + .56*sin(x*.027) + 7.7*rise + front*(3.2+3.46*uTear.y);
  vWater = vec2(rise,front);
  gl_Position = project(vec3(vPoint,200.));
}
