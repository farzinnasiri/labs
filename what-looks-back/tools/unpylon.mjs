// Paints the pylons and power lines out of the meadow plate (after tools/worlds.py).
import sharp from 'sharp';
const f='tmp/w/spruit_sunrise.png';const {data:d,info:{width:W,height:H,channels:C}}=await sharp(f).raw().toBuffer({resolveWithObject:true});const at=(x,y,k)=>(y*W+x)*C+k;
// thin dark lines: vertical closing (max, then min)
const close=(x0,x1,y0,y1,r)=>{for(let x=x0;x<x1;x++)for(let k=0;k<3;k++){const s=[],m=[];for(let y=y0-2*r;y<y1+2*r;y++)s.push(d[at(x,y,k)]);for(let i=0;i<s.length;i++)m.push(Math.max(...s.slice(Math.max(0,i-r),i+r+1)));for(let y=y0;y<y1;y++){const i=y-y0+2*r;const v=Math.min(...m.slice(i-r,i+r+1));const e=Math.min(1,(y-y0)/12,(y1-y)/12,(x-x0)/12,(x1-x)/12);d[at(x,y,k)]=d[at(x,y,k)]*(1-e)+v*e}}};
close(300,1100,300,748,7);close(872,1500,740,868,7);
const fill=(x0,x1,y0,y1)=>{const n=9;for(let k=0;k<3;k++){const side=(x,y)=>{let a=0,c=0;for(let j=-n;j<=n;j++)for(let i=0;i<8;i++){a+=d[at(x+(x<(x0+x1)/2?-i:i),y+j,k)];c++}return a/c};const L=[],R=[];for(let y=y0;y<y1;y++){L.push(side(x0,y));R.push(side(x1,y))}
 for(let y=y0;y<y1;y++)for(let x=x0;x<=x1;x++){const u=(x-x0)/(x1-x0),v=L[y-y0]*(1-u)+R[y-y0]*u,e=Math.min(1,(y-y0)/10,(y1-y)/14);const g=(Math.random()-.5)*2.4;d[at(x,y,k)]=Math.max(0,Math.min(255,d[at(x,y,k)]*(1-e)+(v+g)*e))}}};
fill(822,890,770,955);fill(950,1012,776,966);fill(1080,1132,775,955);
await sharp(d,{raw:{width:W,height:H,channels:C}}).png().toFile('tmp/w/s2.png');await sharp('tmp/w/s2.png').webp({quality:88,smartSubsample:true}).toFile('public/a/spruit.webp');await sharp('tmp/w/s2.png').extract({left:700,top:600,width:800,height:420}).toFile('tmp/pyl.png');
