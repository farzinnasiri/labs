    // Body markings stay in undeformed coordinates as the spine flexes.
    float species=vSpecies.x;
    float part=vInfo.x;
    float x=vLocal.x;
    float y=vLocal.y;
    float radius=abs(vLocal.z);
    occlusion=.96;
    if(part<.5){
      vec3 black=vec3(.045,.042,.076);
      vec3 cream=vec3(1.,.992,.89);
      if(species<.5){
        float band=min(min(
          abs(x-.222-.47*y*y-.018*sin(y*15.))-.042,
          abs(x+.048+.019*sin(y*26.)-.094*smoothstep(-.02,.08,y))-.046),
          abs(x+.26)-.023);
        float aa=max(.003,fwidth(band)*.61);
        paint=mix(vec3(1.19,.309,.071),vec3(1.17,.54,.096),sat(.22-y*3.+x*.43));
        paint=mix(paint,black,1.-smoothstep(.013-aa,.013+aa,band));
        paint=mix(paint,cream,1.-smoothstep(-aa,aa,band));
        paint*=1.-.82*(1.-smoothstep(.003,.009,abs(y+.014-.12*(x-.43))))*smoothstep(.375,.42,x);
        float gill=abs(x-.257-1.6*y*y);
        paint*=1.-.21*(1.-smoothstep(.002,.009,gill))*(1.-smoothstep(-.091,-.012,y));
        paint*=mix(vec3(1.,.67,.49),vec3(1.),(1.-smoothstep(-.13,.11,y))*.67+.33);
      }else if(species<1.5){
        float u=x-.21*y-.53*y*y;
        float band=min(abs(u-.251)-.046,abs(u-.004)-.066);
        paint=mix(vec3(1.08,.81,.123),cream,smoothstep(-.129,-.097,u));
        paint=mix(paint,black,1.-smoothstep(-.009,.009,band));
        paint=mix(paint,vec3(1.,.79,.16),smoothstep(.37,.431,x));
      }else if(species<2.5){
        paint=mix(vec3(1.09,.29,.125),vec3(1.28,.88,.17),.52+.4*sin(vSpecies.y)+y*2.);
        paint+=vec3(.16,.18,.43)*smoothstep(.04,.107,y);
      }else{
        paint=mix(vec3(.64,.95,.97),vec3(.035,.31,.52),smoothstep(-.02,.05,y));
        paint+=vec3(.21,.51,.5)*(1.-smoothstep(.012,.036,abs(y-.005)));
      }
      float scales=noise(vLocal.xy*vec2(54.,60.));
      float iridescence=sin((x+y*.52)*292.)*sin((y-x*.33)*226.);
      paint*=vSpecies.z*(.948+.104*scales);
      paint+=vec3(.11,.145,.16)*max(iridescence,0.)*(1.-smoothstep(-.03,.06,x-.2))*sat(.65+n.y);
    }else if(part<1.5){
      float ribs=.80+.19*sin(vInfo.y*68.);
      paint*=ribs;
      float thin=smoothstep(.08,.98,vInfo.z);
      paint=mix(paint,vec3(.11,.41,.49),thin*(.36+.19*sat(dot(eye,n))));
    }
    if(part<1.5){
      spec=.39;
      rough=54.;
      glow=.097;
      translucency=part>.5?.34:.145;
    }else{
      spec=.76;
      rough=21.;
      glow=part>2.5?1.:.09;
    }
