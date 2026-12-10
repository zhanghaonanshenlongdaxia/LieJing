// 验证热更新：远程配置拉取、覆盖数值、缓存回落
const puppeteer = require('puppeteer-core');
const http = require('http');
const fs = require('fs');
const path = require('path');

const CFG = { version: 'test-1', staminaCost: 0.31, staminaRegen: 99, notice: '热更新公告测试', tiredDmgMul: 2.5 };

(async () => {
  // 假远程服务器
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.end(JSON.stringify(CFG));
  });
  await new Promise((r) => server.listen(8896, '127.0.0.1', r));

  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 900, height: 520 });
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));

  // 1. 带 ?cfg= 启动 → 应该拉到远程配置并覆盖数值
  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&cfg=http://127.0.0.1:8896/config.json', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(5000);
  say('远程配置结果', await page.evaluate("(()=>({url:__mhRemote.url,version:__mhRemote.version,source:__mhRemote.source,error:__mhRemote.error}))()"));
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1500);
  // 行为验证：耐力回复速度变了（远程 staminaRegen=99，1.5 秒应该涨到 100 以上）
  say('耐力回复 1.5 秒（远程 staminaRegen=99 → 应远大于 10）', await page.evaluate(`(()=>{
    const h=__mh.hunter;
    return new Promise(res=>{ h.state='move'; h.move=null; h.stamina=10; h.staminaDelay=0;
      setTimeout(()=>res({stam:Math.round(h.stamina)}), 1500); });
  })()`));

  // 2. 关掉服务器 → 应回落到缓存/默认值，不崩
  server.close();
  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&cfg=http://127.0.0.1:8896/config.json', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(5000);
  say('服务器关掉后（应回落缓存）', await page.evaluate("(()=>({url:__mhRemote.url,version:__mhRemote.version,source:__mhRemote.source,error:__mhRemote.error}))()"));
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1500);
  say('缓存下耐力回复 1.5 秒（仍应是远程值 99）', await page.evaluate(`(()=>{
    const h=__mh.hunter;
    return new Promise(res=>{ h.state='move'; h.move=null; h.stamina=10; h.staminaDelay=0;
      setTimeout(()=>res({stam:Math.round(h.stamina)}), 1500); });
  })()`));
  say('页面错误', logs.slice(0, 5));

  await browser.close();
})().catch((e) => { console.log('ERR', String(e).slice(0, 300)); process.exit(1); });
