// 重拍商店实机截图（新 UI）：10 张 1920×1080，全部真实游戏画面
// 用有窗口 + 真实 GPU（d3d11）跑，画质和帧率最接近实机
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const EXE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT = 'D:\\WebGames\\WILDLANDS\\taptap_assets\\screenshots';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ensure(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }

// 贴到怪物旁边并锁定
const POSITION = `(()=>{
  const m=__mh.monsters[0], h=__mh.hunter;
  const a=Math.atan2(h.pos.x-m.pos.x, h.pos.z-m.pos.z);
  h.pos.x=m.pos.x+Math.sin(a)*4.0; h.pos.z=m.pos.z+Math.cos(a)*4.0;
  __mh.cam.locked=m; __mh.cam.snap(h);
  return 1;
})()`;

(async () => {
  ensure(OUT);
  const browser = await puppeteer.launch({
    executablePath: EXE,
    headless: false,
    args: [
      '--no-sandbox', '--use-angle=d3d11', '--enable-gpu-rasterization',
      '--window-size=1930,1180', '--window-position=0,0',
      '--hide-scrollbars', '--mute-audio', '--disable-features=Translate',
    ],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 120)));

  const shot = async (name) => {
    // 偶发 "UNKNOWN: unknown error, open"（文件系统/句柄抖动），重试三次
    let lastErr = null;
    for (let i = 0; i < 3; i++) {
      try {
        await page.screenshot({ path: path.join(OUT, name) });
        console.log('  ' + name);
        return;
      } catch (e) {
        lastErr = e;
        await sleep(1200);
      }
    }
    throw lastErr;
  };

  console.log('== 截图 ==');
  await page.goto('http://127.0.0.1:5173/?quality=high&nosave=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(3000);
  await shot('01_title.png');

  await page.evaluate("(()=>{__mh.toBoard();return 1})()");
  await sleep(1500);
  await shot('02_board.png');

  await page.evaluate("(()=>{__mh.openSmithy(()=>__mh.toBoard());return 1})()");
  await sleep(2200);
  await shot('03_smithy.png');

  await page.evaluate("(()=>{__mh.hud.closeMenu();__mh.toBoard();return 1})()");
  await sleep(900);
  await page.evaluate("(()=>{__mh.openVault(()=>__mh.toBoard());return 1})()");
  await sleep(1800);
  await shot('04_vault.png');

  await page.evaluate("(()=>{__mh.hud.closeMenu();__mh.startQuest('q1');return 1})()");
  await sleep(3000);
  await shot('05_hunt.png');

  await page.evaluate(POSITION);
  await sleep(1800);
  await shot('06_lockon.png');

  // 07：大剑蓄力斩 —— 蓄满三段后砍出的瞬间
  await page.evaluate(`(()=>{
    const h = __mh.hunter;
    h.setWeapon('gs', 1, 0);
    h.gsStage = 3;
    h._startGsCharge(3);
    h.chargeT = 1.9;
    h.chargeLv = 3;
    return 1;
  })()`);
  await sleep(900);
  await page.evaluate("(()=>{const h=__mh.hunter;h._pendingCharge=3;h.chargeDone=true;h._startAttack('gs_true',true);return 1})()");
  await sleep(620);
  await shot('07_attack.png');
  await sleep(700);
  await shot('08_hit.png');

  // 09：设置页
  await page.evaluate("(()=>{__mh.openSettings(()=>__mh.toBoard());return 1})()");
  await sleep(1600);
  await shot('09_settings.png');
  await page.evaluate("(()=>{__mh.hud.closeMenu();return 1})()");
  await sleep(500);

  // 10：手机端 UI（触屏层）
  const mpage = await browser.newPage();
  await mpage.setViewport({ width: 1920, height: 1080, hasTouch: true, isMobile: false });
  await mpage.goto('http://127.0.0.1:5173/?quality=high&nosave=1&touch=1', { waitUntil: 'load', timeout: 120000 });
  await mpage.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(2500);
  await mpage.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(3000);
  // 太刀开刃：给手机端也拍一张带气刃条的
  await mpage.evaluate(`(()=>{
    const h=__mh.hunter;
    h.setWeapon('ls', 2, 0);
    h.spiritLv=3; h.spiritT=12; h.spirit=0;
    h._refreshTrail();
    return 1;
  })()`);
  await sleep(1500);
  // 手机端这张也走重试
  let mobErr = null;
  for (let i = 0; i < 3; i++) {
    try {
      await mpage.screenshot({ path: path.join(OUT, '10_mobile_touch.png') });
      console.log('  10_mobile_touch.png');
      mobErr = null;
      break;
    } catch (e) {
      mobErr = e;
      await sleep(1200);
    }
  }
  await mpage.close();

  await browser.close();
  console.log('错误数 = ' + errs.length);
  if (errs.length) console.log(errs.slice(0, 5).join('\n'));
  if (mobErr) throw mobErr;
})().catch((e) => { console.log('ERR', String(e).slice(0, 300)); process.exit(1); });
