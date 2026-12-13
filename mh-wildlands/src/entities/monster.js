// 怪物：AI 状态机 + 招式表 + 部位破坏 / 断尾 / 愤怒 / 睡眠 / 捕获
import * as THREE from 'three';
import { SPECIES, MonsterBody } from './monsterBody.js';
import { TUNE } from '../data/data.js';
import { clamp, lerp, damp, angleDiff, approachAngle, rand, pick, sampleKeys, pointSegDistSq, weightedPick } from '../core/utils.js';

const CH = ['pitch', 'crouch', 'roll', 'headYaw', 'headPitch', 'lunge', 'tailYaw', 'tailLift', 'jaw', 'wing', 'flap', 'air', 'arm'];
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _hp = new THREE.Vector3();

// ---------------------------------------------------------------- 招式表
function buildAttacks(S) {
  const A = {};
  A.bite = {
    id: 'bite',
    dur: 1.55,
    track: [0, 0.6],
    min: 0,
    max: 5.4 * S,
    w: 3,
    cd: 1.5,
    keys: {
      lunge: [[0, 0], [0.5, -0.3], [0.74, 0.62], [1.15, 0.2], [1.55, 0]],
      headPitch: [[0, 0], [0.5, -0.42], [0.74, 0.52], [1.2, 0.1], [1.55, 0]],
      jaw: [[0, 0], [0.45, 0.25], [0.62, 1], [0.88, 0], [1.55, 0]],
      crouch: [[0, 0], [0.5, 0.25], [0.76, 0.42], [1.55, 0]],
      pitch: [[0, 0], [0.5, -0.1], [0.76, 0.18], [1.55, 0]],
    },
    motion: [[0.5, 0.82, 2.6 * S]],
    hits: [{ t0: 0.64, t1: 0.88, parts: ['head', 'neck'], r: 0.55 * S, dmg: 20, knock: 'flinch', push: 6 }],
    sfx: [[0.38, 'monster_growl'], [0.64, 'bite']],
  };
  A.clawSwipe = {
    id: 'clawSwipe',
    dur: 1.5,
    track: [0, 0.52],
    min: 0,
    max: 5.6 * S,
    w: 3,
    cd: 1.5,
    keys: {
      roll: [[0, 0], [0.45, -0.34], [0.72, 0.42], [1.5, 0]],
      arm: [[0, 0], [0.45, 1], [0.78, 0], [1.5, 0]],
      wing: [[0, 0], [0.4, 0.7], [0.78, 0.25], [1.5, 0]],
      lunge: [[0, 0], [0.5, 0.05], [0.72, 0.5], [1.5, 0]],
      crouch: [[0, 0], [0.45, 0.2], [0.74, 0.35], [1.5, 0]],
      headPitch: [[0, 0], [0.5, -0.2], [0.75, 0.3], [1.5, 0]],
    },
    motion: [[0.5, 0.8, 2.6 * S]],
    hits: [{ t0: 0.6, t1: 0.84, cone: { len: 5.2 * S, half: 1.05 }, dmg: 24, knock: 'flinch', push: 8 }],
    sfx: [[0.4, 'monster_growl'], [0.62, 'swing_heavy']],
  };
  A.pounce = {
    id: 'pounce',
    dur: 1.95,
    track: [0, 0.62],
    min: 4.5 * S,
    max: 11 * S,
    w: 2.4,
    cd: 3,
    keys: {
      crouch: [[0, 0], [0.55, 0.8], [0.72, 0.1], [1.3, 0.5], [1.95, 0]],
      pitch: [[0, 0], [0.55, -0.26], [0.78, 0.2], [1.3, 0.12], [1.95, 0]],
      air: [[0, 0], [0.6, 0], [0.95, 1.5 * S], [1.26, 0], [1.95, 0]],
      jaw: [[0, 0], [0.6, 0.3], [0.9, 1], [1.2, 0], [1.95, 0]],
      headPitch: [[0, 0], [0.55, -0.2], [0.95, 0.4], [1.4, 0.1], [1.95, 0]],
    },
    motion: [[0.6, 1.24, 7.5 * S]],
    hits: [{ t0: 0.86, t1: 1.32, parts: ['head', 'body', 'legF'], r: 0.7 * S, dmg: 26, knock: 'down', push: 9 }],
    sfx: [[0.45, 'monster_growl'], [1.26, 'land']],
    fx: [[1.26, 1.6, 3.2 * S]],
  };
  A.tailSweep = {
    id: 'tailSweep',
    dur: 1.75,
    track: [0, 0.3],
    spin: [0.34, 1.06, Math.PI * 1.75],
    min: 0,
    max: 6.5 * S,
    w: 2.2,
    cd: 3,
    keys: {
      tailYaw: [[0, 0], [0.3, -0.9], [0.7, 0.2], [1.1, 1.1], [1.75, 0]],
      tailLift: [[0, 0], [0.3, 0.25], [1.05, 0.25], [1.75, 0]],
      crouch: [[0, 0], [0.3, 0.3], [1.1, 0.3], [1.75, 0]],
      headYaw: [[0, 0], [0.4, 0.6], [1.1, -0.4], [1.75, 0]],
    },
    motion: [],
    hits: [{ t0: 0.4, t1: 1.08, parts: ['tail', 'body'], r: 0.6 * S, dmg: 22, knock: 'down', push: 10 }],
    sfx: [[0.3, 'monster_growl'], [0.6, 'swing_heavy']],
  };
  A.tailSlam = {
    id: 'tailSlam',
    dur: 2.05,
    behind: true,
    min: 0,
    max: 7.5 * S,
    w: 3,
    cd: 3,
    keys: {
      tailLift: [[0, 0], [0.72, 1.4], [0.96, -0.5], [1.45, -0.2], [2.05, 0]],
      pitch: [[0, 0], [0.72, -0.3], [0.96, 0.3], [2.05, 0]],
      crouch: [[0, 0], [0.72, 0.1], [0.98, 0.45], [2.05, 0]],
      headYaw: [[0, 0], [0.6, 0.7], [1.4, 0.5], [2.05, 0]],
    },
    motion: [],
    hits: [{ t0: 0.84, t1: 1.06, parts: ['tail'], r: 0.85 * S, dmg: 30, knock: 'down', push: 9 }],
    sfx: [[0.3, 'monster_growl'], [0.96, 'slam']],
    fx: [[0.96, -3.2, 3.4 * S, 'tail']],
  };
  A.charge = {
    id: 'charge',
    dur: 2.45,
    track: [0, 0.74],
    track2: [0.8, 1.8, 0.5],
    min: 8 * S,
    max: 24 * S,
    w: 2.6,
    cd: 4,
    keys: {
      crouch: [[0, 0], [0.6, 0.55], [0.82, 0.1], [1.9, 0.1], [2.45, 0]],
      pitch: [[0, 0], [0.6, -0.16], [0.82, 0.2], [2.45, 0]],
      headPitch: [[0, 0], [0.7, 0.5], [1.9, 0.5], [2.45, 0]],
      jaw: [[0, 0], [0.7, 0.4], [1.9, 0.4], [2.45, 0]],
    },
    motion: [[0.76, 1.86, 17 * S]],
    hits: [{ t0: 0.76, t1: 1.9, parts: ['head', 'body', 'legF'], r: 0.6 * S, dmg: 30, knock: 'down', push: 12 }],
    sfx: [[0.2, 'monster_growl'], [0.76, 'charge']],
    fx: [[1.9, 1.5, 2.4 * S]],
  };
  A.hornRush = {
    id: 'hornRush',
    dur: 2.3,
    track: [0, 0.7],
    track2: [0.72, 1.4, 0.6],
    min: 6 * S,
    max: 20 * S,
    w: 2.6,
    cd: 4,
    keys: {
      crouch: [[0, 0], [0.6, 0.6], [0.8, 0.15], [1.5, 0.15], [2.3, 0]],
      headPitch: [[0, 0], [0.6, 0.75], [1.3, 0.75], [1.52, -0.65], [2.3, 0]],
      pitch: [[0, 0], [0.6, 0.2], [1.3, 0.2], [1.52, -0.25], [2.3, 0]],
    },
    motion: [[0.7, 1.5, 14 * S]],
    hits: [{ t0: 0.7, t1: 1.56, parts: ['head', 'neck'], r: 0.75 * S, dmg: 34, knock: 'down', push: 13 }],
    sfx: [[0.2, 'monster_growl'], [0.7, 'charge']],
  };
  A.leapSlam = {
    id: 'leapSlam',
    dur: 2.35,
    track: [0, 0.82],
    min: 6 * S,
    max: 16 * S,
    w: 2.2,
    cd: 4,
    keys: {
      air: [[0, 0], [0.8, 0], [1.2, 3.3 * S], [1.56, 0], [2.35, 0]],
      pitch: [[0, 0], [0.8, -0.36], [1.2, 0.1], [1.56, 0.46], [2.35, 0]],
      crouch: [[0, 0], [0.76, 0.85], [0.92, 0], [1.6, 0.65], [2.35, 0]],
      jaw: [[0, 0], [0.8, 0.3], [1.3, 1], [1.7, 0], [2.35, 0]],
      wing: [[0, 0], [0.8, 0.5], [1.3, 1], [1.7, 0.2], [2.35, 0]],
    },
    motion: [[0.8, 1.52, 9.5 * S]],
    hits: [{ t0: 1.46, t1: 1.72, area: { fwd: 1.6 * S, r: 5.4 * S }, dmg: 36, knock: 'down', push: 12 }],
    sfx: [[0.4, 'monster_growl'], [1.56, 'slam']],
    fx: [[1.56, 1.6, 5.4 * S]],
  };
  A.fireball = {
    id: 'fireball',
    dur: 1.85,
    track: [0, 0.84],
    min: 7 * S,
    max: 30 * S,
    w: 2.4,
    cd: 3,
    keys: {
      headPitch: [[0, 0], [0.6, -0.55], [0.86, 0.3], [1.85, 0]],
      jaw: [[0, 0], [0.6, 0.3], [0.86, 1], [1.15, 0.2], [1.85, 0]],
      lunge: [[0, 0], [0.6, -0.32], [0.86, 0.42], [1.85, 0]],
      crouch: [[0, 0], [0.6, 0.3], [0.9, 0.1], [1.85, 0]],
    },
    motion: [],
    hits: [],
    spawn: [[0.86, 'fireball']],
    sfx: [[0.4, 'monster_growl'], [0.86, 'fire_shoot']],
  };
  A.fireBreath = {
    id: 'fireBreath',
    dur: 3.1,
    track: [0, 0.7],
    track2: [0.9, 2.5, 0.75],
    min: 3.5 * S,
    max: 13 * S,
    w: 2.2,
    cd: 6,
    keys: {
      headPitch: [[0, 0], [0.6, 0.36], [2.5, 0.36], [3.1, 0]],
      jaw: [[0, 0], [0.6, 0.3], [0.82, 1], [2.5, 1], [3.1, 0]],
      lunge: [[0, 0], [0.6, -0.22], [0.82, 0.36], [2.5, 0.36], [3.1, 0]],
      crouch: [[0, 0], [0.6, 0.3], [0.9, 0.2], [2.6, 0.2], [3.1, 0]],
    },
    motion: [],
    hits: [{ t0: 0.82, t1: 2.5, cone: { len: 12 * S, half: 0.26 }, dmg: 13, knock: 'flinch', push: 5, multi: 0.32, element: 'fire' }],
    stream: [0.8, 2.5],
    sfx: [[0.4, 'monster_growl'], [0.82, 'fire_breath']],
  };
  A.dive = {
    id: 'dive',
    dur: 3.5,
    fly: true,
    track: [0, 2.0],
    track2: [2.0, 2.4, 0.4],
    min: 5 * S,
    max: 30 * S,
    w: 2.2,
    cd: 7,
    keys: {
      air: [[0, 0], [0.25, 0], [1.0, 7 * S], [1.95, 7 * S], [2.5, 0], [3.5, 0]],
      wing: [[0, 0], [0.3, 1], [2.6, 1], [3.0, 0.25], [3.5, 0]],
      pitch: [[0, 0], [0.25, -0.3], [1.0, 0], [1.95, 0.1], [2.5, 0.5], [3.5, 0]],
      crouch: [[0, 0], [0.25, 0.7], [0.5, 0], [2.5, 0.2], [2.7, 0.7], [3.5, 0]],
      jaw: [[0, 0], [1.9, 0.3], [2.3, 1], [2.7, 0], [3.5, 0]],
    },
    motion: [[2.0, 2.52, 13 * S]],
    hits: [{ t0: 2.34, t1: 2.72, area: { fwd: 2 * S, r: 5.2 * S }, dmg: 38, knock: 'down', push: 13 }],
    sfx: [[0.2, 'monster_growl'], [0.3, 'wing'], [2.0, 'wing'], [2.5, 'slam']],
    fx: [[2.5, 2, 5.2 * S]],
  };
  return A;
}

