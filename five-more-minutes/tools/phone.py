# Builds the phone: a macro mesh, one mesh per key, and two front-projected maps (normal+cavity, paint masks).
# Run: blender -b --python tools/phone.py -- <work dir>
import bpy, numpy as np, json, sys, os
OUT=sys.argv[-1]; HERE=os.path.dirname(os.path.abspath(__file__))
W,H=1024,2304; MM=.05                                   # 0.05 mm per texel
px=lambda a:np.array([[(x-332)/12.9,(750-y)/12.9] for x,y in a],float)
def spline(p,n=10):                                     # closed Catmull-Rom
    p=np.array(p,float);N=len(p);o=[]
    for i in range(N):
        a,b,c,d=p[i-1],p[i],p[(i+1)%N],p[(i+2)%N]
        for t in np.arange(n)/n:o.append(.5*(2*b+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
    return np.array(o)
mir=lambda r:r+[(664-x,y) for x,y in r[::-1] if abs(x-332)>1]
def rnd(poly,r,n=6):                                    # polygon with rounded corners
    o=[];p=np.array(poly,float)
    for i in range(len(p)):
        a,b,c=p[i-1],p[i],p[(i+1)%len(p)];u=(a-b)/np.linalg.norm(a-b);v=(c-b)/np.linalg.norm(c-b)
        A,C=b+u*r,b+v*r
        for t in np.linspace(0,1,n):o.append((1-t)**2*A+2*t*(1-t)*b+t*t*C)
    return np.array(o)
outline=spline(px(mir([(332,13),(450,18),(535,35),(584,68),(606,125),(616,250),(628,450),(637,650),(640,850),(636,1050),(626,1250),(610,1390),(588,1446),(545,1474),(460,1486),(332,1490)])))
ringo=spline(px(mir([(332,20),(440,25),(528,42),(564,76),(577,135),(593,260),(611,400),(619,520),(615,630),(594,720),(556,806),(500,882),(425,945),(332,976)])))
panel=spline(px(mir([(332,30),(430,34),(512,46),(542,76),(554,135),(570,270),(585,400),(589,500),(580,610),(553,690),(508,748),(452,783),(390,777),(332,774)])))
window=rnd(px([(107,401),(557,401),(545,714),(119,714)]),.9)
navi=spline(px([(206,797),(262,785),(332,780),(402,785),(460,797),(405,832),(332,846),(260,832)]),8)
ckey=rnd(px([(140,811),(236,873),(197,925),(150,888),(110,836)]),.55)
scr=rnd(px([(369,880),(440,868),(534,807),(554,830),(502,892),(446,935),(381,963)]),.55)
def ell(cx,cy,a,b,deg,n=56):
    t=np.linspace(0,2*np.pi,n,endpoint=False);s,c=np.sin(-np.radians(deg)),np.cos(np.radians(deg))
    x,y=a/12.9*np.cos(t),b/12.9*np.sin(t);o=px([(cx,cy)])[0];return np.stack([o[0]+x*c-y*s,o[1]+x*s+y*c],1)
keys=[('navi',navi),('c',ckey),('scroll',scr)]
for n,cx,cy,d in [('1',150,1013,15),('2',331,1037,0),('3',514,1010,-15),('4',159,1119,15),('5',331,1143,0),('6',508,1117,-15),('7',161,1224,15),('8',331,1251,0),('9',502,1223,-15),('*',167,1327,15),('0',331,1355,0),('#',497,1327,-15)]:
    keys.append((n,ell(cx,cy,60 if d else 62,35,d)))
def sdf(P,poly):
    shp=P.shape[:-1];P=P.reshape(-1,2).astype(np.float32);A=poly.astype(np.float32);B=np.roll(A,-1,0);out=np.empty(len(P),np.float32)
    for k in range(0,len(P),40000):
        p=P[k:k+40000,None];e=(B-A)[None];w=p-A[None];t=np.clip((w*e).sum(-1)/((e*e).sum(-1)+1e-12),0,1)
        q=w-e*t[...,None];d=np.sqrt((q*q).sum(-1).min(1))
        c1=(A[None,:,1]>p[...,1])!=(B[None,:,1]>p[...,1]);xi=(B-A)[None,:,0]*(p[...,1]-A[None,:,1])/((B-A)[None,:,1]+1e-12)+A[None,:,0]
        ins=((c1&(p[...,0]<xi)).sum(1)%2)==1;out[k:k+40000]=np.where(ins,-d,d)
    return out.reshape(shp)
xs=(np.arange(W)+.5-W/2)*MM;ys=(H/2-np.arange(H)-.5)*MM
def grid(poly,pad=None):
    if pad is None:                                     # whole map at half rate, then bilinear
        gx=(np.arange(W//2)+.5-W/4)*MM*2;gy=(H/4-np.arange(H//2)-.5)*MM*2
        s=sdf(np.stack(np.meshgrid(gx,gy),-1),poly);s=np.repeat(np.repeat(s,2,0),2,1)
        q=np.pad(s,1,'edge');s=(q[1:-1,1:-1]*2+q[1:-1,2:]+q[1:-1,:-2])/4;q=np.pad(s,1,'edge');return (q[1:-1,1:-1]*2+q[2:,1:-1]+q[:-2,1:-1])/4
    lo,hi=poly.min(0)-pad,poly.max(0)+pad;i=np.where((xs>lo[0])&(xs<hi[0]))[0];j=np.where((ys>lo[1])&(ys<hi[1]))[0]
    s=np.full((H,W),9,np.float32);s[j[0]:j[-1]+1,i[0]:i[-1]+1]=sdf(np.stack(np.meshgrid(xs[i],ys[j]),-1),poly);return s
ss=lambda a,b,x:(lambda t:t*t*(3-2*t))(np.clip((x-a)/(b-a),0,1))
g=lambda x,s:np.exp(-(x/s)**2)
# macro form, mm above the seam
def front0(x,y):return 9.6-.0052*x*x-.00052*(y+6)**2-.9*ss(20,57,y)-.5*ss(-38,-58,y)
def drop(e,a,b):q=1-np.clip(e/a,0,1);return b*(1-np.sqrt(np.clip(1-q**2.3,0,1)))
def back0(x,y):return -10.6+.0045*x*x+.0011*np.maximum(0,np.abs(y+4)-22)**2
def zf(x,y,e):return front0(x,y)-drop(e,6.2,7.0)
def zb(x,y,e):return back0(x,y)+drop(e,7.5,7.6)
def blur(a,mm):
    r=int(mm/MM*2.5)+1;k=np.exp(-.5*(np.arange(-r,r+1)*MM/mm)**2);k/=k.sum()
    def f(a):                                           # one pass along rows, whole array per tap
        p=np.pad(a.astype(np.float32),((0,0),(r,r)),'edge');n=a.shape[1];o=np.zeros(a.shape,np.float32)
        for i,w in enumerate(k):o+=np.float32(w)*p[:,i:i+n]
        return o
    return f(f(a).T).T
def img(path):
    i=bpy.data.images.load(path);i.colorspace_settings.name='Non-Color';w,h=i.size;a=np.empty(w*h*4,np.float32);i.pixels.foreach_get(a);return a.reshape(h,w,4)[::-1]
ink=img(OUT+'/ink.png')[:H,:W,0]
X,Y=np.meshgrid(xs,ys);dO,dR,dP,dW=grid(outline),grid(ringo),grid(panel),grid(window)
D=np.zeros((H,W),np.float32)
D+=.28*(1-ss(-.35,.0,dR))-.34*g(dR-.03,.10)+.22*(1-ss(-.9,0,dP))-.42*g(dP-.02,.10)   # ring sits proud, panel pillows, seams cut in
ch=np.hypot(X,Y-np.clip(Y,(750-218)/12.9,(750-58)/12.9))-1.05                       # earpiece channel
D-=.55*(1-ss(-.7,.25,ch))
for p in (62,100,139,178,215):D-=1.3*(1-ss(.72,1.0,np.hypot(X/1.15,(Y-(750-p)/12.9)/.62)))
q=np.maximum(np.abs(X-.04)-7.55,np.abs(Y-(750-305)/12.9)-1.58);D-=.32*(1-ss(-.06,.06,q))
D+=.2*blur(ink,.05)*(q<0)
D-=.5*g(dW-.05,.11)
dK=np.full((H,W),9,np.float32);keyh=np.zeros_like(D)
def dome(dk,name):
    e=np.clip(-dk/(1.15 if name not in('navi','c','scroll') else .7),0,1);return (.95 if name not in('navi','c','scroll') else .55)*np.sqrt(np.clip(1-(1-e)**2,0,1))
for n,p in keys:
    k=grid(p,2.5);ins=k<0;keyh=np.where(ins,dome(k,n)+(0 if n.isalpha() else .03),keyh);dK=np.minimum(dK,k)
D=np.where(dK<0,keyh+np.where(dP<.6,.1,.0),D+.16*g(dK-.95,.5)*(1-ss(-21,-18,Y))-1.5*(1-ss(.16,.34,dK)))
for p in (312,350):D+=.16*(1-ss(.1,.28,np.hypot(X-(p-332)/12.9,Y-(750-1195)/12.9)))
e=np.maximum(-dO,0);Hh=front0(X,Y)-drop(e,6.2,7.0)+D
gy,gx=np.gradient(blur(Hh,.045),MM);nx,ny=-gx,gy;L=np.sqrt(nx*nx+ny*ny+1);nx/=L;ny/=L
cav=np.clip(1-sum(w*np.clip(blur(D,s)-D,0,9)/c for w,s,c in((.5,.15,.35),(.45,.5,.6),(.3,1.3,.7))),0,1)
save=lambda n,c:None
def write(name,chs):
    a=np.ones((H,W,4),np.float32)
    for i,c in enumerate(chs):a[...,i]=np.clip(c,0,1)
    im=bpy.data.images.new(name,W,H,alpha=False);im.colorspace_settings.name='Non-Color';im.pixels.foreach_set(a[::-1].ravel());im.filepath_raw=OUT+'/'+name+'.png';im.file_format='PNG';im.save()
aa=lambda d:np.clip(.5-d/(MM*1.4),0,1)
write('phone_n',[nx*.5+.5,ny*.5+.5,cav]);write('phone_m',[aa(dR)*(1-aa(dP)),aa(dK),ink])
# meshes
def body():
    n=180;m=np.linspace(0,1,len(outline)+1);o=np.vstack([outline,outline[:1]]);seg=np.r_[0,np.cumsum(np.linalg.norm(np.diff(o,axis=0),axis=1))]
    t=np.linspace(0,seg[-1],n,endpoint=False);ol=np.stack([np.interp(t,seg,o[:,k]) for k in(0,1)],1);c=np.array([0,-.5])
    V=[];rows=[]
    S=1-np.r_[0,.0025,.01,.022,.04,.065,.1,.14,.19,.26,.35,.46,.58,.7,.82,.92]
    for s in S[::-1]:p=c+(ol-c)*s;rows.append(np.c_[p,zf(p[:,0],p[:,1],-np.minimum(sdf(p,outline),0))])
    side=[rows[-1][:,2],zb(ol[:,0],ol[:,1],np.zeros(n))]
    for f,ins in((.35,0),(.52,0),(.535,.22),(.565,.22),(.58,0),(.75,0)):
        p=c+(ol-c)*(1-ins/40);rows.append(np.c_[p,side[0]*(1-f)+side[1]*f])
    for s in S:p=c+(ol-c)*s;rows.append(np.c_[p,zb(p[:,0],p[:,1],-np.minimum(sdf(p,outline),0))])
    V=np.vstack(rows);R=len(rows);F=[]
    for r in range(R-1):
        for i in range(n):
            a,b=r*n+i,r*n+(i+1)%n;d,e_=a+n,b+n;F+= [(a,d,b),(b,d,e_)]
    top=len(V);V=np.vstack([V,[c[0],c[1],zf(*c,20.)],[c[0],c[1],zb(*c,20.)]])
    for i in range(n):F+=[(top,i,(i+1)%n),(top+1,(R-1)*n+(i+1)%n,(R-1)*n+i)]
    return V,np.array(F)
def key(name,poly):
    n=len(poly);c=poly.mean(0);rows=[]
    for s in (.25,.5,.7,.84,.92,.97,1):
        p=c+(poly-c)*s;d=np.minimum(sdf(p,poly),0);z=front0(p[:,0],p[:,1])+dome(d,name)+.1;rows.append(np.c_[p,z])
    for dz in(.5,2.2):q=rows[6].copy();q[:,2]-=dz;rows.append(q)
    V=np.vstack(rows);F=[]
    for r in range(len(rows)-1):
        for i in range(n):a,b=r*n+i,r*n+(i+1)%n;F+=[(a,a+n,b),(b,a+n,b+n)]
    V=np.vstack([V,[c[0],c[1],front0(*c)+dome(sdf(c[None],poly),name)[0]+.1]]);F+=[(len(V)-1,i,(i+1)%n) for i in range(n)]
    return V,np.array(F)
def normals(V,F):
    f=np.cross(V[F[:,1]]-V[F[:,0]],V[F[:,2]]-V[F[:,0]]);N=np.zeros_like(V)
    for k in range(3):np.add.at(N,F[:,k],f)
    return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
blob=b'';head=[]
for n,(V,F) in [('body',body())]+[(n,key(n,p)) for n,p in keys]:
    N=normals(V,F)
    vol=(np.cross(V[F[:,0]],V[F[:,1]])*V[F[:,2]]).sum()
    if (vol if n=='body' else N[-1,2])<0:F=F[:,::-1];N=-N
    head.append(dict(n=n,v=len(V),i=len(F)*3,o=len(blob),c=[round(float(q),3) for q in V.mean(0)]))
    blob+=V.astype('<f4').tobytes()+N.astype('<f4').tobytes()+F.astype('<u4').tobytes()
open(OUT+'/phone.bin','wb').write(blob);json.dump(head,open(OUT+'/phone.json','w'));print('OK',len(blob),[(h['n'],h['i']//3) for h in head][:3],'zmin',body()[0][:,2].min(),'window front z',front0(0,15.))
