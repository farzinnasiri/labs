import { synth } from './synth.js';
onmessage = ({ data }) => { const B = synth(data); postMessage(B, [...new Set(Object.values(B).flat().map(a => a.buffer))]); };