// ---------------------------------------------------------------- 怪物
export class Monster {
  constructor(scene, world, fx, audio, speciesId, arena) {
    this.scene = scene;
    this.world = world;
    this.fx = fx;
    this.audio = audio;
    this.cfg = SPECIES[speciesId];
    this.id = speciesId;
    this.name = this.cfg.name;
    this.title = this.cfg.title;
    this.body = new MonsterBody(scene, world, this.cfg);
    this.S = this.cfg.scale;
    this.attacks = buildAttacks(this.S);
    this.attackList = this.cfg.attacks.map((id) => this.attacks[id]).filter(Boolean);
    this.home = arena;
    this.nest = world.arenas.find((a) => a.nest) || arena;
    this.radius = this.cfg.bodyRx * 1.15;

    this.pos = new THREE.Vector3(arena.x, 0, arena.z);
    this.vel = new THREE.Vector3();
    this.yaw = rand(0, Math.PI * 2);
    this.aimPoint = new THREE.Vector3();
    this.eyeColor = new THREE.Color(this.cfg.colors.eye);
    this.pose = {};
    this.tg = {};
    for (const c of CH) {
      this.pose[c] = 0;
      this.tg[c] = 0;
    }
    this.maxHp = this.cfg.hp;
    this.hp = this.maxHp;
    this.state = 'idle';
    this.stateT = 0;
    this.enraged = false;
    this.rageT = 0;
    this.rageAcc = 0;
    this.flinchAcc = 0;
    this.partHp = { ...this.cfg.partHp };
    this.broken = { head: false, legF: false, legH: false, tail: false };
    this.tailCut = false;
    this.tailPiece = null;
    this.carves = 3;
    this.tranqN = 0;
    this.trapFailCd = 0; // 陷阱失败的提示冷却
    this.lowFx = false; // 手机上：火焰等特效降密度，避免掉帧卡死
    this.fled = false;
    this.cool = 1.5; // 刚发现玩家先给点反应时间，别立刻扑上来
    this.atkCd = {};
    this.atk = null;
    this.atkT = 0;
    this.shots = [];
    this.wanderT = rand(1, 3);
    this.wanderTarget = null;
    this.noticeCd = 0; // 脱战回家后，短时间内不再"又发现你"（否则会原地反复吼叫）
    this.lastNoticeAt = -99; // 上一次弹"发现了你"提示的时间
    // 耐力：攻击会消耗，耐力越低攻击越少，耗尽就累得站着流口水
    this.maxStamina = this.cfg.stamina || 100;
    this.stamina = this.maxStamina;
    this.tiredT = 0;
    // 饱食度：随时间下降，饿了就去找食草点
    this.hunger = 0;
    this.hungerRate = this.cfg.hungerRate || 0.006;
    this.foodTarget = null;
    this.feedingT = 0;
    this.zzzT = 0;
    this.hitstopT = 0;
    this.reaction = null;
    this.renderPose = {};
    this.time = 0;
    this.look = null;
    this.onEvent = null;
    this.body.onStep = (leg, speed) => this._onStep(leg, speed);
    this.pos.y = world.heightAt(this.pos.x, this.pos.z);
    this.body.update(0.016, this.pos, this.yaw, this.pose, null, this.vel);
    this._updateAim();
  }

