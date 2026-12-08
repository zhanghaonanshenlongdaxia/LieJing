// 验证：菜单界面（任务板 / 铁匠铺）里右上角"设置"键仍然可点；设置面板打开时该键自动隐藏；关闭设置后回到原界面
const puppeteer = require('puppeteer-core');
(async () => {
  const out = 'D:\\WebGames\\WILDLANDS\\shots\\ms';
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
  const tap = async (x, y) => { const t = await page.touchscreen.touchStart(x, y); await sleep(60); await t.end(); await sleep(400); };
  const tapSel = async (sel) => {
    const ok = await page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;e.scrollIntoView({block:'center'});return true})()`);
    if (!ok) { say('点不到 ' + sel, null); return; }
    await sleep(250);
    const c = await center(sel);
    say('点 ' + sel + ' 位置', { x: Math.round(c.x), y: Math.round(c.y) });
    await tap(c.x, c.y);
  };
  const center = (sel) => page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  const keyState = () => page.evaluate(`(()=>{const k=document.querySelector('.tbtn[data-id=menu]');const cs=getComputedStyle(k);return {vis:cs.visibility,pe:cs.pointerEvents,root:document.querySelector('.touch').className}})()`);
  const panelTitle = () => page.evaluate("(()=>{const h=document.querySelector('.menu .panel h2, .menu .panel h1');return h?h.textContent.trim():null})()");

  await page.goto('http://127.0.0.1:5173/?quality=low&touch=1&nosave=1', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1500);
  await page.evaluate("(()=>{__mh.toBoard();return 1})()");
  await sleep(800);
  say('任务板：面板标题', await panelTitle());
  say('任务板：设置键', await keyState());
  await page.screenshot({ path: out + '_board.png' });
  let m = await center('.tbtn[data-id=menu]');
  await tap(m.x, m.y);
  say('任务板点设置 → 面板标题', await panelTitle());
  say('设置打开时设置键', await keyState());
  // 返回
  await tapSel('.menu [data-a=close]');
  say('返回后 → 面板标题', await panelTitle());
  say('返回后设置键', await keyState());

  // 铁匠铺
  await page.evaluate("(()=>{__mh.openSmithy(()=>__mh.toBoard());return 1})()");
  await sleep(1000);
  say('铁匠铺：面板标题', await panelTitle());
  say('铁匠铺：设置键', await keyState());
  say('铁匠铺：有预览', await page.evaluate("(()=>!!document.querySelector('.gear-preview canvas'))()"));
  await page.screenshot({ path: out + '_smithy.png' });
  m = await center('.tbtn[data-id=menu]');
  await tap(m.x, m.y);
  say('铁匠铺点设置 → 面板标题', await panelTitle());
  say('设置打开时预览是否已收掉', await page.evaluate("(()=>!!document.querySelector('.gear-preview canvas'))()"));
  await page.screenshot({ path: out + '_settings_from_smithy.png' });
  await tapSel('.menu [data-a=close]');
  await sleep(600);
  say('关闭设置后 → 面板标题', await panelTitle());
  say('关闭设置后预览是否回来', await page.evaluate("(()=>!!document.querySelector('.gear-preview canvas'))()"));
  await page.screenshot({ path: out + '_back_smithy.png' });

  console.log('--- logs (' + logs.length + ')'); console.log(logs.join('\n'));
  await browser.close();
})();
