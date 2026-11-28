// Photoreal 360° turntable built from 5 AI photographs per state (0,45,90,135,180 deg);
// 225/270/315 are mirrored. Smooth drag rotation with crossfades, inertia and snapping.
const ANG = [0, 45, 90, 135, 180];
const VIEWS = [[0, 0], [1, 0], [2, 0], [3, 0], [4, 0], [3, 1], [2, 1], [1, 1]]; // [imageIndex, mirrored]
const loadI = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

export class Turntable {
  constructor(canvas) {
    this.c = canvas; this.g = canvas.getContext('2d'); this.sets = {}; this.sex = 'f';
    this.ang = 0; this.vel = 0; this.target = null; this.ba = 0; this.split = null; this.raf = 0; this.drag = false; this.onAngle = null;
    this._loop = this._loop.bind(this);
  }
  fetch(sex) {
    if (!this.sets[sex]) this.sets[sex] = (async () => {
      const s = sex === 'f' ? 'w' : 'm';
      const imgs = await Promise.all(ANG.flatMap(a => [loadI(`v360/${s}_${a}_b.jpg`), loadI(`v360/${s}_${a}_a.jpg`)]));
      return ANG.map((_, i) => ({ b: imgs[i * 2], a: imgs[i * 2 + 1] }));
    })();
    return this.sets[sex];
  }
  async load(sex) {
    this.want = sex; const set = await this.fetch(sex); if (this.want !== sex) return set; this.sex = sex; this.cur = set;
    const w = set[0].b.width, h = set[0].b.height; if (this.c.width !== w) { this.c.width = w; this.c.height = h; }
    this.draw(); return set;
  }
  _view(k, alpha) { // draw view k (0..7) blended before/after
    const [ii, mir] = VIEWS[(k % 8 + 8) % 8]; const v = this.cur[ii]; const g = this.g, W = this.c.width, H = this.c.height;
    g.save(); if (mir) { g.translate(W, 0); g.scale(-1, 1); }
    const sp = this.split;
    if (sp != null) {
      g.globalAlpha = alpha; g.drawImage(v.a, 0, 0, W, H);
      g.beginPath(); const x = mir ? W - sp * W : 0, w = sp * W; g.rect(x, 0, w, H); g.clip(); g.drawImage(v.b, 0, 0, W, H);
    } else {
      g.globalAlpha = alpha; g.drawImage(v.b, 0, 0, W, H);
      if (this.ba > 0.001) { g.globalAlpha = alpha * this.ba; g.drawImage(v.a, 0, 0, W, H); }
    }
    g.restore();
  }
  draw() {
    if (!this.cur) return; const p = ((this.ang % 360) + 360) % 360 / 45; const k = Math.floor(p); let f = p - k;
    f = f < 0.32 ? 0 : f > 0.68 ? 1 : (f - 0.32) / 0.36; f = f * f * (3 - 2 * f); // hold each angle, quick crossfade between
    this.g.globalAlpha = 1; this._view(k, 1); if (f > 0.002) this._view(k + 1, f);
    this.onAngle && this.onAngle(this.ang);
  }
  spinTo(deg) { this.target = deg; this.vel = 0; this._kick(); }
  spinBy(d) { this.spinTo((this.target == null ? this.ang : this.target) + d); }
  _kick() { if (!this.raf) this.raf = requestAnimationFrame(this._loop); }
  _loop() {
    this.raf = 0; let moving = false;
    if (this.drag) { moving = true; }
    else if (this.target != null) { const d = this.target - this.ang; if (Math.abs(d) < 0.15) { this.ang = this.target; this.target = null; } else { this.ang += d * 0.12; moving = true; } }
    else if (Math.abs(this.vel) > 0.05) { this.ang += this.vel; this.vel *= 0.92; moving = true; if (Math.abs(this.vel) <= 0.6) { this.target = Math.round(this.ang / 45) * 45; this.vel = 0; } }
    this.draw(); if (moving) this._kick();
  }
  bind(el) {
    let lx = 0, lt = 0, v = 0;
    el.addEventListener('pointerdown', e => { if (e.target.closest('button,input,.split')) return; this.drag = true; this.target = null; lx = e.clientX; lt = performance.now(); v = 0; try { el.setPointerCapture(e.pointerId); } catch (_) { } this._kick(); this.onDrag && this.onDrag(); });
    el.addEventListener('pointermove', e => { if (!this.drag) return; const dx = e.clientX - lx, now = performance.now(); lx = e.clientX; const d = -dx * 0.55; this.ang += d; v = d / Math.max(1, now - lt) * 16; lt = now; this.draw(); });
    const up = () => { if (!this.drag) return; this.drag = false; this.vel = Math.max(-14, Math.min(14, v)); if (Math.abs(this.vel) < 0.8) { this.vel = 0; this.target = Math.round(this.ang / 45) * 45; } this._kick(); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
}
