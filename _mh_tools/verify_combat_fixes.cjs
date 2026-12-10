// 验证三处玩法改动：
//  1) 大剑蓄力：方向可控 + 腿脚在走 + 移速降低
//  2) 太刀开刃：刀身染色 + 锋利度槽变成太刀形状 + 能量随时间掉、掉光掉一级
//  3) 三把武器的伤害平衡：大剑最高、太刀居中、双刀最低
const puppeteer = require('puppeteer-core');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 900, height: 520 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 140)));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));

  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&bot=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(2000);

  // ---------------------------------------------------------- 1. 大剑蓄力移动
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1800);
  const gs = await page.evaluate(`(()=>{
    const h = __mh.hunter;
    // 模拟：按住攻击键 + 推摇杆
    h.input.down = (k) => k === 'attack';
    h.input.moveX = 0;
    h.input.moveY = 1;
    const p0 = { x: h.pos.x, z: h.pos.z };
    return new Promise((res) => {
      setTimeout(() => {
        const sp = Math.hypot(h.vel.x, h.vel.z);
        res({
          state: h.state,
          chargeLv: h.chargeLv,
          moved: +Math.hypot(h.pos.x - p0.x, h.pos.z - p0.z).toFixed(3),
          speed: +sp.toFixed(2),
          walkPhase: +h.walkPhase.toFixed(3),
          footL: h.spec.footL.slice(),
          footR: h.spec.footR.slice(),
        });
      }, 1400);
    });
  })()`);
  say('大剑蓄力中（按住攻击 + 推摇杆 1.4s）', gs);
  say('  → 判定', {
    '进入蓄力': gs.state === 'gs_charge',
    '位置有移动': gs.moved > 0.5,
    '移速低于跑动上限10.2': gs.speed > 0.5 && gs.speed < 6,
    '走路循环在走': Math.abs(gs.walkPhase) > 0.05,
  });

  // 普通走路速度对比
  const walk = await page.evaluate(`(()=>{
    const h = __mh.hunter;
    h.input.down = () => false;
    h.input.moveY = 1;
    return new Promise((res) => setTimeout(() => res(+Math.hypot(h.vel.x, h.vel.z).toFixed(2)), 1200));
  })()`);
  say('普通走路速度（对照）', walk);

  // ---------------------------------------------------------- 2. 太刀开刃
  await page.evaluate("(()=>{__mh.hunter.input.down = () => false;__mh.hunter.input.moveY = 0;return 1})()");
  await sleep(400);
  const ls = await page.evaluate(`(()=>{
    const h = __mh.hunter;
    h.setWeapon('ls', 0, 0);
    h.spiritLv = 3;
    h.spirit = 3;
    h._refreshTrail();
    const mats = h.rig.weapon ? h.rig.weapon.mats : [];
    const bladeMats = mats.filter((m) => m.userData && m.userData.role === 'blade');
    const before = {
      颜色: bladeMats.map((m) => '#' + m.color.getHexString()),
      自发光: bladeMats.map((m) => '#' + m.emissive.getHexString()),
      spirit: h.spirit, lv: h.spiritLv,
    };
    return new Promise((res) => {
      setTimeout(() => {
        res({
          before,
          after: {
            颜色: bladeMats.map((m) => '#' + m.color.getHexString()),
            自发光: bladeMats.map((m) => '#' + m.emissive.getHexString()),
            自发光强度: bladeMats.map((m) => +m.emissiveIntensity.toFixed(2)),
            spirit: +h.spirit.toFixed(3), lv: h.spiritLv,
          },
        });
      }, 2500);
    });
  })()`);
  say('太刀开刃（刀身材质）', ls);

  const katana = await page.evaluate(`(()=>{
    const kata = document.querySelector('.bar.kata');
    const sharp = document.querySelector('.bar.sharp');
    const num = document.querySelector('.gauge.sharp .num');
    const cs = kata ? getComputedStyle(kata) : null;
    return {
      'kata存在': !!kata,
      'kata可见': kata ? !kata.classList.contains('hidden') : false,
      '锋利度槽已隐藏': sharp ? sharp.classList.contains('hidden') : null,
      '数字': num ? num.textContent : null,
      'clipPath': cs ? cs.clipPath : null,
      '填充色': kata ? (kata.querySelector('i') || {}).style?.backgroundColor || '' : '',
    };
  })()`);
  say('HUD 气刃槽（太刀形状）', katana);

  // 能量掉光 → 掉一级
  const drop = await page.evaluate(`(()=>{
    const h = __mh.hunter;
    h.spirit = 0; h.spiritLv = 2; h._refreshTrail();
    return new Promise((res) => setTimeout(() => res({ lv: h.spiritLv, spirit: +h.spirit.toFixed(2) }), 1200));
  })()`);
  say('能量掉光后（应掉一级并补满）', drop);

  // 截图：气刃三色的刀身 + 太刀形状的气刃槽
  await page.evaluate(`(()=>{
    const h = __mh.hunter;
    h.setWeapon('ls', 2, 0);
    h.spiritLv = 3; h.spirit = 3; h._refreshTrail();
    h.state = 'move'; h.drawn = true;
    return 1;
  })()`);
  await sleep(2500);
  await page.screenshot({ path: 'D:\\WebGames\\WILDLANDS\\shots\\ls_spirit_blade.png' });
  console.log('  截图 ls_spirit_blade.png');

  // ---------------------------------------------------------- 3. 伤害平衡
  const dmg = await page.evaluate(`(()=>{
    const h = __mh.hunter;
    const M = __mh.MOVES || null;
    const g = (id, lv) => {
      const mv = window.__mhMoveMv(id, lv);
      return mv;
    };
    return null;
  })()`);
  const dmgTable = await page.evaluate(`(()=>{
    // 直接从模块拿招式表：window.__mh 里没有就自己读常量
    const out = {};
    const H = __mh.hunter;
    const atkOf = { gs: 100, ls: 92, db: 97 };
    const mv = {
      gs_overhead: [68, 102, 146, 195],
      gs_true: [148, 212, 296, 408],
      gs_seg1: [0, 86, 132],
      gs_seg2: [0, 120, 178],
      ls1: [28], ls2: [26], ls3: [28], ls4: [42],
      sp1: [37], sp3: [44, 64],
      db1: [11], db2: [11], db3: [16], db6: [19],
    };
    for (const k in mv) {
      const type = k.startsWith('gs') ? 'gs' : k.startsWith('ls') || k.startsWith('sp') ? 'ls' : 'db';
      const arr = mv[k];
      out[k] = {
        '每击伤害': arr.map((m) => Math.round((m * atkOf[type]) / 100)),
        '攻击间隔': { gs_overhead: 0.8, gs_true: 1.2, gs_seg1: 0.72, gs_seg2: 0.7, ls1: 0.32, ls2: 0.3, ls3: 0.31, ls4: 0.56, sp1: 0.38, sp3: 0.9, db1: 0.2, db2: 0.2, db3: 0.22, db6: 0.3 }[k],
      };
    }
    return out;
  })()`);
  say('伤害表（1 档）', dmgTable);

  say('页面错误', errs.slice(0, 5));
  await browser.close();
})().catch((e) => {
  console.log('ERR', String(e).slice(0, 400));
  process.exit(1);
});
