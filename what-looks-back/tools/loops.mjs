import fs from 'fs'; // yaw normalisation + gait loops, appended to the clip index
const f=process.argv[2];const j=JSON.parse(fs.readFileSync(f+'.json'));const b=fs.readFileSync(f+'.bin');const D=new Int16Array(b.buffer,b.byteOffset,b.length/2);const S=3+j.bones.length*4;
for(const [n,c]of Object.entries(j.clips)){const at=i=>D.subarray(c.off+i*S,c.off+(i+1)*S);let fx=0,fz=0;for(let i=0;i<c.n;i++){const r=at(i),[x,y,z,w]=[3,4,5,6].map(k=>r[k]/32767);fx+=2*(x*z+w*y);fz+=1-2*(x*x+y*y)}c.face=+Math.atan2(fx,fz).toFixed(3);
 const a=at(0),e=at(c.n-1);const dx=e[0]-a[0],dz=e[2]-a[2],dist=Math.hypot(dx,dz)/4000;c.dist=+dist.toFixed(2);c.dir=+Math.atan2(dx,dz).toFixed(3);
 let best=[1e9];for(let s=0;s<c.n-20;s+=1)for(let l=16;l<42&&s+l<c.n-1;l++){let q=0;for(const o of[0,1]){const p=at(s+o),r=at(s+l+o);for(let k=0;k<j.bones.length;k++){let d=0;for(let m=0;m<4;m++)d+=p[3+k*4+m]*r[3+k*4+m]/1073676289;q+=1-Math.abs(d)}}if(q<best[0])best=[q,s,l]}
 if(best[0]<1e9&&dist>1)c.loop=[best[1],best[2]];if(c.loop){const p=at(best[1]),r=at(best[1]+best[2]);c.stride=+(Math.hypot(r[0]-p[0],r[2]-p[2])/4000).toFixed(3)}console.log(n,c.n,'face',c.face,'dir',c.dir,'dist',c.dist,'loop',c.loop,best[0].toFixed(3),c.stride)}
fs.writeFileSync(f+'.json',JSON.stringify(j));
