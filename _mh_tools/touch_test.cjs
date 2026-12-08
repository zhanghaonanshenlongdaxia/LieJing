// 手机模式实测：手机仿真 + 真实触摸事件，验证摇杆移动、视角拖动、动作键、模式切换
// 用法: node touch_test.cjs [url] [截图前缀]
const puppeteer = require('puppeteer-core');
const fs = require('fs');

(async () => {
  const url = process.argv[2] || 'http://127.0.0.1:5173/?q=q1&quality=low&nosave=1&touch=1';
  const out = process.argv[3] || 'D:\\WebGames\\WILDLANDS\\shots\\touch';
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
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(url, { waitUntil: 'load', timeout: 90000 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ev = (js) => page.evaluate(js);
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));

  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(800);
  await ev("(()=>{const g=__mh;g.startQuest('q1');return 1})()");
  await sleep(1500);

  say('mobile', await ev('__mh.mobile'));
  say('画质档（手机应自动用 mobile）', await ev('__mh.save.options.quality'));
  say('实际像素比（手机封顶 2）', await ev('+__mh.renderer.getPixelRatio().toFixed(2)'));
  say('后期是否全关', await ev("({ao:__mh.ao.enabled,bloom:__mh.bloom.enabled,dof:__mh.focus.enabled,motion:__mh.motion.enabled,grade:__mh.grade.enabled})"));
  say('paused（应 false）', await ev('__mh.paused'));
  say('state', await ev('__mh.state'));
  say('touchMode', await ev('__mh.input.touchMode'));
  say('触屏层可见', await ev("!document.querySelector('.touch').classList.contains('hidden')"));
  say('body.mobile', await ev("document.body.classList.contains('mobile')"));
  say('触屏层只有 1 个系统键（设置）', await ev("[...document.querySelectorAll('.tbtn.sys')].map(b=>b.textContent)"));
  await page.screenshot({ path: out + '_1_start.png' });

  // ---- 摇杆：按下并向右上方推 ----
  const p0 = await ev('({x:__mh.hunter.pos.x,z:__mh.hunter.pos.z})');
  const joy = await page.touchscreen.touchStart(150, 300);
  await sleep(120);
  await joy.move(210, 250);
  await sleep(900);
  say('摇杆按下时 moveX/moveY', await ev('({x:+__mh.input.moveX.toFixed(2),y:+__mh.input.moveY.toFixed(2)})'));
  const p1 = await ev('({x:__mh.hunter.pos.x,z:__mh.hunter.pos.z})');
  say('猎人位移（米）', { dx: +(p1.x - p0.x).toFixed(2), dz: +(p1.z - p0.z).toFixed(2) });
  await joy.end();
  // 等两帧再读：软件渲染帧率很低，input.update() 还没跑的话 moveX 还是旧值
  await ev('new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))');
  await sleep(200);
  say('松手后 moveOverride（应 null）', await ev('__mh.input.moveOverride'));
  say('松手后 moveX/moveY（应 0）', await ev('({x:__mh.input.moveX,y:__mh.input.moveY})'));
  await page.screenshot({ path: out + '_2_joystick.png' });

  // ---- 视角：在右半屏拖动（先做一次定标：正好 100px）----
  const yaw0 = await ev('__mh.cam.yaw');
  const lk1 = await page.touchscreen.touchStart(600, 160);
  await sleep(80);
  await lk1.move(700, 160);
  await sleep(250);
  const yaw1 = await ev('__mh.cam.yaw');
  await lk1.end();
  await sleep(150);
  say('100px 拖动的 yaw 变化（期望约 -0.37 弧度）', +(yaw1 - yaw0).toFixed(3));
  const lk2 = await page.touchscreen.touchStart(600, 160);
  await sleep(80);
  await lk2.move(680, 160);
  await sleep(80);
  await lk2.move(760, 170);
  await sleep(300);
  await lk2.end();
  await sleep(200);
  say('再拖一次后 yaw 累计变化', +(await ev('__mh.cam.yaw') - yaw0).toFixed(3));

  // ---- 动作键：按住攻击 ----
  const rect = (id) => ev(`(()=>{const r=document.querySelector('.tbtn[data-id=${id}]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}})()`);
  const at = await rect('attack');
  say('攻击键位置/尺寸', at);
  const atk = await page.touchscreen.touchStart(at.x, at.y);
  await sleep(500);
  say('按住攻击时 attack.down', await ev("__mh.input.state.attack.down"));
  say('猎人状态', await ev('__mh.hunter.state'));
  await atk.end();
  await ev('new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))');
  await sleep(200);
  say('松开后 attack.down（应 false）', await ev("__mh.input.state.attack.down"));
  say('松开后 injected.attack（应 undefined/false）', await ev("__mh.input.injected.attack"));
  await page.screenshot({ path: out + '_3_attack.png' });

  // ---- 一次性按键：右上角"设置"（狩猎中应弹暂停菜单）----
  const pz = await rect('menu');
  await page.touchscreen.tap(pz.x, pz.y);
  await sleep(600);
  say('点设置后 paused', await ev('__mh.paused'));
  say('菜单打开时触屏层隐藏', await ev("getComputedStyle(document.querySelector('.touch')).visibility"));
  await page.screenshot({ path: out + '_4_pause.png' });
  await ev("(()=>{__mh.hud.closeMenu();__mh.paused=false;return 1})()");
  await sleep(300);

  // ---- 模式切换：另开一页（不带 ?touch= 强制参数）验证"自动"与切换 ----
  const page2 = await browser.newPage();
  await page2.emulate({
    viewport: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });
  await page2.goto(url.replace('&touch=1', ''), { waitUntil: 'load', timeout: 90000 });
  await page2.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(600);
  say('自动模式（触屏设备）mobile', await page2.evaluate('__mh.mobile'));
  await page2.evaluate("(()=>{__mh.save.options.controlMode='desktop';__mh.applyOptions();return 1})()");
  await sleep(300);
  say('切电脑：mobile', await page2.evaluate('__mh.mobile'));
  say('切电脑：触屏层隐藏', await page2.evaluate("document.querySelector('.touch').classList.contains('hidden')"));
  say('切电脑：body.mobile', await page2.evaluate("document.body.classList.contains('mobile')"));
  await page2.evaluate("(()=>{__mh.save.options.controlMode='mobile';__mh.applyOptions();return 1})()");
  await sleep(300);
  say('切回手机：mobile', await page2.evaluate('__mh.mobile'));
  say('切回手机：触屏层显示', await page2.evaluate("!document.querySelector('.touch').classList.contains('hidden')"));
  await page2.screenshot({ path: out + '_6_page2_mobile.png' });
  say('报错', await ev('__mh.errors'));
  await page.screenshot({ path: out + '_5_back_mobile.png' });

  console.log('--- logs (' + logs.length + ')');
  console.log([...new Set(logs)].slice(0, 30).join('\n'));
  await browser.close();
})();
