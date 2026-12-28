// The few words on screen. Each invitation sits beside the thing it is about and leaves for good once it has been taken up.
const A = ['O', 'U', 'Ma', 'Te', 'Lu', 'Ki', 'No', 'Sa', 'Bo', 'Ru', 'Wen', 'Ha', 'Io', 'Pe', 'Du', 'Ya', 'Fen', 'Go'], B = ['ma', 'lo', 'ri', 'na', 'ku', 'sha', 'bel', 'to', 'mu', 'ven', 'da', 'li', 'po', 'ren', 'wa'], E = ['', '', '', 'n', 'a', 'o', 'k', 'sh', 'i'];
export function nameOf(id, seed) { let h = Math.imul(id + 11, 2654435761) ^ Math.imul(seed + 3, 40503); const n = (m) => { h = Math.imul(h ^ (h >>> 15), 2246822519); return (h >>> 0) % m; }; const b = B[n(B.length)], e = E[n(E.length)]; return A[n(A.length)] + b + (/[aeiou]$/.test(b) && /^[aeiou]/.test(e) ? '' : e); }
const HOW = { starved: 'starved', drowned: 'drowned', froze: 'froze', overheated: 'died of heat', crushed: 'was crushed by its own weight', hunted: 'was hunted', 'old age': 'died old', stranded: 'could not breathe on land', impact: 'died in the impact' };
const words = (n) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] || String(n), Cap = (s) => s[0].toUpperCase() + s.slice(1);
const INVITE = [['sea', 'lift the sea'], ['rock', 'hold the rock: time runs'], ['animal', 'choose one to follow'], ['sun', 'move the sun'], ['sky', 'pull down the sky'], ['tree', 'raise the trees'], ['moon', 'move the moon']];

