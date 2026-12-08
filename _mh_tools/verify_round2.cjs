// 补测：道具使用完整流程 / 耐力回复速率 / 摇杆跟随模式
const puppeteer = require('puppeteer-core');
(async () => {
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
  const center = (sel) => page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:Math.round(r.width),h:Math.round(r.height)}})()`);
  const tap = async (x, y) => { const t = await page.touchscreen.touchStart(x, y); await sleep(80); await t.end(); await sleep(400); };

  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&touch=1', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1200);
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1500);

  // ---------- 道具：点一下 → 喝完 → 数量 -1、体力上升 ----------
  await page.evaluate("(()=>{const h=__mh.hunter;h.hp=40;h.items[0].count=3;return 1})()");
  const i1 = await center('.tbtn[data-id=item1]');
  await tap(i1.x, i1.y);
  say('点道具1 后状态', await page.evaluate("(()=>({state:__mh.hunter.state,item:__mh.hunter.itemId}))()"));
  for (let i = 0; i < 20; i++) {
    await sleep(1000);
    const s = await page.evaluate("(()=>__mh.hunter.state)()");
    if (s !== 'item') break;
  }
  await sleep(1500);
  say('喝完后（数量应 2，体力应 > 40）', await page.evaluate("(()=>({count:__mh.hunter.items[0].count,hp:Math.round(__mh.hunter.hp),state:__mh.hunter.state}))()"));

  // ---------- 道具：数量为 0 的键变灰、点了没反应 ----------
  await page.evaluate("(()=>{__mh.hunter.items[4].count=0;return 1})()");
  await sleep(600);
  say('陷阱键（数量 0）样式', await page.evaluate("(()=>{const d=document.querySelector('.tbtn[data-id=item5]');return {empty:d.classList.contains('empty'),text:d.querySelector('b').textContent+'×'+d.querySelector('span').textContent}})()"));
  const i5 = await center('.tbtn[data-id=item5]');
  await tap(i5.x, i5.y);
  say('点数量 0 的道具 → 状态', await page.evaluate("(()=>__mh.hunter.state)()"));

  // ---------- 耐力回复速率 ----------
  say('耐力回复（从 20 起 1 秒）', await page.evaluate("(()=>{const h=__mh.hunter;h.stamina=20;h.staminaDelay=0;h._regen(1);return {after:+h.stamina.toFixed(2)}})()"));
  say('大剑起手斩消耗', await page.evaluate("(()=>{const h=__mh.hunter;h.stamina=100;h.staminaDelay=0;h._startAttack('gs_overhead');const d=100-h.stamina;h.state='move';h.move=null;h.stamina=100;return +d.toFixed(2)})()"));

  // ---------- 摇杆跟随 ----------
  const base0 = await center('.joy-base');
  await page.evaluate("(()=>{__mh.save.options.stickFollow=true;__mh.applyOptions();return 1})()");
  await sleep(400);
  say('跟随模式已开', await page.evaluate("(()=>__mh.touch.follow)()"));
  // 点在左半屏远离底座的位置
  const px = 260, py = 200;
  const F = await page.touchscreen.touchStart(px, py);
  await F.move(px + 40, py - 20);
  await sleep(700);
  say('点在空白处 → 底座是否跟到手指下', await page.evaluate(`(()=>{const r=document.querySelector('.joy-base').getBoundingClientRect();return {cx:Math.round(r.left+r.width/2),cy:Math.round(r.top+r.height/2),move:__mh.input.moveOverride}})()`));
  await F.end();
  await sleep(600);
  say('松手后底座是否回到布局位置', await page.evaluate(`(()=>{const r=document.querySelector('.joy-base').getBoundingClientRect();return {cx:Math.round(r.left+r.width/2),cy:Math.round(r.top+r.height/2),move:__mh.input.moveOverride}})()`));
  say('布局位置（对照）', base0);
  // 关掉跟随，验证固定模式仍然只在底座附近接管
  await page.evaluate("(()=>{__mh.save.options.stickFollow=false;__mh.applyOptions();return 1})()");
  await sleep(400);
  const F2 = await page.touchscreen.touchStart(px, py);
  await F2.move(px + 40, py);
  await sleep(600);
  say('固定模式点空白处（应不接管）', await page.evaluate("(()=>__mh.input.moveOverride)()"));
  await F2.end();
  await sleep(300);

  console.log('--- logs (' + logs.length + ')'); console.log(logs.join('\n'));
  await browser.close();
})();
