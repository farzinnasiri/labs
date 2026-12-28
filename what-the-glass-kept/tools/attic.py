# Builds the attic and the mirror frame, bakes three lights (candle, mirror, moon) into R,G,B and exports one GLB.
# Coordinates below are three.js style (x right, y up, z towards the viewer, mirror glass on z=0); B() converts.
import bpy,bmesh,math,random,os,json,numpy as np,sys
from mathutils import Vector as V,Matrix,noise
R=os.getcwd(); random.seed(11)
Q='quick' in sys.argv
for o in list(bpy.data.objects): bpy.data.objects.remove(o,do_unlink=True)
B=lambda x,y,z:V((x,-z,y))
def mat(name,tex=None,col=(.5,.5,.5)):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=.8
    if tex:
        t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(f'{R}/raw/tex/{tex}_Diffuse.jpg',check_existing=True); m.node_tree.links.new(t.outputs[0],b.inputs['Base Color'])
    else: b.inputs['Base Color'].default_value=(*col,1)
    return m
M=dict(floor=mat('floor','old_wood_floor'),plaster=mat('plaster','worn_plaster_wall'),roof=mat('roof','weathered_brown_planks'),beam=mat('beam','medieval_wood'),gilt=mat('gilt',col=(.42,.27,.10)),wax=mat('wax',col=(.8,.7,.5)))
arch=[];dense=[]
def mesh(name,verts,faces,m,uvs=None,smooth=False,lst=None):
    me=bpy.data.meshes.new(name); me.from_pydata([B(*v) for v in verts],[],faces); me.materials.append(M[m]); o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o)
    u=me.uv_layers.new(name='UVMap')
    if uvs:
        for l in me.loops: u.data[l.index].uv=uvs[l.vertex_index]
    for p in me.polygons: p.use_smooth=smooth
    (arch if lst is None else lst).append(o); return o
W,K,H,Z0,Z1=3.6,1.4,4.2,-.16,6.0
def quad(name,a,b,c,d,m,s): # a,b,c,d corners ccw seen from inside; s texture metres
    a,b,c,d=map(V,(a,b,c,d)); w=(b-a).length/s; h=(d-a).length/s
    return mesh(name,[a,b,c,d],[(0,1,2,3)],m,[(0,0),(w,0),(w,h),(0,h)])
quad('floor',(-W,0,Z1),(W,0,Z1),(W,0,Z0),(-W,0,Z0),'floor',2.2)
quad('kneeL',(-W,0,Z1),(-W,0,Z0),(-W,K,Z0),(-W,K,Z1),'plaster',2.4)
quad('kneeR',(W,0,Z0),(W,0,Z1),(W,K,Z1),(W,K,Z0),'plaster',2.4)
quad('roofL',(-W,K,Z1),(-W,K,Z0),(0,H,Z0),(0,H,Z1),'roof',1.9)
quad('roofR',(W,K,Z0),(W,K,Z1),(0,H,Z1),(0,H,Z0),'roof',1.9)
g=[(-W,0),(W,0),(W,K),(0,H),(-W,K)]
mesh('back',[(x,y,Z1) for x,y in g],[(4,3,2,1,0)],'plaster',[(x/2.6,y/2.6) for x,y in g])
# front wall with a round window
wx,wy,wr=-1.98,1.92,.36; n=48
ring=[(wx+wr*math.cos(2*math.pi*i/n),wy+wr*math.sin(2*math.pi*i/n)) for i in range(n)]
bm=bmesh.new(); ov=[bm.verts.new((x,y,0)) for x,y in g]; iv=[bm.verts.new((x,y,0)) for x,y in ring]
es=[bm.edges.new((ov[i],ov[(i+1)%5])) for i in range(5)]+[bm.edges.new((iv[i],iv[(i+1)%n])) for i in range(n)]
bmesh.ops.triangle_fill(bm,edges=es,use_beauty=True,normal=(0,0,1)); bm.verts.index_update()
vs=[(v.co.x,v.co.y,Z0) for v in bm.verts]; fs=[[v.index for v in (f.verts if f.normal.z>0 else reversed(f.verts))] for f in bm.faces]; bm.free()
mesh('front',vs,fs,'plaster',[(v[0]/2.6+.3,v[1]/2.6) for v in vs])
# reveal of the window
mesh('reveal',[(x,y,Z0) for x,y in ring]+[(x,y,Z0-.22) for x,y in ring],[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)],'plaster',[(i/n*1.2,0) for i in range(n)]+[(i/n*1.2,.1) for i in range(n)])
def box(name,c,s,rot=0,axis='z',m='beam',ts=1.1,jit=.012,sub=0):
    cx,cy,cz=c; sx,sy,sz=[k/2 for k in s]; Rm=Matrix.Rotation(rot,3,{'x':'X','y':'Y','z':'Z'}[axis]); vv=[];ff=[];uv=[]
    L=max(range(3),key=lambda i:s[i]); r=random.random()*3
    for ax in range(3):
        for sg in(-1,1):
            u,v=[(1,2),(2,0),(0,1)][ax]; e=[sx,sy,sz]; b=len(vv)
            for p,q in([(-1,-1),(1,-1),(1,1),(-1,1)] if sg>0 else [(-1,1),(1,1),(1,-1),(-1,-1)]):
                k=[0,0,0]; k[ax]=sg*e[ax]; k[u]=p*e[u]; k[v]=q*e[v]; w=Rm@V(k); vv.append((w.x+cx,w.y+cy,w.z+cz))
                along=k[L]; across=k[u]+k[v]+k[ax]-k[L]; uv.append((across/ts+r,along/ts+r*.7))
            ff.append((b,b+1,b+2,b+3))
    return mesh(name,vv,ff,m,uv)
