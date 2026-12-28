# HDRI -> what the mirror needs: a 110x80 degree crop around the sun, SH ambient, sun direction. Run in Blender (numpy).
import bpy,numpy as np,json,math,os,sys
names=sys.argv[sys.argv.index('--')+1:]
os.makedirs('tmp/w',exist_ok=True); os.makedirs('public/a',exist_ok=True)
info=json.load(open('tmp/worlds.json')) if os.path.exists('tmp/worlds.json') else {}
for a in names:
    n,yaw=(a.split(':')+[None])[:2]
    im=bpy.data.images.load(os.path.abspath(f'raw/hdr/{n}.hdr')); W,H=im.size
    px=np.empty(W*H*4,np.float32); im.pixels.foreach_get(px); px=px.reshape(H,W,4)[::-1,:,:3]  # top row first
    s=8; lo=px[:H//s*s,:W//s*s].reshape(H//s,s,W//s,s,3).mean((1,3)); h,w=lo.shape[:2]
    L=lo.sum(2); up=L[:int(h*.53)]; i=np.argmax(up); sy,sx=divmod(i,w)
    sunaz=(sx+.5)/w*360; sunel=90-(sy+.5)/h*180
    c=sunaz if yaw in(None,'') else float(yaw)
    # SH order 2 of everything except the sun disc, in a frame where the crop centre is -Z
    th=(np.arange(h)+.5)/h*np.pi; ph=((np.arange(w)+.5)/w*360-c)*np.pi/180
    T,P=np.meshgrid(th,ph,indexing='ij'); x=np.sin(T)*np.sin(P); y=np.cos(T); z=-np.sin(T)*np.cos(P)
    dw=np.sin(T)*(np.pi/h)*(2*np.pi/w); m=np.minimum(lo,np.percentile(lo,99.5))
    B=[0.282095+0*x,.488603*y,.488603*z,.488603*x,1.092548*x*y,1.092548*y*z,.315392*(3*y*y-1),1.092548*x*z,.546274*(x*x-z*z)]
    sh=[[float((m[...,k]*b*dw).sum()) for k in range(3)] for b in B]
    az,el0,el1=44,-40,40; cw,ch=2048,int(2048*80/88)
    aa=(np.linspace(-az,az,cw)+c)/360*W; ee=(90-np.linspace(el1,el0,ch))/180*H
    xi=np.floor(aa).astype(int); yi=np.clip(np.floor(ee).astype(int),0,H-2); fx=(aa-xi)[None,:,None]; fy=(ee-yi)[:,None,None]
    g=lambda j,i:px[j][:,i%W]
    crop=(g(yi,xi)*(1-fx)+g(yi,xi+1)*fx)*(1-fy)+(g(yi+1,xi)*(1-fx)+g(yi+1,xi+1)*fx)*fy
    hy=int(ch*el1/(el1-el0)); expo=.42/np.median(crop[int(hy*.55):hy].mean(2)); crop=crop*expo
    if n=='spruit_sunrise': # overhead power lines: vertical median over the sky to the right of the sun
        r1=int(ch*(el1-4.2)/(el1-el0)); x0=int(cw*(az+1.5)/(2*az)); reg=crop[:r1+20,x0:]; med=np.median(np.stack([np.roll(reg,k,0) for k in range(-20,21,2)]),0); a_=np.clip((r1-np.arange(r1))/20,0,1)[:,None,None]*np.clip(np.arange(cw-x0)/20,0,1)[None,:,None]; crop[:r1,x0:]=med[:r1]*a_+reg[:r1]*(1-a_)
    lum=crop.mean(2,keepdims=True); k=np.clip((lum-1.2)/2.5,0,1); crop=crop*(1-k)+lum*np.array([1.12,1.0,.80])*k  # clipped suns go to warm white
    enc=np.clip(np.clip(crop/4,0,1)**(1/2.2)+(np.random.rand(ch,cw,1)-.5)/255,0,1)   # gamma 2.2 over 0..4, dithered; the sun itself is added in the shader
    out=bpy.data.images.new('o',cw,ch,float_buffer=False); out.colorspace_settings.name='Non-Color'
    out.pixels.foreach_set(np.dstack([enc,np.ones((ch,cw))])[::-1].astype(np.float32).ravel()); out.filepath_raw=os.path.abspath(f'tmp/w/{n}.png'); out.file_format='PNG'; out.save()
    tm=1-np.exp(-crop*1.3); out.pixels.foreach_set(np.dstack([np.clip(tm,0,1)**(1/2.2),np.ones((ch,cw))])[::-1].astype(np.float32).ravel()); out.filepath_raw=os.path.abspath(f'tmp/hdr/{n}.png'); out.save()
    info[n]=dict(sh=[[v*float(expo) for v in q] for q in sh],sunAz=(sunaz-c+180)%360-180,sunEl=sunel,az=az,el=[el0,el1]); print('W',n,info[n]['sunAz'],sunel,expo)
json.dump(info,open('tmp/worlds.json','w'))
