// 采集菜单页（任务板 / 设置 / 铁匠铺）截图，验证菜单贴图皮肤
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const EXE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT = process.env.UI_OUT || 'D:\\WebGames\\WILDLANDS\\shots\\ui_art';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ensure(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }

async function launch() {
  return puppeteer.launch({
    executablePath: EXE, headless: 'new', protocolTimeout: 300000,
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--hide-scrollbars', '--mute-audio'],
  });
}

async function run(browser, { w, h, mobile, tag }) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, hasTouch: !!mobile, isMobile: !!mobile, deviceScaleFactor: 1 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 160)));
  const shot = async (name) => {
    await page.screenshot({ path: path.join(OUT, `${tag}_menu_${name}.png`) });
    console.log('  ' + tag + '_menu_' + name + '.png');
  };

  const q = 'quality=medium&nosave=1' + (mobile ? '&touch=1' : '');
  await page.goto(`http://127.0.0.1:5173/?${q}`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction('window.__mh', { timeout: 120000 });
  await sleep(2500);
  await shot('01_title');

  await page.evaluate("(()=>{__mh.toBoard();return 1})()");
  await sleep(1600);
  await shot('02_board');

  await page.evaluate("(()=>{__mh.openSettings(()=>__mh.toBoard());return 1})()");
  await sleep(1600);
  await shot('06_settings');

  await page.evaluate("(()=>{__mh.hud.closeMenu();__mh.openSmithy(()=>__mh.toBoard());return 1})()");
  await sleep(2200);
  await shot('08_smithy');

  const info = await page.evaluate(`(()=>({
    art: document.documentElement.classList.contains('ui-art'),
    menu: document.documentElement.classList.contains('ui-art-menu'),
    quality: __mh.save.options.quality
  }))()`);
  console.log('  ' + tag + ' skin:', JSON.stringify(info));

  await page.close();
  return errs;
}

(async () => {
  ensure(OUT);
  const browser = await launch();
  let errs = [];
  console.log('== PC 1280x720 ==');
  errs = errs.concat(await run(browser, { w: 1280, h: 720, mobile: false, tag: 'pc' }));
  console.log('== 手机 844x390 ==');
  errs = errs.concat(await run(browser, { w: 844, h: 390, mobile: true, tag: 'mb' }));
  await browser.close();
  console.log('错误数 = ' + errs.length);
  if (errs.length) console.log(errs.slice(0, 5).join('\n'));
})().catch((e) => { console.log('ERR', String(e).slice(0, 400)); process.exit(1); });
