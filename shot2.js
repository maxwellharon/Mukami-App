const puppeteer = require('puppeteer-core');
(async () => {
  const extra = (process.env.ARGS||'').split(' ').filter(Boolean);
  const b = await puppeteer.launch({ executablePath: '/opt/pplx-chromium/chrome', args: ['--no-sandbox', ...extra], headless: 'new' });
  const p = await b.newPage();
  await p.emulate({ viewport: { width: 393, height: 851, deviceScaleFactor: 2.75, isMobile: true, hasTouch: true }, userAgent: 'Mozilla/5.0 (Linux; Android 13; SM-A145F Build/TP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Mobile Safari/537.36' });
  const logs = []; p.on('console', m => logs.push(m.type() + ': ' + m.text())); p.on('pageerror', e => logs.push('ERR ' + e.message));
  await p.goto(process.env.URL || 'http://127.0.0.1:8099/index.html');
  await new Promise(r => setTimeout(r, 4000));
  for (const s of process.argv.slice(2)) {
    const [name, act, wait] = s.split('|');
    try {
      if (act.startsWith('tap:')) await p.tap(act.slice(4));
      else if (act.startsWith('file:')) { const [sel, f] = act.slice(5).split('='); const h = await p.$(sel); await h.uploadFile(f); }
      else if (act) await p.evaluate(act);
    } catch (e) { logs.push('STEPERR ' + name + ' ' + e.message); }
    await new Promise(r => setTimeout(r, +(wait || 2000)));
    await p.screenshot({ path: `/tmp/t_${name}.png` });
  }
  console.log(logs.slice(0, 40).join('\n'));
  await b.close();
})();
