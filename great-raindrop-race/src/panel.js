// The hidden panel. Press D.
const ROWS = [
  ['settings', 'rain', 'Rain', 0, 4], ['settings', 'density', 'Drops at the start', 0.2, 2], ['settings', 'adhesion', 'Adhesion', 0.2, 2.5], ['settings', 'airflow', 'Airflow', 0, 3], ['settings', 'gravity', 'Gravity', 0, 2.5], ['settings', 'tilt', 'Glass angle', 20, 90], ['settings', 'vehicle', 'Vehicle speed', 0, 2],
  ['look', 'refraction', 'Refraction', 0.2, 2], ['look', 'exposure', 'Exposure', 0.3, 3], ['look', 'bokeh', 'Bokeh', 0, 3], ['look', 'bloom', 'Bloom', 0, 4], ['look', 'grain', 'Noise', 0, 3], ['look', 'grime', 'Dirt', 0, 3], ['look', 'condensation', 'Condensation', 0, 2], ['look', 'camera', 'Camera movement', 0, 4],
];
export class Panel {
  constructor(o) { this.o = o; }
  toggle() { if (!this.el) this.make(); this.el.hidden = !this.el.hidden; }
  make() {
    const o = this.o, el = (this.el = document.createElement('aside')); el.id = 'panel'; el.hidden = true; const info = document.createElement('p'); el.append(info); setInterval(() => { if (!el.hidden) info.textContent = o.info(); }, 300);
    for (const [g, k, name, a, b] of ROWS) { const l = document.createElement('label'), i = document.createElement('input'), v = document.createElement('output'); i.type = 'range'; i.min = a; i.max = b; i.step = (b - a) / 200; i.value = o[g][k]; v.textContent = (+i.value).toFixed(2); i.oninput = () => { o[g][k] = +i.value; v.textContent = (+i.value).toFixed(2); }; l.append(name, i, v); el.append(l); }
    const f = document.createElement('form'); f.innerHTML = `<label>Seed<input name="seed" type="number" value="${o.seed}"></label><label>Shape<select name="capture"><option value="">window</option>${Object.keys(o.shapes).map((s) => `<option>${s}</option>`).join('')}</select></label><label>Plays by itself<input name="demo" type="checkbox"></label><button>Start again</button><button type="button">Record</button>`;
    f.onsubmit = (e) => { e.preventDefault(); const d = new FormData(f), q = new URLSearchParams(); for (const [k, v] of d) if (v) q.set(k, v === 'on' ? 1 : v); location.search = q; }; f.querySelector('[type=button]').onclick = o.record; el.append(f); document.body.append(el);
  }
}
