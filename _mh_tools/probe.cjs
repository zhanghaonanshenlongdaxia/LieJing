// 刀刃轨迹探针：node probe.cjs <url> <weapon>
const puppeteer = require('puppeteer-core');

(async () => {
  const url = process.argv[2];
  const weapon = process.argv[3] || 'gs';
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
  await page.evaluate((weapon) => {
    const g = window.__mh;
    const h = g.hunter;
    const m = g.monsters[0];
    window.__m = m;
    g.save.weapon = weapon;
    g.applyGear();
    m._stCombat = function (dt) {
      this._stop(dt, 10);
    };
    m._setState('combat');
    m.cool = 9999;
    h.pos.set(m.pos.x + Math.sin(m.yaw) * 6, 0, m.pos.z + Math.cos(m.yaw) * 6);
    h.yaw = Math.atan2(m.pos.x - h.pos.x, m.pos.z - h.pos.z);
    window.__probe = [];
    const orig = h._updateBlade.bind(h);
    h._updateBlade = function (dt) {
      orig(dt);
      if (this.state === 'attack' && this.move) {
        const fx = Math.sin(this.yaw);
        const fz = Math.cos(this.yaw);
        const rel = (p) => [+(p.x - this.pos.x).toFixed(2), +(p.y - this.pos.y).toFixed(2), +(p.z - this.pos.z).toFixed(2)];
        const a = rel(this.bA);
        const b = rel(this.bB);
        const P_WPN_DIR = 29;
        const tg = this.rig.target;
        const ps = this.rig.pose;
        const gy = new (this.bA.constructor)(0, 1, 0).transformDirection(this.rig.weapon.group.matrixWorld);
        window.__probe.push({
          id: this.move.id,
          t: +this.moveT.toFixed(2),
          tdir: [tg[P_WPN_DIR], tg[P_WPN_DIR + 1], tg[P_WPN_DIR + 2]].map((v) => +v.toFixed(2)),
          pdir: [ps[P_WPN_DIR], ps[P_WPN_DIR + 1], ps[P_WPN_DIR + 2]].map((v) => +v.toFixed(2)),
          gdir: [gy.x, gy.y, gy.z].map((v) => +v.toFixed(2)),
          hol: +this.rig.pose[51].toFixed(2),
          drawn: this.drawn,
          fwdA: +(a[0] * fx + a[2] * fz).toFixed(2),
          upA: a[1],
          fwdB: +(b[0] * fx + b[2] * fz).toFixed(2),
          upB: b[1],
          sideB: +(b[0] * fz - b[2] * fx).toFixed(2),
          hits: this.move.hits.map((x, i) => (this.move.hitDone[i] ? 1 : 0)).join(''),
        });
      }
    };
  }, weapon);
  await page.evaluate(() => window.__mh.input.tap('attack'));
  await sleep(2500);
  await page.evaluate(() => window.__mh.input.tap('attack'));
  await sleep(2500);
  const r = await page.evaluate(() => {
    const g = window.__mh;
    const h = g.hunter;
    const m = window.__m;
    // 怪物各部位到猎人的最近表面距离
    const near = {};
    for (const c of m.body.capsules) {
      let best = 1e9;
      for (let i = 0; i <= 10; i++) {
        const p = c.a.clone().lerp(c.b, i / 10);
        const d = Math.hypot(p.x - h.pos.x, p.z - h.pos.z) - c.r;
        if (d < best) best = d;
      }
      if (!near[c.part] || best < near[c.part]) near[c.part] = +best.toFixed(2);
    }
    return { probe: window.__probe, near, dist: +Math.hypot(m.pos.x - h.pos.x, m.pos.z - h.pos.z).toFixed(2), mhp: Math.round(m.hp), max: m.maxHp };
  });
  const byMove = {};
  for (const p of r.probe) {
    const k = p.id;
    if (!byMove[k]) byMove[k] = { n: 0, maxFwdB: -9, maxFwdA: -9, minUpB: 9, maxUpB: -9, hit: 0, t0: p.t, t1: p.t };
    const b = byMove[k];
    b.n++;
    b.maxFwdB = Math.max(b.maxFwdB, p.fwdB);
    b.maxFwdA = Math.max(b.maxFwdA, p.fwdA);
    b.minUpB = Math.min(b.minUpB, p.upB);
    b.maxUpB = Math.max(b.maxUpB, p.upB);
    b.t1 = p.t;
    if (p.hits.includes('1')) b.hit = 1;
  }
  console.log('dist', r.dist, 'near', JSON.stringify(r.near), 'mhp', r.mhp, '/', r.max);
  for (const k in byMove) console.log(k, JSON.stringify(byMove[k]));
  console.log('samples', r.probe.length);
  console.log(JSON.stringify(r.probe.slice(0, 60)));
  console.log('--- logs', logs.slice(0, 5).join('\n'));
  await browser.close();
})();
