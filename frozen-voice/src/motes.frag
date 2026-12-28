#version 300 es
precision highp float;
in vec4 tint;
in vec2 offAxis;
out vec4 color;
void main(){
  vec2 p=(gl_PointCoord-.5)*2.;
  float r=length(p);
  float soft=smoothstep(8.,56.,tint.w);
  // Away from the optical axis the far edge of the aperture is occluded.
  // Bright out-of-focus points become faint, tapered discs.
  float tilt=dot(p,offAxis);
  float lens=max(r,length(p+offAxis*.29));
  float bokeh=(1.-smoothstep(.62,1.,lens))*(.48+.38*smoothstep(.33,.9,r));
  float haze=exp(-4.3*r*r);
  float light=mix(haze,mix(bokeh,haze,smoothstep(-.86,.52,tint.z)),soft);
  vec3 hue=mix(vec3(.32,.68,.94),vec3(.92,.98,1.),tint.y);
  hue=mix(hue,vec3(1.,.72,.45),smoothstep(.86,.99,tint.y));
  hue=mix(hue,vec3(.47,.99,.96),1.-smoothstep(.0,.13,tint.y));
  hue+=vec3(.11,.04,-.03)*tilt*soft;
  color=vec4(hue*light*tint.x,1.);
}
