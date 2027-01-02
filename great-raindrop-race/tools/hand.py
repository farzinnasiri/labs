"""The hand, cut out of a photograph: public/hand.webp from raw/hand.jpg (see CREDITS.md). The outline below was drawn by eye, and GrabCut settles the edge."""
import os, subprocess
import cv2, numpy as np
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
im=cv2.imread('raw/hand.jpg'); h,w=im.shape[:2]; k=1100/h; s=cv2.resize(im,None,fx=k,fy=k,interpolation=cv2.INTER_AREA); H,W=s.shape[:2]
P=np.array([(258,1100),(262,960),(262,905),(236,850),(205,770),(180,705),(160,650),(148,615),(128,555),(98,480),(62,412),(44,365),(44,338),(66,323),(92,334),(112,370),(130,420),(158,465),(188,525),(212,565),(234,537),(222,470),(206,400),(194,310),(170,225),(170,190),(198,172),(226,186),(240,230),(252,300),(272,365),(300,440),(308,488),(312,470),(300,400),(288,310),(272,200),(255,120),(256,92),(288,73),(318,86),(340,140),(348,205),(358,280),(372,370),(386,455),(400,460),(413,448),(422,370),(428,290),(430,200),(425,130),(440,110),(460,106),(482,120),(497,170),(500,250),(497,340),(492,420),(493,490),(505,560),(525,605),(555,636),(580,624),(604,560),(610,500),(636,452),(672,434),(700,440),(709,465),(700,510),(680,570),(664,630),(657,690),(630,735),(590,780),(560,845),(530,895),(519,930),(518,1010),(526,1100)])
t=np.zeros((H,W),np.uint8); cv2.fillPoly(t,[P],1); e=cv2.erode(t,np.ones((11,11))); d=cv2.dilate(t,np.ones((11,11)))
m=np.where(e>0,cv2.GC_FGD,np.where(d>0,np.where(t>0,cv2.GC_PR_FGD,cv2.GC_PR_BGD),cv2.GC_BGD)).astype(np.uint8)
b,f=np.zeros((1,65)),np.zeros((1,65)); cv2.grabCut(s,m,None,b,f,4,cv2.GC_INIT_WITH_MASK); a=np.isin(m,(1,3)).astype(np.float32)
a=cv2.GaussianBlur(a,(0,0),3.0); a=(a>.5).astype(np.float32); a=cv2.GaussianBlur(a,(0,0),1.5); a=np.clip((a-.5)*1.6+.35,0,1)
H,W=1100,825; s=cv2.resize(im,(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)
t=np.zeros((H*4,W*4),np.uint8); cv2.fillPoly(t,[P*4],255); t=cv2.GaussianBlur(cv2.resize(t,(W,H),interpolation=cv2.INTER_AREA).astype(np.float32)/255,(0,0),2)
yy,xx=np.mgrid[:H,:W]; k=np.clip((yy-700)/25,0,1)*np.clip((xx-480)/25,0,1); a=a*(1-k)+np.clip((t-.5)*1.8+.35,0,1)*k
# skin carried past the edge, so that no wall shows when it is made smaller
m=(a>.9).astype(np.float32)[...,None]; c=s*m; w=m.copy(); f=c.copy()
for r in (2,5,12,30,80): cb=cv2.GaussianBlur(c,(0,0),r); wb=cv2.GaussianBlur(w,(0,0),r)[...,None]; f=np.where((w>0)|(wb<1e-3),np.where(w>0,c,f),cb/np.maximum(wb,1e-3)); 
out=np.zeros((1152,864,4),np.float32); out[26:26+H,20:20+W,:3]=f; out[26:26+H,20:20+W,3]=a*255; out[26+H:,20:20+W,:3]=f[-1:]; out[26+H:,20:20+W,3]=a[-1:]*255
cv2.imwrite('raw/hand.png',np.clip(out,0,255).astype(np.uint8)); subprocess.run(['cwebp','-quiet','-q','82','-alpha_q','90','raw/hand.png','-o','public/hand.webp'],check=True)
