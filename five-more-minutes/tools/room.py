# The bedroom, path traced. One unit is 100 mm, the phone sits at the origin and the window wall is at +Y.
# blender -b --python tools/room.py -- <work dir> <props dir> <day|dusk|night> <any of plate,bare,pano,geo,look> [scale] [samples]
import bpy, numpy as np, json, sys, math, os
from mathutils import Matrix, Vector, Euler
A=sys.argv[sys.argv.index('--')+1:];OUT,PH,TOD,WHAT=A[:4];SCALE=float(A[4]) if len(A)>4 else 1;SPP=int(A[5]) if len(A)>5 else 160
bpy.ops.wm.read_factory_settings(use_empty=True);S=bpy.context.scene;C=S.collection
NIGHT,DUSK=TOD=='night',TOD=='dusk'
def mat(n,col=(.8,.8,.8),rough=.5,tex=None,scale=1,nor=None,rgh=None,emit=None,es=1,trans=0,spec=.5,coat=0,hue=None,obj=False):
    m=bpy.data.materials.new(n);m.use_nodes=True;t=m.node_tree;b=t.nodes['Principled BSDF'];b.inputs['Base Color'].default_value=(*col,1);b.inputs['Roughness'].default_value=rough;b.inputs['Specular IOR Level'].default_value=spec;b.inputs['Coat Weight'].default_value=coat
    def im(p,nc):
        i=t.nodes.new('ShaderNodeTexImage');i.image=bpy.data.images.load(p,check_existing=True)
        if nc:i.image.colorspace_settings.name='Non-Color'
        u=t.nodes.new('ShaderNodeTexCoord');k=t.nodes.new('ShaderNodeMapping');k.inputs['Scale'].default_value=(scale,)*3 if not isinstance(scale,tuple) else scale
        t.links.new(u.outputs['Object' if obj else 'UV'],k.inputs[0]);t.links.new(k.outputs[0],i.inputs[0]);return i
    if tex:
        i=im(tex,False);o=i.outputs[0]
        h=t.nodes.new('ShaderNodeMix');h.data_type='RGBA';h.blend_type='MULTIPLY';h.inputs[0].default_value=1;t.links.new(o,h.inputs[6]);h.inputs[7].default_value=(*(hue or (1,1,1)),1);t.links.new(h.outputs[2],b.inputs['Base Color'])
    if nor:
        i=im(nor,True);nm=t.nodes.new('ShaderNodeNormalMap');nm.inputs[0].default_value=.6;t.links.new(i.outputs[0],nm.inputs[1]);t.links.new(nm.outputs[0],b.inputs['Normal'])
    if rgh:i=im(rgh,True);t.links.new(i.outputs[0],b.inputs['Roughness'])
    if emit:b.inputs['Emission Color'].default_value=(*emit,1);b.inputs['Emission Strength'].default_value=es
    if trans:
        tr=t.nodes.new('ShaderNodeBsdfTranslucent');tr.inputs[0].default_value=(*col,1);tp=t.nodes.new('ShaderNodeBsdfTransparent');mx=t.nodes.new('ShaderNodeMixShader');mx.inputs[0].default_value=trans;mx2=t.nodes.new('ShaderNodeMixShader');mx2.inputs[0].default_value=.22
        t.links.new(b.outputs[0],mx.inputs[1]);t.links.new(tr.outputs[0],mx.inputs[2]);t.links.new(mx.outputs[0],mx2.inputs[1]);t.links.new(tp.outputs[0],mx2.inputs[2]);t.links.new(mx2.outputs[0],t.nodes['Material Output'].inputs[0])
    return m
def add(n,V,F,m,uv=None,smooth=False):
    me=bpy.data.meshes.new(n);me.from_pydata([tuple(v) for v in V],[],[tuple(f) for f in F]);o=bpy.data.objects.new(n,me);C.objects.link(o)
    if m:me.materials.append(m)
    if uv is not None:
        l=me.uv_layers.new()
        for p in me.polygons:
            for li,vi in zip(p.loop_indices,p.vertices):l.data[li].uv=uv(Vector(V[vi]),p.normal)
    if smooth:me.polygons.foreach_set('use_smooth',[True]*len(me.polygons))
    return o
