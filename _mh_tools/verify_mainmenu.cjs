// 主菜单入口功能测试：逐项点击，确认真的进了对应界面
const puppeteer = require('puppeteer-core');
const EXE = process.env.BROWSER_EXE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const CASES = [
  ['start', '任务板', '.quest'],
  ['vault', '装备仓库', '.menu.smithy .panel h2'],
  ['smithy', '铁匠铺', '.menu.smithy .panel h2'],
  ['records', '设置·存档页', '.menu .tab.on'],
  ['settings', '设置', '.menu .tab.on'],
  ['help', '操作说明', '.menu .keys'],
];

(async () => {
  const browser = await puppeteer.launch({
    executablePath: EXE, headless: 'new', protocolTimeout: 300000,
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 160)));
  await page.goto('http://127.0.0.1:5173/?quality=medium&nosave=1', { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction('window.__mh', { timeout: 120000 });
  await sleep(2500);

  let bad = 0;
  for (const [a, label, sel] of CASES) {
    // 每次都先回主菜单
    await page.evaluate("(()=>{__mh.toTitle();return 1})()");
    await sleep(900);
    const clicked = await page.evaluate(`(()=>{const b=document.querySelector('.mm-item[data-a=${a}]');if(!b)return false;b.click();return true})()`);
    await sleep(1500);
    const info = await page.evaluate(`(()=>{
      const q = document.querySelector(${JSON.stringify(sel)});
      const on = document.querySelector('.menu .tab.on');
      return { found: !!q, text: q ? q.textContent.trim().slice(0,24) : '', tabOn: on ? on.textContent.trim() : '' };
    })()`);
    const ok = clicked && info.found;
    if (!ok) bad++;
    console.log(`${ok ? 'OK  ' : 'FAIL'} ${a.padEnd(9)} → ${label.padEnd(12)} ${JSON.stringify(info)}`);
  }
  await browser.close();
  console.log('失败数 = ' + bad + '  页面错误 = ' + errs.length);
  if (bad || errs.length) process.exitCode = 1;
  if (errs.length) console.log(errs.slice(0, 5).join('\n'));
})().catch((e) => { console.log('ERR', String(e).slice(0, 400)); process.exit(1); });
