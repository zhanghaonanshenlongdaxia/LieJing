// 战斗系统：刀刃扫掠判定、伤害结算、顿帧/震屏/特效、躯体推挤、陷阱与麻醉玉
import * as THREE from 'three';
import { SHARP } from '../data/data.js';
import { segSegDistSq, pointSegDistSq, clamp, rand } from '../core/utils.js';

const SPIRIT_BUFF = [1, 1.05, 1.1, 1.2];
const BLADE_R = 0.28;
const _c1 = new THREE.Vector3();
const _c2 = new THREE.Vector3();
const _pt = new THREE.Vector3();
const _m1 = new THREE.Vector3();
const _m2 = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _d0 = new THREE.Vector3();
const _d1 = new THREE.Vector3();
const _d2 = new THREE.Vector3();

const lv = (v, i) => (Array.isArray(v) ? v[clamp(i, 0, v.length - 1)] : v);

export class Combat {
  constructor(scene, world, fx, audio, hunter, cam, input) {
    this.scene = scene;
    this.world = world;
    this.fx = fx;
    this.audio = audio;
    this.hunter = hunter;
    this.cam = cam;
    this.input = input;
    this.monsters = [];
    this.traps = [];
    this.bombs = [];
    this.onDamage = null;
    this.onEvent = null;
  }

  setMonsters(list) {
    this.monsters = list;
    for (const m of list) m.hitMemo = { seq: -1, set: new Set() };
  }

  clear() {
    for (const t of this.traps) this._disposeItem(t.mesh);
    for (const b of this.bombs) this._disposeItem(b.mesh);
    this.traps.length = 0;
    this.bombs.length = 0;
  }

  _disposeItem(mesh) {
    this.scene.remove(mesh);
    const resources = new Set();
    mesh.traverse(o => {
      if (o.isMesh) resources.add(o.geometry).add(o.material);
    });
    for (const resource of resources) resource.dispose();
  }

  sfx(name, o) {
    try {
      this.audio.play(name, o);
    } catch (e) {
      /* 忽略未知音效 */
    }
  }

  // ---------------------------------------------------------------- 事件入口
  onHunterEvent(type, data) {
    if (type === 'placeTrap') this.addTrap(data);
    else if (type === 'throwTranq') this.addBomb(data);
    else if (type === 'hurt') {
      this.cam.shake(data.knock === 'down' ? 0.65 : 0.4);
      this.input.rumble(0.9, 0.6, 200);
    } else if (type === 'faint') {
      this.cam.shake(0.8);
    } else if (type === 'foresight') {
      this.cam.kick(5);
    }
  }

  onMonsterEvent(mon, type, data) {
    const h = this.hunter;
    if (type === 'roar') {
      this.cam.shake(0.55);
      const d = h.pos.distanceTo(mon.pos);
      if (d < data.radius && h.state !== 'faint' && h.iframe <= 0 && h.invuln <= 0 && !h.armorActive && h.state !== 'down') {
        h.move = null;
        h.sprinting = false;
        h.state = 'hit';
        h.stateT = 0;
      }
    } else if (type === 'impact') {
      this.cam.shakeAt(data.pos, data.power);
    } else if (type === 'hitHunter') {
      if (data.res === 'down' || data.res === 'faint') this.cam.shake(0.6);
      else if (data.res === 'hit') this.cam.shake(0.35);
      else if (data.res === 'armor') {
        this.cam.shake(0.2);
        this.fx.sparks(h.pos.clone().setY(h.pos.y + 1.2), null, 10, 0xfff0c0, 2.5);
      }
    } else if (type === 'die' || type === 'capture') {
      this.cam.shake(0.7);
      this.cam.kick(6);
    }
    if (this.onEvent) this.onEvent(type, data, mon);
  }

  // ---------------------------------------------------------------- 每帧
  update(dt) {
    this._weaponHits();
    this._bodyPush();
    this._updateTraps(dt);
    this._updateBombs(dt);
  }

