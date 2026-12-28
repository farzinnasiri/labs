uniform sampler2D uSharp;

void main() {
  // The scene's unused alpha carries tissue membership and movement.
  // [0,.24] globe to upper lash line, [.25,.5] lower lid to fixed skin,
  // [.5,1] fixed skin to upper lid. The eyelid sweeps past a moving iris.
  vec2 uv = gl_FragCoord.xy/uSize;
  vec4 src = texture(uSharp,uv);
  // A filtered sample is correct for colour, but mixing two different
  // material IDs can turn the moving lash line into a pixel of still skin.
  ivec2 size = textureSize(uSharp,0);
  float mask = src.a;
  if (any(notEqual(size,ivec2(uSize)))) {
    mask = texelFetch(uSharp,ivec2(uv*vec2(size)),0).a;
  }
  vec2 velocity;
  if (mask < .244) {
    velocity = mix(uShutter.xy, vec2(-.112,1.)*uShutter.z, mask/.24);
  } else if (mask < .5) {
    velocity = vec2(0., uShutter.w*(.5-mask)*4.);
  } else {
    velocity = vec2(-.112,1.)*uShutter.z*(mask-.5)*2.;
  }
  vec2 shift = velocity * vec2(1.,-1.) / uView.zw;
  float span = length(shift*uSize);
  if (span < .72) {
    fragColor = vec4(src.rgb,1.);
    return;
  }
  shift *= min(1.,53./span);
  float jitter = texelFetch(uGrain,ivec2(gl_FragCoord.xy)&255,0).a-.5;
  // Short displacements only need two linearly filtered taps either
  // side of the centre. Reserve the full kernel for lids and saccades.
  if (span < 6.4) {
    vec2 d = .19 * shift;
    vec3 pair = texture(uSharp,uv+d).rgb + texture(uSharp,uv-d).rgb;
    pair += texture(uSharp,uv+2.*d).rgb + texture(uSharp,uv-2.*d).rgb;
    fragColor = vec4((src.rgb + pair)*.2,1.);
    return;
  }
  vec3 sum = src.rgb;
  for (int i=1;i<=5;i++) {
    vec2 stepUV = shift * ((float(i)+jitter*.88)/11.);
    sum += texture(uSharp,uv+stepUV).rgb + texture(uSharp,uv-stepUV).rgb;
  }
  fragColor = vec4(sum/11.,1.);
}
