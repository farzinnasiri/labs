import bpy,sys,os,json,math
import importlib
ROOT=os.getcwd(); SYS=ROOT+'/raw/sys/'; OUT=ROOT+'/raw/people/'; os.makedirs(OUT,exist_ok=True)
mp=[m for m in sys.modules if m.endswith('.mpfb')][0]
HS=importlib.import_module(mp+'.services.humanservice').HumanService
TS=importlib.import_module(mp+'.services.targetservice').TargetService
def macro(g,a,m=.5,w=.5,h=.5,r=(.33,.33,.33),p=.6):
    return dict(gender=g,age=a,muscle=m,weight=w,proportions=p,height=h,cupsize=.3,firmness=.5,race=dict(asian=r[0],caucasian=r[1],african=r[2]))
P={
 # the visitor: one robe, eight heads
 's0':(macro(.5,.5,.45,.45,.5),['donitz_monk_robe','shoes01'],'short03','young_caucasian_male',None),
 's1':(macro(0,.5,.45,.45,.5),['donitz_monk_robe','shoes01'],'long01','young_asian_female',None),
 's2':(macro(.4,.5,.5,.45,.55),['donitz_monk_robe','shoes01'],'afro01','young_african_female',None),
 's3':(macro(0,.55,.45,.6,.45),['donitz_monk_robe','shoes01'],'ponytail01','young_caucasian_female',None),
 's4':(macro(1,.6,.5,.7,.5),['donitz_monk_robe','shoes01'],None,'middleage_african_male',None),
 's5':(macro(0,.5,.45,.5,.45),['donitz_monk_robe','shoes01'],'SCARF','young_asian_female',None),
 's6':(macro(0,.85,.4,.5,.42),['donitz_monk_robe','shoes01'],'bob01','old_caucasian_female',None),
 's7':(macro(1,.5,.5,.5,.5),['donitz_monk_robe','shoes01'],'short02','young_asian_male',None),
 's8':(macro(.5,.5,.45,.45,.5),['donitz_monk_robe','donitz_monk_robe_hood','shoes01'],None,'young_caucasian_male',None),
 'woman':(macro(.0,.5,.45,.45,.5),['shoes03'],'long01','young_caucasian_female',(.62,.42,.30)),
 'man':(macro(1,.55,.5,.55,.5),['male_casualsuit01','shoes01'],'short01','middleage_caucasian_male',None),
 'oldman':(macro(1,.95,.4,.6,.42),['male_casualsuit03','shoes01','fedora01'],'short04','old_caucasian_male',None),
 'oldwoman':(macro(0,.95,.4,.62,.4),['shoes03'],'bob02','old_caucasian_female',(.35,.38,.50)),
 'girl':(macro(0,.135,.5,.5,.45),['shoes03'],'braid01','young_caucasian_female',(.75,.62,.38)),
 'boy':(macro(1,.14,.5,.5,.45),['male_worksuit01','shoes01'],'short02','young_caucasian_male',None),
 'friend':(macro(.0,.45,.5,.5,.6),['male_casualsuit06','shoes01'],'ponytail01','young_caucasian_female',None),
}
def simple_mat(name,img=None,nrm=None,col=(1,1,1),rough=.85,alpha=False):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']
    b.inputs['Roughness'].default_value=rough
    if img:
        t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(img,check_existing=True)
        nt.links.new(t.outputs[0],b.inputs['Base Color'])
        if alpha: nt.links.new(t.outputs[1],b.inputs['Alpha']); m.blend_method='CLIP'
    else: b.inputs['Base Color'].default_value=(*col,1)
    m.use_backface_culling=False
    return m
