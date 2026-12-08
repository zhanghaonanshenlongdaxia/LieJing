// 自动狩猎机器人（仅用于自动化测试：?bot=1）
export class Bot {
  constructor(game) {
    this.g = game;
    this.atkT = 0;
    this.dodgeT = 2;
    this.t = 0;
  }

  update(dt) {
    const g = this.g;
    const h = g.hunter;
    const input = g.input;
    this.t += dt;
    const m = g.nearestMonster(600);
    if (!m) {
      input.setMove(0, 0);
      return;
    }
    g.cam.locked = m;
    const d = Math.hypot(m.pos.x - h.pos.x, m.pos.z - h.pos.z);
    const reach = m.radius + 1.1;
    input.setMove(0, d > reach ? 1 : 0);
    this.atkT -= dt;
    if (d < reach + 1.4 && this.atkT <= 0) {
      input.tap(Math.random() < 0.75 ? 'attack' : 'special');
      this.atkT = 0.22 + Math.random() * 0.4;
    }
    if (h.state === 'move') {
      if (h.hp < h.maxHp * 0.55 && h.items[0].count > 0) {
        h.itemIdx = 0;
        input.tap('item');
      } else if (h.sharp < h.sharpMax * 0.25 && m.state !== 'attack') {
        h.itemIdx = 3;
        input.tap('item');
      }
    }
    this.dodgeT -= dt;
    if (m.state === 'attack' && this.dodgeT <= 0 && d < 10) {
      input.tap('dodge');
      this.dodgeT = 0.9 + Math.random() * 1.3;
    }
  }
}
