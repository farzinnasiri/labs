layout(location = 0) in vec3 aVertex;
out vec3 vSurface;
out vec2 vSkin;
out vec2 vRelaxed;
out vec4 vMargin;

void main() {
  float x = aVertex.x, t = aVertex.y, side = aVertex.z;
  bool upper = side < 0.;
  vec4 band = section(x);
  vec2 e = edges(x, band);
  float rest = upper ? band.x : band.y;
  float now = upper ? e.x : e.y;
  float outer = upper ? 0. : ATLAS.y;
  float extent = abs(now-outer);
  float d = t * extent;
  float y = now + side*d;
  float z = shellDepth(vec2(x, y));
  float mobile = smoothstep(0., 200., band.y - band.x);

  // The margin rolls with the globe. Further from the edge the surface
  // is attached to the socket, with a depression at the palpebral crease.
  float strain = now-rest;
  float anchor = smoothstep(0., upper ? 308. : 192., d);
  float peel = smoothstep(16.,116.,abs(strain));
  float uvY = y - strain * (1.-mix(anchor, t, peel));
  if (upper) {
    float turn = smoothstep(.015,.26,uGaze.w);
    uvY -= 43.*turn*smoothstep(0.,110.,d)*(1.-smoothstep(114.,239.,d))*mobile;
  }
  // Roll the lower rim past the material's fixed catchlight so its only
  // reflection comes from the live meniscus, even at full magnification.
  if (!upper) {
    uvY = mix(y,uvY,nasalPull(x));
    float margin = smoothstep(386.,444.,x)*(1.-smoothstep(712.,876.,x));
    uvY += 4.7*margin*(1.-smoothstep(0.,22.,d));
  }
  float foldLine = band.w + .23*(band.z-band.x)*uGaze.w;
  float seam = exp(-sq((y-foldLine)/18.));
  float roll = exp(-sq((d-34.)/48.));
  float depth = mix(z + 9. + 21.*roll - (upper ? 20.*seam : 0.),
                    290. + 108.*mobile, smoothstep(24., 265., d));
  vSurface = vec3(x, y, depth);
  vSkin = vec2(x, uvY) / ATLAS;
  float travel = band.z - now;
  float relaxed = y + (travel - 5.*mobile) * (1. - smoothstep(0., 310. + uGaze.w*96., d));
  float glide = 7.5*sin(3.14159*uGaze.w)*mobile*(1.-smoothstep(0.,280.,d));
  vRelaxed = (upper ? vec2(x+glide,relaxed) : vec2(x,band.y+5.5)) / ATLAS;
  vMargin = vec4(side,d,marginMotion(x,mobile,upper),e.y-e.x);
  gl_Position = project(vSurface);
}
