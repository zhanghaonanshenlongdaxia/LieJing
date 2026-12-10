// 验证：定时自动存档 + 切后台立即存盘
const p = require('puppeteer-core');
(async () => {
  const b = await p.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const pg = await b.newPage();
  await pg.setViewport({ width: 844, height: 390, hasTouch: true, isMobile: true });
  await pg.goto('http://127.0.0.1:5173/?quality=low&touch=1', { waitUntil: 'load', timeout: 120000 });
  await pg.waitForFunction('window.__mh', { timeout: 90000 });
  await new Promise((r) => setTimeout(r, 1200));
  await pg.evaluate('__mh.startQuest("q1")');
  await new Promise((r) => setTimeout(r, 1000));
  console.log('开猎后立刻读快照 =', await pg.evaluate('JSON.parse(localStorage.getItem("mh-wildlands-save-v1")).hunt'));
  await new Promise((r) => setTimeout(r, 12000));
  console.log('12 秒后（应自动写入）=', await pg.evaluate('JSON.parse(localStorage.getItem("mh-wildlands-save-v1")).hunt'));
  await pg.evaluate(`Object.defineProperty(document,'hidden',{value:true,configurable:true});document.dispatchEvent(new Event('visibilitychange'));`);
  await new Promise((r) => setTimeout(r, 800));
  console.log('切后台后快照 =', await pg.evaluate('JSON.parse(localStorage.getItem("mh-wildlands-save-v1")).hunt'));
  await b.close();
})().catch((e) => { console.log('ERR', String(e).slice(0, 300)); process.exit(1); });
