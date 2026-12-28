#version 300 es
precision highp float;
out vec4 outColor;
uniform vec2 bone[10];
uniform vec3 ink;
uniform vec3 box;
uniform vec2 locationUV;
uniform float opacity;
uniform sampler2D land;

// A pixel-wide feather on a distant silhouette needs analytic coverage.
// Each projected bone is a tapered segment in device-pixel units.
float plumage(int a, int b, float w0, float w1) {
  vec2 delta = bone[b]-bone[a], q = gl_FragCoord.xy-bone[a];
  float t = clamp(dot(q,delta)/max(.0001,dot(delta,delta)),0.,1.);
  return length(q-delta*t)-mix(w0,w1,t)*box.z;
}
float wing(int i) {
  return min(plumage(0,i,.052,.098),min(plumage(i,i+1,.098,.064),plumage(i+1,i+2,.067,.006)));
}
void main() {
  float body = min(plumage(0,1,.082,.043),plumage(1,2,.044,.008));
  body = min(body,plumage(0,3,.073,.035));
  float dist = min(body,min(wing(4),wing(7)));
  float mask = 1.-smoothstep(-.58,.58,dist);
  vec2 offset = (gl_FragCoord.xy-box.xy)*vec2(.31831,-.84883)/box.z;
  float wall = textureLod(land,locationUV + offset*.001,0.).a;
  outColor = vec4(ink, mask*opacity*(1.-wall));
}