  _weaponHits() {
    const h = this.hunter;
    if (h.state !== 'attack' || !h.move || !h.activeHits.length) return;
    const m = h.move;
    const sharp = h.sharpLv;
    const smul = SHARP[sharp].mul;
    const buff = SPIRIT_BUFF[h.spiritLv] * (h.demon ? 1.15 : 1);
    const p = h.prev;
    const blades = h.dual
      ? [
          [p.a0, p.b0, h.bA, h.bB],
          [p.a1, p.b1, h.b2A, h.b2B],
        ]
      : [[p.a0, p.b0, h.bA, h.bB]];

    for (const i of h.activeHits) {
      if (m.hitDone[i]) continue;
      const hit = m.hits[i];
      for (const mon of this.monsters) {
        if (!mon.targetable) continue;
        const memo = mon.hitMemo;
        // 每次出招（新的一次攻击实例）都重新允许命中，否则同一招式第二次挥砍会被记成“已命中”
        if (memo.seq !== h.attackSeq) {
          memo.seq = h.attackSeq;
          memo.set.clear();
        }
        if (memo.set.has(i)) continue;
        // 找最近的部位
        let best = null;
        let bestD = Infinity;
        for (const cap of mon.body.capsules) {
          let d;
          if (hit.body) {
            _pt.copy(h.pos);
            _pt.y += 1.0;
            d = Math.sqrt(pointSegDistSq(_pt, cap.a, cap.b, _c2)) - cap.r - 0.5;
            _c1.copy(_pt);
          } else {
            d = Infinity;
            for (const b of blades) {
              // 上一帧 / 当前帧 / 中点的刀身线段
              for (const s of [0, 0.5, 1]) {
                _m1.lerpVectors(b[0], b[2], s);
                _m2.lerpVectors(b[1], b[3], s);
                const dd = Math.sqrt(segSegDistSq(_m1, _m2, cap.a, cap.b, _c1, _c2)) - cap.r - BLADE_R;
                if (dd < d) {
                  d = dd;
                  _pt.copy(_c2);
                }
              }
              // 弧线插值：刃根线性插值、刃方向插值后归一化，避免低帧率时弦线漏判
              _d0.subVectors(b[1], b[0]);
              _d1.subVectors(b[3], b[2]);
              const l0 = _d0.length();
              const l1 = _d1.length();
              if (l0 > 1e-4 && l1 > 1e-4) {
                _d0.divideScalar(l0);
                _d1.divideScalar(l1);
                for (let k = 1; k < 4; k++) {
                  const s = k / 4;
                  _m1.lerpVectors(b[0], b[2], s);
                  _d2.lerpVectors(_d0, _d1, s).normalize();
                  _m2.copy(_m1).addScaledVector(_d2, l0 + (l1 - l0) * s);
                  const dd = Math.sqrt(segSegDistSq(_m1, _m2, cap.a, cap.b, _c1, _c2)) - cap.r - BLADE_R;
                  if (dd < d) {
                    d = dd;
                    _pt.copy(_c2);
                  }
                }
              }
            }
          }
          if (d < bestD) {
            bestD = d;
            best = cap;
          }
        }
        if (!best || bestD > 0) {
          // 兜底：刀身扫掠没碰到时，用「身前扇形」判定，避免贴身挥空（手感优先）
          if (hit.body) continue;
          let reach = 0;
          for (const b of blades) reach = Math.max(reach, _d0.subVectors(b[3], b[2]).length());
          reach += 0.9;
          const fx = Math.sin(h.yaw);
          const fz = Math.cos(h.yaw);
          let coneBest = null;
          let coneD = Infinity;
          for (const cap of mon.body.capsules) {
            _c1.subVectors(cap.b, cap.a);
            const l2 = _c1.lengthSq();
            _c2.subVectors(h.pos, cap.a);
            _c2.y += 1.2;
            const t = l2 > 1e-6 ? clamp(_c2.dot(_c1) / l2, 0, 1) : 0;
            _c2.copy(cap.a).addScaledVector(_c1, t);
            const dy = _c2.y - h.pos.y;
            if (dy < -0.6 || dy > 4.8) continue;
            const dx = _c2.x - h.pos.x;
            const dz = _c2.z - h.pos.z;
            const hd = Math.hypot(dx, dz);
            const gap = hd - cap.r;
            if (gap > reach) continue;
            if (hd > 0.35 && (dx * fx + dz * fz) / hd < 0.45) continue;
            if (gap < coneD) {
              coneD = gap;
              coneBest = cap;
              _pt.copy(_c2);
            }
          }
          if (!coneBest) continue;
          best = coneBest;
        }
        memo.set.add(i);
        const ci = h.chargeLv;
        const sm = h.move && h.move.spirit ? (h.spiritMul || 1) : 1;
        const power = ((lv(hit.mv, ci) * h.atk) / 100) * smul * buff * sm;
        _dir.set(best.b.x - best.a.x, 0, best.b.z - best.a.z);
        if (_dir.lengthSq() < 1e-6) _dir.set(Math.sin(h.yaw), 0, Math.cos(h.yaw));
        _dir.normalize();
        const point = _pt.clone();
        const res = mon.takeHit({
          part: best.part,
          power,
          dmgType: hit.blunt ? 'blunt' : 'sever',
          point,
          dir: _dir,
          heavy: !!hit.heavy,
          sharp,
        });
        if (!res) continue;
        const hitstop = lv(hit.hitstop, ci);
        h.registerHit(i, { bounced: res.bounced, weak: res.weak, hitstop });
        mon.hitstopT = Math.max(mon.hitstopT || 0, hitstop);
        this._hitFx(point, _dir, hit, res, ci);
        if (this.onDamage) this.onDamage(point, res.damage, res.weak, res.bounced);
        if (this.onEvent) this.onEvent('hit', { res, hit, mon }, mon);
        if (m.hitDone[i]) break;
      }
    }
  }

