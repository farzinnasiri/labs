# EXR -> 8 bit with a shoulder: c=(x/(1+x))^(1/2.2). blender -b --python tools/encode.py -- <work dir> <hour...>
import bpy,numpy as np,sys,json
a=sys.argv[sys.argv.index('--')+1:];OUT=a[0];K={'day':.42,'dusk':.75,'night':1.5};X0,Y0,CW,CH=.25,0.,.52,.72
for h in a[1:]:
    for w in('plate','bare','pano'):
        i=bpy.data.images.load(f'{OUT}/{h}_{w}.exr');W,H=i.size;p=np.empty(W*H*4,np.float32);i.pixels.foreach_get(p);p=np.maximum(p.reshape(H,W,4),0)*K[h]
        if w=='bare':p=p[int(Y0*H):int((Y0+CH)*H),int(X0*W):int((X0+CW)*W)]
        q=p.copy();q[...,:3]=(p[...,:3]/(1+p[...,:3]))**(1/2.2);q[...,3]=1;rng=np.random.default_rng(1);q[...,:3]+=(rng.random(q[...,:3].shape)-.5)/255
        o=bpy.data.images.new(h+w,q.shape[1],q.shape[0]);o.colorspace_settings.name='Non-Color';o.pixels.foreach_set(np.clip(q,0,1).ravel());o.filepath_raw=f'{OUT}/{h}_{w}.png';o.file_format='PNG';o.save();print('ENC',h,w,q.shape,'mean',p[...,:3].mean((0,1)).round(3),'p99',np.percentile(p[...,:3],99).round(2))
