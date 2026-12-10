// 验证两处修正：
//  A) 气刃：充能满了**不会**自动升级，要按特殊键开刃；开刃后随时间掉一级
//  B) 怪兽打不到人：站到脖子下面（贴身）时近身招式必须能打中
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
  await sleep(1500);
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(2000);

  // ---------------------------------------------------------- A1. 充能满不自动升级
  const noAuto = await page.evaluate(`(()=>{
    const h = __mh.hunter;
    h.setWeapon('ls', 0, 0);
    h.spiritLv = 0; h.spirit = 1; h.spiritT = 0;
    return new Promise((res) => setTimeout(() => res({
      等级: h.spiritLv, 充能: +h.spirit.toFixed(2), 剩余: +h.spiritT.toFixed(1),
      结论: h.spiritLv === 0 ? '充能满但没有自动升级（正确）' : '又自动升级了（错）',
    }), 1800));
  })()`);
  say('A1 充能满', noAuto);

  // ---------------------------------------------------------- A2. 按特殊键开刃
  const open = await page.evaluate(`(()=>{
    const h = __mh.hunter;
    h.spirit = 1; h.spiritLv = 0;
    h._attackInput('special', false);
    return new Promise((res) => setTimeout(() => res({
      等级: h.spiritLv, 充能: +h.spirit.toFixed(2), 剩余: +h.spiritT.toFixed(1),
      招式: h.move ? h.move.id : null,
      伤害倍率: +(h.spiritMul || 1).toFixed(2),
    }), 800));
  })()`);
  say('A2 按特殊键开刃', open);

  // ---------------------------------------------------------- A3. 等级越高掉得越快
  const decay = await page.evaluate(`(()=>{
    const h = __mh.hunter;
    const T = [0, 45, 28, 16];
    const out = {};
    for (const lv of [1, 2, 3]) {
      h.spiritLv = lv; h.spiritT = T[lv];
      out['lv' + lv] = { 设定维持秒: T[lv], 降一级后剩余: T[lv - 1] || 0 };
    }
    // 实际掉级：等级 3 时间归零 → 应掉到 2 并重置为 28 秒
    h.spiritLv = 3; h.spiritT = 0.02;
    return new Promise((res) => setTimeout(() => {
      out['实际掉级'] = { 等级: h.spiritLv, 剩余: +h.spiritT.toFixed(1) };
      res(out);
    }, 1500));
  })()`);
  say('A3 维持时间', decay);

  // ---------------------------------------------------------- B. 站脖子下面能不能被打到
  const hit = await page.evaluate(`(()=>{
    const m = __mh.monsters[0], h = __mh.hunter;
    m.yaw = 0;
    // 站到怪的正前方 1.5m（脖子下面）
    h.pos.set(m.pos.x + Math.sin(0) * 1.5, m.pos.y, m.pos.z + Math.cos(0) * 1.5);
    h.yaw = 0;
    const nearD = +Math.hypot(h.pos.x - m.pos.x, h.pos.z - m.pos.z).toFixed(2);
    const bite = m.attacks.bite.hits[0];
    const claw = m.attacks.clawSwipe ? m.attacks.clawSwipe.hits[0] : null;
    const sweep = m.attacks.tailSweep.hits[0];
    const r = {
      玩家到怪中心距离: nearD,
      怪身体半径: +m.radius.toFixed(2),
      咬击命中: m._hitTest(bite, h),
      爪击命中: claw ? m._hitTest(claw, h) : '无此招',
      横扫命中: m._hitTest(sweep, h),
    };
    // 再测远一点（3.5m，正常站位）应该不贴身判定
    h.pos.set(m.pos.x + Math.sin(0) * 3.5, m.pos.y, m.pos.z + Math.cos(0) * 3.5);
    r['3_5米处咬击'] = m._hitTest(bite, h);
    r['3_5米处横扫'] = m._hitTest(sweep, h);
    return r;
  })()`);
  say('B 贴身命中判定', hit);

  say('页面错误', errs.slice(0, 5));
  await browser.close();
})().catch((e) => {
  console.log('ERR', String(e).slice(0, 300));
  process.exit(1);
});