  _hitFx(point, dir, hit, res, ci) {
    const shake = lv(hit.shake, ci) * (res.weak ? 1.25 : 1);
    this.cam.shake(shake * 0.55);
    if (hit.heavy) this.cam.kick(2 + shake * 3);
    this.input.rumble(res.weak ? 0.9 : 0.6, 0.4, 90 + shake * 160);
    if (res.bounced) {
      this.fx.sparks(point, dir, 18, 0xfff0c0, 3.2);
      this.fx.flash(point, 0xffffff, 1.4, 0.08);
      this.sfx('hit_bounce', { vol: 0.9, pitch: rand(0.95, 1.1) });
      return;
    }
    const n = res.weak ? 22 : hit.heavy ? 16 : 9;
    this.fx.blood(point, dir, n, res.weak ? 1.5 : 1);
    if (hit.blunt) {
      this.fx.sparks(point, dir, 6, 0xffe0b0, 1.6);
      this.sfx('hit_blunt', { vol: 0.9, pitch: rand(0.92, 1.08) });
    } else {
      this.sfx(res.weak ? 'hit_weak' : hit.heavy ? 'hit_heavy' : 'hit_light', { vol: 0.9, pitch: rand(0.94, 1.08) });
    }
    if (hit.heavy || res.weak) this.fx.flash(point, res.weak ? 0xffe9a0 : 0xfff1c0, res.weak ? 2.6 : 2.0, 0.1);
    if (res.weak) this.fx.ring(point, 0.2, 1.8, 0.22, 0xffe9a0, 0.6);
  }

