// 手机端补充验证：首屏截图 / 铁匠铺预览触摸旋转+捏合缩放 / 按钮布局保存后重载是否保留
const puppeteer = require('puppeteer-core');
(async () => {
  const out = 'D:\\WebGames\\WILDLANDS\\shots\\mv';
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

  // ---------- A. 首屏 ----------
  await page.goto('http://127.0.0.1:5173/?quality=low&touch=1', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1500);
  await page.evaluate("(()=>{__mh.toBoard();return 1})()");
  await sleep(800);
  await page.screenshot({ path: out + '_hud.png' });
  say('A 可见的触屏按键', await page.evaluate(
    "(()=>[...document.querySelectorAll('.touch .tbtn')].filter(e=>e.style.display!=='none').map(e=>e.dataset.id+':'+e.textContent.trim()))()"));

  // ---------- B. 铁匠铺预览：触摸旋转 + 捏合缩放 ----------
  await page.evaluate("(()=>{__mh.openSmithy(()=>__mh.toBoard());return 1})()");
  await sleep(1000);
  const box = await page.evaluate("(()=>{const r=document.querySelector('.gear-preview canvas').getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}})()");
  say('B 预览画布', box);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  say('B 初始 rot/dist', await page.evaluate("(()=>({rot:+__mh.preview.rot.toFixed(3),dist:+__mh.preview.dist.toFixed(3),auto:__mh.preview.auto}))()"));
  // 单指拖动
  let t = await page.touchscreen.touchStart(cx, cy);
  for (let i = 1; i <= 6; i++) { await t.move(cx + i * 8, cy + i * 3); await sleep(40); }
  await t.end();
  await sleep(300);
  say('B 单指拖动后 rot/dist', await page.evaluate("(()=>({rot:+__mh.preview.rot.toFixed(3),dist:+__mh.preview.dist.toFixed(3),auto:__mh.preview.auto}))()"));
  // 双指捏合（拉开 = 放大）
  const a = await page.touchscreen.touchStart(cx - 30, cy);
  const b = await page.touchscreen.touchStart(cx + 30, cy);
  for (let i = 1; i <= 6; i++) { await a.move(cx - 30 - i * 8, cy); await b.move(cx + 30 + i * 8, cy); await sleep(40); }
  await a.end(); await b.end();
  await sleep(300);
  say('B 捏合拉开后 dist', await page.evaluate("(()=>+__mh.preview.dist.toFixed(3))()"));
  // 双指捏合（合拢 = 缩小）
  const c = await page.touchscreen.touchStart(cx - 70, cy);
  const d = await page.touchscreen.touchStart(cx + 70, cy);
  for (let i = 1; i <= 6; i++) { await c.move(cx - 70 + i * 8, cy); await d.move(cx + 70 - i * 8, cy); await sleep(40); }
  await c.end(); await d.end();
  await sleep(300);
  say('B 捏合合拢后 dist', await page.evaluate("(()=>+__mh.preview.dist.toFixed(3))()"));
  await page.screenshot({ path: out + '_smithy.png' });

  // ---------- C. 布局：编辑拖动 + 缩放 → 保存 → 重载 ----------
  await page.evaluate("(()=>{__mh.closeSmithy&&__mh.closeSmithy();return 1})()");
  await sleep(300);
  await page.evaluate("(()=>{const m=document.querySelector('.menu.smithy');if(m)m.remove();__mh.toBoard();return 1})()");
  await sleep(500);
  const before = await page.evaluate("(()=>JSON.parse(JSON.stringify(__mh.touch.getLayout().attack)))()");
  await page.evaluate("(()=>{__mh.touch.setEdit(true);return 1})()");
  await sleep(400);
  const ab = await page.evaluate("(()=>{const r=document.querySelector('.tbtn[data-id=attack]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()");
  t = await page.touchscreen.touchStart(ab.x, ab.y);
  for (let i = 1; i <= 6; i++) { await t.move(ab.x - i * 10, ab.y - i * 8); await sleep(40); }
  await t.end();
  await sleep(300);
  say('C 拖动后（未保存）', await page.evaluate("(()=>JSON.parse(JSON.stringify(__mh.touch.getLayout().attack)))()"));
  // 屏幕面板 ＋ 两次
  await page.evaluate("(()=>{const b=document.querySelector('.touch-edit [data-a=plus]');b.click();b.click();return 1})()");
  await sleep(200);
  say('C ＋＋ 后', await page.evaluate("(()=>JSON.parse(JSON.stringify(__mh.touch.getLayout().attack)))()"));
  // 编辑模式下拖动不应该触发攻击
  say('C 编辑中 held', await page.evaluate("(()=>[...__mh.touch.held])()"));
  await page.evaluate("(()=>{document.querySelector('.touch-edit [data-a=save]').click();return 1})()");
  await sleep(300);
  await page.evaluate("(()=>{__mh.touch.setEdit(false);return 1})()");
  await sleep(300);
  const saved = await page.evaluate("(()=>JSON.parse(JSON.stringify(__mh.touch.getLayout().attack)))()");
  say('C 保存时', saved);
  say('C 存档里的 touchLayout.attack', await page.evaluate("(()=>{const s=__mh.save&&__mh.save.options&&__mh.save.options.touchLayout;return s?s.attack:null})()"));
  await page.reload({ waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1500);
  const after = await page.evaluate("(()=>JSON.parse(JSON.stringify(__mh.touch.getLayout().attack)))()");
  say('C 重载后', after);
  say('C 是否保留', JSON.stringify(after) === JSON.stringify(saved));
  say('C 改动前', before);
  await page.screenshot({ path: out + '_after_reload.png' });

  // 还原默认布局，免得把测试布局留在存档里
  await page.evaluate("(()=>{__mh.touch.setLayout(null);__mh.save.options.touchLayout=null;__mh.touch.onLayoutChange&&__mh.touch.onLayoutChange(null);return 1})()");
  await sleep(400);
  say('C 已还原', await page.evaluate("(()=>JSON.parse(JSON.stringify(__mh.touch.getLayout().attack)))()"));

  console.log('--- logs (' + logs.length + ')'); console.log(logs.join('\n'));
  await browser.close();
})();
