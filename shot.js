const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({ executablePath: '/opt/pplx-chromium/chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--allow-file-access-from-files'], headless: 'new' });
  const p = await b.newPage();
  await p.setViewport({ width: 400, height: 860, deviceScaleFactor: 1 });
  const logs = []; p.on('console', m => logs.push(m.type() + ': ' + m.text())); p.on('pageerror', e => logs.push('ERR ' + e.message));
  await p.goto('file:///home/user/workspace/app/web/index.html');
  await new Promise(r => setTimeout(r, 4000));
  const steps = process.argv.slice(2);
  for (const s of steps) {
    const [name, js, wait] = s.split('|');
    if (js) await p.evaluate(js);
    await new Promise(r => setTimeout(r, +(wait || 2500)));
    await p.screenshot({ path: `/tmp/s_${name}.png` });
  }
  console.log(logs.slice(0, 30).join('\n'));
  await b.close();
})();
