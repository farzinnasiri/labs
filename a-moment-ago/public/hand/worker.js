// Finds hands in the camera picture, away from the page's own work. Everything it needs lies in this folder; requests to anywhere else are refused here.
{
const home = new URL('.', self.location.href), ours = (u) => new URL(typeof u === 'string' ? u : u.url || String(u), home).origin === home.origin, get = self.fetch.bind(self), gpu = self.location.search.includes('gpu');
// The large files are stored packed, so that they are small on the way from any server. If a server has already unpacked them, they are taken as they are.
const ALL = 9.1e6; let had = 0, said = 0; const unpack = async (name) => {
  const r = await get(new URL(name, home)); if (!r.ok) throw new Error(name + ' ' + r.status); const rd = r.body.getReader(); let first = await rd.read(); const gz = first.value?.[0] === 0x1f && first.value[1] === 0x8b;
  const s = new ReadableStream({ async pull(c) { const { done, value } = first || (await rd.read()); first = null; if (done) return c.close(); had += value.length; const k = Math.min(0.99, had / ALL); if (k - said > 0.02) { said = k; postMessage({ load: k }); } c.enqueue(value); } }); return new Response(gz ? s.pipeThrough(new DecompressionStream('gzip')) : s, { headers: { 'content-type': name.includes('.wasm') ? 'application/wasm' : 'application/octet-stream' } });
};
self.fetch = (u, o) => (!ours(u) ? Promise.reject(new Error('refused')) : String(u.url || u).endsWith('.wasm') ? unpack('vision_wasm_internal.wasm.gz') : get(u, o)); const open_ = XMLHttpRequest.prototype.open; XMLHttpRequest.prototype.open = function (m, u, ...r) { if (!ours(u)) throw new Error('refused'); return open_.call(this, m, u, ...r); }; self.WebSocket = undefined; if (self.navigator.sendBeacon) self.navigator.sendBeacon = () => false;
// The library compiles its programs for the graphics card one after another, which takes seconds the first time. Here they are all handed over at once beforehand; the browser then has them ready.
const early = async () => {
  try {
    const g = new OffscreenCanvas(4, 4).getContext('webgl2'), x = g?.getExtension('KHR_parallel_shader_compile'); if (!x) return; const list = await (await unpack('programs.json.gz')).json(), P = [];
    for (let i = 0; i < list.length; i += 2) { const p = g.createProgram(); for (const [t, c] of [list[i], list[i + 1]]) { const s = g.createShader(t); g.shaderSource(s, c); g.compileShader(s); g.attachShader(p, s); } P.push(p); } for (const p of P) g.linkProgram(p); g.flush();
    const t = performance.now(); while (performance.now() - t < 6000 && !P.every((p) => g.getProgramParameter(p, x.COMPLETION_STATUS_KHR))) await new Promise((r) => setTimeout(r, 15)); early.g = [g, P];
  } catch { /* only a head start */ }
};
self.exports = {}; self.module = { exports: self.exports }; importScripts('vision.js'); const V = self.module.exports; let H = null, last = 0; const tiny = new OffscreenCanvas(16, 9), tx = tiny.getContext('2d', { willReadFrequently: true });
(async () => {
  try {
    const [model] = await Promise.all([unpack('hand_landmarker.task.gz').then((r) => r.arrayBuffer()), gpu ? early() : 0]);
    H = await V.HandLandmarker.createFromOptions({ wasmLoaderPath: home + 'vision_wasm_internal.js', wasmBinaryPath: home + 'vision_wasm_internal.wasm' }, { baseOptions: { modelAssetBuffer: new Uint8Array(model), delegate: gpu ? 'GPU' : 'CPU' }, runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: 0.35, minHandPresenceConfidence: 0.35, minTrackingConfidence: 0.3, canvas: new OffscreenCanvas(gpu ? 640 : 1, gpu ? 360 : 1) });
    postMessage({ load: 1 }); const c = new OffscreenCanvas(640, 360), x = c.getContext('2d'), ms = []; for (let i = 0; i < 5; i++) { x.fillRect(0, 0, 640, 360); const a = performance.now(); H.detectForVideo(c.transferToImageBitmap(), ++last); ms.push(performance.now() - a); } early.g = null; postMessage({ ready: 1, ms: Math.min(...ms), up: performance.now() });
  } catch (e) { postMessage({ error: String(e && e.message || e) }); }
})();
onmessage = ({ data }) => {
  const { id, img, t } = data, a = performance.now(); let hands = [], level = 0.4; try { last = Math.max(last + 1, Math.round(t)); const r = H.detectForVideo(img, last); hands = r.landmarks.map((l, i) => { const p = new Float32Array(42), w = r.worldLandmarks[i]; l.forEach((q, j) => { p[j * 2] = q.x; p[j * 2 + 1] = q.y; }); return { p, w: Float32Array.from(w.flatMap((q) => [q.x, q.y])) }; }); tx.drawImage(img, 0, 0, 16, 9); const d = tx.getImageData(0, 0, 16, 9).data; let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11; level = s / 144 / 255; } catch (e) { postMessage({ error: String(e.message || e) }); }
  const asp = img.width / img.height; img.close(); postMessage({ id, hands, level, asp, ms: performance.now() - a });
};
}
