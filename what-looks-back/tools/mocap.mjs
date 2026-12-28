// CMU BVH -> compact clips. For every joint: world rotation relative to the T-pose, D(t)=R(t)*R(T)^-1, so any
// skeleton can use it (see src/figures.js). Usage: node tools/mocap.mjs out clip[:from:to] ...
import fs from 'fs';import {Quaternion as Q,Vector3 as V,Euler} from 'three';
const [,,out,...clips]=process.argv;const r=Math.PI/180;
export const BONES='Hips LHipJoint LeftUpLeg LeftLeg LeftFoot LeftToeBase RHipJoint RightUpLeg RightLeg RightFoot RightToeBase LowerBack Spine Spine1 Neck Neck1 Head LeftShoulder LeftArm LeftForeArm LeftHand LeftFingerBase LeftHandIndex1 LThumb RightShoulder RightArm RightForeArm RightHand RightFingerBase RightHandIndex1 RThumb'.split(' ');
const X=new V(1,0,0),Y=new V(0,1,0),Z=new V(0,0,1);
function parse(f){const L=fs.readFileSync(f,'utf8').split(/\r?\n/);let i=0,st=[],J=[],cur=null;
 for(;i<L.length;i++){const t=L[i].trim().split(/\s+/);if(t[0]=='ROOT'||t[0]=='JOINT'){cur={n:t[1],p:st.length?st[st.length-1]:-1,ch:[]};J.push(cur)}else if(t[0]=='End')cur=null;
  else if(t[0]=='{')st.push(cur?J.indexOf(cur):-2);else if(t[0]=='}')st.pop();else if(t[0]=='OFFSET'&&cur)cur.o=new V(+t[1],+t[2],+t[3]);else if(t[0]=='CHANNELS')cur.ch=t.slice(2);else if(t[0]=='MOTION')break}
 const n=+L[i+1].split(':')[1],dt=+L[i+2].split(':')[1];const F=L.slice(i+3,i+3+n).map(l=>l.trim().split(/\s+/).map(Number));return{J,F,dt}}
function fk(J,f){let k=0;const R=[],P=[];for(let j=0;j<J.length;j++){const q=new Q(),p=J[j].o.clone();for(const c of J[j].ch){const v=f[k++];if(c[1]=='p'){if(c[0]=='X')p.x+=v;else if(c[0]=='Y')p.y+=v;else p.z+=v}else q.multiply(new Q().setFromAxisAngle(c[0]=='X'?X:c[0]=='Y'?Y:Z,v*r))}
 if(J[j].p<0){R.push(q);P.push(p)}else{P.push(p.applyQuaternion(R[J[j].p]).add(P[J[j].p]));R.push(R[J[j].p].clone().multiply(q))}}return{R,P}}
const idx={bones:BONES,fps:30,clips:{}},buf=[];let off=0;
for(const c of clips){const [name,a='0',b='1e9']=c.split(':');const {J,F,dt}=parse(`raw/bvh/${name}.bvh`);const map=BONES.map(b=>J.findIndex(j=>j.n==b));if(map.includes(-1))console.log(name,'missing',BONES.filter((_,i)=>map[i]<0),J.map(j=>j.n).join());
 const T=fk(J,F[0]);const hipH=T.P[map[0]].y-Math.min(...T.P.map(p=>p.y));const st=Math.round((1/30)/dt);const n0=Math.max(1,Math.round(+a/dt)),n1=Math.min(F.length,Math.round(+b/dt));let cnt=0;
 // stature from foot to head for scale
 const rows=[];for(let f=n0;f<n1;f+=st){const {R,P}=fk(J,F[f]);const o=new Int16Array(3+BONES.length*4);const minY=0;const h=P[map[0]];o[0]=h.x/hipH*4000;o[1]=h.y/hipH*4000;o[2]=h.z/hipH*4000;
  BONES.forEach((_,i)=>{const d=R[map[i]].clone().multiply(T.R[map[i]].clone().invert());o.set([d.x,d.y,d.z,d.w].map(v=>Math.round(v*32767)),3+i*4)});rows.push(o);cnt++}
 // align dir of T pose bones
 if(!idx.dirs){idx.dirs=BONES.map((_,i)=>{const kid=J.findIndex(j=>j.p==map[i]&&j.o.length()>.01);return kid<0?null:T.P[kid].clone().sub(T.P[map[i]]).normalize().toArray().map(v=>+v.toFixed(4))})}
 idx.clips[c.split(':')[0]]={off,n:cnt};for(const o of rows){buf.push(Buffer.from(o.buffer));off+=o.length}}
fs.writeFileSync(out+'.bin',Buffer.concat(buf));fs.writeFileSync(out+'.json',JSON.stringify(idx));console.log(Object.keys(idx.clips).length,'clips',off*2/1e6,'MB');