def box(n,c,s,m,bev=.02,rot=0,uvs=.1,uv=None):
    V=[Vector((x*s[0]/2,y*s[1]/2,z*s[2]/2)) for x in(-1,1) for y in(-1,1) for z in(-1,1)];F=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
    f=uv or (lambda v,N:((v.x if abs(N.x)<.5 else v.y)*uvs,(v.y if abs(N.z)>.5 else v.z)*uvs))
    o=add(n,V,F,m,f);o.location=c;o.rotation_euler=(0,0,rot)
    if bev:b=o.modifiers.new('b','BEVEL');b.width=bev;b.segments=3;b.limit_method='NONE'
    return o
T=lambda n,k:f'{PH}/t/{n}_{k}.jpg'
wood=mat('desk',tex=T('oak_veneer_01','Diffuse'),nor=T('oak_veneer_01','nor_gl'),rgh=T('oak_veneer_01','Rough'),scale=(1,1,1),hue=(.92,.70,.48),coat=.12)
wood.node_tree.nodes['Principled BSDF'].inputs['Coat Roughness'].default_value=.3 if TOD=='night' else .03   # or the varnish shows the lamp as a hard white disc
white=mat('white',(.78,.77,.73),.38);wall=mat('wall',tex=T('white_plaster_02','Diffuse'),nor=T('white_plaster_02','nor_gl'),hue=(.50,.66,.80),rough=.9)
voile=mat('voile',(.93,.90,.84),.95,trans=.62);floor=mat('floor',tex=T('wood_table_001','Diffuse'),rough=.5,hue=(.7,.6,.5),scale=1);ceil=mat('ceil',(.82,.82,.80),.95)
P=OUT+'/paper.png'
def paper(r):return lambda v,N:None
# desk, walls, floor
box('desk',(1.5,1.35,-.15),(16,7.9,.3),wood,.04,uv=lambda v,N:(v.x/11,v.y/11) if abs(N.z)>.5 else (v.x/11,v.z/11))
box('floor',(0,-10,-7.5),(38,34,.2),floor,0,uvs=.07);box('ceil',(0,-10,17),(38,34,.2),ceil,0)
WX0,WX1,WZ0,WZ1=-1.5,7.5,.75,12.5;WY=5.6
for n,x0,x1,z0,z1 in(('wl',-18,WX0,-8,17),('wr',WX1,18,-8,17),('wb',WX0,WX1,-8,WZ0),('wt',WX0,WX1,WZ1,17)):box(n,((x0+x1)/2,WY+.6,(z0+z1)/2),(x1-x0,1.2,z1-z0),wall,0,uvs=.09)
box('wL',(-18,-10,5),(.2,34,26),wall,0,uvs=.09);box('wR',(18,-10,5),(.2,34,26),wall,0,uvs=.09);box('wB',(0,-26,5),(38,.2,26),wall,0,uvs=.09)
# window
cx=(WX0+WX1)/2;w=WX1-WX0
box('sill',(cx,WY-.05,WZ0),(w+.8,1.2,.18),white,.05)
for x in(WX0+.2,cx,WX1-.2):box('fv',(x,WY+.35,(WZ0+WZ1)/2),(.42 if x!=cx else .5,.3,WZ1-WZ0),white,.05)
for z in(WZ0+.25,WZ0+4.9,WZ1-.2):box('fh',(cx,WY+.35,z),(w,.3,.42),white,.05)
def curtain(x0,x1,ph,y=WY-.45):
    nx,nz=150,26;V=[];F=[]
    for j in range(nz+1):
        for i in range(nx+1):
            u=i/nx;v=j/nz;a=.20+.05*math.sin(5*u+ph);fold=a*math.sin(u*(x1-x0)*6.2+ph+.5*math.sin(v*2.1+u*9))+.05*math.sin(u*41+ph)
            V.append((x0+(x1-x0)*u+.10*math.sin(v*5+u*7+ph),y+fold*(.75+.4*(1-v)),WZ0-.9+(WZ1+1.3-WZ0)*v))
    for j in range(nz):
        for i in range(nx):a=j*(nx+1)+i;F.append((a,a+1,a+nx+2,a+nx+1))
    return add('curtain',V,F,voile,None,True)
curtain(-2.9,.55,0);curtain(5.9,8.7,2.)
# what the phone leans on: an old exercise book on a paperback, both turned like the phone
YAW=math.radians(-9);RZ=Matrix.Rotation(YAW,4,'Z')
cover=mat('cover',tex=P,rough=.42,coat=.1);pages=mat('pages',(.80,.74,.60),.9);blue=mat('bookb',(.05,.16,.30),.45)
def book(n,y0,w,d,z0,h,m,dx=0,rot=0,cov=False):
    c=RZ@Vector((dx,y0+d/2,0));r=YAW+rot
    o=box(n+'p',(c.x,c.y,z0+h/2),(w-.06,d-.06,h-.03),pages,.01,r)
    for z in(z0+.012,z0+h-.012):box(n+'c',(c.x,c.y,z),(w,d,.024),m,.008,r,uv=(lambda v,N:((v.y/d+.5)*.5*0+(v.x/w+.5)*.5,(v.y/d+.5))) if cov else None)
    s=RZ@Vector((0,0,0))