  _bodyPush() {
    const h = this.hunter;
    if (h.state === 'faint') return;
    const R = 0.42;
    for (const mon of this.monsters) {
      if (mon.pose.air > 1.2) continue;
      for (const cap of mon.body.capsules) {
        if (cap.part === 'wing') continue;
        _pt.copy(h.pos);
        _pt.y += 0.9;
        const d2 = pointSegDistSq(_pt, cap.a, cap.b, _c1);
        const rr = cap.r + R;
        if (d2 >= rr * rr) continue;
        let dx = h.pos.x - _c1.x;
        let dz = h.pos.z - _c1.z;
        let d = Math.hypot(dx, dz);
        if (d < 1e-3) {
          dx = -Math.sin(h.yaw);
          dz = -Math.cos(h.yaw);
          d = 1;
        }
        h.pos.x = _c1.x + (dx / d) * rr;
        h.pos.z = _c1.z + (dz / d) * rr;
      }
    }
  }

  // ---------------------------------------------------------------- 陷阱
  addTrap(pos, elapsed = 0) {
    const g = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.7, 1.9, 0.1, 20),
      new THREE.MeshStandardMaterial({ color: 0x3a3f46, roughness: 0.6, metalness: 0.5 })
    );
    disc.position.y = 0.06;
    disc.receiveShadow = true;
    g.add(disc);
    const spikeGeo = new THREE.ConeGeometry(0.14, 0.5, 5);
    const spikeMat = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.35, metalness: 0.8 });
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Mesh(spikeGeo, spikeMat);
      const a = (i / 8) * Math.PI * 2;
      s.position.set(Math.cos(a) * 1.45, 0.3, Math.sin(a) * 1.45);
      s.castShadow = true;
      g.add(s);
    }
    const y = this.world.heightAt(pos.x, pos.z);
    g.position.set(pos.x, y, pos.z);
    this.scene.add(g);
    this.traps.push({ pos: new THREE.Vector3(pos.x, y, pos.z), r: 2.0, mesh: g, t: elapsed, used: false, usedT: 0 });
    if (!elapsed) this.fx.dust(g.position, 8, 1.2);
  }

  _updateTraps(dt) {
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const t = this.traps[i];
      t.t += dt;
      if (!t.used) {
        for (const mon of this.monsters) {
          if (!mon.targetable || mon.pose.air > 0.5) continue;
          const d = Math.hypot(mon.pos.x - t.pos.x, mon.pos.z - t.pos.z);
          if (d < t.r + mon.radius * 0.35 && mon.trap()) {
            t.used = true;
            this.fx.groundSlam(t.pos, 3.2);
            this.fx.dust(t.pos, 16, 1.8);
            this.sfx('trap_snap', { vol: 1 });
            this.cam.shakeAt(t.pos, 0.6);
            break;
          }
        }
      } else {
        t.usedT += dt;
      }
      if (t.t > 100 || t.usedT > 8.5) {
        this._disposeItem(t.mesh);
        this.traps.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- 麻醉玉
  addBomb(target) {
    const h = this.hunter;
    const start = new THREE.Vector3(h.pos.x, h.pos.y + 1.4, h.pos.z);
    const end = new THREE.Vector3(target.x, this.world.heightAt(target.x, target.z) + 0.3, target.z);
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: 0xd9a8ff }));
    mesh.position.copy(start);
    this.scene.add(mesh);
    this.bombs.push({ start, end, t: 0, dur: 0.42, mesh });
  }

  _updateBombs(dt) {
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.t += dt;
      const u = clamp(b.t / b.dur, 0, 1);
      b.mesh.position.lerpVectors(b.start, b.end, u);
      b.mesh.position.y += Math.sin(u * Math.PI) * 1.6;
      if (u >= 1) {
        const p = b.end;
        this.fx.smoke(p, 12, 1.5, 0xcdb6e8);
        this.fx.ring(p, 0.3, 4.4, 0.45, 0xd9a8ff, 0.6);
        this.sfx('tranq', { vol: 0.9 });
        for (const mon of this.monsters) {
          if (!mon.targetable) continue;
          if (Math.hypot(mon.pos.x - p.x, mon.pos.z - p.z) < 4.8 + mon.radius * 0.5) mon.tranq();
        }
        this._disposeItem(b.mesh);
        this.bombs.splice(i, 1);
      }
    }
  }
}
