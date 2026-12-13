// 在一次性用户目录中验证 dist，远程配置用仓库样本，无需 Vite 或 TapTap 宿主。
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
    await page.setViewport({ width: 844, height: 390, hasTouch: true, isMobile: true });
    const url = pathToFileURL(path.resolve(__dirname, '../mh-wildlands/dist/index.html')).href + '?touch=1&quality=mobile';
    const config = readFileSync(path.resolve(__dirname, '../taptap_assets/config.json'), 'utf8');
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text().slice(0, 200)); });
    await page.setRequestInterception(true);
    page.on('request', r => /^https?:/.test(r.url())
      ? r.respond({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: config })
      : r.continue());
    const open = async (suffix = '') => {
      await page.goto(url + suffix, { timeout: 90000 });
      await page.waitForFunction(() => window.__mh?.perfFrames >= 1);
    };
    const disk = () => page.evaluate(() => localStorage.getItem('mh-wildlands-save-v1'));
    await open();
    await page.evaluate(() => {
      const g = __mh;
      g.startQuest('q1');
      g.fail('放弃任务');
      g.phaseT = 0;
      g.updateHunt(0.016);
    });
    const failed = JSON.parse(await disk());
    assert.equal(failed.stats.hunts, 0);
    assert.equal(failed.hunt, null);
    assert.equal(failed.achievements.includes('first_hunt'), false);
    assert.equal(await page.evaluate(() => __mh.tapInfo().score), 0);
    console.log('OK 放弃任务无奖励、无首猎成就、无积分');

    await page.evaluate(() => {
      const g = __mh, h = g.hunter;
      g.startQuest('q1');
      g.huntTime = 321;
      g.questTime = 2679;
      g.faints = 2;
      h.pos.set(11, g.world.heightAt(11, 128), 128);
      h.hp = 50;
      h.sharp = 23;
      h.items[0].count = 3;
      const m = g.monsters[0];
      m.takeHit({ part: 'head', power: 440 });
      m.takeHit({ part: 'tail', power: 700 });
      g.doCarve(m.tailPiece);
      m.hp = 99;
      g.combat.addTrap(h.pos, 12);
      g.openPause();
    });
    await open();
    const restored = await page.evaluate(() => {
      const g = __mh;
      document.querySelector('[data-a="start"]').click();
      document.querySelector('.quest.resume').click();
      const h = g.hunter, m = g.monsters[0];
      return [g.huntTime, g.questTime, g.faints, h.hp, h.sharp, h.items[0].count, h.pos.x, h.pos.z,
        m.hp, m.body.hornBroken, m.body.tailCut, m.tailPiece.carves, g.huntMats.jagras_tail, g.combat.traps[0].t];
    });
    assert.deepEqual(restored, [321, 2679, 2, 50, 23, 3, 11, 128, 99, true, true, 0, 1, 12]);
    console.log('OK 整页重载后恢复猎人、怪物、计时、断尾剥取、部位和陷阱');

    const results = await page.evaluate(() => {
      const g = __mh;
      g.save.hunt = { q: 'q1', t: 45, items: { potion: 4 }, mats: { jagras_scale: 2 } };
      g.resumeHunt();
      const legacy = [g.questTime, g.hunter.items[0].count, g.huntMats.jagras_scale];
      g.startQuest('q6');
      g.monsters[0].takeHit({ part: 'body', power: 999999 });
      g.monsters[1].hp = 333;
      g.saveHuntState();
      g.resumeHunt();
      const dual = [g.phase, g.monsters[0].state, g.monsters[1].hp];
      g.startQuest('q2');
      const m = g.monsters[0];
      m.hp = 400;
      m.trap();
      m.tranq();
      g.saveHuntState();
      g.resumeHunt();
      g.monsters[0].tranq();
      g.resumeHunt();
      const clear = g.phase;
      g.phaseT = 0;
      g.updateHunt(0.016);
      g.finishQuest(true);
      return { legacy, dual, clear, cash: g.save.money, stats: g.save.stats, got: g.save.achievements, hunt: g.save.hunt };
    });
    assert.deepEqual(results.legacy, [2955, 4, 2]);
    assert.deepEqual(results.dual, ['active', 'dead', 333]);
    assert.equal(results.clear, 'clear');
    assert.equal(results.cash, 900);
    assert.equal(results.stats.hunts, 1);
    assert.equal(results.stats.captures, 1);
    assert.ok(results.got.includes('first_capture') && results.got.includes('first_hunt'));
    assert.equal(results.hunt, null);
    console.log('OK 旧存档、双目标、捕获、结算中续玩、奖励仅一次');

    const field = await page.evaluate(() => {
      const g = __mh;
      g.startQuest('q1');
      const h = g.hunter;
      h.pos.copy(g.world.berries[0].pos);
      const it = g.findInteract();
      g.doInteract(it);
      g.resumeHunt();
      const gathered = [it.type, h.items[2].count, g.findInteract() === null];
      h.hp = 0;
      h.state = 'faint';
      g.onFaint();
      g.resumeHunt();
      const down = [g.faints, h.state, h.hp];
      for (let i = 0; i < 72; i++) g.updateHunt(0.05);
      return { gathered, down, camp: [h.hp, g.faints, h.pos.distanceTo(g.world.spawn.pos)] };
    });
    assert.deepEqual(field.gathered, ['berry', 6, true]);
    assert.deepEqual(field.down, [1, 'faint', 0]);
    assert.deepEqual(field.camp, [100, 1, 0]);
    console.log('OK 浆果只采一次，力尽期间读档仍按时回营');

    await page.evaluate(() => __mh.openPause());
    const before = await disk();
    await open('&nosave=1');
    await page.evaluate(() => {
      __mh.startQuest('q1');
      __mh.saveHuntState();
      __mh.finishQuest(false);
    });
    assert.equal(await disk(), before);
    assert.deepEqual(errors, []);
    console.log('OK nosave 模式完整保留原档，未发生页面错误');
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
