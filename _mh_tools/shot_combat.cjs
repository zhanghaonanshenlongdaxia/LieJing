// 新战斗系统的画面验收：手机端大剑蓄力 HUD + 电脑端战斗 + 怪物耐力条
const puppeteer = require('puppeteer-core');
(async () => {
  const EXE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // --- 手机端：按住攻击蓄力，HUD 显示"第1段 蓄力 ●●" ---
  {
    const browser = await puppeteer.launch({ executablePath: EXE, headless: 'new', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const page = await browser.newPage();
    await page.emulate({ viewport: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1' });
    await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&touch=1', { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction('window.__mh', { timeout: 90000 });
    await sleep(1500);
    await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
    await sleep(2000);
    await page.evaluate("(()=>{const m=__mh.monsters[0],h=__mh.hunter;h.setWeapon('gs',0,0);h.pos.x=m.pos.x+7;h.pos.z=m.pos.z+5;__mh.cam.locked=m;return 1})()");
    await sleep(1200);
    await page.evaluate("(()=>{__mh.input.hold('attack',true);return 1})()");
    await sleep(1800);
    await page.screenshot({ path: 'D:\\WebGames\\WILDLANDS\\shots\\combat_gs_charge.png' });
    await page.evaluate("(()=>{__mh.input.hold('attack',false);return 1})()");
    await browser.close();
  }

  // --- 电脑端：大剑第三段真蓄力斩 + 怪物耐力条 ---
  {
    const browser = await puppeteer.launch({ executablePath: EXE, headless: false, args: ['--no-sandbox', '--use-angle=d3d11', '--enable-gpu-rasterization', '--window-size=1600,1000', '--window-position=0,0', '--hide-scrollbars', '--mute-audio'] });
    const page = await browser.newPage();
    await page.setViewport({ width: 1600, height: 900 });
    await page.goto('http://127.0.0.1:5173/?quality=high&nosave=1', { waitUntil: 'load', timeout: 120000 });
    await page.waitForFunction('window.__mh', { timeout: 90000 });
    await sleep(2000);
    await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
    await sleep(2500);
    await page.evaluate("(()=>{const m=__mh.monsters[0],h=__mh.hunter;h.setWeapon('gs',4,0);h.pos.x=m.pos.x+4.5;h.pos.z=m.pos.z+3;__mh.cam.locked=m;__mh.cam.snap(h);m.stamina=40;return 1})()");
    await sleep(1500);
    await page.evaluate("(()=>{__mh.input.hold('attack',true);return 1})()");
    await sleep(2600);
    await page.evaluate("(()=>{__mh.input.hold('attack',false);return 1})()");
    await sleep(260);
    await page.screenshot({ path: 'D:\\WebGames\\WILDLANDS\\shots\\combat_gs_true.png' });
    await browser.close();
  }
  console.log('done');
})();
