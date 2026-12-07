// 调试：确认触摸事件是否真的送到页面，以及摇杆/视角的数值变化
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
  const logs = [];
  page.on('console', (m) => logs.push(m.text()));
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  await page.goto('http://127.0.0.1:5173/?q=q1&quality=low&nosave=1&fast=8&touch=1', { waitUntil: 'load', timeout: 90000 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await page.evaluate("(()=>{__mh.startQuest('q1');window.__ev=[];for(const t of ['pointerdown','pointermove','pointerup','pointercancel','touchstart','touchmove','touchend','touchcancel','lostpointercapture'])window.addEventListener(t,(e)=>{window.__ev.push(t+':'+(e.pointerId!==undefined?e.pointerId:'-'))},true);return 1})()");
  await sleep(1200);

  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));
  const h = await page.touchscreen.touchStart(150, 300);
  await sleep(120);
  await page.touchscreen.touchMove(210, 250);
  await sleep(400);
  say('按下时 _moveId / moveOverride', await page.evaluate('({id:__mh.touch._moveId, ov:__mh.input.moveOverride})'));
  await page.touchscreen.touchEnd();
  await sleep(400);
  say('touchEnd 后 _moveId / moveOverride', await page.evaluate('({id:__mh.touch._moveId, ov:__mh.input.moveOverride})'));
  say('事件序列', await page.evaluate('window.__ev'));
  say('handle.end 是否存在', typeof h.end);

  // 视角定标：单次 100px
  await page.evaluate('window.__ev=[]');
  const y0 = await page.evaluate('__mh.cam.yaw');
  await page.touchscreen.touchStart(600, 160);
  await sleep(100);
  await page.touchscreen.touchMove(700, 160);
  await sleep(300);
  const y1 = await page.evaluate('__mh.cam.yaw');
  await page.touchscreen.touchEnd();
  await sleep(200);
  say('100px 拖动 yaw 变化', +(y1 - y0).toFixed(3));
  say('视角事件序列', await page.evaluate('window.__ev'));
  console.log('--- logs');
  console.log([...new Set(logs)].slice(0, 20).join('\n'));
  await browser.close();
})();
