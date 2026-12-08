// 电脑端铁匠铺截图：确认每把武器的锋利度小条渲染出来
const puppeteer = require('puppeteer-core');
(async () => {
  const out = 'D:\\WebGames\\WILDLANDS\\shots\\sharp_smithy';
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1400, height: 900 });
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));
  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1200);
  await page.evaluate("(()=>{__mh.toBoard();return 1})()");
  await sleep(600);
  await page.evaluate("(()=>{__mh.openSmithy(()=>__mh.toBoard());return 1})()");
  await sleep(1200);
  say('锋利度小条数量', await page.evaluate("(()=>document.querySelectorAll('.sharp-mini').length)()"));
  say('第一把的条', await page.evaluate("(()=>{const e=document.querySelector('.sharp-mini');return {html:e.outerHTML.slice(0,220),w:Math.round(e.getBoundingClientRect().width)}})()"));
  await page.screenshot({ path: out + '_gs.png' });
  // 切到太刀页签
  await page.evaluate("(()=>{const t=[...document.querySelectorAll('.menu.smithy .tab, .menu.smithy [data-tab]')].find(x=>/太刀/.test(x.textContent));if(t)t.click();return 1})()");
  await sleep(700);
  await page.screenshot({ path: out + '_ls.png' });
  console.log('--- logs (' + logs.length + ')'); console.log(logs.join('\n'));
  await browser.close();
})();
