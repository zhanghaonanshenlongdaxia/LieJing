// 验证生产构建产物（单文件 index.html）能不能真正跑起来
const puppeteer = require('puppeteer-core');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const shots = path.resolve(__dirname, 'shots');
require('node:fs').mkdirSync(shots, { recursive: true });
const index = pathToFileURL(path.resolve(__dirname, '../mh-wildlands/dist/index.html')).href;
(async () => {
  const browser = await puppeteer.launch({
    executablePath: process.env.BROWSER_EXE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));
  const page = await browser.newPage();
  await page.setViewport({ width: 1000, height: 560 });
  const logs = [];
  const netFail = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') logs.push('[console.error] ' + m.text()); });
  page.on('requestfailed', (r) => netFail.push(r.url().slice(0, 90) + ' :: ' + (r.failure() || {}).errorText));
  page.on('response', (r) => { if (r.status() >= 400) netFail.push(r.status() + ' ' + r.url().slice(0, 90)); });

  const t0 = Date.now();
  await page.goto('http://127.0.0.1:8898/?quality=low&nosave=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 120000 });
  const loadMs = Date.now() - t0;
  await sleep(2500);
  say('页面加载 + 引擎启动耗时(ms)', loadMs);
  say('state', await page.evaluate("(()=>__mh.state)()"));
  say('运行时错误', await page.evaluate("(()=>__mh.errors||[])()"));
  say('网络失败 / 4xx-5xx', netFail.slice(0, 8));
  // 进狩猎，检查模型、音频是否真的加载了
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(3500);
  say('狩猎状态', await page.evaluate("(()=>({state:__mh.state,monsters:__mh.monsters.length,hunterHp:Math.round(__mh.hunter.hp),weapon:__mh.hunter.tier.name,sharp:__mh.hunter.sharpMax}))()"));
  say('音频引擎', await page.evaluate("(()=>({ctx:!!(__mh.audio&&__mh.audio.ctx), ready:!!(__mh.audio&&__mh.audio.ready)}))()"));
  say('画面是否在渲染（canvas 尺寸）', await page.evaluate("(()=>{const c=document.querySelector('canvas');return c?{w:c.width,h:c.height}:null})()"));
  await page.screenshot({ path: path.join(shots, 'prod_build.png') });

  // file:// 直接打开
  const p2 = await browser.newPage();
  const logs2 = [];
  p2.on('pageerror', (e) => logs2.push('[pageerror] ' + e.message));
  let fileOk = false;
  try {
    await p2.goto(index + '?quality=low&nosave=1', { waitUntil: 'load', timeout: 90000 });
    await p2.waitForFunction('window.__mh', { timeout: 60000 });
    fileOk = true;
  } catch (e) { logs2.push('[file] ' + e.message); }
  say('file:// 直接打开', { ok: fileOk, errs: logs2.slice(0, 3) });

  console.log('--- logs (' + logs.length + ')');
  console.log(logs.slice(0, 10).join('\n'));
  if (!fileOk || logs.length || logs2.length) process.exitCode = 1;
  await browser.close();
})();
