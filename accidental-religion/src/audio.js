// Browser side of the sound: starts the engine on the first press and tells it what is happening.
// Everything it says is also kept in `log`, so that the same performance can be rendered offline, in sync.
import url from './engine.js?worker&url';

export class Sound {
  constructor() { this.log = []; this.on = true; this.clock = 0; this.last = {}; }
  start() {
    if (this.ac) return;
    const ac = (this.ac = new AudioContext({ latencyHint: 'interactive' })); this.out = ac.createGain(); this.out.gain.value = this.on ? 1 : 0; this.out.connect(ac.destination);
    ac.audioWorklet.addModule(url).then(() => { this.node = new AudioWorkletNode(ac, 'valley', { numberOfInputs: 0, outputChannelCount: [2] }); this.node.connect(this.out); this.node.port.postMessage(['set', this.last]); }).catch(() => {});
  }
  send(k, d) { if (this.keep) this.log.push([this.clock, k, d]); this.node?.port.postMessage([k, d]); }
  event(k, d = {}) { this.send(k, d); }
  set(m) { this.last = { ...this.last, ...m }; this.send('set', this.last); }
  mute() { this.on = !this.on; if (this.out) this.out.gain.setTargetAtTime(this.on ? 1 : 0, this.ac.currentTime, 0.05); }
  pause(p) { if (this.ac) p ? this.ac.suspend() : this.ac.resume(); }
}
