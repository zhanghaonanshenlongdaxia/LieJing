// 拍大剑「举剑」蓄力：一段 / 二段 / 三段 + 蓄力移动
const puppeteer = require('puppeteer-core');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: false,
    args: [
      '--no-sandbox', '--use-angle=d3d11', '--enable-gpu-rasterization',
      '--window-size=1200,760', '--window-position=0,0', '--hide-scrollbars', '--mute-audio',
    ],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1200, height: 675 });
  await page.goto('http://127.0.0.1:5173/?quality=high&nosave=1&bot=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await new Promise((r) => setTimeout(r, 2500));
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await new Promise((r) => setTimeout(r, 2500));

  const charge = async (stage, lv, file) => {
    await page.evaluate(`(()=>{
      const h = __mh.hunter;
      h.input.down = (k) => k === 'attack';
      h.input.moveX = 0; h.input.moveY = 0;
      h.setWeapon('gs', 1, 0);
      h.gsStage = ${stage};
      h._startGsCharge(${stage});
      h.chargeT = 2; h.chargeLv = ${lv};
      return 1;
    })()`);
    await new Promise((r) => setTimeout(r, 1400));
    await page.screenshot({ path: file });
    console.log('  ' + file);
  };

  await charge(1, 2, 'D:\\WebGames\\WILDLANDS\\shots\\gs_charge_s1.png');
  await charge(2, 2, 'D:\\WebGames\\WILDLANDS\\shots\\gs_charge_s2.png');
  await charge(3, 3, 'D:\\WebGames\\WILDLANDS\\shots\\gs_charge_s3.png');

  // 蓄力移动：按住攻击 + 推摇杆，连拍 4 帧
  await page.evaluate("(()=>{const h=__mh.hunter;h.input.moveY=1;return 1})()");
  for (let i = 0; i < 4; i++) {
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: `D:\\WebGames\\WILDLANDS\\shots\\gs_walk_${i}.png` });
  }
  console.log('  蓄力移动 4 帧');

  await browser.close();
})().catch((e) => {
  console.log('ERR', String(e).slice(0, 300));
  process.exit(1);
});
