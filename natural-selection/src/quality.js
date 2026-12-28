// Steps detail down when the display cannot keep up. It judges by the median of recent frames, so one hitch
// does not count, and it never steps back up by itself: that would oscillate. A reload starts from the top again.
const LEVELS = [
  { scale: 1, plants: 1, samples: 4 }, { scale: 0.85, plants: 0.8, samples: 4 }, { scale: 0.72, plants: 0.55, samples: 2 }, { scale: 0.58, plants: 0.35, samples: 0 }, { scale: 0.45, plants: 0.2, samples: 0 },
];
export class Quality {
  constructor(app, start = 0) { this.app = app; this.level = 0; this.times = []; this.rest = 1.5; this.dpr = app.view.dpr; if (start) this.set(start); }
  set(n) {
    this.level = Math.min(LEVELS.length - 1, n); const L = LEVELS[this.level], { view, flora } = this.app;
    view.dpr = this.dpr * L.scale; view.samples = L.samples; view.resize();
    for (const m of [flora.grass, flora.leaves]) { m.userData.all ??= m.geometry.instanceCount; m.geometry.instanceCount = Math.round(m.userData.all * L.plants); }
    this.times.length = 0; this.rest = 1.5;
  }
  frame(ms) {
    if (this.rest > 0) { this.rest -= ms / 1000; return; } if (ms > 250) return; // a tab switch, not a slow frame
    this.times.push(ms); if (this.times.length < 90) return;
    const mid = this.times.sort((a, b) => a - b)[45]; this.times.length = 0; if (mid > 21 && this.level < LEVELS.length - 1) this.set(this.level + 1);
  }
}
