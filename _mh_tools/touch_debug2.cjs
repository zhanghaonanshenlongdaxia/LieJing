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
  await page.goto('http://127.0.0.1:5173/?q=q1&quality=low&nosave=1&touch=1', { waitUntil: 'load', timeout: 90000 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1200);
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));
  for (const withShot of [false, true]) {
    if (withShot) await page.screenshot({ path: 'D:\\WebGames\\WILDLANDS\\shots\\dbg_shot.png' });
    await page.touchscreen.touchStart(150, 300);
    await sleep(120);
    await page.touchscreen.touchMove(210, 250);
    await sleep(400);
    const a = await page.evaluate('({id:__mh.touch._moveId, ov:__mh.input.moveOverride})');
    await page.touchscreen.touchEnd();
    await sleep(400);
    const b = await page.evaluate('({id:__mh.touch._moveId, ov:__mh.input.moveOverride})');
    say((withShot ? '截图后' : '不截图') + ' 按下', a);
    say((withShot ? '截图后' : '不截图') + ' 松手', b);
  }
  await browser.close();
})();
