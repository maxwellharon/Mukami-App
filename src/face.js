// Botox face engine: injection points anchored to 478 MediaPipe face landmarks (works for demo faces and uploaded photos),
// per-point dosing, frequency-separation fine-line softening, AI "after" blending (demo faces) and anatomical warps.

// point spec: a = landmark index | [i, j, t] (lerp) ; o = [dx, dy] in face units (outer-canthus distance), dx toward image-right, dy up
const P = (a, o = [0, 0], u) => ({ a, o, u });
export const AREAS = [
  { id: 'forehead', name: 'Forehead lines', muscle: 'Frontalis', typ: '8–20 u', per: 2, max: 4, r: [0.17, 0.12], fx: 'smooth', ai: 1, onset: 'std',
    info: 'Horizontal lines when you raise your brows. Light doses keep natural movement.',
    pts: [P([151, 10, 0.12], [-0.5, -0.05]), P([151, 10, 0.12], [-0.25, 0.0]), P([151, 10, 0.12], [0, 0.02]), P([151, 10, 0.12], [0.25, 0.0]), P([151, 10, 0.12], [0.5, -0.05])] },
  { id: 'glabella', name: 'Frown lines (11s)', muscle: 'Procerus & corrugators', typ: '15–25 u', per: 4, max: 6, r: [0.09, 0.1], fx: 'smooth', ai: 1, onset: 'std',
    info: 'The vertical "11" lines between the brows. The most common Botox treatment.',
    pts: [P(9, [0, -0.02]), P(107, [0.02, 0.08]), P(336, [-0.02, 0.08]), P(66, [0, 0.12]), P(296, [0, 0.12])] },
  { id: 'crow', name: "Crow's feet", muscle: 'Orbicularis oculi (lateral)', typ: '8–12 u / side', per: 4, max: 5, r: [0.09, 0.1], fx: 'smooth', ai: 1, onset: 'std',
    info: 'Fan-shaped lines at the outer corner of the eyes when you smile.',
    pts: [P(33, [-0.16, 0.11]), P(33, [-0.19, -0.01]), P(33, [-0.15, -0.13]), P(263, [0.16, 0.11]), P(263, [0.19, -0.01]), P(263, [0.15, -0.13])] },
  { id: 'bunny', name: 'Bunny lines', muscle: 'Nasalis', typ: '2–5 u / side', per: 2, max: 4, r: [0.06, 0.07], fx: 'smooth', onset: 'std',
    info: 'Diagonal lines on the sides of the nose when you scrunch or laugh.',
    pts: [P([6, 198, 0.45], [-0.02, 0]), P([6, 420, 0.45], [0.02, 0])] },
  { id: 'brow', name: 'Brow lift', muscle: 'Lateral orbicularis', typ: '2–4 u / side', per: 2, max: 4, r: [0.07, 0.06], fx: 'browlift', onset: 'std',
    info: 'A tiny dose under the tail of the brow gives a subtle, open-eyed lift.',
    pts: [P(46, [-0.01, -0.04]), P(276, [0.01, -0.04])] },
  { id: 'undereye', name: 'Under-eye fine lines', muscle: 'Pretarsal orbicularis', typ: '1–2 u / side', per: 1, max: 2, r: [0.09, 0.05], fx: 'smooth', onset: 'std',
    info: 'Micro-doses soften crepey fine lines under the eyes. Conservative dosing only.',
    pts: [P(145, [-0.05, -0.08]), P(374, [0.05, -0.08])] },
  { id: 'lips', name: 'Lip lines & lip flip', muscle: 'Orbicularis oris', typ: '4–6 u', per: 1, max: 2, r: [0.05, 0.06], fx: 'lipflip', onset: 'std',
    info: 'Softens vertical "smoker\'s lines" and gently rolls the upper lip out for a fuller look.',
    pts: [P(39, [-0.01, 0.05]), P(37, [0, 0.06]), P(267, [0, 0.06]), P(269, [0.01, 0.05])] },
  { id: 'dao', name: 'Mouth corners', muscle: 'Depressor anguli oris', typ: '2–4 u / side', per: 3, max: 5, r: [0.07, 0.09], fx: 'dao', onset: 'std',
    info: 'Relaxes the muscle that pulls the mouth down, lifting a sad or tired look.',
    pts: [P(61, [-0.05, -0.3]), P(291, [0.05, -0.3])] },
  { id: 'chin', name: 'Chin dimpling', muscle: 'Mentalis', typ: '4–8 u', per: 3, max: 5, r: [0.08, 0.08], fx: 'smooth', onset: 'std',
    info: 'Smooths an "orange-peel" or dimpled chin.',
    pts: [P([17, 152, 0.62], [-0.07, 0]), P([17, 152, 0.62], [0.07, 0])] },
  { id: 'jaw', name: 'Jaw slimming', muscle: 'Masseter', typ: '20–30 u / side', per: 9, max: 12, r: [0.13, 0.13], fx: 'masseter', onset: 'slow',
    info: 'Relaxes a strong chewing muscle for a slimmer, V-shaped jawline. Also eases teeth grinding. Full effect 6–8 weeks.',
    pts: [P([58, 214, 0.22], [0, 0.03]), P([172, 214, 0.22], [0, 0]), P([[58, 172, 0.5], 214, 0.42]), P([288, 434, 0.22], [0, 0.03]), P([397, 434, 0.22], [0, 0]), P([[288, 397, 0.5], 434, 0.42])] },
  { id: 'neck', name: 'Neck bands', muscle: 'Platysma', typ: '20–40 u', per: 4, max: 6, r: [0.1, 0.16], fx: 'smooth', onset: 'std',
    info: 'Softens vertical neck cords and sharpens the jawline ("Nefertiti lift").',
    pts: [P(152, [-0.24, -0.38]), P(152, [-0.26, -0.68]), P(152, [-0.27, -0.98]), P(152, [0.24, -0.38]), P(152, [0.26, -0.68]), P(152, [0.27, -0.98])] },
];
export const AREA = Object.fromEntries(AREAS.map(a => [a.id, a]));

