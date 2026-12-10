// 验证 TapTap 接入层：无 TapTap 环境时必须安全降级（不崩、不阻塞），成就与积分可用
const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 844, height: 390, hasTouch: true, isMobile: true });
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') logs.push('[console] ' + m.text().slice(0, 140)); });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));

  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&touch=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(2500);
  say('运行环境识别', await page.evaluate("(()=>({runtime:__mh.tapInfo().status,runtime2:window.__mhTapRuntime||null}))()"));
  say('TapTap 信息（无 SDK 时应安全降级）', await page.evaluate("(()=>{const i=__mh.tapInfo();return {status:i.status,score:i.score,achCount:i.achievements.length,got:i.achievements.filter(a=>a.got).length}})()"));

  // 打一局，结算后应该判成就 + 尝试云同步（本地模式不该报错）
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(2000);
  await page.evaluate("(()=>{__mh.finishQuest(true);return 1})()");
  await sleep(2000);
  say('结算后成就', await page.evaluate("(()=>{const i=__mh.tapInfo();return {got:i.achievements.filter(a=>a.got).map(a=>a.id),score:i.score,saveAch:__mh.save.achievements}})()"));
  say('云存档状态（本地模式应无致命错误）', await page.evaluate("(()=>({lastError:window.__mhTapErr||null}))()"));

  // 打开设置 → 存档页，看 TapTap 区是否渲染
  await page.evaluate("(()=>{__mh.openSettings(()=>__mh.toBoard());return 1})()");
  await sleep(1200);
  await page.evaluate("(()=>{const t=[...document.querySelectorAll('.menu .tab')].find(x=>x.dataset.tab==='save');t.click();return 1})()");
  await sleep(900);
  say('存档页 TapTap 区', await page.evaluate("(()=>({hasLogin:!!document.querySelector('[data-a=tapLogin]'),hasUpload:!!document.querySelector('[data-a=tapUpload]'),achRows:document.querySelectorAll('.ach').length,status:(document.querySelector('.menu .panel .dim')||{}).textContent}))()"));
  await page.screenshot({ path: 'D:\\WebGames\\WILDLANDS\\shots\\taptap_settings.png' });

  // 点"登录 TapTap"（无 SDK）应只提示失败，不崩
  await page.evaluate("(()=>{document.querySelector('[data-a=tapLogin]').click();return 1})()");
  await sleep(1500);
  say('点登录后是否仍正常', await page.evaluate("(()=>({state:__mh.state,alive:!!__mh.hunter}))()"));
  say('页面错误', logs.slice(0, 6));

  await browser.close();
})().catch((e) => { console.log('ERR', String(e).slice(0, 300)); process.exit(1); });
