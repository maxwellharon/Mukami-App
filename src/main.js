import { BodyView, fatFromBMI, ZONES } from './body.js';
import { BotoxScene, LipoScene } from './scenes.js';
import { AREAS, AREA, PRESETS, effectAt, dayLabel, FaceSim, fitTemplate } from './face.js';
import { Turntable } from './v360.js';
import { BodyPhotoSim, keypointsFromPose, keypointsManual, zoneAnchors, PZONES } from './bodyphoto.js';

const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const KES = n => 'KES ' + Math.round(n).toLocaleString('en-KE');
const native = window.AndroidBridge;
const buzz = (ms = 12) => { try { if (native && native.vibrate) native.vibrate(ms); else navigator.vibrate && navigator.vibrate(ms); } catch (e) { } };
const toast = (t, ms = 2600) => { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => el.classList.remove('on'), ms); };
const CLINIC_PHONE = '254759067388';
const APP_VER = '3.3';
const openUrl = u => { if (native && native.openUrl) native.openUrl(u); else window.open(u, '_blank'); };
const ZK = ['abdomen', 'flanks', 'back', 'thighs', 'arms', 'chin'];

/* ---------- settings & prices ---------- */
const DEF = { unit: 1000, p360: 625000, area1: 280000, areaX: 110000, thigh: 160000, arm: 120000, chin: 90000, spread: 10, key: '', model: 'gemini-2.5-flash-image' };
const S = Object.assign({}, DEF, JSON.parse(localStorage.getItem('jp_settings') || '{}'));
const saveS = () => localStorage.setItem('jp_settings', JSON.stringify(S));

function fill(el) { const p = (el.value - el.min) / (el.max - el.min) * 100; el.style.setProperty('--p', p + '%'); }
document.addEventListener('input', e => { if (e.target.type === 'range') fill(e.target); });
function sheet(t, html, okText = 'Done') { $('#sheetT').textContent = t; $('#sheetB').innerHTML = html; $('#sheetOk').textContent = okText; $('#sheetOk').classList.toggle('hidden', !okText); $('#sheet').classList.remove('hidden'); }
const closeSheet = () => $('#sheet').classList.add('hidden');
$('#sheetOk').onclick = closeSheet; $('#sheet').onclick = e => { if (e.target.id === 'sheet') closeSheet(); };

/* ---------- 3D body (with no-WebGL fallback) ---------- */
let NO3D = true; const qs = new URLSearchParams(location.search); if (qs.get('3d')) NO3D = false;
function stubBody() {
  const u = new Proxy({}, { get: (t, k) => t[k] || (t[k] = { value: 0 }) }); const nop = () => { };
  return { u, ready: false, loaded: new Promise(() => { }), attach(h) { FB.attach(h); }, stop: nop, start: nop, focus: nop, view: nop, setFat: nop, setHeight: nop, _update: nop, resize: nop, measureWaist: () => 0, set onFrame(f) { }, dirty: false, stub: true };
}
let body;
try { if (NO3D) throw new Error('forced'); body = new BodyView(); } catch (e) { NO3D = true; console.warn('3D unavailable: ' + e.message); body = stubBody(); }
const markersEl = document.createElement('div'); markersEl.className = 'markers'; if (!NO3D) body.markers = markersEl;
const FB = {
  NA: 12, LV: [22, 27, 32, 37], man: null, views: new Map(), ang: 1,
  key(sex, lv, st, a) { return `fb/${sex}_${lv}_${st}_${a}.jpg`; },
  lvl(bmi) { let bi = 0; this.LV.forEach((v, i) => { if (Math.abs(v - bmi) < Math.abs(this.LV[bi] - bmi)) bi = i; }); return bi; },
  attach(host) {
    if (!this.views.has(host)) {
      const w = document.createElement('div'); w.className = 'fbv'; w.innerHTML = '<img class="fb0" alt=""><img class="fb1" alt="">'; host.appendChild(w);
      let dx = null, acc = 0;
      w.addEventListener('pointerdown', e => { dx = e.clientX; acc = 0; try { w.setPointerCapture(e.pointerId); } catch (_) { } FB.touched = Date.now(); });
      w.addEventListener('pointermove', e => { if (dx == null) return; acc += e.clientX - dx; dx = e.clientX; while (Math.abs(acc) > 22) { FB.ang = (FB.ang + (acc > 0 ? -1 : 1) + FB.NA) % FB.NA; acc -= Math.sign(acc) * 22; FB.render(); } FB.touched = Date.now(); });
      const up = () => dx = null; w.addEventListener('pointerup', up); w.addEventListener('pointercancel', up);
      this.views.set(host, w);
    }
    this.cur = host; this.render();
    if (!this.spin) this.spin = setInterval(() => { if (this.cur && Date.now() - (this.touched || 0) > 4000 && document.visibilityState !== 'hidden') { this.ang = (this.ang + 1) % this.NA; this.render(); } }, 650);
  },
  setView(v) { this.ang = { front: 0, side: 3, back: 6 }[v]; this.touched = Date.now(); this.render(); },
  render() {
    const w = this.views.get(this.cur); if (!w) return;
    const bmi = L.w / ((L.h / 100) ** 2); const lv = this.lvl(bmi); const sx = current === 'body' ? L.sex : 0;
    const a = w.querySelector('.fb0'), b = w.querySelector('.fb1');
    const s0 = this.key(sx, lv, 0, this.ang), s1 = this.key(sx, lv, 1, this.ang);
    if (a.getAttribute('src') !== s0) a.src = s0; if (b.getAttribute('src') !== s1) b.src = s1;
    b.style.opacity = current === 'body' ? L.after : 0;
    if (this.preKey !== sx + '_' + lv) { this.preKey = sx + '_' + lv; for (let i = 0; i < this.NA; i++) for (const st of [0, 1]) { const im = new Image(); im.src = this.key(sx, lv, st, i); } }
  },
};

/* ---------- router ---------- */
let current = 'home'; const hist = [];
const TITLES = { home: 'Sculpt Studio', body: 'Body Studio', face: 'Face Studio', plan: 'My Plan', doctor: 'Help & FAQ', settings: 'Settings', care: 'Care & Planning' };
let botoxScene, lipoScene;
function go(id, push = true) {
  if (id === current) { onShow(); return; }
  if (push) hist.push(current);
  $$('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  $$('#bottomnav button').forEach(b => b.classList.toggle('on', b.dataset.go === id));
  current = id; $('#backBtn').style.visibility = id === 'home' ? 'hidden' : 'visible'; $('#pageTitle').textContent = TITLES[id] || 'Sculpt Studio';
  $('#' + id).scrollTop = 0; onShow(); buzz(8);
}
function activeTab(group) { const t = $(`.tabs[data-group=${group}] .tab.active`); return t && t.dataset.tab; }
function setTab(group, tab) { const tb = $(`.tabs[data-group=${group}]`); tb.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x.dataset.tab === tab)); tb.parentElement.querySelectorAll(':scope > .pane').forEach(p => p.classList.toggle('active', p.id === tab)); }
function onShow() {
  body.stop(); botoxScene && botoxScene.stop(); lipoScene && lipoScene.stop(); body.showMarkers = false;
  if (current === 'home') heroStart(); else heroStop();
  if (current === 'body') {
    const t = activeTab('body');
    if (t === 'b360') v3Show();
    if (t === 'bLive') prShow();
    if (t === 'b3d') { body.attach($('#lipoHost')); body.autoRotate = false; body.showMarkers = true; applyBody(); }
    if (t === 'bHow') { lipoScene = lipoScene || makeScene(LipoScene, '#lipoHowHost', lipoUI, 'lipo'); lipoScene && lipoScene.start(); }
    if (t === 'bReal') setTimeout(() => lipoCompare.sweep(), 250);
    if (t === 'bPhoto') renderBP();
  }
  if (current === 'face') { const t = activeTab('face'); if (t === 'fHow') { botoxScene = botoxScene || makeScene(BotoxScene, '#botoxHowHost', botoxUI, 'botox'); botoxScene && botoxScene.start(); } else faceShow(); }
  if (current === 'plan') renderPlan();
  if (current === 'settings') loadSettingsForm();
  if (current === 'care') careShow();
}
function makeScene(C, sel, ui, kind) {
  { try { return new C($(sel), ui); } catch (e) { console.warn(e); } }
  const h = $(sel); if (!h.querySelector('.no3d')) h.insertAdjacentHTML('beforeend', `<div class="no3d"><img src="${kind === 'lipo' ? 'img/body_f_after.jpg' : 'img/face_f_after.jpg'}" alt=""><p>This phone can't show live 3D animations. The ${kind === 'lipo' ? '3D Studio' : 'Face Studio'} tab still shows your results.</p></div>`);
  return null;
}
window.appBack = () => {
  if (!$('#sheet').classList.contains('hidden')) { closeSheet(); return true; }
  if (!$('#onboard').classList.contains('hidden')) { endOnboard(); return true; }
  if (hist.length) { go(hist.pop(), false); return true; } return false;
};
$('#backBtn').onclick = () => window.appBack();
$('#settingsBtn').onclick = () => go('settings');
document.addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (!g) return; e.preventDefault();
  if (g.dataset.plan) setTab('plan', g.dataset.plan === 'quote' ? 'pQuote' : 'pSaved');
  if (g.dataset.care) setTab('care', g.dataset.care);
  go(g.dataset.go);
});
$$('.tabs').forEach(tb => tb.addEventListener('click', e => { const b = e.target.closest('.tab'); if (!b) return; setTab(tb.dataset.group, b.dataset.tab); onShow(); buzz(8); }));
window.addEventListener('resize', () => { body.resize(); botoxScene && botoxScene.resize(); lipoScene && lipoScene.resize(); placeFacePts(); placeBP(); });
function seg(id, cb) { const el = $(id); el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b || !b.dataset.v) return; el.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); cb(b.dataset.v, b); buzz(8); }); }

