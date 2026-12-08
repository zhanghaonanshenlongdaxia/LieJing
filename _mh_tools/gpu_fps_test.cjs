// 测这台机器的 GPU 渲染能力：有窗口(真实 GPU) vs 无头软件渲染，看游戏内 fps
const puppeteer = require('puppeteer-core');
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));
  const EXE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

  async function run(label, opts) {
    const browser = await puppeteer.launch({ executablePath: EXE, ...opts });
    try {
      const page = await browser.newPage();
      await page.setViewport({ width: 1920, height: 1080 });
      await page.goto('http://127.0.0.1:5173/?quality=medium&nosave=1', { waitUntil: 'load', timeout: 90000 });
      await page.waitForFunction('window.__mh', { timeout: 60000 });
      await sleep(1500);
      await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
      await sleep(1500);
      const fps = await page.evaluate(`(()=>new Promise((res)=>{
        let n=0; const t0=performance.now();
        const tick=()=>{ n++; if(performance.now()-t0<3000) requestAnimationFrame(tick); else res(n/((performance.now()-t0)/1000)); };
        requestAnimationFrame(tick);
      }))()`);
      say(label + ' fps', Math.round(fps * 10) / 10);
    } catch (e) {
      say(label + ' 失败', String(e).slice(0, 120));
    } finally {
      await browser.close();
    }
  }

  await run('无头(软件渲染)', { headless: 'new', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  await run('有窗口(真实GPU d3d11)', { headless: false, args: ['--no-sandbox', '--use-angle=d3d11', '--enable-gpu-rasterization', '--window-size=1920,1120', '--window-position=0,0'] });
})();
