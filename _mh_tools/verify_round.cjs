// 本轮验证：布局 / 摇杆疾跑 / 攻击-互动合并 / 道具直达键 / 分色锋利度条 / 耐力数值
const puppeteer = require('puppeteer-core');
(async () => {
  const out = 'D:\\WebGames\\WILDLANDS\\shots\\rv';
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
  page.on('console', (m) => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));
  const center = (sel) => page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:Math.round(r.width),h:Math.round(r.height)}})()`);
  const tap = async (x, y) => { const t = await page.touchscreen.touchStart(x, y); await sleep(80); await t.end(); await sleep(500); };

  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&touch=1', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1200);
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1500);
  say('state', await page.evaluate("(()=>__mh.state)()"));

  // ---------- 布局 ----------
  say('可见按键', await page.evaluate("(()=>[...document.querySelectorAll('.touch .tbtn')].filter(e=>e.style.display!=='none').map(e=>e.dataset.id))()"));
  say('道具键文字', await page.evaluate("(()=>[...document.querySelectorAll('.tbtn.item')].map(e=>e.querySelector('b').textContent+'×'+e.querySelector('span').textContent))()"));
  say('小地图 / 设置键位置', await page.evaluate("(()=>{const m=document.querySelector('.minimap').getBoundingClientRect();const k=document.querySelector('.tbtn[data-id=menu]').getBoundingClientRect();return {map:{x:Math.round(m.left),y:Math.round(m.top),w:Math.round(m.width),h:Math.round(m.height)},key:{x:Math.round(k.left),y:Math.round(k.top)},mapRightOfKeyLeft:Math.round(m.right)<=Math.round(k.left)}})()"));
  await page.screenshot({ path: out + '_hud.png' });

  // ---------- 摇杆疾跑 ----------
  const c = await center('.joy-base');
  const L = await page.touchscreen.touchStart(c.x, c.y);
  await L.move(c.x + c.w * 0.3, c.y); // 底座内
  await sleep(500);
  say('摇杆内（0.3 倍半径）', await page.evaluate("(()=>({touchSprint:__mh.touch.sprinting,hunterSprint:__mh.hunter.sprinting,move:__mh.input.moveOverride}))()"));
  await L.move(c.x + c.w * 0.75, c.y); // 推出边缘
  await sleep(700);
  say('推出边缘（1.5 倍半径）', await page.evaluate("(()=>({touchSprint:__mh.touch.sprinting,hunterSprint:__mh.hunter.sprinting,move:__mh.input.moveOverride}))()"));
  await page.screenshot({ path: out + '_sprint.png' });
  await L.move(c.x + c.w * 0.3, c.y); // 拉回来
  await sleep(700);
  say('拉回底座内', await page.evaluate("(()=>({touchSprint:__mh.touch.sprinting,hunterSprint:__mh.hunter.sprinting}))()"));
  await L.end();
  await sleep(500);
  say('松手后', await page.evaluate("(()=>({touchSprint:__mh.touch.sprinting,hunterSprint:__mh.hunter.sprinting,move:__mh.input.moveOverride}))()"));

  // ---------- 攻击 / 互动合并 ----------
  const a = await center('.tbtn[data-id=attack]');
  await tap(a.x, a.y);
  await sleep(600);
  say('空地按攻击 → 猎人状态', await page.evaluate("(()=>__mh.hunter.state)()"));
  await sleep(1500);
  // 传送到补给箱旁边
  say('传送到补给箱', await page.evaluate("(()=>{const it=__mh.world.interactables.find(x=>x.type==='supply');const h=__mh.hunter;h.pos.x=it.pos.x+1.2;h.pos.z=it.pos.z+0.6;h.state='move';h.move=null;return {label:it.label,r:it.r}})()"));
  await sleep(1200);
  say('攻击键文字（应为互动）', await page.evaluate("(()=>document.querySelector('.tbtn[data-id=attack] span').textContent)()"));
  await page.screenshot({ path: out + '_interact.png' });
  await tap(a.x, a.y);
  await sleep(700);
  say('按攻击键 → 猎人状态（应仍是 move，不出招）', await page.evaluate("(()=>__mh.hunter.state)()"));
  say('补给是否生效（回复药数量应回到 8）', await page.evaluate("(()=>__mh.hunter.items[0].count)()"));
  // 离开后恢复成攻击
  await page.evaluate("(()=>{const h=__mh.hunter;h.pos.x+=30;h.pos.z+=30;return 1})()");
  await sleep(1200);
  say('离开后攻击键文字', await page.evaluate("(()=>document.querySelector('.tbtn[data-id=attack] span').textContent)()"));

  // ---------- 道具直达键 ----------
  await page.evaluate("(()=>{__mh.hunter.hp=40;return 1})()");
  await sleep(300);
  const i1 = await center('.tbtn[data-id=item1]');
  await tap(i1.x, i1.y);
  await sleep(400);
  say('点道具1 → 猎人状态 / 道具', await page.evaluate("(()=>({state:__mh.hunter.state,item:__mh.hunter.itemId}))()"));
  await sleep(2200);
  say('用完后回复药数量 / 体力', await page.evaluate("(()=>({count:__mh.hunter.items[0].count,hp:Math.round(__mh.hunter.hp)}))()"));

  // ---------- 锋利度分色条 ----------
  say('锋利度条分段', await page.evaluate("(()=>{const s=[...document.querySelectorAll('.bar.sharp .segs span')];return {n:s.length,colors:s.map(e=>e.style.background),flex:s.map(e=>e.style.flex)}})()"));
  say('当前锋利度', await page.evaluate("(()=>({sharp:+__mh.hunter.sharp.toFixed(1),max:__mh.hunter.sharpMax,lv:__mh.hunter.sharpLv,bar:__mh.hunter.sharpBar}))()"));
  // 模拟连续命中，看多久掉一档、总共能打多少下
  const sim = await page.evaluate(`(()=>{
    const h=__mh.hunter; const loss=1.2; // 大剑每次命中
    h.sharp=h.sharpMax; const start=h.sharpLv; let hits=0; let dropAt=null;
    while(h.sharp>0 && hits<500){ h.sharp=Math.max(0,h.sharp-loss); hits++; if(dropAt===null && h.sharpLv<start) dropAt=hits; }
    const total=hits; const lvEnd=h.sharpLv;
    h.sharp=h.sharpMax;
    return {startLv:start,firstDropAtHits:dropAt,totalHits:total,endLv:lvEnd};
  })()`);
  say('大剑骨制：掉第一档 / 打空所需命中数', sim);
  // 让锋利度掉到一半，截图看条
  await page.evaluate("(()=>{__mh.hunter.sharp=__mh.hunter.sharpMax*0.45;return 1})()");
  await sleep(800);
  say('消耗 55% 后', await page.evaluate("(()=>({lv:__mh.hunter.sharpLv,used:document.querySelector('.bar.sharp .used').style.width}))()"));
  await page.screenshot({ path: out + '_sharp.png' });

  // ---------- 耐力数值 ----------
  const st = await page.evaluate(`(()=>{
    const h=__mh.hunter; h.stamina=h.maxStamina; h.staminaDelay=0;
    h._startRoll(); const afterRoll=h.stamina;
    h.state='move'; h.staminaDelay=0; h._regen(1); const after1s=h.stamina;
    return {max:h.maxStamina, rollCost:+(h.maxStamina-afterRoll).toFixed(2), regenPerSec:+(after1s-afterRoll).toFixed(2)};
  })()`);
  say('耐力：上限 / 翻滚消耗 / 每秒回复', st);

  console.log('--- logs (' + logs.length + ')'); console.log(logs.join('\n'));
  await browser.close();
})();
