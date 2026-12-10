// 压测打火龙（炎鳞飞龙 q4）：bot 自动打，记录每帧耗时与卡顿
const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: false,
    args: ['--no-sandbox', '--use-angle=d3d11', '--enable-gpu-rasterization', '--window-size=1300,760', '--hide-scrollbars', '--mute-audio'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720 });
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));

  await page.goto('http://127.0.0.1:5173/?quality=high&nosave=1&bot=1&q=q4', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(1500);
  await page.evaluate(`(()=>{
    window.__ft=[]; let last=performance.now();
    const g=__mh; const orig=g.frame.bind(g);
    g.frame=(t)=>{ const now=performance.now(); window.__ft.push(now-last); last=now; if(window.__ft.length>6000) window.__ft.shift(); return orig(t); };
    return 1})()`);

  for (let i = 0; i < 8; i++) {
    await sleep(5000);
    const st = await page.evaluate(`(()=>{
      const ft=[...window.__ft].sort((a,b)=>a-b);
      const m=__mh.monsters[0];
      return {frames:ft.length, p50:+(ft[Math.floor(ft.length*0.5)]||0).toFixed(1), p95:+(ft[Math.floor(ft.length*0.95)]||0).toFixed(1), max:+(ft[ft.length-1]||0).toFixed(1),
        mState:m&&m.state, atk:m&&m.atk&&m.atk.id, mHp:Math.round(m&&m.hp), shots:m&&m.shots.length, hunterHp:Math.round(__mh.hunter.hp), huntState:__mh.phase};
    })()`);
    say('第 ' + (i + 1) + ' 个 5 秒', st);
  }
  await page.screenshot({ path: 'D:\\WebGames\\WILDLANDS\\shots\\rath_soak.png' });
  console.log('--- logs (' + logs.length + ')');
  console.log(logs.slice(0, 6).join('\n'));
  await browser.close();
})();