book('paperback',.42,1.9,1.5,0,.165,blue,-.10,.03);book('exercise',.315,2.05,2.5,.165,.072,cover,.05,0,True)
# props
def load(id,scale,loc,rot=0,only=None,tilt=(0,0)):
    b=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=f'{PH}/m/{id}/{id}.gltf');new=[o for o in bpy.data.objects if o not in b]
    e=bpy.data.objects.new(id,None);C.objects.link(e)
    for o in new:
        if only and o.type=='MESH' and not any(k in o.name for k in only):bpy.data.objects.remove(o);continue
        if o.parent is None:o.parent=e
    e.scale=(scale*10,)*3;e.location=loc;e.rotation_euler=(tilt[0],tilt[1],rot);bpy.context.view_layer.update();return [o for o in new if o.name in bpy.data.objects and o.type=='MESH'] if not only else e
def bounds(ob):
    q=np.array([list(o.matrix_world@Vector(c)) for o in ob for c in o.bound_box]);return q.min(0),q.max(0)
def settle(ob,z=0):
    lo,hi=bounds(ob);e=ob[0]
    while e.parent:e=e.parent
    e.location.z+=z-lo[2];bpy.context.view_layer.update();return lo,hi
tv=load('television_02',1,(0,0,0));lo,hi=bounds(tv);k=3.1/(hi[0]-lo[0]);e=tv[0]
while e.parent:e=e.parent
e.scale=(10*k,)*3;e.rotation_euler=(0,0,math.radians(20));e.location=(-2.55,4.15,0);bpy.context.view_layer.update();settle(tv)
duck=load('rubber_duck_toy',1,(0,0,0));lo,hi=bounds(duck);e=duck[0]
while e.parent:e=e.parent
e.scale=(10*.62/(hi[2]-lo[2]),)*3;e.rotation_euler=(0,0,math.radians(28));e.location=(-1.75,1.9,0);bpy.context.view_layer.update();settle(duck)
def put(o,c,rot,z=0):                                 # lay one object down by its middle
    bpy.context.view_layer.update();m=o.matrix_world.copy();o.parent=None;o.matrix_world=m;lo,hi=bounds([o]);mid=Vector((lo+hi)/2);o.matrix_world=Matrix.Translation(c)@Euler(rot).to_matrix().to_4x4()@Matrix.Translation(-mid)@m;bpy.context.view_layer.update();lo,hi=bounds([o]);o.location.z+=z-lo[2] if z is not None else 0;bpy.context.view_layer.update()
walk=load('portable_cassette_player',1.0,(2.35,1.15,0),math.radians(-22),tilt=(-math.pi/2,0));settle(walk)
stat=load('stationery_supplies',1.0,(0,0,0));st={o.name.split('supplies_')[1]:o for o in stat}
R_=math.radians
put(st['pencilcup'],(1.95,3.0,0),(0,0,0))
for n,x,y,tx,ty in(('pen_blue',1.85,2.95,.10,-.16),('pen_red',2.08,3.05,-.06,.2),('pencil_new_b',1.95,3.15,-.2,.02),('pen_fancy',2.05,2.9,.16,.1)):put(st[n],(x,y,1.05),(tx,R_(90)+ty,0),None)
put(st['pencil_new_a'],(1.30,-.20,0),(0,0,R_(64)));put(st['eraser'],(1.02,.72,0),(0,0,R_(-20)));put(st['pencil_old'],(-1.05,-.62,0),(0,0,R_(-38)));put(st['pencil_used'],(-.95,2.3,0),(0,0,R_(15)))
pad=load('gamepad',1.0,(-3.2,2.15,0),math.radians(35));settle(pad)
lamp=load('desk_lamp_arm_01',1.0,(5.3,3.5,.88),math.radians(200))
lv=np.array([list(lamp[0].matrix_world@v.co) for v in lamp[0].data.vertices]);far=lv[np.argmax(np.linalg.norm(lv[:,:2]-lv[lv[:,2]<.5][:,:2].mean(0),axis=1))];head=lv[np.linalg.norm(lv-far,axis=1)<1.3];print('LAMP head',head.min(0),head.max(0))
# room behind you: bed, shelf, posters, seen only as a reflection or as sky
duvet=mat('duvet',tex=T('rough_linen','Diffuse'),hue=(.20,.30,.62),rough=.95)
box('bed',(-10,-13,-5.4),(10,20,2.4),duvet,.6,uvs=.3);box('pillow',(-10,-5,-3.9),(7,3.6,1.2),white,.5)
box('door',(9,-25.8,2),(8.5,.3,19),white,.1);box('shelf',(-17.4,-2,6),(1.2,9,.3),white,.03)
def poster(c,s,u0,v0,rz):
    m=mat('poster',tex=P,rough=.35);V=[(-s[0]/2,0,-s[1]/2),(s[0]/2,0,-s[1]/2),(s[0]/2,0,s[1]/2),(-s[0]/2,0,s[1]/2)];o=add('poster',V,[(0,1,2,3)],m,lambda v,N:(u0+(v.x/s[0]+.5)*.25,v0+(v.z/s[1]+.5)*.5));o.location=c;o.rotation_euler=(0,0,rz)
