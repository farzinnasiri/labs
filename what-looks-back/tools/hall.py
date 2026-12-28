# Builds the castle hall and the gilded mirror and bakes them (Blender 4.5).
# Channels: R = ambient occlusion (for the lantern, which moves), G = light coming out of the glass, B = moonlight.
# Coordinates are three.js style: x right, y up, z towards the viewer, glass on z=0. B() converts.
import bpy,bmesh,math,random,os,json,numpy as np,sys
from mathutils import Vector as V,Matrix,noise
R=os.getcwd(); random.seed(5); Q='quick' in sys.argv; pi=math.pi
for o in list(bpy.data.objects): bpy.data.objects.remove(o,do_unlink=True)
B=lambda x,y,z:V((x,-z,y))
def mat(name,tex=None,col=(.5,.5,.5)):
    m=bpy.data.materials.new(name); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value=.8
    if tex:
        t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(f'{R}/raw/tex/{tex}_Diffuse.jpg',check_existing=True); m.node_tree.links.new(t.outputs[0],b.inputs['Base Color'])
    else: b.inputs['Base Color'].default_value=(*col,1)
    return m
M=dict(floor=mat('floor','monastery_stone_floor'),wall=mat('wall','medieval_blocks_03'),trim=mat('trim','large_sandstone_blocks'),gilt=mat('gilt',col=(.45,.28,.10)),stone=mat('stone',col=(.35,.33,.30)))
arch=[];dense=[];things=[]
def mesh(name,verts,faces,m,uvs=None,smooth=False,lst=None):
    me=bpy.data.meshes.new(name); me.from_pydata([B(*v) for v in verts],[],faces); me.materials.append(M[m]); o=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(o)
    u=me.uv_layers.new(name='UVMap')
    if uvs:
        for l in me.loops: u.data[l.index].uv=uvs[l.vertex_index]
    for p in me.polygons: p.use_smooth=smooth
    (arch if lst is None else lst).append(o); return o
W,H0,Z0,Z1=4.0,4.4,-1.3,12.0   # half width, height where the vault springs, front wall, back wall
VR=2*W*.92; VC=VR-W; TOP=H0+math.sqrt(VR*VR-VC*VC)   # pointed vault
def lancet(cx,y0,ys,a,k=1.25,n=12): # outline of a pointed opening, counter-clockwise from bottom left
    r=2*a*k/1.25*.95 if k else a; c=r-a; h=math.sqrt(r*r-c*c); P=[(cx-a,y0),(cx+a,y0),(cx+a,ys)]
    e=math.atan2(h,c)
    P+=[(cx-c+r*math.cos(e*i/n),ys+r*math.sin(e*i/n)) for i in range(1,n+1)]
    P+=[(cx+c-r*math.cos(e*i/n),ys+r*math.sin(e*i/n)) for i in range(n-1,-1,-1)]
    return P
def wall_with_holes(name,outer,holes,to3,nrm,m='wall',ts=2.6): # flat wall in (u,v); to3 maps to the room
    bm=bmesh.new(); es=[]
    for loop in [outer]+holes:
        vs=[bm.verts.new((u,v,0)) for u,v in loop]; es+=[bm.edges.new((vs[i],vs[(i+1)%len(vs)])) for i in range(len(vs))]
    bmesh.ops.triangle_fill(bm,edges=es,use_beauty=True,normal=(0,0,1)); bm.verts.index_update(); bm.faces.ensure_lookup_table()
    uv=[(v.co.x,v.co.y) for v in bm.verts]; fs=[[v.index for v in f.verts] for f in bm.faces]; bm.free()
    return mesh(name,[to3(*p) for p in uv],fs,m,[(u/ts,v/ts) for u,v in uv])
def reveal(loop,to3,depth,m='trim',lst=None):
    n=len(loop); vs=[to3(*p) for p in loop]; v2=[tuple(V(a)+V(depth)) for a in vs]; L=[0]
    for i in range(1,n+1): L.append(L[-1]+math.dist(loop[i%n],loop[i-1]))
    vv=[];uv=[];ff=[]
    for i in range(n):
        j=(i+1)%n; b=len(vv); vv+=[vs[i],vs[j],v2[j],v2[i]]; uv+=[(L[i]/1.6,0),(L[i+1]/1.6,0),(L[i+1]/1.6,.3),(L[i]/1.6,.3)]; ff.append((b,b+1,b+2,b+3))
    return mesh('reveal',vv,ff,m,uv)
