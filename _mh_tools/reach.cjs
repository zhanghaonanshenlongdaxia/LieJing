// 武器判定距离测试：node reach.cjs <url>
const puppeteer = require('puppeteer-core');

(async () => {
  const url = process.argv[2];
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=960,540'],
    defaultViewport: { width: 960, height: 540 },
  });
  const page = await browser.newPage();
  const logs = [];
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
  await page.goto(url, { waitUntil: 'load', timeout: 90000 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(3000);
  await page.evaluate(() => {
    const g = window.__mh;
    const m = g.monsters[0];
    window.__m = m;
    window.__hits = [];
    const od = g.combat.onDamage;
    g.combat.onDamage = (p, v, w, b) => {
      window.__hits.push([Math.round(v), w ? 1 : 0, b ? 1 : 0]);
      if (od) od(p, v, w, b);
    };
    m._stCombat = function (dt) {
      this._stop(dt, 10);
    };
    m._setState('combat');
    m.cool = 9999;
    window.__atk = 0;
    window.__take = 0;
    window.__states = {};
    const h = g.hunter;
    const sa = h._startAttack.bind(h);
    h._startAttack = function (id) {
      window.__atk++;
      return sa(id);
    };
    const th = m.takeHit.bind(m);
    m.takeHit = function (o) {
      window.__take++;
      return th(o);
    };
    const up = h._updateBlade.bind(h);
    h._updateBlade = function (dt) {
      up(dt);
      const k = this.state + (this.move ? ':' + this.move.id : '');
      window.__states[k] = (window.__states[k] || 0) + 1;
    };
  });
  for (const w of ['gs', 'ls', 'db']) {
    for (const d of [1.8, 2.3, 2.8, 3.3, 3.8]) {
      await page.evaluate(
        (w, d) => {
          const g = window.__mh;
          const h = g.hunter;
          const m = window.__m;
          g.save.weapon = w;
          g.applyGear();
          m._setState('combat');
          m.cool = 9999;
          m.hp = m.maxHp;
          window.__hits = [];
          window.__atk = 0;
          window.__take = 0;
          window.__states = {};
          h.pos.set(m.pos.x + Math.sin(m.yaw) * d, 0, m.pos.z + Math.cos(m.yaw) * d);
          h.yaw = Math.atan2(m.pos.x - h.pos.x, m.pos.z - h.pos.z);
          if (window.__t) clearInterval(window.__t);
          window.__t = setInterval(() => {
            g.input.tap('attack');
          }, 250);
        },
        w,
        d
      );
      await sleep(4500);
      const r = await page.evaluate(() => {
        const g = window.__mh;
        const h = g.hunter;
        const m = window.__m;
        return {
          hits: window.__hits.length,
          sum: window.__hits.reduce((a, b) => a + b[0], 0),
          weak: window.__hits.filter((x) => x[1]).length,
          bounce: window.__hits.filter((x) => x[2]).length,
          dist: +Math.hypot(m.pos.x - h.pos.x, m.pos.z - h.pos.z).toFixed(2),
          st: h.state,
          sharp: +h.sharp.toFixed(2),
          mst: m.state,
          atk: window.__atk,
          take: window.__take,
          states: window.__states,
          yawErr: +(Math.atan2(m.pos.x - h.pos.x, m.pos.z - h.pos.z) - h.yaw).toFixed(2),
        };
      });
      console.log(`${w} d=${d} -> ${JSON.stringify(r)}`);
    }
  }
  console.log('--- logs', logs.slice(0, 10).join('\n'));
  await browser.close();
})();
