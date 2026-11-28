// Liposuction preview on the user's own photo: zones are anchored to body landmarks (MediaPipe pose or 4 manual markers)
// and each selected zone gets an anatomical contour warp.
export const PZONES = {
  chin: { label: 'Double chin' }, arms: { label: 'Arms' }, abdomen: { label: 'Abdomen' }, flanks: { label: 'Love handles' }, back: { label: 'Hips' }, thighs: { label: 'Thighs' },
};
// keypoints: {ls, rs, lh, rh, lk, rk, le, re, nose, mouth} in pixels  (l/r = image left/right)
export function keypointsFromPose(p, W, H) {
  const g = i => [p[i][0] * W, p[i][1] * H, p[i][2] == null ? 1 : p[i][2]];
  const A = g(11), B = g(12); // 11 = person's left shoulder (image right when facing camera)
  const [ls, rs] = A[0] < B[0] ? [A, B] : [B, A];
  const C = g(23), D = g(24); const [lh, rh] = C[0] < D[0] ? [C, D] : [D, C];
  const E = g(25), F = g(26); const [lk, rk] = E[0] < F[0] ? [E, F] : [F, E];
  const G = g(13), Hh = g(14); const [le, re] = G[0] < Hh[0] ? [G, Hh] : [Hh, G];
  const nose = g(0), mouth = [(g(9)[0] + g(10)[0]) / 2, (g(9)[1] + g(10)[1]) / 2, Math.min(g(9)[2], g(10)[2])];
  return { ls, rs, lh, rh, lk, rk, le, re, nose, mouth };
}
export function keypointsManual(ls, rs, lh, rh) {
  const sw = rs[0] - ls[0], tor = ((lh[1] + rh[1]) - (ls[1] + rs[1])) / 2;
  return { ls, rs, lh, rh, lk: [lh[0] + sw * 0.05, lh[1] + tor * 0.95], rk: [rh[0] - sw * 0.05, rh[1] + tor * 0.95], le: [ls[0] - sw * 0.08, ls[1] + tor * 0.55], re: [rs[0] + sw * 0.08, rs[1] + tor * 0.55], nose: [(ls[0] + rs[0]) / 2, ls[1] - tor * 0.42], mouth: [(ls[0] + rs[0]) / 2, ls[1] - tor * 0.3] };
}
const mid = (a, b, t = 0.5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export function zoneAnchors(k) {
  const sh = mid(k.ls, k.rs), hp = mid(k.lh, k.rh), sw = Math.abs(k.rs[0] - k.ls[0]);
  const waistY = sh[1] + (hp[1] - sh[1]) * 0.66, wHalf = Math.abs(k.rh[0] - k.lh[0]) * 0.5 + sw * 0.12;
  return {
    abdomen: [[hp[0], sh[1] + (hp[1] - sh[1]) * 0.78]],
    flanks: [[hp[0] - wHalf * 0.98, waistY], [hp[0] + wHalf * 0.98, waistY]],
    back: [[k.lh[0] - sw * 0.2, k.lh[1] + sw * 0.05], [k.rh[0] + sw * 0.2, k.rh[1] + sw * 0.05]],
    thighs: [mid(k.lh, k.lk, 0.4).map((v, i) => i ? v : v - sw * 0.14), mid(k.rh, k.rk, 0.4).map((v, i) => i ? v : v + sw * 0.14)],
    arms: [mid(k.ls, k.le, 0.55).map((v, i) => i ? v : v - sw * 0.07), mid(k.rs, k.re, 0.55).map((v, i) => i ? v : v + sw * 0.07)],
    chin: [[k.mouth[0], k.mouth[1] + sw * 0.17]],
  };
}
export class BodyPhotoSim {
  constructor(canvas) { this.c = canvas; this.ctx = canvas.getContext('2d', { willReadFrequently: true }); }
  set(img, k, maxDim = 1000) {
    const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height; const sc = Math.min(1, maxDim / Math.max(iw, ih));
    const W = this.W = Math.round(iw * sc), H = this.H = Math.round(ih * sc); this.c.width = W; this.c.height = H; this.sc = sc;
    const t = document.createElement('canvas'); t.width = W; t.height = H; const tc = t.getContext('2d'); tc.drawImage(img, 0, 0, W, H); this.bC = t; this.orig = tc.getImageData(0, 0, W, H);
    this.k = k;
  }
  // zones: Set, amt 0..1, split null|0..1
  render(zones, amt, split) {
    const { W, H, k } = this; const src = this.orig.data; const out = this.ctx.createImageData(W, H), d = out.data; d.set(src);
    if (zones.size && amt > 0) {
      const G = 6, gw = Math.ceil(W / G) + 1, gh = Math.ceil(H / G) + 1, gx = new Float32Array(gw * gh), gy = new Float32Array(gw * gh);
      const sh = mid(k.ls, k.rs), hp = mid(k.lh, k.rh), sw = Math.abs(k.rs[0] - k.ls[0]) || W * 0.3, tor = Math.max(10, hp[1] - sh[1]);
      const cx = hp[0];
      const band = (yc, ry, str, xr) => { // horizontal compression of the torso band toward the midline
        for (let gyI = 0; gyI < gh; gyI++) { const y = gyI * G; const fy = Math.exp(-(((y - yc) / ry) ** 2)); if (fy < 0.01) continue;
          for (let gxI = 0; gxI < gw; gxI++) { const x = gxI * G; const dx = x - cx; const ax = Math.abs(dx) / xr; const fx = ax < 1 ? ax : Math.max(0, 1 - (ax - 1) * 0.9); gx[gyI * gw + gxI] += dx * str * fy * fx * 0.5; } }
      };
      const limb = (a, b, rad, str) => { // compress toward a limb axis a->b
        const vx = b[0] - a[0], vy = b[1] - a[1], L2 = vx * vx + vy * vy || 1, Lh = Math.sqrt(L2);
        for (let gyI = 0; gyI < gh; gyI++) for (let gxI = 0; gxI < gw; gxI++) {
          const x = gxI * G, y = gyI * G; let t = ((x - a[0]) * vx + (y - a[1]) * vy) / L2; const ft = t < 0 ? Math.exp(-((t * Lh / (rad * 0.8)) ** 2)) : t > 1 ? Math.exp(-(((t - 1) * Lh / (rad * 0.8)) ** 2)) : 1; if (ft < 0.01) continue;
          t = Math.max(0, Math.min(1, t)); const px = a[0] + vx * t, py = a[1] + vy * t; const ex = x - px, ey = y - py; const dist = Math.hypot(ex, ey); const fd = dist < rad ? dist / rad : Math.max(0, 1 - (dist - rad) / (rad * 0.9)); const pr = Math.sin(Math.PI * Math.min(1, t * 1.1 + 0.05)) ** 0.5;
          gx[gyI * gw + gxI] += ex * str * fd * ft * pr; gy[gyI * gw + gxI] += ey * str * fd * ft * pr;
        }
      };
      const a = amt;
      if (zones.has('flanks')) band(sh[1] + tor * 0.66, tor * 0.2, 0.2 * a, sw * 0.62);
      if (zones.has('abdomen')) { band(sh[1] + tor * 0.82, tor * 0.18, 0.1 * a, sw * 0.55); // lower-belly lift
        for (let gyI = 0; gyI < gh; gyI++) { const y = gyI * G; const fy = Math.exp(-(((y - (sh[1] + tor * 0.92)) / (tor * 0.16)) ** 2)); if (fy < 0.01) continue; for (let gxI = 0; gxI < gw; gxI++) { const x = gxI * G; const fx = Math.exp(-(((x - cx) / (sw * 0.42)) ** 2)); gy[gyI * gw + gxI] += tor * 0.045 * a * fy * fx; } } }
      if (zones.has('back')) band(hp[1] + tor * 0.06, tor * 0.16, 0.16 * a, sw * 0.7);
      if (zones.has('thighs')) { limb(k.lh, k.lk, sw * 0.24, 0.24 * a); limb(k.rh, k.rk, sw * 0.24, 0.24 * a); }
      if (zones.has('arms')) { limb(k.ls, k.le, sw * 0.14, 0.26 * a); limb(k.rs, k.re, sw * 0.14, 0.26 * a); }
      if (zones.has('chin')) { const c = [k.mouth[0], k.mouth[1] + sw * 0.2]; for (let gyI = 0; gyI < gh; gyI++) for (let gxI = 0; gxI < gw; gxI++) { const x = gxI * G, y = gyI * G; const f = Math.exp(-(((x - c[0]) / (sw * 0.26)) ** 2 + ((y - c[1]) / (sw * 0.12)) ** 2)); gy[gyI * gw + gxI] += sw * 0.05 * a * f; gx[gyI * gw + gxI] += (x - c[0]) * 0.1 * a * f; } }
      for (let y = 0; y < H; y++) {
        const fy = y / G, iy = fy | 0, ty = fy - iy;
        for (let x = 0; x < W; x++) {
          const fx = x / G, ix = fx | 0, tx = fx - ix, g = iy * gw + ix;
          const ox = (gx[g] * (1 - tx) + gx[g + 1] * tx) * (1 - ty) + (gx[g + gw] * (1 - tx) + gx[g + gw + 1] * tx) * ty;
          const oy = (gy[g] * (1 - tx) + gy[g + 1] * tx) * (1 - ty) + (gy[g + gw] * (1 - tx) + gy[g + gw + 1] * tx) * ty;
          if (ox * ox + oy * oy < 0.003) continue;
          let sx = x + ox, sy = y + oy; if (sx < 0) sx = 0; if (sy < 0) sy = 0; if (sx > W - 1.001) sx = W - 1.001; if (sy > H - 1.001) sy = H - 1.001;
          const x0 = sx | 0, y0 = sy | 0, ax = sx - x0, ay = sy - y0, i00 = (y0 * W + x0) * 4, i10 = i00 + 4, i01 = i00 + W * 4, i11 = i01 + 4, o = (y * W + x) * 4;
          for (let c = 0; c < 3; c++) d[o + c] = (src[i00 + c] * (1 - ax) + src[i10 + c] * ax) * (1 - ay) + (src[i01 + c] * (1 - ax) + src[i11 + c] * ax) * ay;
        }
      }
    }
    this.ctx.putImageData(out, 0, 0);
    if (split != null) { this.ctx.save(); this.ctx.beginPath(); this.ctx.rect(0, 0, split * W, H); this.ctx.clip(); this.ctx.drawImage(this.bC, 0, 0); this.ctx.restore(); }
  }
}