only=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
info={}
for name,(mac,clothes,hair,skin,dress) in P.items():
    if only and name not in only: continue
    bpy.ops.wm.read_homefile(use_empty=True) if False else None
    for o in list(bpy.data.objects): bpy.data.objects.remove(o,do_unlink=True)
    body=HS.create_human(mask_helpers=True,detailed_helpers=True,extra_vertex_groups=True,feet_on_ground=True,scale=.1,macro_detail_dict=mac)
    rig=HS.add_builtin_rig(body,'cmu_mb')
    objs=[]
    for c in clothes+([hair] if hair and hair!='SCARF' else []):
        d=SYS+('hair/' if c==hair else 'clothes/')+c
        f=[x for x in os.listdir(d) if x.endswith('.mhclo')][0]
        o=HS.add_mhclo_asset(d+'/'+f,body,asset_type='Hair' if c==hair else 'Clothes',subdiv_levels=0,material_type='NONE')
        dif=[x for x in os.listdir(d) if 'diffuse' in x][0]
        o.data.materials.clear(); o.data.materials.append(simple_mat(c,d+'/'+dif,alpha=(c==hair),rough=.6 if c==hair else .9))
        o.name=c; objs.append(o)
    if name!='s8': # no eyes under the hood
        o=HS.add_mhclo_asset(SYS+'eyes/low-poly/low-poly.mhclo',body,asset_type='Eyes',subdiv_levels=0,material_type='NONE'); o.data.materials.clear(); o.data.materials.append(simple_mat('eyes',SYS+'eyes/materials/brown_eye.png',rough=.4)); o.name='eyes'; objs.append(o)
    bpy.context.view_layer.objects.active=body
    if dress:
        # dress built from the base mesh's own clothing helper shells, so it is weighted like the body
        d=body.copy(); d.data=body.data.copy(); bpy.context.collection.objects.link(d); d.name='dress'
        TS.bake_targets(d)
        for m in list(d.modifiers):
            if m.type!='ARMATURE': d.modifiers.remove(m)
        me=d.data; zs=[v.co.z for v in me.vertices if v.index<13380]; H=max(zs)-min(zs); z0=min(zs)
        xs=max(abs(v.co.x) for v in me.vertices if v.index<13380)
        skirt=range(18002,18722); tights=range(15328,18002)
        def J(n):
            gi=body.vertex_groups[n].index; vs=[d.data.vertices[i].co for i in range(len(me.vertices)) if any(g.group==gi for g in me.vertices[i].groups)]
            return sum((v for v in vs),vs[0]*0)/len(vs)
        el=J('joint-l-elbow'); sh=J('joint-l-shoulder'); pv=J('joint-pelvis'); kn=J('joint-l-knee')
        sleeve=sh.x+(el.x-sh.x)*.75; hem=kn.z-(kn.z-z0)*.35
        keep=set()
        import bmesh
        bm=bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table()
        dead=[]
        for f in bm.faces:
            ix=[v.index for v in f.verts]; c=f.calc_center_median()
            isS=all(18002<=i<18722 for i in ix) and c.z>hem
            isT=all(15328<=i<18002 for i in ix) and c.z>pv.z-.05 and abs(c.x)<sleeve and c.z<J('joint-neck').z+.0
            if not(isS or isT): dead.append(f)
        bmesh.ops.delete(bm,geom=dead,context='FACES')
        bm.verts.ensure_lookup_table(); tor=[v for v in bm.verts if 0<len(v.link_edges) and not v.is_boundary and v.co.z>pv.z]
        for _ in range(26): bmesh.ops.smooth_vert(bm,verts=tor,factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
        bm.normal_update()
        for v in bm.verts:
            v.co+=v.normal*(.020 if v.co.z>pv.z else .014); q=max(0,(pv.z+.04-v.co.z)/(pv.z-hem))
            if q>0:
                a=math.atan2(v.co.y,v.co.x); k=1+.34*q+.05*q*math.sin(a*9+1)+.03*q*math.sin(a*17); v.co.x*=k; v.co.y=(v.co.y-pv.y)*k+pv.y
        bm.to_mesh(me); bm.free(); me.update()
        me.materials.clear(); me.materials.append(simple_mat('dress',col=dress,rough=.95))
        for p in me.polygons: p.material_index=0; p.use_smooth=True
        for o_ in bpy.data.objects: o_.select_set(False)
        d.select_set(True); bpy.context.view_layer.objects.active=d; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.object.mode_set(mode='OBJECT')
        for vg in [g for g in d.vertex_groups if g.name.startswith(('helper','joint','Delete','body','Mid','Left','Right')) and g.name not in rig.data.bones]: d.vertex_groups.remove(vg)
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); d.vertex_groups.active_index=0; bpy.ops.object.vertex_group_smooth(group_select_mode='ALL',factor=.5,repeat=14,expand=0); bpy.ops.object.mode_set(mode='OBJECT')
        objs.append(d)
    if hair=='SCARF':
        import bmesh
        d=body.copy(); d.data=body.data.copy(); bpy.context.collection.objects.link(d); d.name='scarf'; TS.bake_targets(d)
        for m in list(d.modifiers):
            if m.type!='ARMATURE': d.modifiers.remove(m)
        bm=bmesh.new(); bm.from_mesh(d.data)
        def JJ(n):
            gi=body.vertex_groups[n].index; q=[v.co for v in d.data.vertices if any(g.group==gi for g in v.groups)]; return sum((c for c in q),q[0]*0)/len(q)
        hd=JJ('joint-head'); nk=JJ('joint-neck'); top=max(v.co.z for v in bm.verts if v.index<13380)
        def keepf(f):
            if not all(v.index<13380 for v in f.verts): return False
            c=f.calc_center_median(); face=c.y<hd.y-.055 and hd.z-.045<c.z<top-.055 and abs(c.x)<.058
            return c.z>nk.z-.012 and abs(c.x)<.085 and not face
        bmesh.ops.delete(bm,geom=[f for f in bm.faces if not keepf(f)],context='FACES')
        vs=[v for v in bm.verts if v.link_faces]
        for _ in range(45): bmesh.ops.smooth_vert(bm,verts=[v for v in vs if not v.is_boundary],factor=.5,use_axis_x=True,use_axis_y=True,use_axis_z=True)
        for _ in range(12): bmesh.ops.smooth_vert(bm,verts=vs,factor=.4,use_axis_x=True,use_axis_y=True,use_axis_z=False)
        bm.normal_update()
        for v in vs:
            k=min(1,max(0,(hd.z+.02-v.co.z)/.10)); v.co+=v.normal*(.024+.010*k)
        zs=[v.co.z for v in vs]; print('SCARF',min(zs),max(zs),len(vs))
        bm.to_mesh(d.data); bm.free(); d.data.materials.clear(); d.data.materials.append(simple_mat('scarf',col=(.12,.09,.10)))
        for p in d.data.polygons: p.material_index=0; p.use_smooth=True
        objs.append(d)
    TS.bake_targets(body)
    sk=SYS+'skins/'+skin; sd=[x for x in os.listdir(sk) if x.endswith('.png') and 'diffuse' in x.lower()] or [x for x in os.listdir(sk) if x.endswith('.png')]
    body.data.materials.clear(); body.data.materials.append(simple_mat('skin',sk+'/'+sd[0],rough=.6))
    for p in body.data.polygons: p.material_index=0
    for o in [body]+objs:
        bpy.context.view_layer.objects.active=o; o.select_set(True)
        for m in list(o.modifiers):
            if m.type=='MASK': bpy.ops.object.modifier_apply(modifier=m.name)
            elif m.type!='ARMATURE': o.modifiers.remove(m)
        for p in o.data.polygons: p.use_smooth=True
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs+[body,rig]: o.select_set(True)
    bpy.context.view_layer.objects.active=body
    ims=set()
    bpy.ops.export_scene.gltf(filepath=OUT+name+'.glb',use_selection=True,export_format='GLB',export_animations=False,export_skins=True,export_morph=False,export_yup=True,export_apply=False)
    info[name]=max((body.matrix_world@v.co).z for v in body.data.vertices)
    print('MADE',name,info[name],[ (o.name,len(o.data.polygons)) for o in objs+[body]])
