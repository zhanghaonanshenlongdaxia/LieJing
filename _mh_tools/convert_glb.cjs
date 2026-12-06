// 在浏览器里跑 convert_work/convert_glb.html，拿到导出的 GLB 并落盘
// 用法: node convert_glb.cjs <输出glb路径>
const puppeteer = require('puppeteer-core');
const fs = require('fs');
const path = require('path');

(async () => {
  const out = process.argv[2];
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
           '--js-flags=--max-old-space-size=8192'],
    defaultViewport: { width: 800, height: 600 },
  });
  const page = await browser.newPage();
  page.on('console', (m) => console.log('[page]', m.text().slice(0, 300)));
  page.on('pageerror', (e) => console.log('[err]', e.message.slice(0, 500)));
  page.on('requestfailed', (r) => console.log('[reqfail]', r.url(), r.failure() && r.failure().errorText));
  page.on('response', (r) => { if (r.status() >= 400) console.log('[http', r.status(), ']', r.url()); });
  await page.goto('http://127.0.0.1:5173/dev/convert_work/convert_glb.html', { waitUntil: 'load', timeout: 90000 });
  try {
    await page.waitForFunction('window.__done === true', { timeout: 900000, polling: 1000 });
  } catch (e) {
    console.log('超时/失败，日志：', await page.evaluate(() => (window.__log || []).join('\n')));
    await browser.close();
    process.exit(1);
  }
  const log = await page.evaluate(() => window.__log);
  console.log(log.join('\n'));
  const b64 = await page.evaluate(() => window.__glbB64);
  const buf = Buffer.from(b64, 'base64');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, buf);
  console.log(`写出 ${out}  ${(buf.length / 1024).toFixed(0)} KB`);
  await browser.close();
})();
