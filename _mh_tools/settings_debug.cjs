const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage();
  await page.emulate({ viewport: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
  await page.goto('http://127.0.0.1:5173/?q=q1&quality=low&nosave=1&touch=1', { waitUntil: 'load', timeout: 90000 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(600);
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));
  await page.evaluate("(()=>{__mh.openSettings(()=>__mh.hud.closeMenu());return 1})()");
  await sleep(400);
  await page.evaluate("(()=>{document.querySelector('.tab[data-tab=touch]').click();return 1})()");
  await sleep(300);
  say('state / canEdit', await page.evaluate("({state:__mh.state, btn:!!document.querySelector('[data-a=editLayout]'), disabled:document.querySelector('[data-a=editLayout]')?.disabled, hasOnclick:typeof document.querySelector('[data-a=editLayout]')?.onclick})"));
  await page.evaluate("(()=>{document.querySelector('[data-a=editLayout]').click();return 1})()");
  await sleep(500);
  say('点击后', await page.evaluate("({edit:__mh.touch.edit, cls:document.querySelector('.touch').className, menuOpen:__mh.hud.menuOpen, touchEnabled:__mh.touch.enabled})"));
  console.log('--- logs'); console.log(logs.join('\n'));
  await browser.close();
})();
