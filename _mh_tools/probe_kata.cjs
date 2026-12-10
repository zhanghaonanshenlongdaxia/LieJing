// 量一下左上角各元素的实际位置，找出错位的那块
const puppeteer = require('puppeteer-core');
(async () => {
  const b = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const p = await b.newPage();
  await p.setViewport({ width: 900, height: 520 });
  await p.goto('http://127.0.0.1:5173/?quality=low&nosave=1&bot=1', { waitUntil: 'load', timeout: 120000 });
  await p.waitForFunction('window.__mh', { timeout: 90000 });
  await new Promise((r) => setTimeout(r, 1500));
  await p.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await new Promise((r) => setTimeout(r, 1500));
  const out = await p.evaluate(`(()=>{
    const h = __mh.hunter;
    h.setWeapon('ls', 2, 0); h.spiritLv = 3; h.spirit = 3; h._refreshTrail();
    return 1;
  })()`);
  await new Promise((r) => setTimeout(r, 3000)); // 等 HUD 刷新一帧（无头帧率低）
  const out2 = await p.evaluate(`(()=>{
    const h = __mh.hunter;
    const r = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), disp: cs.display, clip: cs.clipPath };
    };
    const q = (s) => document.querySelector(s);
    return {
      spiritLv: h.spiritLv,
      barSharp: r(q('.bar.sharp')),
      barKata: r(q('.bar.kata')),
      barSpirit: r(q('.bar.spirit')),
      numSharp: r(q('.gauge.sharp .num')),
      numSt: r(q('.gauge.st .num')),
    };
  })()`);
  console.log(JSON.stringify(out2, null, 1));
  await p.screenshot({ path: 'D:\\WebGames\\WILDLANDS\\shots\\_probe_kata.png' });
  await b.close();
})().catch((e) => {
  console.log('ERR', String(e).slice(0, 200));
  process.exit(1);
});
