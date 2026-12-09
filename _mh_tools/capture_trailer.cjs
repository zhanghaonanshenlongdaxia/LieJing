// 宣传片素材采集 v3：关运动模糊 + 自动挑不穿地的机位
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const EXE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = 'D:\\WebGames\\WILDLANDS\\shots\\trailer';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function ensure(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }

(async () => {
  ensure(ROOT);
  const browser = await puppeteer.launch({ executablePath: EXE, headless: false, args: ['--no-sandbox', '--use-angle=d3d11', '--enable-gpu-rasterization', '--window-size=1936,1120', '--window-position=0,0', '--hide-scrollbars', '--mute-audio'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });
  page.on('pageerror', (e) => console.log('[pageerror] ' + e.message));
  await page.goto('http://127.0.0.1:5173/?quality=high&nosave=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(2000);
  // 关掉运动模糊（高画质默认开，攻击时会把画面抹花）
  await page.evaluate("(()=>{const o=__mh.save.options;o.gfx.motion=0;o.gfx.bloom=0;o.gfx.dof=0;__mh.applyQuality();__mh.bot={update(){}};return 1})()");
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(3000);
  await page.evaluate("(()=>{document.querySelector('.hud').style.display='none';return 1})()");

  // 相机：用游戏自带的锁定镜头（手动摆位在这块地形里会被埋进地下）
  await page.evaluate(`(()=>{
    const g = __mh;
    const apply = () => { g.cam.locked = g.monsters[0]; g.cam.trauma = 0; requestAnimationFrame(apply); };
    requestAnimationFrame(apply);
    return 1;
  })()`);

  const S = (fn, arg) => page.evaluate(fn, arg);
  async function capture(dir, seconds, fps = 30) {
    const d = path.join(ROOT, dir); ensure(d);
    const n = Math.round(seconds * fps);
    for (let i = 0; i < n; i++) {
      fs.writeFileSync(path.join(d, `f${String(i).padStart(4, '0')}.jpg`), await page.screenshot({ type: 'jpeg', quality: 92 }));
    }
    console.log('  ' + dir + ' ' + n + ' 帧');
  }
  async function stage({ weapon, tier, gap = 5.0, dist = 7, pitch = 0.34, fy = 1.35, fz = 0.45, side = 1.45 }) {
    await S(`(()=>{
      const g=__mh, m=g.monsters[0], h=g.hunter;
      h.setWeapon(${JSON.stringify(weapon)}, ${tier}, 0);
      h.state='move'; h.move=null; h.comboT=0; h.invuln=999; h.hp=h.maxHp; h.stamina=h.maxStamina;
      m.pos.x = m.home.x; m.pos.z = m.home.z; m.hp = m.maxHp; m.state='combat'; m.stamina=m.maxStamina;
      const a = 2.0;
      h.pos.x = m.pos.x + Math.sin(a)*${gap}; h.pos.z = m.pos.z + Math.cos(a)*${gap};
      h.yaw = Math.atan2(m.pos.x-h.pos.x, m.pos.z-h.pos.z);
      m.yaw = Math.atan2(h.pos.x-m.pos.x, h.pos.z-m.pos.z);
      g.cam.locked = m; g.cam.snap(h);
      return 1;
    })()`);
    await sleep(1600);
  }

  console.log('场景1 对峙');
  await stage({ weapon: 'gs', tier: 4, gap: 8, dist: 9, pitch: 0.36, fy: 1.5, fz: 0.5 });
  await capture('s1_wide', 3.0);

  console.log('场景2 大剑拖刀蓄力 → 真·蓄力斩');
  await stage({ weapon: 'gs', tier: 4, gap: 4.6, dist: 6.2, pitch: 0.3, fy: 1.25, fz: 0.45 });
  await S("(()=>{__mh.input.hold('attack',true);return 1})()");
  await sleep(1100);
  await capture('s2_charge', 1.8);
  await S("(()=>{__mh.input.hold('attack',false);return 1})()");
  await sleep(170);
  await capture('s2_slash', 1.6);
  await sleep(600);

  console.log('场景3 太刀开刃');
  await stage({ weapon: 'ls', tier: 4, gap: 4.2, dist: 5.8, pitch: 0.28, fy: 1.25, fz: 0.45, side: -1.45 });
  await S("(()=>{const h=__mh.hunter;h.spiritLv=3;h.spirit=3;h.spiritTimer=90;return 1})()");
  await sleep(700);
  await capture('s3_wind', 0.5);
  await S("(()=>{__mh.input.tap('special');return 1})()");
  await sleep(130);
  await capture('s3_sheathe', 1.7);
  await sleep(700);
  await S("(()=>{const h=__mh.hunter;h.spiritLv=2;h.spirit=3;h.spiritTimer=90;h.state='move';h.move=null;return 1})()");
  await sleep(500);
  await S("(()=>{__mh.input.tap('special');return 1})()");
  await sleep(130);
  await capture('s3_sheathe2', 1.3);
  await sleep(500);

  console.log('场景4 双刀搓背');
  await stage({ weapon: 'db', tier: 4, gap: 4.0, dist: 5.6, pitch: 0.26, fy: 1.2, fz: 0.45, side: 1.25 });
  await S("(()=>{__mh.input.setMove(0,-0.95);return 1})()");
  await sleep(400);
  await S("(()=>{__mh.input.hold('attack',true);return 1})()");
  await sleep(450);
  await capture('s4_drag', 0.8);
  await S("(()=>{__mh.input.hold('attack',false);return 1})()");
  await sleep(130);
  await capture('s4_slash', 1.6);
  await S("(()=>{__mh.input.setMove(null,null);return 1})()");
  await sleep(500);

  console.log('场景5 怪物咆哮');
  await stage({ weapon: 'gs', tier: 4, gap: 7, dist: 7.5, pitch: 0.3, fy: 1.7, fz: 0.5, side: 0.5 });
  await S("(()=>{const m=__mh.monsters[0];m.state='notice';m.stateT=0;m.roarDone=false;return 1})()");
  await capture('s5_roar', 2.2);

  await browser.close();
  console.log('采集完成');
})();
