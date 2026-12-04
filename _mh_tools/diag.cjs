// 判定诊断：node diag.cjs <url> <weapon> <dist>
const puppeteer = require('puppeteer-core');

(async () => {
  const url = process.argv[2];
  const weapon = process.argv[3] || 'gs';
  const dist = +(process.argv[4] || 2.8);
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--window-size=960,540'],
    defaultViewport: { width: 960, height: 540 },
  });
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: 'load', timeout: 90000 });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  await sleep(3000);
  await page.evaluate(
    (weapon, dist) => {
      const g = window.__mh;
      const h = g.hunter;
      const m = g.monsters[0];
      g.save.weapon = weapon;
      g.applyGear();
      m._stCombat = function (dt) {
        this._stop(dt, 10);
      };
      m._setState('combat');
      m.cool = 9999;
      h.pos.set(m.pos.x + Math.sin(m.yaw) * dist, 0, m.pos.z + Math.cos(m.yaw) * dist);
      h.yaw = Math.atan2(m.pos.x - h.pos.x, m.pos.z - h.pos.z);
      window.__log = [];
      const up = h._updateBlade.bind(h);
      h._updateBlade = function (dt) {
        up(dt);
        if (this.state !== 'attack' || !this.move) return;
        let best = 1e9;
        let part = '';
        for (const c of m.body.capsules) {
          // 线段到线段最近距离（简化：采样）
          for (let i = 0; i <= 8; i++) {
            const p = this.bA.clone().lerp(this.bB, i / 8);
            for (let j = 0; j <= 8; j++) {
              const q = c.a.clone().lerp(c.b, j / 8);
              const d = p.distanceTo(q) - c.r - 0.28;
              if (d < best) {
                best = d;
                part = c.part;
              }
            }
          }
        }
        window.__log.push({
          id: this.move.id,
          t: +this.moveT.toFixed(3),
          act: this.activeHits.length,
          gap: +best.toFixed(2),
          part,
          tipUp: +(this.bB.y - this.pos.y).toFixed(2),
          tipFwd: +((this.bB.x - this.pos.x) * Math.sin(this.yaw) + (this.bB.z - this.pos.z) * Math.cos(this.yaw)).toFixed(2),
          dC: +Math.hypot(m.pos.x - this.pos.x, m.pos.z - this.pos.z).toFixed(2),
        });
      };
      g.input.tap('attack');
    },
    weapon,
    dist
  );
  await sleep(3500);
  const log = await page.evaluate(() => window.__log);
  for (const l of log) console.log(JSON.stringify(l));
  await browser.close();
})();
