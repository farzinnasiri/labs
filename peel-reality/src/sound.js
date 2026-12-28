// Carries what happens on screen to the synthesiser (synth.js). Starts on the first grab; the piece works without it.
let ac, node, queue = [];
export const log = { on: false, items: [] }; // for rendering a clip's sound offline from exactly what the page sent
const send = (n, a) => { if (log.on) log.items.push([log.t, n, a]); if (node) node.port.postMessage([n, a]); else if (n !== 'set' && queue.length < 20) queue.push([n, a]); };
export function start() {
  if (ac) { if (ac.state !== 'running') ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ac = new AC(); if (!ac.audioWorklet) return; // needs https or localhost
  ac.audioWorklet.addModule(new URL('./synth.js', import.meta.url)).then(() => { node = new AudioWorkletNode(ac, 'peel', { numberOfInputs: 0, outputChannelCount: [2] }); node.connect(ac.destination); node.port.postMessage(['start']); queue.forEach((q) => node.port.postMessage(q)); queue = []; }).catch((e) => console.warn('No sound:', e.message));
  if (log.on) log.items.push([log.t, 'start']);
}
export const event = send, update = (p) => send('set', p);
