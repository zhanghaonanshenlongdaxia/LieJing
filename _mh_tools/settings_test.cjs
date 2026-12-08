// 设置界面实测（狩猎中暂停 → 设置）：五个页签、触屏按键开关/大小、布局编辑拖动、
// 编辑完回到暂停菜单、恢复默认、存档导出、暂停菜单画质档
const puppeteer = require('puppeteer-core');
(async () => {
  const out = 'D:\\WebGames\\WILDLANDS\\shots\\set';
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
  page.on('console', (m) => { const t = m.text(); if (!/ReadPixels|vite/.test(t)) logs.push(`[${m.type()}] ${t}`); });
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  await page.goto('http://127.0.0.1:5173/?q=q1&quality=low&nosave=1&touch=1', { waitUntil: 'load', timeout: 90000 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ev = (js) => page.evaluate(js);
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1200);
  say('state / paused', await ev('({s:__mh.state,p:__mh.paused})'));

  // 暂停 → 设置
  await ev("(()=>{__mh.openPause();return 1})()");
  await sleep(500);
  await ev("(()=>{document.querySelector('[data-a=settings]').click();return 1})()");
  await sleep(500);
  say('页签', await ev("[...document.querySelectorAll('.tab')].map(t=>t.textContent)"));
  await page.screenshot({ path: out + '_1_gfx.png' });
  for (const [tab, name] of [['audio', '2_audio'], ['ctrl', '3_ctrl'], ['touch', '4_touch'], ['save', '5_save']]) {
    await ev(`(()=>{document.querySelector('.tab[data-tab=${tab}]').click();return 1})()`);
    await sleep(350);
    await page.screenshot({ path: `${out}_${name}.png` });
  }

  // 触屏页：关掉"收刀"、把"攻击"放大
  await ev("(()=>{document.querySelector('.tab[data-tab=touch]').click();return 1})()");
  await sleep(300);
  await ev("(()=>{const c=document.querySelector('[data-tb=\"sheathe.on\"]');c.checked=false;c.dispatchEvent(new Event('input',{bubbles:true}));const r=document.querySelector('[data-tb=\"attack.s\"]');r.value=1.4;r.dispatchEvent(new Event('input',{bubbles:true}));return 1})()");
  await sleep(300);
  say('关掉收刀 / 攻击放大后', await ev("({sheathe:__mh.touch.layout.sheathe.on, attackS:__mh.touch.layout.attack.s, saved:__mh.save.options.touchLayout.sheathe.on, display:getComputedStyle(document.querySelector('.tbtn[data-id=sheathe]')).display})"));

  // 布局编辑：拖动攻击键
  say('编辑按钮可用', await ev("({disabled:document.querySelector('[data-a=editLayout]').disabled})"));
  await ev("(()=>{document.querySelector('[data-a=editLayout]').click();return 1})()");
  await sleep(500);
  say('进入编辑模式', await ev("({edit:__mh.touch.edit, cls:document.querySelector('.touch').className, menuOpen:__mh.hud.menuOpen, paused:__mh.paused})"));
  const before = await ev("({cx:__mh.touch.layout.attack.cx, cy:__mh.touch.layout.attack.cy})");
  const r = await ev("(()=>{const b=document.querySelector('.tbtn[data-id=attack]').getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})()");
  const t = await page.touchscreen.touchStart(r.x, r.y);
  await sleep(120);
  await t.move(r.x - 120, r.y - 60);
  await sleep(250);
  await t.end();
  await sleep(250);
  const after = await ev("({cx:__mh.touch.layout.attack.cx, cy:__mh.touch.layout.attack.cy})");
  say('拖动攻击键 中心比例 前/后', { before, after });
  // 双指捏合放大：两根手指按在攻击键上，再拉开（注意用拖动之后的当前位置）
  const s0 = await ev("__mh.touch.layout.attack.s");
  const r2 = await ev("(()=>{const b=document.querySelector('.tbtn[data-id=attack]').getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})()");
  const t1 = await page.touchscreen.touchStart(r2.x - 20, r2.y);
  const t2 = await page.touchscreen.touchStart(r2.x + 20, r2.y);
  await sleep(120);
  await t1.move(r2.x - 50, r2.y);
  await t2.move(r2.x + 50, r2.y);
  await sleep(250);
  await t1.end();
  await t2.end();
  await sleep(200);
  say('捏合后攻击键倍数（应 > 1）', { before: s0, after: await ev("__mh.touch.layout.attack.s") });
  // 屏幕面板上的 ＋ 按钮
  await ev("(()=>{document.querySelector('.touch-edit [data-a=plus]').click();return 1})()");
  await sleep(200);
  say('点 ＋ 后倍数', await ev("__mh.touch.layout.attack.s"));
  say('编辑时按键没触发攻击', await ev("({attackDown:__mh.input.state.attack.down,injected:{...__mh.input.injected},held:[...__mh.touch.held],hunter:__mh.hunter.state})"));
  await page.screenshot({ path: out + '_6_edit.png' });
  await ev("(()=>{document.querySelector('.touch-edit [data-a=done]').click();return 1})()");
  await sleep(500);
  say('点完成后', await ev("({edit:__mh.touch.edit, menuOpen:__mh.hud.menuOpen, paused:__mh.paused, saved:{cx:__mh.save.options.touchLayout.attack.cx, cy:__mh.save.options.touchLayout.attack.cy}})"));

  // 再进设置：恢复默认布局 + 导出存档
  await ev("(()=>{document.querySelector('[data-a=settings]').click();return 1})()");
  await sleep(400);
  await ev("(()=>{document.querySelector('.tab[data-tab=touch]').click();return 1})()");
  await sleep(300);
  await ev("(()=>{document.querySelector('[data-a=resetLayout]').click();return 1})()");
  await sleep(400);
  say('恢复默认后', await ev("({attackS:__mh.touch.layout.attack.s, sheatheOn:__mh.touch.layout.sheathe.on, saved:__mh.save.options.touchLayout})"));
  await ev("(()=>{document.querySelector('.tab[data-tab=save]').click();return 1})()");
  await sleep(300);
  await ev("(()=>{document.querySelector('[data-a=exportSave]').click();return 1})()");
  await sleep(400);
  say('导出后通知', await ev("(()=>{const n=document.querySelectorAll('.notify > div');return n.length?n[n.length-1].textContent:'(无)'})()"));
  await ev("(()=>{__mh.hud.closeMenu();return 1})()");
  await sleep(300);

  // 暂停菜单画质快捷档
  await ev("(()=>{__mh._showPause && __mh._showPause();return 1})()");
  await sleep(500);
  say('暂停菜单画质按钮', await ev("[...document.querySelectorAll('[data-q]')].map(b=>b.textContent)"));
  await ev("(()=>{document.querySelector('[data-q=low]').click();return 1})()");
  await sleep(500);
  say('点"低"后 quality', await ev("__mh.save.options.quality"));
  await page.screenshot({ path: out + '_7_pause.png' });

  // 铁匠铺手机布局 + 预览可旋转缩放
  await ev("(()=>{__mh.hud.closeMenu();__mh.paused=false;__mh.toBoard();return 1})()");
  await sleep(600);
  await ev("(()=>{__mh.openSmithy(()=>__mh.toBoard());return 1})()");
  await sleep(900);
  const pv = await ev("(()=>{const c=document.querySelector('.gear-preview canvas');const r=c.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}})()");
  say('预览画布', pv);
  const rot0 = await ev("__mh.preview.rot");
  const p1 = await page.touchscreen.touchStart(pv.x, pv.y);
  await sleep(100);
  await p1.move(pv.x + 80, pv.y);
  await sleep(250);
  await p1.end();
  await sleep(200);
  say('预览拖动后 rot 变化', { before: +rot0.toFixed(2), after: +(await ev("__mh.preview.rot")).toFixed(2), auto: await ev("__mh.preview.auto") });
  const d0 = await ev("__mh.preview.dist");
  await page.mouse.move(pv.x, pv.y);
  await page.mouse.wheel({ deltaY: 300 });
  await sleep(250);
  say('预览滚轮后距离', { before: +d0.toFixed(2), after: +(await ev("__mh.preview.dist")).toFixed(2) });
  await page.screenshot({ path: out + '_8_smithy.png' });
  say('报错', await ev('__mh.errors'));
  console.log('--- logs (' + logs.length + ')');
  console.log([...new Set(logs)].slice(0, 20).join('\n'));
  await browser.close();
})();
