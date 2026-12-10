// 实机演示录制：自己驱动操作，把大剑 / 太刀 / 双刀的高光都演一遍
// 用法：node _mh_tools\capture_gameplay.cjs          正式录制（写帧）
//       node _mh_tools\capture_gameplay.cjs rehearsal  只跑一遍不写帧（排练）
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');

const EXE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const OUT = 'D:\\WebGames\\WILDLANDS\\shots\\gameplay';
const TMP = path.join(OUT, '_tmp');
const W = 1280;
const H = 720;
const FPS = 30;
const REHEARSEAL = process.argv.includes('rehearsal');

function ensure(d) { if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true }); }

// 页面内脚本：完整演出。动作在页面自己的时钟上跑，不会被截图卡住。
const SHOWCASE = `(async () => {
  const g = __mh, h = g.hunter, input = g.input;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const log = [];
  const mark = (t) => { log.push(t + ' ' + Math.round(performance.now() / 1000 * 10) / 10 + 's'); };
  g.bot.update = () => {};          // 关掉蠢 bot，改由我驱动
  input.setMove(0, 0);
  input.hold('attack', false);
  input.hold('special', false);

  const m = g.monsters[0];
  g.cam.locked = m;
  h.setWeapon('gs', 1, 0);
  // 导演模式：怪保持站位不乱跑（它照样做动作、出招攻击），猎人始终正对怪、距离稳定
  m.cfg.walk = 0; m.cfg.run = 0;
  const mx = m.pos.x, my = m.pos.y, mz = m.pos.z;
  const hp0 = m.hp;
  const director = setInterval(() => {
    m.pos.set(mx, my, mz);
    // 被怪击退太远就拉回，保证每一刀都砍得到
    const dx = h.pos.x - m.pos.x, dz = h.pos.z - m.pos.z;
    const d = Math.hypot(dx, dz);
    if (d > 2.5) {
      const k = 2.0 / d;
      h.pos.x = m.pos.x + dx * k;
      h.pos.z = m.pos.z + dz * k;
    }
  }, 30);
  // 把猎人摆到怪面前指定距离，面朝怪，镜头归位
  const face = (dist) => {
    const a = Math.atan2(h.pos.x - m.pos.x, h.pos.z - m.pos.z);
    h.pos.set(m.pos.x + Math.sin(a) * dist, m.pos.y, m.pos.z + Math.cos(a) * dist);
    h.yaw = Math.atan2(m.pos.x - h.pos.x, m.pos.z - h.pos.z);
    g.cam.snap(h);
  };
  face(1.8);
  await sleep(1000);
  mark('开场');

  // ---- 大剑：三段蓄力 ----
  input.hold('attack', true);
  await sleep(1500);
  mark('一段蓄力');
  input.hold('attack', false);
  await sleep(1500);
  input.hold('attack', true);
  await sleep(1500);
  mark('二段蓄力');
  input.hold('attack', false);
  await sleep(1500);
  input.hold('attack', true);
  await sleep(2100);
  mark('三段蓄力（举到最高）');
  input.hold('attack', false);
  await sleep(1900);
  mark('真·蓄力斩（怪血 ' + Math.round(hp0) + ' → ' + Math.round(m.hp) + '）');

  // ---- 太刀：开刃（白 → 黄 → 赤） ----
  face(1.7);
  h.setWeapon('ls', 2, 0);
  await sleep(900);
  mark('换太刀');
  for (const lv of [1, 2, 3]) {
    h.spirit = 1;
    input.hold('special', true);
    await sleep(260);
    input.hold('special', false);
    await sleep(1300);
    mark('太刀开刃 ' + lv + ' 级（气刃槽变太刀形、刀身变色）');
  }
  h.spirit = 1;
  input.hold('special', true);
  await sleep(260);
  input.hold('special', false);
  await sleep(1600);
  mark('气刃斩（怪血 ' + Math.round(m.hp) + '）');

  // ---- 双刀：搓背 + 快连段 ----
  face(1.9);
  h.setWeapon('db', 2, 0);
  await sleep(900);
  mark('换双刀');
  input.setMove(0, 1);
  await sleep(500);
  input.hold('attack', true);
  await sleep(900);
  mark('搓背蓄势');
  input.hold('attack', false);
  await sleep(1600);
  mark('搓背');
  for (let i = 0; i < 4; i++) {
    input.tap('attack');
    await sleep(340);
  }
  mark('双刀连段（怪血 ' + Math.round(m.hp) + '）');
  await sleep(900);

  // ---- 收尾：结算 ----
  g.finishQuest(true);
  await sleep(2800);
  mark('结算');
  await sleep(1800);
  clearInterval(director);
  return log;
})()`;

(async () => {
  ensure(OUT);
  if (!REHEARSEAL) {
    ensure(TMP);
    for (const f of fs.readdirSync(TMP)) {
      if (f.endsWith('.jpg')) fs.unlinkSync(path.join(TMP, f));
    }
  }

  const browser = await puppeteer.launch({
    executablePath: EXE,
    headless: false,
    args: [
      '--no-sandbox', '--use-angle=d3d11', '--enable-gpu-rasterization',
      `--window-size=${W},${H + 90}`, '--window-position=0,0',
      '--hide-scrollbars', '--mute-audio', '--disable-features=Translate',
    ],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H });
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e.message).slice(0, 120)));

  await page.goto('http://127.0.0.1:5173/?quality=high&nosave=1&bot=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await new Promise((r) => setTimeout(r, 3000));
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await new Promise((r) => setTimeout(r, 2500));

  if (REHEARSEAL) {
    const log = await page.evaluate(SHOWCASE);
    console.log('排练时间轴：');
    for (const l of log) console.log('  ' + l);
    console.log('错误数 = ' + errs.length);
    if (errs.length) console.log(errs.slice(0, 5).join('\n'));
    await browser.close();
    return;
  }

  // 一边截图一边让页面自己演
  const show = page.evaluate(SHOWCASE);
  const t0 = Date.now();
  let n = 0;
  const TOTAL = 42 * FPS; // 最多 42 秒
  while (n < TOTAL) {
    const p = path.join(TMP, 'f' + String(n).padStart(5, '0') + '.jpg');
    try {
      await page.screenshot({ path: p, type: 'jpeg', quality: 82 });
    } catch (e) {
      break;
    }
    n++;
    if (n % 150 === 0) {
      const st = await page.evaluate("(()=>{const h=__mh.hunter;return {state:h.state,stage:h.gsStage,lv:h.chargeLv,wpn:h.weaponType}})()");
      console.log('  帧 ' + n + '  ' + JSON.stringify(st) + '  ' + Math.round((Date.now() - t0) / 1000) + 's');
    }
  }
  const log = await show;
  console.log('演出时间轴：');
  for (const l of log) console.log('  ' + l);
  console.log('帧数 = ' + n + '  用时 ' + Math.round((Date.now() - t0) / 1000) + 's');
  console.log('错误数 = ' + errs.length);
  if (errs.length) console.log(errs.slice(0, 5).join('\n'));
  await browser.close();
})().catch((e) => {
  console.log('ERR', String(e).slice(0, 400));
  process.exit(1);
});
