// 实机宣传片 v2：怪物定住不动，猎人完整展示三把武器的招式
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const EXE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = 'D:\\WebGames\\WILDLANDS\\shots\\trailer2';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function ensure(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }

(async () => {
  ensure(ROOT);
  const browser = await puppeteer.launch({
    executablePath: EXE, headless: false,
    args: ['--no-sandbox', '--use-angle=d3d11', '--enable-gpu-rasterization',
      '--window-size=1936,1120', '--window-position=0,0', '--hide-scrollbars', '--mute-audio'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });
  page.on('pageerror', (e) => console.log('[pageerror] ' + e.message));
  await page.goto('http://127.0.0.1:5173/?quality=high&nosave=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(2000);
  await page.evaluate("(()=>{const o=__mh.save.options;o.gfx.motion=0;o.gfx.bloom=0;o.gfx.dof=0;__mh.applyQuality();__mh.bot={update(){}};return 1})()");
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(3000);
  await page.evaluate("(()=>{document.querySelector('.hud').style.display='none';return 1})()");

  const S = (fn, arg) => page.evaluate(fn, arg);

  // 怪物保持"疲惫"状态：耗尽耐力后站着流口水、不还手，玩家可以尽情输出
  // （用的是游戏里真实的疲惫状态，不是把模型定住）
  await S(`(()=>{
    const g = __mh, m = g.monsters[0];
    window.__pin = { x: m.home.x, z: m.home.z };
    const hold = () => {
      // 保持在原位 + 一直处于疲惫（耐力归零就不会爬起来）
      m.pos.x = window.__pin.x; m.pos.z = window.__pin.z;
      m.vel.set(0, 0, 0);
      if (m.state !== 'tired') { m.state = 'tired'; m.stateT = 0; m.tiredT = 30; m.move = null; m.atk = null; }
      m.stamina = 0;
      m.tiredT = 30;
      requestAnimationFrame(hold);
    };
    requestAnimationFrame(hold);
    const cam = () => {
      const c = g.cam, h = g.hunter, m = g.monsters[0];
      const DIST = 6.2, PITCH = 0.42;
      const fx = h.pos.x + (m.pos.x - h.pos.x) * 0.4;
      const fz = h.pos.z + (m.pos.z - h.pos.z) * 0.4;
      const base = Math.atan2(m.pos.x - h.pos.x, m.pos.z - h.pos.z);
      let bestYaw = base, best = -1e9;
      const cp = Math.cos(PITCH), sp = Math.sin(PITCH);
      for (const off of [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8]) {
        const y = base + off;
        const cx = fx - Math.sin(y) * cp * DIST;
        const cz = fz - Math.cos(y) * cp * DIST;
        const clear = (1.3 + sp * DIST) - g.world.heightAt(cx, cz);
        const score = Math.min(clear, 3.5) - Math.abs(off) * 0.15; // 同等净空时优先正后方
        if (clear > 1.0 && score > best) { best = score; bestYaw = y; }
      }
      c.locked = null;
      c.focus.set(fx, 1.3, fz);
      c.yaw = bestYaw; c.dist = DIST; c.pitch = PITCH;
      c.trauma = 0;
      requestAnimationFrame(cam);
    };
    requestAnimationFrame(cam);
    return 1;
  })()`);

  // 录制器
  let recording = false;
  let looping = true;
  let frameNo = 0;
  let dir = null;
  const cap = (async () => {
    let last = 0;
    while (looping) {
      const now = Date.now();
      if (recording && now - last >= 33) {
        last = now;
        const buf = await page.screenshot({ type: 'jpeg', quality: 92 });
        fs.writeFileSync(path.join(dir, `f${String(frameNo).padStart(4, '0')}.jpg`), buf);
        frameNo++;
      } else {
        await sleep(10);
      }
    }
  })();

  async function startRec(name) {
    dir = path.join(ROOT, name); ensure(dir); frameNo = 0; recording = true;
  }
  async function stopRec() { recording = false; await new Promise((r) => setTimeout(r, 200)); console.log('  ' + path.basename(dir) + ' ' + frameNo + ' 帧'); }

  // 摆位：猎人站在怪物侧面（避免正面穿模），留出挥砍空间
  async function stage(weapon, tier, gap = 4.4, ang = 2.35) {
    await S(`(()=>{
      const g=__mh, m=g.monsters[0], h=g.hunter;
      h.setWeapon(${JSON.stringify(weapon)}, ${tier}, 0);
      h.state='move'; h.move=null; h.comboT=0; h.invuln=999; h.hp=h.maxHp; h.stamina=h.maxStamina;
      h.sharp=h.sharpMax; h.spirit=3; h.spiritLv=0;
      window.__pin.x=m.home.x; window.__pin.z=m.home.z;
      m.pos.x=window.__pin.x; m.pos.z=window.__pin.z;
      // 怪物面朝 +z，猎人站在它的右侧（90°），这样镜头是从猎人背后看怪物的侧身
      m.yaw = 0;
      h.pos.x=m.pos.x+Math.sin(${ang})*${gap}; h.pos.z=m.pos.z+Math.cos(${ang})*${gap};
      h.yaw=Math.atan2(m.pos.x-h.pos.x,m.pos.z-h.pos.z);
      g.cam.locked=m; g.cam.snap(h);
      return 1;
    })()`);
    await sleep(1400);
  }

  const waitIdle = async (max = 4000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < max) {
      const s = await S("(()=>__mh.hunter.state)()");
      if (s === 'move') return true;
      await sleep(80);
    }
    return false;
  };

  // ---------- 大剑：三段蓄力斩 + 收刀 ----------
  console.log('大剑');
  await stage('gs', 4);
  await startRec('a_greatsword');
  await sleep(900);
  for (let seg = 0; seg < 3; seg++) {
    await S("(()=>{__mh.input.hold('attack',true);return 1})()");
    await sleep(seg === 2 ? 1900 : 1200);      // 第三段蓄满到 3 层
    await S("(()=>{__mh.input.hold('attack',false);return 1})()");
    await waitIdle(4000);
    await sleep(500);
  }
  await sleep(700);
  await stopRec();

  // ---------- 太刀：连段 + 三档开刃 ----------
  console.log('太刀');
  await stage('ls', 4);
  await startRec('b_longsword');
  await sleep(700);
  // 攒气刃：连打三下
  for (let i = 0; i < 4; i++) {
    await S("(()=>{__mh.input.tap('attack');return 1})()");
    await waitIdle(3000);
    await sleep(320);
  }
  for (const lv of [3, 2, 1]) {
    await S(`(()=>{const h=__mh.hunter;h.spiritLv=${lv};h.spirit=3;h.spiritTimer=90;return 1})()`);
    await sleep(320);
    await S("(()=>{__mh.input.tap('special');return 1})()");
    await waitIdle(3000);
    await sleep(650);
  }
  await sleep(600);
  await stopRec();

  // ---------- 双刀：连段 + 两个方向的搓背 ----------
  console.log('双刀');
  await stage('db', 4);
  await startRec('c_dualblade');
  await sleep(700);
  for (let i = 0; i < 4; i++) {
    await S("(()=>{__mh.input.tap('attack');return 1})()");
    await waitIdle(3000);
    await sleep(300);
  }
  // 搓背：往后拉 = 尾到头
  await S("(()=>{__mh.input.setMove(0,-0.95);return 1})()");
  await sleep(420);
  await S("(()=>{__mh.input.hold('attack',true);return 1})()");
  await sleep(620);
  await S("(()=>{__mh.input.hold('attack',false);return 1})()");
  await waitIdle(3000);
  await sleep(700);
  // 搓背：往前推 = 头到尾
  await S("(()=>{__mh.input.setMove(0,0.95);return 1})()");
  await sleep(420);
  await S("(()=>{__mh.input.hold('attack',true);return 1})()");
  await sleep(620);
  await S("(()=>{__mh.input.hold('attack',false);return 1})()");
  await waitIdle(3000);
  await sleep(700);
  await S("(()=>{__mh.input.setMove(null,null);return 1})()");
  await sleep(400);
  await stopRec();

  // ---------- 收尾：猎人站在怪物前 ----------
  console.log('收尾');
  await stage('gs', 4, 5.6, 2.6);
  await startRec('d_finale');
  await sleep(2600);
  await stopRec();

  await browser.close();
  looping = false;
  await cap;
  console.log('采集完成');
})();
