// A small sloop crosses the inlet. Evaluate the same rig above and below the
// waterline so the individual sails, lantern and mast have a moving reflection.
const float sloopScale=.0201;
vec2 boatOrigin() {
  float course=fract(.4176+.00352*time);
  return vec2(2.84*(course-.5),.777-.009*sin(6.283*course)+.00064*sin(time*2.35));
}
float fillShape(float d,float px) {return 1.-smoothstep(-.55*px,.55*px,d);}
vec4 rig(vec2 q,float px,Sunlight L,float beam){
  float heel=.109+.023*sin(time*1.632)+.017*sin(time*2.714);
  float night=1.-smoothstep(-.136,.069,L.e);
  float sailDay=.479+.176*L.day+.132*L.dawn;
  float backlight=exp(-abs(L.p.x-boatOrigin().x)*2.);
  float x=q.x+q.y*heel;
  float y=q.y;
  // Draft in the mainsail, leech curving gently toward the head.
  float t=sat((y-.309)/1.522);
  float luff=.037-.866*(1.-t)-.136*sin(t*pi);
  float mainsail=fillShape(max(max(luff-x,x-.046),max(.344-.077*x-y,y-1.831)),px);
  float u=sat((y-.28)/1.149);
  float jib=fillShape(max(max(.248-.088*u+.053*sin(u*pi)-x,x-(.147+.722*(1.-u)-.028*sin(u*pi))),max(.388-.098*x-y,y-1.432)),px);
  float cloth=max(mainsail,jib);
  float line=max(abs(x-.095)-.021,max(-y,y-1.958));
  float stay=max(abs(x-1.036+.57*(y-.139))-.011,max(.14-y,y-1.699));
  float boom=max(abs(y-.319+.079*x)-.02,max(-.921-x,x-.113));
  float spar=fillShape(min(min(line,stay),boom),px);
  float rail=.149+.114*x*x+.039*x;
  float planks=max(max(-.735-.767*y-x,x-.71-y*1.24),max(y-rail,-.011-y));
  float hull=fillShape(planks,px);
  float cabin=fillShape(max(abs(x+.064)-.321,max(.108-y,y-.248)),px);
  float foot=max(hull,cabin);
  float flag=fillShape(max(max(x-.093,-.263-x),abs(y-1.898+.03*sin(x*14.+time*3.))-.061*(x+.273)/.34),px);
  float panel=.706+.224*cos((x+.111)*5.48-.64*t)+.047*sin(31.*t);
  float seam=smoothstep(.86,1.,fract(y*5.31));
  vec3 canvas=mix(vec3(.021,.036,.069),mix(vec3(.287,.202,.143),vec3(.756,.694,.567),L.day),L.dawn);
  canvas*=sailDay*(panel-.213*seam)*mix(1.,.626,jib);
  // The same projected beam lights the canvas and the lake below it.
  canvas*=mix(vec3(1.),vec3(.373,.521,.703),sat(L.direct-beam));
  canvas+=L.color*beam*backlight*(.218-.161*L.day)*(.56+.44*panel);
  vec3 deck=mix(vec3(.011,.014,.02),vec3(.063,.036,.019),L.dawn);
  vec3 c=mix(deck,canvas,cloth);
  c=mix(c,deck*.59,spar);
  c=mix(c,mix(deck*.5,canvas*.721,cabin*.621),foot);
  c+=canvas*fillShape(abs(y-rail+.043)-.021,px)*hull;
  c=mix(c,vec3(.374,.023,.009)*(.039+L.dawn),flag);
  float alpha=max(max(cloth,spar),max(foot,flag));
  float lamp=length(q-vec2(-.52,.234));
  float light=night*(exp(-lamp*12.)*.498+exp(-sq(lamp/.041))*3.8);
  c+=vec3(1.,.328,.046)*light;
  return vec4(c,max(alpha,night*exp(-lamp*6.)));
}
vec3 vessel(vec3 c,vec2 p,vec2 shift,Sunlight L,float beam) {
  vec2 relative=metric(p-boatOrigin())/sloopScale*vec2(1.,-1.);
  if(relative.y>2.1||relative.y< -4.5||relative.x>2.41||relative.x< -6.) return c;
  float pixel=view.y/(size.y*sloopScale);
  float trail=smoothstep(.31,1.08,-relative.x)*(1.-smoothstep(.85,5.91,-relative.x));
  float ripple=abs(relative.y)+.079*(relative.x-.32);
  float wake=exp(-sq((ripple+.026*sin(relative.x*2.+time*1.1)+shift.y*.64)/.062))*trail;
  c+=mix(vec3(.014,.019,.027),vec3(.073,.086,.091),L.dawn)*wake*.57;
  if(abs(relative.x)<2.13){
    vec2 h=metric(shift)/sloopScale;
    vec2 reflected=vec2(relative.x+h.x*.721,-relative.y-h.y*.668);
    vec4 mirrorBoat=rig(reflected,pixel*1.41,L,beam);
    float falloff=smoothstep(-3.9,-1.11,relative.y);
    c=mix(c,mirrorBoat.rgb*vec3(.541,.594,.638),mirrorBoat.a*falloff*.857*(1.-smoothstep(-.09,.0,relative.y)));
    if(relative.y>-.11&&abs(relative.x)<1.29){
      vec4 boat=rig(relative,pixel,L,beam);
      c=mix(c,boat.rgb,boat.a);
    }
  }
  return c;
}