/* ================= LIPO 3D ================= */
const L = { sex: 0, w: 92, h: 165, zones: new Set(['abdomen', 'flanks']), after: 0, stage: 0, swell: 0, removedL: 0 };
const RECOV = [
  { after: 0, swell: 0, t: 'Your current shape. Choose areas, then tap Simulate.' },
  { after: 1, swell: 1, t: '<b>Day 1.</b> Treated areas are swollen and you wear a compression garment. Most people walk the same day.' },
  { after: 1, swell: 0.7, t: '<b>Week 1.</b> Swelling and bruising are easing. Many patients return to desk work in 5–10 days.' },
  { after: 1, swell: 0.38, t: '<b>Month 1.</b> Your new contour is clearly visible. Light exercise is usually fine again.' },
  { after: 1, swell: 0.1, t: '<b>Month 3.</b> Most swelling has resolved. This is close to your final result.' },
  { after: 1, swell: 0, t: '<b>Month 6.</b> Final, settled result. Removed fat cells do not come back if your weight stays stable.' },
];
function baseFat() { const bmi = L.w / ((L.h / 100) ** 2); const f = fatFromBMI(bmi); const o = { fG: f }; for (const z in ZONES) o[ZONES[z].u] = f; return { o, bmi, f }; }
function computeLipo() {
  const { o, bmi, f } = baseFat(); const after = { fG: f }; const r = Math.min(0.7, 0.5 + 0.15 * Math.max(f, 0)); let litres = 0;
  for (const z in ZONES) { const k = ZONES[z].u; if (L.zones.has(z)) { after[k] = f - (0.65 * Math.max(f, 0) + 0.3); litres += ZONES[z].L * (Math.max(f, 0) * r + 0.12) * 1.3; } else after[k] = o[k]; }
  return { o, after, bmi, f, litres: Math.min(5, litres) };
}
const meas = { key: '', w0: 0, w1: 0 };
function measureWaists(c) {
  const key = [L.w, L.h, L.sex, [...L.zones].sort().join()].join('|');
  if (NO3D) { const m = FB.man; if (m) { const r = m[L.sex][FB.lvl(c.bmi)]; const k = c.bmi / FB.LV[FB.lvl(c.bmi)]; meas.w0 = r[0] * Math.sqrt(k); meas.w1 = r[1] * Math.sqrt(k); if (!L.zones.has('abdomen') && !L.zones.has('flanks')) meas.w1 = meas.w0 - (meas.w0 - meas.w1) * 0.25; } return; }
  if (meas.key === key || !body.ready) return; meas.key = key; body.setHeight(L.h); const sw = body.u.uSwell.value; body.u.uSwell.value = 0;
  body.setFat(Object.assign({ uSex: L.sex }, c.o)); body._update(); meas.w0 = body.measureWaist();
  body.setFat(Object.assign({ uSex: L.sex }, c.after)); body._update(); meas.w1 = body.measureWaist(); body.u.uSwell.value = sw; body.dirty = true;
}
function dressSize(w) { if (!w) return '--'; if (L.sex) return `${Math.round(w / 2.54)}" waist`; const T = [[61, 6], [66, 8], [71, 10], [76, 12], [81, 14], [86, 16], [91, 18], [97, 20], [102, 22], [107, 24], [112, 26], [117, 28]]; let s = T[0][1]; for (const [c, z] of T) if (w >= c - 2.5) s = z; return 'UK ' + s; }
function homeBody() { const c = baseFat(); for (const z in ZONES) body.u[ZONES[z].h].value = 0; body.u.uSwell.value = 0; body.setHeight(L.h); body.setFat(Object.assign({}, c.o, { uSex: 0 })); body.focus('all'); if (NO3D) FB.render(); }
function applyBody() {
  const c = computeLipo(); const t = L.after; measureWaists(c);
  const cur = { uSex: L.sex }; for (const k in c.o) cur[k] = c.o[k] + (c.after[k] - c.o[k]) * t;
  body.setHeight(L.h); body.setFat(cur); body.u.uSwell.value = L.swell * t;
  for (const z in ZONES) body.u[ZONES[z].h].value = L.zones.has(z) && current === 'body' ? (t > 0.99 ? 0.25 : 1) : 0;
  body.dirty = true; if (NO3D) FB.render();
  $('#bmiVal').textContent = c.bmi.toFixed(1);
  const w0 = meas.w0, wA = meas.w1 + (w0 - meas.w1) * L.swell * 0.6, w1 = w0 + (wA - w0) * t;
  $('#waistVal').innerHTML = !w0 ? '--' : t > 0.01 && w0 - w1 >= 0.5 ? `${Math.round(w1)} cm<span class="down">−${Math.round(w0 - w1)}</span>` : `${Math.round(w0)} cm`;
  $('#fatVal').textContent = (c.litres * t).toFixed(1) + ' L';
  $('#sizeStat small').textContent = L.sex ? 'Trouser' : 'Dress size'; $('#sizeVal').textContent = dressSize(w1 || w0);
  $('#phaseLabel').textContent = t < 0.01 ? 'BEFORE' : t < 0.99 ? 'SCULPTING' : ['BEFORE', 'DAY 1', 'WEEK 1', 'MONTH 1', 'MONTH 3', 'MONTH 6'][L.stage] || 'AFTER';
  $('#baFill').style.width = t * 100 + '%'; $('#baKnob').style.left = t * 100 + '%';
  L.removedL = c.litres;
  const names = [...L.zones].map(z => ZONES[z].label).join(', ') || 'no areas'; const dw = Math.max(0, Math.round(w0 - meas.w1));
  let msg;
  if (!L.zones.size) msg = 'Tap the glowing points on the body or the chips above to choose treatment areas.';
  else if (c.bmi < 22) msg = `At a BMI of <b>${c.bmi.toFixed(1)}</b> you are already lean, so liposuction of ${names} gives <b>subtle refinement</b> of stubborn pockets rather than a big change.`;
  else if (c.bmi > 35) msg = `With a BMI of <b>${c.bmi.toFixed(1)}</b>, Dr Mukami Gathariki may first recommend weight loss (or a gastric balloon) for the safest result. Lipo would still remove about <b>${c.litres.toFixed(1)} L</b> from ${names}${dw ? `, trimming your waist by about <b>${dw} cm</b>` : ''}.`;
  else msg = `Removing about <b>${c.litres.toFixed(1)} L</b> of fat (about ${(c.litres * 0.9).toFixed(1)} kg) from <b>${names}</b>${dw ? ` trims your waist by roughly <b>${dw} cm</b>` : ''}. Lipo changes your <b>shape</b> far more than the number on the scale.`;
  $('#lipoInsight').innerHTML = msg + ' <span class="muted">Safe limit: up to 5 L per session.</span>';
  syncZoneUI();
}
function syncZoneUI() { $$('#zoneChips .chip').forEach(c => c.classList.toggle('on', L.zones.has(c.dataset.z))); }
$('#zoneChips').innerHTML = ZK.map(z => `<button class="chip" data-z="${z}">${ZONES[z].label}</button>`).join('');
function toggleZone(z) { if (!z) { toast('Tap one of the glowing treatment points'); return; } L.zones.has(z) ? L.zones.delete(z) : L.zones.add(z); meas.key = ''; buzz(14); if (L.zones.has(z)) toast(`${ZONES[z].label} added · ${ZONES[z].tip}`, 1800); applyBody(); }
$('#zoneChips').onclick = e => { const c = e.target.closest('.chip'); if (!c) return; const z = c.dataset.z; toggleZone(z); body.focus(L.zones.has(z) ? z : 'all'); };
if (!NO3D) body.onTapZone = z => { if (current === 'body') toggleZone(z); };
function setStage(i) { L.stage = i; const R = RECOV[i]; L.swell = R.swell; $$('#recov button').forEach(b => b.classList.toggle('on', +b.dataset.v === i)); $('#recovNote').innerHTML = R.t; animAfter(R.after); }
function animAfter(target, D = 700) { const from = L.after, t0 = performance.now(); cancelAnimationFrame(animAfter.r); const f = now => { const k = Math.min(1, (now - t0) / D), e = k * k * (3 - 2 * k); L.after = from + (target - from) * e; applyBody(); if (k < 1) animAfter.r = requestAnimationFrame(f); }; animAfter.r = requestAnimationFrame(f); }
$('#recov').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (!L.zones.size) { toast('Choose at least one area first'); return; } setStage(+b.dataset.v); buzz(8); };
function runLipo() {
  if (!L.zones.size) { toast('Tap at least one area to treat'); return; }
  buzz(30); const start = performance.now(), D = 3200; L.stage = 4; L.swell = 0; L.after = 0; applyBody();
  $('#scanTxt').classList.add('on'); body.focus([...L.zones].length === 1 && L.zones.has('chin') ? 'chin' : 'all');
  const tick = now => {
    const k = Math.min(1, (now - start) / D);
    body.u.uScanOn.value = k < 1 ? 1 : 0; body.u.uScan.value = (0.05 + 1.65 * k) * L.h / 170;
    let a = Math.max(0, Math.min(1, (k - 0.15) / 0.8)); L.after = a * a * (3 - 2 * a); applyBody();
    if (k >= 1) { body.onFrame = null; $('#scanTxt').classList.remove('on'); $('#lipoGo').textContent = 'Run simulation again'; setStage(4); buzz(40); toast('Projected shape at 3 months'); return true; }
  };
  if (NO3D) { const f = now => { if (!tick(now)) requestAnimationFrame(f); }; requestAnimationFrame(f); } else body.onFrame = tick;
}
$('#lipoGo').onclick = runLipo;
$('#wSl').oninput = e => { L.w = +e.target.value; $('#wLbl').textContent = L.w + ' kg'; applyBody(); };
$('#hSl').oninput = e => { L.h = +e.target.value; $('#hLbl').textContent = L.h + ' cm'; applyBody(); };
seg('#sexSeg', v => { L.sex = +v; meas.key = ''; applyBody(); });
$('#viewBtns').onclick = e => { const b = e.target.closest('button'); if (!b) return; if (NO3D) FB.setView(b.dataset.v); else { body.focus('all'); body.view(b.dataset.v); } buzz(8); };
(() => { // before/after scrub
  const tr = $('#baBar .ba-track'); let drag = false;
  const mv = e => { const r = tr.getBoundingClientRect(); const t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); cancelAnimationFrame(animAfter.r); if (!L.zones.size) return; if (L.stage === 0) { L.stage = 4; L.swell = RECOV[4].swell; $$('#recov button').forEach(b => b.classList.toggle('on', +b.dataset.v === 4)); $('#recovNote').innerHTML = RECOV[4].t; } L.after = t; applyBody(); };
  $('#baBar').addEventListener('pointerdown', e => { if (!L.zones.size) { toast('Choose at least one area first'); return; } drag = true; try { $('#baBar').setPointerCapture(e.pointerId); } catch (_) { } mv(e); });
  $('#baBar').addEventListener('pointermove', e => drag && mv(e));
  ['pointerup', 'pointercancel'].forEach(ev => $('#baBar').addEventListener(ev, () => drag = false));
})();
$('#lipoQuote').onclick = () => { prefillQuote('lipo'); setTab('plan', 'pQuote'); go('plan'); };
$('#lipoSave').onclick = () => {
  if (!L.zones.size) { toast('Choose areas first'); return; }
  let thumb = null;
  try {
    if (!NO3D && body.ready) { const pr = body.renderer.getPixelRatio(); const keep = L.after; if (keep < 0.99) { L.after = 1; applyBody(); } body._update(); thumb = body.renderStill(0.35, 300, 400); body.renderer.setPixelRatio(pr); body.resize(); }
    else thumb = FB.key(L.sex, FB.lvl(L.w / ((L.h / 100) ** 2)), 1, 1);
  } catch (e) { console.warn(e); }
  const c = computeLipo();
  addPlan({ kind: 'lipo', title: 'Liposuction', desc: [...L.zones].map(z => ZONES[z].label).join(', ') + ` · ${L.w} kg · ${c.litres.toFixed(1)} L`, thumb, data: { zones: [...L.zones], w: L.w, h: L.h, sex: L.sex } });
};

/* lipo cross-section */
const lipoUI = { step: t => $('#lhStep').textContent = t, ml: v => { $('#lhMl').textContent = v + ' ml'; if (v > 300 && !lipoUI._s) { lipoUI._s = 1; lipoUI.step('See how the skin settles over the slimmer contour'); } } };
seg('#lhMode', v => lipoScene && lipoScene.setMode(v));
$('#lhReset').onclick = () => { lipoScene && lipoScene.reset(); lipoUI._s = 0; };
$('#lhTumescent').onclick = () => lipoScene && lipoScene.tumescent();
$('#lhPower').onclick = e => { if (!lipoScene) return; lipoScene.power = !lipoScene.power; e.target.textContent = lipoScene.power ? '2 · Suction ON' : '2 · Suction OFF'; buzz(20); };

/* real-result compare */
function setupCompare(root, getPair) {
  const a = root.querySelector('.cmp-a'), b = root.querySelector('.cmp-b'), wrap = root.querySelector('.cmp-b-wrap'), h = root.querySelector('.cmp-handle');
  const set = x => { x = Math.max(0, Math.min(1, x)); wrap.style.clipPath = `inset(0 0 0 ${x * 100}%)`; wrap.style.webkitClipPath = `inset(0 0 0 ${x * 100}%)`; h.style.left = x * 100 + '%'; };
  const load = () => { const [pa, pb] = getPair(); a.src = pa; b.src = pb; };
  let drag = false; const move = e => { const r = root.getBoundingClientRect(); set((e.clientX - r.left) / r.width); };
  root.addEventListener('pointerdown', e => { drag = true; try { root.setPointerCapture(e.pointerId); } catch (_) { } move(e); });
  root.addEventListener('pointermove', e => drag && move(e)); root.addEventListener('pointerup', () => drag = false);
  load(); set(0.5);
  return { load, sweep() { let t = 0; const f = () => { t += 0.02; set(0.5 + 0.4 * Math.sin(t * 3) * Math.max(0, 1 - t / 2)); if (t < 2) requestAnimationFrame(f); }; f(); } };
}
let realKey = 'body_f';
const lipoCompare = setupCompare($('#lipoCompare'), () => [`img/${realKey}_before.jpg`, `img/${realKey}_after.jpg`]);
seg('#realSeg', v => { realKey = v; lipoCompare.load(); lipoCompare.sweep(); });

/* ================= PHOTO PICKING (native bridge + web fallback) ================= */
let pickTarget = null;
function pick(target, src) {
  pickTarget = target; localStorage.setItem('jp_pick', target);
  if (native && native.pickImage) { try { native.pickImage(src); return; } catch (e) { console.warn(e); } }
  const inp = target === 'face' ? $('#fFile') : $('#bpFile');
  if (src === 'camera') inp.setAttribute('capture', target === 'face' ? 'user' : 'environment'); else inp.removeAttribute('capture');
  inp.click();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-pick]'); if (b) { e.preventDefault(); pick(b.dataset.pick, b.dataset.src); } });
function gotImage(url) {
  const t = pickTarget || localStorage.getItem('jp_pick') || 'face'; localStorage.removeItem('jp_pick');
  const im = new Image();
  im.onload = () => { if (t === 'face') faceFromPhoto(im); else bodyFromPhoto(im); };
  im.onerror = () => toast('Could not open that photo. Please try a JPG or PNG.');
  im.src = url;
}
window.onNativeImage = url => gotImage(url);
window.onNativeImageError = e => toast('Could not open the photo (' + e + '). Please try another one.');
window.onNativeImageCancel = () => { };
const onFile = e => { const f = e.target.files && e.target.files[0]; if (!f) return; pickTarget = e.target.id === 'fFile' ? 'face' : 'body'; const url = URL.createObjectURL(f); downscale(url).then(gotImage).catch(() => { const r = new FileReader(); r.onload = () => gotImage(r.result); r.onerror = () => toast('Could not read that file'); r.readAsDataURL(f); }); e.target.value = ''; };
$('#fFile').onchange = onFile; $('#bpFile').onchange = onFile;
function downscale(url, max = 1600) {
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)); const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL('image/jpeg', 0.9)); }; im.onerror = rej; im.src = url; });
}
let mpP = null;
function loadMP() {
  if (window.JPMP) return Promise.resolve(window.JPMP);
  return mpP || (mpP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'mp/mp.js'; s.onload = () => window.JPMP ? res(window.JPMP) : rej(new Error('mp')); s.onerror = () => { mpP = null; rej(new Error('mp load')); }; document.head.appendChild(s); }));
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
function watermark(canvas) {
  const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height; const g = c.getContext('2d'); g.drawImage(canvas, 0, 0);
  const h = Math.max(34, c.height * 0.06); g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillRect(0, c.height - h, c.width, h);
  if (wm.complete && wm.naturalWidth) { const ww = h * 0.8 * wm.naturalWidth / wm.naturalHeight; g.drawImage(wm, 12, c.height - h * 0.9, ww, h * 0.8); }
  g.fillStyle = '#fff'; g.font = `600 ${Math.round(h * 0.28)}px sans-serif`; g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillText('Simulation · not a guarantee of results', c.width - 12, c.height - h / 2);
  return c.toDataURL('image/jpeg', 0.9);
}
const wm = new Image(); wm.src = 'brand/wordmark.png';
function saveImg(url) { if (native && native.saveImage) native.saveImage(url); else { const a = document.createElement('a'); a.href = url; a.download = 'mg-sculpt-preview.jpg'; a.click(); toast('Image saved'); } }
function shareImg(url, text) {
  if (native && native.shareImage) { native.shareImage(url, text); return; }
  fetch(url).then(r => r.blob()).then(b => { const f = new File([b], 'jp-sculpt.jpg', { type: 'image/jpeg' }); if (navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f], text }); saveImg(url); }).catch(() => saveImg(url));
}
function thumbOf(canvas, w = 300) { const c = document.createElement('canvas'); const k = w / canvas.width; c.width = w; c.height = Math.round(canvas.height * k); c.getContext('2d').drawImage(canvas, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.78); }
async function gemini(canvasOrImg, prompt) {
  const t = document.createElement('canvas'); const W = canvasOrImg.width, H = canvasOrImg.height; t.width = W; t.height = H; t.getContext('2d').drawImage(canvasOrImg, 0, 0);
  const b64 = t.toDataURL('image/jpeg', 0.9).split(',')[1];
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(S.model)}:generateContent?key=${encodeURIComponent(S.key)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: 'image/jpeg', data: b64 } }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } }) });
  const j = await r.json(); if (!r.ok) throw new Error(j.error ? j.error.message : r.status);
  const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
  const ip = parts.find(p => p.inlineData || p.inline_data); if (!ip) throw new Error('No image returned, please try again');
  const d = ip.inlineData || ip.inline_data; const im = new Image(); await new Promise((res, rej) => { im.onload = res; im.onerror = rej; im.src = `data:${d.mimeType || d.mime_type || 'image/png'};base64,${d.data}`; }); return im;
}
const needKey = () => sheet('Turn on realistic AI', `<p>The on-device preview is already working. For a photo-realistic AI edit, add a free <b>Google Gemini API key</b> in Settings.</p><p>1. Visit <b>aistudio.google.com</b> and tap Get API key<br>2. Paste it in Settings, under Gemini API key</p><p class="muted small">Your photo is sent securely to Google only when you tap AI Enhance.</p>`);
$('#homePhoto').onclick = () => sheet('Try it on your photo', `<button class="opt" data-x="face"><span class="oi">&#9786;</span><span><b>My face · Botox</b><small>Selfie, neutral expression</small></span></button><button class="opt" data-x="body"><span class="oi">&#9711;</span><span><b>My body · Liposuction</b><small>Full-length, facing the camera</small></span></button>`, '');
$('#sheetB').addEventListener('click', e => { const o = e.target.closest('[data-x]'); if (!o) return; closeSheet(); if (o.dataset.x === 'face') { setTab('face', 'fSim'); go('face'); setFaceSrc('mine'); } else { setTab('body', 'bPhoto'); go('body'); } });

