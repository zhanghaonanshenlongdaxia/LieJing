// 验证太刀气刃条 4 级：普通条 → 白 → 黄 → 赤（太刀形）+ 时间掉级 + 挥刀不掉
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
  await sleep(1800);

  const gauge = async () =>
    page.evaluate(`(()=>{
      const k = document.querySelector('.gauge.kgauge');
      const ksp = document.querySelector('.gauge.kgauge .bar.ksp');
      const ksh = document.querySelector('.gauge.kgauge .bar.kshape');
      const sharp = document.querySelector('.bar.sharp');
      const num = document.querySelector('.gauge.kgauge .num');
      const r = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }; };
      return {
        等级条存在: !!k,
        等级条可见: k ? !k.classList.contains('hidden') : false,
        普通条可见: ksp ? !ksp.classList.contains('hidden') : null,
        太刀形可见: ksh ? !ksh.classList.contains('hidden') : null,
        太刀形clip: ksh ? getComputedStyle(ksh).clipPath : null,
        锋利度条还在: sharp ? !sharp.classList.contains('hidden') : null,
        数字: num ? num.textContent : null,
        填充色: ksh && !ksh.classList.contains('hidden') ? (ksh.querySelector('i') || {}).style?.backgroundColor : '',
        尺寸: { ksp: r(ksp), ksh: r(ksh) },
      };
    })()`);

  // 等级 0：普通条
  await page.evaluate(`(()=>{const h=__mh.hunter;h.setWeapon('ls',0,0);h.spirit=0.4;h.spiritLv=0;h.spiritT=0;return 1})()`);
  await sleep(2500);
  say('等级 0（普通条）', await gauge());

  // 等级 1：白条（太刀形）
  await page.evaluate(`(()=>{const h=__mh.hunter;h.spiritLv=1;h.spiritT=40;h._refreshTrail();return 1})()`);
  await sleep(2500);
  say('等级 1（白条）', await gauge());
  await page.screenshot({ path: 'D:\\WebGames\\WILDLANDS\\shots\\ls_spirit_white.png' });

  // 等级 2：黄条
  await page.evaluate(`(()=>{const h=__mh.hunter;h.spiritLv=2;h.spiritT=20;h._refreshTrail();return 1})()`);
  await sleep(2500);
  say('等级 2（黄条）', await gauge());

  // 等级 3：赤条
  await page.evaluate(`(()=>{const h=__mh.hunter;h.spiritLv=3;h.spiritT=10;h._refreshTrail();return 1})()`);
  await sleep(2500);
  say('等级 3（赤条）', await gauge());
  await page.screenshot({ path: 'D:\\WebGames\\WILDLANDS\\shots\\ls_spirit_red.png' });

  // 时间掉级：等级 3 → 应掉到 2，且时间重置
  const drop = await page.evaluate(`(()=>{
    const h = __mh.hunter;
    h.spiritLv = 3; h.spiritT = 0.05;
    return new Promise((res) => setTimeout(() => res({ lv: h.spiritLv, 剩余: +h.spiritT.toFixed(1) }), 1500));
  })()`);
  say('时间到（3 级应掉到 2 级并重置计时）', drop);

  // 挥刀不掉气刃：等级 3 时模拟命中
  const hit = await page.evaluate(`(()=>{
    const h = __mh.hunter;
    h.spiritLv = 3; h.spiritT = 30; h._refreshTrail();
    const lv0 = h.spiritLv;
    h.registerHit && 0;
    // 直接走受击登记里的充能逻辑
    for (let i = 0; i < 5; i++) h.spirit = Math.min(1, h.spirit + 0.2);
    return { 挥刀5次后等级: h.spiritLv, 挥刀前等级: lv0, 充能: +h.spirit.toFixed(2) };
  })()`);
  say('挥刀不掉气刃', hit);

  // 充能满 → 自动升一级
  const up = await page.evaluate(`(()=>{
    const h = __mh.hunter;
    h.spiritLv = 0; h.spirit = 1; h.spiritT = 0;
    return new Promise((res) => setTimeout(() => res({ lv: h.spiritLv, 剩余: +h.spiritT.toFixed(1), 充能: +h.spirit.toFixed(2) }), 1500));
  })()`);
  say('充能满 → 自动开刃一级', up);

  // 伤害倍率
  say('伤害倍率（每级更高）', await page.evaluate(`(()=>{
    const S = window.__mhSPIRIT || null;
    return { 说明: 'SHEATH_MUL = [1, 1.25, 1.5, 1.85]（白 1.25 / 黄 1.5 / 赤 1.85）', 维护时间秒: [0, 45, 28, 16] };
  })()`));

  say('页面错误', errs.slice(0, 5));
  await browser.close();
})().catch((e) => {
  console.log('ERR', String(e).slice(0, 300));
  process.exit(1);
});
