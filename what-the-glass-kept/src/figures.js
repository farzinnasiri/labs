import { Bone, Matrix4, Quaternion as Q, Vector3 as V } from 'three';

// CMU motion capture, stored as world-space deltas from the T-pose (tools/mocap.mjs), so one clip drives
// any body regardless of its proportions or bind pose.
export async function loadMocap(base) {
  const [j, b] = await Promise.all([fetch(base + '.json').then((r) => r.json()), fetch(base + '.bin').then((r) => r.arrayBuffer())]);
  j.data = new Int16Array(b);
  j.stride = 3 + j.bones.length * 4;
  return j;
}

const ALIAS = { LeftHandFinger1: 'LeftHandIndex1', RightHandFinger1: 'RightHandIndex1' };
const qa = new Q(), qb = new Q(), qp = new Q(), qw = new Q(), va = new V(), m4 = new Matrix4();

const ID = new Q();
export class Figure {
  constructor(root, mocap) {
    this.root = root; this.mc = mocap; this.meshes = [];
    root.updateMatrixWorld(true);
    const inv = new Matrix4().copy(root.matrixWorld).invert();
    this.bones = []; const seen = new Map();
    root.traverse((o) => {
      if (o.isSkinnedMesh) { this.meshes.push(o); o.frustumCulled = false; }
      if (o.isBone) {
        const n = ALIAS[o.name] || o.name, i = mocap.bones.indexOf(n);
        m4.multiplyMatrices(inv, o.matrixWorld);
        const e = { o, i, name: n, bind: new Q(), pos: new V(), rest: o.position.clone(), restq: o.quaternion.clone(), world: new Q(), dq: new Q() };
        m4.decompose(e.pos, e.bind, va); seen.set(o, e); e.parent = seen.get(o.parent) || null; this.bones.push(e);
      }
    });
    const p = root.children.find((c) => c.isObject3D) || root;
    this.by = Object.fromEntries(this.bones.map((b) => [b.name, b]));
    // Rotation that carries the bind pose of each bone onto the mocap T-pose, from the direction to its child.
    for (const b of this.bones) {
      const kid = this.bones.find((k) => k.parent === b && k.pos.distanceTo(b.pos) > 0.004 && k.name !== 'LThumb' && k.name !== 'RThumb');
      b.align = new Q();
      const d = b.i >= 0 && mocap.dirs[b.i];
      if (/Arm|Hand|Finger|UpLeg|Leg$/.test(b.name) && kid && d) b.align.setFromUnitVectors(va.copy(kid.pos).sub(b.pos).normalize(), new V(...d));
      else if (b.parent && /Hand|Finger|Index|Thumb/.test(b.name)) b.align.copy(b.parent.align);
      b.bindT = b.align.clone().multiply(b.bind);
    }
    this.hipH = this.by.Hips.pos.y;
    this.frame = new Float32Array(mocap.stride);
    this.hip = new V(); this.extra = {};
    this.parentWorld = new Q();
    this.by.Hips.o.parent.getWorldQuaternion(this.parentWorld); this.parentWorld.premultiply(root.getWorldQuaternion(qa).invert());
    this.hipParentInv = new Matrix4().copy(this.by.Hips.o.parent.matrixWorld).invert().multiply(root.matrixWorld);
  }

  sample(clip, t, loop) {
    const c = this.mc.clips[clip], { data, stride } = this.mc; const n = c.n - 1;
    let f = t * 30;
    if (loop === 'pingpong') { f = f % (2 * n); if (f < 0) f += 2 * n; if (f > n) f = 2 * n - f; } else f = Math.min(n - 1e-3, Math.max(0, f));
    const i = Math.min(n - 1, Math.floor(f)); return { a: c.off + i * stride, b: c.off + (i + 1) * stride, u: f - i };
  }

  // layers: [{ clip, t, w, loop, yaw }], normalised weights, blended per bone.
  pose(layers, { inplace = false, auth = null } = {}) {
    const { data } = this.mc; let W = 0;
    this.hip.set(0, 0, 0);
    for (const L of layers) {
      if (L.w <= 0) continue;
      const s = this.sample(L.clip, L.t, L.loop), k = L.w / (W + L.w); W += L.w;
      va.set(data[s.a] + (data[s.b] - data[s.a]) * s.u, data[s.a + 1] + (data[s.b + 1] - data[s.a + 1]) * s.u, data[s.a + 2] + (data[s.b + 2] - data[s.a + 2]) * s.u).multiplyScalar(1 / 4000);
      if (L.origin) { va.x -= L.origin[0]; va.z -= L.origin[1]; }
      if (L.yaw) va.applyAxisAngle(V.UP || (V.UP = new V(0, 1, 0)), L.yaw);
      this.hip.lerp(va, k);
      for (const b of this.bones) {
        if (b.i < 0) continue;
        const o = 3 + b.i * 4;
        qa.set(data[s.a + o], data[s.a + o + 1], data[s.a + o + 2], data[s.a + o + 3]).normalize();
        qb.set(data[s.b + o], data[s.b + o + 1], data[s.b + o + 2], data[s.b + o + 3]).normalize();
        qa.slerp(qb, s.u);
        if (L.yaw) qa.premultiply(qw.setFromAxisAngle(V.UP, L.yaw));
        if (k >= 1) b.dq.copy(qa); else b.dq.slerp(qa, k);
      }
    }
    if (auth && auth.w > 0) { const w = auth.w * 0.9; for (const b of this.bones) if (b.i >= 0) b.dq.slerp(auth.q[b.name] || ID, /Leg|Foot|Toe|Hip/.test(b.name) ? auth.w : w); this.hip.lerp(auth.hip, auth.w); }
    else if (this.calm) for (const n of ['Neck', 'Neck1', 'Head']) this.by[n].dq.slerp(this.by.Spine1.dq, this.calm);
    for (const b of this.bones) {
      if (b.i < 0) { b.world.copy(b.parent ? b.parent.world : this.parentWorld).multiply(b.restq); b.o.quaternion.copy(b.restq); continue; }
      const x = this.extra[b.name];
      if (x) b.dq.premultiply(x);
      b.world.copy(b.dq).multiply(b.bindT);
      qp.copy(b.parent ? b.parent.world : this.parentWorld).invert();
      b.o.quaternion.copy(qp.multiply(b.world));
    }
    if (inplace) { this.hip.x = 0; this.hip.z = 0; }
    va.copy(this.hip).multiplyScalar(this.hipH);
    this.by.Hips.o.position.copy(va.applyMatrix4(this.hipParentInv));
  }
}
