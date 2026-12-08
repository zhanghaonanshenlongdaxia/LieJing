// TapTap 素材采集：真实游戏截图（1920×1080, 16:9）+ 实机录屏帧（1280×720）
// 用有窗口的真实 GPU 跑（实测 144fps），录出来是流畅实机画面
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const EXE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT = 'D:\\WebGames\\WILDLANDS\\taptap_assets';
const SHOTS = path.join(OUT, 'screenshots');
const FRAMES = path.join(OUT, '_frames');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ensure(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }

async function launch(w, h) {
  return puppeteer.launch({
    executablePath: EXE,
    headless: false,
    args: [
      '--no-sandbox', '--use-angle=d3d11', '--enable-gpu-rasterization',
      `--window-size=${w},${h + 100}`, '--window-position=0,0',
      '--hide-scrollbars', '--mute-audio', '--disable-features=Translate',
    ],
  });
}

(async () => {
  ensure(SHOTS); ensure(FRAMES);
  const browser = await launch(1920, 1080);
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 120)));

  const shot = async (name) => {
    const p = path.join(SHOTS, name);
    await page.screenshot({ path: p });
    console.log('  截图 ' + name);
  };

  console.log('== 截图 ==');
  await page.goto('http://127.0.0.1:5173/?quality=high&nosave=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(2500);
  await shot('01_title.png');

  await page.evaluate("(()=>{__mh.toBoard();return 1})()");
  await sleep(1200);
  await shot('02_board.png');

  await page.evaluate("(()=>{__mh.openSmithy(()=>__mh.toBoard());return 1})()");
  await sleep(2000);
  await shot('03_smithy.png');

  await page.evaluate("(()=>{__mh.hud.closeMenu();__mh.toBoard();return 1})()");
  await sleep(700);
  await page.evaluate("(()=>{__mh.openVault(()=>__mh.toBoard());return 1})()");
  await sleep(1600);
  await shot('04_vault.png');

  await page.evaluate("(()=>{__mh.hud.closeMenu();__mh.startQuest('q1');return 1})()");
  await sleep(2600);
  await shot('05_hunt.png');

  // 贴近怪物 + 锁定
  await page.evaluate(`(()=>{
    const m=__mh.monsters[0], h=__mh.hunter;
    const a=Math.atan2(h.pos.x-m.pos.x, h.pos.z-m.pos.z);
    h.pos.x=m.pos.x+Math.sin(a)*4.2; h.pos.z=m.pos.z+Math.cos(a)*4.2;
    __mh.cam.locked=m; __mh.cam.snap(h);
    return 1;
  })()`);
  await sleep(1500);
  await shot('06_lockon.png');

  // 攻击瞬间
  await page.evaluate("(()=>{__mh.input.tap('attack');return 1})()");
  await sleep(420);
  await shot('07_attack.png');
  await sleep(600);
  await shot('08_hit.png');

  // 设置界面
  await page.evaluate("(()=>{__mh.openSettings(()=>__mh.closePause());return 1})()");
  await sleep(1400);
  await shot('09_settings.png');
  await page.evaluate("(()=>{__mh.hud.closeMenu();return 1})()");
  await sleep(400);

  // 手机触屏布局（同样 16:9）
  const mpage = await browser.newPage();
  await mpage.setViewport({ width: 1920, height: 1080, hasTouch: true, isMobile: false });
  await mpage.goto('http://127.0.0.1:5173/?quality=high&nosave=1&touch=1', { waitUntil: 'load', timeout: 120000 });
  await mpage.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(2200);
  await mpage.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(2500);
  await mpage.screenshot({ path: path.join(SHOTS, '10_mobile_touch.png') });
  console.log('  截图 10_mobile_touch.png');
  await mpage.close();

  console.log('== 录屏帧 ==');
  const vp = await browser.newPage();
  await vp.setViewport({ width: 1280, height: 720 });
  await vp.goto('http://127.0.0.1:5173/?quality=medium&nosave=1&bot=1', { waitUntil: 'load', timeout: 120000 });
  await vp.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(1500);
  await vp.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(3000);
  // 让猎人贴着怪打，画面更有内容
  await vp.evaluate(`(()=>{
    const m=__mh.monsters[0], h=__mh.hunter;
    const a=Math.atan2(h.pos.x-m.pos.x, h.pos.z-m.pos.z);
    h.pos.x=m.pos.x+Math.sin(a)*3.4; h.pos.z=m.pos.z+Math.cos(a)*3.4;
    __mh.cam.locked=m;
    return 1;
  })()`);
  const N = 30 * 25; // 30 秒 × 25 帧
  const t0 = Date.now();
  for (let i = 0; i < N; i++) {
    const buf = await vp.screenshot({ type: 'jpeg', quality: 82 });
    fs.writeFileSync(path.join(FRAMES, `f${String(i).padStart(5, '0')}.jpg`), buf);
    if (i % 125 === 0) {
      const st = await vp.evaluate("(()=>({s:__mh.hunter.state,hp:Math.round(__mh.hunter.hp),mon:__mh.monsters.map(m=>Math.round(m.hp)+'/'+Math.round(m.maxHp)+':'+m.state)}))()");
      console.log('  帧 ' + i + ' / ' + N + '  ' + JSON.stringify(st) + '  ' + Math.round((Date.now() - t0) / 1000) + 's');
    }
  }
  await browser.close();
  console.log('帧数 = ' + fs.readdirSync(FRAMES).length + '，错误 ' + errs.length);
  if (errs.length) console.log(errs.slice(0, 5).join('\n'));
})();
