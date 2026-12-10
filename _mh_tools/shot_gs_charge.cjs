// 截图：大剑蓄力时边走边蓄（看腿脚是不是在走）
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
  await new Promise((r) => setTimeout(r, 2000));
  await p.evaluate(`(()=>{
    const h = __mh.hunter;
    h.input.down = (k) => k === 'attack';
    h.input.moveY = 1;
    return 1;
  })()`);
  await new Promise((r) => setTimeout(r, 2200));
  const st = await p.evaluate("(()=>{const h=__mh.hunter;return {state:h.state,chargeLv:h.chargeLv,speed:+Math.hypot(h.vel.x,h.vel.z).toFixed(2)}})()");
  console.log('状态 ' + JSON.stringify(st));
  await p.screenshot({ path: 'D:\\WebGames\\WILDLANDS\\shots\\gs_charge_walk.png' });
  console.log('  截图 gs_charge_walk.png');
  await b.close();
})().catch((e) => {
  console.log('ERR', String(e).slice(0, 200));
  process.exit(1);
});
