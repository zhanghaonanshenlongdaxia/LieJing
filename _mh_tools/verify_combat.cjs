// 验证新增战斗机制：大剑三段蓄力/真蓄力斩、大剑格挡掉锋利度、太刀开刃三色、双刀搓背两向、怪物耐力与饥饿
const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 1000, height: 560 });
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));

  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&touch=1&fast=8', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(1200);
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1500);
  const S = (fn) => page.evaluate(fn);

  // ---------- 1. 大剑三段蓄力：按住→蓄力→松手砍出→撤步→再蓄 ----------
  await S("(()=>{__mh.hunter.setWeapon('gs',0,0);return 1})()");
  await sleep(400);
  await S("(()=>{__mh.input.hold('attack',true);return 1})()");
  let seen = [];
  for (let i = 0; i < 12; i++) {
    await sleep(250);
    const st = await S("(()=>({lv:__mh.hunter.chargeLv,stage:__mh.hunter.gsStage,state:__mh.hunter.state,move:__mh.hunter.move&&__mh.hunter.move.id}))()");
    seen.push(`${st.state}/lv${st.lv}/段${st.stage}`);
    if (st.lv >= 2) break;
  }
  say('大剑按住蓄力过程', seen.join(' → '));
  say('是否进入拖刀蓄力 gs_charge', seen.some((s) => s.startsWith('gs_charge')));
  say('蓄力时是否原地不动', await S("(()=>({vx:+__mh.hunter.vel.x.toFixed(2),vz:+__mh.hunter.vel.z.toFixed(2),state:__mh.hunter.state}))()"));
  await S("(()=>{__mh.input.hold('attack',false);return 1})()");
  await sleep(300);
  say('松手砍出（应是 gs_seg1）', await S("(()=>({move:__mh.hunter.move&&__mh.hunter.move.id,lv:__mh.hunter.chargeLv,state:__mh.hunter.state}))()"));
  await sleep(600);
  say('砍完后（撤步 → 下一段是第2段）', await S("(()=>({state:__mh.hunter.state,stage:__mh.hunter.gsStage}))()"));
  // 第二段：继续按住
  await S("(()=>{__mh.input.hold('attack',true);return 1})()");
  await sleep(900);
  say('第二段蓄力', await S("(()=>({state:__mh.hunter.state,stage:__mh.hunter.gsStage,lv:__mh.hunter.chargeLv}))()"));
  await S("(()=>{__mh.input.hold('attack',false);return 1})()");
  await sleep(300);
  say('第二段砍出（应是 gs_seg2）', await S("(()=>({move:__mh.hunter.move&&__mh.hunter.move.id,lv:__mh.hunter.chargeLv}))()"));
  await sleep(600);
  await S("(()=>{__mh.input.hold('attack',true);return 1})()");
  await sleep(1400);
  say('第三段蓄力（应能到 3 层）', await S("(()=>({state:__mh.hunter.state,stage:__mh.hunter.gsStage,lv:__mh.hunter.chargeLv}))()"));
  await S("(()=>{__mh.input.hold('attack',false);return 1})()");
  await sleep(300);
  say('第三段砍出（应是 gs_true）', await S("(()=>({move:__mh.hunter.move&&__mh.hunter.move.id,lv:__mh.hunter.chargeLv}))()"));
  await sleep(1000);

  // ---------- 2. 大剑格挡：挡下伤害 + 掉锋利度 ----------
  await S("(()=>{const h=__mh.hunter;h.state='move';h.sharp=h.sharpMax;h.sharp0=h.sharp;h.hp=h.maxHp;__mh.input.hold('special',true);return 1})()");
  await sleep(700);
  say('按住特殊键 → 状态', await S("(()=>({state:__mh.hunter.state,blocking:__mh.hunter.blocking}))()"));
  const blocked = await S(`(()=>{const h=__mh.hunter;const hp0=h.hp;const sh0=h.sharp;
    h.takeHit({dmg:100, from:{x:h.pos.x+3,z:h.pos.z}});
    return {hp0,hp1:h.hp,sh0,sh1:h.sharp,dmgTaken:+(hp0-h.hp).toFixed(1),sharpLost:+(sh0-h.sharp).toFixed(1)};})()`);
  say('格挡结果（伤害/掉锋利度）', blocked);
  await S("(()=>{__mh.input.hold('special',false);return 1})()");
  await sleep(500);
  say('松手后状态', await S("(()=>__mh.hunter.state)()"));

  // ---------- 3. 太刀开刃（三色三档） ----------
  for (const lv of [1, 2, 3]) {
    await S(`(()=>{const h=__mh.hunter;h.setWeapon('ls',0,0);h.state='move';h.spiritLv=${lv};h.spirit=3;h.spiritTimer=45;return 1})()`);
    await sleep(300);
    await S(`(()=>{__mh.input.tap('special');return 1})()`);
    await sleep(200);
    say(`太刀开刃 气刃等级 ${lv}`, await S("(()=>({move:__mh.hunter.move&&__mh.hunter.move.id,mul:__mh.hunter.sheatheMul,color:__mh.hunter.sheatheColor,lvNow:__mh.hunter.spiritLv}))()"));
    await sleep(1200);
  }

  // ---------- 4. 双刀搓背（推摇杆 = 头到尾 / 拉摇杆 = 尾到头） ----------
  for (const [label, my] of [['推(头到尾)', 0.9], ['拉(尾到头)', -0.9]]) {
    await S("(()=>{const h=__mh.hunter;h.setWeapon('db',0,0);h.state='move';h.move=null;h.comboT=0;__mh.cam.yaw=h.yaw;return 1})()");
    await sleep(900);
    await S("(()=>{const h=__mh.hunter;h.setWeapon('db',0,0);h.state='move';h.move=null;h.comboT=0;return 1})()");
    await sleep(300);
    await S(`(()=>{__mh.input.setMove(0,${my});return 1})()`);
    await sleep(400);
    await S("(()=>{__mh.hunter.setWeapon('db',0,0);__mh.hunter.rate=0.12;return 1})()");
    await sleep(200);
    await S("(()=>{__mh.input.hold('attack',true);return 1})()");
    await sleep(500);
    const st = await S("(()=>({state:__mh.hunter.state,dir:__mh.hunter._dragDir}))()");
    await S("(()=>{__mh.input.hold('attack',false);return 1})()");
    await sleep(400);
    const mv = await S("(()=>({id:__mh.hunter.move&&__mh.hunter.move.id,last:window.__lastMove}))()");
    say(`双刀搓背 ${label}`, { 蓄势状态: st.state, 方向: st.dir, 出招: mv.id || mv.last });
    await S("(()=>{__mh.hunter.rate=1;__mh.input.setMove(null,null);return 1})()");
    await sleep(1200);
  }

  // ---------- 5. 怪物耐力：耗尽 → 疲惫待机流口水 ----------
  await S("(()=>{const m=__mh.monsters[0],h=__mh.hunter;h.pos.x=m.pos.x+6;h.pos.z=m.pos.z;m.stamina=6;return 1})()");
  let tired = null;
  for (let i = 0; i < 24; i++) {
    await sleep(400);
    const st = await S("(()=>{const m=__mh.monsters[0];return {state:m.state,stam:Math.round(m.stamina)}})()");
    if (st.state === 'tired') { tired = st; break; }
  }
  say('怪物耐力耗尽 → 状态', tired);
  await sleep(1500);
  say('疲惫中（耐力回升/动作）', await S("(()=>{const m=__mh.monsters[0];return {state:m.state,stam:Math.round(m.stamina)}})()"));

  // ---------- 6. 怪物饥饿：找食 → 进食回耐力 ----------
  await S(`(()=>{const m=__mh.monsters[0];m.stamina=30;m.hunger=1;
    m.foodTarget={x:m.pos.x+4,z:m.pos.z};m._setState('seek');return 1})()`);
  let fed = null;
  for (let i = 0; i < 24; i++) {
    await sleep(400);
    const st = await S("(()=>{const m=__mh.monsters[0];return {state:m.state,stam:Math.round(m.stamina),hunger:+m.hunger.toFixed(2)}})()");
    if (st.state === 'feed') { fed = st; break; }
  }
  say('饥饿 → 觅食/进食', fed);
  await sleep(2500);
  say('进食后（耐力/饱食度）', await S("(()=>{const m=__mh.monsters[0];return {state:m.state,stam:Math.round(m.stamina),hunger:+m.hunger.toFixed(2)}})()"));

  console.log('--- logs (' + logs.length + ')');
  console.log(logs.slice(0, 10).join('\n'));
  await browser.close();
})();