export class Voice {
  constructor() {
    const ui = document.getElementById('ui'); ui.innerHTML = '<h1>You are natural selection</h1><p id="call"></p><div id="gen"><b></b><span></span></div><div id="who"><b></b><span></span></div><p id="news"></p>';
    const $ = (s) => ui.querySelector(s); this.h1 = $('h1'); this.call = $('#call'); this.genBox = $('#gen'); this.gen = $('#gen b'); this.pop = $('#gen span'); this.whoBox = $('#who'); this.who = $('#who b'); this.line = $('#who span'); this.news = $('#news'); this.t = 0; this.idle = 0; this.done = new Set(); this.calling = null; this.shown = 0;
  }
  put(el, s) { if (el.textContent !== s) el.textContent = s; }
  touched() { this.app?.sound.start(); this.h1.classList.add('gone'); this.first ??= this.t; this.idle = 0; }
  did(kind) { this.done.add(kind); if (this.calling === kind) this.calling = null; this.idle = 0; }
  say(s, secs = 5) { this.put(this.news, s); this.news.classList.add('on'); this.until = this.t + secs; }
  ended(gen, left) { if (left > 0 && this.first !== undefined && this.t - this.first > 9 && left < 6) this.say(`A founding line ended after ${gen} generation${gen === 1 ? '' : 's'}. ${Cap(words(left))} remain${left === 1 ? 's' : ''}.`, 4); }
  meet() { this.whoBox.classList.add('on'); this.mode = 'alive'; }
  beside(f, back) { this.mode = 'beside'; this.put(this.line, back ? `beside its first ancestor, ${back} generations earlier` : `beside its descendant, ${f.c.gen - f.gen0} generations later`); this.besideT = this.t; }
  died(f, cause, kin) { this.mode = 'dead'; this.put(this.line, `${HOW[cause] || 'died'}. ${kin ? `${Cap(words(kin))} of its descendants ${kin === 1 ? 'is' : 'are'} alive.` : 'Its line ends here.'}`); }
  leave(after = 0) { clearTimeout(this.lt); this.lt = setTimeout(() => { if (!this.app?.follow) this.whoBox.classList.remove('on'); }, after * 1000); }
  watch(f, kin) {
    this.put(this.who, f.name); if (this.mode === 'beside' && this.t - this.besideT > 9) this.mode = 'alive'; if (this.mode !== 'alive') return; const gone = f.c.gen - f.gen0, n = Math.max(0, kin - 1);
    this.put(this.line, f.c.id === f.id ? (n ? `${words(n)} living descendant${n === 1 ? '' : 's'}` : 'no young yet') : `${gone} generation${gone === 1 ? '' : 's'} later, ${words(kin)} of the family alive`);
  }
  invite(app, dt) {
    const H = app.hand, busy = H.held || app.wantDeep || app.follow || app.quiet; this.idle = busy ? 0 : this.idle + dt;
    if (busy) this.calling = null; else if (!this.calling && this.idle > (this.shown ? 5 : 5.5) && this.shown < 6) { const n = INVITE.find(([k]) => !this.done.has(k)); if (n) { this.calling = n[0]; this.words = n[1]; this.since = this.t; this.shown++; } }
    if (this.calling && this.t - this.since > 7) { this.done.add(this.calling); this.calling = null; this.idle = 0; }
    this.call.classList.toggle('on', !!this.calling); if (!this.calling) return; this.put(this.call, this.words); const V = app.view, w = app.world, x0 = app.cam.x; let s;
    if (this.calling === 'sea') { let x = x0; for (let i = 0; i < 26; i++) if (app.land.at(x0 - i * 0.7, 0) < w.env.sea - 0.6) { x = x0 - i * 0.7 - 1.5; break; } s = H.screen(x, w.env.sea, 0); s.y += 20; }
    else if (this.calling === 'rock') { s = H.screen(x0 + 3, app.land.at(x0 + 3, 0) - 2.2, 0); }
    else if (this.calling === 'sun') { s = H.disc(V.uSunDisc.value, 0.034); s.y += s.r + 14; } else if (this.calling === 'moon') { s = H.disc(V.uMoon.value, V.uMoon.value.w); s.y += s.r + 10; }
    else if (this.calling === 'sky') s = { x: V.w * 0.5, y: V.h * 0.14 };
    else if (this.calling === 'tree') { const q = app.flora.trees.filter((q) => q.t && q.t.alive > 0.5).sort((a, b) => Math.abs(a.x - x0) - Math.abs(b.x - x0))[0]; if (!q) return; s = H.screen(q.x, q.t.y + q.t.h, q.z); s.y -= 44; }
    else { let b = null; for (const o of app.bodies.values()) if (o.live.grow > 0.9 && (!b || Math.abs(o.x - x0) - o.z * 0.7 < Math.abs(b.x - x0) - b.z * 0.7)) b = o; if (!b) return; s = H.screen(b.x, b.top, b.z); s.y -= 38; }
    this.call.style.transform = `translate(-50%,0) translate(${Math.min(V.w - 110, Math.max(110, s.x)).toFixed(1)}px,${Math.min(V.h - 40, Math.max(12, s.y)).toFixed(1)}px)`;
  }
  tell(world, dt, app) {
    this.app = app; this.t += dt; if (this.until && this.t > this.until) { this.news.classList.remove('on'); this.until = 0; }
    if (this.t > 1 && this.first === undefined && this.t < 6) this.h1.classList.add('on'); if (this.t > 6) this.h1.classList.add('gone'); this.genBox.classList.toggle('on', app.deep > 0.05 || (this.lastDeep && this.t - this.lastDeep < 6) || !!app.follow); if (app.deep > 0.05) this.lastDeep = this.t; this.invite(app, dt);
    if ((this.k = (this.k || 0) + 1) % 10) return; let g = 0; for (const c of world.all) g += c.gen; g = world.all.length ? g / world.all.length : 0; this.put(this.gen, `Generation ${Math.round(g)}`); this.put(this.pop, `${world.all.length} alive`);
    if (!world.all.length && !this.over) { this.over = true; this.say('Nothing is left alive. Click to begin another world.', 1e9); app.wantDeep = false; setTimeout(() => addEventListener('pointerdown', () => location.reload()), 2500); }
  }
}
