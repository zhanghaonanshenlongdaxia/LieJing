// 诊断：大剑蓄力时的状态 / 速度 / 腿部动画 / 转向
const puppeteer = require('puppeteer-core');

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 900, height: 520 });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 140)));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));

  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&bot=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(1500);
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(1800);

  // 进入蓄力：按住攻击键 + 推摇杆（用真实键盘状态，绕开 bot 的 setMove）
  await page.evaluate(`(()=>{
    const h = __mh.hunter;
    h.input.down = (k) => k === 'attack';
    h.input.setMove = () => {};   // 屏蔽 bot 的移动注入，改由我控制
    h.input.moveOverride = { x: 0, y: 1 };
    return 1;
  })()`);
  await sleep(1500);

  const samples = await page.evaluate(`(()=>{
    const h = __mh.hunter;
    const P = { FOOT_L: 18, FOOT_R: 22, HIPS_P: 0, HIPS_R: 3 };
    const snap = () => ({
      状态: h.state,
      段: h.gsStage,
      蓄力层: h.chargeLv,
      速度: +Math.hypot(h.vel.x, h.vel.z).toFixed(2),
      wish长: +h.wishLen.toFixed(2),
      期望朝向: +Math.atan2(h.wishX, h.wishZ).toFixed(3),
      当前朝向: +h.yaw.toFixed(3),
      walkPhase: +h.walkPhase.toFixed(3),
      脚L规格: h.spec.footL.map((v) => +v.toFixed(3)),
      脚R规格: h.spec.footR.map((v) => +v.toFixed(3)),
      脚L模型: Array.from(h.rig.pose.slice(P.FOOT_L, P.FOOT_L + 4)).map((v) => +v.toFixed(3)),
      脚R模型: Array.from(h.rig.pose.slice(P.FOOT_R, P.FOOT_R + 4)).map((v) => +v.toFixed(3)),
      胯模型: Array.from(h.rig.pose.slice(P.HIPS_P, P.HIPS_P + 3)).map((v) => +v.toFixed(3)),
      刀位置: h.spec.wpn.p.map((v) => +v.toFixed(3)),
    });
    return new Promise((res) => {
      const out = [];
      let i = 0;
      const timer = setInterval(() => {
        out.push(snap());
        if (++i >= 4) { clearInterval(timer); res(out); }
      }, 260);
    });
  })()`);
  say('蓄力中连续采样', samples);

  // 转向测试：蓄力中把摇杆从"前"改成"右"
  const turn = await page.evaluate(`(()=>{
    const h = __mh.hunter;
    const yaw0 = h.yaw;
    const want0 = Math.atan2(h.wishX, h.wishZ);
    const st = h.input.state;
    st.up.down = false; st.right.down = true; st.left.down = false; st.down.down = false;
    h.input.moveOverride = { x: 1, y: 0 }; // 改成横移
    return new Promise((res) => setTimeout(() => {
      const want1 = Math.atan2(h.wishX, h.wishZ);
      res({
        输入moveX: +h.input.moveX.toFixed(3),
        输入moveY: +h.input.moveY.toFixed(3),
        override: JSON.stringify(h.input.moveOverride || null),
        期望朝向变化: +(want1 - want0).toFixed(3),
        实际朝向变化: +(h.yaw - yaw0).toFixed(3),
        新的期望朝向: +want1.toFixed(3),
        当前朝向: +h.yaw.toFixed(3),
        与期望的误差: +Math.abs(((h.yaw - want1 + Math.PI * 3) % (Math.PI * 2)) - Math.PI).toFixed(3),
        速度: +Math.hypot(h.vel.x, h.vel.z).toFixed(2),
      });
    }, 1400));
  })()`);
  say('蓄力中转向（推右）', turn);

  say('页面错误', errs.slice(0, 5));
  await browser.close();
})().catch((e) => {
  console.log('ERR', String(e).slice(0, 300));
  process.exit(1);
});