/* ================= BOTOX FACE STUDIO ================= */
const F = { src: 'face_f', dose: {}, day: 14, sel: 'forehead', split: null, cmp: false, sx: 0.5, hold: false, mine: null, demoLM: null, cal: false };
const fsim = new FaceSim($('#fCanvas')); let fReady = false, fRaf = 0;
const lmP = fetch('data/lm_demo.json').then(r => r.json()).then(j => F.demoLM = j).catch(() => null);
const imgCache = {}; const loadImg = src => imgCache[src] || (imgCache[src] = new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; }));
async function setFaceSrc(v) {
  F.src = v; $$('#faceSrc button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); $('#fMineRow').classList.toggle('hidden', v !== 'mine');
  $('#fPick').classList.toggle('hidden', !(v === 'mine' && !F.mine));
  if (v === 'mine') { if (F.mine && F.mine.lm) { fsim.set(F.mine.img, F.mine.ai || null, F.mine.lm, 1000, !!F.mine.ai); fReady = true; drawFace(); } else { fReady = false; $('#fMarks').innerHTML = ''; } return; }
  await lmP; if (!F.demoLM) { toast('Could not load face map'); return; }
  const [a, b] = await Promise.all([loadImg(`img/${v}_before.jpg`), loadImg(`img/${v}_after.jpg`)]);
  if (F.src !== v) return; fsim.set(a, b, F.demoLM[v], 960); fReady = true; drawFace();
}
seg('#faceSrc', v => setFaceSrc(v));
function faceShow() { if (!fReady && F.src !== 'mine') setFaceSrc(F.src); else drawFace(); }
function drawFace() {
  if (!fReady) return; cancelAnimationFrame(fRaf);
  fRaf = requestAnimationFrame(() => { fsim.render({ dose: F.dose, day: F.day, split: F.hold ? 1 : F.cmp ? F.sx : null }); placeFacePts(); });
  renderAreaUI();
}
function placeFacePts() {
  if (!fReady || F.cal) return; const host = $('#fMarks'); const W = fsim.W, H = fsim.H;
  if (host.dataset.k !== F.src + fsim.W) { host.dataset.k = F.src + fsim.W; host.innerHTML = AREAS.map(A => fsim.F.pts[A.id].map((p, i) => `<button class="pt" data-a="${A.id}" data-i="${i}" style="left:${p[0] / W * 100}%;top:${p[1] / H * 100}%"><i></i><em></em></button>`).join('')).join(''); }
  host.classList.toggle('hide-pts', F.hold);
  host.querySelectorAll('.pt').forEach(b => { const a = b.dataset.a, u = F.dose[a + b.dataset.i] || 0; b.classList.toggle('on', u > 0); b.classList.toggle('sel', a === F.sel); b.classList.toggle('dim', a !== F.sel && !u); b.querySelector('em').textContent = u ? u + 'u' : ''; b.querySelector('em').style.display = u && a === F.sel ? '' : 'none'; });
}
$('#fMarks').addEventListener('click', e => {
  const b = e.target.closest('.pt'); if (!b) return; e.stopPropagation(); const A = AREA[b.dataset.a], k = A.id + b.dataset.i;
  if (F.sel !== A.id) { F.sel = A.id; if (!F.dose[k]) F.dose[k] = A.per; } else F.dose[k] = F.dose[k] ? 0 : A.per;
  if (F.dose[k]) { const r = document.createElement('div'); r.className = 'inj'; r.style.left = b.style.left; r.style.top = b.style.top; r.innerHTML = `<i></i><i></i><b>+${F.dose[k]}u</b>`; $('#fMarks').parentElement.appendChild(r); setTimeout(() => r.remove(), 1300); }
  buzz(12); drawFace(); scrollAreaChip();
});
function areaUnits(A) { return A.pts.reduce((s, _, i) => s + (F.dose[A.id + i] || 0), 0); }
function totalUnits() { return AREAS.reduce((s, A) => s + areaUnits(A), 0); }
function renderAreaUI() {
  const ch = $('#areaChips');
  if (!ch.children.length) ch.innerHTML = AREAS.map(A => `<button class="ac" data-a="${A.id}"><b>${A.name}</b><small></small></button>`).join('');
  ch.querySelectorAll('.ac').forEach(b => { const A = AREA[b.dataset.a], u = areaUnits(A); b.classList.toggle('sel', A.id === F.sel); b.classList.toggle('has', u > 0); b.querySelector('small').textContent = u ? `${u} units` : A.typ; });
  const A = AREA[F.sel], on = A.pts.filter((_, i) => F.dose[A.id + i]).length, per = Math.max(...A.pts.map((_, i) => F.dose[A.id + i] || 0)) || A.per;
  $('#areaCard').innerHTML = `<div class="ac-row"><div><div class="mus">${A.muscle}</div><h4>${A.name}</h4></div><button class="btn ${on ? 'ghost' : 'primary'} small" id="acAll">${on === A.pts.length ? 'Remove all' : on ? 'Select all' : 'Treat this area'}</button></div>
    <p>${A.info}</p>
    <div class="ac-row"><div class="ac-meta">${A.pts.length} points · <b>${on}</b> selected<br>Typical ${A.typ} · <b>${areaUnits(A)} u</b> here</div><div class="stepper"><button data-d="-1" aria-label="Less">&#8722;</button><span>${per} u/pt</span><button data-d="1" aria-label="More">+</button></div></div>`;
  const tot = totalUnits(); $('#uTot').textContent = tot; $('#uCost').textContent = KES(tot * S.unit);
}
function scrollAreaChip() { const c = $(`#areaChips .ac[data-a=${F.sel}]`); if (c) c.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' }); }
$('#areaChips').onclick = e => { const b = e.target.closest('.ac'); if (!b) return; F.sel = b.dataset.a; buzz(8); drawFace(); scrollAreaChip(); };
$('#areaCard').onclick = e => {
  const A = AREA[F.sel]; const keys = A.pts.map((_, i) => A.id + i);
  if (e.target.closest('#acAll')) { const on = keys.filter(k => F.dose[k]).length; const per = Math.max(...keys.map(k => F.dose[k] || 0)) || A.per; keys.forEach(k => F.dose[k] = on === keys.length ? 0 : per); buzz(14); drawFace(); return; }
  const s = e.target.closest('[data-d]'); if (!s) return; let act = keys.filter(k => F.dose[k]); if (!act.length) { act = keys; }
  const cur = Math.max(...act.map(k => F.dose[k] || 0)) || A.per; const nv = Math.max(1, Math.min(A.max, (F.dose[act[0]] ? cur + +s.dataset.d : A.per)));
  act.forEach(k => F.dose[k] = nv); buzz(8); drawFace();
};
$('#presets').innerHTML = PRESETS.map(p => `<button class="preset" data-p="${p.id}"><b>${p.name}</b><small>${p.sub}</small></button>`).join('');
$('#presets').onclick = e => { const b = e.target.closest('.preset'); if (!b) return; const P = PRESETS.find(p => p.id === b.dataset.p); F.dose = {}; for (const a in P.dose) AREA[a].pts.forEach((_, i) => F.dose[a + i] = P.dose[a]); F.sel = Object.keys(P.dose)[0]; animateDay(); toast(`${P.name} · ${totalUnits()} units`); buzz(20); scrollAreaChip(); };
function animateDay() { let d = 0; const tl = $('#tlSl'); const f = () => { d += 0.4; F.day = Math.min(14, Math.round(d)); tl.value = F.day; fill(tl); $('#tlLbl').textContent = dayLabel(F.day); drawFace(); if (d < 14) requestAnimationFrame(f); }; f(); }
$('#tlSl').oninput = e => { F.day = +e.target.value; $('#tlLbl').textContent = dayLabel(F.day); drawFace(); };
$('#fClear').onclick = () => { F.dose = {}; drawFace(); };
$('#fSplitBtn').onclick = e => { F.cmp = !F.cmp; F.sx = 0.5; $('#fSplit').classList.toggle('on', F.cmp); $('#fSplit').style.left = '50%'; e.target.textContent = F.cmp ? 'Full view' : 'Compare'; drawFace(); };
(() => {
  const h = $('#fHold'); const on = e => { e.preventDefault(); e.stopPropagation(); F.hold = true; h.classList.add('on'); drawFace(); }, off = () => { if (!F.hold) return; F.hold = false; h.classList.remove('on'); drawFace(); };
  h.addEventListener('pointerdown', on); ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => h.addEventListener(ev, off));
  const st = $('#fStage'); let drag = false;
  const mv = e => { const r = st.getBoundingClientRect(); F.sx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); $('#fSplit').style.left = F.sx * 100 + '%'; drawFace(); };
  st.addEventListener('pointerdown', e => { if (!F.cmp || e.target.closest('.pt,.hold,.cal,.pick')) return; drag = true; try { st.setPointerCapture(e.pointerId); } catch (_) { } mv(e); });
  st.addEventListener('pointermove', e => drag && mv(e)); st.addEventListener('pointerup', () => drag = false);
})();
function botoxSummary() { return AREAS.filter(A => areaUnits(A)).map(A => `${A.name} ${areaUnits(A)}u`).join(', '); }
$('#fQuote').onclick = () => { prefillQuote('botox'); setTab('plan', 'pQuote'); go('plan'); };
$('#fSave').onclick = () => { if (!totalUnits()) { toast('Select some injection points first'); return; } F.hold = false; fsim.render({ dose: F.dose, day: Math.max(14, F.day), split: null }); addPlan({ kind: 'botox', title: `Botox · ${totalUnits()} units`, desc: botoxSummary(), thumb: thumbOf($('#fCanvas')), data: { units: totalUnits(), areas: botoxSummary() } }); drawFace(); };
$('#fShare').onclick = () => { if (!fReady) return; shareImg(watermark($('#fCanvas')), 'My Botox preview from Sculpt Studio (Dr Mukami Gathariki)'); };
$('#fNew').onclick = () => { F.mine = null; setFaceSrc('mine'); };
// own photo: detect landmarks, else manual calibration
async function faceFromPhoto(img) {
  if (current !== 'face') { setTab('face', 'fSim'); go('face'); }
  F.src = 'mine'; $$('#faceSrc button').forEach(b => b.classList.toggle('on', b.dataset.v === 'mine')); $('#fMineRow').classList.remove('hidden'); $('#fPick').classList.add('hidden');
  F.mine = { img, lm: null }; const c = $('#fCanvas'); const k = Math.min(1, 1000 / Math.max(img.width, img.height)); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); $('#fMarks').innerHTML = ''; $('#fMarks').dataset.k = '';
  $('#fBusy').classList.remove('hidden'); fReady = false;
  let lm = null; try { const mp = await withTimeout(loadMP(), 25000); lm = await withTimeout(mp.face(img), 25000); } catch (e) { console.warn('face detect', e); }
  $('#fBusy').classList.add('hidden');
  if (lm) { F.mine.lm = lm; fsim.set(img, null, lm, 1000); fReady = true; drawFace(); toast('Face mapped · tap points to treat'); buzz(30); }
  else { toast('Place the 3 markers on your face', 3200); startFaceCal(); }
}
function startFaceCal() {
  F.cal = true; fReady = false; const host = $('#fMarks'); host.dataset.k = '';
  const P = F.calPts || { er: [0.36, 0.42], el: [0.64, 0.42], mo: [0.5, 0.66] };
  host.innerHTML = [['er', 'Eye corner'], ['el', 'Eye corner'], ['mo', 'Mouth']].map(([k, t]) => `<div class="cal" data-k="${k}" style="left:${P[k][0] * 100}%;top:${P[k][1] * 100}%"><i></i><span>${t}</span></div>`).join('');
  F.calPts = P; dragMarkers(host, '.cal', (k, x, y) => { P[k] = [x, y]; });
  $('#fAIStatus').innerHTML = 'Drag the markers onto the <b>outer corners of your eyes</b> and the <b>centre of your mouth</b>, then tap <b>Done</b>. <button class="btn primary small" id="fCalDone">Done</button>';
}
document.addEventListener('click', e => {
  if (e.target.id === 'fCalDone') {
    const P = F.calPts, img = F.mine.img, W = img.width, H = img.height; const tpl = F.demoLM.face_f.map(p => [p[0] * 720, p[1] * 960]);
    const fit = fitTemplate(tpl, [P.er[0] * W, P.er[1] * H], [P.el[0] * W, P.el[1] * H], [P.mo[0] * W, P.mo[1] * H]).map(p => [p[0] / W, p[1] / H]);
    F.mine.lm = fit; F.cal = false; $('#fAIStatus').textContent = ''; $('#fMarks').innerHTML = ''; fsim.set(img, null, fit, 1000); fReady = true; drawFace(); toast('Face mapped · tap points to treat');
  }
  if (e.target.id === 'bpCalDone') finishBodyCal();
});
$('#fAdjust').onclick = () => { if (!F.mine) return; const img = F.mine.img; if (F.mine.lm) { const l = F.mine.lm; F.calPts = { er: l[33].slice(), el: l[263].slice(), mo: [(l[13][0] + l[14][0]) / 2, (l[13][1] + l[14][1]) / 2] }; } const c = $('#fCanvas'); const k = Math.min(1, 1000 / Math.max(img.width, img.height)); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); startFaceCal(); };
$('#fAI').onclick = async () => {
  if (!F.mine || !fReady) return; if (!S.key) { needKey(); return; }
  const st = $('#fAIStatus'); st.textContent = 'AI is creating your realistic preview (10–25 s)…'; buzz(20);
  const areas = botoxSummary() || 'forehead lines, frown lines and crow\'s feet';
  try { const im = await gemini(F.mine.img, `Edit this photo realistically. Keep the same person, identity, skin tone, expression, hair, background, lighting and framing exactly. Only simulate a natural Botox result 2 weeks after treatment of: ${areas}. Soften those wrinkles and fine lines naturally${AREA.jaw && areaUnits(AREA.jaw) ? ', and slim the lower jaw (masseter) slightly' : ''}. Keep natural skin texture and pores; do not airbrush. Photorealistic, no text.`);
    F.mine.ai = im; fsim.set(F.mine.img, im, F.mine.lm, 1000, true); drawFace(); if (!F.cmp) $('#fSplitBtn').click(); st.textContent = 'AI preview applied to your selected points. Drag the handle to compare.'; buzz(40);
  } catch (err) { st.textContent = 'AI unavailable: ' + err.message + '. Showing the on-device simulation.'; }
};
function dragMarkers(host, sel, cb) {
  host.querySelectorAll(sel).forEach(m => {
    let on = false; const mv = e => { const r = host.getBoundingClientRect(); const x = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)); m.style.left = x * 100 + '%'; m.style.top = y * 100 + '%'; cb(m.dataset.k, x, y); };
    m.addEventListener('pointerdown', e => { on = true; e.stopPropagation(); try { m.setPointerCapture(e.pointerId); } catch (_) { } });
    m.addEventListener('pointermove', e => on && mv(e)); m.addEventListener('pointerup', () => on = false); m.addEventListener('pointercancel', () => on = false);
  });
}

