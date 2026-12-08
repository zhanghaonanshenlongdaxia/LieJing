// 触屏布局保存验证：真实路径 设置键 → 触屏页签 → 布局编辑 → 拖动 + 放大 → 完成 → 重载后是否保留
const puppeteer = require('puppeteer-core');
(async () => {
  const out = 'D:\\WebGames\\WILDLANDS\\shots\\lv';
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
  const tap = async (x, y) => { const t = await page.touchscreen.touchStart(x, y); await sleep(60); await t.end(); await sleep(350); };
  const center = (sel) => page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}})()`);

  await page.goto('http://127.0.0.1:5173/?quality=low&touch=1', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1500);
  await page.evaluate("(()=>{__mh.toBoard();return 1})()");
  await sleep(800);
  say('初始 attack', await page.evaluate("(()=>JSON.parse(JSON.stringify(__mh.touch.getLayout().attack)))()"));

  // 右上角"设置"键
  const m = await center('.tbtn[data-id=menu]');
  await tap(m.x, m.y);
  say('设置面板已开', await page.evaluate("(()=>!!document.querySelector('.menu'))()"));
  const tab = await center('.menu .tab[data-tab=touch]');
  await tap(tab.x, tab.y);
  await page.screenshot({ path: out + '_settings_touch.png' });
  const eb = await center('.menu [data-a=editLayout]');
  await tap(eb.x, eb.y);
  await sleep(500);
  say('编辑模式 / 触屏层可见性', await page.evaluate("(()=>({edit:__mh.touch.edit,vis:getComputedStyle(document.querySelector('.touch')).visibility,menuOpen:__mh.hud.menuOpen}))()"));

  // 拖动攻击键
  const ab = await center('.tbtn[data-id=attack]');
  let t = await page.touchscreen.touchStart(ab.x, ab.y);
  for (let i = 1; i <= 8; i++) { await t.move(ab.x - i * 10, ab.y - i * 8); await sleep(40); }
  await t.end();
  await sleep(400);
  say('拖动后', await page.evaluate("(()=>JSON.parse(JSON.stringify(__mh.touch.getLayout().attack)))()"));
  say('编辑中是否误触攻击', await page.evaluate("(()=>[...__mh.touch.held])()"));

  // 屏幕面板 ＋ 两次
  await page.evaluate("(()=>{const b=document.querySelector('.touch-edit [data-a=plus]');b.click();b.click();return 1})()");
  await sleep(300);
  say('＋＋ 后', await page.evaluate("(()=>JSON.parse(JSON.stringify(__mh.touch.getLayout().attack)))()"));
  await page.screenshot({ path: out + '_edit.png' });

  // 完成（自动存档）
  await page.evaluate("(()=>{document.querySelector('.touch-edit [data-a=done]').click();return 1})()");
  await sleep(500);
  const saved = await page.evaluate("(()=>JSON.parse(JSON.stringify(__mh.touch.getLayout().attack)))()");
  say('完成时', saved);
  await page.evaluate("(()=>{__mh.toBoard();return 1})()");
  await sleep(900);
  say('编辑完成后回到任务板：设置键', await page.evaluate("(()=>{const k=document.querySelector('.tbtn[data-id=menu]');const cs=getComputedStyle(k);return {vis:cs.visibility,pe:cs.pointerEvents,root:document.querySelector('.touch').className}})()"));
  say('存档 options.touchLayout.attack', await page.evaluate("(()=>{const s=__mh.save&&__mh.save.options&&__mh.save.options.touchLayout;return s?s.attack:null})()"));
  say('localStorage 里有布局', await page.evaluate("(()=>{for(const k of Object.keys(localStorage)){try{const v=JSON.parse(localStorage.getItem(k));if(v&&v.options&&v.options.touchLayout)return {key:k,attack:v.options.touchLayout.attack}}catch(e){}}return null})()"));

  await page.reload({ waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1500);
  const after = await page.evaluate("(()=>JSON.parse(JSON.stringify(__mh.touch.getLayout().attack)))()");
  say('重载后', after);
  say('是否保留', JSON.stringify(after) === JSON.stringify(saved));
  await page.evaluate("(()=>{__mh.toBoard();return 1})()");
  await sleep(700);
  await page.screenshot({ path: out + '_after_reload.png' });

  // 还原默认，别把测试布局留在存档里
  await page.evaluate("(()=>{__mh.touch.setLayout(null);__mh.save.options.touchLayout=null;__mh.saveNow&&__mh.saveNow();return 1})()");
  await sleep(400);
  say('已还原', await page.evaluate("(()=>JSON.parse(JSON.stringify(__mh.touch.getLayout().attack)))()"));

  console.log('--- logs (' + logs.length + ')'); console.log(logs.join('\n'));
  await browser.close();
})();
