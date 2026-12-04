// 阶段 5 验收驱动：node s5.cjs <url> <outPrefix> <steps.json>
// 与 drive.cjs 相同，但会先把 s5_helper.js 注入页面（步骤里直接用 __b.*）
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

(async () => {
  const url = process.argv[2];
  const out = process.argv[3] || 'shot';
  const steps = JSON.parse(fs.readFileSync(process.argv[4], 'utf8'));
  const helper = fs.readFileSync(path.join(__dirname, 's5_helper.js'), 'utf8');
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1280,720', '--autoplay-policy=no-user-gesture-required'],
    defaultViewport: { width: 1280, height: 720 },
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
  // 等游戏对象就绪再注入
  for (let i = 0; i < 60; i++) {
    const ok = await page.evaluate(() => !!window.__mh);
    if (ok) break;
    await sleep(500);
  }
  const init = await page.evaluate(helper);
  console.log('helper: ' + JSON.stringify(init));
  for (const s of steps) {
    try {
      if (s.wait) await sleep(s.wait * 1000);
      if (s.eval) {
        const r = await page.evaluate(s.eval);
        if (s.log) console.log((s.name ? s.name + ' ' : '') + JSON.stringify(r));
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