def quad(name,a,b,c,d,m,s):
    a,b,c,d=map(V,(a,b,c,d)); w=(b-a).length/s; h=(d-a).length/s; return mesh(name,[a,b,c,d],[(0,1,2,3)],m,[(0,0),(w,0),(w,h),(0,h)])
quad('floor',(-W,0,Z1),(W,0,Z1),(W,0,Z0),(-W,0,Z0),'floor',2.4)
def gable(n=14):
    e=math.atan2(TOP-H0,VC); P=[(-W,0),(W,0),(W,H0)]
    P+=[(-VC+VR*math.cos(e*i/n),H0+VR*math.sin(e*i/n)) for i in range(1,n+1)]; P+=[(VC-VR*math.cos(e*i/n),H0+VR*math.sin(e*i/n)) for i in range(n-1,-1,-1)]; return P
G=gable()
# front wall: two tall moonlit lancets either side of the mirror
WF=[lancet(s*2.45,1.35,4.3,.52) for s in(-1,1)]
f3=lambda u,v:(u,v,Z0); wall_with_holes('front',G,WF,f3,None)
for w in WF: reveal(w,f3,(0,0,-.45))
wall_with_holes('back',G,[],lambda u,v:(u,v,Z1),None)
# left wall with windows, right wall plain
BAYS=[1.2,4.6,8.0,11.4]; WL=[lancet(z,1.5,3.2,.62) for z in(2.9,6.3,9.7)]
sq=[(Z0,0),(Z1,0),(Z1,H0),(Z0,H0)]
l3=lambda u,v:(-W,v,u); wall_with_holes('left',sq,WL,l3,None)
for w in WL: reveal(w,l3,(-.5,0,0))
wall_with_holes('right',sq,[],lambda u,v:(W,v,u),None)
# vault
n=14; prof=G[2:]; vv=[];uv=[];ff=[]; L=[0]
for i in range(1,len(prof)): L.append(L[-1]+math.dist(prof[i],prof[i-1]))
for i in range(len(prof)-1):
    b=len(vv); a_,b_=prof[i],prof[i+1]; vv+=[(*a_,Z0),(*a_,Z1),(*b_,Z1),(*b_,Z0)]; uv+=[(Z0/2.8,L[i]/2.8),(Z1/2.8,L[i]/2.8),(Z1/2.8,L[i+1]/2.8),(Z0/2.8,L[i+1]/2.8)]; ff.append((b,b+1,b+2,b+3))
mesh('vault',vv,ff,'wall',uv)
# ---- turned and swept shapes
def tube(pts,rad,m='gilt',seg=8,lst=dense,name='tube',flute=0,twist=0,closed=False):
    pts=[V(p) for p in pts]; N=len(pts); vv=[];ff=[];uv=[]; prev=None; d=0
    for i,p in enumerate(pts):
        t=((pts[(i+1)%N]-pts[i-1]) if closed else (pts[min(i+1,N-1)]-pts[max(i-1,0)])).normalized()
        if prev is None: prev=V((0,0,1)) if abs(t.z)<.9 else V((1,0,0))
        nr=(prev-t*prev.dot(t)).normalized(); prev=nr; bn=t.cross(nr); r=rad(i/(N-1)) if callable(rad) else rad
        if i: d+=(p-pts[i-1]).length
        for k in range(seg):
            a=2*pi*k/seg; rr=r*(1+(.16*math.cos(flute*a+twist*d) if flute else 0)); vv.append(p+nr*math.cos(a)*rr+bn*math.sin(a)*rr); uv.append((k/seg*r*6/1.6,d/1.6))
    for i in range(N if closed else N-1):
        for k in range(seg): j=(i+1)%N; ff.append((i*seg+k,i*seg+(k+1)%seg,j*seg+(k+1)%seg,j*seg+k))
    return mesh(name,vv,ff,m,uv,smooth=True,lst=lst)
