// The few words on screen, and the story they belong to. Nothing here can change what happens to the animals: it only
// decides who is looked at, when night falls by itself, and when to tell what really became of them.
import { REST, LIMITS } from './sim/world.js';
import { KINDS, DIAL, invite } from './story.js';
const A = ['O', 'U', 'Ma', 'Te', 'Lu', 'Ki', 'No', 'Sa', 'Bo', 'Ru', 'Wen', 'Ha', 'Io', 'Pe', 'Du', 'Ya', 'Fen', 'Go'], B = ['ma', 'lo', 'ri', 'na', 'ku', 'sha', 'bel', 'to', 'mu', 'ven', 'da', 'li', 'po', 'ren', 'wa'], E = ['', '', '', 'n', 'a', 'o', 'k', 'sh', 'i'];
export function nameOf(id, seed) { let h = Math.imul(id + 11, 2654435761) ^ Math.imul(seed + 3, 40503); const n = (m) => { h = Math.imul(h ^ (h >>> 15), 2246822519); return (h >>> 0) % m; }; const b = B[n(B.length)], e = E[n(E.length)]; return A[n(A.length)] + b + (/[aeiou]$/.test(b) && /^[aeiou]/.test(e) ? '' : e); }
const HOW = { starved: 'starved', drowned: 'drowned', froze: 'froze', overheated: 'died of heat', crushed: 'was crushed by its own weight', hunted: 'was hunted', 'old age': 'died old', stranded: 'could not breathe on land', impact: 'died in the impact' };
const num = (n) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] || String(n), Cap = (s) => s[0].toUpperCase() + s.slice(1), gens = (n) => `${num(n)} generation${n === 1 ? '' : 's'}`;
const ASK = { sun: 'drag the sun', sea: 'lift the sea', moon: 'pull the moon', tree: 'raise the trees', rock: 'hold, and generations pass' };
// Said only when the family has shrunk badly. It names what is left and what can be undone, not what is to blame.
const EASE = { sun: ['bring the sun down', 'bring the sun up'], sea: ['let the sea fall', 'let the sea rise'], moon: ['push the moon away', 'pull the moon closer'], tree: ['lower the trees', 'raise the trees'] };