sl=math.atan2(H-K,W); LL=math.hypot(H-K,W)
for z in(.35,1.95,3.55,5.15):
    for s in(-1,1): box('rafter',(s*W/2,(K+H)/2-.09,z),(LL,.17,.14),-s*sl,'z')
    box('collar',(0,3.18,z),(2.9,.16,.12))
box('ridge',(0,H-.14,(Z0+Z1)/2),(.16,.2,Z1-Z0))
for s in(-1,1): box('plate',(s*(W-.07),K,(Z0+Z1)/2),(.16,.15,Z1-Z0))
for z in(Z0+.05,): 
    for x in(-2.75,2.95): box('stud',(x,.95,z),(.13,1.95,.1))
box('sillF',(0,.06,Z0+.03),(2*W,.13,.05)); box('sillB',(0,.06,Z1-.03),(2*W,.13,.05))
for a in(0,math.pi/2): box('mull',(wx,wy,Z0-.1),(wr*2,.03,.035),a,'z')
# window ring
def tube(pts,rad,m='gilt',seg=8,lst=dense,name='tube',cap=True):
    pts=[V(p) for p in pts]; N=len(pts); vv=[];ff=[]; up=V((0,0,1)); prev=None
    for i,p in enumerate(pts):
        t=(pts[min(i+1,N-1)]-pts[max(i-1,0)]).normalized()
        nrm=(prev if prev else up)-t*((prev if prev else up).dot(t)); 
        if nrm.length<1e-4: nrm=V((1,0,0))-t*t.x
        nrm.normalize(); prev=nrm; bn=t.cross(nrm); r=rad(i/(N-1)) if callable(rad) else rad
        for k in range(seg):
            a=2*math.pi*k/seg; vv.append(p+nrm*math.cos(a)*r+bn*math.sin(a)*r)
    for i in range(N-1):
        for k in range(seg): ff.append((i*seg+k,i*seg+(k+1)%seg,(i+1)*seg+(k+1)%seg,(i+1)*seg+k))
    return mesh(name,vv,ff,m,smooth=True,lst=lst)
tube([(x,y,Z0+.02) for x,y in ring+ring[:2]],.035,'beam',name='winring')
# ---- mirror frame: a rim grown over by vines. Glass outline = sides, elliptical arch, rounded bottom.
GA,GB,GY,GH=.75,.32,1.72,.82
def outline(t,off=0): # t in 0..1 clockwise from bottom centre
    a=GA+off; pts=[]
    L=[a, GY-GB+off, 0]; # half
    P=[]
    for i in range(12): P.append((i/12*(a-.10),GB-off))
    for i in range(8): th=-math.pi/2+i/8*math.pi/2; P.append((a-.10+.10*math.cos(th),GB-off+.10+.10*math.sin(th)))
    for i in range(30): P.append((a,GB-off+.10+i/30*(GY-GB+off-.10)))
    for i in range(41): th=i/40*math.pi/2; P.append((a*math.cos(th),GY+(GH+off)*math.sin(th)))
    return P