  emit(type, data) {
    if (this.onEvent) this.onEvent(type, data);
  }

  sfx(name, o) {
    try {
      this.audio.play(name, o);
    } catch (e) {
      /* 忽略未知音效 */
    }
  }

  get alive() {
    return this.state !== 'dead' && this.state !== 'captured';
  }

  get targetable() {
    return this.alive;
  }

  get asleep() {
    return this.state === 'sleep';
  }

  _setState(s) {
    this.state = s;
    this.stateT = 0;
    this.atk = null;
  }

  _updateAim() {
    const b = this.body;
    this.aimPoint.copy(b.chest).lerp(b.headBase, 0.55);
  }

  refreshPose() {
    // 断点可能离出生点很远，清掉脚掌的旧落脚点，重建骨架和碰撞体。
    for (const leg of this.body.legs) leg.init = false;
    this.body.lookDir.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    if (!this.alive || this.state === 'topple') Object.assign(this.pose, { roll: 1.45, crouch: 0.35 });
    if (this.state === 'sleep') Object.assign(this.pose, { crouch: 1, headPitch: 0.35 });
    this.body.update(0.016, this.pos, this.yaw, this.pose, null, this.vel);
    this._updateAim();
  }

  _headTip(out) {
    return out.copy(this.body.headBase).addScaledVector(this.body.headDir, this.cfg.headLen * 0.95);
  }

  _onStep(leg, speed) {
    if (!this.alive) return;
    const p = leg.pos;
    const big = this.S;
    this.sfx('step_heavy', { vol: clamp(0.25 + speed * 0.05, 0.2, 0.8), pitch: clamp(1.25 - big * 0.22, 0.6, 1.3) });
    if (speed > 3) this.fx.dust(p, 3, 0.8 * big);
    this.emit('impact', { pos: p, power: 0.1 * big * (speed > 3 ? 1.6 : 1) });
  }