poster((-17.8,-11,7),(6,8.4),.5,0,math.pi/2);poster((17.8,-6,7),(6,8.4),.75,0,-math.pi/2);poster((-7.5,WY-.03,8),(4.6,5.6),.5,0,0)
# tv picture: a slightly bulged panel just in front of the tube
def tvscreen():
    lo,hi=bounds(tv);return lo,hi
em=mat('avblue',(0,0,0),.1);t=em.node_tree;b=t.nodes['Principled BSDF'];i=t.nodes.new('ShaderNodeTexImage');i.image=bpy.data.images.load(P,check_existing=True);t.links.new(i.outputs[0],b.inputs['Emission Color']);b.inputs['Emission Strength'].default_value=1.7 if NIGHT else 1.9 if DUSK else 1.7
for o in tv:o.visible_camera=True
e=tv[0]
while e.parent:e=e.parent
bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get();E4=e.matrix_world.copy();r0=e.rotation_euler.z;tl=np.array([list(Matrix.Rotation(-r0,3,'Z')@((o.matrix_world@v.co)-e.location)) for o in tv for v in o.data.vertices]);l0,l1=tl.min(0),tl.max(0);TW,TH=l1[0]-l0[0],l1[2]-l0[2]
SW,SH=TW*.70,TH*.535;cx_,cz_=(l0[0]+l1[0])/2-.012*TW,l0[2]+TH*.625;n=14;V=[];F=[];Rz=Matrix.Rotation(r0,3,'Z')
for j in range(n+1):
    for i_ in range(n+1):
        u,v=i_/n*2-1,j/n*2-1;o_=Rz@Vector((cx_+u*SW/2*(1-.03*v*v),l0[1]-.5,cz_+v*SH/2*(1-.03*u*u)))+e.location;ok,loc,nn,_,_,_=S.ray_cast(dg,o_,Rz@Vector((0,1,0)),distance=3);V.append((loc if ok else o_)-(Rz@Vector((0,1,0)))*.012)
for j in range(n):
    for i_ in range(n):a=j*(n+1)+i_;F.append((a,a+1,a+n+2,a+n+1))
uvl=[(.5+(i_/n)*.5,.5+(j/n)*.5) for j in range(n+1) for i_ in range(n+1)]
scr=add('tvpic',V,F,em,None,True);l_=scr.data.uv_layers.new()
for p_ in scr.data.polygons:
    for li,vi in zip(p_.loop_indices,p_.vertices):l_.data[li].uv=uvl[vi]
lo,hi=bounds(tv);print('TV',lo,hi)
def phoneobj():
    h=json.load(open(OUT+'/phone.json'));b=open(OUT+'/phone.bin','rb').read();r=Matrix.Translation((0,0,.245))@RZ@Matrix.Rotation(math.radians(18),4,'X')@Matrix.Scale(.01,4);obs=[]
    navy=mat('navy',(.018,.026,.065),.36);grey=mat('keys',(.55,.56,.58),.4)
    for q in h:
        o=q['o'];v=np.frombuffer(b,'<f4',q['v']*3,o).reshape(-1,3);f=np.frombuffer(b,'<u4',q['i'],o+q['v']*24).reshape(-1,3)
        ob=add('ph_'+q['n'],v.tolist(),f.tolist(),navy if q['n']=='body' else grey,None,True);ob.matrix_world=r;obs.append(ob)
    return obs
