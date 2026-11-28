// Realistic 3D human — MakeHuman CC0 base mesh, African skin textures, real hair / brows / lashes / eyes,
// relaxed pose (skeletal LBS baked offline), regional fat morphs for liposuction, tappable treatment zones.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export const ZONES = {
  abdomen: { u: 'fA', h: 'hA', L: 1.6, label: 'Abdomen', i: 0, tip: 'Upper & lower tummy fat' },
  flanks: { u: 'fF', h: 'hF', L: 1.0, label: 'Love handles', i: 1, tip: 'Waist & flanks' },
  back: { u: 'fB', h: 'hB', L: 0.9, label: 'Back & hips', i: 2, tip: 'Bra roll, lower back, hips' },
  thighs: { u: 'fT', h: 'hT', L: 1.3, label: 'Thighs', i: 3, tip: 'Inner & outer thighs' },
  arms: { u: 'fR', h: 'hR', L: 0.6, label: 'Arms', i: 4, tip: 'Upper arms (bingo wings)' },
  chin: { u: 'fC', h: 'hC', L: 0.15, label: 'Double chin', i: 5, tip: 'Under the chin & jawline' },
};
const ZK = Object.keys(ZONES);
export function fatFromBMI(bmi) { return Math.max(-1, Math.min(1.7, (bmi - 22) / 10)); }

const CLOTH_GLSL = `
float clothMask(vec3 r, float arm, out float trim){
  trim = 0.0;
  if(arm>0.5) return 0.0;
  float x=r.x, Y=r.y, z=r.z, ax=abs(x);
  float front = smoothstep(-0.01,0.02,z);
  float top = uFem>0.5 ? mix(0.562,0.552,front) : mix(0.562,0.54,front);
  float leg = uFem>0.5 ? mix(0.452+0.30*max(ax-0.03,0.0), 0.47+1.05*max(ax-0.03,0.0), front) : mix(0.44+0.2*max(ax-0.03,0.0), 0.45+0.5*max(ax-0.03,0.0), front);
  float aa = fwidth(Y)*1.2+0.0004;
  float c = (1.0-smoothstep(top-aa,top+aa,Y)) * smoothstep(leg-aa,leg+aa,Y);
  trim = c * smoothstep(top-0.012-aa, top-0.012+aa, Y);
  if(uFem>0.5){
    vec3 A = x>0.0 ? uApL : uApR;
    float dc = length(vec3(x-A.x,(Y-A.y)*uH*1.05,max(0.0,A.z-z)*0.55));
    float cup = (1.0-smoothstep(0.084-0.002,0.084+0.002,dc))*step(-0.02,z)*smoothstep(0.66,0.666,Y);
    float band = smoothstep(0.664,0.668,Y)*(1.0-smoothstep(0.698,0.702,Y));
    float strap = (1.0-smoothstep(0.006,0.009,abs(ax-abs(A.x)+0.004)))*smoothstep(0.74,0.745,Y)*(1.0-smoothstep(0.83,0.835,Y))*step(z,A.z);
    float b = max(cup,max(band,strap));
    trim = max(trim, band*(1.0-smoothstep(0.672-aa,0.672+aa,Y)));
    c=max(c,b);
  }
  return c;
}`;

function loadBin(url) {
  return new Promise((res, rej) => { const x = new XMLHttpRequest(); x.open('GET', url); x.responseType = 'arraybuffer'; x.onload = () => (x.status === 200 || x.status === 0) && x.response ? res(x.response) : rej(new Error('load ' + url)); x.onerror = () => rej(new Error('load ' + url)); x.send(); });
}
const texLoader = new THREE.TextureLoader();
function tex(url, srgb = true) { const t = texLoader.load(url); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }

export class BodyView {
  constructor() {
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.0; r.outputColorSpace = THREE.SRGBColorSpace;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.canvas = r.domElement; this.canvas.className = 'gl';
    const scene = this.scene = new THREE.Scene();
    scene.background = new THREE.Color(0x140a10);
    const pm = new THREE.PMREMGenerator(r); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.42;
    this.cam = new THREE.PerspectiveCamera(28, 1, 0.05, 40);
    scene.add(new THREE.HemisphereLight(0xfff4ec, 0x141010, 0.35));
    const key = new THREE.DirectionalLight(0xfff3e8, 2.4); key.position.set(1.4, 3.4, 2.8); key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -1.0, right: 1.0, top: 2.1, bottom: -0.1, near: 0.5, far: 8 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
    scene.add(key);
    const rimL = new THREE.SpotLight(0xfff0e0, 26, 9, 0.55, 0.7); rimL.position.set(-2.0, 2.6, -2.0); rimL.target.position.set(0, 1, 0); scene.add(rimL, rimL.target);
    const rimR = new THREE.SpotLight(0xe8eeff, 16, 9, 0.55, 0.7); rimR.position.set(2.2, 1.8, -1.8); rimR.target.position.set(0, 1, 0); scene.add(rimR, rimR.target);
    const fill = new THREE.PointLight(0xffe6d6, 1.6, 8); fill.position.set(-2.2, 1.3, 2.4); scene.add(fill);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(5, 64), new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.9, metalness: 0.0, envMapIntensity: 0.2 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    this.rings = [];
    for (const [rad, op] of [[0.5, 0.7], [0.66, 0.35], [0.9, 0.18]]) { const m = new THREE.Mesh(new THREE.RingGeometry(rad, rad + 0.006, 128), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: op, side: THREE.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.y = 0.002; scene.add(m); this.rings.push(m); }
    const back = new THREE.Mesh(new THREE.SphereGeometry(12, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: {}, vertexShader: 'varying vec3 vP;void main(){vP=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 vP;void main(){float h=normalize(vP).y;vec3 c=mix(vec3(0.03),vec3(0.105,0.1,0.098),smoothstep(-0.1,0.45,h));c+=vec3(0.06)*exp(-pow(h-0.12,2.)*14.);gl_FragColor=vec4(c,1.);}' }));
    scene.add(back);
    this.scan = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.6, 64), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.scan.rotation.x = -Math.PI / 2; scene.add(this.scan);