/* botox cross-section */
const botoxUI = { step: t => $('#bhStep').textContent = t, act: v => { if (botoxUI._v !== v) { botoxUI._v = v; $('#bhAct').textContent = Math.max(0, Math.min(100, v)) + '%'; } } };
$('#bhU').oninput = e => { $('#bhULbl').textContent = e.target.value + ' units'; botoxScene && botoxScene.setUnits(+e.target.value); };
(() => { const fr = $('#bhFrown'); fr.addEventListener('pointerdown', () => { if (botoxScene) { botoxScene.frownHeld = true; buzz(20); } }); ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => fr.addEventListener(ev, () => botoxScene && (botoxScene.frownHeld = false))); })();
$('#bhInject').onclick = () => { if (botoxScene) { botoxScene.setUnits(+$('#bhU').value); botoxScene.inject(); buzz(30); } };
$('#bhReset').onclick = () => botoxScene && botoxScene.reset();

/* ================= BODY PHOTO (LIPO) ================= */
const BP = { img: null, k: null, zones: new Set(['abdomen', 'flanks']), amt: 0.45, cmp: false, sx: 0.5, ai: null, cal: false, demo: false };
const bsim = new BodyPhotoSim($('#bpCanvas')); let bpRaf = 0;
$('#bpChips').innerHTML = ZK.map(z => `<button class="chip" data-z="${z}">${PZONES[z].label}</button>`).join('');
async function bodyFromPhoto(img, demoKP) {
  if (current !== 'body' || activeTab('body') !== 'bPhoto') { setTab('body', 'bPhoto'); go('body'); }
  BP.img = img; BP.ai = null; BP.k = null; $('#bpEmpty').classList.add('hidden'); $('#bpWork').classList.remove('hidden');
  const c = $('#bpCanvas'); const k = Math.min(1, 1000 / Math.max(img.width, img.height)); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); $('#bpMarks').innerHTML = '';
  let pose = demoKP || null;
  if (!pose) { $('#bpBusy').classList.remove('hidden'); try { const mp = await withTimeout(loadMP(), 25000); pose = await withTimeout(mp.pose(img), 25000); } catch (e) { console.warn('pose', e); } $('#bpBusy').classList.add('hidden'); }
  const W = c.width, H = c.height;
  if (pose && pose[11][2] > 0.3 && pose[12][2] > 0.3 && pose[23][2] > 0.2 && pose[24][2] > 0.2) { BP.k = keypointsFromPose(pose, W, H); bsim.set(img, BP.k, 1000); BP.cal = false; renderBP(); toast('Body mapped · tap the points to choose areas'); buzz(30); }
  else { toast('Place the 4 markers on your shoulders and hips', 3400); startBodyCal(); }
}
function startBodyCal() {
  BP.cal = true; const host = $('#bpMarks'); const W = $('#bpCanvas').width, H = $('#bpCanvas').height;
  const P = BP.k ? { ls: [BP.k.ls[0] / W, BP.k.ls[1] / H], rs: [BP.k.rs[0] / W, BP.k.rs[1] / H], lh: [BP.k.lh[0] / W, BP.k.lh[1] / H], rh: [BP.k.rh[0] / W, BP.k.rh[1] / H] } : { ls: [0.36, 0.26], rs: [0.64, 0.26], lh: [0.4, 0.52], rh: [0.6, 0.52] };
  BP.calP = P; host.innerHTML = [['ls', 'Shoulder'], ['rs', 'Shoulder'], ['lh', 'Hip'], ['rh', 'Hip']].map(([k, t]) => `<div class="cal" data-k="${k}" style="left:${P[k][0] * 100}%;top:${P[k][1] * 100}%"><i></i><span>${t}</span></div>`).join('');
  dragMarkers(host, '.cal', (k, x, y) => P[k] = [x, y]);
  $('#bpHint').innerHTML = '<span class="dot-live"></span>Drag the markers onto your shoulders and hip bones. <button class="btn primary small" id="bpCalDone">Done</button>';
}
function finishBodyCal() {
  const P = BP.calP, W = $('#bpCanvas').width, H = $('#bpCanvas').height; const px = p => [p[0] * W, p[1] * H];
  BP.k = keypointsManual(px(P.ls), px(P.rs), px(P.lh), px(P.rh)); BP.cal = false; bsim.set(BP.img, BP.k, 1000); $('#bpHint').innerHTML = '<span class="dot-live"></span>Tap the points on your photo to choose areas'; renderBP();
}
function renderBP() {
  if (!BP.img || BP.cal || !BP.k) return; cancelAnimationFrame(bpRaf);
  bpRaf = requestAnimationFrame(() => {
    if (BP.ai) { const g = $('#bpCanvas').getContext('2d'); g.drawImage(BP.ai, 0, 0, bsim.W, bsim.H); if (BP.cmp) { g.save(); g.beginPath(); g.rect(0, 0, BP.sx * bsim.W, bsim.H); g.clip(); g.drawImage(bsim.bC, 0, 0); g.restore(); } }
    else bsim.render(BP.zones, BP.amt, BP.cmp ? BP.sx : null);
    placeBP();
  });
  $$('#bpChips .chip').forEach(c => c.classList.toggle('on', BP.zones.has(c.dataset.z)));
  $('#bpBadge').textContent = BP.ai ? 'AI preview · illustrative' : 'On-device preview · illustrative';
}
function placeBP() {
  if (!BP.k || BP.cal) return; const host = $('#bpMarks'); const A = zoneAnchors(BP.k), W = bsim.W, H = bsim.H;
  host.innerHTML = ZK.map(z => A[z].map((p, i) => `<button class="zp${BP.zones.has(z) ? ' on' : ''}" data-z="${z}" style="left:${p[0] / W * 100}%;top:${p[1] / H * 100}%"><i></i>${i === 0 ? `<span>${PZONES[z].label}</span>` : ''}</button>`).join('')).join('');
}
const bpToggle = z => { BP.zones.has(z) ? BP.zones.delete(z) : BP.zones.add(z); BP.ai = null; buzz(12); renderBP(); };
$('#bpMarks').addEventListener('click', e => { const b = e.target.closest('.zp'); if (b) { e.stopPropagation(); bpToggle(b.dataset.z); } });
$('#bpChips').onclick = e => { const c = e.target.closest('.chip'); if (c) bpToggle(c.dataset.z); };
$('#bpAmt').oninput = e => { BP.amt = e.target.value / 100; $('#bpAmtL').textContent = e.target.value + '%'; BP.ai = null; renderBP(); };
$('#bpSplitBtn').onclick = e => { BP.cmp = !BP.cmp; BP.sx = 0.5; $('#bpSplit').classList.toggle('on', BP.cmp); $('#bpSplit').style.left = '50%'; e.target.textContent = BP.cmp ? 'Full view' : 'Compare'; renderBP(); };
(() => { const st = $('#bpStage'); let drag = false; const mv = e => { const r = st.getBoundingClientRect(); BP.sx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); $('#bpSplit').style.left = BP.sx * 100 + '%'; renderBP(); };
  st.addEventListener('pointerdown', e => { if (!BP.cmp || e.target.closest('.zp,.cal')) return; drag = true; try { st.setPointerCapture(e.pointerId); } catch (_) { } mv(e); }); st.addEventListener('pointermove', e => drag && mv(e)); st.addEventListener('pointerup', () => drag = false); })();
$('#bpAdjust').onclick = () => { if (!BP.img) return; const c = $('#bpCanvas'); c.getContext('2d').drawImage(BP.img, 0, 0, c.width, c.height); startBodyCal(); };
$('#bpNew').onclick = () => { $('#bpWork').classList.add('hidden'); $('#bpEmpty').classList.remove('hidden'); BP.img = null; };
$('#bpDemo').onclick = async () => { const im = await loadImg('img/body_f_before.jpg'); await lmP; bodyFromPhoto(im, F.demoLM && F.demoLM.body_f); };
$('#bpSave').onclick = () => BP.img && saveImg(watermark($('#bpCanvas')));
$('#bpShare').onclick = () => BP.img && shareImg(watermark($('#bpCanvas')), 'My liposuction preview from Sculpt Studio (Dr Mukami Gathariki)');
$('#bpPlan').onclick = () => { if (!BP.img) return; addPlan({ kind: 'lipo', title: 'Liposuction · my photo', desc: [...BP.zones].map(z => PZONES[z].label).join(', ') + ` · ${Math.round(BP.amt * 100)}% reduction`, thumb: thumbOf($('#bpCanvas')), data: { zones: [...BP.zones], w: L.w, h: L.h } }); };
$('#bpQuote').onclick = () => { L.zones = new Set(BP.zones); prefillQuote('lipo'); setTab('plan', 'pQuote'); go('plan'); };
$('#bpAI').onclick = async () => {
  if (!BP.img) return; if (!S.key) { needKey(); return; }
  const st = $('#bpAIStatus'); st.textContent = 'AI is creating your realistic preview (10–25 s)…'; buzz(20);
  const zones = [...BP.zones].map(z => PZONES[z].label.toLowerCase()).join(', ') || 'abdomen and flanks';
  try { const im = await gemini(bsim.bC, `Edit this photo realistically. Keep the same person, face, identity, skin tone, pose, clothing, background, lighting and framing exactly. Only simulate a natural liposuction result about 3 months after surgery: reduce fat on the ${zones} by about ${Math.round(BP.amt * 100)}%, giving a slimmer, more defined natural contour. Photorealistic, no text.`);
    BP.ai = im; if (!BP.cmp) $('#bpSplitBtn').click(); renderBP(); st.textContent = 'AI preview ready. Drag the handle to compare.'; buzz(40);
  } catch (err) { st.textContent = 'AI unavailable: ' + err.message + '. Showing the on-device simulation.'; }
};

/* ================= PLAN (saved) ================= */
const plan = JSON.parse(localStorage.getItem('jp_plan') || '[]');
const savePlan = () => { try { localStorage.setItem('jp_plan', JSON.stringify(plan)); } catch (e) { plan.splice(0, 1); try { localStorage.setItem('jp_plan', JSON.stringify(plan)); } catch (_) { } } updatePlanCount(); };
function addPlan(it) { it.id = Date.now().toString(36); it.date = new Date().toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }); plan.unshift(it); if (plan.length > 12) plan.length = 12; savePlan(); toast('Saved to My plan'); buzz(30); }
function updatePlanCount() { $('#homePlanCount').textContent = plan.length ? `${plan.length} saved preview${plan.length > 1 ? 's' : ''}` : 'Saved previews'; }
function renderPlan() {
  const parts = [Q.last && 'quote', QZ.res && 'self-check', QS.list.length && QS.list.length + ' questions', RC.date && 'treatment date'].filter(Boolean); $('#sfSum').textContent = parts.length ? 'Includes your ' + parts.join(', ') : 'Book a consultation in one tap';
  $('#savedEmpty').classList.toggle('hidden', plan.length > 0);
  $('#savedList').innerHTML = plan.map(p => `<div class="sv" data-id="${p.id}">${p.thumb ? `<img src="${p.thumb}" alt="">` : '<img alt="">'}<div class="sv-b"><small>${p.kind === 'lipo' ? 'Body' : 'Face'} · ${p.date}</small><b>${p.title}</b><p>${p.desc || ''}</p><div class="acts"><button class="btn primary" data-act="quote">Quote</button><button class="btn ghost" data-act="share">Share</button><button class="btn ghost" data-act="del">Remove</button></div></div></div>`).join('');
}
$('#savedList').onclick = e => {
  const b = e.target.closest('[data-act]'); if (!b) return; const id = b.closest('.sv').dataset.id; const p = plan.find(x => x.id === id); if (!p) return;
  if (b.dataset.act === 'del') { plan.splice(plan.indexOf(p), 1); savePlan(); renderPlan(); }
  if (b.dataset.act === 'quote') { if (p.kind === 'lipo') { L.zones = new Set(p.data.zones); L.w = p.data.w; L.h = p.data.h; prefillQuote('lipo'); } else { prefillQuote('botox', p.data.units, p.data.areas); } setTab('plan', 'pQuote'); onShow(); }
  if (b.dataset.act === 'share') { const txt = `My Sculpt Studio plan: ${p.title} (${p.desc}). Dr Mukami Gathariki, Nairobi.`; if (p.thumb && p.thumb.startsWith('data:')) shareImg(p.thumb, txt); else if (native && native.share) native.share(txt); else if (navigator.share) navigator.share({ text: txt }).catch(() => { }); }
};

