// 采集当前 UI 现状截图（手机端 / PC 端分开），用于 UI 重设计对照
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const EXE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT = process.env.UI_OUT || 'D:\\WebGames\\WILDLANDS\\shots\\ui_now';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ensure(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }

async function launch() {
  return puppeteer.launch({
    executablePath: EXE,
    headless: 'new',
    args: [
      '--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--hide-scrollbars', '--mute-audio',
    ],
  });
}

// 贴到怪物旁边并锁定，让画面里有战斗内容
const POSITION = `(()=>{
  const m=__mh.monsters[0], h=__mh.hunter;
  const a=Math.atan2(h.pos.x-m.pos.x, h.pos.z-m.pos.z);
  h.pos.x=m.pos.x+Math.sin(a)*4.0; h.pos.z=m.pos.z+Math.cos(a)*4.0;
  __mh.cam.locked=m; __mh.cam.snap(h);
  return 1;
})()`;

async function run(browser, { w, h, mobile, tag }) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, hasTouch: !!mobile, isMobile: !!mobile, deviceScaleFactor: 1 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 120)));
  const shot = async (name) => {
    await page.screenshot({ path: path.join(OUT, `${tag}_${name}.png`) });
    console.log('  ' + tag + '_' + name + '.png');
  };

  const q = mobile ? 'quality=medium&nosave=1&touch=1' : 'quality=medium&nosave=1';
  await page.goto(`http://127.0.0.1:5173/?${q}`, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(2500);
  await shot('01_title');

  await page.evaluate("(()=>{__mh.toBoard();return 1})()");
  await sleep(1200);
  await shot('02_board');

  await page.evaluate("(()=>{__mh.hud.closeMenu();__mh.startQuest('q1');return 1})()");
  await sleep(2600);
  await shot('03_hunt');

  await page.evaluate(POSITION);
  await sleep(1500);
  await shot('04_hunt_lock');

  await page.evaluate("(()=>{__mh.input.tap('attack');return 1})()");
  await sleep(500);
  await shot('05_attack');

  await page.evaluate("(()=>{__mh.openSettings(()=>__mh.toBoard());return 1})()");
  await sleep(1400);
  await shot('06_settings');

  await page.evaluate("(()=>{const t=[...document.querySelectorAll('.menu .tab')].find(x=>x.dataset.tab==='save');if(t)t.click();return 1})()");
  await sleep(900);
  await shot('07_settings_save');

  await page.evaluate("(()=>{__mh.hud.closeMenu();__mh.openSmithy(()=>__mh.toBoard());return 1})()");
  await sleep(2000);
  await shot('08_smithy');

  await page.close();
  return errs;
}

(async () => {
  ensure(OUT);
  const browser = await launch();
  let errs = [];
  console.log('== PC 1920x1080 ==');
  errs = errs.concat(await run(browser, { w: 1920, h: 1080, mobile: false, tag: 'pc' }));
  console.log('== 手机 844x390 ==');
  errs = errs.concat(await run(browser, { w: 844, h: 390, mobile: true, tag: 'mb' }));
  await browser.close();
  console.log('错误数 = ' + errs.length);
  if (errs.length) console.log(errs.slice(0, 5).join('\n'));
})().catch((e) => { console.log('ERR', String(e).slice(0, 300)); process.exit(1); });