def lathe(cx,cz,prof,m='gilt',seg=16,lst=dense,sq=False): # prof [(r,y)]
    vv=[];ff=[];uv=[]
    for r,y in prof:
        for k in range(seg):
            a=2*pi*(k+.5)/seg; q=r if not sq else r/max(abs(math.cos(a)),abs(math.sin(a)))
            vv.append((cx+q*math.cos(a),y,cz+q*math.sin(a))); uv.append((k/seg*r*6/1.6,y/1.6))
    for i in range(len(prof)-1):
        for k in range(seg): ff.append((i*seg+k,(i+1)*seg+k,(i+1)*seg+(k+1)%seg,i*seg+(k+1)%seg))
    return mesh('lathe',vv,ff,m,uv,smooth=not sq,lst=lst)
# piers: a core and four shafts, with ribs running up into the vault
pier=[]
for z in BAYS:
    for s in(-1,1):
        x=s*(W-.30)
        for dx,dz,r in[(0,0,.24),(-s*.25,0,.095),(0,.25,.095),(0,-.25,.095)]:
            lathe(x+dx,z+dz,[(r*1.5,0),(r*1.5,.18),(r*1.2,.26),(r*1.25,.32),(r,.38),(r,1.4),(r,2.6),(r,H0-.55),(r*1.12,H0-.5),(r*1.02,H0-.45),(r*1.35,H0-.2),(r*1.6,H0-.14),(r*1.6,H0)],'trim',14,pier)
        e=math.atan2(TOP-H0,VC)
        for off,r in((0,.13),(.17,.06),(-.17,.06)):
            tube([(s*(-VC+(VR-.10)*math.cos(e*i/18)),H0+(VR-.10)*math.sin(e*i/18),z+off) for i in range(19)],r,'trim',9,pier)
# mullions and lead in the windows
bars=[]
for w,to in [(q,f3) for q in WF]+[(q,l3) for q in WL]:
    cu=(w[0][0]+w[1][0])/2; a=(w[1][0]-w[0][0])/2; y0=w[0][1]; ys=w[2][1]; top=max(p[1] for p in w); dv=V((0,0,-.2)) if to is f3 else V((-.22,0,0))
    P=lambda u,v:tuple(V(to(u,v))+dv)
    tube([P(cu,y0),P(cu,(y0+ys)/2),P(cu,ys)],.035,'stone',6,bars)
    for sg in(-1,1): # two small lancets and a circle: simple tracery
        tube([P(cu+sg*(a/2+a/2*math.cos(t)),ys+a*.75*math.sin(t)) for t in[i/12*pi for i in range(13)]],.028,'stone',6,bars)
    cr=a*.36; tube([P(cu+cr*math.cos(t),ys+a*1.12+cr*math.sin(t)) for t in[i/20*2*pi for i in range(20)]],.026,'stone',6,bars,closed=True)
    y=y0+.42
    while y<ys: tube([P(cu-a,y),P(cu,y),P(cu+a,y)],.011,'stone',5,bars); y+=.42
# dais
for i,(hw,z_,h) in enumerate([(1.95,1.0,.14)]):
    y0=0; vv=[(-hw,y0,z_),(hw,y0,z_),(hw,h,z_),(-hw,h,z_),(-hw,h,-.9),(hw,h,-.9),(-hw,y0,-.9),(hw,y0,-.9)]
    for f in((0,1,2,3),(3,2,5,4),(1,7,5,2),(6,0,3,4)):
        q=[vv[k] for k in f]; quad('dais',*q,'trim',1.7)
# ---- the mirror
D=.24                       # the dais lifts everything
GA,GB,GY,AR,AC=.92,.52,2.10,1.2426,.3226    # keep in step with glassD in src/glsl.js
def half(off,n1=10,n2=34,n3=30): # right half of the outline, from bottom centre to the apex
    a=GA+off; P=[(a*i/n1,GB-off) for i in range(n1)]+[(a,GB-off+(GY-GB+off)*i/n2) for i in range(n2)]
    r=AR+off; e=math.acos(AC/r); return P+[(-AC+r*math.cos(e*i/n3),GY+r*math.sin(e*i/n3)) for i in range(n3+1)]
