// 验证真实热更新：游戏直接拉 GitHub raw 上的 config.json（不带 ?cfg=，用内置地址）
const puppeteer = require('puppeteer-core');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 900, height: 520 });
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') logs.push('[console] ' + m.text().slice(0, 140));
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));

  // 不带 ?cfg= → 走 TUNE.remoteConfigUrl 内置地址
  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(6000);

  say('远程配置状态', await page.evaluate("(()=>({url:__mhRemote.url,version:__mhRemote.version,source:__mhRemote.source,error:__mhRemote.error}))()"));
  await page.evaluate("(()=>{__mh.toBoard();return 1})()");
  await sleep(1200);
  say('任务板公告条', await page.evaluate("(()=>{const el=document.querySelector('.notice-bar');return el?el.textContent.trim():'（没有公告条）'})()"));
  say('TUNE 是否被覆盖', await page.evaluate("(()=>{const t=__mh.TUNE||window.__mhTune;return t?{staminaCost:t.staminaCost,notice:t.notice}:'（TUNE 未导出，改看远程状态）'})()"));

  // 缓存：再开一次页面，应命中缓存（即使离线也能用）
  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(4000);
  say('第二次启动（应有缓存）', await page.evaluate("(()=>({version:__mhRemote.version,source:__mhRemote.source,error:__mhRemote.error}))()"));

  say('页面错误', logs.slice(0, 5));
  await browser.close();
})().catch((e) => {
  console.log('ERR', String(e).slice(0, 300));
  process.exit(1);
});