export const PRESETS = [
  { id: 'baby', name: 'Baby Botox', sub: 'Natural, fresh · 30 u', dose: { forehead: 1, glabella: 3, crow: 2 } },
  { id: 'upper', name: 'Classic upper face', sub: 'Forehead, 11s, crow\'s feet · 64 u', dose: { forehead: 2, glabella: 4, crow: 4 } },
  { id: 'full', name: 'Full-face refresh', sub: 'Upper face + lift & lips · 82 u', dose: { forehead: 2, glabella: 4, crow: 4, brow: 2, bunny: 2, lips: 1, dao: 3 } },
  { id: 'vline', name: 'V-line jaw', sub: 'Masseter slimming · 54 u', dose: { jaw: 9 } },
];

// onset curves (fraction of full effect by day)
export function effectAt(day, kind) {
  if (kind === 'slow') { if (day < 3) return 0; if (day < 45) return ((day - 3) / 42) ** 0.9; if (day < 120) return 1; if (day < 180) return 1 - 0.75 * (day - 120) / 60; return 0.25; }
  if (day < 2) return day / 2 * 0.12; if (day < 14) return 0.12 + 0.88 * ((day - 2) / 12) ** 0.8; if (day < 90) return 1; if (day < 150) return 1 - 0.8 * (day - 90) / 60; return Math.max(0, 0.2 - 0.2 * (day - 150) / 30);
}
export function dayLabel(d) { if (d === 0) return 'Day 0 · injection day'; if (d < 14) return `Day ${d} · kicking in`; if (d === 14) return 'Day 14 · peak result'; if (d < 90) return `Week ${Math.round(d / 7)} · full effect`; if (d < 150) return `Month ${(d / 30).toFixed(1)} · gradually wearing off`; return `Month ${(d / 30).toFixed(1)} · top-up due`; }

function lmAt(lm, a) { if (typeof a === 'number') return lm[a]; const p = lmAt(lm, a[0]), q = lmAt(lm, a[1]), t = a[2]; return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; }
// returns the face frame in pixels: s (scale), r (right unit), u (up unit), pts per area
export function facePoints(lm, W, H) {
  const px = i => [lm[i][0] * W, lm[i][1] * H];
  const L = lm.map(p => [p[0] * W, p[1] * H]);
  const a = px(33), b = px(263); const dx = b[0] - a[0], dy = b[1] - a[1]; const s = Math.hypot(dx, dy); const r = [dx / s, dy / s], u = [r[1], -r[0]];
  const out = {};
  for (const A of AREAS) out[A.id] = A.pts.map(p => { const c = lmAt(L, p.a); return [c[0] + (p.o[0] * r[0] + p.o[1] * u[0]) * s, c[1] + (p.o[0] * r[1] + p.o[1] * u[1]) * s]; });
  return { s, r, u, pts: out, L, center: px(1) };
}