def path(off): P=half(off); return P+[(-x,y) for x,y in reversed(P[1:-1])]
def sweep(prof,name='rim',m='gilt'):
    rings=[path(o) for o,_ in prof]; N=len(rings[0]); k=len(prof); vv=[(rings[j][i][0],rings[j][i][1],prof[j][1]) for i in range(N) for j in range(k)]
    ff=[(i*k+j,i*k+j+1,((i+1)%N)*k+j+1,((i+1)%N)*k+j) for i in range(N) for j in range(k-1)]; mesh(name,vv,ff,m,smooth=True,lst=dense)
# bevel, bead bed, cove, raised flat band for the inscription, ogee, back
sweep([(-.012,-.03),(-.012,.015),(.0,.03),(.012,.022)]); sweep([(.012,.018),(.035,.012),(.058,.018)]); sweep([(.058,.018),(.064,.05),(.075,.062),(.086,.05),(.092,.035)])
sweep([(.092,.035),(.10,.052),(.112,.058),(.232,.066),(.244,.06),(.250,.045)]); sweep([(.250,.045),(.262,.085),(.285,.10),(.308,.085),(.318,.05),(.335,.045),(.352,.02),(.352,-.16)])
def ball(p,r,seg=8,sx=1,sy=1,sz=1,lst=dense):
    vv=[];ff=[]; rg=5
    for i in range(rg+1):
        th=pi*i/rg
        for k in range(seg): a=2*pi*k/seg; vv.append((p[0]+r*sx*math.sin(th)*math.cos(a),p[1]+r*sy*math.cos(th),p[2]+r*sz*math.sin(th)*math.sin(a)))
    for i in range(rg):
        for k in range(seg): ff.append((i*seg+k,i*seg+(k+1)%seg,(i+1)*seg+(k+1)%seg,(i+1)*seg+k))
    return mesh('ball',vv,ff,'gilt',smooth=True,lst=lst)
def along(off,step,y0=-9,y1=9):
    P=path(off); P.append(P[0]); out=[]; d=0; nx=step/2
    for i in range(1,len(P)):
        a,b=V((*P[i-1],0)),V((*P[i],0)); L_=(b-a).length
        while d+L_>nx:
            p=a+(b-a)*((nx-d)/L_); t=(b-a).normalized()
            if y0<p.y<y1: out.append((p,t,V((t.y,-t.x,0))))
            nx+=step
        d+=L_
    return out
for p,t,nn in along(.035,.043): ball((p.x,p.y,.026),.0165,7)
def leaf(p,t,n,s,curl=.5,wide=1.,lst=dense): # acanthus: lobed blade with a raised rib, curling forward
    b=t.cross(n).normalized(); n=b.cross(t).normalized(); vv=[];ff=[]; K=13
    for i in range(K):
        u=i/(K-1); w=(.30*max(0,math.sin(pi*min(1,u*1.02)))**.7+.07*abs(math.sin(u*pi*3.5)))*wide*(1-u*.35)+.012; an=curl*2.6*u*u; q=p+(t*(math.sin(an+1e-4)/(2.6*curl+1e-4) if False else u*math.cos(an*.55))+n*(u*math.sin(an*.75)))*s
        for k,(c,h) in enumerate([(-1,.02),(-.55,.055),(0,.10),(.55,.055),(1,.02)]): vv.append(q+b*(c*w*s)+n*(h*s*(1-u*.5)))
    for i in range(K-1):
        for k in range(4): ff.append((i*5+k,i*5+k+1,(i+1)*5+k+1,(i+1)*5+k))
    return mesh('leaf',vv,ff,'gilt',smooth=True,lst=lst)
F=V((0,0,1))
# crockets climbing the arch, small leaves between them, a running leaf border on the outer ogee
for p,t,nn in along(.345,.235,GY+.05):
    if abs(p.x)<.09: continue
    up=t if (t.y>0) else -t; q=V((p.x,p.y,.0))
    leaf(q,(nn*.95+up*.35).normalized(),(F*.55-up*.6).normalized(),.20,.75); leaf(q+V((0,0,.03)),(nn*.6+up*.9).normalized(),(F-nn*.2).normalized(),.13,.6); ball((q+nn*.02+F*.045),.022)