def path(off,N):
    P=outline(0,off); P=P+[(-x,y) for x,y in reversed(P[:-1])]; c=[0]
    for i in range(1,len(P)): c.append(c[-1]+math.dist(P[i],P[i-1]))
    out=[];j=0
    for k in range(N):
        d=k/N*c[-1]
        while c[j+1]<d: j+=1
        f=(d-c[j])/(c[j+1]-c[j]+1e-9); out.append((P[j][0]+(P[j+1][0]-P[j][0])*f,P[j][1]+(P[j+1][1]-P[j][1])*f))
    return out,c[-1]
def sweep(prof,name): # profile [(offset outward, z)]
    N=220; rings=[path(o,N)[0] for o,_ in prof]; vv=[];ff=[];m=len(prof)
    for i in range(N):
        for j,(o,z) in enumerate(prof): vv.append((rings[j][i][0],rings[j][i][1],z))
    for i in range(N):
        for j in range(m-1): ff.append((i*m+j,i*m+j+1,((i+1)%N)*m+j+1,((i+1)%N)*m+j))
    mesh(name,vv,ff,'gilt',smooth=True,lst=dense)
sweep([(-.012,-.02),(-.012,.02),(.0,.034),(.016,.036),(.026,.022),(.034,.02),(.05,.05),(.075,.062),(.10,.05),(.115,.03),(.13,.034),(.15,.028),(.16,.0),(.16,-.14)],'rim')
mid,LEN=path(.085,900)
def frame_at(i):
    a=V((*mid[(i-3)%900],0)); b=V((*mid[(i+3)%900],0)); t=(b-a).normalized(); return V((*mid[i%900],0)),t,V((t.y,-t.x,0))
vines=[]
for s in range(9):
    turns=random.choice([5,6,7,8,9])*random.choice([1,1,-1]); ph=random.random()*6.28; r0=.055+.045*random.random(); start=random.randrange(900); ln=random.randint(520,900) if s<5 else random.randint(250,450); pts=[]
    for k in range(0,ln,3):
        i=start+k; p,t,nn=frame_at(i%900); a=ph+turns*2*math.pi*k/900; rr=r0*(1+.35*noise.noise(V((k*.012,s*7.,0)))); 
        pts.append(p+nn*(math.cos(a)*rr*1.15)+V((0,0,.045+max(-.03,math.sin(a)*rr*.75))))
    th=.018-.0011*s; tube(pts,lambda u,th=th:th*(.35+.65*min(1,min(u,1-u)*7))*(1+.18*math.sin(u*90)),name='vine'); vines.append(pts)
# tendrils that break away from the outline, and roots that hold the floor
for s in range(26):
    top=s<14; i=int(450+random.uniform(-150,150))%900 if top else random.randrange(900); p,t,nn=frame_at(i); d=(nn*random.uniform(.5,1)+t*random.uniform(-1,1)).normalized(); q=p+V((0,0,.05)); pts=[q]; w=random.choice([-1,1])*random.uniform(5,9); L=random.uniform(.14,.36) if top else random.uniform(.08,.2)
    if p.y<.5 and not top: d.y=abs(d.y)
    for k in range(26):
        u=k/25; an=w*u*u*.16; d=Matrix.Rotation(an,3,'Z')@d; q=q+d*(L/26)+V((0,0,math.sin(k*.4)*.0015)); pts.append(q)
    tube(pts,lambda u:.0085*(1-u*.82),name='tendril',seg=6); vines.append(pts[:18])
for s in(-1,1):
    for k in range(9):
        x0=s*random.uniform(.55,.93); pts=[]; an=random.uniform(-.5,1.25); Lr=random.uniform(.35,.75); 
        for j in range(30):
            u=j/29; h=(1-u)**2.6*.62+.012; r=u*Lr; wob=.05*noise.noise(V((u*4,k*3.1,s)))
            h=(1-u)**2.2*(.85+.05*k)+.012; pts.append((s*(.80+.05*math.sin(k*2.1))*(1-u)**1.5+(x0+s*math.sin(an)*r)*(1-(1-u)**1.5)+wob*u,h,.05+math.cos(an)*r*.8*u+.03*math.sin(k*1.7)*(1-u)))
        tube(pts,lambda u,k=k:(.026-.001*k)*(1-u*.78)*min(1,.15+u*4),name='root')