$('#sfGo').onclick = () => sendClinic();
/* ================= QUOTE ================= */
const Q = { zones: new Set(['abdomen', 'flanks']) };
$('#qZones').innerHTML = ZK.map(z => `<button class="chip" data-z="${z}">${ZONES[z].label}</button>`).join('');
const syncQ = () => $$('#qZones .chip').forEach(c => c.classList.toggle('on', Q.zones.has(c.dataset.z)));
function prefillQuote(proc, units, areas) {
  $('#qProc').value = proc; toggleQ();
  if (proc === 'lipo') { Q.zones = new Set(L.zones); syncQ(); $('#qW').value = L.w; $('#qH').value = L.h; }
  else { const t = units || totalUnits(); $('#qUnits').value = t || 60; $('#qBotoxAreas').textContent = (areas || botoxSummary()) ? 'Areas: ' + (areas || botoxSummary()) : "Dr Mukami Gathariki's typical full-face treatment is 50–80 units."; Q.areas = areas || botoxSummary(); }
  $('#quoteForm').classList.remove('hidden'); $('#quoteCard').classList.add('hidden');
}
function toggleQ() { const p = $('#qProc').value; $('#qLipo').classList.toggle('hidden', p !== 'lipo'); $('#qBotox').classList.toggle('hidden', p !== 'botox'); }
$('#qProc').onchange = toggleQ; syncQ();
$('#qZones').onclick = e => { const c = e.target.closest('.chip'); if (!c) return; const z = c.dataset.z; Q.zones.has(z) ? Q.zones.delete(z) : Q.zones.add(z); syncQ(); };
function calcQuote() {
  const proc = $('#qProc').value; const lines = []; let min, max, final, title;
  if (proc === 'botox') {
    const u = Math.max(1, +$('#qUnits').value || 0); title = `Botox · ${u} units`;
    lines.push([`Botox ${u} units × ${KES(S.unit)}`, KES(u * S.unit)]); if (Q.areas) lines.push([Q.areas, '']);
    final = u * S.unit; min = Math.round(final * 0.85 / 1000) * 1000; max = Math.round(final * 1.2 / 1000) * 1000;
  } else {
    const z = [...Q.zones]; if (!z.length) { toast('Choose at least one area'); return null; }
    const trunk = z.filter(x => ['abdomen', 'flanks', 'back'].includes(x)); let cost = 0;
    if (trunk.length === 3) { lines.push(['360 Liposuction package (abdomen, flanks, back)', KES(S.p360)]); cost += S.p360; }
    else if (trunk.length) { lines.push([`Liposuction · ${ZONES[trunk[0]].label}`, KES(S.area1)]); cost += S.area1; trunk.slice(1).forEach(t => { lines.push([`Additional area · ${ZONES[t].label}`, KES(S.areaX)]); cost += S.areaX; }); }
    const add = { thighs: S.thigh, arms: S.arm, chin: S.chin };
    z.filter(x => add[x]).forEach((x, i) => { const p = !trunk.length && i === 0 ? Math.max(add[x], S.area1 * 0.8) : add[x]; lines.push([`${trunk.length || i ? 'Add-on' : 'Liposuction'} · ${ZONES[x].label}`, KES(p)]); cost += p; });
    const w = +$('#qW').value, h = +$('#qH').value; const bmi = w / ((h / 100) ** 2);
    if (bmi > 32) { const extra = Math.round(cost * 0.1 / 1000) * 1000; lines.push([`Complexity (BMI ${bmi.toFixed(1)})`, KES(extra)]); cost += extra; }
    title = 'Liposuction · ' + z.map(x => ZONES[x].label).join(', ');
    final = cost; min = Math.round(cost * (1 - S.spread / 100) / 1000) * 1000; max = Math.round(cost * (1 + S.spread / 100) / 1000) * 1000;
  }
  return { proc, title, lines, min, max, final };
}
$('#qGo').onclick = () => {
  const name = $('#qName').value.trim() || 'Valued patient'; const q = calcQuote(); if (!q) return; localStorage.setItem('jp_name', $('#qName').value.trim());
  // same content contract as the Wix results page (name, procedure, minPrice, maxPrice, finalCost)
  $('#patientGreeting').textContent = `Dear ${name},`; $('#procedureName').textContent = q.title;
  $('#qcLines').innerHTML = q.lines.map(([a, b]) => `<div class="qc-line"><span>${a}</span><span>${b}</span></div>`).join('');
  $('#qcRange').textContent = `${KES(q.min)} – ${KES(q.max)}`; $('#qcFinal').textContent = KES(q.final);
  $('#quoteSummary').textContent = `The total cost of this procedure is estimated to be between ${KES(q.min)} and ${KES(q.max)}. Based on your specific needs, your expected cost is ${KES(q.final)}.`;
  const no = 'MG-' + Date.now().toString(36).toUpperCase().slice(-6); $('#qcNo').textContent = 'Quote ' + no;
  $('#qcDate').textContent = new Date().toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
  Q.last = { name, no, ...q, phone: $('#qPhone').value };
  logLead({ name: $('#qName').value.trim(), phone: $('#qPhone').value.trim(), quote: q.title, final: q.final });
  $('#quoteForm').classList.add('hidden'); $('#quoteCard').classList.remove('hidden'); $('#plan').scrollTop = 0; buzz(40);
};
$('#qName').value = localStorage.getItem('jp_name') || '';
$('#qEdit').onclick = () => { $('#quoteForm').classList.remove('hidden'); $('#quoteCard').classList.add('hidden'); };
$('#printButton1').onclick = () => { if (native && native.print) native.print(); else window.print(); };
const waText = () => { const q = Q.last; return q ? `Hello Dr Mukami Gathariki's team, I'm ${q.name}. I got quote ${q.no} on the Sculpt Studio app: ${q.title}. Estimated ${KES(q.min)} – ${KES(q.max)}, expected ${KES(q.final)}. I'd like to book a consultation.` : "Hello Dr Mukami Gathariki's team, I'd like to book a consultation (via the Sculpt Studio app)."; };
$('#qWa').onclick = () => sendClinic();
$('#qCall').onclick = () => openUrl('tel:+' + CLINIC_PHONE);
$('#qBook').onclick = () => openUrl('https://www.gathariki.co.ke/');
$('#qBudget').onclick = () => { if (Q.last) { $('#bgCost').value = Q.last.final; } setTab('plan', 'pBudget'); budget(); };

/* budget planner */
function budget() {
  const cost = Math.max(0, +$('#bgCost').value || 0); const dep = Math.round(cost * $('#bgDep').value / 100 / 1000) * 1000; const mo = +$('#bgMo').value;
  $('#bgDepL').textContent = KES(dep); $('#bgMoL').textContent = mo + (mo > 1 ? ' months' : ' month');
  $('#bgMonthly').textContent = KES(Math.ceil((cost - dep) / mo / 100) * 100);
  const d = new Date(); d.setMonth(d.getMonth() + mo); $('#bgDate').textContent = 'Ready by ' + d.toLocaleDateString('en-KE', { month: 'long', year: 'numeric' });
}
['#bgCost', '#bgDep', '#bgMo'].forEach(s => $(s).addEventListener('input', budget));