  // ---------------------------------------------------------------- 主更新
  update(dt, hunter) {
    if (this.hitstopT > 0) {
      this.hitstopT -= dt;
      dt *= 0.05;
    }
    this.time += dt;
    this.stateT += dt;
    if (this.rageT > 0) {
      this.rageT -= dt;
      if (this.rageT <= 0) {
        this.enraged = false;
        this.emit('calm');
      }
    }
    this.rageAcc = Math.max(0, this.rageAcc - dt * this.maxHp * 0.006);
    this.flinchAcc = Math.max(0, this.flinchAcc - dt * this.maxHp * 0.02);
    // 饱食度随时间下降；饿了就去找浆果丛
    if (this.state !== 'dead' && this.state !== 'captured' && this.state !== 'feed') {
      this.hunger = Math.min(1, this.hunger + this.hungerRate * TUNE.hungerRate * dt);
    }
    if (this.hunger >= 1 && (this.state === 'idle' || this.state === 'return')) {
      const spot = this._nearestFood();
      if (spot) {
        this.foodTarget = spot;
        this._setState('seek');
        this.emit('seekFood', spot);
      } else {
        this.hunger = 0.8; // 没吃的就饿着
      }
    }
    if (this.noticeCd > 0) this.noticeCd -= dt;
    if (this.trapFailCd > 0) this.trapFailCd -= dt;
    for (const k in this.atkCd) if (this.atkCd[k] > 0) this.atkCd[k] -= dt;

    const dx = hunter.pos.x - this.pos.x;
    const dz = hunter.pos.z - this.pos.z;
    const dist = Math.hypot(dx, dz);
    const toH = Math.atan2(dx, dz);
    const ang = angleDiff(this.yaw, toH);
    const hunterOk = hunter.state !== 'faint';
    const camp = this.world.campPos;
    const hunterInCamp = Math.hypot(hunter.pos.x - camp.x, hunter.pos.z - camp.z) < camp.r + 2;
    const ctx = { hunter, dist, toH, ang, hunterOk, hunterInCamp };
    this.look = null;
    for (const c of CH) this.tg[c] = 0;
    let stiff = 10;

    switch (this.state) {
      case 'idle':
        this._stIdle(dt, ctx);
        break;
      case 'notice':
        this._stNotice(dt, ctx);
        stiff = 12;
        break;
      case 'combat':
        this._stCombat(dt, ctx);
        break;
      case 'attack':
        this._stAttack(dt, ctx);
        stiff = 16;
        break;
      case 'flinch':
        this._stop(dt, 10);
        this.tg.headPitch = -0.35;
        this.tg.crouch = 0.25;
        this.tg.pitch = -0.12;
        if (this.stateT >= 0.42) this._setState('combat');
        break;
      case 'stagger':
        this._stop(dt, 8);
        this.tg.headPitch = -0.5;
        this.tg.crouch = 0.4;
        this.tg.pitch = -0.2;
        this.tg.jaw = 0.6;
        this.tg.roll = Math.sin(this.stateT * 9) * 0.12 * (1 - this.stateT / 1.1);
        if (this.stateT >= 1.1) this._setState('combat');
        break;
      case 'topple':
        this._stop(dt, 8);
        this.tg.roll = 1.45;
        this.tg.crouch = 0.3;
        this.tg.jaw = 0.5;
        this.tg.headYaw = Math.sin(this.stateT * 5) * 0.3;
        this.tg.tailYaw = Math.sin(this.stateT * 3.2) * 0.4;
        if (this.stateT > 4.2) {
          this.tg.roll = 0;
          this.tg.crouch = 0.5;
        }
        if (this.stateT >= 5.0) this._setState('combat');
        break;
      case 'trapped':
        this._stop(dt, 8);
        this.tg.crouch = 0.7;
        this.tg.roll = Math.sin(this.stateT * 11) * 0.14;
        this.tg.headYaw = Math.sin(this.stateT * 7) * 0.5;
        this.tg.jaw = 0.6;
        this.tg.pitch = Math.sin(this.stateT * 9) * 0.08;
        if (Math.random() < dt * 5) this.fx.dust(this.pos, 2, 1.4 * this.S);
        if (this.stateT >= 7.5) {
          this.tranqN = 0;
          this.emit('trapEnd');
          this._setState('combat');
        }
        break;
      case 'tranq':
        this._stop(dt, 6);
        this.tg.crouch = 0.5;
        this.tg.roll = Math.sin(this.stateT * 4) * 0.2;
        this.tg.headPitch = 0.35;
        if (this.stateT >= 1.4) this._setState('combat');
        break;
      case 'sleep':
        this._stop(dt, 6);
        this.tg.crouch = 1;
        this.tg.headPitch = 0.35;
        this.tg.roll = 0.12;
        this.zzzT -= dt;
        if (this.zzzT <= 0) {
          this.zzzT = 1.1;
          this.fx.zzz(this._headTip(_v1));
        }
        this.hp = Math.min(this.maxHp * 0.3, this.hp + this.maxHp * 0.004 * dt);
        break;
      case 'flee':
        this._stTravel(dt, this.nest.x, this.nest.z, 7, () => {
          this._setState('sleep');
          this.emit('sleep');
        });
        break;
      // 累趴了：站着喘气、流口水，等耐力回来
      case 'tired':
        this._stop(dt, 5);
        this.tg.crouch = 0.42;
        this.tg.headPitch = 0.45; // 头低着喘
        this.tg.jaw = 0.5;
        this.tg.roll = Math.sin(this.stateT * 2.2) * 0.06;
        this.tg.tailLift = -0.25; // 尾巴耷拉
        this.tg.wing = -0.15;
        this.stamina = Math.min(this.maxStamina, this.stamina + TUNE.monsterStaminaRegen * dt);
        this.tiredT -= dt;
        if (Math.random() < dt * 2.2) this.fx.drool(this._headTip(_v1));
        // 耐力回到一半才重新动，而且要重新"发现"玩家
        if (this.stamina >= this.maxStamina * TUNE.tiredRegenAt && this.tiredT <= 0) {
          const d = Math.hypot(hunter.pos.x - this.pos.x, hunter.pos.z - this.pos.z);
          if (d > this.cfg.detect) {
            this._setState('return');
            this.emit('return');
          } else {
            this.noticeCd = 1.5;
            this._setState('combat');
          }
        }
        break;
      // 饿了：走去最近的浆果丛
      case 'seek': {
        const t = this.foodTarget;
        if (!t) {
          this._setState('idle');
          break;
        }
        this._stTravel(dt, t.x, t.z, this.cfg.walk * 0.85, () => {
          this.feedingT = 0;
          this._setState('feed');
        });
        this.tg.headPitch = 0.2;
        break;
      }
      // 进食：回耐力、消饱食度
      case 'feed': {
        this._stop(dt, 5);
        this.tg.crouch = 0.55;
        this.tg.headPitch = 0.6;
        this.tg.jaw = 0.3 + Math.abs(Math.sin(this.stateT * 6)) * 0.4;
        this.feedingT += dt;
        this.stamina = Math.min(this.maxStamina, this.stamina + this.maxStamina * 0.5 * dt);
        this.hunger = Math.max(0, this.hunger - dt * 0.5);
        if (Math.random() < dt * 2) this.fx.drool(this._headTip(_v1));
        if (this.feedingT > 4) {
          this.hunger = 0;
          this.foodTarget = null;
          this._setState('return');
        }
        break;
      }
      case 'return':
        this._stTravel(dt, this.home.x, this.home.z, 9, () => this._setState('idle'));
        this.hp = Math.min(this.maxHp, this.hp + this.maxHp * 0.012 * dt);
        if (this.noticeCd <= 0 && ctx.hunterOk && !ctx.hunterInCamp && dist < this.cfg.detect * 0.6) this._notice(false);
        break;
      case 'dead':
      case 'captured':
        this._stop(dt, 6);
        this.tg.roll = 1.45;
        this.tg.crouch = 0.35;
        this.tg.jaw = 0.4;
        this.tg.headPitch = 0.2;
        break;
      default:
        this._setState('idle');
    }

    // 空中扑翼
    if (this.pose.air > 0.4) this.tg.flap = Math.sin(this.time * 10) * 0.55;
    // 姿态平滑
    for (const c of CH) this.pose[c] = damp(this.pose[c], this.tg[c], stiff, dt);

    // 移动积分
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    this.world.collide(this.pos, this.radius);
    this.world.clampToPlay(this.pos, this.radius);
    this.pos.y = this.world.heightAt(this.pos.x, this.pos.z);

    this.body.update(dt, this.pos, this.yaw, this._reactPose(dt), this.look, this.vel);
    this._updateAim();

    // 眼睛
    const glow = !this.alive ? 0.12 : this.state === 'sleep' ? 0.15 : this.enraged ? 2.6 : 1;
    this.body.eyeGlow = damp(this.body.eyeGlow, glow, 6, dt);
    this.body.mat.eye.color.copy(this.eyeColor).multiplyScalar(this.body.eyeGlow);
    if (this.id === 'nerg') this.body.spikeGrow = damp(this.body.spikeGrow, this.enraged ? 1.55 : 1, 2, dt);

    this._updateShots(dt, hunter);
    if (this.tailPiece) {
      this.tailPiece.pos.y = this.world.heightAt(this.tailPiece.pos.x, this.tailPiece.pos.z);
      this.tailPiece.mesh.position.y = this.tailPiece.pos.y + this.cfg.tailR * 0.35;
    }
  }

