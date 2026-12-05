// 脚本化驱动：node drive.cjs <url> <outPrefix> <steps.json> [宽x高]
// steps: [{wait:秒},{eval:"js",log:true},{key:"Escape"},{click:"selector"},{shot:"name"}]
const puppeteer = require('puppeteer-core');
const fs = require('fs');

(async () => {
  const url = process.argv[2];
  const out = process.argv[3] || 'shot';
  const steps = JSON.parse(fs.readFileSync(process.argv[4], 'utf8'));
  const [VW, VH] = (process.argv[5] || '1280x720').split('x').map(Number);
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', `--window-size=${VW},${VH}`, '--autoplay-policy=no-user-gesture-required'],
    defaultViewport: { width: VW, height: VH },
  });
  const page = await browser.newPage();
  const logs = [];
  page.on('console', (m) => {
    const t = m.text();
    if (!/ReadPixels|vite/.test(t)) logs.push(`[${m.type()}] ${t}`);
  });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${(e.stack || '').split('\n').slice(0, 4).join('\n')}`));
  await page.goto(url, { waitUntil: 'load', timeout: 90000 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  for (const s of steps) {
    try {
      if (s.wait) await sleep(s.wait * 1000);
      if (s.eval) {
        const r = await page.evaluate(s.eval);
        if (s.log) console.log(JSON.stringify(r));
      }
      if (s.key) await page.keyboard.press(s.key);
      if (s.click) await page.click(s.click);
      if (s.shot) await page.screenshot({ path: `${out}_${s.shot}.png` });
    } catch (e) {
      console.log('step failed: ' + JSON.stringify(s).slice(0, 120) + ' -> ' + e.message);
    }
  }
  console.log('--- logs (' + logs.length + ')');
  console.log([...new Set(logs)].slice(0, 40).join('\n'));
  await browser.close();
})();