for p,t,nn in along(.285,.075): leaf(V((p.x,p.y,.088)),(t+nn*.25).normalized(),(F).normalized(),.075,.3,.9)
# pilasters: twisted columns with capitals, pinnacles and leaves
for s in(-1,1):
    x=s*(GA+.50); z=.0
    lathe(x,z,[(.17,.14),(.17,.17),(.15,.18),(.15,.20),(.125,.23),(.135,.27),(.105,.31)],'gilt',4,sq=True)
    lathe(x,z,[(.115,.31),(.12,.34),(.10,.37),(.105,.40),(.085,.43)],'gilt',18)
    tube([(x,.43+i*.036,z) for i in range(46)],lambda u:.078*(1-.12*u),'gilt',24,flute=6,twist=9*s)
    cy=.43+45*.036
    lathe(x,z,[(.07,cy-.02),(.09,cy),(.078,cy+.02),(.082,cy+.12),(.125,cy+.18),(.135,cy+.20),(.135,cy+.235)],'gilt',18)
    for k in range(8):
        a=2*pi*(k+.5)/8; dr=V((math.cos(a),0,math.sin(a))); leaf(V((x,cy+.02,z))+dr*.075,V((0,1,0)),dr,.17,.85,.8)
    y=cy+.235; lathe(x,z,[(.145,y),(.145,y+.05),(.12,y+.07)],'gilt',4,sq=True)
    # pinnacle: a small gabled house with a spire
    lathe(x,z,[(.10,y+.07),(.10,y+.34),(.125,y+.36),(.125,y+.39),(.085,y+.42)],'gilt',4,sq=True)
    lathe(x,z,[(.085,y+.42),(.045,y+.72),(.012,y+1.02)],'gilt',8)
    for j in range(4):
        for k in range(4):
            a=pi/4+k*pi/2; r=.078-.017*j; dr=V((math.cos(a),0,math.sin(a))); leaf(V((x,y+.46+j*.13,z))+dr*r,(V((0,.6,0))+dr).normalized(),(V((0,1,0))-dr*.3).normalized(),.075-.008*j,.8)
    ball((x,y+1.03,z),.034,10); leaf(V((x,y+1.05,z)),V((0,1,0)),F,.10,.1)
    # little lancet carved into the pinnacle's face, and brackets joining column and frame
    tube([(x+.055*math.cos(t)*1,y+.22+.09*math.sin(t),.102) for t in[i/10*pi for i in range(11)]],.009,seg=6)
    for t in(-1,1): tube([(x+t*.055,y+.11,.102),(x+t*.055,y+.22,.102)],.009,seg=6)
    for yy in(.95,1.75): tube([(s*(GA+.33),yy+.10*math.sin(t),.02) if False else (s*(GA+.35+.07*(1-math.cos(t))/1),yy+.07*math.sin(t*2),.03) for t in[i/12*pi/2 for i in range(13)]],.016,seg=8)
    # volutes at the springing
    pts=[]
    for i in range(46): t=i/45; a=t*4.2*pi; r=.13*(1-t)**1.1+.012; pts.append((s*(GA+.36+.02)+s*(.13-r*math.cos(a)),GY+.02+r*math.sin(a),.05+.03*t))
    tube(pts,lambda u:.022*(1-.45*u),seg=8)
# moon phases set into the crown of the arch
def disc(cx,cy,z,r,ph):
    tube([(cx+r*1.14*math.cos(t),cy+r*1.14*math.sin(t),z) for t in[i/28*2*pi for i in range(28)]],r*.13,seg=7,closed=True)
    n=20; vv=[];ff=[]
    for i in range(n+1):
        t=-pi/2+pi*i/n; x1=r*math.cos(t); x0=x1*ph; vv+=[(cx+x0,cy+r*math.sin(t),z+.004),(cx+(x0+x1)/2,cy+r*math.sin(t),z+.004+r*.32*math.cos(t)),(cx+x1,cy+r*math.sin(t),z+.004)]
    for i in range(n): ff+=[(i*3,i*3+1,i*3+4,i*3+3),(i*3+1,i*3+2,i*3+5,i*3+4)]
    mesh('moon',vv,ff,'gilt',smooth=True,lst=dense)
