import * as T from 'three';
import pico from './pico.js';
// Optional: the visitor's own face inside the hood. Frames stay in this tab; nothing is stored or sent.
export class Face {
  constructor() { this.on = false; this.k = 0; this.box = [0.5, 0.5, 0.5]; this.seen = 0; }
  async start(url) {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    this.stream = s; const v = (this.v = document.createElement('video')); v.playsInline = true; v.muted = true; v.srcObject = s; await v.play();
    this.find = pico.unpack_cascade(new Int8Array(await fetch(url).then((r) => r.arrayBuffer()))); this.mem = pico.instantiate_detection_memory(5);
    this.c = document.createElement('canvas'); this.x = this.c.getContext('2d', { willReadFrequently: true }); this.tex = new T.VideoTexture(v); this.tex.colorSpace = T.NoColorSpace; this.on = true; this.n = 0;
  }
  stop() { this.stream?.getTracks().forEach((t) => t.stop()); this.tex?.dispose(); this.on = false; this.seen = 0; this.k = 0; }
  tick(dt) {
    if (!this.on || this.v.readyState < 2) return; const W = this.v.videoWidth, H = this.v.videoHeight; if (!W) return; this.asp = W / H;
    if (this.n++ % 3 === 0) {
      const h = 160, w = Math.round((h * W) / H); if (this.c.width !== w) { this.c.width = w; this.c.height = h; } this.x.drawImage(this.v, 0, 0, w, h); const d = this.x.getImageData(0, 0, w, h).data, g = new Uint8Array(w * h); for (let i = 0; i < g.length; i++) g[i] = (2 * d[i * 4] + 7 * d[i * 4 + 1] + d[i * 4 + 2]) / 10;
      const r = pico.cluster_detections(this.mem(pico.run_cascade({ pixels: g, nrows: h, ncols: w, ldim: w }, this.find, { shiftfactor: 0.1, minsize: 34, maxsize: 160, scalefactor: 1.1 })), 0.2).filter((q) => q[3] > 28).sort((a, b) => b[2] - a[2])[0];
      if (r) { this.goal = [r[1] / w, r[0] / h, r[2] / h]; this.seen++; this.lost = 0; } else this.lost = (this.lost || 0) + 1;
    }
    if (this.goal) { const k = this.seen < 3 ? 1 : 1 - Math.exp(-12 * dt); for (let i = 0; i < 3; i++) this.box[i] += (this.goal[i] - this.box[i]) * k; }
    this.k += ((this.seen > 2 && this.lost < 25 ? 1 : 0) - this.k) * (1 - Math.exp(-2.5 * dt));
  }
}
export const faceUniforms = () => ({ tFace: { value: null }, uHeadM: { value: new T.Matrix4() }, uBox: { value: new T.Vector4(0.5, 0.5, 0.5, 1.33) }, uFaceK: { value: 0 } });
