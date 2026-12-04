// 浸泡测试：node soak.cjs <url> <questIds 逗号分隔> <每任务最长秒数>
const puppeteer = require('puppeteer-core');

(async () => {
  const url = process.argv[2];
  const quests = (process.argv[3] || 'q1').split(',');
  const maxSec = +(process.argv[4] || 90);
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=960,540', '--autoplay-policy=no-user-gesture-required'],
    defaultViewport: { width: 960, height: 540 },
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
  await sleep(3000);
  for (const q of quests) {
    await page.evaluate((id) => {
      window.__mh.startQuest(id);
    }, q);
    const t0 = Date.now();
    let info = null;
    let prev = '';
    while ((Date.now() - t0) / 1000 < maxSec) {
      await sleep(6000);
      info = await page.evaluate(() => {
        const g = window.__mh;
        const h = g.hunter;
        return {
          state: g.state,
          phase: g.phase,
          reason: g.failReason || '',
          t: Math.round(g.huntTime),
          faints: g.faints,
          hp: Math.round(h.hp),
          sharp: +h.sharp.toFixed(2),
          wpn: h.weaponType,
          ms: g.monsters.map((m) => `${m.id}:${m.state}:${Math.round(m.hp)}/${m.maxHp}${m.enraged ? '!' : ''}${m.tailCut ? ':cut' : ''}${m.broken.head ? ':hb' : ''}`),
          mats: g.huntMats,
          errors: g.errors,
        };
      });
      const line = JSON.stringify(info);
      if (line !== prev) console.log(`[${q} ${Math.round((Date.now() - t0) / 1000)}s] ${line}`);
      prev = line;
      if (info.state === 'result') break;
    }
    console.log(`=== ${q} done: ${info && info.state} phase=${info && info.phase} reason=${info && info.reason}`);
  }
  console.log('--- logs (' + logs.length + ')');
  console.log([...new Set(logs)].slice(0, 40).join('\n'));
  await browser.close();
})();
