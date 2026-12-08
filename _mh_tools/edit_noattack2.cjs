// 复现 settings_test 的路径：暂停 → 设置 → 触屏 → 布局编辑 → 拖动攻击键，看 attack.down 为什么是 true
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
  const ev = (s) => page.evaluate(s);
  const center = (sel) => page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  const tap = async (x, y) => { const t = await page.touchscreen.touchStart(x, y); await sleep(80); await t.end(); await sleep(450); };
  const dump = () => ev("(()=>({edit:__mh.touch.edit,paused:__mh.paused,attackDown:__mh.input.state.attack.down,injected:{...__mh.input.injected},held:[...__mh.touch.held],hunter:__mh.hunter.state,alt:document.querySelector('.tbtn[data-id=attack]').classList.contains('alt')}))()");

  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&touch=1', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1200);
  await ev("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1500);
  say('开始', await dump());
  const m = await center('.tbtn[data-id=menu]');
  await tap(m.x, m.y);
  say('点设置（应暂停）', await dump());
  const tab = await center('.menu .tab[data-tab=touch]');
  if (tab) await tap(tab.x, tab.y);
  else {
    const sb = await center('.menu [data-a=settings]');
    await tap(sb.x, sb.y);
    const tab2 = await center('.menu .tab[data-tab=touch]');
    await tap(tab2.x, tab2.y);
  }
  const eb = await center('.menu [data-a=editLayout]');
  await tap(eb.x, eb.y);
  await sleep(500);
  say('进编辑', await dump());
  const a = await center('.tbtn[data-id=attack]');
  const t = await page.touchscreen.touchStart(a.x, a.y);
  await sleep(120);
  await t.move(a.x - 120, a.y - 60);
  await sleep(120);
  await t.end();
  await sleep(400);
  say('拖动后', await dump());
  await browser.close();
})();
