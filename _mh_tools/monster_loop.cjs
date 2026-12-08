// 复现：怪物反复"发现了你"并原地吼叫 —— 记录状态机在哪些条件之间来回跳
const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 900, height: 500 });
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));

  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&fast=8', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1000);
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1500);

  // 装一个状态变化记录器
  await page.evaluate(`(()=>{
    const m=__mh.monsters[0];
    window.__log=[];
    let last=null;
    const orig=m._setState.bind(m);
    m._setState=(s)=>{ const h=__mh.hunter; const camp=m.world.campPos;
      const dHome=Math.hypot(m.pos.x-m.home.x,m.pos.z-m.home.z);
      const dist=Math.hypot(h.pos.x-m.pos.x,h.pos.z-m.pos.z);
      const inCamp=Math.hypot(h.pos.x-camp.x,h.pos.z-camp.z)<camp.r+2;
      window.__log.push({t:+m.time.toFixed(1),from:last,to:s,dist:+dist.toFixed(1),dHome:+dHome.toFixed(1),homeR:+m.home.r.toFixed(1),limit:+(m.home.r*2.6+30).toFixed(1),inCamp,detect:m.cfg.detect,hunterState:h.state});
      last=s; return orig(s); };
    window.__cfg={detect:m.cfg.detect,homeR:m.home.r};
    return 1;
  })()`);
  say('怪物参数', await page.evaluate("(()=>window.__cfg)()"));

  // 情况 A：猎人站在原地不动（正常距离）
  await sleep(6000);
  say('A 原地不动 6 秒', await page.evaluate("(()=>window.__log.splice(0))()"));

  // 情况 B：把猎人传送到怪物 detect 边缘附近（刚好在 detect*0.6 ~ detect 之间）
  await page.evaluate(`(()=>{
    const m=__mh.monsters[0], h=__mh.hunter;
    const d=m.cfg.detect;
    const a=Math.atan2(h.pos.x-m.pos.x,h.pos.z-m.pos.z);
    h.pos.x=m.pos.x+Math.sin(a)*d*0.8; h.pos.z=m.pos.z+Math.cos(a)*d*0.8;
    window.__log.length=0; return 1;
  })()`);
  await sleep(8000);
  say('B 猎人距离 = 0.8 × detect', await page.evaluate("(()=>window.__log.splice(0))()"));

  // 情况 C：猎人传送回营地（hunterInCamp）
  await page.evaluate(`(()=>{const c=__mh.world.campPos,h=__mh.hunter;h.pos.x=c.x;h.pos.z=c.z;window.__log.length=0;return 1})()`);
  await sleep(8000);
  say('C 猎人在营地', await page.evaluate("(()=>window.__log.splice(0))()"));

  console.log('--- logs (' + logs.length + ')'); console.log(logs.join('\n'));
  await browser.close();
})();
