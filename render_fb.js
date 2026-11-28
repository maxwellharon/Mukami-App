const puppeteer = require('puppeteer-core'); const fs = require('fs');
(async () => {
  const b = await puppeteer.launch({ executablePath: '/opt/pplx-chromium/chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], headless: 'new', protocolTimeout: 600000 });
  const p = await b.newPage(); await p.setViewport({ width: 400, height: 860 });
  const logs = []; p.on('pageerror', e => logs.push('ERR ' + e.message));
  await p.goto('http://127.0.0.1:8099/index.html?noob=1'); await new Promise(r => setTimeout(r, 5000));
  await p.evaluate(() => __dbg.go('body')); await new Promise(r => setTimeout(r, 2000));
  const LV = [22, 27, 32, 37], man = [[], []];
  for (let sex = 0; sex < 2; sex++) for (let li = 0; li < 4; li++) {
    const res = await p.evaluate(async (sex, bmi) => {
      const D = __dbg, L = D.L, B = D.body; B.stop(); L.sex = sex; L.h = 165; L.w = Math.round(bmi * 1.65 * 1.65); L.zones = new Set(['abdomen', 'flanks']); L.swell = 0;
      D.meas.key = ''; const out = { imgs: [] };
      for (const st of [0, 1]) {
        L.after = st; D.applyBody(); for (const k in B.u) if (/^h/.test(k)) B.u[k].value = 0;
        B.focus('all'); B._update(); B.dirty = false;
        for (let i = 0; i < 12; i++) out.imgs.push(B.renderStill(i * Math.PI * 2 / 12, 540, 720));
      }
      out.w = [D.meas.w0, D.meas.w1]; return out;
    }, sex, LV[li]);
    res.imgs.forEach((d, k) => fs.writeFileSync(`web/fb/${sex}_${li}_${k < 12 ? 0 : 1}_${k % 12}.jpg`, Buffer.from(d.split(',')[1], 'base64')));
    man[sex][li] = res.w.map(x => Math.round(x * 10) / 10); console.log(sex, li, res.w);
  }
  fs.writeFileSync('web/fb/manifest.json', JSON.stringify(man)); console.log(logs.join('\n')); await b.close();
})();
