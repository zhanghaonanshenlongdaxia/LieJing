// 存档导入实测：改个金额 → 导入 → 页面重载后金额应恢复
const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage();
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  await page.goto('http://127.0.0.1:5173/?quality=low', { waitUntil: 'load', timeout: 90000 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(500);
  say('导入前 money', await page.evaluate('__mh.save.money'));
  // 造一份存档（money=12345）并导入
  await page.evaluate(`(()=>{const s=JSON.parse(JSON.stringify(__mh.save));s.money=12345;const f=new File([JSON.stringify(s)],'save.json',{type:'application/json'});__mh.importSave(f);return 1})()`);
  await sleep(1500);
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(500);
  say('导入并重载后 money（应 12345）', await page.evaluate('__mh.save.money'));
  // 导入一个坏文件：应提示失败且不重载
  await page.evaluate(`(()=>{const f=new File(['{不是json'],'bad.json',{type:'application/json'});__mh.importSave(f);return 1})()`);
  await sleep(600);
  say('坏文件后 money（应仍 12345）', await page.evaluate('__mh.save.money'));
  say('提示', await page.evaluate("(()=>{const n=document.querySelectorAll('.notify > div');return n.length?n[n.length-1].textContent:'(无)'})()"));
  console.log('--- logs (' + logs.length + ')');
  console.log([...new Set(logs)].slice(0, 10).join('\n'));
  await browser.close();
})();