def leaf(p,t,n,s):
    b=t.cross(n).normalized(); n=b.cross(t).normalized(); sh=[(0,0),(.12,.2),(.30,.33),(.42,.24),(.62,.30),(.8,.12),(1,0)]; vv=[];ff=[]
    for u,w in sh:
        c=.12*math.sin(u*3.1)-.25*u*u*.6
        vv+= [p+(t*u+b*w+n*(c+w*.35))*s, p+(t*u+n*(c))*s, p+(t*u-b*w+n*(c+w*.35))*s]
    for i in range(len(sh)-1):
        a=i*3; ff+=[(a,a+1,a+4,a+3),(a+1,a+2,a+5,a+4)]
    return vv,ff
VV=[];FF=[]
for pts in vines:
    for k in range(3,len(pts)-1,4):
        if random.random()<.62: continue
        p=V(pts[k]); t=(V(pts[k+1])-V(pts[k-1])).normalized(); c=V((0,1.4,0)); out=V((p.x,(p.y-1.4)*.7,0)).normalized()
        d=(t*random.uniform(-.8,.8)+out*random.uniform(-.1,1)+V((0,0,random.uniform(.1,.7)))).normalized(); nn=(V((0,0,1))+out*random.uniform(-.4,.4)).normalized()
        if abs(p.x+d.x*.07)<GA-.03 and .4<p.y<1.7: d.x=abs(d.x)*(1 if p.x>0 else -1)
        v,f=leaf(p,d,nn,random.uniform(.045,.095)); b=len(VV); VV+=v; FF+=[tuple(q+b for q in g) for g in f]
mesh('leaves',VV,FF,'gilt',smooth=True,lst=dense)
# crest: an empty ring, the stone long gone
cy=GY+GH+.20
tube([(.075*math.cos(a/40*2*math.pi),cy+.095*math.sin(a/40*2*math.pi),.075) for a in range(42)],.013,name='crest'); 
for a in range(12):
    th=a/12*2*math.pi; tube([(.09*math.cos(th),cy+.11*math.sin(th),.07),((.09+.045)*math.cos(th),cy+(.11+.05)*math.sin(th),.055)],lambda u:.010*(1-u*.85),seg=6,name='ray')
# back board
quadz=[(-GA-.1,GB-.1,-.05),(GA+.1,GB-.1,-.05),(GA+.1,GY+.3,-.05),(-GA-.1,GY+.3,-.05)]
# ---- things people left up here
dims={}
def prop(name,x,y,z,h=None,ry=0,rx=0,rz=0,dec=1.0,w=None,thing=0):
    pre=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{R}/raw/ph/{name}/{name}.gltf'); new=[o for o in bpy.data.objects if o not in pre]
    ms=[o for o in new if o.type=='MESH']; bpy.ops.object.select_all(action='DESELECT')
    for o in ms:
        o.select_set(True); mw=o.matrix_world.copy(); o.parent=None; o.matrix_world=mw
    for o in new:
        if o.type!='MESH': bpy.data.objects.remove(o,do_unlink=True)
    bpy.context.view_layer.objects.active=ms[0]
    if len(ms)>1: bpy.ops.object.join()
    o=bpy.context.view_layer.objects.active; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True); o.name=name
    co=[v.co for v in o.data.vertices]; mn=V([min(c[i] for c in co) for i in range(3)]); mx=V([max(c[i] for c in co) for i in range(3)]); d=mx-mn; s=(h/d.z) if h else (w/max(d.x,d.y) if w else 1)
    dims[name]=[round(v,2) for v in d]+[len(o.data.polygons)]
    o.data.transform(Matrix.Translation(-V(((mn.x+mx.x)/2,(mn.y+mx.y)/2,mn.z)))); o.data.transform(Matrix.Scale(s,4))
    o.data.transform(Matrix.Rotation(rz,4,'Y')@Matrix.Rotation(rx,4,'X')); 
    lo=min(v.co.z for v in o.data.vertices); o.data.transform(Matrix.Translation((0,0,-lo)))
    o.matrix_world=Matrix.Translation(B(x,y,z))@Matrix.Rotation(ry,4,'Z'); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    n=len(o.data.polygons); 
    lim=16000 if 'ship' in name else 3000 if name in FAR else 5000
    if n>lim: 
        m=o.modifiers.new('d','DECIMATE'); m.ratio=lim/n; bpy.ops.object.modifier_apply(modifier='d')
    while len(o.data.uv_layers)>1: o.data.uv_layers.remove(o.data.uv_layers[-1])
    if o.data.uv_layers: o.data.uv_layers[0].name='UVMap'
    (things if thing else far if name in FAR else dense).append(o); return o
