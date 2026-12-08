// 复现：左手按住摇杆时，右手点/抬右侧按钮，摇杆是否被一起松开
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
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));
  const st = () => page.evaluate("(()=>({move:__mh.input.moveOverride,lookId:__mh.touch._lookId,moveId:__mh.touch._moveId,held:[...__mh.touch.held]}))()");

  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&touch=1', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1200);
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1200);
  say('state', await page.evaluate("(()=>__mh.state)()"));

  const c = await page.evaluate("(()=>{const r=document.querySelector('.joy-base').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,r:r.width/2}})()");
  const a = await page.evaluate("(()=>{const r=document.querySelector('.tbtn[data-id=attack]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
  const lk = await page.evaluate("(()=>{const r=document.querySelector('.tbtn[data-id=lock]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");

  // 左手：按住摇杆往右上推
  const L = await page.touchscreen.touchStart(c.x, c.y);
  await L.move(c.x + 40, c.y - 30);
  await sleep(300);
  say('① 只按摇杆', await st());

  // 右手：按住攻击键
  const R = await page.touchscreen.touchStart(a.x, a.y);
  await sleep(300);
  say('② 右手按下攻击（摇杆应仍在）', await st());
  await R.end();
  await sleep(300);
  say('③ 右手松开攻击（摇杆应仍在）', await st());

  // 右手再点一下锁定（点一下就抬起）
  const R2 = await page.touchscreen.touchStart(lk.x, lk.y);
  await sleep(150);
  await R2.end();
  await sleep(300);
  say('④ 右手点一下锁定后（摇杆应仍在）', await st());

  // 右手在右半屏拖视角
  const R3 = await page.touchscreen.touchStart(520, 200);
  await R3.move(560, 200);
  await sleep(200);
  say('⑤ 右手拖视角中（摇杆应仍在）', await st());
  await R3.end();
  await sleep(300);
  say('⑥ 右手松开视角（摇杆应仍在）', await st());

  // 最后左手自己松开
  await L.end();
  await sleep(300);
  say('⑦ 左手松开（摇杆应归零）', await st());

  // 反向：右手先拖着视角，左手再按/松摇杆，视角不应被打断
  const R4 = await page.touchscreen.touchStart(520, 200);
  await R4.move(560, 200);
  await sleep(250);
  say('⑧ 只拖视角', await st());
  const L2 = await page.touchscreen.touchStart(c.x, c.y);
  await L2.move(c.x - 30, c.y + 20);
  await sleep(250);
  say('⑨ 左手按下摇杆（视角应仍在）', await st());
  await L2.end();
  await sleep(250);
  say('⑩ 左手松开摇杆（视角应仍在）', await st());
  await R4.end();
  await sleep(250);
  say('⑪ 右手松开视角（应归零）', await st());

  console.log('--- logs (' + logs.length + ')'); console.log(logs.join('\n'));
  await browser.close();
})();