/* ================= DOCTOR ================= */
$('#dBook').onclick = () => openUrl('https://www.gathariki.co.ke/');
$('#dWa').onclick = () => sendClinic();
$('#dCall').onclick = () => openUrl('tel:+' + CLINIC_PHONE);
$('#dWeb').onclick = () => openUrl('https://www.gathariki.co.ke/');
$('#dMap').onclick = () => openUrl('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent('4th Ngong Avenue Towers, Upperhill, Nairobi'));
const FAQ = [
  ['Am I a good candidate for liposuction?', 'Liposuction is best for stubborn fat pockets in people close to a stable, healthy weight. It is not a weight-loss treatment. If your BMI is high, Dr Mukami Gathariki may first suggest weight loss options.'],
  ['What is recovery like after liposuction?', 'Expect swelling and bruising for the first 1–2 weeks and wear a compression garment for several weeks. Most people return to desk work within about a week. The final shape shows at around 3–6 months.'],
  ['Is the fat gone for good?', 'Removed fat cells do not grow back. Keeping a stable weight with good diet and exercise protects your result.'],
  ['How long does Botox last?', 'Results start in 3–5 days, peak at about 2 weeks and usually last 3–4 months. Jaw (masseter) slimming builds over 6–8 weeks and lasts longer.'],
  ['Does Botox hurt?', 'A very fine needle is used and each point takes seconds. Most people describe a brief pinch. A session takes about 15–20 minutes.'],
  ['Botox aftercare', 'Stay upright for 4 hours, avoid rubbing the area, and skip heavy exercise, saunas and alcohol for 24 hours. Small bumps settle within an hour.'],
  ['What happens at the consultation?', 'Dr Mukami Gathariki reviews your goals, medical history and anatomy, explains options and risks, and gives you a personalised plan and final fee. The consultation fee is KES 5,000.'],
];
$('#faq').innerHTML = FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('');

/* ================= SETTINGS ================= */
function loadSettingsForm() { $('#sKey').value = S.key; $('#sModel').value = S.model; $('#pUnit').value = S.unit; $('#p360').value = S.p360; $('#pArea1').value = S.area1; $('#pAreaX').value = S.areaX; $('#pThigh').value = S.thigh; $('#pArm').value = S.arm; $('#pChin').value = S.chin; $('#pSpread').value = S.spread; $('#sKiosk').checked = !!S.kiosk; $('#verLbl').textContent = 'Sculpt Studio v' + APP_VER + ' · Dr Mukami Gathariki'; renderLeads(); }
$('#sSave').onclick = () => { S.key = $('#sKey').value.trim(); S.model = $('#sModel').value.trim() || DEF.model; S.unit = +$('#pUnit').value || DEF.unit; S.p360 = +$('#p360').value || DEF.p360; S.area1 = +$('#pArea1').value || DEF.area1; S.areaX = +$('#pAreaX').value || DEF.areaX; S.thigh = +$('#pThigh').value || DEF.thigh; S.arm = +$('#pArm').value || DEF.arm; S.chin = +$('#pChin').value || DEF.chin; S.spread = +$('#pSpread').value || DEF.spread;
  const pin = $('#sPin').value.trim(); if (pin) { if (!/^\d{4,8}$/.test(pin)) { toast('PIN must be 4–8 digits'); return; } S.pin = pin; $('#sPin').value = ''; }
  saveS(); toast('Clinic settings saved'); renderAreaUI(); };
$('#sTour').onclick = () => startOnboard();
$('#sPriv').onclick = () => sheet('Your privacy', `<p><b>On this phone only.</b> Photos you take or choose are processed on this device. Saved previews, quotes, answers and questions are stored only in this app.</p><p><b>You choose what to send.</b> Information goes to Dr Mukami Gathariki's clinic only when you tap WhatsApp, Share, Call or Book, and you can read the message before sending.</p><p><b>AI Enhance.</b> If the clinic has switched on AI Enhance, the photo you enhance is sent to Google's Gemini service to create the image. It is not used for anything else by this app.</p><p><b>Delete anytime.</b> Settings → Delete my data removes everything this app has stored.</p><p class="muted small">Health information is sensitive personal data under Kenya's Data Protection Act, 2019. Questions: +254 759 067 388.</p>`);
$('#sWipe').onclick = () => { sheet('Delete my data?', `<p>This removes your saved previews, quote, candidate check answers, recovery date and questions from this phone. It cannot be undone.</p><button class="btn accent full" id="wipeGo">Delete everything</button>`, 'Cancel'); $('#wipeGo').onclick = () => { wipePatient(!S.kiosk); closeSheet(); toast('Your data has been deleted'); go('home'); }; };
const leads = JSON.parse(localStorage.getItem('jp_leads') || '[]');
const saveLeads = () => { try { localStorage.setItem('jp_leads', JSON.stringify(leads)); } catch (e) { } };
let SID = localStorage.getItem('jp_sid') || newSid(); function newSid() { const v = Date.now().toString(36); localStorage.setItem('jp_sid', v); return v; }
function logLead(patch) { let l = leads.find(x => x.sid === SID); if (!l) { l = { sid: SID, created: new Date().toISOString() }; leads.unshift(l); if (leads.length > 500) leads.length = 500; } Object.assign(l, patch, { updated: new Date().toISOString() }); saveLeads(); }
function renderLeads() {
  $('#leadCount').textContent = leads.length ? `(${leads.length})` : '';
  $('#leadList').innerHTML = leads.length ? leads.slice(0, 30).map(l => `<div class="lead"><div><b>${esc(l.name || 'Unnamed')}</b><small>${new Date(l.updated || l.created).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${l.phone ? ' · ' + esc(l.phone) : ''}</small><p>${esc([l.quote, l.check, l.qs ? l.qs + ' questions' : ''].filter(Boolean).join(' · ') || 'Browsed the app')}</p></div>${l.phone ? `<button class="btn ghost small" data-wa="${esc(l.phone)}">WhatsApp</button>` : ''}</div>`).join('') : '<p class="muted small">No leads yet. Leads are saved when someone makes a quote, completes the candidate check or sends questions.</p>';
}
$('#leadList').onclick = e => { const b = e.target.closest('[data-wa]'); if (b) openUrl('https://wa.me/' + kePhone(b.dataset.wa)); };
const kePhone = p => { let d = String(p).replace(/\D/g, ''); if (d.startsWith('0')) d = '254' + d.slice(1); if (d.length === 9) d = '254' + d; return d; };
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
$('#leadCsv').onclick = () => {
  if (!leads.length) { toast('No leads to export yet'); return; }
  const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const csv = ['Date,Name,Phone,Quote,Expected KES,Candidate check,Questions'].concat(leads.map(l => [l.updated || l.created, l.name, l.phone, l.quote, l.final, l.check, l.qsText].map(q).join(','))).join('\n');
  if (native && native.share) native.share(csv); else { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'jp-sculpt-leads.csv'; a.click(); }
  toast('Leads exported');
};
$('#leadClear').onclick = () => { sheet('Clear all leads?', '<p>This permanently removes every lead stored on this device.</p><button class="btn accent full" id="lcGo">Clear leads</button>', 'Cancel'); $('#lcGo').onclick = () => { leads.length = 0; saveLeads(); renderLeads(); closeSheet(); }; };
$('#sKiosk').onchange = e => { S.kiosk = e.target.checked; saveS(); syncKiosk(); toast(S.kiosk ? 'Consultation mode on' : 'Consultation mode off'); };
function syncKiosk() { $('#homeClinic').classList.toggle('hidden', !S.kiosk); }
$('#sClinic').onclick = () => {
  if (!$('#clinicBox').classList.contains('hidden')) { $('#clinicBox').classList.add('hidden'); $('#sClinic').textContent = 'Unlock'; return; }
  const first = !S.pin;
  sheet(first ? 'Create a clinic PIN' : 'Enter clinic PIN', `<p>${first ? 'Choose a 4–8 digit PIN. Only clinic staff should know it.' : 'Clinic tools are for Dr Mukami Gathariki\'s team.'}</p><div class="form"><input id="pinIn" type="password" inputmode="numeric" maxlength="8" placeholder="PIN" autocomplete="off"></div><button class="btn primary full" id="pinGo">${first ? 'Save PIN' : 'Unlock'}</button>`, 'Cancel');
  setTimeout(() => $('#pinIn').focus(), 200);
  const ok = () => { const v = $('#pinIn').value.trim(); if (first) { if (!/^\d{4,8}$/.test(v)) { toast('PIN must be 4–8 digits'); return; } S.pin = v; saveS(); } else if (v !== S.pin) { toast('Wrong PIN'); buzz(60); $('#pinIn').value = ''; return; }
    closeSheet(); $('#clinicBox').classList.remove('hidden'); $('#sClinic').textContent = 'Lock'; loadSettingsForm(); };
  $('#pinGo').onclick = ok; $('#pinIn').onkeydown = e => { if (e.key === 'Enter') ok(); };
};
function wipePatient(alsoLeads) {
  ['jp_name', 'jp_check', 'jp_qs', 'jp_recov', 'jp_pick'].forEach(k => localStorage.removeItem(k));
  plan.length = 0; savePlan(); Q.last = null; $('#qName').value = ''; $('#qPhone').value = ''; $('#quoteForm').classList.remove('hidden'); $('#quoteCard').classList.add('hidden');
  QZ.ans = {}; QZ.i = 0; QZ.res = null; QS.list = []; RC.date = ''; if (alsoLeads) { leads.length = 0; saveLeads(); }
  SID = newSid(); updateHomeCare();
}
$('#newPatient').onclick = () => { sheet('Start with a new patient?', '<p>The current patient\'s details are kept in the clinic lead list, then the app is cleared for the next person.</p><button class="btn primary full" id="npGo">Clear for next patient</button>', 'Cancel'); $('#npGo').onclick = () => { wipePatient(false); closeSheet(); go('home'); toast('Ready for the next patient'); }; };

/* ================= CARE: candidate check, recovery, questions ================= */
const AGE_Q = { id: 'age', q: 'How old are you?', opts: [['u18', 'Under 18'], ['18', '18–29'], ['30', '30–49'], ['50', '50–64'], ['65', '65 or older']] };
const QZ_SETS = {
  lipo: [AGE_Q, { id: 'wh', q: 'Your weight and height', wh: true },
    { id: 'stable', q: 'Has your weight been stable for the last 6 months?', opts: [['y', 'Yes, within a few kg'], ['n', 'No, it has changed a lot']] },
    { id: 'goal', q: 'What would you most like to change?', opts: [['shape', 'Stubborn fat in specific areas'], ['lose', 'Lose a lot of weight overall'], ['skin', 'Loose or hanging skin']] },
    { id: 'smoke', q: 'Do you smoke or vape?', opts: [['n', 'No'], ['y', 'Yes']] },
    { id: 'health', q: 'Do any of these apply to you?', multi: true, opts: [['diab', 'Diabetes'], ['heart', 'Heart or blood-pressure condition'], ['clot', 'Blood clots or a bleeding disorder'], ['thin', 'I take blood thinners'], ['none', 'None of these']] },
    { id: 'preg', q: 'Are you pregnant, breastfeeding or planning a pregnancy in the next year?', opts: [['n', 'No'], ['y', 'Yes'], ['na', 'Not applicable']] }],
  botox: [AGE_Q,
    { id: 'preg', q: 'Are you pregnant or breastfeeding?', opts: [['n', 'No'], ['y', 'Yes'], ['na', 'Not applicable']] },
    { id: 'neuro', q: 'Do you have a nerve or muscle condition, such as myasthenia gravis?', opts: [['n', 'No'], ['y', 'Yes'], ['u', 'Not sure']] },
    { id: 'allergy', q: 'Have you ever had a bad reaction to Botox or a similar injection?', opts: [['n', 'No, or never had it'], ['y', 'Yes']] },
    { id: 'skin', q: 'Any infection, cold sore or rash where you would like treatment?', opts: [['n', 'No'], ['y', 'Yes']] },
    { id: 'event', q: 'Do you have a big event coming up?', opts: [['soon', 'Within 2 weeks'], ['later', 'In more than 2 weeks'], ['none', 'No event planned']] }],
};
const QZ = { proc: null, i: 0, ans: {}, res: JSON.parse(localStorage.getItem('jp_check') || 'null') };
function qzList() { return QZ.proc ? [{ id: 'proc' }].concat(QZ_SETS[QZ.proc]) : [{ id: 'proc' }]; }
function qzRender() {
  if (QZ.res && QZ.i === 0 && !QZ.proc) { qzShowRes(); return; }
  $('#quiz').classList.remove('hidden'); $('#qzRes').classList.add('hidden');
  const L2 = qzList(), n = QZ.proc ? L2.length : 7, it = L2[QZ.i];
  $('#qzStep').textContent = `Question ${QZ.i + 1} of ${n}`; $('#qzBar').style.width = ((QZ.i) / n * 100) + '%'; $('#qzBack').classList.toggle('hidden', QZ.i === 0);
  let h;
  if (it.id === 'proc') h = `<h2>Which treatment are you thinking about?</h2><div class="qz-opts"><button class="qz-o" data-v="lipo"><b>Liposuction</b><small>Body contouring</small></button><button class="qz-o" data-v="botox"><b>Botox</b><small>Lines and wrinkles</small></button></div>`;
  else if (it.wh) { const w = QZ.ans.w || L.w || 80, ht = QZ.ans.h || L.h || 165; h = `<h2>${it.q}</h2><div class="form two"><label>Weight (kg)<input id="qzW" type="number" inputmode="numeric" value="${w}"></label><label>Height (cm)<input id="qzH" type="number" inputmode="numeric" value="${ht}"></label></div><div class="qz-bmi" id="qzBmi"></div><button class="btn primary full" id="qzNext">Next</button>`; }
  else h = `<h2>${it.q}</h2><div class="qz-opts ${it.multi ? 'multi' : ''}">${it.opts.map(([v, t]) => `<button class="qz-o ${it.multi && (QZ.ans[it.id] || []).includes(v) ? 'on' : (!it.multi && QZ.ans[it.id] === v ? 'on' : '')}" data-v="${v}"><b>${t}</b></button>`).join('')}</div>${it.multi ? '<button class="btn primary full" id="qzNext">Next</button>' : ''}`;
  const body = $('#qzBody'); body.innerHTML = h; body.classList.remove('qz-in'); void body.offsetWidth; body.classList.add('qz-in');
  if (it.wh) { const upd = () => { const w = +$('#qzW').value, ht = +$('#qzH').value; const b = w / ((ht / 100) ** 2); $('#qzBmi').innerHTML = isFinite(b) && b > 10 && b < 80 ? `BMI <b>${b.toFixed(1)}</b>` : 'Enter your weight and height'; }; $('#qzW').oninput = upd; $('#qzH').oninput = upd; upd(); }
  const nx = $('#qzNext'); if (nx) nx.onclick = () => { if (it.wh) { QZ.ans.w = +$('#qzW').value; QZ.ans.h = +$('#qzH').value; const b = QZ.ans.w / ((QZ.ans.h / 100) ** 2); if (!(b > 10 && b < 80)) { toast('Please check your weight and height'); return; } } else if (it.multi && !(QZ.ans[it.id] || []).length) { toast('Choose at least one option'); return; } qzStep(); };
}
function qzStep() { buzz(10); if (QZ.i < qzList().length - 1) { QZ.i++; qzRender(); } else qzFinish(); }
$('#qzBody').onclick = e => {
  const b = e.target.closest('.qz-o'); if (!b) return; const it = qzList()[QZ.i];
  if (it.id === 'proc') { QZ.proc = b.dataset.v; QZ.ans = {}; qzStep(); return; }
  if (it.multi) { let a = QZ.ans[it.id] || []; const v = b.dataset.v; if (v === 'none') a = ['none']; else { a = a.filter(x => x !== 'none'); a = a.includes(v) ? a.filter(x => x !== v) : a.concat(v); } QZ.ans[it.id] = a; $$('#qzBody .qz-o').forEach(o => o.classList.toggle('on', a.includes(o.dataset.v))); buzz(8); return; }
  QZ.ans[it.id] = b.dataset.v; b.classList.add('on'); setTimeout(qzStep, 220);
};
$('#qzBack').onclick = () => { if (QZ.i > 0) { QZ.i--; if (QZ.i === 0) QZ.proc = null; qzRender(); } };
function qzFinish() {
  const A = QZ.ans, R = []; const add = (lv, t) => R.push([lv, t]);
  if (A.age === 'u18') add(2, 'Cosmetic treatments at the clinic are for adults aged 18 and over.');
  if (QZ.proc === 'lipo') {
    const bmi = A.w / ((A.h / 100) ** 2), bs = bmi.toFixed(1);
    if (A.age === '65') add(1, 'Over 65, Dr Mukami Gathariki will run a few extra health checks before surgery.');
    if (bmi < 20) add(1, `Your BMI is ${bs}. You may have little fat to remove, so Dr Mukami Gathariki will check whether liposuction would make a visible difference.`);
    else if (bmi < 30) add(0, `Your BMI is ${bs}, which is in a good range for body contouring.`);
    else if (bmi <= 35) add(1, `Your BMI is ${bs}. Liposuction is often still possible, and Dr Mukami Gathariki will plan a safe amount to remove.`);
    else add(2, `Your BMI is ${bs}. Losing some weight first is usually safer and gives a better result. Dr Mukami Gathariki also offers the gastric balloon and gastric bypass.`);
    if (A.stable === 'n') add(1, 'Your weight has changed recently. A stable weight for a few months gives the most lasting result.'); else add(0, 'Your weight is stable, which helps the result last.');
    if (A.goal === 'lose') add(1, 'Liposuction reshapes the body but is not a weight-loss treatment. Ask Dr Mukami Gathariki about weight-loss options too.');
    if (A.goal === 'skin') add(1, 'Liposuction removes fat but does not tighten loose skin. A tummy tuck may suit you better.');
    if (A.goal === 'shape') add(0, 'Stubborn fat in specific areas is exactly what liposuction treats best.');
    if (A.smoke === 'y') add(1, 'Smoking slows healing. You will usually be asked to stop for several weeks before and after surgery.');
    if ((A.health || []).some(x => x !== 'none')) add(1, 'You mentioned a medical condition or medicine. Dr Mukami Gathariki will review it, and you may need tests or a plan from your doctor.');
    if (A.preg === 'y') add(1, 'It is best to wait until after pregnancy and breastfeeding, as these change your shape.');
  } else {
    if (A.preg === 'y') add(2, 'Botox is not given during pregnancy or breastfeeding. You can plan treatment for later.');
    if (A.neuro === 'y') add(2, 'Nerve or muscle conditions can make Botox unsafe. Please discuss this with Dr Mukami Gathariki first.');
    if (A.neuro === 'u') add(1, 'If you are unsure about a nerve or muscle condition, mention it at your consultation.');
    if (A.allergy === 'y') add(2, 'A previous bad reaction needs a careful review before any more treatment.');
    if (A.skin === 'y') add(1, 'Treatment is done once the skin in that area has healed.');
    if (A.event === 'soon') add(1, 'Botox takes up to 2 weeks to reach its full effect, so you may not see the final result in time for your event.');
    if (A.event === 'later') add(0, 'Good timing. Results peak at about 2 weeks, ready for your event.');
    if (!R.some(r => r[0] > 0)) add(0, 'Nothing in your answers stands in the way of Botox.');
  }
  const lv = Math.max(0, ...R.map(r => r[0]));
  QZ.res = { proc: QZ.proc, lv, R, date: new Date().toISOString(), bmi: A.w ? +(A.w / ((A.h / 100) ** 2)).toFixed(1) : null, w: A.w, h: A.h };
  localStorage.setItem('jp_check', JSON.stringify(QZ.res)); if (A.w) { L.w = A.w; L.h = A.h; }
  logLead({ check: checkLine() }); QZ.proc = null; QZ.i = 0; qzShowRes(); buzz(40);
}
const LV_T = [['Looks like a good fit', 'ok'], ['Worth discussing with Dr Mukami Gathariki', 'mid'], ['Talk to Dr Mukami Gathariki first', 'hi']];
function checkLine() { const r = QZ.res; return r ? `${r.proc === 'lipo' ? 'Liposuction' : 'Botox'} check: ${LV_T[r.lv][0]}${r.bmi ? ` (BMI ${r.bmi})` : ''}` : ''; }
function qzShowRes() {
  const r = QZ.res; $('#quiz').classList.add('hidden'); const el = $('#qzRes'); el.classList.remove('hidden');
  el.innerHTML = `<div class="qz-res ${LV_T[r.lv][1]}"><div class="qz-ring"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="21"/><path d="${r.lv === 0 ? 'M15 25l6 6 12-13' : 'M24 14v12M24 33v.5'}"/></svg></div><span class="kicker">${r.proc === 'lipo' ? 'Liposuction' : 'Botox'} self-check</span><h2>${LV_T[r.lv][0]}</h2></div>
  <ul class="qz-why">${r.R.map(([l, t]) => `<li class="l${l}">${t}</li>`).join('')}</ul>
  <p class="muted small">This is a guide, not a medical assessment. Dr Mukami Gathariki confirms whether a treatment is right for you at consultation (KES 5,000).</p>
  <div class="btn-row"><button class="btn primary" id="qzWa">Send to clinic</button><button class="btn outline" id="qzQuote">Get my quote</button></div>
  <div class="btn-row"><button class="btn ghost small" id="qzSim">${r.proc === 'lipo' ? 'See 360° preview' : 'Open Face Studio'}</button><button class="btn ghost small" id="qzAgain">Retake</button></div>`;
  $('#qzWa').onclick = () => sendClinic(); $('#qzAgain').onclick = () => { QZ.res = null; QZ.proc = null; QZ.i = 0; qzRender(); };
  $('#qzQuote').onclick = () => { prefillQuote(r.proc); setTab('plan', 'pQuote'); go('plan'); };
  $('#qzSim').onclick = () => { if (r.proc === 'lipo') { setTab('body', 'b360'); go('body'); } else go('face'); };
}
/* recovery */
const RC_D = {
  lipo: [[-28, 'Stop smoking', 'If you smoke, stop now. It helps your skin heal and lowers risk. Stay smoke-free until the clinic says it is safe.'],
    [-14, 'Medicine check', 'Tell the clinic about every medicine, supplement and herbal product you take. Some may need pausing before surgery, but only as the clinic advises.'],
    [-7, 'Get your home ready', 'Arrange a lift home and someone to stay with you the first night. Stock easy meals, water, loose clothes and dark towels.'],
    [-1, 'The night before', 'Follow the clinic\'s fasting instructions. Shower, and remove nail polish and jewellery.'],
    [0, 'Treatment day', 'Wear loose, comfortable clothes. You will wear a compression garment from today.'],
    [1, 'Day 1 · Rest and walk', 'Some fluid leaking from the small incisions is normal. Take short, gentle walks every few hours to help circulation.'],
    [3, 'Day 3 · Peak swelling', 'Swelling and bruising are usually at their worst around now. Keep the garment on and go to every follow-up visit.'],
    [7, 'Week 1 · Light routine', 'Many people are back at desk work. Keep walking every day and avoid heavy lifting.'],
    [14, 'Week 2 · Bruising fades', 'Ask the team whether lymphatic drainage massage is right for you.'],
    [28, 'Week 4 · Light exercise', 'Gentle exercise can usually restart once Dr Mukami Gathariki agrees. Keep wearing the garment as advised.'],
    [42, 'Week 6 · Full activity', 'Most people return to full exercise. The swelling keeps settling.'],
    [90, 'Month 3 · Your shape shows', 'Most of the swelling has gone and your new contour is clear. Book your review.'],
    [180, 'Month 6 · Final result', 'The skin has settled. Compare with your before photos, and keep your weight stable to protect the result.']],
  botox: [[-1, 'Before your visit', 'Avoid alcohol for 24 hours before. Ask the clinic whether to pause supplements like fish oil, which can make bruising more likely.'],
    [0, 'Treatment day', 'Stay upright for 4 hours and do not rub the area. Skip heavy exercise, saunas and alcohol for 24 hours.'],
    [3, 'Day 3 · Starting to work', 'The muscles begin to relax and lines start to soften.'],
    [14, 'Day 14 · Full effect', 'Your result is at its peak. If anything looks uneven, this is the time for a review.'],
    [90, 'Month 3 · Plan your next session', 'Movement slowly returns between months 3 and 4. Book ahead to keep your result.']],
};
const RC = Object.assign({ proc: 'lipo', date: '' }, JSON.parse(localStorage.getItem('jp_recov') || '{}'));
const dayMs = 864e5, d0 = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const ymd = d => d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
function rcRender() {
  $$('#rcProc button').forEach(b => b.classList.toggle('on', b.dataset.v === RC.proc));
  if (!RC.date) { const t = new Date(Date.now() + 14 * dayMs); $('#rcDate').value = t.toISOString().slice(0, 10); } else $('#rcDate').value = RC.date;
  const base = d0($('#rcDate').value + 'T00:00'), today = d0(new Date()), diff = Math.round((today - base) / dayMs);
  const items = RC_D[RC.proc]; let next = items.findIndex(x => x[0] >= diff);
  $('#rcNow').innerHTML = !RC.date ? '<span class="muted small">Pick your date to save your plan.</span>' : diff < 0 ? `<b>${-diff}</b> day${diff === -1 ? '' : 's'} to your treatment` : diff === 0 ? '<b>Today</b> is your treatment day' : `Day <b>${diff}</b> of your recovery${diff > items[items.length - 1][0] ? ' · journey complete' : ''}`;
  $('#rcList').innerHTML = items.map(([o, t, x], i) => { const d = new Date(base.getTime() + o * dayMs); const st = !RC.date ? '' : i === next ? 'now' : o < diff ? 'done' : '';
    return `<div class="rc ${st}"><div class="rc-dot"></div><div class="rc-b"><small>${d.toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' })}${o === 0 ? ' · treatment' : o < 0 ? ` · ${-o} day${o === -1 ? "" : "s"} before` : ''}</small><b>${t}</b><p>${x}</p>${o >= diff || !RC.date ? `<button class="rc-cal" data-i="${i}">+ Add to calendar</button>` : ''}</div></div>`; }).join('');
  const nw = $('#rcList .rc.now'); if (nw && RC.date && diff > 0) setTimeout(() => nw.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
}
$('#rcProc').onclick = e => { const b = e.target.closest('button'); if (!b) return; RC.proc = b.dataset.v; saveRc(); rcRender(); buzz(8); };
$('#rcDate').onchange = () => { RC.date = $('#rcDate').value; saveRc(); rcRender(); toast('Recovery plan saved'); };
function saveRc() { if (RC.date) localStorage.setItem('jp_recov', JSON.stringify(RC)); updateHomeCare(); }
$('#rcList').onclick = e => { const b = e.target.closest('.rc-cal'); if (!b) return; const [o, t, x] = RC_D[RC.proc][+b.dataset.i]; const base = d0(($('#rcDate').value) + 'T00:00'); const d = new Date(base.getTime() + o * dayMs), e2 = new Date(d.getTime() + dayMs);
  openUrl(`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent((RC.proc === 'lipo' ? 'Lipo' : 'Botox') + ' · ' + t)}&dates=${ymd(d)}/${ymd(e2)}&details=${encodeURIComponent(x + '\n\nDr Mukami Gathariki · +254 759 067 388')}&location=${encodeURIComponent('Nairobi Sculpt Aesthetic Centre, 4th Ngong Avenue Towers, Upperhill')}`); };
/* questions */
const QS_SUG = ['Am I a good candidate, or would another procedure suit me better?', 'Which areas would you treat, and how much change is realistic for me?', 'Can I see before-and-after photos of patients with a similar body type?', 'Where is the procedure done, and what kind of anaesthesia is used?', 'How long is recovery, and when can I go back to work?', 'What are the risks, and how are complications handled?', 'What does the quoted price include and exclude?', 'How long do I need to wear a compression garment?', 'When will I see my final result?', 'How many Botox units do I need, and how long will it last?', 'What payment options are available?', 'What happens if I am not happy with the result?'];
const QS = { list: JSON.parse(localStorage.getItem('jp_qs') || '[]') };
const saveQs = () => { localStorage.setItem('jp_qs', JSON.stringify(QS.list)); updateHomeCare(); };
function qsRender() {
  $('#qsSug').innerHTML = QS_SUG.filter(q => !QS.list.includes(q)).map(q => `<button class="qs-s">${q}<i>+</i></button>`).join('') || '<p class="muted small">All suggestions added.</p>';
  $('#qsList').innerHTML = QS.list.length ? QS.list.map((q, i) => `<div class="qs-i"><span>${i + 1}</span><p>${esc(q)}</p><button data-i="${i}" aria-label="Remove">&times;</button></div>`).join('') : '<p class="muted small">Your checklist is empty.</p>';
  $('#qsCount').textContent = QS.list.length ? `(${QS.list.length})` : '';
}
$('#qsSug').onclick = e => { const b = e.target.closest('.qs-s'); if (!b) return; QS.list.push(b.firstChild.textContent); saveQs(); qsRender(); buzz(10); };
$('#qsList').onclick = e => { const b = e.target.closest('button[data-i]'); if (!b) return; QS.list.splice(+b.dataset.i, 1); saveQs(); qsRender(); };
const qsAdd = () => { const v = $('#qsIn').value.trim(); if (!v) return; QS.list.push(v); $('#qsIn').value = ''; saveQs(); qsRender(); buzz(10); };
$('#qsAdd').onclick = qsAdd; $('#qsIn').onkeydown = e => { if (e.key === 'Enter') qsAdd(); };
$('#qsSend').onclick = () => { if (!QS.list.length) { toast('Add a question first'); return; } logLead({ qs: QS.list.length, qsText: QS.list.join(' | ') }); sendClinic(); };
$('#qsShare').onclick = () => { if (!QS.list.length) { toast('Add a question first'); return; } const t = 'My questions for Dr Mukami Gathariki:\n' + QS.list.map((q, i) => `${i + 1}. ${q}`).join('\n'); if (native && native.share) native.share(t); else if (navigator.share) navigator.share({ text: t }).catch(() => { }); else { navigator.clipboard && navigator.clipboard.writeText(t); toast('Copied'); } };
function clinicMsg() {
  const q = Q.last, nm = (q && q.name !== 'Valued patient' && q.name) || localStorage.getItem('jp_name') || '';
  const out = [`Hello Dr Mukami Gathariki's team,${nm ? ` I'm ${nm}.` : ''} I'd like to book a consultation (via the Sculpt Studio app).`];
  if (q) out.push(`Quote ${q.no}: ${q.title}. Estimated ${KES(q.min)} – ${KES(q.max)}, expected ${KES(q.final)}.`);
  if (QZ.res) out.push(checkLine() + '.');
  if (RC.date) out.push(`Preferred treatment date: ${new Date(RC.date + 'T00:00').toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' })}.`);
  if (QS.list.length) out.push('My questions:\n' + QS.list.map((x, i) => `${i + 1}. ${x}`).join('\n'));
  return out.join('\n\n');
}
function sendClinic() { openUrl(`https://wa.me/${CLINIC_PHONE}?text=${encodeURIComponent(clinicMsg())}`); }
function updateHomeCare() {
  const r = RC.date && d0(RC.date + 'T00:00'); const diff = r ? Math.round((d0(new Date()) - r) / dayMs) : null;
  $('#homeRecov').textContent = r ? (diff < 0 ? `${-diff} days to go` : diff === 0 ? 'Treatment day' : `Day ${diff} of recovery`) : 'Your day-by-day plan';
  $('#homeQs').textContent = QS.list.length ? `${QS.list.length} question${QS.list.length > 1 ? 's' : ''} ready for your consultation` : 'Build your consultation checklist';
}
function careShow() { const t = activeTab('care'); if (t === 'cCheck') qzRender(); if (t === 'cRecov') rcRender(); if (t === 'cQs') qsRender(); }

/* ================= ONBOARDING ================= */
let obI = 0;
function startOnboard() { obI = 0; obGo(); $('#onboard').classList.remove('hidden'); }
function obGo() { $('#obTrack').style.transform = `translateX(${-obI * 100}%)`; $$('#obDots i').forEach((d, i) => d.classList.toggle('on', i === obI)); $('#obNext').textContent = obI === 2 ? 'Get started' : 'Next'; }
function endOnboard() { $('#onboard').classList.add('hidden'); localStorage.setItem('jp_onboarded', '1'); }
$('#obNext').onclick = () => { if (obI < 2) { obI++; obGo(); buzz(8); } else endOnboard(); };
$('#obSkip').onclick = endOnboard;
(() => { let x0 = null; const t = $('#onboard'); t.addEventListener('pointerdown', e => x0 = e.clientX); t.addEventListener('pointerup', e => { if (x0 == null) return; const d = e.clientX - x0; x0 = null; if (d < -50 && obI < 2) { obI++; obGo(); } else if (d > 50 && obI > 0) { obI--; obGo(); } }); })();

/* ================= BOOT ================= */
$$('input[type=range]').forEach(fill); updatePlanCount(); budget();
body.attach($('#homeHost'));
if (NO3D) { fetch('fb/manifest.json').then(r => r.json()).then(m => { FB.man = m; meas.key = ''; applyBody(); }).catch(() => { }); }
body.loaded.then(() => { applyBody(); homeBody(); }).catch(e => { console.warn(e); toast('3D model failed to load, showing pictures'); });
renderAreaUI();
const hideSplash = () => { const s = $('#splash'); if (!s) return; s.classList.add('out'); setTimeout(() => s.remove(), 900); if (!qs.get('noob')) { if (!localStorage.getItem('jp_consent')) $('#gate').classList.remove('hidden'); else if (!localStorage.getItem('jp_onboarded')) startOnboard(); } };
$('#gateAge').onchange = e => { $('#gateOk').disabled = !e.target.checked; };
$('#gateOk').onclick = () => { localStorage.setItem('jp_consent', new Date().toISOString()); $('#gate').classList.add('hidden'); buzz(20); if (!localStorage.getItem('jp_onboarded')) startOnboard(); };
syncKiosk(); updateHomeCare();
Promise.race([body.loaded, new Promise(r => setTimeout(r, 2600))]).then(() => setTimeout(hideSplash, 400));
try { if (native && native.lastPick) { const t = localStorage.getItem('jp_pick'); if (t) { const u = native.lastPick(); if (u) { pickTarget = t; setTimeout(() => gotImage(u), 900); } else localStorage.removeItem('jp_pick'); } } } catch (e) { }
// ================= PHOTOREAL STUDIO (v3.1) =================
const PR = { sex: 'f', zones: new Set(['abdomen', 'flanks']), amt: 0.75, stage: 0, shown: 0, cmp: false, sx: 0.5, sims: {}, anim: 0 };
const PR_L = { abdomen: 1.6, flanks: 1.1, back: 0.8, thighs: 1.3, arms: 0.5, chin: 0.12 };
const PR_W = { abdomen: 5.5, flanks: 3.5, back: 1.5, thighs: 0, arms: 0, chin: 0 };
const PR_STAGE = [[0, 'Before', 'Your current shape. Choose areas, then tap Sculpt.'], [0.3, 'Day 1', 'Day 1. Swollen and wearing a compression garment, so the change is still small.'], [0.55, 'Week 1', 'Week 1. Bruising fades and the new contour starts to show.'], [0.8, 'Month 1', 'Month 1. Most swelling is gone and clothes fit differently.'], [0.95, 'Month 3', 'Month 3. Close to the final result.'], [1, 'Month 6', 'Month 6. Final result: skin has settled over the new shape.']];
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
async function prSim(sex) {
  if (PR.sims[sex]) return PR.sims[sex];
  const [im] = await Promise.all([loadImg(`img/real_${sex === 'f' ? 'woman' : 'man'}.jpg`), lmP]);
  const pose = F.demoLM && F.demoLM[sex === 'f' ? 'real_f' : 'real_m'];
  const sim = new BodyPhotoSim(document.createElement('canvas')); const sc = Math.min(1, 760 / Math.max(im.width, im.height));
  sim.set(im, keypointsFromPose(pose, Math.round(im.width * sc), Math.round(im.height * sc)), 760);
  const after = document.createElement('canvas'); after.width = sim.W; after.height = sim.H;
  return (PR.sims[sex] = { sim, after, key: '' });
}
function prAfter(S, zones, amt) { const key = [...zones].sort().join() + '|' + amt.toFixed(3); if (S.key !== key) { S.sim.render(zones, amt, null); after2(S); S.key = key; } return S.after; }
function after2(S) { const g = S.after.getContext('2d'); g.clearRect(0, 0, S.after.width, S.after.height); g.drawImage(S.sim.c, 0, 0); }
function prDraw(reveal) { // reveal: 0..1 scanline progress (null = done)
  const S = PR.sims[PR.sex]; if (!S) return; const c = $('#prCanvas'); if (c.width !== S.sim.W) { c.width = S.sim.W; c.height = S.sim.H; }
  const g = c.getContext('2d'); const W = c.width, H = c.height; const lv = PR.shown;
  const A = lv > 0.001 ? prAfter(S, PR.zones, PR.amt * lv) : S.sim.bC;
  g.drawImage(A, 0, 0);
  if (reveal != null) { g.save(); g.beginPath(); g.rect(0, reveal * H, W, H); g.clip(); g.drawImage(PR.prev || S.sim.bC, 0, 0); g.restore(); }
  if (PR.cmp && lv > 0.001) { g.save(); g.beginPath(); g.rect(0, 0, PR.sx * W, H); g.clip(); g.drawImage(S.sim.bC, 0, 0); g.restore(); }
}
function prStats(v) {
  const lv = v == null ? PR.shown : v; let L0 = 0, w = 0; for (const z of PR.zones) { L0 += PR_L[z] * (PR.sex === 'm' ? 1.15 : 1); w += PR_W[z]; }
  $('#prFat').textContent = (L0 * PR.amt * lv).toFixed(1) + ' L'; $('#prWaist').innerHTML = '&minus;' + Math.round(w * PR.amt * lv) + ' cm';
}
function prMarks() {
  const S = PR.sims[PR.sex]; if (!S) return; const A = zoneAnchors(S.sim.k), W = S.sim.W, H = S.sim.H;
  $('#prMarks').innerHTML = ZK.map(z => A[z].map((p, i) => `<button class="zp${PR.zones.has(z) ? ' on' : ''}" data-z="${z}" style="left:${p[0] / W * 100}%;top:${p[1] / H * 100}%"><i></i>${i === 0 ? `<span>${PZONES[z].label}</span>` : ''}</button>`).join('')).join('');
  $$('#prChips .chip').forEach(c => c.classList.toggle('on', PR.zones.has(c.dataset.z)));
  $('#prMarks').classList.toggle('hidden', PR.cmp);
}
function prSetStage(i, animate = true) {
  PR.stage = i; $$('#prRecov button').forEach(b => b.classList.toggle('on', +b.dataset.v === i));
  $('#prNote').textContent = PR_STAGE[i][2]; $('#prPhase').textContent = PR_STAGE[i][1].toUpperCase();
  const to = PR_STAGE[i][0]; const S = PR.sims[PR.sex]; if (!S) return;
  if (!animate) { PR.shown = to; prDraw(); prStats(); return; }
  // scan reveal: snapshot current frame, compute target, sweep the scanline down revealing it
  const snap = document.createElement('canvas'); snap.width = S.sim.W; snap.height = S.sim.H; snap.getContext('2d').drawImage($('#prCanvas'), 0, 0); PR.prev = snap;
  const from = PR.shown; PR.shown = to; cancelAnimationFrame(PR.anim); const sc = $('#prScan'); sc.classList.add('run'); const t0 = performance.now(), D = 1500;
  const step = now => { const t = Math.min(1, (now - t0) / D), e = ease(t); sc.style.height = (e * 100) + '%'; prDraw(e); prStats(from + (to - from) * e);
    if (t < 1) PR.anim = requestAnimationFrame(step); else { sc.classList.remove('run'); sc.style.height = '0'; PR.prev = null; prDraw(); prStats(); buzz(25); } };
  PR.anim = requestAnimationFrame(step);
}
async function prShow() {
  const S = await prSim(PR.sex); const st = $('#prStage'); st.style.aspectRatio = S.sim.W + '/' + S.sim.H; prMarks(); prDraw(); prStats();
}
$('#prChips').innerHTML = ZK.map(z => `<button class="chip" data-z="${z}">${PZONES[z].label}</button>`).join('');
const prToggle = z => { PR.zones.has(z) ? PR.zones.delete(z) : PR.zones.add(z); buzz(12); prMarks(); const b = $(`#prMarks .zp[data-z=${z}]`); b && b.classList.add('pulse'); if (PR.shown > 0) prSetStage(PR.stage || 5); else prStats(); };
$('#prMarks').addEventListener('click', e => { const b = e.target.closest('.zp'); if (b) { e.stopPropagation(); prToggle(b.dataset.z); } });
$('#prChips').onclick = e => { const c = e.target.closest('.chip'); if (c) prToggle(c.dataset.z); };
$('#prAmt').oninput = e => { PR.amt = e.target.value / 100; $('#prAmtL').textContent = e.target.value + '%'; prStats(); fill(e.target); };
$('#prAmt').onchange = () => { if (PR.shown === 0) prSetStage(5); else prSetStage(PR.stage); };
$('#prGo').onclick = () => { const st = $('#prStage'), sc = $('#body'); if (st.getBoundingClientRect().top < 40 || st.getBoundingClientRect().bottom > innerHeight * 0.9) st.scrollIntoView({ behavior: 'smooth', block: 'start' }); if (!PR.zones.size) { toast('Tap at least one area first'); return; } if (PR.cmp) $('#prCmp').click(); if (PR.stage === 5) { prSetStage(0, false); setTimeout(() => prSetStage(5), 250); } else setTimeout(() => prSetStage(5), 350); };
$('#prGo2').onclick = () => $('#prGo').click(); $('#prCmp2').onclick = () => $('#prCmp').click();
$('#prRecov').onclick = e => { const b = e.target.closest('button'); if (b) prSetStage(+b.dataset.v); };
$('#prSex').onclick = async e => { const b = e.target.closest('button'); if (!b || b.dataset.v === PR.sex) return; $$('#prSex button').forEach(x => x.classList.toggle('on', x === b)); PR.sex = b.dataset.v; await prShow(); prSetStage(PR.stage, false); };
$('#prCmp').onclick = e => {
  if (PR.shown === 0) prSetStage(5, false); PR.cmp = !PR.cmp; $('#prCmp').textContent = $('#prCmp2').textContent = PR.cmp ? 'Full view' : 'Compare'; $('#prSplit').classList.toggle('on', PR.cmp); $('#prStage').classList.toggle('cmp', PR.cmp); prMarks();
  if (PR.cmp) { const t0 = performance.now(); const step = now => { const t = Math.min(1, (now - t0) / 1800); PR.sx = 0.5 + Math.sin(t * Math.PI * 2) * 0.32 * (1 - t); $('#prSplit').style.left = PR.sx * 100 + '%'; prDraw(); if (t < 1 && PR.cmp) requestAnimationFrame(step); }; requestAnimationFrame(step); } else prDraw();
};
(() => { const st = $('#prStage'); let drag = false; const mv = e => { const r = st.getBoundingClientRect(); PR.sx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); $('#prSplit').style.left = PR.sx * 100 + '%'; prDraw(); };
  st.addEventListener('pointerdown', e => { if (!PR.cmp || e.target.closest('.zp,button')) return; drag = true; try { st.setPointerCapture(e.pointerId); } catch (_) { } mv(e); });
  st.addEventListener('pointermove', e => drag && mv(e)); st.addEventListener('pointerup', () => drag = false); st.addEventListener('pointercancel', () => drag = false); })();
$('#prSave').onclick = () => { if (!PR.sims[PR.sex]) return; addPlan({ kind: 'lipo', title: 'Liposuction · photoreal', desc: [...PR.zones].map(z => PZONES[z].label).join(', ') + ` · ${PR_STAGE[PR.stage][1]}`, thumb: thumbOf($('#prCanvas')), data: { zones: [...PR.zones], w: L.w, h: L.h } }); };
$('#prQuote').onclick = () => { L.zones = new Set(PR.zones); prefillQuote('lipo'); setTab('plan', 'pQuote'); go('plan'); };

// ================= 360° PHOTOREAL TURNTABLE (v3.2) =================
const TT = new Turntable($('#v3c')); TT.bind($('#v3Stage'));
const V3 = { stage: 0, shown: false, anim: 0, cmp: false };
const V3_STAGE = [[0, 'Before'], [0.3, 'Day 1'], [0.55, 'Week 1'], [0.8, 'Month 1'], [0.95, 'Month 3'], [1, 'Month 6']];
const V3_NOTE = ['Your shape before treatment. Drag the model to see every angle.', 'Day 1. Swelling and a compression garment, so the change is still small.', 'Week 1. Bruising fades and the new contour starts to show.', 'Month 1. Most swelling has gone and clothes fit differently.', 'Month 3. Close to the final result.', 'Month 6. Final result: the skin has settled over the new shape.'];
TT.onAngle = a => { const k = ((Math.round(a / 45) % 8) + 8) % 8; if (k !== V3.k) { V3.k = k; $$('#v3Dial i').forEach((d, i) => d.classList.toggle('on', i === k)); if (TT.drag || TT.target != null) buzz(5); } };
TT.onDrag = () => $('#v3Hint').classList.add('off');
function v3SetBa(v, animate = true) {
  cancelAnimationFrame(V3.anim); const from = TT.ba, t0 = performance.now(), D = animate ? 1100 : 0;
  const step = now => { const t = D ? Math.min(1, (now - t0) / D) : 1, e = ease(t); TT.ba = from + (v - from) * e; TT.draw(); $('#v3Ba').value = Math.round(TT.ba * 100); fill($('#v3Ba')); $('#v3BaL').textContent = Math.round(TT.ba * 100) + '%'; if (t < 1) V3.anim = requestAnimationFrame(step); };
  V3.anim = requestAnimationFrame(step);
}
function v3Stage(i) { V3.stage = i; $$('#v3Recov button').forEach(b => b.classList.toggle('on', +b.dataset.v === i)); $('#v3Note').textContent = V3_NOTE[i]; $('#v3Phase').textContent = V3_STAGE[i][1].toUpperCase(); $('#v3Go').innerHTML = i ? '&#8634; Show before' : '&#10022; Show result'; v3SetBa(V3_STAGE[i][0]); buzz(15); }
async function v3Show() {
  const first = !V3.shown; V3.shown = true;
  try { await TT.load(TT.sex); } catch (e) { toast('Could not load the photoreal model'); return; }
  $('#v3Load').classList.add('done');
  if (first) { setTimeout(() => { TT.spinTo(360); setTimeout(() => { TT.ang = 0; TT.target = null; TT.draw(); }, 4200); }, 500); TT.fetch(TT.sex === 'f' ? 'm' : 'f').catch(() => { }); }
}
$('#v3Recov').onclick = e => { const b = e.target.closest('button'); if (b) v3Stage(+b.dataset.v); };
$('#v3Go').onclick = () => v3Stage(V3.stage ? 0 : 5);
$('#v3Prev').onclick = () => { $('#v3Hint').classList.add('off'); TT.spinBy(-45); buzz(8); };
$('#v3Next').onclick = () => { $('#v3Hint').classList.add('off'); TT.spinBy(45); buzz(8); };
$('#v3Ba').oninput = e => { cancelAnimationFrame(V3.anim); TT.ba = e.target.value / 100; $('#v3BaL').textContent = e.target.value + '%'; TT.draw(); fill(e.target); };
$('#v3Sex').onclick = async e => { const b = e.target.closest('button'); if (!b || b.dataset.v === TT.sex) return; $$('#v3Sex button').forEach(x => x.classList.toggle('on', x === b)); $('#v3Load').classList.remove('done'); await TT.load(b.dataset.v); $('#v3Load').classList.add('done'); };
$('#v3Cmp').onclick = e => {
  V3.cmp = !V3.cmp; e.target.textContent = V3.cmp ? 'Exit compare' : 'Compare split'; $('#v3Split').classList.toggle('on', V3.cmp); $('#v3Stage').classList.toggle('cmp', V3.cmp);
  if (!V3.cmp) { TT.split = null; TT.draw(); return; }
  const t0 = performance.now(); const step = now => { if (!V3.cmp) return; const t = Math.min(1, (now - t0) / 1800); TT.split = 0.5 + Math.sin(t * Math.PI * 2) * 0.3 * (1 - t); $('#v3Split').style.left = TT.split * 100 + '%'; TT.draw(); if (t < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
};
(() => { const st = $('#v3Stage'); let d = false; const mv = e => { const r = st.getBoundingClientRect(); TT.split = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); $('#v3Split').style.left = TT.split * 100 + '%'; TT.draw(); };
  st.addEventListener('pointerdown', e => { if (!V3.cmp || e.target.closest('button')) return; const r = st.getBoundingClientRect(); if (Math.abs(e.clientX - r.left - TT.split * r.width) > 50) return; d = true; TT.drag = false; e.stopImmediatePropagation(); mv(e); }, true);
  st.addEventListener('pointermove', e => { if (d) { e.stopImmediatePropagation(); mv(e); } }, true); st.addEventListener('pointerup', () => d = false, true); })();
function v3Card() {
  if (!TT.cur) return null; const k = ((Math.round(TT.ang / 45) % 8) + 8) % 8, ii = [0, 1, 2, 3, 4, 3, 2, 1][k], mir = k > 4; const v = TT.cur[ii];
  const W = v.b.width, H = v.b.height, top = 90, c = document.createElement('canvas'); c.width = W * 2 + 12; c.height = H + top; const g = c.getContext('2d');
  g.fillStyle = '#0a0a0a'; g.fillRect(0, 0, c.width, c.height);
  [[v.b, 0, 'BEFORE'], [v.a, W + 12, 'AFTER · MONTH 6']].forEach(([im, x, t]) => { g.save(); g.translate(x, top); if (mir) { g.translate(W, 0); g.scale(-1, 1); } g.drawImage(im, 0, 0, W, H); g.restore();
    g.fillStyle = '#f5f3f0'; g.font = '600 26px Manrope, sans-serif'; g.textAlign = 'center'; g.fillText(t, x + W / 2, 58); });
  return watermark(c);
}
$('#v3Share').onclick = () => { const u = v3Card(); if (!u) return; shareImg(u, 'My liposuction preview from Sculpt Studio · Dr Mukami Gathariki, Nairobi. Illustrative simulation.'); buzz(20); };
$('#v3Save').onclick = () => { if (!TT.cur) return; const c = document.createElement('canvas'); const im = TT.cur[0].a; c.width = 300; c.height = Math.round(300 * im.height / im.width); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  addPlan({ kind: 'lipo', title: '360° Liposuction preview', desc: `${TT.sex === 'f' ? 'Woman' : 'Man'} · abdomen, waist, back, hips, thighs and arms`, thumb: c.toDataURL('image/jpeg', 0.78), data: { zones: ['abdomen', 'flanks', 'back', 'thighs', 'arms'], w: L.w, h: L.h } }); };
$('#v3Quote').onclick = () => { L.zones = new Set(['abdomen', 'flanks', 'back', 'thighs', 'arms']); prefillQuote('lipo'); setTab('plan', 'pQuote'); go('plan'); };

// ---- Home hero: living photoreal before -> after loop ----
const HERO = { on: false, i: 0, tm: 0, raf: 0 };
async function heroStart() {
  if (HERO.on) return; HERO.on = true; const cv = $('#heroCv'); const scan = $('#heroScan'); const tag = $('#heroTag');
  const cyc = async () => {
    if (!HERO.on) return; const sx = HERO.i % 2 ? 'm' : 'w'; HERO.i++; let bI, aI; try { [bI, aI] = await Promise.all([loadImg(`v360/${sx}_0_b.jpg`), loadImg(`v360/${sx}_0_a.jpg`)]); } catch (e) { return; } if (!HERO.on) return;
    const sim2 = { W: bI.width, H: bI.height, bC: bI }; const aft = aI;
    cv.width = sim2.W; cv.height = sim2.H; const g = cv.getContext('2d'); g.drawImage(sim2.bC, 0, 0); cv.style.animation = 'none'; void cv.offsetWidth; cv.style.animation = '';
    tag.textContent = 'Before'; tag.classList.remove('after');
    HERO.tm = setTimeout(() => { if (!HERO.on) return; const t0 = performance.now(); scan.classList.add('run');
      const step = now => { const t = Math.min(1, (now - t0) / 1700), e = ease(t); scan.style.height = e * 100 + '%'; g.drawImage(aft, 0, 0); g.save(); g.beginPath(); g.rect(0, e * cv.height, cv.width, cv.height); g.clip(); g.drawImage(sim2.bC, 0, 0); g.restore();
        if (t < 1 && HERO.on) HERO.raf = requestAnimationFrame(step); else { scan.classList.remove('run'); scan.style.height = '0'; tag.textContent = 'After · simulated'; tag.classList.add('after'); HERO.tm = setTimeout(cyc, 2600); } };
      HERO.raf = requestAnimationFrame(step); }, 1800);
  };
  cyc();
}
function heroStop() { HERO.on = false; clearTimeout(HERO.tm); cancelAnimationFrame(HERO.raf); }
$('#heroReal').onclick = () => { setTab('body', 'b360'); go('body'); };
if (current === 'home') heroStart();

window.__dbg = { v3Card, clinicMsg,  PR, prSetStage, L, F, BP, body, applyBody, computeLipo, meas, go, setTab, setFaceSrc, fsim, bsim, gotImage, toggleZone, plan };