things=[]; far=[]; FAR=('Rockingchair_01','spinning_wheel_01','wooden_ladder_02','old_bed_frame','vintage_wooden_drawer_01')
prop('wooden_crate_02',-1.42,0,.62,.46,.25)
cd=prop('brass_candleholders',-1.36,.46,.66,.30,.4)
prop('vintage_grandfather_clock_01',1.98,0,.12,2.12,-.12)
prop('treasure_chest',1.46,0,.82,.55,-.35)
prop('dutch_ship_medium',1.42,.55,.82,.60,.5,thing=1)
prop('vintage_suitcase',-.98,0,.62,.40,.22,rx=-.1,thing=1)
prop('wicker_basket_01',-2.3,0,1.0,.28,.2)
prop('book_encyclopedia_set_01',-1.75,0,1.45,.26,1.1)
prop('Rockingchair_01',2.25,0,2.55,1.05,-2.2)
prop('spinning_wheel_01',-2.45,0,2.5,1.15,.7)
prop('Ukulele_01',-1.62,.46,.42,.60,.25,rx=-.2,thing=1)
prop('wooden_ladder_02',2.95,0,4.3,2.1,-1.57,rx=-.2)
prop('old_bed_frame',-2.7,0,4.6,1.0,1.57)
prop('carved_wooden_elephant',-1.12,.46,.80,.12,-.5)
prop('hanging_picture_frame_01',-1.6,0,.02,.75,.0,rx=-.12)
prop('vintage_oil_lamp',2.35,0,1.35,.42,.3)
prop('vintage_wooden_drawer_01',2.75,0,3.4,None,-1.57)
print('DIMS',json.dumps(dims))
co=[cd.matrix_world@v.co for v in cd.data.vertices]; top=max(co,key=lambda v:v.z); print('CANDLETOP',top.x,top.z,-top.y)
fl=(top.x,top.z+.045,-top.y)
tips=[]
for v in sorted(co,key=lambda v:-v.z):
    if v.z>top.z-.075 and math.hypot(v.x-top.x,v.y-top.y)<.2 and all(math.hypot(v.x-t[0],-v.y-t[2])>.022 for t in tips): tips.append((v.x,v.z,-v.y))
print('TIPS',len(tips),tips)
# ---- lights
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.device='GPU'
try:
    p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices(); [setattr(d,'use',True) for d in p.devices]
except Exception as e: print('gpu',e)
sc.cycles.samples=64 if Q else 400; sc.cycles.max_bounces=5; sc.world=bpy.data.worlds.new('w'); sc.world.use_nodes=True; sc.world.node_tree.nodes['Background'].inputs[0].default_value=(0,0,0,1)
def light(n,t,loc,e,**k):
    l=bpy.data.lights.new(n,t); l.energy=e; [setattr(l,a,b) for a,b in k.items()]; o=bpy.data.objects.new(n,l); o.location=B(*loc); bpy.context.collection.objects.link(o); return o
c=light('candle','POINT',fl,30,shadow_soft_size=.11)
mi=light('mirror','AREA',(0,1.42,.05),40,shape='RECTANGLE',size=1.4,size_y=2.1); mi.rotation_euler=(math.pi/2,0,0); mi.data.normal_direction if hasattr(mi.data,'normal_direction') else 0
mi.rotation_euler=(B(0,0,1)).to_track_quat('-Z','Y').to_euler()
mo=light('moon','SUN',(0,0,0),9,angle=.012); mo.rotation_euler=(B(.50,-.62,1)).to_track_quat('-Z','Y').to_euler()
sky=light('sky','AREA',(wx,wy,Z0-.3),9,shape='DISK',size=.7); sky.rotation_euler=(B(.2,-.2,1)).to_track_quat('-Z','Y').to_euler()
# a skylight out of frame on the right: gives the clock, the chest and the frame a cold side
sk2=light('sky2','AREA',(2.2,2.35,3.0),110,shape='DISK',size=.8); sk2.rotation_euler=(B(-.55,-.62,-.85)).to_track_quat('-Z','Y').to_euler()
# outside skin so that the sun lamp only enters by the window
def shell(o):
    pass
