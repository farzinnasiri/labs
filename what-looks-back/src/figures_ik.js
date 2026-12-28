import { Matrix4, Quaternion as Q, Vector3 as V } from 'three';
const S = new V(), E = new V(), H = new V(), tgt = new V(), d = new V(), a = new V(), b = new V(), pole = new V(), q = new Q(), q2 = new Q(), pw = new Q();
// Two-bone reach: hand of `side` goes to `target` (world), blended by w. Call after pose().
export function reach(fig, side, target, w, bend = -1) {
  if (w <= 0.001) return;
  const A = fig.by[side + 'Arm'].o, F = fig.by[side + 'ForeArm'].o, Hn = fig.by[side + 'Hand'].o;
  A.updateWorldMatrix(true, false); F.updateWorldMatrix(false, false); Hn.updateWorldMatrix(false, false);
  S.setFromMatrixPosition(A.matrixWorld); E.setFromMatrixPosition(F.matrixWorld); H.setFromMatrixPosition(Hn.matrixWorld);
  tgt.copy(H).lerp(target, w);
  const l1 = S.distanceTo(E), l2 = E.distanceTo(H); d.copy(tgt).sub(S); const L = Math.min(d.length(), (l1 + l2) * 0.985); d.normalize();
  const c = Math.min(1, Math.max(-1, (l1 * l1 + L * L - l2 * l2) / (2 * l1 * L))), s = Math.sqrt(1 - c * c);
  pole.copy(E).sub(S).lerp(a.set(0, -1, 0).multiplyScalar(l1), 0.75 * w); pole.addScaledVector(d, -pole.dot(d)).normalize();
  const nE = a.copy(S).addScaledVector(d, l1 * c).addScaledVector(pole, l1 * s), nH = b.copy(S).addScaledVector(d, L);
  rot(A, d.copy(E).sub(S).normalize(), pole.copy(nE).sub(S).normalize());
  A.updateWorldMatrix(false, true); E.setFromMatrixPosition(F.matrixWorld); H.setFromMatrixPosition(Hn.matrixWorld);
  rot(F, d.copy(H).sub(E).normalize(), pole.copy(nH).sub(E).normalize());
}
function rot(o, from, to) { q.setFromUnitVectors(from, to); o.getWorldQuaternion(q2).premultiply(q); o.parent.getWorldQuaternion(pw).invert(); o.quaternion.copy(pw.multiply(q2)); }

const m1 = new V(), m2 = new V(), m3 = new V(), M = new Matrix4(), M2 = new Matrix4();
// Turn a hand so that its fingers point along `f` and its palm faces `p` (both world space).
export function palm(fig, side, f, p, w) {
  if (w <= 0.001) return;
  const b = fig.by[side + 'Hand'], s = side === 'Left' ? 1 : -1; // T-pose: fingers along +-X, palm down
  m1.copy(f).normalize(); m2.copy(p).addScaledVector(m1, -p.dot(m1)).normalize(); m3.crossVectors(m1, m2); M.makeBasis(m1, m2, m3);
  a.set(s, 0, 0); H.set(0, -1, 0); M2.makeBasis(a, H, E.crossVectors(a, H)); q.setFromRotationMatrix(M.multiply(M2.transpose())).multiply(b.bindT);
  b.o.parent.getWorldQuaternion(pw).invert(); b.o.quaternion.slerp(pw.multiply(q), w);
}

// Close the fingers towards the palm, after palm().
export function curl(fig, side, a, w) {
  if (w <= 0.001) return;
  const s = side === 'Left' ? -1 : 1, h = fig.by[side + 'Hand'], fb = fig.by[side + 'FingerBase'], fi = fig.by[side + 'HandIndex1'] || fig.by[side + 'HandFinger1'], th = fig.by[side === 'Left' ? 'LThumb' : 'RThumb'];
  const D = h.o.getWorldQuaternion(new Q()), inv = D.clone().invert(); D.multiply(h.bindT.clone().invert()); let up = inv;
  for (const [b, k] of [[fb, 0.55], [fi, 1.5], [th, 0.5]]) { if (!b) continue; const W = D.clone().multiply(q.setFromAxisAngle(m1.set(0, 0, 1), s * a * k)).multiply(b.bindT); b.o.quaternion.slerp((b === fi ? up : inv).clone().multiply(W), w); if (b === fb) up = W.clone().invert(); }
}
