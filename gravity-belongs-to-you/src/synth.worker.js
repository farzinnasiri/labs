import { beds } from './synth.js';
onmessage = ({ data }) => { const B = beds(data); postMessage(B, Object.values(B).flat().map(a => a.buffer)); };