for nm,a,b,c_,d in[('sL',(-W-.05,-.2,Z1+.1),(-W-.05,-.2,Z0-.03),(-W-.05,K+.05,Z0-.03),(-W-.05,K+.05,Z1+.1))]: pass
# ---- join and bake
def join(L,name):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in L]; bpy.context.view_layer.objects.active=L[0]; bpy.ops.object.join(); L[0].name=name; return L[0]
A=join(arch,'arch'); D=join(dense,'dense'); F=join(far,'far')
lm=A.data.uv_layers.new(name='lm'); A.data.uv_layers.active=lm; bpy.ops.object.select_all(action='DESELECT'); A.select_set(True); bpy.context.view_layer.objects.active=A
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=.6,island_margin=.004,area_weight=0,scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
S=512 if Q else 2048; img=bpy.data.images.new('bake',S,S,float_buffer=True)
for m in A.data.materials:
    t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=img; m.node_tree.nodes.active=t; t.select=True
ch=np.zeros((S,S,3),np.float32); DS=[D,F]+things; vcs=[np.zeros((len(o.data.vertices),3),np.float32) for o in DS]; atts=[]
for o in DS:
    att=o.data.color_attributes.new('Col','FLOAT_COLOR','POINT'); o.data.color_attributes.active_color=att; o.data.color_attributes.render_color_index=o.data.color_attributes.active_color_index
sets=[[c],[mi],[mo,sky,sk2]]
for k,on in enumerate(sets):
    for o in(c,mi,mo,sky,sk2): o.hide_render=o not in on
    for ob,target in[(A,'IMAGE_TEXTURES')]+[(o,'VERTEX_COLORS') for o in DS]:
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active=ob
        sc.render.bake.use_pass_direct=True; sc.render.bake.use_pass_indirect=True; sc.render.bake.use_pass_color=False; sc.render.bake.margin=6
        bpy.ops.object.bake(type='DIFFUSE',target=target,use_clear=True)
        if ob is A:
            p=np.empty(S*S*4,np.float32); img.pixels.foreach_get(p); ch[...,k]=p.reshape(S,S,4)[...,:3].mean(2)
        else:
            p=np.empty(len(ob.data.vertices)*4,np.float32); ob.data.color_attributes['Col'].data.foreach_get('color',p); vcs[DS.index(ob)][:,k]=p.reshape(-1,4)[:,:3].mean(1)
    print('BAKED',k,ch[...,k].mean(),np.percentile(ch[...,k],99),vcs[0][:,k].mean())
sc.world.light_settings.distance=.16
for o in(c,mi,mo,sky,sk2): o.hide_render=False
aos=[]
for ob in DS:
    bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active=ob; sc.render.bake.target='VERTEX_COLORS'
    bpy.ops.object.bake(type='AO',target='VERTEX_COLORS',use_clear=True); p=np.empty(len(ob.data.vertices)*4,np.float32); ob.data.color_attributes['Col'].data.foreach_get('color',p); aos.append(p.reshape(-1,4)[:,:1].copy())
print('BAKED AO',[float(a.mean()) for a in aos])
sc_=[float(np.percentile(ch[...,k],99.3)) for k in range(3)]
enc=lambda a:np.sqrt(np.clip(a/np.array(sc_),0,1))
o=bpy.data.images.new('lm',S,S); o.colorspace_settings.name='Non-Color'; o.pixels.foreach_set(np.dstack([enc(ch),np.ones((S,S))]).astype(np.float32).ravel()); o.filepath_raw=R+'/tmp/lm.png'; o.file_format='PNG'; o.save()
for o_,vc,ao in zip(DS,vcs,aos): o_.data.color_attributes['Col'].data.foreach_set('color',np.hstack([enc(vc),np.clip(ao,0,1)]).astype(np.float32).ravel())
json.dump(dict(scale=sc_,flame=fl,tips=tips,window=[wx,wy,wr]),open(R+'/tmp/attic.json','w'))
for m in A.data.materials:  # textures are bound at runtime
    for nd in list(m.node_tree.nodes):
        if nd.type=='TEX_IMAGE': m.node_tree.nodes.remove(nd)
bpy.ops.object.select_all(action='DESELECT'); A.select_set(True); [o.select_set(o is not F) for o in DS]
bpy.ops.export_scene.gltf(filepath=R+'/tmp/attic.glb',use_selection=True,export_format='GLB',export_yup=True,export_apply=False,export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_active_vertex_color_when_no_material=True)
print('DONE',len(A.data.polygons),len(D.data.polygons),len(D.data.materials))

bpy.ops.object.select_all(action='DESELECT'); F.select_set(True); bpy.context.view_layer.objects.active=F
bpy.ops.export_scene.gltf(filepath=R+'/tmp/attic2.glb',use_selection=True,export_format='GLB',export_yup=True,export_apply=False,export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_active_vertex_color_when_no_material=True)
