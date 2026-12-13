// 验证：狩猎中自动存档 + 重启后能续玩 + 火焰特效降载
const puppeteer = require('puppeteer-core');
const path = require('node:path');
const shots = path.resolve(__dirname, 'shots');
require('node:fs').mkdirSync(shots, { recursive: true });
(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.BROWSER_EXE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 844, height: 390, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));

  await page.goto('http://127.0.0.1:5173/?quality=low&touch=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(1500);

  // 开始一局，捡点素材、用掉道具，制造"进行中"的进度
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1200);
  await page.evaluate("(()=>{const g=__mh;g.addMat('jagras_scale',3);g.addMat('jagras_fang',1);g.hunter.items[0].count=5;g.saveHuntState();return 1})()");
  await sleep(400);
  say('进行中的存档快照', await page.evaluate("(()=>JSON.parse(localStorage.getItem('mh-wildlands-save-v1')).hunt)()"));

  // 模拟"卡死后玩家直接关掉浏览器"：重新加载页面
  await page.reload({ waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(1500);
  await page.evaluate("(()=>{__mh.toBoard();return 1})()");
  await sleep(900);
  say('任务板是否有"继续上次狩猎"', await page.evaluate("(()=>!!document.querySelector('.quest.resume'))()"));
  await page.screenshot({ path: path.join(shots, 'resume_board.png') });

  // 点继续
  await page.evaluate("(()=>{const r=document.querySelector('.quest.resume');r.click();return 1})()");
  await sleep(1500);
  say('续玩后：时间/素材/道具数量', await page.evaluate("(()=>({t:Math.round(__mh.huntTime),mats:__mh.huntMats,potion:__mh.hunter.items[0].count,state:__mh.state}))()"));

  // 结算后快照应被清掉
  await page.evaluate("(()=>{__mh.finishQuest(false);return 1})()");
  await sleep(600);
  say('结算后快照', await page.evaluate("(()=>JSON.parse(localStorage.getItem('mh-wildlands-save-v1')).hunt)()"));

  // 火焰特效降载检查
  await page.evaluate("(()=>{__mh.startQuest('q4');return 1})()");
  await sleep(1500);
  say('手机模式低特效标记', await page.evaluate("(()=>__mh.monsters[0].lowFx)()"));
  console.log('--- logs (' + logs.length + ')');
  console.log(logs.slice(0, 6).join('\n'));
  await browser.close();
})();
