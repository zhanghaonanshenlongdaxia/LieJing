// 铁匠铺手机布局：打开后立刻截图（不做任何交互），并检查面板是否被滚动
const puppeteer = require('puppeteer-core');
(async () => {
  const out = 'D:\\WebGames\\WILDLANDS\\shots\\smithy_mobile';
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
  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&touch=1', { waitUntil: 'load', timeout: 90000 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(700);
  await page.evaluate("(()=>{__mh.toBoard();return 1})()");
  await sleep(500);
  await page.evaluate("(()=>{__mh.openSmithy(()=>__mh.toBoard());return 1})()");
  await sleep(900);
  say('面板 scrollTop / 高度', await page.evaluate("(()=>{const p=document.querySelector('.menu.smithy .panel');return {top:p.scrollTop,h:p.clientHeight,sh:p.scrollHeight}})()"));
  say('预览与面板是否重叠', await page.evaluate("(()=>{const a=document.querySelector('.gear-preview').getBoundingClientRect();const b=document.querySelector('.menu.smithy .panel').getBoundingClientRect();return {previewBottom:Math.round(a.bottom),panelTop:Math.round(b.top),overlap:a.bottom>b.top}})()"));
  await page.screenshot({ path: out + '_open.png' });
  console.log('--- logs (' + logs.length + ')'); console.log(logs.join('\n'));
  await browser.close();
})();
