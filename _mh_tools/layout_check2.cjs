// 布局复查：道具键排成一行 + 小地图右移，检查互相不重叠
const puppeteer = require('puppeteer-core');
(async () => {
  const out = 'D:\\WebGames\\WILDLANDS\\shots\\lay2';
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage();
  await page.emulate({
    viewport: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));
  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&touch=1', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1200);
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1600);
  say('道具键位置', await page.evaluate("(()=>[...document.querySelectorAll('.tbtn.item')].map(e=>{const r=e.getBoundingClientRect();return {id:e.dataset.id,x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height),txt:e.textContent.trim()}}))()"));
  say('摇杆 / 攻击 / 翻滚', await page.evaluate("(()=>{const f=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height)}};return {stick:f('.joy-base'),attack:f('.tbtn[data-id=attack]'),dodge:f('.tbtn[data-id=dodge]')}})()"));
  say('小地图 / 设置键 / 右侧按键', await page.evaluate("(()=>{const R=s=>document.querySelector(s).getBoundingClientRect();const m=R('.minimap'),k=R('.tbtn[data-id=menu]'),lock=R('.tbtn[data-id=lock]'),sp=R('.tbtn[data-id=special]'),sh=R('.tbtn[data-id=sheathe]');const f=r=>({x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height)});return {map:f(m),key:f(k),lock:f(lock),special:f(sp),sheathe:f(sh),mapBelowKey:m.top>=k.bottom,mapRightEdge:Math.round(m.right),screenW:window.innerWidth,mapAboveLock:m.bottom<=lock.top}})()"));
  // 重叠检查：道具键 vs 摇杆 / 右侧按键 / 小地图
  say('重叠检查', await page.evaluate(`(()=>{
    const R=s=>document.querySelector(s).getBoundingClientRect();
    const hit=(a,b)=>!(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top);
    const items=[...document.querySelectorAll('.tbtn.item')].map(e=>e.getBoundingClientRect());
    const others={stick:R('.joy-base'),attack:R('.tbtn[data-id=attack]'),dodge:R('.tbtn[data-id=dodge]'),special:R('.tbtn[data-id=special]'),lock:R('.tbtn[data-id=lock]'),sheathe:R('.tbtn[data-id=sheathe]'),map:R('.minimap')};
    const bad=[];
    items.forEach((it,i)=>{for(const k in others){if(hit(it,others[k]))bad.push('item'+(i+1)+'×'+k);}});
    for(let i=0;i<items.length;i++)for(let j=i+1;j<items.length;j++)if(hit(items[i],items[j]))bad.push('item'+(i+1)+'×item'+(j+1));
    const off=items.filter(it=>it.bottom>window.innerHeight||it.right>window.innerWidth||it.left<0||it.top<0).length;
    return {overlaps:bad,offscreen:off};
  })()`));
  await page.screenshot({ path: out + '_hud.png' });
  console.log('--- logs (' + logs.length + ')'); console.log(logs.join('\n'));
  await browser.close();
})();
