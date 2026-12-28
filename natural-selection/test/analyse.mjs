// Reads test/results.json. Two comparisons: each pressure against its control, and each pressure against calm worlds
// with the same seeds (paired), which separates "this pressure did it" from "selection always does this".
import { readFileSync } from 'node:fs';
const { sim, TRAITS, PRESS, out, cap } = JSON.parse(readFileSync(new URL(`./${process.argv[2] || 'results'}.json`, import.meta.url)));
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length, sd = (a) => { const m = avg(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1)); }, f = (x) => (x >= 0 ? '+' : '') + x.toFixed(2);
const get = (name, her) => out.filter((o) => o.name === name && o.heredity === her).sort((a, b) => a.seed - b.seed), names = Object.keys(PRESS).filter((n) => n !== 'calm'), tests = names.length * TRAITS.length;
const S = out.filter((o) => o.heredity), C = out.filter((o) => !o.heredity); console.log(`sim ${sim}; extinct: selection ${S.filter((o) => o.died).length}/${S.length}, control ${C.filter((o) => o.died).length}/${C.length}; cap ${cap}`);
console.log(`median time of extinction in controls: ${C.filter((o) => o.died).map((o) => o.died).sort((a, b) => a - b)[C.filter((o) => o.died).length >> 1]}`);
// Paired sign-flip permutation test, Bonferroni-corrected for every trait x pressure looked at.
let s = 12345; const rnd = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) / 4294967296);
for (const n of names) { const P = get(n, true), Q = get('calm', true), rows = []; TRAITS.forEach((t, i) => { const d = P.map((o, k) => o.change && Q[k].change ? o.change[i] - Q[k].change[i] : null).filter((v) => v !== null), m = avg(d); let hit = 0; const N = 40000; for (let r = 0; r < N; r++) { let x = 0; for (const v of d) x += rnd() < 0.5 ? v : -v; if (Math.abs(x / d.length) >= Math.abs(m) - 1e-12) hit++; } const p = (hit + 1) / (N + 1); if (p < 0.05) rows.push(`${t} ${f(m)} (SD ${sd(d).toFixed(2)}, ${d.filter((v) => Math.sign(v) === Math.sign(m)).length}/${d.length} worlds, p=${p.toFixed(4)}${p * tests < 0.05 ? ', survives correction' : ''})`); }); console.log(`${n} minus calm: ${rows.join('; ') || 'nothing at p<0.05'}`); }
