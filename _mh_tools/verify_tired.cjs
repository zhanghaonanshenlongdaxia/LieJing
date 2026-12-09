// 验证怪物疲惫 AI：耗尽耐力→疲惫站立流口水→不攻击→挨打伤害+30%→窗口随攻击延长→恢复后重新战斗
const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 900, height: 520 });
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));
  const S = (fn) => page.evaluate(fn);

  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&fast=4', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(1200);
  await S("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1500);

  // 贴到怪物旁边
  await S(`(()=>{const m=__mh.monsters[0],h=__mh.hunter;
    h.pos.x=m.pos.x+3.2;h.pos.z=m.pos.z+2.4;h.yaw=Math.atan2(m.pos.x-h.pos.x,m.pos.z-h.pos.z);h.invuln=999;return 1})()`);
  await sleep(800);

  // 1. 正常状态下挨一刀的伤害
  const normal = await S(`(()=>{const m=__mh.monsters[0];
    m.stamina=m.maxStamina; m.state='combat';
    const hp0=m.hp; m.takeHit({part:'body',power:100,dmgType:'sever',point:m.pos.clone(),dir:new (m.pos.constructor)(0,0,1),heavy:false,sharp:5});
    return +(hp0-m.hp).toFixed(1);})()`);
  say('正常状态 100 伤害 → 实际扣血', normal);

  // 2. 耗尽耐力 → 疲惫
  await S("(()=>{const m=__mh.monsters[0];m.stamina=0;m.state='combat';return 1})()");
  let tired = null;
  for (let i = 0; i < 20; i++) {
    await sleep(300);
    const st = await S("(()=>{const m=__mh.monsters[0];return {state:m.state,stam:Math.round(m.stamina),tiredT:+m.tiredT.toFixed(1)}})()");
    if (st.state === 'tired') { tired = st; break; }
  }
  say('耐力耗尽 →', tired);

  // 3. 疲惫时挨一刀的伤害 + 窗口延长
  const tiredHit = await S(`(()=>{const m=__mh.monsters[0];
    const hp0=m.hp; const t0=m.tiredT;
    m.takeHit({part:'body',power:100,dmgType:'sever',point:m.pos.clone(),dir:new (m.pos.constructor)(0,0,1),heavy:false,sharp:5});
    return {dmg:+(hp0-m.hp).toFixed(1), tiredBefore:+t0.toFixed(2), tiredAfter:+m.tiredT.toFixed(2)};})()`);
  say('疲惫时 100 伤害 → 扣血 / 窗口变化', tiredHit);

  // 4. 疲惫期间怪物不攻击（猎人血量不掉、状态一直是 tired）
  const hpBefore = await S("(()=>Math.round(__mh.hunter.hp))()");
  await sleep(4000);
  const during = await S("(()=>{const m=__mh.monsters[0];return {state:m.state,monsterHp:Math.round(m.hp),hunterHp:Math.round(__mh.hunter.hp),stam:Math.round(m.stamina)}})()");
  say('疲惫 4 秒中（猎人血量应不变，怪物仍疲惫）', { before: hpBefore, ...during });

  // 5. 恢复后重新战斗
  let back = null;
  for (let i = 0; i < 40; i++) {
    await sleep(400);
    const st = await S("(()=>{const m=__mh.monsters[0];return {state:m.state,stam:Math.round(m.stamina)}})()");
    if (st.state !== 'tired') { back = st; break; }
  }
  say('恢复后状态', back);

  console.log('--- logs (' + logs.length + ')');
  console.log(logs.slice(0, 6).join('\n'));
  await browser.close();
})();