// affine-fit a template landmark set onto 3 user points (right eye outer, left eye outer, mouth centre)
export function fitTemplate(tpl, eR, eL, mo) {
  const A = [tpl[33], tpl[263], [(tpl[13][0] + tpl[14][0]) / 2, (tpl[13][1] + tpl[14][1]) / 2]], B = [eR, eL, mo];
  // solve x' = a x + b y + c ; y' = d x + e y + f
  const m = A.map(p => [p[0], p[1], 1]); const det = M3det(m);
  const solve = col => { const r = []; for (let k = 0; k < 3; k++) { const mm = m.map((row, i) => row.map((v, j) => j === k ? B[i][col] : v)); r.push(M3det(mm) / det); } return r; };
  const X = solve(0), Y = solve(1);
  return tpl.map(p => [X[0] * p[0] + X[1] * p[1] + X[2], Y[0] * p[0] + Y[1] * p[1] + Y[2]]);
}
function M3det(m) { return m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]); }

export class FaceSim {
  constructor(canvas) { this.c = canvas; this.ctx = canvas.getContext('2d', { willReadFrequently: true }); this.before = null; this.after = null; this.lm = null; this.mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }; }
  set(before, after, lm, maxDim = 960, aiAll = false) {
    this.aiAll = aiAll;
    const sc = Math.min(1, maxDim / Math.max(before.naturalWidth || before.width, before.naturalHeight || before.height));
    const W = this.W = Math.round((before.naturalWidth || before.width) * sc), H = this.H = Math.round((before.naturalHeight || before.height) * sc);
    this.c.width = W; this.c.height = H; this.before = before; this.after = after; this.lm = lm;
    this.F = facePoints(lm, W, H);
    const b = this.mk(W, H); b.getContext('2d').drawImage(before, 0, 0, W, H); this.bC = b; this.orig = b.getContext('2d').getImageData(0, 0, W, H);
    if (after) { const a = this.mk(W, H); a.getContext('2d').drawImage(after, 0, 0, W, H); this.aC = a; } else this.aC = null;
    // blur pyramid used for frequency separation (computed once per image)
    this.blurL = this._blur(b, Math.max(10, Math.round(W / 70))); this.blurS = this._blur(b, 2);
    this.mAI = this.mk(W, H); this.mS = this.mk(W, H); this.work = this.mk(W, H);
  }
  _blur(src, k) { const W = this.W, H = this.H; const sw = Math.max(2, Math.round(W / k)), sh = Math.max(2, Math.round(H / k)); const t = this.mk(sw, sh), tc = t.getContext('2d'); tc.imageSmoothingEnabled = true; tc.imageSmoothingQuality = 'high'; tc.drawImage(src, 0, 0, sw, sh); const t2 = this.mk(Math.max(2, sw >> 1), Math.max(2, sh >> 1)); if (k > 6) { t2.getContext('2d').drawImage(t, 0, 0, t2.width, t2.height); tc.clearRect(0, 0, sw, sh); tc.drawImage(t2, 0, 0, sw, sh); } const o = this.mk(W, H), oc = o.getContext('2d'); oc.imageSmoothingEnabled = true; oc.imageSmoothingQuality = 'high'; oc.drawImage(t, 0, 0, W, H); return oc.getImageData(0, 0, W, H).data; }
  _blob(ctx, x, y, rx, ry, a) {
    if (a <= 0.003) return; ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(this.F.r[1], this.F.r[0])); ctx.scale(rx, ry);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.45, `rgba(255,255,255,${a * 0.8})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 1, 0, 7); ctx.fill(); ctx.restore();
  }
  // state: { dose: {pointKey: units}, day, split (0..1 or null) }
  render(st) {
    if (!this.before) return; const { W, H, F } = this; const ctx = this.ctx; const s = F.s;
    const mA = this.mAI.getContext('2d'), mS = this.mS.getContext('2d'); mA.clearRect(0, 0, W, H); mS.clearRect(0, 0, W, H);
    mA.globalCompositeOperation = mS.globalCompositeOperation = 'lighter';
    const warps = []; let anyAI = false, anyS = false;
    for (const A of AREAS) {
      const tf = effectAt(st.day, A.onset); if (tf <= 0) continue;
      const pts = F.pts[A.id]; let sum = 0;
      pts.forEach((p, i) => {
        const u = st.dose[A.id + i] || 0; if (!u) return; sum += u;
        const e = Math.min(1.15, u / A.per) ** 0.75 * tf; const rx = A.r[0] * s * 1.25, ry = A.r[1] * s * 1.25;
        if ((A.ai || this.aiAll) && this.aC) { this._blob(mA, p[0], p[1], rx * 1.15, ry * 1.15, Math.min(1, e)); anyAI = true; }
        this._blob(mS, p[0], p[1], rx, ry, Math.min(1, e * ((A.ai || this.aiAll) && this.aC ? 0.5 : 0.95))); anyS = true;
        if (A.fx === 'masseter') warps.push({ x: p[0], y: p[1], r: 0.2 * s, dx: (p[0] < F.center[0] ? -1 : 1) * F.r[0], dy: (p[0] < F.center[0] ? -1 : 1) * F.r[1], m: 0.016 * s * Math.min(1.2, u / A.per) * tf });
        if (A.fx === 'browlift') warps.push({ x: p[0], y: p[1] + F.u[1] * 0.06 * s, r: 0.16 * s, dx: -F.u[0], dy: -F.u[1], m: 0.022 * s * Math.min(1.2, u / A.per) * tf });
        if (A.fx === 'dao') warps.push({ x: p[0], y: p[1] + F.u[1] * 0.24 * s, r: 0.11 * s, dx: -F.u[0], dy: -F.u[1], m: 0.014 * s * Math.min(1.2, u / A.per) * tf });
        if (A.fx === 'lipflip') warps.push({ x: p[0], y: p[1] + F.u[1] * 0.07 * s, r: 0.07 * s, dx: -F.u[0], dy: -F.u[1], m: 0.006 * s * Math.min(1.2, u / A.per) * tf });
      });
    }
    // 1. base + AI after
    const wc = this.work.getContext('2d'); wc.globalCompositeOperation = 'source-over'; wc.clearRect(0, 0, W, H); wc.drawImage(this.bC, 0, 0);
    if (anyAI) { const t = this.mk(W, H), tc = t.getContext('2d'); tc.drawImage(this.mAI, 0, 0); tc.globalCompositeOperation = 'source-in'; tc.drawImage(this.aC, 0, 0); wc.drawImage(t, 0, 0); }
    let img = wc.getImageData(0, 0, W, H); const d = img.data;
    // 2. frequency separation: remove mid frequencies (wrinkles) while keeping pores
    if (anyS) {
      const m = mS.getImageData(0, 0, W, H).data, BL = this.blurL, BS = this.blurS;
      for (let i = 0; i < d.length; i += 4) {
        const a = m[i + 3] / 255; if (a < 0.004) continue; const k = a * 0.92;
        for (let c = 0; c < 3; c++) { const mid = BS[i + c] - BL[i + c]; d[i + c] = d[i + c] - mid * k + (mid < 0 ? -mid * 0.12 * k : 0); }
      }
    }
    // 3. anatomical warps (backward mapping)
    if (warps.length) {
      const src = new Uint8ClampedArray(d); const G = 6, gw = Math.ceil(W / G) + 1, gh = Math.ceil(H / G) + 1; const gx = new Float32Array(gw * gh), gy = new Float32Array(gw * gh); let any = false;
      for (const w of warps) {
        const x0 = Math.max(0, Math.floor((w.x - 2.2 * w.r) / G)), x1 = Math.min(gw - 1, Math.ceil((w.x + 2.2 * w.r) / G)), y0 = Math.max(0, Math.floor((w.y - 2.2 * w.r) / G)), y1 = Math.min(gh - 1, Math.ceil((w.y + 2.2 * w.r) / G));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const ddx = x * G - w.x, ddy = y * G - w.y; const f = Math.exp(-(ddx * ddx + ddy * ddy) / (w.r * w.r)); gx[y * gw + x] += w.dx * w.m * f; gy[y * gw + x] += w.dy * w.m * f; any = true; }
      }
      if (any) for (let y = 0; y < H; y++) {
        const fy = y / G, iy = fy | 0, ty = fy - iy;
        for (let x = 0; x < W; x++) {
          const fx = x / G, ix = fx | 0, tx = fx - ix, g = iy * gw + ix;
          const ox = (gx[g] * (1 - tx) + gx[g + 1] * tx) * (1 - ty) + (gx[g + gw] * (1 - tx) + gx[g + gw + 1] * tx) * ty;
          const oy = (gy[g] * (1 - tx) + gy[g + 1] * tx) * (1 - ty) + (gy[g + gw] * (1 - tx) + gy[g + gw + 1] * tx) * ty;
          if (ox * ox + oy * oy < 0.0025) continue;
          let sx = x + ox, sy = y + oy; if (sx < 0) sx = 0; if (sy < 0) sy = 0; if (sx > W - 1.001) sx = W - 1.001; if (sy > H - 1.001) sy = H - 1.001;
          const x0 = sx | 0, y0 = sy | 0, ax = sx - x0, ay = sy - y0, i00 = (y0 * W + x0) * 4, i10 = i00 + 4, i01 = i00 + W * 4, i11 = i01 + 4, o = (y * W + x) * 4;
          for (let c = 0; c < 3; c++) d[o + c] = (src[i00 + c] * (1 - ax) + src[i10 + c] * ax) * (1 - ay) + (src[i01 + c] * (1 - ax) + src[i11 + c] * ax) * ay;
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    if (st.split != null) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, st.split * W, H); ctx.clip(); ctx.drawImage(this.bC, 0, 0); ctx.restore(); }
  }
}