AP=GY+math.sqrt((AR+.352)**2-AC**2)    # outer apex
def star(cx,cy,z,r,k=8,r2=.42):
    vv=[(cx,cy,z+r*.30)];ff=[]
    for i in range(2*k): a=pi/2+pi*i/k; q=r if i%2==0 else r*r2; q*=(1 if i%4==0 else .72 if i%2==0 else 1); vv.append((cx+q*math.cos(a),cy+q*math.sin(a),z))
    for i in range(2*k): ff.append((0,1+i,1+(i+1)%(2*k)))
    mesh('star',vv,ff,'gilt',lst=dense)
# crest: a crescent lying on its back with a star above it
cy=AP+.30; n=26; vv=[];ff=[]; Ro=.225
for i in range(n+1):
    t=pi*1.12*(i/n)-pi*1.06; w=max(0,math.sin(pi*i/n))**.8*.085+.004; c=V((math.cos(t),math.sin(t),0))
    for k in range(8): a=2*pi*k/8; vv.append(V((0,cy,.02))+c*(Ro-w*.5+w*.5*math.cos(a))+F*(w*.38*math.sin(a)))
for i in range(n):
    for k in range(8): ff.append((i*8+k,i*8+(k+1)%8,(i+1)*8+(k+1)%8,(i+1)*8+k))
mesh('crescent',vv,ff,'gilt',smooth=True,lst=dense); star(0,cy+.07,.02,.155); 
lathe(0,.0,[(.05,AP-.04),(.075,AP+.0),(.045,AP+.03),(.06,AP+.06),(.02,cy-Ro+.01)],'gilt',14)
for s in(-1,1):
    leaf(V((s*.03,AP-.02,.05)),V((s*.9,.5,0)).normalized(),F,.26,.55); leaf(V((s*.02,AP+.0,.04)),V((s*.35,1,0)).normalized(),F,.19,.4)
    disc(s*.40,GY+math.sqrt((AR+.52)**2-(.40+AC)**2)+.05,.03,.075,.35 if s>0 else -.2)
# plinth: stepped base with a leaf frieze
def slab(x,y0,y1,z0,z1,b=.012):
    P=[(y0,z1),(y1-b,z1),(y1,z1-b),(y1,z0)]
    for i in range(3): (ya,za),(yb,zb)=P[i],P[i+1]; mesh('slab',[(-x,ya,za),(x,ya,za),(x,yb,zb),(-x,yb,zb)],[(0,1,2,3)],'gilt',lst=dense)
    for s in(-1,1): mesh('slab',[(s*x,y0,z0),(s*x,y0,z1),(s*x,y1,z1-b),(s*x,y1,z0)],[(0,1,2,3)],'gilt',lst=dense)
slab(GA+.70,.14,.19,-.24,.22); slab(GA+.64,.19,.235,-.2,.18)
# lift the mirror onto the dais
for o in dense: o.data.transform(Matrix.Translation(B(0,0,0)))
dense+=bars+pier
# ---- props pushed against the walls
def prop(name,x,y,z,h,ry=0,lim=5000,rx=0,lst=dense):
    pre=set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{R}/raw/ph/{name}/{name}.gltf'); new=[o for o in bpy.data.objects if o not in pre]; ms=[o for o in new if o.type=='MESH']; bpy.ops.object.select_all(action='DESELECT')
    for o in ms: o.select_set(True); mw=o.matrix_world.copy(); o.parent=None; o.matrix_world=mw
    for o in new:
        if o.type!='MESH': bpy.data.objects.remove(o,do_unlink=True)
    bpy.context.view_layer.objects.active=ms[0]
    if len(ms)>1: bpy.ops.object.join()
    o=bpy.context.view_layer.objects.active; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True); o.name=name
    co=[v.co for v in o.data.vertices]; mn=V([min(c[i] for c in co) for i in range(3)]); mx=V([max(c[i] for c in co) for i in range(3)]); s=h/(mx-mn).z; print('PROP',name,[round(v,2) for v in(mx-mn)],len(o.data.polygons))
    o.data.transform(Matrix.Translation(-V(((mn.x+mx.x)/2,(mn.y+mx.y)/2,mn.z)))); o.data.transform(Matrix.Scale(s,4)); o.data.transform(Matrix.Rotation(rx,4,'X')); lo=min(v.co.z for v in o.data.vertices); o.data.transform(Matrix.Translation((0,0,-lo)))
    o.matrix_world=Matrix.Translation(B(x,y,z))@Matrix.Rotation(ry,4,'Z'); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    if len(o.data.polygons)>lim: m=o.modifiers.new('d','DECIMATE'); m.ratio=lim/len(o.data.polygons); bpy.ops.object.modifier_apply(modifier='d')
    while len(o.data.uv_layers)>1: o.data.uv_layers.remove(o.data.uv_layers[-1])
    o.data.uv_layers[0].name='UVMap'; lst.append(o); return o
