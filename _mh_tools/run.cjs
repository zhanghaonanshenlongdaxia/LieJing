// 无头浏览器巡检：截图 + 控制台报错 + 游戏状态快照
// 用法: node run.cjs <url> <outPrefix> <seconds> [intervalSeconds]
const puppeteer = require('puppeteer-core');

(async () => {
  const url = process.argv[2];
  const out = process.argv[3] || 'shot';
  const secs = +(process.argv[4] || 8);
  const every = +(process.argv[5] || 4);
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=1280,720', '--autoplay-policy=no-user-gesture-required'],
    defaultViewport: { width: 1280, height: 720 },
  });
  const page = await browser.newPage();
  const logs = [];
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`));
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${e.stack || ''}`));
  page.on('requestfailed', (r) => logs.push(`[reqfail] ${r.url()}`));
  page.on('response', (r) => {
    if (r.status() >= 400) logs.push(`[http ${r.status()}] ${r.url()}`);
  });
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 90000 });
  } catch (e) {
    console.log('goto failed: ' + e.message);
  }
  const t0 = Date.now();
  let i = 0;
  while ((Date.now() - t0) / 1000 < secs) {
    await new Promise((r) => setTimeout(r, every * 1000));
    const f = `${out}_${i++}.png`;
    try {
      await page.screenshot({ path: f });
    } catch (e) {
      console.log('shot failed: ' + e.message);
    }
    let st = null;
    try {
      st = await page.evaluate(() => {
        const g = window.__mh;
        if (!g) return { noGame: true };
        const r = (v) => Math.round(v);
        return {
          state: g.state,
          phase: g.phase,
          paused: g.paused,
          errors: g.errors,
          time: g.questTime && r(g.questTime),
          faints: g.faints,
          hunter: g.hunter && { hp: r(g.hunter.hp), st: g.hunter.state, sharp: +g.hunter.sharp.toFixed(2), pos: [+g.hunter.pos.x.toFixed(1), +g.hunter.pos.z.toFixed(1)], move: g.hunter.move && g.hunter.move.id },
          monsters: (g.monsters || []).map((m) => ({ id: m.id, hp: r(m.hp), state: m.state, rage: m.enraged, pos: [+m.pos.x.toFixed(1), +m.pos.z.toFixed(1)] })),
          mats: g.huntMats,
        };
      });
    } catch (e) {
      st = { evalError: e.message };
    }
    console.log(JSON.stringify(st));
  }
  console.log('--- logs (' + logs.length + ')');
  console.log(logs.slice(0, 80).join('\n'));
  await browser.close();
})();
