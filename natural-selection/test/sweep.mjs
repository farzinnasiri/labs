globalThis.TUNE = JSON.parse(process.argv[2] || '{}');
const { World, G } = await import('../src/sim/world.js');
const rows = [];
for (let s = 1; s <= 6; s++) {
  const w = new World({ seed: s }); const pop = [], hun = [];
  for (let i = 0; i < 6000; i++) { w.step(); w.events.length = 0; if (i % 1000 === 999) { pop.push(w.all.length); hun.push(w.all.filter(c => c.p.carn > .38).length); } }
  const m = (g) => w.mean(G[g]).toFixed(2), sd = (g) => { const mu = w.mean(G[g]); return Math.sqrt(w.all.reduce((a, c) => a + (c.genes[G[g]] - mu) ** 2, 0) / (w.all.length || 1)).toFixed(2); };
  rows.push(`  s${s} pop ${pop.join(' ')} hunt ${hun.join(' ')} lines ${w.lines.filter(l => l.alive).length} gen ${Math.max(0, ...w.all.map(c => c.gen))} size ${m('size')}±${sd('size')} leg ${m('leg')}±${sd('leg')} neck ${m('neck')} fin ${m('fin')} arm ${m('armor')} fur ${m('fur')} girth ${m('girth')} mass ${(w.all.reduce((a,c)=>a+c.p.mass,0)/w.all.length).toFixed(1)}`);
}
console.log(process.argv[2] + '\n' + rows.join('\n'));
