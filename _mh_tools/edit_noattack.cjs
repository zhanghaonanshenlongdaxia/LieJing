// 检查：编辑模式下拖动攻击键会不会触发攻击
const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage();
  await page.emulate({
    viewport: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));
  const center = (sel) => page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  const st = () => page.evaluate("(()=>({edit:__mh.touch.edit,attackDown:__mh.input.state.attack.down,held:[...__mh.touch.held],injected:__mh.input.injected.attack||false,hunter:__mh.hunter.state}))()");

  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&touch=1', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1200);
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1500);
  say('初始', await st());

  await page.evaluate("(()=>{__mh.touch.setEdit(true);return 1})()");
  await sleep(400);
  const a = await center('.tbtn[data-id=attack]');
  const t = await page.touchscreen.touchStart(a.x, a.y);
  for (let i = 1; i <= 6; i++) { await t.move(a.x - i * 10, a.y - i * 8); await sleep(40); }
  await t.end();
  await sleep(600);
  say('编辑模式拖动攻击键后', await st());
  say('布局', await page.evaluate("(()=>JSON.parse(JSON.stringify(__mh.touch.getLayout().attack)))()"));

  // 再加双指捏合（两根手指都按在攻击键上）
  const a2 = await center('.tbtn[data-id=attack]');
  const t1 = await page.touchscreen.touchStart(a2.x - 20, a2.y);
  const t2 = await page.touchscreen.touchStart(a2.x + 20, a2.y);
  await sleep(120);
  await t1.move(a2.x - 50, a2.y);
  await t2.move(a2.x + 50, a2.y);
  await sleep(120);
  await t1.end();
  await t2.end();
  await sleep(400);
  say('编辑模式捏合后', await st());
  say('捏合后倍数', await page.evaluate("(()=>__mh.touch.layout.attack.s)()"));

  await page.evaluate("(()=>{__mh.touch.setEdit(false);return 1})()");
  await sleep(800);
  say('退出编辑后', await st());
  await browser.close();
})();