ph=phoneobj()
# light
S.world=bpy.data.worlds.new('w');S.world.use_nodes=True;wt=S.world.node_tree;bg=wt.nodes['Background']
tc=wt.nodes.new('ShaderNodeTexCoord');sp=wt.nodes.new('ShaderNodeSeparateXYZ');rp=wt.nodes.new('ShaderNodeValToRGB');wt.links.new(tc.outputs['Generated'],sp.inputs[0])
nz=wt.nodes.new('ShaderNodeTexNoise');nz.inputs['Scale'].default_value=9;nz.inputs['Detail'].default_value=5;wt.links.new(tc.outputs['Generated'],nz.inputs['Vector'])
ma=wt.nodes.new('ShaderNodeMath');ma.operation='MULTIPLY_ADD';wt.links.new(nz.outputs[0],ma.inputs[0]);ma.inputs[1].default_value=.34;ma.inputs[2].default_value=-.17;ad=wt.nodes.new('ShaderNodeMath');wt.links.new(sp.outputs[2],ad.inputs[0]);wt.links.new(ma.outputs[0],ad.inputs[1]);wt.links.new(ad.outputs[0],rp.inputs[0]);wt.links.new(rp.outputs[0],bg.inputs[0])
ramp={'day':[(0,(.10,.16,.05)),(.13,(.16,.26,.07)),(.17,(.75,.85,.95)),(.5,(.42,.63,.95))],'dusk':[(0,(.035,.03,.03)),(.13,(.05,.04,.04)),(.17,(1.,.42,.13)),(.5,(.34,.25,.42))],'night':[(0,(.002,.003,.006)),(.13,(.003,.004,.008)),(.17,(.018,.028,.07)),(.5,(.008,.014,.05))]}[TOD]
el=rp.color_ramp.elements
while len(el)<4:el.new(.5)
for k_,(p_,c_) in zip(el,ramp):k_.position=p_;k_.color=(*c_,1)
bg.inputs[1].default_value={'day':10,'dusk':4.5,'night':2.2}[TOD]
def sun(d,col,e,ang):
    l=bpy.data.lights.new('sun','SUN');l.color=col;l.energy=e;l.angle=math.radians(ang);o=bpy.data.objects.new('sun',l);C.objects.link(o);o.rotation_euler=Vector(d).to_track_quat('Z','Y').to_euler()
SUN={'day':((.47,.60,.66),(1,.86,.66),34,.9),'dusk':((.32,.80,.46),(1,.45,.16),23,1.2),'night':((.35,.75,.6),(.45,.6,1),.10,1.)}[TOD];sun(*SUN)
pt=bpy.data.lights.new('portal','AREA');pt.shape='RECTANGLE';pt.size=w;pt.size_y=WZ1-WZ0;pt.cycles.is_portal=True;po=bpy.data.objects.new('portal',pt);C.objects.link(po);po.location=(cx,WY+1.0,(WZ0+WZ1)/2);po.rotation_euler=(math.radians(-90),0,0)
if NIGHT or DUSK:
    lo,hi=bounds(lamp);L=bpy.data.lights.new('bulb','SPOT');L.color=(1,.62,.28);L.energy=2000 if NIGHT else 0;L.spot_size=2.5;L.spot_blend=.6;L.shadow_soft_size=.35;lo_=bpy.data.objects.new('bulb',L);C.objects.link(lo_);hc=Vector((head.min(0)+head.max(0))/2);lo_.location=hc-Vector((0,0,.15));lo_.rotation_euler=(hc-Vector((.2,.4,0))).to_track_quat('Z','Y').to_euler()