    const zero = () => ({ value: 0 });
    this.u = { uSex: zero(), fG: zero(), uScan: zero(), uScanOn: zero(), uSwell: zero() };
    for (const z of ZK) { this.u[ZONES[z].u] = zero(); this.u[ZONES[z].h] = zero(); }
    this.heightCm = 165;
    this.yaw = 0.35; this.pitch = 0.05; this.dist = 4.6; this.tYaw = 0.35; this.tPitch = 0.05; this.tDist = 4.6;
    this.target = new THREE.Vector3(0, 0.86, 0); this.tTarget = this.target.clone();
    this.autoRotate = true; this.lastInteract = 0; this.running = false; this.host = null; this.ready = false;
    this.markers = null; this.onTapZone = null; this.showMarkers = false;
    this._bindInput(); this._loop = this._loop.bind(this);
    this.loaded = this._load();
  }
  async _load() {
    const [buf, zb] = await Promise.all([loadBin('body2.bin'), loadBin('zones2.bin')]);
    const dv = new DataView(buf); const hl = dv.getUint32(0, true); const hdr = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl)));
    const base = 4 + hl; const C = { float32: Float32Array, uint32: Uint32Array, uint16: Uint16Array, int32: Int32Array };
    const G = k => { const [t, o, n] = hdr.arrays[k]; return new C[t](buf, base + o, n); };
    const N = this.N = hdr.N;
    this.S = [{ base: G('baseF'), fat: G('fatF'), thin: G('thinF'), rest: G('restF'), H: 1.67 }, { base: G('baseM'), fat: G('fatM'), thin: G('thinM'), rest: G('restM'), H: 1.815 }];
    this.zones = new Uint8Array(zb, 0, N * 6); this.flags = new Uint8Array(zb, N * 6, N);
    this.P = new Float32Array(N * 3); this.Nrm = new Float32Array(N * 3); this.otri = G('otri');
    const bsrc = this.bsrc = G('bsrc'); const nr = bsrc.length;
    const isBody = this.isBody = new Uint8Array(N); for (let j = 0; j < nr; j++) isBody[bsrc[j]] = 1;
    this.bodyIdx = []; for (let i = 0; i < N; i++) if (isBody[i]) this.bodyIdx.push(i);
    // render geometry
    const g = this.geo = new THREE.BufferGeometry();
    this.rpos = new Float32Array(nr * 3); this.rnrm = new Float32Array(nr * 3); this.rhl = new Float32Array(nr); this.rrest = new Float32Array(nr * 3);
    const rarm = new Float32Array(nr); for (let j = 0; j < nr; j++) rarm[j] = this.flags[bsrc[j]] & 16 ? 1 : 0;
    g.setAttribute('position', new THREE.BufferAttribute(this.rpos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.rnrm, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(G('buv'), 2)); g.setAttribute('aHL', new THREE.BufferAttribute(this.rhl, 1));
    g.setAttribute('aRest', new THREE.BufferAttribute(this.rrest, 3)); g.setAttribute('aArm', new THREE.BufferAttribute(rarm, 1));
    g.setIndex(new THREE.BufferAttribute(G('btri'), 1));
    // proxies
    this.px = {};
    for (const k in hdr.proxies) {
      const p = { ri: G(k + '_ri'), rw: G(k + '_rw'), ro: G(k + '_ro'), src: G(k + '_src'), sc: hdr.proxies[k].sc, n: hdr.proxies[k].n };
      p.pos = new Float32Array(p.n * 3); p.rp = new Float32Array(p.src.length * 3);
      const pg = p.geo = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(p.rp, 3)); pg.setAttribute('uv', new THREE.BufferAttribute(G(k + '_uv'), 2)); pg.setIndex(new THREE.BufferAttribute(G(k + '_tri'), 1));
      this.px[k] = p;
    }
    // cloth apex per sex
    for (const s of this.S) {
      const R = s.rest; let best = [-1, -1]; s.ap = [[0.07, 0.72, 0.1], [-0.07, 0.72, 0.1]];
      for (const i of this.bodyIdx) { const x = R[i * 3], Y = R[i * 3 + 1] / s.H, z = R[i * 3 + 2]; if (!(this.flags[i] & 16) && Y > 0.68 && Y < 0.77 && Math.abs(x) < 0.14) { const sd = x > 0 ? 0 : 1; if (z > best[sd]) { best[sd] = z; s.ap[sd] = [x, Y, z]; } } }
    }
    // zone anchors (vertex nearest the weighted centroid, per side)
    this.anchors = [];
    for (let k = 0; k < 6; k++) {
      const sides = k === 0 || k === 5 ? [0] : k === 2 ? [2] : [1, -1];
      for (const sd of sides) {
        const R = this.S[0].rest; let cx = 0, cy = 0, cz = 0, ws = 0;
        for (const i of this.bodyIdx) { const m = this.zones[i * 6 + k] / 255; if (m < 0.6) continue; const x = R[i * 3]; if (sd === 1 && x <= 0 || sd === -1 && x >= 0) continue; const z = R[i * 3 + 2]; if (sd === 2 && z > 0) continue; if (sd === 0 && z < 0) continue; cx += x * m; cy += R[i * 3 + 1] * m; cz += z * m; ws += m; }
        if (!ws) continue; cx /= ws; cy /= ws; cz /= ws;
        let bi = -1, bd = 1e9; for (const i of this.bodyIdx) { const m = this.zones[i * 6 + k] / 255; if (m < 0.5) continue; const dx = R[i * 3] - cx, dy = R[i * 3 + 1] - cy, dz = R[i * 3 + 2] - cz; const s = sd === 2 ? -1 : sd === 0 ? 1 : 0; const d = dx * dx + dy * dy * 0.6 + dz * dz - (s ? s * R[i * 3 + 2] * 0.02 : Math.abs(R[i * 3]) * 0.02); if (d < bd) { bd = d; bi = i; } }
        this.anchors.push({ zone: ZK[k], i: bi, side: sd });
      }
    }
    // materials
    this.skinMap = [tex('tex_skin_f.jpg'), tex('tex_skin_m.jpg')];
    this.clothU = { uApL: { value: new THREE.Vector3() }, uApR: { value: new THREE.Vector3() }, uFem: { value: 1 }, uH: { value: 1.67 }, uTime: { value: 0 }, uScan: this.u.uScan, uScanOn: this.u.uScanOn };
    const skin = this.skinMat = new THREE.MeshPhysicalMaterial({ map: this.skinMap[0], color: new THREE.Color(0.66, 0.6, 0.58), roughness: 0.52, sheen: 0.45, sheenRoughness: 0.5, sheenColor: new THREE.Color(0x4a2a1c), clearcoat: 0.08, clearcoatRoughness: 0.6, specularIntensity: 0.55, bumpMap: this.skinMap[0], bumpScale: 0.6 });
    skin.extensions = { derivatives: true };
    skin.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.clothU); this.skinShader = sh;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHL; attribute vec3 aRest; attribute float aArm; varying float vHL; varying vec3 vR; varying float vArm; varying vec3 vWP;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvHL=aHL; vR=aRest; vArm=aArm; vWP=(modelMatrix*vec4(transformed,1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uTime,uScan,uScanOn,uFem,uH; uniform vec3 uApL,uApR; varying float vHL; varying vec3 vR; varying float vArm; varying vec3 vWP;\n' + CLOTH_GLSL)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float trim; float cl = clothMask(vR, vArm, trim);
          vec3 fabric = vec3(0.012,0.012,0.013) * (0.85 + 0.15*sin(vWP.y*900.0)*sin(vWP.x*900.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(fabric, vec3(0.75), trim), cl);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, 0.62, cl);`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float pulse = 0.6+0.4*sin(uTime*2.6);
          vec3 vd = normalize(cameraPosition - vWP);
          float fr = pow(1.0 - abs(dot(normalize(vNormal), normalize((viewMatrix*vec4(vd,0.0)).xyz))), 2.0);
          totalEmissiveRadiance += vec3(1.0,0.93,0.88)*vHL*(0.035 + 0.05*pulse + fr*0.10);
          float sc = exp(-pow((vWP.y-uScan)*140.0,2.0))*uScanOn;
          totalEmissiveRadiance += vec3(1.0)*sc*1.1;`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          reflectedLight.indirectDiffuse += diffuseColor.rgb*vec3(0.42,0.12,0.06)*0.28*(1.0-cl);`);
    };
    this.mesh = new THREE.Mesh(g, skin); this.mesh.castShadow = true; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    const hairMat = (url, col) => new THREE.MeshStandardMaterial({ map: tex(url), color: col, roughness: 0.75, metalness: 0, alphaTest: 0.32, side: THREE.DoubleSide, transparent: false });
    const pxMesh = (k, m, order) => { const me = new THREE.Mesh(this.px[k].geo, m); me.frustumCulled = false; me.renderOrder = order; me.castShadow = k.startsWith('hair'); this.scene.add(me); this.px[k].mesh = me; return me; };
    pxMesh('hairF', hairMat('tex_hair_f.png', 0x2a2522), 2);
    pxMesh('hairM', hairMat('tex_hair_m.png', 0x1a1715), 2);
    pxMesh('brow', new THREE.MeshStandardMaterial({ map: tex('tex_brow.png'), color: 0x221c18, transparent: true, depthWrite: false, roughness: 0.9, alphaTest: 0.05 }), 3);
    pxMesh('lash', new THREE.MeshStandardMaterial({ map: tex('tex_lash.png'), color: 0x0d0b0a, transparent: true, depthWrite: false, roughness: 0.9, side: THREE.DoubleSide, alphaTest: 0.05 }), 3);
    pxMesh('eyes', new THREE.MeshPhysicalMaterial({ map: tex('tex_eye.png'), roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, alphaTest: 0.5, emissive: 0x100c0a, color: 0xe2dad2 }), 1);
    this._sex = -1; this.ready = true; this.dirty = true;
  }
  attach(host) { if (this.host !== host) { this.host = host; host.appendChild(this.canvas); if (this.markers) host.appendChild(this.markers); } this.resize(); this.start(); }
  start() { if (!this.running) { this.running = true; requestAnimationFrame(this._loop); } }
  stop() { this.running = false; }
  resize() { if (!this.host) return; const r = this.host.getBoundingClientRect(); if (!r.width) return; this.renderer.setSize(r.width, r.height, false); this.cam.aspect = r.width / r.height; this.cam.updateProjectionMatrix(); }
  setFat(o) { for (const k in o) if (this.u[k]) this.u[k].value = o[k]; this.dirty = true; }
  setHeight(cm) { this.heightCm = cm; this.dirty = true; }
  view(name) { const y = { front: 0, side: Math.PI / 2, back: Math.PI, angle: 0.6 }[name]; if (y == null) return; let t = y; while (t - this.yaw > Math.PI) t -= 2 * Math.PI; while (this.yaw - t > Math.PI) t += 2 * Math.PI; this.tYaw = t; this.lastInteract = performance.now(); }
  focus(zone) {
    const Z = { abdomen: [0.98, 2.2, 0.1], flanks: [0.98, 2.3, 1.0], back: [1.0, 2.4, Math.PI], thighs: [0.66, 2.5, 0.35], arms: [1.15, 2.3, 0.9], chin: [1.5, 1.05, 0.3], face: [1.5, 1.0, 0.0], all: [0.88, 4.4, 0.35] }[zone] || [0.88, 4.4, 0.35];
    const s = this.heightCm / 170;
    this.tTarget.set(0, Z[0] * s, 0); this.tDist = Z[1] * Math.max(0.9, s); this.tPitch = zone === 'all' ? 0.05 : 0.03;
    let y = Z[2]; while (y - this.yaw > Math.PI) y -= 2 * Math.PI; while (this.yaw - y > Math.PI) y += 2 * Math.PI;
    this.tYaw = y; this.lastInteract = performance.now();
  }
  _update() {
    const N = this.N, P = this.P, sex = this.u.uSex.value > 0.5 ? 1 : 0, S = this.S[sex];
    if (sex !== this._sex) {
      this._sex = sex; const bs = this.bsrc, R = S.rest, rr = this.rrest;
      for (let j = 0; j < bs.length; j++) { const i = bs[j]; rr[j * 3] = R[i * 3]; rr[j * 3 + 1] = R[i * 3 + 1] / S.H; rr[j * 3 + 2] = R[i * 3 + 2]; }
      this.geo.attributes.aRest.needsUpdate = true;
      this.clothU.uApL.value.set(...S.ap[0]); this.clothU.uApR.value.set(...S.ap[1]); this.clothU.uFem.value = sex ? 0 : 1; this.clothU.uH.value = S.H;
      this.skinMat.map = this.skinMap[sex]; this.skinMat.bumpMap = this.skinMap[sex]; this.skinMat.color.setRGB(sex ? 0.62 : 0.66, sex ? 0.58 : 0.6, sex ? 0.56 : 0.58); this.skinMat.needsUpdate = true;
      this.px.hairF.mesh.visible = !sex; this.px.hairM.mesh.visible = !!sex;
    }
    const B = S.base, fat = S.fat, thin = S.thin;
    const fG = this.u.fG.value; const zf = ZK.map(z => this.u[ZONES[z].u].value); const zh = ZK.map(z => this.u[ZONES[z].h].value);
    const sc = (this.heightCm / 100) / S.H; const Zs = this.zones; const hl = this.hlN || (this.hlN = new Float32Array(N));
    const sw = this.u.uSwell.value;
    for (let i = 0; i < N; i++) {
      let ms = 0, mw = 0, h = 0;
      for (let k = 0; k < 6; k++) { const m = Zs[i * 6 + k]; if (m) { const mm = m / 255; ms += mm; mw += mm * zf[k]; const hh = mm * zh[k]; if (hh > h) h = hh; } }
      let f = fG; if (ms > 0) { const mt = ms < 1 ? ms : 1; f = fG * (1 - mt) + (mw / ms) * mt; f += sw * mt * 0.25; }
      hl[i] = h;
      const wf = f > 0 ? f : 0, wt = f < 0 ? -f : 0, i3 = i * 3;
      P[i3] = (B[i3] + fat[i3] * wf + thin[i3] * wt) * sc;
      P[i3 + 1] = (B[i3 + 1] + fat[i3 + 1] * wf + thin[i3 + 1] * wt) * sc;
      P[i3 + 2] = (B[i3 + 2] + fat[i3 + 2] * wf + thin[i3 + 2] * wt) * sc;
    }
    let miny = 1e9; for (const i of this.bodyIdx) if (P[i * 3 + 1] < miny) miny = P[i * 3 + 1];
    for (let i = 1; i < N * 3; i += 3) P[i] -= miny;
    // normals on welded topology
    const Nn = this.Nrm; Nn.fill(0); const T = this.otri;
    for (let t = 0; t < T.length; t += 3) {
      const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      Nn[a] += nx; Nn[a + 1] += ny; Nn[a + 2] += nz; Nn[b] += nx; Nn[b + 1] += ny; Nn[b + 2] += nz; Nn[c] += nx; Nn[c + 1] += ny; Nn[c + 2] += nz;
    }
    const bs = this.bsrc, rp = this.rpos, rn = this.rnrm, rh = this.rhl;
    for (let j = 0; j < bs.length; j++) {
      const i = bs[j] * 3, j3 = j * 3; rp[j3] = P[i]; rp[j3 + 1] = P[i + 1]; rp[j3 + 2] = P[i + 2];
      const l = Math.hypot(Nn[i], Nn[i + 1], Nn[i + 2]) || 1; rn[j3] = Nn[i] / l; rn[j3 + 1] = Nn[i + 1] / l; rn[j3 + 2] = Nn[i + 2] / l; rh[j] = hl[bs[j]];
    }
    const ga = this.geo.attributes; ga.position.needsUpdate = ga.normal.needsUpdate = ga.aHL.needsUpdate = true;
    this.geo.computeBoundingSphere();
    // proxies follow the body
    for (const k in this.px) {
      const p = this.px[k]; if (!p.mesh || !p.mesh.visible) continue;
      const s = p.sc.map(([a, b, den], ax) => Math.abs(P[a * 3 + ax] - P[b * 3 + ax]) / den);
      const ri = p.ri, rw = p.rw, ro = p.ro, pos = p.pos;
      for (let v = 0; v < p.n; v++) {
        const v3 = v * 3; const a = ri[v3] * 3, b = ri[v3 + 1] * 3, c = ri[v3 + 2] * 3, wa = rw[v3], wb = rw[v3 + 1], wc = rw[v3 + 2];
        for (let ax = 0; ax < 3; ax++) pos[v3 + ax] = wa * P[a + ax] + wb * P[b + ax] + wc * P[c + ax] + ro[v3 + ax] * s[ax];
      }
      const src = p.src, rp2 = p.rp; for (let j = 0; j < src.length; j++) { const i = src[j] * 3; rp2[j * 3] = pos[i]; rp2[j * 3 + 1] = pos[i + 1]; rp2[j * 3 + 2] = pos[i + 2]; }
      p.geo.attributes.position.needsUpdate = true; p.geo.computeVertexNormals(); p.geo.computeBoundingSphere();
    }
  }
  measureWaist() {
    if (!this.ready) return 0; const P = this.P; let maxy = 0; for (const i of this.bodyIdx) if (P[i * 3 + 1] > maxy) maxy = P[i * 3 + 1];
    const y0 = maxy * 0.595, pts = [];
    for (const i of this.bodyIdx) { if (this.flags[i] & 16) continue; if (Math.abs(P[i * 3 + 1] - y0) < 0.012) pts.push([P[i * 3], P[i * 3 + 2]]); }
    if (pts.length < 3) return 0; pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of pts.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    const h = lo.slice(0, -1).concat(up.slice(0, -1)); let per = 0; for (let i = 0; i < h.length; i++) { const a = h[i], b = h[(i + 1) % h.length]; per += Math.hypot(a[0] - b[0], a[1] - b[1]); }
    return per * 100;
  }
  renderStill(yaw, w, h) {
    this.renderer.setPixelRatio(1); this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
    this.yaw = this.tYaw = yaw; this.pitch = this.tPitch; this.dist = this.tDist; this.target.copy(this.tTarget);
    this._placeCam(); if (this.dirty) { this._update(); this.dirty = false; }
    this.u.uScanOn.value = 0; this.scan.material.opacity = 0;
    this.renderer.render(this.scene, this.cam); return this.canvas.toDataURL('image/jpeg', 0.82);
  }
  snap() { this.yaw = this.tYaw; this.pitch = this.tPitch; this.dist = this.tDist; this.target.copy(this.tTarget); }
  _placeCam() { const cp = Math.cos(this.pitch); this.cam.position.set(this.target.x + this.dist * Math.sin(this.yaw) * cp, this.target.y + this.dist * Math.sin(this.pitch), this.target.z + this.dist * Math.cos(this.yaw) * cp); this.cam.lookAt(this.target); }
  _bindInput() {
    const c = this.canvas; const pts = new Map(); let lastD = 0, down = null;
    c.style.touchAction = 'none';
    c.addEventListener('pointerdown', e => { try { c.setPointerCapture(e.pointerId); } catch (_) { } pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); down = { x: e.clientX, y: e.clientY, t: performance.now(), n: pts.size }; this.lastInteract = performance.now(); });
    c.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return; const p = pts.get(e.pointerId);
      if (pts.size === 1) { this.tYaw -= (e.clientX - p.x) * 0.011; this.tPitch = Math.max(-0.25, Math.min(0.6, this.tPitch + (e.clientY - p.y) * 0.004)); }
      p.x = e.clientX; p.y = e.clientY;
      if (pts.size === 2) { const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); if (lastD) this.tDist = Math.max(0.7, Math.min(6, this.tDist * lastD / d)); lastD = d; }
      this.lastInteract = performance.now();
    });
    const up = e => {
      pts.delete(e.pointerId); lastD = 0;
      if (down && down.n === 1 && e.type === 'pointerup' && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 8 && performance.now() - down.t < 350) this._tap(e);
      down = null;
    };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', e => { this.tDist = Math.max(0.7, Math.min(6, this.tDist * (1 + e.deltaY * 0.001))); e.preventDefault(); }, { passive: false });
  }
  _tap(e) {
    if (!this.ready || !this.onTapZone) return;
    const r = this.canvas.getBoundingClientRect(); const m = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(m, this.cam); const hit = rc.intersectObject(this.mesh, false)[0];
    if (!hit) return; const f = hit.face; const bs = this.bsrc; let best = null, bv = 0.25;
    for (const j of [f.a, f.b, f.c]) { const i = bs[j]; for (let k = 0; k < 6; k++) { const v = this.zones[i * 6 + k] / 255; if (v > bv) { bv = v; best = ZK[k]; } } }
    this.onTapZone(best);
  }
  _markers(now) {
    if (!this.markers || !this.ready) return;
    const show = this.showMarkers; this.markers.style.display = show ? '' : 'none'; if (!show) return;
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; const v = new THREE.Vector3(), nrm = new THREE.Vector3(), cd = new THREE.Vector3();
    if (!this._mk) { this._mk = this.anchors.map(a => { const b = document.createElement('button'); b.className = 'hot'; b.dataset.z = a.zone; b.dataset.side = a.side; b.innerHTML = '<i></i><span>' + ZONES[a.zone].label + '</span>'; b.onclick = ev => { ev.stopPropagation(); this.onTapZone && this.onTapZone(a.zone); }; this.markers.appendChild(b); return b; }); }
    this.anchors.forEach((a, k) => {
      const el = this._mk[k]; const i = a.i * 3; const P = this.P, Nn = this.Nrm;
      nrm.set(Nn[i], Nn[i + 1], Nn[i + 2]).normalize(); v.set(P[i], P[i + 1], P[i + 2]).addScaledVector(nrm, 0.02);
      cd.copy(this.cam.position).sub(v).normalize(); const facing = nrm.dot(cd);
      v.project(this.cam); const x = (v.x * 0.5 + 0.5) * w, y = (-v.y * 0.5 + 0.5) * h;
      el.style.transform = `translate(${x}px,${y}px)`; el.style.opacity = facing > 0.15 ? 1 : facing > -0.05 ? (facing + 0.05) / 0.2 : 0; el.style.pointerEvents = facing > 0.1 ? 'auto' : 'none';
      el.classList.toggle('on', this.u[ZONES[a.zone].h].value > 0.01); el.classList.toggle('lbl', facing > 0.55 && (a.side === 1 || a.side === 0 || a.side === 2));
    });
  }
  _loop(now) {
    if (!this.running) return; requestAnimationFrame(this._loop);
    if (!this.ready) return;
    const k = 0.1;
    if (this.autoRotate && now - this.lastInteract > 4000) this.tYaw += 0.003;
    this.yaw += (this.tYaw - this.yaw) * k; this.pitch += (this.tPitch - this.pitch) * k; this.dist += (this.tDist - this.dist) * k; this.target.lerp(this.tTarget, k);
    this._placeCam();
    if (this.onFrame) this.onFrame(now);
    if (this.dirty) { this._update(); this.dirty = false; }
    this.clothU.uTime.value = now / 1000;
    this.rings.forEach((r, i) => { r.material.opacity = (0.16 + 0.12 * Math.sin(now / 700 - i)) * (i === 0 ? 1.6 : 1); });
    this.scan.position.y = this.u.uScan.value; this.scan.material.opacity = this.u.uScanOn.value * 0.12;
    this.renderer.render(this.scene, this.cam);
    this._markers(now);
  }
}
