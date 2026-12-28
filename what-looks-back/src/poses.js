import { Quaternion as Q, Vector3 as V } from 'three';
// Standing poses are written by hand, in the same space as the mocap clips (rotation away from the T-pose,
// character facing +Z). Mocap idles stay in at a low weight, only for breath and sway.
const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1), D = Math.PI / 180, t = new Q();
const set = (q, z = 0, x = 0, y = 0) => q.setFromAxisAngle(Y, y * D).multiply(t.setFromAxisAngle(X, x * D)).multiply(t.setFromAxisAngle(Z, z * D));
const NAMES = 'Hips LHipJoint RHipJoint LowerBack Spine Spine1 Neck Neck1 Head LeftShoulder LeftArm LeftForeArm LeftHand LeftFingerBase LeftHandIndex1 LThumb RightShoulder RightArm RightForeArm RightHand RightFingerBase RightHandIndex1 RThumb LeftUpLeg LeftLeg LeftFoot LeftToeBase RightUpLeg RightLeg RightFoot RightToeBase'.split(' ');
export const newPose = () => ({ q: Object.fromEntries(NAMES.map((n) => [n, new Q()])), hip: new V(0, 0.985, 0), w: 1 });

// c: weight on one leg (-1..1), lean: whole-trunk roll, l/r: how far each arm hangs from horizontal, fl/fr: forward swing, el/er: elbow bend
export function stand(p, { c = 0.6, lean = 0, l = 76, r = 76, fl = -3, fr = -3, el = 13, er = 13, stoop = 2, s = 2.2 } = {}) {
  const q = p.q, sh = c * 0.045; p.hip.set(sh, 0.985, 0);
  set(q.Hips, -c * 2.6); q.LHipJoint.copy(q.Hips); q.RHipJoint.copy(q.Hips);
  set(q.LowerBack, -c * 0.8 - lean * 0.2, stoop * 0.3); set(q.Spine, c * 1.4 - lean * 0.6, stoop * 0.7); set(q.Spine1, c * 2.2 - lean, stoop * 1.4);
  for (const n of ['Neck', 'Neck1', 'Head']) set(q[n], c * 0.8 - lean * 0.7, stoop);
  const k = -sh * 57, bl = Math.max(0, -c), br = Math.max(0, c); // the unloaded leg bends
  set(q.LeftUpLeg, k + s, -bl * 9, bl * 7); set(q.LeftLeg, k + s, bl * 7, bl * 7); set(q.LeftFoot, 0, 0, 9 + bl * 6); q.LeftToeBase.copy(q.LeftFoot);
  set(q.RightUpLeg, k - s, -br * 9, -br * 7); set(q.RightLeg, k - s, br * 7, -br * 7); set(q.RightFoot, 0, 0, -9 - br * 6); q.RightToeBase.copy(q.RightFoot);
  const T = c * 2.2 - lean;
  set(q.LeftShoulder, T - 15); set(q.LeftArm, T * 0.4 - l, -fl); set(q.LeftForeArm, T * 0.4 - l - 7, -fl - el); set(q.LeftHand, T * 0.4 - l - 8, -fl - el - 2); set(q.LeftFingerBase, -l - 18, -fl - el - 6); set(q.LeftHandIndex1, -l - 34, -fl - el - 6); set(q.LThumb, -l - 12, -fl - el - 14);
  set(q.RightShoulder, T + 15); set(q.RightArm, T * 0.4 + r, -fr); set(q.RightForeArm, T * 0.4 + r + 7, -fr - er); set(q.RightHand, T * 0.4 + r + 8, -fr - er - 2); set(q.RightFingerBase, r + 18, -fr - er - 6); set(q.RightHandIndex1, r + 34, -fr - er - 6); set(q.RThumb, r + 12, -fr - er - 14);
  return p;
}
// Head and neck: yaw, pitch (down is positive) and roll in radians, character space.
export function look(ex, yaw, pitch, roll = 0) { for (const [n, k] of [['Neck', 0.25], ['Neck1', 0.25], ['Head', 0.5]]) { const m = k * 1.55; (ex[n] ||= new Q()).setFromAxisAngle(Y, yaw * k * 1.6).multiply(t.setFromAxisAngle(X, pitch * m)).multiply(t.setFromAxisAngle(Z, roll * m)); } }
