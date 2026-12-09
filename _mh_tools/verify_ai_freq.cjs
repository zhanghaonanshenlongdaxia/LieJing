// 量怪物的出招频率（10 秒内出招几次）+ 疲惫窗口表现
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

  // 记录出招次数
  await S(`(()=>{const m=__mh.monsters[0];window.__atk=0;const sa=m._startAttack.bind(m);
    m._startAttack=(a)=>{ window.__atk++; window.__lastAtk=+m.time.toFixed(2); return sa(a); };return 1})()`);
  // 站在怪物面前，持续 20 秒游戏时间
  await S(`(()=>{const m=__mh.monsters[0],h=__mh.hunter;
    h.pos.x=m.pos.x+3.4;h.pos.z=m.pos.z+2.6;h.invuln=999;h.hp=h.maxHp;
    m.state='combat';m.stamina=m.maxStamina;
    m.yaw=Math.atan2(h.pos.x-m.pos.x,h.pos.z-m.pos.z);
    window.__t0=m.time;return 1})()`);
  await sleep(14000);
  const r = await S("(()=>{const m=__mh.monsters[0];return {atk:window.__atk,gameTime:+(m.time-window.__t0).toFixed(1),stam:Math.round(m.stamina),state:m.state}})()");
  say('20 秒内出招次数 / 游戏时长', r);
  say('平均出招间隔（游戏秒）', r.atk ? +(r.gameTime / r.atk).toFixed(2) : '无出招');
  say('猎人是否被打（无敌状态）', r.state);

  // 疲惫表现
  await S("(()=>{const m=__mh.monsters[0];m.stamina=0;m.state='combat';return 1})()");
  await sleep(1200);
  say('疲惫状态', await S("(()=>{const m=__mh.monsters[0];return {state:m.state,tiredT:+m.tiredT.toFixed(1)}})()"));
  const dmg = await S(`(()=>{const m=__mh.monsters[0];
    const hp0=m.hp; m.takeHit({part:'body',power:100,dmgType:'sever',point:m.pos.clone(),dir:new (m.pos.constructor)(0,0,1),heavy:false,sharp:5});
    return +(hp0-m.hp).toFixed(1);})()`);
  say('疲惫时 100 伤害 → 实际扣血（正常 45）', dmg);

  console.log('--- logs (' + logs.length + ')');
  console.log(logs.slice(0, 6).join('\n'));
  await browser.close();
})();