# camera
cam=bpy.data.cameras.new('c');co=bpy.data.objects.new('c',cam);C.objects.link(co);S.camera=co
CAM=Vector((.10,-2.12,1.30));AIM=Vector((.02,.30,.40));q=(AIM-CAM).to_track_quat('-Z','Y');co.location=CAM;co.rotation_euler=q.to_euler();cam.clip_start=.01;cam.clip_end=200
S.render.engine='CYCLES';p=bpy.context.preferences.addons['cycles'].preferences;p.compute_device_type='METAL';p.get_devices()
for d in p.devices:d.use=d.type=='METAL'
S.cycles.device='GPU';S.cycles.samples=SPP;S.cycles.use_denoising=True;S.cycles.denoiser='OPENIMAGEDENOISE';S.cycles.max_bounces=8;S.cycles.caustics_reflective=S.cycles.caustics_refractive=False;S.cycles.sample_clamp_indirect=8;S.render.use_persistent_data=False;S.cycles.use_auto_tile=True;S.cycles.tile_size=640;S.cycles.denoising_use_gpu=False;S.cycles.use_adaptive_sampling=True;S.cycles.adaptive_threshold=.02
S.view_settings.view_transform='AgX';S.view_settings.exposure={'day':-1.3,'dusk':-.5,'night':.4}[TOD]
PW,PH_=2176,1578;FX=math.radians(88)
cam.angle=FX
if os.environ.get('CPU'):S.cycles.device='CPU';S.render.threads_mode='FIXED';S.render.threads=int(os.environ['CPU'])
def shot(w):
    for o in ph:o.hide_render=w in('bare','pano');o.visible_camera=o.visible_glossy=w=='look'
    pano=w=='pano';cam.type='PANO' if pano else 'PERSP';cam.panorama_type='EQUIRECTANGULAR';co.location=(0,.1,.42) if pano else CAM;co.rotation_euler=(math.pi/2,0,0) if pano else q.to_euler()
    cam.sensor_fit='HORIZONTAL';cam.angle=FX
    if w=='look':co.rotation_euler=(Vector((.02,.30,.46))-CAM).to_track_quat('-Z','Y').to_euler();cam.angle=2*math.atan(math.tan(math.radians(20))*16/9)
    S.render.resolution_x,S.render.resolution_y=(int(2560*SCALE),int(1440*SCALE)) if w=='look' else (int(1536*SCALE),int(768*SCALE)) if pano else (int(PW*SCALE*(.5 if w=='bare' else 1)),int(PH_*SCALE*(.5 if w=='bare' else 1)))
    f=S.render.image_settings;f.file_format='JPEG' if w=='look' else 'OPEN_EXR';f.color_depth='8' if w=='look' else '16'
    S.render.filepath=f'{OUT}/{TOD}_{w}';bpy.ops.render.render(write_still=True);print('DONE',S.render.filepath,flush=True)
for w_ in WHAT.split(','):
    if w_!='geo':shot(w_)
if 'geo' in WHAT:   # everything the hero camera can see, as one light mesh in millimetres, y up
    dg=bpy.context.evaluated_depsgraph_get();PV=[];PF=[];base=0;bpy.context.view_layer.update();inv=np.array(co.matrix_world.inverted())
    for o in list(bpy.data.objects):
        if o.type!='MESH' or o in ph or o.hide_render:continue
        n=sum(len(p.vertices)-2 for p in o.evaluated_get(dg).data.polygons)
        if n>2600 and o.name!='curtain':d=o.modifiers.new('d','DECIMATE');d.ratio=2600/n
    bpy.context.view_layer.update();dg=bpy.context.evaluated_depsgraph_get()
    for o in list(bpy.data.objects):
        if o.type!='MESH' or o in ph:continue
        e=o.evaluated_get(dg);me=e.to_mesh();me.calc_loop_triangles();v=np.empty(len(me.vertices)*3,np.float32);me.vertices.foreach_get('co',v);v=np.c_[v.reshape(-1,3),np.ones(len(v)//3)]@np.array(o.matrix_world).T
        f=np.empty(len(me.loop_triangles)*3,np.int32);me.loop_triangles.foreach_get('vertices',f);f=f.reshape(-1,3);c=v@inv.T;z=np.maximum(-c[:,2],1e-3);tx,ty=c[:,0]/z,c[:,1]/z;tH=math.tan(FX/2);tV=tH*PH_/PW
        out=lambda a:a[f].all(1);cull=out(c[:,2]>-.05)|out(tx>tH)|out(tx<-tH)|out(ty>tV)|out(ty<-tV);f=f[~cull]
        if not len(f):continue
        use,idx=np.unique(f,return_inverse=True);PV.append(v[use,:3]);PF.append(idx.reshape(-1,3)+base);base+=len(use)
    PV.append(np.array([[-25,14,-8],[30,14,-8],[30,14,30],[-25,14,30]],float));PF.append(np.array([[0,1,2],[0,2,3]])+base)   # what is outside the window
    v=np.vstack(PV)*100;v=np.c_[v[:,0],v[:,2],-v[:,1]];f=np.vstack(PF);open(OUT+'/room.bin','wb').write(np.uint32([len(v),len(f)*3]).tobytes()+v.astype('<f4').tobytes()+f.astype('<u4').tobytes());print('DONE geo',len(v),len(f))
