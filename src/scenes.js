// Interactive 3D tissue cross-sections: Botox (muscle/nerve) and Liposuction (fat cells + cannula)
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

function baseScene(host) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x140a10);
  scene.fog = new THREE.Fog(0x140a10, 9, 18);
  const cam = new THREE.PerspectiveCamera(40, 1, 0.05, 50);
  const controls = new OrbitControls(cam, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false;
  controls.minDistance = 2.5; controls.maxDistance = 9; controls.maxPolarAngle = Math.PI * 0.62;
  scene.add(new THREE.HemisphereLight(0xffe8d0, 0x221510, 0.7));
  const key = new THREE.DirectionalLight(0xfff0e0, 2.2); key.position.set(3, 5, 4); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffe0d0, 1.4); rim.position.set(-4, 2, -3); scene.add(rim);
  const fill = new THREE.PointLight(0x88aaff, 6, 12); fill.position.set(-3, 1, 4); scene.add(fill);
  const resize = () => { const r = host.getBoundingClientRect(); if (!r.width) return; renderer.setSize(r.width, r.height, false); cam.aspect = r.width / r.height; cam.updateProjectionMatrix(); };
  // label sprites
  return { renderer, scene, cam, controls, resize };
}

function labelSprite(text, color = '#f5f3f0') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96; const g = c.getContext('2d');
  g.fillStyle = 'rgba(10,8,7,0.75)'; g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 3;
  g.beginPath(); g.roundRect(4, 14, 504, 68, 34); g.fill(); g.stroke();
  g.fillStyle = color; g.font = '600 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 49);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(1.6, 0.3, 1); s.renderOrder = 10; return s;
}

function skinTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d');
  g.fillStyle = '#3a2014'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { const v = Math.random(); g.fillStyle = `rgba(${v < .5 ? '30,15,8' : '110,66,44'},${0.05 + Math.random() * 0.08})`; const r = Math.random() * 2.2; g.beginPath(); g.arc(Math.random() * 512, Math.random() * 512, r, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 1.5); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function bumpTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5000; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '0,0,0' : '255,255,255'},0.12)`; g.beginPath(); g.arc(Math.random() * 256, Math.random() * 256, Math.random() * 1.6, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 3); return t;
}

// Profile-follow front face of the skin slab
function makeSlab(W, D, segX, segZ, mat, sideMat, thick) {
  const top = new THREE.PlaneGeometry(W, D, segX, segZ); top.rotateX(-Math.PI / 2);
  const topMesh = new THREE.Mesh(top, mat);
  const front = new THREE.PlaneGeometry(W, thick, segX, 1);
  const frontMesh = new THREE.Mesh(front, sideMat); frontMesh.position.z = D / 2;
  const g = new THREE.Group(); g.add(topMesh, frontMesh);
  return { g, top, front, topMesh, frontMesh };
}

/* ======================= BOTOX ======================= */
export class BotoxScene {
  constructor(host, ui) {
    this.host = host; this.ui = ui; Object.assign(this, baseScene(host));
    this.cam.position.set(2.6, 2.4, 5.2); this.controls.target.set(0, -0.2, 0);
    const W = 4.4, D = 2.2;
    this.W = W; this.D = D;
    // skin
    const skinMat = new THREE.MeshPhysicalMaterial({ map: skinTexture(), bumpMap: bumpTexture(), bumpScale: 0.6, roughness: 0.52, sheen: 0.6, sheenColor: new THREE.Color(0xffc9a0), clearcoat: 0.25, clearcoatRoughness: 0.5 });
    const epiMat = new THREE.MeshStandardMaterial({ color: 0x3d2316, roughness: 0.7, side: THREE.DoubleSide });
    this.slab = makeSlab(W, D, 220, 40, skinMat, epiMat, 0.1);
    this.scene.add(this.slab.g);
    // dermis
    const derm = new THREE.Mesh(new THREE.BoxGeometry(W, 0.55, D), new THREE.MeshStandardMaterial({ color: 0xc87b6c, roughness: 0.8 }));
    derm.position.y = -0.37; this.scene.add(derm);
    // collagen fibres on the dermis front face
    const fibG = new THREE.Group();
    for (let i = 0; i < 40; i++) {
      const curve = new THREE.CatmullRomCurve3([...Array(6)].map((_, k) => new THREE.Vector3(-W / 2 + k * W / 5, -0.15 - Math.random() * 0.4, D / 2 + 0.01)));
      fibG.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.006, 4), new THREE.MeshBasicMaterial({ color: 0xf3c8b8, transparent: true, opacity: 0.5 })));
    }
    this.scene.add(fibG);
    // fat layer
    const fat = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshPhysicalMaterial({ color: 0xf0c45a, roughness: 0.35, clearcoat: 0.6, emissive: 0x3a2400 }), 160);
    const m = new THREE.Matrix4(); let n = 0;
    for (let i = 0; i < 160; i++) { const r = 0.09 + Math.random() * 0.05; m.compose(new THREE.Vector3((Math.random() - 0.5) * W * 0.98, -0.75 - Math.random() * 0.2, (Math.random() - 0.5) * D * 0.98), new THREE.Quaternion(), new THREE.Vector3(r, r * 0.85, r)); fat.setMatrixAt(n++, m); }
    this.scene.add(fat);
    // muscle fibres (frontalis-like)
    this.muscle = new THREE.Group(); this.muscle.position.y = -1.18;
    const musMat = new THREE.MeshPhysicalMaterial({ color: 0xa3302b, roughness: 0.45, clearcoat: 0.4, emissive: 0x200000 });
    this.musMat = musMat;
    for (let z = 0; z < 9; z++) for (let y = 0; y < 2; y++) {
      const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, W * 0.86, 6, 14), musMat);
      f.rotation.z = Math.PI / 2; f.position.set((Math.random() - 0.5) * 0.1, y * -0.16, -D / 2 + 0.14 + z * (D - 0.28) / 8); this.muscle.add(f);
    }
    this.scene.add(this.muscle);
    // nerve
    const nc = new THREE.CatmullRomCurve3([new THREE.Vector3(-2.6, -1.9, 0.6), new THREE.Vector3(-1.6, -1.6, 0.5), new THREE.Vector3(-0.6, -1.45, 0.4), new THREE.Vector3(0.1, -1.32, 0.3)]);
    this.nerveCurve = nc;
    this.scene.add(new THREE.Mesh(new THREE.TubeGeometry(nc, 60, 0.035, 8), new THREE.MeshStandardMaterial({ color: 0xffe08a, emissive: 0x6a5000, roughness: 0.4 })));
    this.junction = new THREE.Mesh(new THREE.SphereGeometry(0.09, 20, 16), new THREE.MeshStandardMaterial({ color: 0xffe08a, emissive: 0xffaa00, emissiveIntensity: 0.6 }));
    this.junction.position.copy(nc.getPoint(1)); this.scene.add(this.junction);
    this.pulses = [...Array(4)].map((_, i) => { const s = new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 10), new THREE.MeshBasicMaterial({ color: 0xfff2b0 })); s.userData.t = i / 4; this.scene.add(s); return s; });
    // syringe
    this.syr = new THREE.Group();
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.1, 24, 1, true), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transmission: 0.9, roughness: 0.05, thickness: 0.1, transparent: true, opacity: 0.5, side: THREE.DoubleSide }));
    barrel.position.y = 0.95;
    this.fluid = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.8, 20), new THREE.MeshStandardMaterial({ color: 0x7fd3ff, emissive: 0x1b6fa0, transparent: true, opacity: 0.85 }));
    this.fluid.position.y = 0.82;
    const needle = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1.1, 8), new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 1, roughness: 0.15 }));
    needle.position.y = -0.15;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.12, 16), new THREE.MeshStandardMaterial({ color: 0xe8e8e8, metalness: 0.6, roughness: 0.3 })); hub.position.y = 0.4;
    this.plunger = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 8), new THREE.MeshStandardMaterial({ color: 0xeeeeee })); this.plunger.position.y = 1.7;
    this.syr.add(barrel, this.fluid, needle, hub, this.plunger);
    this.syr.rotation.z = 0.35; this.syrHome = new THREE.Vector3(0.9, 3.6, 0.2); this.syr.position.copy(this.syrHome);
    this.scene.add(this.syr);
    // toxin particles
    const N = 500; const pg = new THREE.BufferGeometry(); this.pPos = new Float32Array(N * 3); this.pVel = new Float32Array(N * 3);
    pg.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    this.particles = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0x8fe0ff, size: 0.05, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.scene.add(this.particles);
    // labels
    const L = [['Skin', -1.6, 0.35], ['Dermis', -1.6, -0.3], ['Fat', -1.6, -0.82], ['Muscle', 1.5, -1.2], ['Nerve', -2.1, -1.95]];
    for (const [t, x, y] of L) { const s = labelSprite(t); s.position.set(x, y, D / 2 + 0.25); s.scale.set(1.1, 0.2, 1); this.scene.add(s); }
    // state
    this.eff = 0; this.effTarget = 0; this.frown = 0; this.frownHeld = false; this.injectT = -1; this.units = 20; this.t = 0;
    this.running = false; this._loop = this._loop.bind(this);
  }
  setUnits(u) { this.units = u; if (this.injected) this.effTarget = Math.min(1, u / 22); }
  inject() { if (this.injectT >= 0) return; this.injectT = 0; this.ui.step('Injecting into the muscle…'); }
  reset() { this.eff = 0; this.effTarget = 0; this.injected = false; this.injectT = -1; this.syr.position.copy(this.syrHome); this.fluid.scale.y = 1; this.fluid.position.y = 0.82; this.plunger.position.y = 1.7; this.particles.material.opacity = 0; this.ui.step('Hold "Frown" to see the muscle fold the skin'); }
  start() { this.resize(); if (!this.running) { this.running = true; requestAnimationFrame(this._loop); } }
  stop() { this.running = false; }
  wrinkle(x) { // groove profile
    let y = 0; for (let i = -3; i <= 3; i++) { const xi = i * 0.55; y -= Math.exp(-((x - xi) ** 2) / 0.0045); y += 0.35 * Math.exp(-((x - xi - 0.27) ** 2) / 0.03); }
    return y;
  }
  _loop() {
    if (!this.running) return; requestAnimationFrame(this._loop);
    const dt = 1 / 60; this.t += dt;
    // muscle drive: natural expressions + held frown
    const natural = 0.35 + 0.25 * Math.sin(this.t * 1.3);
    const drive = this.frownHeld ? 1 : natural;
    this.eff += (this.effTarget - this.eff) * 0.015;
    const act = drive * (1 - 0.92 * this.eff);
    this.frown += (act - this.frown) * 0.12;
    // muscles contract (shorten & thicken)
    this.muscle.children.forEach((f, i) => { f.scale.set(1 + 0.25 * this.frown, 1 - 0.1 * this.frown, 1 + 0.25 * this.frown); });
    this.musMat.emissive.setRGB(0.12 + 0.35 * this.frown, 0, 0);
    // skin wrinkles
    const amp = 0.02 + 0.13 * this.frown;
    const tp = this.slab.top.attributes.position, fp = this.slab.front.attributes.position;
    for (let i = 0; i < tp.count; i++) { const x = tp.getX(i) * (1 + 0.06 * this.frown); tp.setY(i, this.wrinkle(x) * amp); }
    tp.needsUpdate = true; this.slab.top.computeVertexNormals();
    for (let i = 0; i < fp.count; i++) { const x = fp.getX(i); const top = i <= 220; fp.setY(i, top ? this.wrinkle(x * (1 + 0.06 * this.frown)) * amp : -0.1); }
    fp.needsUpdate = true;
    // nerve pulses
    const blocked = this.eff;
    this.pulses.forEach(p => { p.userData.t = (p.userData.t + dt * 0.5) % 1; p.position.copy(this.nerveCurve.getPoint(p.userData.t)); p.material.color.setRGB(1, 0.95 - blocked * 0.6 * p.userData.t, 0.7 - 0.6 * blocked * p.userData.t); p.scale.setScalar(p.userData.t > 0.85 ? 1 - blocked * 0.9 : 1); });
    this.junction.material.emissive.setRGB(1 - blocked * 0.2, 0.67 * (1 - blocked), blocked * 0.2);
    // injection animation
    if (this.injectT >= 0) {
      this.injectT += dt; const T = this.injectT;
      const tip = new THREE.Vector3(0.1, -1.2, 0.2);
      const dir = new THREE.Vector3(-Math.sin(0.35), Math.cos(0.35), 0).normalize();
      const entry = tip.clone().add(dir.clone().multiplyScalar(0.7 + 0.0));
      if (T < 1.2) this.syr.position.lerpVectors(this.syrHome, entry.clone().add(dir.clone().multiplyScalar(0.8)), ease(T / 1.2));
      else if (T < 2.0) this.syr.position.lerpVectors(entry.clone().add(dir.clone().multiplyScalar(0.8)), entry, ease((T - 1.2) / 0.8));
      else if (T < 3.4) { const k = (T - 2.0) / 1.4; this.fluid.scale.y = 1 - 0.85 * k; this.fluid.position.y = 0.42 + 0.4 * (1 - 0.85 * k); this.plunger.position.y = 1.7 - 0.7 * k; if (!this.emitted) { this.emit(this.syr.localToWorld(new THREE.Vector3(0, -0.7, 0))); this.emitted = true; } if (T > 2.4) this.ui.step('Botox spreads through the muscle and blocks the nerve signal'); }
      else if (T < 4.6) this.syr.position.lerpVectors(entry, this.syrHome, ease((T - 3.4) / 1.2));
      else { this.injectT = -1; this.emitted = false; this.injected = true; this.effTarget = Math.min(1, this.units / 22); this.ui.step(this.units >= 15 ? 'Muscle relaxed → skin smooths. Hold "Frown" again to test' : 'Low dose: partial relaxation — natural movement kept'); }
    }
    // particles diffuse
    if (this.particles.material.opacity > 0) {
      const P = this.pPos, V = this.pVel;
      for (let i = 0; i < P.length; i += 3) { P[i] += V[i]; P[i + 1] += V[i + 1]; P[i + 2] += V[i + 2]; V[i] *= 0.985; V[i + 1] *= 0.94; V[i + 2] *= 0.985; if (P[i + 1] > -1.0) V[i + 1] -= 0.001; }
      this.particles.geometry.attributes.position.needsUpdate = true;
      if (this.injected) this.particles.material.opacity = Math.max(0.25, this.particles.material.opacity - 0.002);
    }
    this.ui.act(Math.round(this.frown / Math.max(drive, 0.01) * 100));
    this.controls.update(); this.renderer.render(this.scene, this.cam);
  }
  emit(at) {
    const P = this.pPos, V = this.pVel;
    for (let i = 0; i < P.length; i += 3) { P[i] = at.x; P[i + 1] = -1.2; P[i + 2] = at.z; const a = Math.random() * 6.28, s = 0.004 + Math.random() * 0.03 * Math.min(1.4, this.units / 18); V[i] = Math.cos(a) * s; V[i + 1] = (Math.random() - 0.5) * 0.01; V[i + 2] = Math.sin(a) * s * 0.6; }
    this.particles.material.opacity = 0.95;
  }
}
const ease = t => { t = Math.max(0, Math.min(1, t)); return t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2; };

/* ======================= LIPO ======================= */
export class LipoScene {
  constructor(host, ui) {
    this.host = host; this.ui = ui; Object.assign(this, baseScene(host));
    this.cam.position.set(3.4, 3.0, 5.4); this.controls.target.set(0, -0.6, 0);
    const W = 4.4, D = 2.4; this.W = W; this.D = D;
    this.GX = 44; this.GZ = 24;
    const skinMat = new THREE.MeshPhysicalMaterial({ map: skinTexture(), bumpMap: bumpTexture(), bumpScale: 0.5, roughness: 0.5, sheen: 0.6, sheenColor: new THREE.Color(0xffc9a0), clearcoat: 0.25, side: THREE.DoubleSide, transparent: true, opacity: 0.93 });
    const epiMat = new THREE.MeshStandardMaterial({ color: 0x3d2316, roughness: 0.7, side: THREE.DoubleSide });
    this.slab = makeSlab(W, D, this.GX * 2, this.GZ * 2, skinMat, epiMat, 0.08);
    this.scene.add(this.slab.g);
    // muscle base
    const musTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#8f2723'; g.fillRect(0, 0, 256, 64); for (let i = 0; i < 64; i += 3) { g.fillStyle = `rgba(255,150,140,${0.05 + Math.random() * 0.1})`; g.fillRect(0, i, 256, 1); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const mus = new THREE.Mesh(new THREE.BoxGeometry(W, 0.35, D), new THREE.MeshPhysicalMaterial({ map: musTex, roughness: 0.4, clearcoat: 0.5 }));
    mus.position.y = -1.42; this.scene.add(mus);
    const fascia = new THREE.Mesh(new THREE.BoxGeometry(W, 0.03, D), new THREE.MeshStandardMaterial({ color: 0xe8d6c8, transparent: true, opacity: 0.6 })); fascia.position.y = -1.23; this.scene.add(fascia);
    // fat cells
    this.N = 900;
    this.cellMat = new THREE.MeshPhysicalMaterial({ color: 0xf2c552, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2, emissive: 0x302000 });
    this.cells = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), this.cellMat, this.N);
    this.cells.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cellData = [];
    for (let i = 0; i < this.N; i++) this.cellData.push({ p: new THREE.Vector3((Math.random() - 0.5) * W * 0.96, -1.18 + Math.random() * 1.08, (Math.random() - 0.5) * D * 0.96), r: 0.085 + Math.random() * 0.05, s: 1, alive: true, suck: 0 });
    this.scene.add(this.cells);
    this._writeCells();
    // cannula
    this.can = new THREE.Group();
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 3.2, 16), new THREE.MeshStandardMaterial({ color: 0xd8d8d8, metalness: 1, roughness: 0.18 }));
    tube.rotation.z = Math.PI / 2; tube.position.x = 1.6;
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.9, 20), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, metalness: 0.5, roughness: 0.35 }));
    handle.rotation.z = Math.PI / 2; handle.position.x = 3.6;
    this.tipGlow = new THREE.PointLight(0xffd080, 0, 1.5); this.tipGlow.position.x = 0.05;
    const tipBall = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.1 }));
    this.can.add(tube, handle, this.tipGlow, tipBall);
    this.canY = -0.6; this.can.position.set(0.6, this.canY, 0); this.can.rotation.y = 0.15;
    this.scene.add(this.can);
    // tumescent droplets
    this.tumes = 0;
    // labels
    for (const [t, x, y] of [['Skin', -2.9, 0.1], ['Fat layer', -2.9, -0.6], ['Muscle', -2.9, -1.42]]) { const s = labelSprite(t); s.position.set(x, y, D / 2 + 0.1); s.scale.set(1.1, 0.2, 1); this.scene.add(s); }
    // interaction
    this.mode = 'sculpt'; this.power = true; this.removed = 0; this.tip = new THREE.Vector3(0.6, this.canY, 0); this.tipTarget = this.tip.clone();
    this.ray = new THREE.Raycaster(); this.plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -this.canY);
    this.setMode('sculpt');
    const el = this.renderer.domElement; let down = false;
    const pick = e => { const r = el.getBoundingClientRect(); const v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); this.ray.setFromCamera(v, this.cam); const hit = new THREE.Vector3(); if (this.ray.ray.intersectPlane(this.plane, hit)) { hit.x = Math.max(-W / 2 + 0.1, Math.min(W / 2 - 0.1, hit.x)); hit.z = Math.max(-D / 2 + 0.1, Math.min(D / 2 - 0.1, hit.z)); this.tipTarget.copy(hit); } };
    el.addEventListener('pointerdown', e => { if (this.mode !== 'sculpt') return; down = true; pick(e); });
    el.addEventListener('pointermove', e => { if (this.mode !== 'sculpt' || !down) return; pick(e); });
    window.addEventListener('pointerup', () => down = false);
    this.heights = new Float32Array((this.GX + 1) * (this.GZ + 1)).fill(0.0);
    this.t = 0; this.running = false; this._loop = this._loop.bind(this);
    this._updateSkin(true);
  }
  setMode(m) { this.mode = m; this.controls.enableRotate = m === 'orbit'; this.controls.touches = { ONE: m === 'orbit' ? THREE.TOUCH.ROTATE : -1, TWO: THREE.TOUCH.DOLLY_ROTATE }; this.controls.mouseButtons = { LEFT: m === 'orbit' ? THREE.MOUSE.ROTATE : -1, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE }; if (m === 'sculpt') this.controls.enableRotate = true; }
  tumescent() { this.tumes = 1; this.ui.step('Tumescent fluid numbs the area and swells the fat cells'); }
  reset() { this.cellData.forEach(c => { c.alive = true; c.s = 1; c.suck = 0; }); this.removed = 0; this.tumes = 0; this._writeCells(); this.ui.ml(0); this.ui.step('Step 1 · Drag your finger across the fat layer to sculpt'); }
  start() { this.resize(); if (!this.running) { this.running = true; requestAnimationFrame(this._loop); } }
  stop() { this.running = false; }
  _writeCells() {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (let i = 0; i < this.N; i++) { const c = this.cellData[i]; const sc = c.alive ? c.r * c.s * (1 + 0.15 * this.tumes) : 0.0001; s.set(sc, sc * 0.86, sc); m.compose(c.p, q, s); this.cells.setMatrixAt(i, m); }
    this.cells.instanceMatrix.needsUpdate = true;
  }
  _updateSkin(force) {
    // density field from alive cells → skin height
    const GX = this.GX, GZ = this.GZ, W = this.W, D = this.D, H = this.heights;
    const dens = new Float32Array((GX + 1) * (GZ + 1));
    for (const c of this.cellData) { if (!c.alive) continue; const gx = Math.round((c.p.x / W + 0.5) * GX), gz = Math.round((c.p.z / D + 0.5) * GZ); for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) { const x = gx + dx, z = gz + dz; if (x < 0 || z < 0 || x > GX || z > GZ) continue; dens[z * (GX + 1) + x] += Math.exp(-(dx * dx + dz * dz) / 3) * (c.p.y + 1.2); } }
    const base = 2.6; // expected density sum per grid cell when full
    for (let i = 0; i < H.length; i++) { const target = Math.min(0.12, -0.82 + 0.9 * Math.min(1.05, dens[i] / base)); H[i] = force ? target : H[i] + (target - H[i]) * 0.08; }
    const tp = this.slab.top.attributes.position; const sx = this.GX * 2, sz = this.GZ * 2;
    const hAt = (x, z) => { const fx = (x / W + 0.5) * GX, fz = (z / D + 0.5) * GZ; const x0 = Math.min(GX - 1, Math.floor(fx)), z0 = Math.min(GZ - 1, Math.floor(fz)); const tx = fx - x0, tz = fz - z0; const g = (a, b) => H[b * (GX + 1) + a]; return (g(x0, z0) * (1 - tx) + g(x0 + 1, z0) * tx) * (1 - tz) + (g(x0, z0 + 1) * (1 - tx) + g(x0 + 1, z0 + 1) * tx) * tz; };
    for (let i = 0; i < tp.count; i++) tp.setY(i, hAt(tp.getX(i), tp.getZ(i)) + (this.tumes ? 0.03 : 0));
    tp.needsUpdate = true; this.slab.top.computeVertexNormals();
    const fp = this.slab.front.attributes.position;
    for (let i = 0; i < fp.count; i++) { const x = fp.getX(i); fp.setY(i, i <= sx ? hAt(x, D / 2 - 0.01) : hAt(x, D / 2 - 0.01) - 0.08); }
    fp.needsUpdate = true;
  }
  _loop() {
    if (!this.running) return; requestAnimationFrame(this._loop);
    this.t += 1 / 60;
    this.tip.lerp(this.tipTarget, 0.15);
    // cannula oscillates in/out along its axis
    const osc = this.power ? Math.sin(this.t * 9) * 0.22 : 0;
    const dir = new THREE.Vector3(Math.cos(this.can.rotation.y), 0, -Math.sin(this.can.rotation.y));
    this.can.position.copy(this.tip).addScaledVector(dir, osc);
    const tipW = this.can.position.clone();
    this.tipGlow.intensity = this.power ? 2.5 + Math.sin(this.t * 20) : 0;
    let changed = false;
    if (this.power) {
      for (const c of this.cellData) {
        if (!c.alive) continue;
        const d = c.p.distanceTo(tipW);
        if (d < 0.32) { c.suck += 0.08; c.p.lerp(tipW, 0.12); c.s = Math.max(0, 1 - c.suck); changed = true; if (c.s <= 0.05) { c.alive = false; this.removed += 5.5; } }
      }
    }
    if (this.tumes > 0) { this.cellMat.color.lerp(new THREE.Color(0xf6d58a), 0.05); }
    if (changed) { this._writeCells(); this.ui.ml(Math.round(this.removed)); }
    if (this.t % 0.1 < 0.017 || changed) this._updateSkin(false);
    this.controls.update(); this.renderer.render(this.scene, this.cam);
  }
}