prop('gothic_statue',-3.2,0,-.55,1.9,.55); prop('gothic_statue',3.2,0,-.55,1.9,-.55)
L_=[]; prop('wooden_lantern_01',0,20,0,.34,0,3500,lst=L_); L2=[]; prop('WoodenChair_01',0,20,0,1.42,0,7000,lst=L2); prop('brass_goblets',2,20,0,.2,0,9000,lst=L2); prop('dutch_ship_medium',0,20,0,.6,0,15000,lst=L2)
# ---- lights
sc=bpy.context.scene; sc.render.engine='CYCLES'; sc.cycles.device='GPU'
p=bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type='METAL'; p.get_devices(); [setattr(d,'use',True) for d in p.devices]
sc.cycles.samples=48 if Q else 300; sc.cycles.max_bounces=5; sc.world=bpy.data.worlds.new('w'); sc.world.use_nodes=True; sc.world.node_tree.nodes['Background'].inputs[0].default_value=(0,0,0,1); sc.world.light_settings.distance=.35
def light(n,t,loc,e,aim,**k):
    l=bpy.data.lights.new(n,t); l.energy=e; [setattr(l,a,b) for a,b in k.items()]; o=bpy.data.objects.new(n,l); o.location=B(*loc); o.rotation_euler=B(*aim).to_track_quat('-Z','Y').to_euler(); bpy.context.collection.objects.link(o); return o
mi=light('mirror','AREA',(0,1.85,.10),60,(0,0,1),shape='RECTANGLE',size=1.7,size_y=2.6)
MD=(.62,-.62,.48); moon=[light('moon','SUN',(0,0,0),8,MD,angle=.010)]
for s in(-1,1): moon.append(light('sky','AREA',(s*2.45,3.1,Z0-.5),26,(0,-.25,1),shape='RECTANGLE',size=1.0,size_y=3.4))
for z in(2.9,6.3,9.7): moon.append(light('sky','AREA',(-W-.55,2.7,z),30,(1,-.3,0),shape='RECTANGLE',size=1.2,size_y=2.6))
moon.append(light('fill','AREA',(2.6,3.6,3.4),22,(-.75,-.45,-1),shape='DISK',size=1.6))   # keeps the gold readable on its dark side
def join(L,name):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in L]; bpy.context.view_layer.objects.active=L[0]; bpy.ops.object.join(); L[0].name=name; return L[0]
A=join(arch,'arch'); Dn=join(dense,'dense')
lm=A.data.uv_layers.new(name='lm'); A.data.uv_layers.active=lm; bpy.ops.object.select_all(action='DESELECT'); A.select_set(True); bpy.context.view_layer.objects.active=A
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=.6,island_margin=.003,area_weight=0,scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
S=1024 if Q else 2048; img=bpy.data.images.new('bake',S,S,float_buffer=True)
for m in A.data.materials: t=m.node_tree.nodes.new('ShaderNodeTexImage'); t.image=img; m.node_tree.nodes.active=t; t.select=True
att=Dn.data.color_attributes.new('Col','FLOAT_COLOR','POINT'); Dn.data.color_attributes.active_color=att; Dn.data.color_attributes.render_color_index=Dn.data.color_attributes.active_color_index
ch=np.zeros((S,S,3),np.float32); vc=np.zeros((len(Dn.data.vertices),3),np.float32); bk=sc.render.bake; bk.use_pass_direct=True; bk.use_pass_indirect=True; bk.use_pass_color=False; bk.margin=6
for k,(typ,on) in enumerate([('AO',[]),('DIFFUSE',[mi]),('DIFFUSE',moon)]):
    for o in [mi]+moon: o.hide_render=o not in on
    sc.world.light_settings.distance=1.6
    for ob,target in((A,'IMAGE_TEXTURES'),(Dn,'VERTEX_COLORS')):
        if ob is Dn: sc.world.light_settings.distance=.22
        moon[-1].hide_render=not(ob is Dn and moon[-1] in on)   # the fill is for the gold only, not for the walls
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active=ob; bk.target=target; bpy.ops.object.bake(type=typ,target=target,use_clear=True)
        if ob is A: p=np.empty(S*S*4,np.float32); img.pixels.foreach_get(p); ch[...,k]=p.reshape(S,S,4)[...,:3].mean(2)
        else: p=np.empty(len(vc)*4,np.float32); att.data.foreach_get('color',p); vc[:,k]=p.reshape(-1,4)[:,:3].mean(1)
    print('BAKED',k,ch[...,k].mean(),np.percentile(ch[...,k],99),vc[:,k].mean())
