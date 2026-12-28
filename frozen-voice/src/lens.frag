#version 300 es
precision highp float;
uniform sampler2D image;
uniform sampler2D background;
uniform sampler2D grain;
uniform float grainAmount;
uniform vec4 crop;
uniform vec2 center;
uniform vec2 radius;
uniform vec3 plane;
uniform float aperture;
uniform float focus;
in vec2 uv;
out vec4 color;

vec3 expose(vec3 c) {
  // Soft shoulder keeps the shape of the brightest ridges as they turn.
  vec3 shoulder=max(c-.56,vec3(0.));
  return min(c,vec3(.56))+.42*(1.-exp(-shoulder*2.14));
}

void main(){
  vec2 p=(uv*2.-1.-center)/radius;
  float edge=length(p);
  vec3 back=texture(background,uv).rgb;
  float noise=(texelFetch(grain,ivec2(gl_FragCoord.xy)&255,0).y-.5)*.011*grainAmount;
  back+=noise;
  if(edge>1.23){color=vec4(back,1.);return;}
  vec2 tex=(uv-.5)*crop.xy+vec2(.5)+crop.zw;
  vec4 fogSample=textureLod(image,tex,5.7);
  if(fogSample.a<.0005){color=vec4(back,1.);return;}
  float linearZ=-dot(plane.xy,p)/max(.21,plane.z);
  float z=linearZ/max(.5,1.+linearZ*.14);
  float blur=max(0.,abs(z-focus)-.025);
  float coc=min(38.,(blur*34.+smoothstep(.62,1.12,edge)*.69)*aperture);
  vec2 pixel=1./vec2(textureSize(image,0));
  float lod=log2(max(1.,coc*.61));
  vec2 d=pixel*(.46+coc*.65);
  vec4 light=textureLod(image,tex,lod)*2.;
  vec2 a=vec2(.9962,.0872);
  for(int i=0;i<6;i++) {
    light+=textureLod(image,tex+a*d,lod);
    a=mat2(.5,.8660254,-.8660254,.5)*a;
  }
  light*=.125;
  vec2 chroma=p*pixel*aperture*.61;
  vec4 red=textureLod(image,tex+chroma,lod+.4);
  vec4 blue=textureLod(image,tex-chroma,lod+.4);
  light.rb=mix(light.rb,vec2(red.r,blue.b),.47);
  vec3 radiance=light.rgb*2.61;
  vec3 ice=expose(radiance/max(.035,light.a))*light.a;
  vec3 flare=textureLod(image,tex,3.8).rgb*2.4;
  vec3 fog=fogSample.rgb*2.4;
  vec3 haze=(.052*flare*flare+.059*fog)*vec3(.87,.94,1.)*(1.-.87*ice);
  color=vec4(ice+haze*(1.-smoothstep(1.05,1.23,edge))+back*(1.-light.a),1.);
}
