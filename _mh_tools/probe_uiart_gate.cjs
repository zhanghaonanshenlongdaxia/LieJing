// 探针：验证画质档与 UI 贴图皮肤的开关关系（低档应关闭）
const puppeteer = require('puppeteer-core');
const EXE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function check(browser, q) {
  const page = await browser.newPage();
  // 必须用桌面视口：手机视口下游戏会自动套用「手机」画质档，覆盖 URL 里的 quality
  await page.setViewport({ width: 1280, height: 720, hasTouch: false, isMobile: false, deviceScaleFactor: 1 });
  await page.goto(`http://127.0.0.1:5173/?quality=${q}&nosave=1`, { waitUntil: 'load', timeout: 180000 });
  await page.waitForFunction('window.__mh', { timeout: 120000 });
  await sleep(2200);
  await page.evaluate("(()=>{__mh.hud.closeMenu();__mh.startQuest('q1');return 1})()");
  await sleep(2600);
  const r = await page.evaluate(`(()=>({
    quality: __mh.save.options.quality,
    art: document.documentElement.classList.contains('ui-art'),
    menu: document.documentElement.classList.contains('ui-art-menu'),
    styleTag: !!document.getElementById('mh-ui-art'),
    joyBg: getComputedStyle(document.querySelector('.joy-base')).backgroundImage.slice(0,24),
    vitalsBorder: getComputedStyle(document.querySelector('.vitals')).borderImageSource.slice(0,24)
  }))()`);
  await page.close();
  return r;
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: EXE, headless: 'new', protocolTimeout: 300000,
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'],
  });
  for (const q of ['low', 'medium', 'high', 'mobile']) {
    console.log(q, JSON.stringify(await check(browser, q)));
  }
  await browser.close();
})().catch((e) => { console.log('ERR', String(e).slice(0, 400)); process.exit(1); });