  _stop(dt, rate) {
    this.vel.x = damp(this.vel.x, 0, rate, dt);
    this.vel.z = damp(this.vel.z, 0, rate, dt);
  }

  // ---------------------------------------------------------------- 状态
  _stIdle(dt, c) {
    const cfg = this.cfg;
    // 待机时慢慢回耐力
    this.stamina = Math.min(this.maxStamina, this.stamina + TUNE.monsterIdleRegen * dt);
    if (this.stamina <= 0) {
      this.stamina = 0;
      this.tiredT = TUNE.tiredWindow;
      this._setState('tired');
      this.emit('tired');
      return;
    }
    if (c.hunterOk && !c.hunterInCamp && c.dist < cfg.detect) {
      this._notice(true);
      return;
    }
    if (this.wanderT > 0) {
      this.wanderT -= dt;
      this._stop(dt, 6);
      return;
    }
    if (!this.wanderTarget) {
      const a = rand(0, Math.PI * 2);
      const r = rand(0.15, 0.6) * this.home.r;
      this.wanderTarget = { x: this.home.x + Math.cos(a) * r, z: this.home.z + Math.sin(a) * r };
    }
    const dx = this.wanderTarget.x - this.pos.x;
    const dz = this.wanderTarget.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 2.5) {
      this.wanderTarget = null;
      this.wanderT = rand(2, 5.5);
      return;
    }
    this._steer(dt, Math.atan2(dx, dz), cfg.walk * 0.55, cfg.turn * 0.7);
  }

  _notice(roar) {
    this._setState('notice');
    this.roarDone = false;
    this.isRage = false;
    // 脱战回家途中"又发现你"：不吼叫，提示也限制频率（10 秒内不重复弹）
    if (!roar) this.roarDone = true;
    if (this.time - this.lastNoticeAt > 10) {
      this.lastNoticeAt = this.time;
      this.emit('notice');
    }
    if (!roar) this.stateT = 0.6;
  }

  _enrage() {
    this.enraged = true;
    this.rageT = this.cfg.rageDur;
    this.rageAcc = 0;
    this._setState('notice');
    this.roarDone = false;
    this.isRage = true;
    this.emit('enrage');
  }

  _stNotice(dt, c) {
    const cfg = this.cfg;
    this._stop(dt, 8);
    this.yaw = approachAngle(this.yaw, c.toH, cfg.turn * 1.5 * dt);
    this.look = c.hunter.pos;
    this.tg.headPitch = -0.55;
    this.tg.jaw = 1;
    this.tg.lunge = -0.2;
    this.tg.crouch = 0.15;
    this.tg.tailLift = 0.3;
    this.tg.wing = 0.5;
    if (!this.roarDone && this.stateT >= 0.4) {
      this.roarDone = true;
      this.sfx(cfg.roar, { vol: 1 });
      this.emit('roar', { radius: 15 * this.S, rage: this.isRage });
      this.fx.ring(this._headTip(_v1), 0.5, 9 * this.S, 0.7, 0xffffff, 0.35);
    }
    if (this.stateT >= 1.7) {
      this.cool = 1.0; // 吼完喘一下再上
      this._setState('combat');
    }
  }

  _stCombat(dt, c) {
    const cfg = this.cfg;
    const S = this.S;
    const { hunter, dist, toH, ang } = c;
    this.look = hunter.pos;
    // 脱战：猎人晕倒 / 回营地 / 跑太远。
    // 离巢穴太远时，只有猎人也不在跟前才脱战 —— 否则一脱战就"又发现你"，怪物会原地反复吼叫
    const dHome = Math.hypot(this.pos.x - this.home.x, this.pos.z - this.home.z);
    const farFromHome = dHome > this.home.r * 2.6 + 30 && dist > cfg.detect;
    if (!c.hunterOk || c.hunterInCamp || farFromHome || dist > 85) {
      this.noticeCd = 8;
      this._setState('return');
      this.emit('return');
      return;
    }
    // 残血逃跑
    if (!this.fled && this.hp <= this.maxHp * 0.22) {
      this.fled = true;
      this._setState('flee');
      this.emit('flee');
      this.sfx('monster_growl', { vol: 0.9, pitch: 0.8 });
      return;
    }
    // 愤怒
    if (!this.enraged && this.rageAcc > this.maxHp * 0.16) {
      this._enrage();
      return;
    }
    // 耐力耗尽：累趴下，站着流口水喘气，玩家可以放心输出
    if (this.stamina <= 0) {
      this.stamina = 0;
      this.tiredT = TUNE.tiredWindow;
      this._setState('tired');
      this.emit('tired');
      return;
    }
    this.cool -= dt;
    if (this.cool <= 0) {
      // 耐力越低，出招间隔越长（越累打得越慢）
      const sRatio = this.stamina / this.maxStamina;
      const cost = this._atkCost();
      if (sRatio > 0.18 || cost <= 0) {
        const a = this._chooseAttack(dist, ang);
        if (a) {
          this._startAttack(a);
          return;
        }
        // 没有合适的招式也别立刻再抽：喘口气再动
        this.cool = 1.2;
      } else {
        this.cool = 1.2; // 太累，只能喘口气
      }
    }
    const want = 3.4 * S;
    let speed = 0;
    if (dist > want) speed = dist > 9 * S ? cfg.run : cfg.walk;
    else if (dist < want * 0.55) speed = -cfg.walk * 0.45;
    if (this.hp < this.maxHp * 0.22) speed *= 0.82;
    if (this.enraged) speed *= 1.18;
    const turn = cfg.turn * (this.enraged ? 1.25 : 1) * (Math.abs(ang) > 1.6 ? 1.6 : 1);
    this.yaw = approachAngle(this.yaw, toH, turn * dt);
    const facing = Math.abs(angleDiff(this.yaw, toH)) < 1.1;
    const v = facing || speed < 0 ? speed : 0;
    this.vel.x = damp(this.vel.x, Math.sin(this.yaw) * v, 6, dt);
    this.vel.z = damp(this.vel.z, Math.cos(this.yaw) * v, 6, dt);
    if (this.enraged) {
      this.tg.jaw = 0.35;
      this.tg.headPitch = 0.1;
    }
  }

  _steer(dt, targetYaw, speed, turnRate) {
    this.yaw = approachAngle(this.yaw, targetYaw, turnRate * dt);
    const facing = Math.abs(angleDiff(this.yaw, targetYaw)) < 1.0;
    const v = facing ? speed : 0;
    this.vel.x = damp(this.vel.x, Math.sin(this.yaw) * v, 5, dt);
    this.vel.z = damp(this.vel.z, Math.cos(this.yaw) * v, 5, dt);
  }

  _stTravel(dt, tx, tz, arrive, done) {
    const dx = tx - this.pos.x;
    const dz = tz - this.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < arrive) {
      done();
      return;
    }
    this._steer(dt, Math.atan2(dx, dz), this.cfg.run * (this.hp < this.maxHp * 0.22 ? 0.85 : 1), this.cfg.turn * 1.2);
  }

  _chooseAttack(dist, ang) {
    const behind = Math.abs(ang) > 2.0;
    const list = this.attackList.filter((a) => {
      if (this.atkCd[a.id] > 0) return false;
      if (a.fly && this.cfg.forelimb !== 'wings') return false;
      if (dist < a.min || dist > a.max) return false;
      if (a.behind) return behind;
      return Math.abs(ang) < (a.arc || 0.95);
    });
    if (!list.length) return null;
    return weightedPick(list, (a) => a.w * (this.enraged && a.id !== 'fireBreath' ? 1.2 : 1));
  }

  /** 这一招要花多少耐力：越重的招式越费劲 */
  _atkCost(a) {
    if (!a) return 0;
    const base = a.stam !== undefined ? a.stam : 6 + a.dur * 5;
    return base * this.S * TUNE.monsterStaminaMul;
  }

  /** 最近的浆果丛 */
  _nearestFood() {
    const spots = (this.world && this.world.foodSpots) || [];
    let best = null;
    let bd = Infinity;
    for (const s of spots) {
      const d = Math.hypot(s.x - this.pos.x, s.z - this.pos.z);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  }

  _startAttack(a) {
    this.state = 'attack';
    this.stateT = 0;
    this.atk = a;
    this.atkT = 0;
    this.atkSfx = 0;
    this.atkFx = 0;
    this.atkSpawn = 0;
    // 出招消耗耐力
    this.stamina = Math.max(0, this.stamina - this._atkCost(a));
    for (const h of a.hits) {
      h.done = false;
      h.cd = 0;
    }
    this.atkCd[a.id] = a.cd * (this.enraged ? 0.75 : 1);
    this.emit('attack', a.id);
  }

  _stAttack(dt, c) {
    const a = this.atk;
    const cfg = this.cfg;
    const rate = this.enraged ? 1.12 : 1;
    const t = (this.atkT += dt * rate);
    this.look = c.hunter.pos;
    if (t >= a.track[0] && t <= a.track[1]) this.yaw = approachAngle(this.yaw, c.toH, cfg.turn * 1.7 * dt);
    if (a.track2 && t >= a.track2[0] && t <= a.track2[1]) this.yaw = approachAngle(this.yaw, c.toH, a.track2[2] * dt);
    if (a.spin && t >= a.spin[0] && t <= a.spin[1]) this.yaw += (a.spin[2] / (a.spin[1] - a.spin[0])) * dt * rate;
    let v = 0;
    for (const s of a.motion) if (t >= s[0] && t <= s[1]) v += s[2] / (s[1] - s[0]);
    v *= rate;
    this.vel.x = Math.sin(this.yaw) * v;
    this.vel.z = Math.cos(this.yaw) * v;
    for (const ch of CH) if (a.keys[ch]) this.tg[ch] = sampleKeys(a.keys[ch], t);
    // 音效
    while (this.atkSfx < a.sfx.length && t >= a.sfx[this.atkSfx][0]) {
      this.sfx(a.sfx[this.atkSfx][1], { vol: 0.9 });
      this.atkSfx++;
    }
    // 落地冲击
    while (a.fx && this.atkFx < a.fx.length && t >= a.fx[this.atkFx][0]) {
      const f = a.fx[this.atkFx++];
      let p;
      if (f[3] === 'tail') p = _v1.copy(this.body.tail[Math.min(7, this.body.tail.length - 1)]);
      else p = _v1.set(this.pos.x + Math.sin(this.yaw) * f[1] * this.S, this.pos.y, this.pos.z + Math.cos(this.yaw) * f[1] * this.S);
      this.fx.groundSlam(p, f[2]);
      this.fx.dust(p, 14, 1.6 * this.S);
      this.fx.debris(p, 10);
      this.emit('impact', { pos: p, power: 0.9 });
    }
    // 火焰吐息：按时间生成而不是"每帧固定几个"，手机上才不会被火焰粒子拖垮
    if (a.stream && t >= a.stream[0] && t <= a.stream[1]) {
      const tip = this._headTip(_v1);
      const n = Math.max(1, Math.min(this.lowFx ? 2 : 3, Math.round(dt * (this.lowFx ? 34 : 60))));
      this.fx.fire(tip, this.body.headDir, n, 1.4 * this.S, 0.22);
      if (Math.random() < dt * (this.lowFx ? 5 : 10)) this.fx.light(tip, 0xff7a2a, 40, 0.12);
    }
    // 火球
    while (a.spawn && this.atkSpawn < a.spawn.length && t >= a.spawn[this.atkSpawn][0]) {
      this.atkSpawn++;
      this._shootFireball(c.hunter);
    }
    // 判定
    for (const h of a.hits) {
      if (h.done || t < h.t0 || t > h.t1) continue;
      if (h.multi) {
        h.cd -= dt;
        if (h.cd <= 0 && this._hitTest(h, c.hunter)) {
          h.cd = h.multi;
          this._applyHit(h, c.hunter);
        }
      } else if (this._hitTest(h, c.hunter)) {
        h.done = true;
        this._applyHit(h, c.hunter);
      }
    }
    if (t >= a.dur) {
      // 出招间隔：越累间隔越长；普通状态也留够喘息时间，别一直抽风
      const sRatio = clamp(this.stamina / this.maxStamina, 0, 1);
      const base = this.enraged ? rand(0.7, 1.3) : rand(1.3, 2.3);
      this.cool = base * (1 + (1 - sRatio) * 1.2);
      this._setState('combat');
    }
  }

  _hitTest(h, hunter) {
    if (hunter.state === 'faint') return false;
    _hp.copy(hunter.pos);
    _hp.y += 1.0;
    // 贴身判定：站到脖子下面 / 肚子底下也算被近身招式打中。
    // 不然玩家能找到一个"打不到的安全位"贴着怪站，怪的所有近身招式都够不着他，
    // 只有横扫（判定部位胶囊）能碰到 —— 看着像 bug，其实是判定漏了贴身范围。
    const nearD = Math.hypot(hunter.pos.x - this.pos.x, hunter.pos.z - this.pos.z);
    const touch = nearD < this.radius + 1.6 && hunter.pos.y - this.pos.y < 3.8;
    if (h.area) {
      if (touch) return true;
      const cx = this.pos.x + Math.sin(this.yaw) * h.area.fwd;
      const cz = this.pos.z + Math.cos(this.yaw) * h.area.fwd;
      if (Math.hypot(hunter.pos.x - cx, hunter.pos.z - cz) < h.area.r + 0.4 && hunter.pos.y - this.pos.y < 3.2) return true;
    }
    if (h.cone) {
      const tip = this._headTip(_v1);
      const dir = _v2.copy(this.body.headDir);
      dir.y = 0;
      if (dir.lengthSq() < 1e-6) return touch;
      dir.normalize();
      const dx = hunter.pos.x - tip.x;
      const dz = hunter.pos.z - tip.z;
      const d = Math.hypot(dx, dz);
      if (d < h.cone.len) {
        const ang = Math.acos(clamp((dx * dir.x + dz * dir.z) / (d || 1), -1, 1));
        // 锥形是从头尖算的：站到脖子下面时离头尖不远但角度很偏，所以贴身一律算中
        if (ang < h.cone.half || d < 1.9 || touch) return true;
      }
      if (touch) return true;
    }
    if (h.parts) {
      for (const cap of this.body.capsules) {
        if (!h.parts.includes(cap.part)) continue;
        const rr = cap.r + h.r;
        if (pointSegDistSq(_hp, cap.a, cap.b) < rr * rr) return true;
      }
      if (touch) return true;
    }
    return false;
  }

  _applyHit(h, hunter) {
    let from = this.pos;
    if (h.parts && h.parts.includes('tail')) from = this.body.tail[4];
    else if (h.parts && h.parts.includes('head')) from = this._headTip(_v1);
    const dmg = h.dmg * this.cfg.dmg * (this.enraged ? 1.2 : 1);
    const res = hunter.takeHit({ dmg, from, knock: h.knock, push: h.push || 6, element: h.element || null });
    if (h.element === 'fire') {
      this.fx.fire(hunter.pos.clone().setY(hunter.pos.y + 1), null, this.lowFx ? 7 : 12, 1.2, 1);
      this.sfx('fire_hit', { vol: 0.8 });
    }
    this.emit('hitHunter', { res, hit: h, dmg });
  }

  // ---------------------------------------------------------------- 火球
  _shootFireball(hunter) {
    const tip = this._headTip(new THREE.Vector3());
    const target = hunter.pos.clone();
    target.y += 0.9;
    const dir = target.sub(tip);
    const d = dir.length() || 1;
    dir.multiplyScalar(1 / d);
    const speed = 27;
    const geo = new THREE.SphereGeometry(0.55 * this.S, 10, 8);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffb04a }));
    mesh.position.copy(tip);
    this.scene.add(mesh);
    this.shots.push({ pos: tip, vel: dir.multiplyScalar(speed), life: 3.2, mesh, r: 0.9 * this.S, blast: 3.4 * this.S, dmg: 28 });
    this.fx.fire(tip, null, this.lowFx ? 8 : 14, 1.4 * this.S, 1);
    this.fx.light(tip, 0xff8a3a, 60, 0.2);
  }

  _updateShots(dt, hunter) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.life -= dt;
      s.pos.addScaledVector(s.vel, dt);
      s.mesh.position.copy(s.pos);
      this.fx.fire(s.pos, null, 2, 1.0 * this.S, 0.5);
      let boom = s.life <= 0;
      if (s.pos.y <= this.world.heightAt(s.pos.x, s.pos.z) + 0.3) boom = true;
      if (!boom && hunter.state !== 'faint') {
        _hp.copy(hunter.pos);
        _hp.y += 1;
        if (pointSegDistSq(_hp, s.pos, _v1.copy(s.pos).addScaledVector(s.vel, -dt)) < (s.r + 0.5) * (s.r + 0.5)) boom = true;
      }
      if (boom) {
        this.fx.fire(s.pos, null, 26, 2.2 * this.S, 1.6);
        this.fx.smoke(s.pos, 8, 1.6 * this.S);
        this.fx.ring(s.pos, 0.5, s.blast * 1.2, 0.4, 0xff9a4a, 0.7);
        this.fx.light(s.pos, 0xff8a3a, 90, 0.25);
        this.sfx('fire_hit', { vol: 1 });
        this.emit('impact', { pos: s.pos, power: 0.6 });
        const d = Math.hypot(hunter.pos.x - s.pos.x, hunter.pos.z - s.pos.z);
        if (d < s.blast && hunter.pos.y - s.pos.y < 3) {
          hunter.takeHit({ dmg: s.dmg * this.cfg.dmg * (this.enraged ? 1.2 : 1), from: s.pos, knock: 'down', push: 10, element: 'fire' });
        }
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        s.mesh.material.dispose();
        this.shots.splice(i, 1);
      }
    }
  }

  // ---------------------------------------------------------------- 受击
  // 叠加在原动作上，命中停顿结束后再释放冲量。头颈先避让，尾部稍后回摆。
  _reactPose(dt) {
    const hit = this.reaction;
    if (!hit) return this.pose;
    hit.t += dt;
    const u = hit.t / hit.dur;
    if (u >= 1 || !this.alive) {
      this.reaction = null;
      return this.pose;
    }
    const p = Object.assign(this.renderPose, this.pose);
    const kick = Math.sin(u * Math.PI * 2) * (1 - u) ** 2 * hit.power;
    const follow = Math.sin(Math.max(0, u - 0.14) * 6.8) * (1 - u) * hit.power;
    p.headYaw += kick * hit.side * (hit.head ? 0.42 : 0.15);
    p.headPitch -= kick * (hit.head ? 0.25 : 0.09);
    p.lunge -= kick * (hit.head ? 0.26 : 0.07) * this.S;
    p.jaw += Math.max(0, kick) * 0.36;
    p.roll -= kick * hit.side * (hit.leg ? 0.19 : 0.09);
    p.crouch += Math.max(0, kick) * (hit.leg ? 0.24 : 0.07);
    p.tailYaw += hit.side * (hit.tail ? -0.4 * kick : 0.17 * follow);
    p.tailLift += follow * 0.15;
    return p;
  }

  /**
   * @param o { part, power, dmgType:'sever'|'blunt', point, dir, heavy, sharp }
   * @returns { damage, weak, bounced, broke, severed, killed, part } | null
   */
  takeHit(o) {
    if (!this.targetable) return null;
    const cfg = this.cfg;
    const hz = cfg.hzv[o.part] || cfg.hzv.body;
    const sev = o.dmgType !== 'blunt';
    const mul = sev ? hz[0] : hz[1];
    let dmg = o.power * mul;
    const weak = mul >= 0.68;
    const need = hz[0] < 0.42 ? 4 : hz[0] < 0.6 ? 2 : 0;
    const bounced = sev && o.sharp !== undefined && o.sharp < need && !weak;
    if (bounced) dmg *= 0.55;
    if (this.state === 'topple' || this.state === 'sleep' || this.state === 'trapped') dmg *= 1.1;
    // 疲惫：站都站不稳的怪兽挨打更疼（追打窗口）
    if (this.state === 'tired') {
      dmg *= TUNE.tiredDmgMul;
      // 一直打就能把它压住：每一下都延长疲惫窗口（最多 6 秒）
      this.tiredT = Math.min(this.tiredT + TUNE.tiredExtend, TUNE.tiredWindow + 1.5);
    }
    this.hp -= dmg;
    this.rageAcc += dmg;
    this.flinchAcc += dmg;
    const res = { damage: dmg, weak, bounced, broke: null, severed: false, killed: false, part: o.part };

    // 睡眠中被唤醒
    if (this.state === 'sleep') {
      this._setState('stagger');
      this.emit('wake');
    }
    this.tranqN = this.state === 'trapped' ? this.tranqN : 0;

    // 部位破坏
    const key = o.part === 'head' || o.part === 'legF' || o.part === 'legH' || o.part === 'tail' ? o.part : null;
    if (key && this.partHp[key] > 0) {
      this.partHp[key] -= dmg;
      if (key === 'tail') {
        if (!sev) this.partHp.tail = Math.max(1, this.partHp.tail);
        else if (this.partHp.tail <= 0 && !this.tailCut) this._severTail(res);
      } else if (this.partHp[key] <= 0 && !this.broken[key]) {
        this.broken[key] = true;
        res.broke = key;
        const p = o.point || this.aimPoint;
        this.fx.debris(p, 12, cfg.colors.spike);
        this.fx.blood(p, null, 16, 1.4);
        this.sfx('part_break', { vol: 1 });
        this.emit('break', { part: key, name: this._partName(key) });
        if (key === 'head') {
          this.body.breakHorns();
          this._setState('stagger');
        } else {
          this._setState('topple');
          this.emit('topple');
        }
      }
    }

    if (this.hp <= 0) {
      this.hp = 0;
      res.killed = true;
      this.enraged = false;
      this._setState('dead');
      this.sfx('monster_die', { vol: 1 });
      this.emit('die');
      return res;
    }
    // 硬直
    if (!bounced && this.state !== 'topple') {
      const p = o.point || this.aimPoint;
      const lateral = (p.x - this.pos.x) * Math.cos(this.yaw) - (p.z - this.pos.z) * Math.sin(this.yaw);
      this.reaction = {
        t: 0, dur: o.heavy ? 0.44 : 0.29, side: clamp(lateral / this.radius, -1, 1),
        power: (o.heavy ? 1.15 : 0.6) * (weak ? 1.22 : 1) * (this.state === 'attack' ? 0.4 : 1),
        head: o.part === 'head', tail: o.part === 'tail', leg: o.part === 'legF' || o.part === 'legH',
      };
    }
    const s = this.state;
    if (s === 'idle' || s === 'return' || s === 'notice' || s === 'combat' || s === 'tranq') {
      if (this.flinchAcc > this.maxHp * 0.12) {
        this.flinchAcc = 0;
        this._setState('stagger');
      } else if (this.flinchAcc > this.maxHp * 0.05) {
        this.flinchAcc = 0;
        this._setState('flinch');
      }
    } else if (s === 'attack' && !this.enraged && o.heavy && dmg > this.maxHp * 0.035) {
      this._setState('flinch');
    }
    return res;
  }

  _partName(k) {
    return { head: '头部', legF: '前腿', legH: '后腿', tail: '尾巴' }[k] || k;
  }

  _severTail(res) {
    res.severed = true;
    const b = this.body;
    const tip = b.tail[8].clone();
    const base = b.tail[5].clone();
    this.attachTailPiece(base.clone().lerp(tip, 0.6), Math.atan2(tip.x - base.x, tip.z - base.z), 1);
    this.fx.blood(base, null, 26, 1.6);
    this.sfx('part_break', { vol: 1 });
    this.sfx('tail_cut', { vol: 1 });
    this.emit('sever', { piece: this.tailPiece, name: this.tailPiece.name });
    this._setState('stagger');
  }

  attachTailPiece(pos, yaw, carves) {
    this.tailCut = this.broken.tail = true;
    this.body.cutTail();
    const len = this.cfg.tailLen * 0.4;
    const geo = new THREE.CylinderGeometry(this.cfg.tailR * 0.62, this.cfg.tailR * 0.2, len, 8);
    geo.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(geo, this.body.mat.skin);
    mesh.castShadow = true;
    const mid = new THREE.Vector3(pos.x, this.world.heightAt(pos.x, pos.z), pos.z);
    mesh.position.copy(mid);
    mesh.position.y += this.cfg.tailR * 0.35;
    mesh.rotation.y = yaw;
    this.scene.add(mesh);
    this.tailPiece = { pos: mid, r: 1.7, carves, mesh, name: `${this.name}的尾巴`, mat: this.cfg.mats.tail, tail: true };
  }

  // ---------------------------------------------------------------- 陷阱 / 麻醉 / 捕获 / 剥取
  trap() {
    if (!this.targetable || this.state === 'trapped' || this.pose.air > 0.6) return false;
    // 必须先把怪兽打弱才困得住：血量够高它会直接挣脱陷阱（不然一个陷阱就能白嫖捕获）
    if (this.hp > this.maxHp * 0.35) {
      if (this.trapFailCd <= 0) {
        this.trapFailCd = 3;
        this.emit('trapFail');
      }
      return false;
    }
    this._setState('trapped');
    this.tranqN = 0;
    this.emit('trapped');
    return true;
  }

  tranq() {
    if (!this.targetable) return false;
    const weak = this.hp <= this.maxHp * 0.35;
    if (this.state === 'trapped') {
      this.tranqN++;
      this.emit('tranq', this.tranqN);
      if (this.tranqN >= 2) {
        this._setState('captured');
        this.emit('capture');
      }
      return true;
    }
    // 没被陷阱困住：只有打弱的怪才会被麻痹，血量还高就直接无效
    this.tranqN = 0;
    if (!weak) {
      this.emit('tranqFail');
      return true;
    }
    this.emit('tranq', 0);
    if (this.state !== 'sleep') this._setState('tranq');
    return true;
  }

  /** 剥取：返回素材 id；次数用尽返回 null */
  carve(target) {
    if (target === this.tailPiece) {
      if (!this.tailPiece || this.tailPiece.carves <= 0) return null;
      this.tailPiece.carves--;
      return this.tailPiece.mat;
    }
    if (this.state !== 'dead' || this.carves <= 0) return null;
    this.carves--;
    const m = this.cfg.mats;
    const r = Math.random();
    if (m.plate && r < 0.12) return m.plate;
    if (r < 0.45) return m.fang;
    return m.scale;
  }

  dispose() {
    for (const s of this.shots) {
      this.scene.remove(s.mesh);
      s.mesh.geometry.dispose();
      s.mesh.material.dispose();
    }
    this.shots.length = 0;
    if (this.tailPiece) {
      this.scene.remove(this.tailPiece.mesh);
      this.tailPiece.mesh.geometry.dispose();
    }
    this.body.dispose();
  }
}