export class Voice {
  constructor() {
    const ui = document.getElementById('ui'); ui.innerHTML = '<h1>You are natural selection</h1><p id="call"></p><div id="gen"><b></b><span></span></div><div id="who"><b></b><span></span></div><div id="end"><h2></h2><p></p><nav><button>stay in this world</button><button>begin another</button></nav></div>';
    const $ = (s) => ui.querySelector(s); this.h1 = $('h1'); this.call = $('#call'); this.genBox = $('#gen'); this.gen = $('#gen b'); this.pop = $('#gen span'); this.whoBox = $('#who'); this.who = $('#who b'); this.line = $('#who span'); this.endBox = $('#end'); [this.stay, this.again] = ui.querySelectorAll('button');
    this.t = 0; this.phase = 'meet'; this.idle = 0; this.nights = 0; this.calling = null; this.used = new Set(); this.k = 0; this.since = 0; this.today = 0; this.ease = false;
    this.again.onclick = () => { const u = new URL(location.href); u.searchParams.delete('seed'); location.href = u.href; }; this.stay.onclick = () => this.app.free();
  }
  put(el, s) { if (el.textContent !== s) el.textContent = s; }
  touched() { this.app?.sound.start(); this.idle = 0; }
  did(kind) { this.used.add(kind); this.idle = 0; if (this.calling === kind) this.calling = null; }
  go(phase) { if (phase === 'dawn' && this.phase !== 'dawn') this.today = 0; this.phase = phase; this.since = this.t; this.idle = 0; this.calling = null; }
  get told() { return this.phase === 'end' || this.phase === 'free'; }
  turned(w) { let s = w.struck ? 1 : 0; for (const k in REST) s = Math.max(s, Math.abs(w.goal[k] - REST[k]) / (LIMITS[k][1] - LIMITS[k][0])); return s > 0.1 || w.moved > 2; }
  meet(f) { this.put(this.who, f.name); this.status(f); this.whoBox.classList.add('on'); }
  status(f) { const k = f.kin; this.put(this.line, f.gone ? 'the last of the family has died' : this.nights && f.gens ? `${gens(f.gens)} later, ${num(k)} of the family alive` : f.fate ? `${HOW[f.fate] || 'died'}. ${Cap(num(k))} of the family live${k === 1 ? 's' : ''} on` : k > 1 ? `one of a family of ${num(k)}` : 'the only one of its kind'); }
  tellEnd(f, world) {
    const e = world.env, why = f.gone ? f.world : e, w = why.temp > 25 ? 'in the heat' : why.temp < 7 ? 'in the cold' : why.sea > 1.5 ? 'as the water rose' : why.sea < -1.5 ? 'as the water fell' : why.gravity > 1.5 ? 'under a heavy moon' : why.gravity < 0.6 ? 'under a light moon' : '';
    const h = this.endBox.querySelector('h2'), p = this.endBox.querySelector('p');
    if (f.gone) { this.put(h, `${f.name}\u2019s family is gone`); const n = world.all.length, hot = f.cause === 'overheated' || f.cause === 'froze' || (f.cause === 'crushed' && why.gravity > 1.5); this.put(p, `${f.gens ? `It lasted ${gens(f.gens)} more` : 'It did not see another generation'}. The last of them ${HOW[f.cause] || 'died'}${w && !hot ? ' ' + w : ''}. ${n ? `${Cap(num(n))} other${n === 1 ? ' is' : 's are'} still alive.` : 'Nothing else is alive.'}`); }
    else { this.put(h, `${f.name}\u2019s family is still here`); this.put(p, `${Cap(gens(f.gens))} later, ${num(f.kin)} of them ${f.kin === 1 ? 'is' : 'are'} alive${w ? ' ' + w : ''}.`); }
    this.stay.style.display = world.all.length ? '' : 'none'; this.endBox.classList.add('on');
  }
  // What a newcomer can do next is shown on the thing itself, one at a time.
  next(app) {
    const f = app.fam; if (app.quiet || app.wantDeep || app.night > 0.3 || app.hand.held || this.phase === 'end' || this.phase === 'free') return null; const wait = this.phase === 'meet' ? 6.2 : 2.6; if (!f || this.t - this.since < wait) return null;
    const v = this.idle < (this.phase === 'meet' ? 16 : 11) ? invite({ world: app.world, fam: f, used: new Set(KINDS.filter((k) => this.used.has(k))), today: this.today, seen: (k) => this.seen(k, app) }) : null; this.ease = !!v?.ease; return v ? v.kind : 'rock';
  }
  tell(world, dt, app) {
    this.app = app; this.t += dt; const f = app.fam, busy = app.wantDeep || app.hand.held || app.night > 0.1 || app.quiet; this.idle = busy ? 0 : this.idle + dt;
    this.h1.classList.toggle('on', this.t > 1 && this.t < 5.4 && !app.wantDeep); if (this.t > 5.6 && f && !this.met) { this.met = true; this.meet(f); }
    if (this.phase === 'meet' && this.turned(world) && !app.hand.held && !app.quiet) this.go('turned');
    const n = this.next(app); if (n !== this.calling) { this.calling = n; this.cs = this.t; }
    // The world does not wait for ever: left alone, night comes by itself.
    if (!this.told && f && !busy && this.idle > (this.phase === 'meet' ? 34 : 20)) { app.auto = 6; this.idle = 0; }
    this.whoBox.classList.toggle('on', !!f && !!this.met && app.night < 0.3 && this.phase !== 'end'); const on = !!n && this.t - this.cs > 0.5; this.call.classList.toggle('on', on); if (on) { this.put(this.call, this.ease ? `few are left: ${EASE[n][world.goal[DIAL[n]] > REST[DIAL[n]] ? 0 : 1]}` : ASK[n]); this.place(n, app); }
    this.genBox.classList.toggle('on', app.night > 0.4 && this.phase !== 'end' && !!f); if (++this.k % 6 === 0 && f) { this.put(this.gen, f.gens ? `${Cap(gens(f.gens))} later` : 'The first night'); this.put(this.pop, f.gone ? `none of ${f.name}\u2019s family left` : `${num(f.kin)} of ${f.name}\u2019s family alive`); this.status(f); }
  }
  // An invitation is only made for something that can be seen and taken hold of right now.
  seen(k, app) {
    const c = this.vis ||= {}, e = c[k]; if (e && this.t - e.t < 0.8) return e.v; const H = app.hand, V = app.view; let v = true;
    if (k === 'sun' || k === 'moon') { const s = k === 'sun' ? H.disc(V.uSunDisc.value, 0.034) : H.disc(V.uMoon.value, V.uMoon.value.w); const p = H.pick(s.x, Math.max(6, s.y), true); v = s.x > 60 && s.x < V.w - 60 && s.y > -s.r * 0.4 && p.kind !== 'rock' && p.kind !== 'land' && p.kind !== 'tree' && p.kind !== 'animal' && !app.land.hides(app.camera.position, H.ray(s.x, Math.max(6, s.y)).d); }
    else if (k === 'sea') { v = false; const x0 = app.camera.position.x; for (let i = 0; i < 18 && !v; i++) for (const d of [-1, 1]) { const x = x0 + d * i * 0.6; if (app.land.at(x, 0) < app.world.env.sea - 0.6) { const s = H.screen(x, app.world.env.sea - 0.3, 0); if (s.x > 90 && s.x < V.w - 90 && s.y < V.h - 40) v = true; } } }
    c[k] = { t: this.t, v }; return v;
  }
  place(n, app) {
    const H = app.hand, V = app.view, x0 = app.camera.position.x; let s;
    if (n === 'sun') { s = H.disc(V.uSunDisc.value, 0.034); s.y += s.r + 16; } else if (n === 'moon') { s = H.disc(V.uMoon.value, V.uMoon.value.w); s.y += s.r + 12; }
    else if (n === 'sea') { let x = null; for (let i = 0; i < 40; i++) for (const d of [-1, 1]) if (x === null && app.land.at(x0 + d * i * 0.6, 0) < app.world.env.sea - 0.6) x = x0 + d * (i * 0.6 + 1.2); s = x === null ? { x: V.w / 2, y: V.h * 0.6 } : H.screen(x, app.world.env.sea, 0); s.y += 20; }
    else if (n === 'tree') { const q = app.flora.trees.filter((q) => q.t && q.t.alive > 0.5).sort((a, b) => Math.abs(a.x - x0) - Math.abs(b.x - x0))[0]; s = q ? H.screen(q.x, q.t.y + q.t.h, q.z) : { x: V.w / 2, y: V.h * 0.3 }; s.y -= 46; }
    else s = { x: V.w / 2, y: V.h * 0.80 };
    const half = this.call.offsetWidth / 2 + 14, x = Math.min(V.w - half, Math.max(half, s.x)), y = Math.min(V.h - 70, Math.max(8, s.y)), k = this.at && this.atN === n ? 0.12 : 1; this.atN = n; this.at = [(this.at?.[0] ?? x) * (1 - k) + x * k, (this.at?.[1] ?? y) * (1 - k) + y * k];
    this.call.style.transform = `translate(-50%,0) translate(${this.at[0].toFixed(1)}px,${this.at[1].toFixed(1)}px)`;
  }
}
