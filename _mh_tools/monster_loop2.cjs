// 复现"怪物原地反复吼叫 + 反复提示发现了你"：把怪物引到离巢穴很远、猎人贴身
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

  await page.evaluate(`(()=>{
    const m=__mh.monsters[0];
    window.__n={notice:0,roar:0,trans:[]};
    const emit=m.emit.bind(m);
    m.emit=(t,d)=>{ if(t==='notice')window.__n.notice++; if(t==='roar')window.__n.roar++; return emit(t,d); };
    let last=null;
    const set=m._setState.bind(m);
    m._setState=(s)=>{ if(s!==last){ window.__n.trans.push(m.time.toFixed(1)+':'+last+'>'+s); } last=s; return set(s); };
    return 1;
  })()`);

  // 把怪物和猎人都放到离巢穴很远的地方，猎人贴身 10 米
  await page.evaluate(`(()=>{
    const m=__mh.monsters[0], h=__mh.hunter;
    m.pos.x=m.home.x+150; m.pos.z=m.home.z+0;
    h.pos.x=m.pos.x+10; h.pos.z=m.pos.z;
    m._setState('combat');
    window.__n.trans.length=0; window.__n.notice=0; window.__n.roar=0;
    return 1;
  })()`);
  await sleep(12000);
  say('12 秒内', await page.evaluate("(()=>({notice:window.__n.notice,roar:window.__n.roar,trans:window.__n.trans.slice(0,24),dHome:+(__mh.monsters[0].pos.x-__mh.monsters[0].home.x).toFixed(1),moved:+Math.hypot(__mh.monsters[0].pos.x-(__mh.monsters[0].home.x+150),__mh.monsters[0].pos.z-__mh.monsters[0].home.z).toFixed(1)}))()"));

  console.log('--- logs (' + logs.length + ')'); console.log(logs.join('\n'));
  await browser.close();
})();
