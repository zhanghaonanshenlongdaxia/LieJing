// 使用浏览器鼠标事件验证正式包。BROWSER_EXE 可指定本机 Chromium 可执行文件。
const { launch } = require('puppeteer-core');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
async function run() {
  const browser = await launch({
    executablePath: process.env.BROWSER_EXE || 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: true,
    args: ['--mute-audio', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 960, height: 540 });
    const url = pathToFileURL(path.resolve(__dirname, '../mh-wildlands/dist/index.html')).href + '?nosave=1&quality=low';
    const config = readFileSync(path.resolve(__dirname, '../taptap_assets/config.json'), 'utf8');
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setRequestInterception(true);
    page.on('request', r => /^https?:/.test(r.url())
      ? r.respond({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: config })
      : r.continue());
    const frames = async n => {
      const f = await page.evaluate(() => __mh.perfFrames);
      await page.waitForFunction(target => __mh.perfFrames >= target, {}, f + n);
    };
    const start = async (denyLock) => {
      await page.goto(url, { timeout: 90000 });
      await page.waitForFunction(() => window.__mh?.perfFrames >= 1);
      if (denyLock) await page.evaluate(() => {
        __mh.canvas.requestPointerLock = () => Promise.reject(new DOMException('Unavailable', 'NotAllowedError'));
      });
      await page.click('[data-a=start]');
      await page.click('.quest[data-q=q1]');
      await page.waitForFunction(() => __mh.state === 'hunt');
      await frames(2);
    };
    const sequence = () => page.evaluate(() => __mh.hunter.attackSeq || 0);
    const move = () => page.evaluate(() => __mh.hunter.move?.id);
    const reset = () => page.evaluate(() => {
      const g = __mh;
      g.hunter.respawn(g.world.spawn.pos, g.world.spawn.yaw);
    });
    const quickClick = button => page.evaluate(b => {
      // 明确让按下和松开发生在同一帧，覆盖低帧率时的快速点击。
      for (const type of ['mousedown', 'mouseup']) {
        __mh.canvas.dispatchEvent(new MouseEvent(type, { button: b, bubbles: true, cancelable: true }));
      }
    }, button);

    for (const denied of [false, true]) {
      const label = denied ? '禁止指针锁定' : '正常锁定';
      await start(denied);
      assert.equal(await page.evaluate(() => __mh.input.locked), !denied, label);
      assert.equal(await sequence(), 0, '接任务不应出招');
      await page.mouse.click(480, 270);
      await frames(3);
      assert.equal(await sequence(), 1, label + ' 左键点击');
      assert.equal(await move(), 'gs_overhead');
      await reset();
      await quickClick(0);
      await frames(2);
      assert.equal(await sequence(), 2, label + ' 同帧短按');
      assert.equal(await move(), 'gs_overhead');
      console.log('OK', label, '左键与同帧快速点击');

      await reset();
      await page.mouse.down();
      await page.waitForFunction(() => __mh.hunter.state === 'gs_charge');
      await page.mouse.up();
      await frames(2);
      assert.equal(await move(), 'gs_seg1');
      assert.equal(await sequence(), 3, '松手只出招一次');

      await reset();
      await page.mouse.click(480, 270, { button: 'right' });
      await frames(3);
      assert.equal(await move(), 'gs_sweep');
      assert.equal(await sequence(), 4);
      await reset();
      await page.mouse.down({ button: 'right' });
      await page.waitForFunction(() => __mh.hunter.state === 'block');
      await page.mouse.up({ button: 'right' });
      await frames(2);
      assert.equal(await page.evaluate(() => __mh.hunter.state), 'move');
      assert.equal(await sequence(), 4, '格挡松手不应触发横扫');
      console.log('OK', label, '左键长按蓄力、右键短按与长按');

      await page.keyboard.down('p');
      await page.waitForSelector('[data-a=resume]');
      await page.keyboard.up('p');
      await quickClick(0);
      await frames(1);
      await page.click('[data-a=resume]');
      await frames(2);
      assert.equal(await sequence(), 4, '暂停时的点击不应带入战斗');
      await page.mouse.click(480, 270);
      await frames(3);
      assert.equal(await sequence(), 5, label + ' 继续游戏后左键');
      console.log('OK', label, '暂停隔离、继续后攻击');
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
