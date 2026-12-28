#version 300 es
precision highp float;
uniform sampler2D grain;
uniform vec2 resolution;
uniform vec2 center;
uniform vec2 pan;
uniform float time;
uniform float pulse;
uniform vec2 lightColor;
in vec2 uv;
out vec4 color;

float cloud(vec2 p) { return texture(grain,p/256.).x; }
float falloff(vec2 p) { return exp(-dot(p,p)); }

void main(){
  vec2 p=(uv-.5-.5*center)*resolution/min(resolution.x,resolution.y);
  vec2 a=p+pan*.035;
  vec2 slant=mat2(.81,.59,-.59,.81)*a;
  vec2 drift=vec2(.007,-.011)*time;
  float n=cloud(a*4.8+drift)*.5+cloud(a*13.-drift)*.31+cloud(a*32.+drift)*.13+cloud(a*63.)*.06;
  float column=cloud(slant*vec2(13.,2.8)+drift)*.58+cloud(slant*vec2(27.,4.7))*.42;
  float haze=.61+.69*n+.28*column;
  float cool=falloff((a-vec2(-.18,.18))*vec2(2.15,2.4));
  float lamp=falloff((a-vec2(-.59,.52))*vec2(2.96,3.8));
  float deep=falloff((a-vec2(.54,-.22))*vec2(2.27,3.4));
  float lilac=falloff((a-vec2(.65,.39))*vec2(3.9,3.7));
  float warmth=falloff((a-vec2(-.68,-.08))*vec2(4.5,4.2));
  float cradle=falloff(p*3.1);
  vec3 c=vec3(.006,.016,.034);
  vec3 silk=mix(vec3(.116,.279,.34),vec3(.42,.214,.104),lightColor.x);
  silk=mix(silk,vec3(.236,.176,.369),lightColor.y);
  vec3 halo=mix(vec3(.019,.109,.163),vec3(.085,.069,.119),lightColor.x);
  halo=mix(halo,vec3(.049,.076,.175),lightColor.y);
  c+=haze*(halo*cool+silk*lamp
    +vec3(.028,.108,.174)*deep+vec3(.071,.061,.126)*lilac);
  c+=mix(vec3(.11,.073,.054),vec3(.2,.076,.058),lightColor.x)*warmth*(.23+column*n);
  c+=vec3(.02,.043,.063)*n*n;
  c+=vec3(.023,.078,.099)*falloff((slant-vec2(-.18,.61))*vec2(3.7,1.42))*column;
  c+=pulse*cradle*vec3(.032,.118,.165);
  c*=1.-.39*smoothstep(.33,1.09,length(p));
  c*=1.-.41*smoothstep(.64,1.,1.-uv.y);
  color=vec4(c,1.);
}
