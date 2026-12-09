// 验证捕获规则：满血不能被陷阱困住、麻醉无效；打弱（血量≤35%）后可以正常捕获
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
  // 接捕获任务
  await page.evaluate("(()=>{__mh.startQuest('q2');return 1})()");
  await sleep(1800);

  // 1. 满血：陷阱无效
  say('满血怪 陷阱 →', await S("(()=>{const m=__mh.monsters[0];return {trapped:m.trap(),state:m.state,hpRatio:+(m.hp/m.maxHp).toFixed(2)}})()"));
  // 2. 满血：麻醉无效
  say('满血怪 麻醉玉 →', await S("(()=>{const m=__mh.monsters[0];m.tranqN=0;const r=m.tranq();return {r,state:m.state,tranqN:m.tranqN}})()"));
  // 3. 满血：反复扔麻醉 + 陷阱，能不能捕获
  say('满血怪 连扔麻醉+陷阱 →', await S(`(()=>{const m=__mh.monsters[0];
    for(let i=0;i<4;i++){m.trap();m.tranq();}
    return {state:m.state,tranqN:m.tranqN,alive:m.alive};})()`));

  // 4. 打弱到 30% 血
  await S("(()=>{const m=__mh.monsters[0];m.hp=m.maxHp*0.3;return 1})()");
  say('打弱后 陷阱 →', await S("(()=>{const m=__mh.monsters[0];return {trapped:m.trap(),state:m.state}})()"));
  say('被陷阱困住后 麻醉玉 ×1 →', await S("(()=>{const m=__mh.monsters[0];const r=m.tranq();return {r,state:m.state,tranqN:m.tranqN}})()"));
  say('再扔一颗麻醉玉 →', await S("(()=>{const m=__mh.monsters[0];const r=m.tranq();return {r:r,state:m.state,tranqN:m.tranqN,alive:m.alive};})()"));
  say('任务是否完成（捕获）', await S("(()=>({phase:__mh.phase,monsterState:__mh.monsters[0].state}))()"));

  console.log('--- logs (' + logs.length + ')');
  console.log(logs.slice(0, 6).join('\n'));
  await browser.close();
})();