sc_=[1.]+[float(np.percentile(ch[...,k],99.5)) for k in(1,2)]; enc=lambda a:np.sqrt(np.clip(a/np.array(sc_),0,1))
o=bpy.data.images.new('lm',S,S); o.colorspace_settings.name='Non-Color'; o.pixels.foreach_set(np.dstack([enc(ch),np.ones((S,S))]).astype(np.float32).ravel()); o.filepath_raw=R+'/tmp/lm.png'; o.file_format='PNG'; o.save()
Dn.data.color_attributes['Col'].data.foreach_set('color',np.hstack([enc(vc),np.ones((len(vc),1))]).astype(np.float32).ravel())
json.dump(dict(scale=sc_,moon=MD,windows=[dict(p=[list(f3(*q)) for q in w]) for w in WF]+[dict(p=[list(l3(*q)) for q in w]) for w in WL]),open(R+'/src/hall.json','w'))
for m in A.data.materials:
    for nd in list(m.node_tree.nodes):
        if nd.type=='TEX_IMAGE': m.node_tree.nodes.remove(nd)
def out(L,f):
    bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in L]; bpy.ops.export_scene.gltf(filepath=f'{R}/tmp/{f}.glb',use_selection=True,export_format='GLB',export_yup=True,export_apply=False,export_vertex_color='ACTIVE',export_all_vertex_colors=False,export_active_vertex_color_when_no_material=True)
out([A,Dn],'hall')
def ground(o):
    if 'goblet' in o.name: # keep one of the three cups
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.separate(type='LOOSE'); bpy.ops.object.mode_set(mode='OBJECT')
        ps=[q for q in bpy.context.selected_objects]; xs=[sum(v.co.x for v in q.data.vertices)/len(q.data.vertices) for q in ps]; big=max(range(len(ps)),key=lambda i:len(ps[i].data.vertices)); c=xs[big]; keep=[q for q,x in zip(ps,xs) if abs(x-c)<.06]
        for q in ps:
            if q not in keep: bpy.data.objects.remove(q,do_unlink=True)
        bpy.ops.object.select_all(action='DESELECT'); [q.select_set(True) for q in keep]; bpy.context.view_layer.objects.active=keep[0]
        if len(keep)>1: bpy.ops.object.join()
        o=keep[0]; o.name='goblet'
    co=[v.co for v in o.data.vertices]; mn=V([min(c[i] for c in co) for i in range(3)]); mx=V([max(c[i] for c in co) for i in range(3)]); o.data.transform(Matrix.Translation(-V(((mn.x+mx.x)/2,(mn.y+mx.y)/2,mn.z)))); print('THING',o.name,[round(v,3) for v in(mx-mn)]); return o
out([ground(o) for o in L_],'lantern'); out([ground(o) for o in L2],'things'); print('DONE',len(A.data.polygons),len(Dn.data.polygons))
