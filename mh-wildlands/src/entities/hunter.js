// 猎人控制器：移动 / 翻滚 / 三种武器的招式与连段 / 耐力 / 锋利度 / 道具 / 受击
import * as THREE from 'three';
import { HunterRig, specToPose } from './hunterRig.js';
import { MOVES, movePose } from './weapons.js';
import { WEAPON_TYPES, WEAPON_TIERS, ARMOR_TIERS, ITEMS, ITEM_ORDER, SHARP, sharpTotal, sharpLevel, SPIRIT, TUNE } from '../data/data.js';
import { Trail } from '../core/fx.js';
import { clamp, lerp, damp, dampAngle, angleDiff, wrapAngle, TAU, easeInOut, rand } from '../core/utils.js';

// 耐力消耗总系数：招式 / 翻滚的耐力都乘它。调大更耐用，调小更紧张。
// 耐力消耗总系数：招式 / 翻滚的耐力都乘它（可在远程配置里热改）
const STAMINA_COST_UNUSED = 0;

// ---------------------------------------------------------------- 姿态
function blankSpec() {
  return {
    hips: [0, 0.9, 0],
    hipsR: [0, 0, 0],
    spine: [0, 0, 0],
    chest: [0, 0, 0],
    neck: [0, 0, 0],
    head: [0, 0, 0],
    footL: [-0.14, 0.09, 0, 0],
    footR: [0.14, 0.09, 0, 0],
    wpn: { p: [0.3, 1, 0.2], dir: [0, 1, 0], edge: [0, 0, 1] },
    wpn2: { p: [-0.3, 1, 0.2], dir: [0, 1, 0], edge: [0, 0, 1] },
    handL: [-0.3, 0.92, 0.06],
    handR: [0.3, 0.92, 0.06],
    grip: 1,
    holster: 0,
  };
}
const KEYS = ['hips', 'hipsR', 'spine', 'chest', 'neck', 'head', 'footL', 'footR', 'handL', 'handR'];
function copySpec(d, s) {
  for (const k of KEYS) {
    const a = s[k];
    if (!a) continue;
    const b = d[k];
    for (let i = 0; i < a.length; i++) b[i] = a[i];
  }
  for (const w of ['wpn', 'wpn2']) {
    if (!s[w]) continue;
    for (const k of ['p', 'dir', 'edge']) {
      for (let i = 0; i < 3; i++) d[w][k][i] = s[w][k][i];
    }
  }
  if (s.grip !== undefined) d.grip = s.grip;
  if (s.holster !== undefined) d.holster = s.holster;
  return d;
}

const DB_GUARD = {
  wpn: { p: [0.3, 1.0, 0.22], dir: [0.25, 0.1, 0.96], edge: [0, -1, -0.1] },
  wpn2: { p: [-0.3, 1.0, 0.22], dir: [-0.25, 0.1, 0.96], edge: [0, -1, -0.1] },
};

const READY = {
  gs: {
    hips: [0, 0.86, 0],
    hipsR: [0.1, 0.3, 0],
    spine: [0.04, 0.12, 0],
    chest: [0.05, 0.12, 0],
    neck: [0, -0.25, 0],
    head: [-0.05, -0.25, 0],
    footL: [-0.17, 0.09, 0.2],
    footR: [0.19, 0.09, -0.18],
    wpn: { p: [0.18, 1.02, 0.26], dir: [0.3, 0.62, 0.72], edge: [0, -0.76, 0.65] },
    grip: 1,
  },
  ls: {
    hips: [0, 0.87, 0],
    hipsR: [0.08, 0.2, 0],
    spine: [0.04, 0.08, 0],
    chest: [0.04, 0.08, 0],
    neck: [0, -0.15, 0],
    head: [-0.04, -0.15, 0],
    footL: [-0.15, 0.09, 0.18],
    footR: [0.17, 0.09, -0.16],
    wpn: { p: [0.12, 1.05, 0.3], dir: [0.12, 0.6, 0.79], edge: [0, -0.8, 0.6] },
    grip: 1,
  },
  db: {
    hips: [0, 0.84, 0],
    hipsR: [0.14, 0, 0],
    spine: [0.06, 0, 0],
    chest: [0.06, 0, 0],
    neck: [-0.1, 0, 0],
    head: [-0.1, 0, 0],
    footL: [-0.18, 0.09, 0.14],
    footR: [0.18, 0.09, -0.12],
    ...DB_GUARD,
    grip: 0,
  },
};

const SHEATHED = {
  hips: [0, 0.9, 0],
  hipsR: [0.04, 0, 0],
  spine: [0.02, 0, 0],
  chest: [0.02, 0, 0],
  neck: [0, 0, 0],
  head: [0, 0, 0],
  footL: [-0.13, 0.09, 0, 0],
  footR: [0.13, 0.09, 0, 0],
  handL: [-0.3, 0.92, 0.06],
  handR: [0.3, 0.92, 0.06],
  grip: 0,
  holster: 1,
};

const POSE = {
  hit: {
    hips: [0, 0.82, -0.1],
    hipsR: [-0.35, 0, 0.1],
    spine: [-0.15, 0, 0],
    chest: [-0.2, 0.2, 0],
    neck: [0.2, 0, 0],
    head: [0.25, 0, 0],
    footL: [-0.2, 0.09, 0.1],
    footR: [0.2, 0.09, -0.3],
    wpn: { p: [0.4, 0.85, 0.05], dir: [0.6, -0.2, 0.75], edge: [0, -1, 0] },
  },
  bounce: {
    hips: [0, 0.84, -0.08],
    hipsR: [-0.3, 0.3, 0],
    spine: [-0.1, 0.1, 0],
    chest: [-0.15, 0.2, 0],
    head: [0.2, -0.2, 0],
    footL: [-0.2, 0.09, 0.2],
    footR: [0.22, 0.09, -0.28],
    wpn: { p: [0.3, 1.45, 0.1], dir: [0.5, 0.8, -0.3], edge: [0, 0.3, 1] },
  },
  downAir: {
    hips: [0, 0.7, 0],
    hipsR: [-1.0, 0, 0],
    spine: [0.1, 0, 0],
    chest: [0.1, 0, 0],
    neck: [0.3, 0, 0],
    head: [0.2, 0, 0],
    footL: [-0.2, 0.5, 0.6, -0.6],
    footR: [0.2, 0.4, 0.5, -0.6],
    wpn: { p: [0.5, 0.8, 0.1], dir: [0.8, 0.5, 0.3], edge: [0, -1, 0] },
    handL: [-0.5, 0.9, 0.1],
    grip: 0,
  },
  down: {
    hips: [0, 0.24, -0.1],
    hipsR: [-1.42, 0, 0],
    spine: [0.05, 0, 0],
    chest: [0.05, 0, 0],
    neck: [0.2, 0, 0],
    head: [0.1, 0, 0],
    footL: [-0.2, 0.14, 0.75, -1.2],
    footR: [0.22, 0.3, 0.6, -0.9],
    wpn: { p: [0.55, 0.12, 0.15], dir: [0.9, 0.05, 0.4], edge: [0, -1, 0] },
    handL: [-0.55, 0.12, 0.1],
    grip: 0,
  },
  getup: {
    hips: [0, 0.6, 0],
    hipsR: [0.5, 0, 0],
    spine: [0.2, 0, 0],
    chest: [0.2, 0, 0],
    footL: [-0.2, 0.09, 0.2],
    footR: [0.2, 0.09, -0.2],
    wpn: { p: [0.3, 0.7, 0.3], dir: [0.3, 0.3, 0.9], edge: [0, -1, 0] },
    handL: [-0.3, 0.5, 0.3],
    grip: 0,
  },
  faint: {
    hips: [0, 0.2, 0.1],
    hipsR: [1.45, 0, 0.2],
    spine: [0.05, 0, 0],
    chest: [0.05, 0, 0],
    neck: [-0.1, 0.5, 0],
    head: [-0.1, 0.4, 0],
    footL: [-0.2, 0.1, -0.7, 1.3],
    footR: [0.24, 0.1, -0.75, 1.3],
    wpn: { p: [0.6, 0.1, 0.3], dir: [0.9, 0.0, 0.4], edge: [0, -1, 0] },
    handL: [-0.5, 0.1, 0.5],
    grip: 0,
  },
  drink: {
    hips: [0, 0.88, 0],
    hipsR: [-0.05, 0, 0],
    chest: [-0.08, 0, 0],
    neck: [-0.2, 0, 0],
    head: [-0.35, 0.1, 0],
    footL: [-0.15, 0.09, 0.05],
    footR: [0.15, 0.09, -0.05],
    handL: [-0.06, 1.52, 0.2],
    grip: 0,
    holster: 1,
  },
  sharpen: {
    hips: [0, 0.56, 0],
    hipsR: [0.25, 0, 0],
    spine: [0.15, 0, 0],
    chest: [0.15, 0, 0],
    neck: [0.2, 0, 0],
    head: [0.3, 0, 0],
    footL: [-0.18, 0.09, 0.28],
    footR: [0.18, 0.1, -0.32, 0.9],
    wpn: { p: [0.12, 0.72, 0.42], dir: [-0.35, 0.25, 0.9], edge: [0, -1, 0] },
    grip: 0,
  },
  carve: {
    hips: [0, 0.5, 0.1],
    hipsR: [0.6, 0, 0],
    spine: [0.2, 0, 0],
    chest: [0.2, 0, 0],
    neck: [0.1, 0, 0],
    head: [0.2, 0, 0],
    footL: [-0.2, 0.09, 0.25],
    footR: [0.2, 0.1, -0.3, 0.9],
    handL: [-0.22, 0.42, 0.5],
    handR: [0.16, 0.4, 0.55],
    grip: 0,
    holster: 1,
  },
  place: {
    hips: [0, 0.5, 0.05],
    hipsR: [0.7, 0, 0],
    spine: [0.2, 0, 0],
    chest: [0.2, 0, 0],
    head: [0.1, 0, 0],
    footL: [-0.2, 0.09, 0.2],
    footR: [0.2, 0.1, -0.3, 0.9],
    handL: [-0.2, 0.3, 0.5],
    handR: [0.2, 0.3, 0.5],
    grip: 0,
    holster: 1,
  },
  throw: {
    hips: [0, 0.86, 0.05],
    hipsR: [0.15, 0.5, 0],
    spine: [0.05, 0.2, 0],
    chest: [0.05, 0.3, 0],
    neck: [0, -0.5, 0],
    head: [-0.05, -0.4, 0],
    footL: [-0.16, 0.09, 0.3],
    footR: [0.18, 0.09, -0.25],
    handL: [-0.25, 1.35, 0.55],
    grip: 0,
    holster: 1,
  },
  throwWind: {
    hips: [0, 0.86, -0.05],
    hipsR: [0, -0.5, 0],
    spine: [0, -0.2, 0],
    chest: [0, -0.3, 0],
    neck: [0, 0.5, 0],
    head: [0, 0.4, 0],
    footL: [-0.16, 0.09, 0.25],
    footR: [0.18, 0.09, -0.25],
    handL: [-0.45, 1.4, -0.25],
    grip: 0,
    holster: 1,
  },
  demonOn: {
    hips: [0, 0.78, 0],
    hipsR: [0.2, 0, 0],
    spine: [0.1, 0, 0],
    chest: [0.1, 0, 0],
    neck: [-0.2, 0, 0],
    head: [-0.25, 0, 0],
    footL: [-0.24, 0.09, 0.1],
    footR: [0.24, 0.09, -0.1],
    wpn: { p: [0.45, 1.0, 0.05], dir: [0.75, 0.3, 0.55], edge: [0, -1, 0] },
    wpn2: { p: [-0.45, 1.0, 0.05], dir: [-0.75, 0.3, 0.55], edge: [0, -1, 0] },
    grip: 0,
  },
};

const TRAIL_COLOR = { gs: 0xdfe9ff, ls: 0xfff2d8, db: 0x9fe8ff };
// 太刀「开刃」四档：普通 / 白 / 黄 / 赤（常量在 data.js 的 SPIRIT 里）
const SPIRIT_COLOR = SPIRIT.color;
const SHEATH_COLOR = SPIRIT.color;
const SHEATH_MUL = SPIRIT.mul;
// 大剑蓄力时的移动速度（拔刀走路 7.2，蓄力时砍到一半）
const GS_CHARGE_SPEED = 3.4;
// 各品质档的特效颜色（与 hunterRig.js 的 WEAPON_LOOKS / ARMOR_LOOKS 对应）
const GEAR_FX_COLOR = [0, 0xfff0d0, 0xd8f0c8, 0xffe0a0, 0xff9a4a, 0xc8a0ff];
// 装备上的光尘（高档护甲身上飘的光点）按要求关掉；武器上的闪光也已全部关掉。想恢复改成 true。
const ARMOR_DUST = false;
const _c = new THREE.Vector3();

// 绕 X 轴旋转（pitch 为正 = 前倾），向量按（右, 上, 前）书写
function rotX(v, a, out) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  out[0] = v[0];
  out[1] = v[1] * c - v[2] * s;
  out[2] = v[1] * s + v[2] * c;
  return out;
}
const _t = [0, 0, 0];
const _t2 = [0, 0, 0];

// 预计算招式的蓄力时刻与拖尾区间
for (const id in MOVES) {
  const m = MOVES[id];
  m.chargeT1 = -1;
  for (const s of m.segs) if (s.charge) m.chargeT1 = s.t1;
  let a = Infinity;
  let b = -Infinity;
  for (const h of m.hits) {
    a = Math.min(a, h.t0);
    b = Math.max(b, h.t1);
  }
  m.trailT0 = a - 0.06;
  m.trailT1 = b + 0.03;
}

export class Hunter {
  constructor(scene, world, fx, audio, input) {
    this.world = world;
    this.fx = fx;
    this.audio = audio;
    this.input = input;
    this.rig = new HunterRig();
    scene.add(this.rig.root);
    scene.add(this.rig.scarfMesh);
    this.trail = new Trail(scene, 0xffffff, 48, 0.16);
    this.trail2 = new Trail(scene, 0xffffff, 48, 0.16);

    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.push = new THREE.Vector3();
    // 刃段端点：当前帧与上一帧（战斗系统用它们做扫掠判定）
    this.bA = new THREE.Vector3();
    this.bB = new THREE.Vector3(0, 1, 0);
    this.b2A = new THREE.Vector3();
    this.b2B = new THREE.Vector3(0, 1, 0);
    this.prev = { a0: new THREE.Vector3(), b0: new THREE.Vector3(), a1: new THREE.Vector3(), b1: new THREE.Vector3() };
    this.yaw = Math.PI;
    this.spec = blankSpec();
    this.wishX = 0;
    this.wishZ = 0;
    this.wishLen = 0;
    this.control = true;
    this.target = null; // 锁定/最近的怪物
    this.onEvent = null;
    this.time = 0;

    this.maxHp = 100;
    this.maxStamina = 100;
    this.items = ITEM_ORDER.map((id) => ({ id, count: ITEMS[id].count }));
    this.itemIdx = 0;
    this.weaponType = 'gs';
    this.tierIdx = 0;
    this.armorIdx = 0;
    this.atk = 100;
    this.defMul = 1;
    this.sharpBar = WEAPON_TIERS.gs[0].bar; // 分色分段（点数）
    this.sharpMax = sharpTotal(this.sharpBar);
    this.sharp = this.sharpMax;
    this.setWeapon('gs', 0, 0);
    this.reset();
  }

  setWeapon(type, tierIdx = this.tierIdx, armorIdx = this.armorIdx) {
    this.weaponType = type;
    this.tierIdx = tierIdx;
    this.armorIdx = armorIdx;
    const tier = WEAPON_TIERS[type][tierIdx];
    this.tier = tier;
    this.atk = tier.atk;
    this.sharpBar = tier.bar;
    this.sharpMax = sharpTotal(tier.bar);
    this.sharp = this.sharpMax;
    this.defMul = 100 / ARMOR_TIERS[armorIdx].def;
    this.rig.setWeapon(type, tier.id);
    this.rig.setArmorTier(armorIdx);
    this.rig.setWeaponTier(tierIdx);
    this.dual = type === 'db';
    this._refreshTrail();
  }

  _refreshTrail() {
    let c = TRAIL_COLOR[this.weaponType];
    if (this.weaponType === 'ls') c = SPIRIT_COLOR[this.spiritLv];
    if (this.demon) c = 0xff7a3a;
    this.trail.setColor(c);
    this.trail2.setColor(c);
    // 太刀开刃：刀身染上气刃色（青/黄/赤）；没开刃就恢复武器档位本色
    if (this.weaponType === 'ls') this.rig.setSpiritTint(this.spiritLv > 0 ? SHEATH_COLOR[this.spiritLv] : null);
  }

  reset() {
    this.hp = this.maxHp;
    this.stamina = this.maxStamina;
    this.staminaDelay = 0;
    this.healPool = 0;
    this.sharp = this.sharpMax;
    this.state = 'move';
    this.stateT = 0;
    this.drawn = false;
    this.sprinting = false;
    this.move = null;
    this.moveT = 0;
    this.rate = 1;
    this.chargeT = 0;
    this.chargeLv = 0;
    this.chargeDone = false;
    this.comboFrom = null;
    this.comboT = 0;
    this.rollEndT = 0;
    this.iframe = 0;
    this.invuln = 0;
    this.hitstopT = 0;
    this.spirit = 0; // 气刃充能 0..1（挥刀累积，满了要按特殊键开刃）
    this.spiritLv = 0; // 气刃等级 0..3（普通 / 白 / 黄 / 赤）
    this.spiritT = 0; // 当前等级的剩余维持时间（秒）
    this.spiritMul = 1; // 当前等级的气刃招式伤害倍率
    this.sheatheMul = 1; // 太刀开刃斩的伤害倍率（按气刃等级）
    this.sheatheColor = 0xffffff;
    this.blocking = false; // 大剑格挡中
    this._gsHold = 0; // 大剑特殊键按住时长（区分格挡 / 横扫斩）
    this._gsHoldT = 0; // 大剑攻击键按住时长（区分普通劈砍 / 拖刀蓄力）
    this.gsStage = 1; // 当前是第几段蓄力
    this.gsStageT = 0; // 连段窗口计时
    this._pendingCharge = 0; // 蓄力层数带进挥砍
    this._dragHold = 0; // 双刀搓背蓄势时长
    this._dragDir = 1; // 搓背方向：1 头到尾，-1 尾到头
    this._dragReady = false;
    this.demon = false;
    this.walkPhase = 0;
    this.moveHits = 0;
    this.busyT = 0;
    this.vel.set(0, 0, 0);
    this.push.set(0, 0, 0);
    this.activeHits = [];
    this.foresight = false;
    this.trail.clear();
    this.trail2.clear();
    this._refreshTrail();
  }

  respawn(pos, yaw) {
    this.reset();
    this.pos.copy(pos);
    this.yaw = yaw;
    this.rig.root.position.copy(pos);
    this.rig.root.rotation.y = yaw;
    specToPose(SHEATHED, this.rig.pose);
    this.rig.apply(pos.y);
    this.invuln = 2.5;
  }

  updateCampPose(dt, spawn) {
    const rig = this.rig;
    rig.root.position.copy(spawn.pos);
    rig.root.rotation.y = spawn.yaw;
    this.time += dt;
    specToPose(SHEATHED, rig.target);
    rig.target[1] += 0.014 * Math.sin(this.time * 2);
    rig.target[9] += 0.026 * Math.sin(this.time * 2);
    rig.update(dt, 15, spawn.pos.y);
  }

  emit(type, data) {
    if (this.onEvent) this.onEvent(type, data);
  }

  get busy() {
    return this.state !== 'move';
  }

  get armorActive() {
    const m = this.move;
    return this.state === 'attack' && m && m.armor && this.moveT >= m.armor[0] && this.moveT <= m.armor[1];
  }

  /** 当前锋利度落在哪一档颜色（SHARP 的下标）；战斗结算和 HUD 都用它 */
  get sharpLv() {
    return sharpLevel(this.sharp, this.sharpBar);
  }

  _useStamina(v, delay = 0.6) {
    this.stamina = Math.max(-15, this.stamina - v);
    this.staminaDelay = Math.max(this.staminaDelay, delay);
  }

  // ---------------------------------------------------------------- 主更新
  update(dt, camYaw) {
    if (this.hitstopT > 0) {
      this.hitstopT -= dt;
      dt *= 0.05;
    }
    this.time += dt;
    this.stateT += dt;
    if (this.iframe > 0) this.iframe -= dt;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.comboT > 0) this.comboT -= dt;
    if (this.gsStageT > 0) {
      this.gsStageT -= dt;
      if (this.gsStageT <= 0) this.gsStage = 1; // 连段超时，从第一段重来
    }
    if (this.rollEndT > 0) this.rollEndT -= dt;
    if (this.busyT > 0) this.busyT -= dt;

    const inp = this.input;
    const mx = this.control ? inp.moveX : 0;
    const my = this.control ? inp.moveY : 0;
    const fx = Math.sin(camYaw);
    const fz = Math.cos(camYaw);
    let wx = fx * my - fz * mx;
    let wz = fz * my + fx * mx;
    const wl = Math.hypot(wx, wz);
    if (wl > 1e-3) {
      wx /= wl;
      wz /= wl;
    }
    this.wishX = wx;
    this.wishZ = wz;
    this.wishLen = Math.min(1, wl);

    // 鬼人化持续耗耐
    if (this.demon) {
      this.stamina = Math.max(-15, this.stamina - 6.5 * dt);
      this.staminaDelay = 0.45;
      if (this.stamina <= 0) this._setDemon(false);
    }
    // 太刀气刃：
    //  · 挥刀只充能，不掉等级；充能满了要玩家主动按特殊键"开刃"才会升一级
    //  · 开刃后随时间自动掉级，一次只掉一级；等级越高掉得越快（维持时间越短）
    if (this.weaponType === 'ls') {
      this.spiritMul = SPIRIT.mul[this.spiritLv];
      if (this.spiritLv > 0) {
        this.spiritT -= dt;
        if (this.spiritT <= 0) {
          this.spiritLv = Math.max(0, this.spiritLv - 1);
          this.spiritT = this.spiritLv > 0 ? SPIRIT.time[this.spiritLv] : 0;
          this._refreshTrail();
          this.emit('spirit', this.spiritLv);
        }
      }
    } else {
      this.spiritMul = 1;
    }
    if (this.healPool > 0) {
      const h = Math.min(this.healPool, 48 * dt);
      this.healPool -= h;
      this.hp = Math.min(this.maxHp, this.hp + h);
    }

    switch (this.state) {
      case 'move':
        this._stMove(dt);
        break;
      case 'attack':
        this._stAttack(dt);
        break;
      case 'roll':
        this._stRoll(dt);
        break;
      case 'hit':
        this._stHit(dt);
        break;
      case 'down':
        this._stDown(dt);
        break;
      case 'bounce':
        this._stSimple(dt, 0.5);
        break;
      case 'item':
        this._stItem(dt);
        break;
      case 'block':
        this._stBlock(dt);
        break;
      case 'gs_charge':
        this._stGsCharge(dt);
        break;
      case 'gs_back':
        this._stGsBack(dt);
        break;
      case 'drag':
        this._stDrag(dt);
        break;
      case 'carve':
        this._stCarve(dt);
        break;
      case 'faint':
        this.vel.set(0, 0, 0);
        break;
      default:
        this._stSimple(dt, 0.4);
    }
    this._physics(dt);
    this._updatePose(dt);
    this._updateBlade(dt);
  }

  _regen(dt) {
    if (this.staminaDelay > 0) this.staminaDelay -= dt;
    else this.stamina = Math.min(this.maxStamina, this.stamina + TUNE.staminaRegen * dt);
  }

  // ---------------------------------------------------------------- 大剑格挡
  _startBlock() {
    if (this.state !== 'move') return;
    this.state = 'block';
    this.stateT = 0;
    this.move = null;
    this.blocking = true;
    this._gsHold = 0;
    this.input.consume('special');
    this.audio.play('guard', { vol: 0.5, pitch: 0.8 });
  }

  // ---------------------------------------------------------------- 大剑蓄力（MH 式拖刀）
  /** 进入第 stage 段蓄力：大剑拖在身后地上，人站定不动，但可以调整方向 */
  _startGsCharge(stage) {
    this.state = 'gs_charge';
    this.stateT = 0;
    this.move = null;
    this.gsStage = stage;
    this.chargeT = 0;
    this.chargeLv = 0;
    this.chargeDone = false;
    this.gsChargeMax = stage >= 3 ? 3 : 2; // 前两段只能两层，第三段能三层
    this._gsHoldT = 0;
    this.fx.dust(this.pos, 4, 0.8);
  }

  _stGsCharge(dt) {
    this.chargeT += dt;
    // 蓄力时可以走（不能跑）：方向跟摇杆走，速度只有拔刀走路的一半左右
    const tv = this.wishLen * GS_CHARGE_SPEED;
    this.vel.x = damp(this.vel.x, this.wishX * tv, 10, dt);
    this.vel.z = damp(this.vel.z, this.wishZ * tv, 10, dt);
    // 转向：推了摇杆就跟着摇杆转（推得轻也算），完全不动摇杆才朝锁定目标
    const face = this.wishLen > 0.12 ? Math.atan2(this.wishX, this.wishZ) : this._aimYaw();
    this.yaw = dampAngle(this.yaw, face, 13, dt);
    const lv = Math.min(this.gsChargeMax, Math.floor(this.chargeT / 0.5) + 1);
    if (lv > this.chargeLv) {
      this.chargeLv = lv;
      // 举剑蓄力：能量环围在人身周（不是刀尖在地上刮）
      this.fx.light(this.bB, 0xfff0c0, 6 + lv * 3, 0.3);
      this.fx.ring(this.pos.clone().setY(this.pos.y + 1.1), 0.25, 1.6 + lv * 0.35, 0.28, 0xfff0c0, 0.75);
      this.audio.play('ui_ok', { vol: 0.45, pitch: 0.9 + lv * 0.15 });
      this.emit('charge', lv);
    }
    // 剑身聚能：刃口有一点火星
    if (Math.random() < dt * 6) this.fx.sparks(this.bB, null, 1, 0xffe0a0, 0.8);
    // 松手出招
    if (!this.input.down('attack')) {
      const id = this.gsStage === 1 ? 'gs_seg1' : this.gsStage === 2 ? 'gs_seg2' : 'gs_true';
      const lv = this.chargeLv;
      this.chargeDone = true;
      this._pendingCharge = lv;
      this._startAttack(id, true);
    } else if (this.stateT > 6) {
      // 举太久就取消
      this.state = 'move';
      this.stateT = 0;
    }
  }

  /** 一段砍完后撤一步（MH 的收招后撤），准备蓄下一段 */
  _startGsBack(stage) {
    this.state = 'gs_back';
    this.stateT = 0;
    this.move = null;
    this.gsStage = stage; // 下一段是第几段
    this.gsStageT = 4.5; // 连段窗口：超时没接就从头开始
    this._gsBackYaw = this.yaw;
    this.vel.x = -Math.sin(this.yaw) * 3.2;
    this.vel.z = -Math.cos(this.yaw) * 3.2;
    this.audio.play('land', { vol: 0.35, pitch: 1.2 });
  }

  _stGsBack(dt) {
    this.vel.x = damp(this.vel.x, 0, 10, dt);
    this.vel.z = damp(this.vel.z, 0, 10, dt);
    if (this.stateT > 0.3) {
      this.state = 'move';
      this.stateT = 0;
      // 玩家还按着攻击键就接着蓄下一段，否则等连段窗口过了再从头来
      if (this.input.down('attack')) this._startGsCharge(this.gsStage);
    }
  }

  _stBlock(dt) {
    this.blocking = true;
    // 格挡站着不动，慢慢耗耐力
    this._useStamina(3 * dt, 0.2);
    this.vel.x = damp(this.vel.x, 0, 18, dt);
    this.vel.z = damp(this.vel.z, 0, 18, dt);
    if (!this.input.down('special') || this.stamina <= 0 || this.stateT > 8) {
      this.blocking = false;
      this.state = 'move';
      this.stateT = 0;
      this.input.consume('special'); // 松手别顺手放一记横扫
    }
  }

  // ---------------------------------------------------------------- 双刀搓背蓄势
  _stDrag(dt) {
    this.vel.x = damp(this.vel.x, 0, 16, dt);
    this.vel.z = damp(this.vel.z, 0, 16, dt);
    // 蓄势时方向可以继续改
    if (this.wishLen > 0.3) {
      this._dragDir = this.input.moveY < -0.25 ? -1 : 1;
    }
    if (!this.input.down('attack')) {
      this._dragReady = false;
      this.state = 'move';
      this.stateT = 0;
      this._startAttack(this._dragDir < 0 ? 'db_drag_tail' : 'db_drag_head');
    } else if (this.stateT > 3) {
      // 举太久就取消
      this._dragReady = false;
      this.state = 'move';
      this.stateT = 0;
    }
  }

  _aimYaw() {
    if (this.target && this.wishLen < 0.3) {
      const p = this.target.aimPoint ? this.target.aimPoint : this.target.pos;
      return Math.atan2(p.x - this.pos.x, p.z - this.pos.z);
    }
    if (this.wishLen > 0.3) return Math.atan2(this.wishX, this.wishZ);
    return this.yaw;
  }

  _tryActions(fromCombo) {
    if (!this.control) return false;
    const inp = this.input;
    if (inp.buffered('dodge') && this.stamina > 0) {
      inp.consume('dodge');
      this._startRoll();
      return true;
    }
    if (inp.buffered('attack')) {
      if (this.stamina <= 0) return false;
      inp.consume('attack');
      this._attackInput('attack', fromCombo);
      return true;
    }
    if (inp.buffered('special')) {
      inp.consume('special');
      this._attackInput('special', fromCombo);
      return true;
    }
    if (this.state === 'move') {
      if (inp.pressed('item')) {
        this.useItem();
        return this.state !== 'move';
      }
      for (let i = 0; i < 6; i++) {
        if (inp.pressed('item' + (i + 1))) {
          this.itemIdx = i;
          this.useItem();
          return this.state !== 'move';
        }
      }
      if (inp.pressed('itemNext')) this.itemIdx = (this.itemIdx + 1) % 6;
      if (inp.pressed('itemPrev')) this.itemIdx = (this.itemIdx + 5) % 6;
      if (inp.pressed('sheathe')) this.drawn = !this.drawn;
      if (inp.pressed('interact')) this.emit('interact');
    }
    return false;
  }

  _attackInput(kind, fromCombo) {
    const type = this.weaponType;
    const wt = WEAPON_TYPES[type];
    // 连段：优先取当前招式的派生；没有连段上下文时取起手式
    const cur = fromCombo && this.move ? this.move : this.comboFrom && this.comboT > 0 ? MOVES[this.comboFrom] : null;
    let id = cur && cur.combo[kind] ? cur.combo[kind] : wt.first[kind];

    if (type === 'db') {
      if (kind === 'special' && !(this.demon && cur)) {
        this._setDemon(!this.demon);
        return;
      }
      if (id === 'dbFlurry' && !this.demon) id = 'db1';
    }
    if (type === 'gs' && kind === 'attack' && (this.sprinting || this.rollEndT > 0)) id = 'gs_tackle';
    if (type === 'ls' && kind === 'special' && this.rollEndT > 0) id = 'ls_foresight';
    // 太刀「开刃」：
    //  · 充能满了 + 特殊键 = 开刃一级（普通 → 白 → 黄 → 赤），同时放一记开刃斩
    //  · 充能没满 + 特殊键 = 普通气刃斩（sp1/sp2/sp3 连段），有等级时按等级加伤
    if (type === 'ls' && kind === 'special' && this.rollEndT <= 0) {
      if (this.spirit >= 1 && this.spiritLv < 3) {
        this.input.consume('special'); // 别让输入缓冲再触发一次普通气刃斩
        const lv = this.spiritLv + 1;
        this.spiritLv = lv;
        this.spirit = 0;
        this.spiritT = SPIRIT.time[lv];
        this.spiritMul = SPIRIT.mul[lv];
        this.sheatheMul = SPIRIT.mul[lv];
        this.sheatheColor = SHEATH_COLOR[lv];
        this._refreshTrail();
        this.fx.ring(this.pos, 0.4, 2.6, 0.4, this.sheatheColor, 0.8);
        this.audio.play('levelup', { vol: 0.7 });
        this.emit('spirit', this.spiritLv);
        this._startAttack('ls_sheathe');
        return;
      }
      if (this.spiritLv >= 1) {
        // 已有气刃等级：普通气刃斩按等级加伤
        this.sheatheMul = SPIRIT.mul[this.spiritLv];
        this.sheatheColor = SHEATH_COLOR[this.spiritLv];
      }
    }
    const m = MOVES[id];
    this._startAttack(id);
  }

  _setDemon(on) {
    this.demon = on;
    this._refreshTrail();
    this.audio.play(on ? 'levelup' : 'ui_back', { vol: 0.5 });
    if (on) {
      this.busyT = 0.3;
      this.state = 'pose';
      this.stateT = 0;
      this.poseName = 'demonOn';
      this.poseDur = 0.32;
      this.fx.ring(this.pos, 0.4, 2.4, 0.4, 0xff7a3a, 0.8);
      this.fx.sparks(this.pos.clone().setY(this.pos.y + 1), null, 18, 0xff8a4a, 3);
    }
    this.emit('demon', on);
  }

  _startAttack(id, keepCharge) {
    const m = MOVES[id];
    this.attackSeq = (this.attackSeq || 0) + 1;
    this.move = m;
    this.moveT = 0;
    this.state = 'attack';
    this.stateT = 0;
    this.chargeT = 0;
    this.chargeLv = keepCharge ? this._pendingCharge || 0 : 0;
    this._pendingCharge = 0;
    this.chargeDone = keepCharge ? true : false;
    this.moveHits = 0;
    this.foresight = id === 'ls_foresight';
    this.spiritUpDone = false;
    m.hitDone.fill(false);
    m.sfxDone.fill(false);
    this.rate = this.demon && this.weaponType === 'db' ? 1.38 : 1;
    this._useStamina(m.stamina * TUNE.staminaCost * (this.demon ? 0.6 : 1));
    if (id === 'ls_sheathe') {
      // 开刃斩：刀光用气刃等级的颜色
      this.trail.setColor(this.sheatheColor);
      this.trail2.setColor(this.sheatheColor);
      this.fx.ring(this.pos, 0.4, 2.6, 0.4, this.sheatheColor, 0.8);
      this.fx.light(this.bB, this.sheatheColor, 10, 0.35);
    }
    this.drawn = true;
    this.sprinting = false;
    this.emit('move', m);
  }

  _stMove(dt) {
    const inp = this.input;
    this._regen(dt);
    if (this.busyT > 0) {
      this.vel.x = damp(this.vel.x, 0, 14, dt);
      this.vel.z = damp(this.vel.z, 0, 14, dt);
      return;
    }
    // ---- 大剑：按住攻击键 = 原地拖刀蓄力，松手砍出一段；打完撤一步再蓄下一段 ----
    if (this.weaponType === 'gs' && this.state === 'move') {
      if (inp.down('attack')) {
        inp.consume('attack'); // 按住期间不让普通劈砍插队
        this._gsHoldT += dt;
        if (this._gsHoldT >= 0.15) {
          this._startGsCharge(this.gsStage);
          return;
        }
        return; // 按住但还没到 0.15 秒：继续等
      }
      if (this._gsHoldT > 0) {
        this._gsHoldT = 0;
        inp.consume('attack');
        this.gsStage = 1; // 普通劈砍 = 连段中断
        this._attackInput('attack', false);
        return;
      }
      if (inp.buffered('attack')) {
        inp.consume('attack');
        this.gsStage = 1;
        this._attackInput('attack', false);
        return;
      }
    }
    // ---- 大剑：按住特殊键 = 格挡，短按 = 横扫斩 ----
    if (this.weaponType === 'gs') {
      const sp = inp.down('special');
      if (sp) {
        inp.consume('special'); // 等松手或进入格挡，避免下方 _tryActions 提前横扫
        this._gsHold += dt;
        if (this._gsHold >= 0.18) {
          this._startBlock();
          return;
        }
      } else if (this._gsHold > 0) {
        this._gsHold = 0;
        inp.consume('special');
        this._attackInput('special', false);
        return;
      }
    }
    // ---- 双刀：按住攻击键 + 摇杆方向 = 搓背（推着摇杆按攻击就进入搓背蓄势，松开发动）----
    if (this.weaponType === 'db' && !this.demon && inp.buffered('attack') && this.wishLen > 0.35) {
      inp.consume('attack');
      this.state = 'drag';
      this.stateT = 0;
      this.move = null;
      this._dragReady = true;
      // 摇杆往前推 = 从头到尾（下拉），往后拉 = 从尾到头（上撩）
      this._dragDir = inp.moveY < -0.25 ? -1 : 1;
      this.audio.play('ui_ok', { vol: 0.4, pitch: 0.8 });
      return;
    }
    if (this._tryActions(false)) return;
    const wantSprint = this.control && inp.down('sprint') && this.wishLen > 0.3 && this.stamina > 0;
    if (wantSprint && this.drawn) this.drawn = false;
    this.sprinting = wantSprint && !this.drawn;
    let speed = this.drawn ? 5.6 : 7.2;
    if (this.sprinting) {
      speed = 10.2;
      this._useStamina(5.5 * dt, 0.35);
    }
    if (this.demon) speed *= 1.1;
    if (this.inWater) speed *= 0.62;
    const tv = this.wishLen * speed;
    this.vel.x = damp(this.vel.x, this.wishX * tv, 12, dt);
    this.vel.z = damp(this.vel.z, this.wishZ * tv, 12, dt);
    if (this.wishLen > 0.1) this.yaw = dampAngle(this.yaw, Math.atan2(this.wishX, this.wishZ), 14, dt);
  }

  _stAttack(dt) {
    let m = this.move;
    let adv = dt * this.rate;
    // 蓄力
    if (m.charge && !this.chargeDone && this.moveT >= m.chargeT1) {
      if (this.control && this.input.down('attack') && this.chargeT < m.charge.max) {
        adv = 0;
        this.chargeT += dt;
        let lv = 0;
        for (const th of m.charge.lv) if (this.chargeT >= th) lv++;
        if (lv > this.chargeLv) {
          this.chargeLv = lv;
          this.fx.light(this.bB, 0xfff0c0, 6 + lv * 3, 0.3);
          this.fx.ring(this.bB, 0.2, 1.4 + lv * 0.3, 0.25, 0xfff0c0, 0.7);
          this.audio.play('ui_ok', { vol: 0.45, pitch: 0.9 + lv * 0.15 });
          this.emit('charge', lv);
        }
        if (Math.random() < dt * 14) this.fx.sparks(this.bB, null, 1, 0xffe0a0, 1.2);
      } else {
        this.chargeDone = true;
      }
    }
    this.moveT += adv;
    const t = this.moveT;
    // 转向
    if (t < m.track) this.yaw = dampAngle(this.yaw, this._aimYaw(), 16, dt);
    // 位移
    let v = 0;
    for (const seg of m.motion) if (t >= seg[0] && t <= seg[1]) v += seg[2] / (seg[1] - seg[0]);
    v *= this.rate;
    this.vel.x = Math.sin(this.yaw) * v;
    this.vel.z = Math.cos(this.yaw) * v;
    // 音效
    for (let i = 0; i < m.sfx.length; i++) {
      if (!m.sfxDone[i] && t >= m.sfx[i][0]) {
        m.sfxDone[i] = true;
        this.audio.play(m.sfx[i][1], { vol: 0.8, pitch: rand(0.95, 1.08) });
      }
    }
    if (m.iframe && t >= m.iframe[0] && t <= m.iframe[1]) this.iframe = Math.max(this.iframe, 0.02);
    if (m.spiritUp && !this.spiritUpDone && t >= m.dur - 0.3) {
      // 气刃升级现在靠"充能满了自动升"，这里只负责放特效提示
      this.spiritUpDone = true;
    }
    // 派生
    if (t >= m.nextAt && this._tryActions(true)) return;
    if (t >= m.cancelAt && this.control && this.input.buffered('dodge') && this.stamina > 0) {
      this.input.consume('dodge');
      this._startRoll();
      return;
    }
    if (t >= m.dur) this._endAttack();
  }

  _endAttack() {
    this.comboFrom = this.move ? this.move.id : null;
    this.comboT = 0.4;
    this.spiritUpDone = false;
    this.foresight = false;
    const ended = this.move ? this.move.id : null;
    this.move = null;
    this.state = 'move';
    this.stateT = 0;
    this.sheatheMul = 1;
    this._refreshTrail();
    // 大剑三段：砍完一段就撤一步，准备蓄下一段
    if (ended === 'gs_seg1') {
      this._startGsBack(2);
    } else if (ended === 'gs_seg2') {
      this._startGsBack(3);
    }
  }

  _startRoll() {
    const dash = this.demon && this.weaponType === 'db';
    this._useStamina((dash ? 12 : WEAPON_TYPES[this.weaponType].rollCost) * TUNE.staminaCost);
    this.yaw = this.wishLen > 0.2 ? Math.atan2(this.wishX, this.wishZ) : this.yaw;
    this.state = 'roll';
    this.stateT = 0;
    this.move = null;
    this.dash = dash;
    this.rollDur = dash ? 0.34 : 0.62;
    this.rollDist = dash ? 3.6 : 4.7;
    this.iframe = dash ? 0.26 : 0.4;
    this.audio.play('roll', { vol: 0.7, pitch: dash ? 1.3 : 1 });
    this.fx.dust(this.pos, 6, 1.2);
    this.emit('roll');
  }

  _stRoll(dt) {
    const u = clamp(this.stateT / this.rollDur, 0, 1);
    const v = (this.rollDist / this.rollDur) * 1.6 * Math.pow(1 - u, 0.6);
    this.vel.x = Math.sin(this.yaw) * v;
    this.vel.z = Math.cos(this.yaw) * v;
    // 太刀：翻滚中按右键 → 见切斩
    if (this.control && this.weaponType === 'ls' && this.stateT > 0.12 && this.input.buffered('special') && this.stamina > 0) {
      this.input.consume('special');
      this._startAttack('ls_foresight');
      return;
    }
    if (u >= 1) {
      this.rig.pose[3] = wrapAngle(this.rig.pose[3]);
      this.state = 'move';
      this.stateT = 0;
      this.rollEndT = 0.3;
      if (this.inWater) this.fx.splash(this.pos, 8, 1.2);
    }
  }

  _stHit(dt) {
    this.vel.x = damp(this.vel.x, 0, 8, dt);
    this.vel.z = damp(this.vel.z, 0, 8, dt);
    if (this.stateT >= 0.5) {
      this.state = 'move';
      this.stateT = 0;
    }
  }

  _stDown(dt) {
    this.vel.x = damp(this.vel.x, 0, 5, dt);
    this.vel.z = damp(this.vel.z, 0, 5, dt);
    const t = this.stateT;
    this.downPhase = t < 0.55 ? 0 : t < 1.5 ? 1 : 2;
    if (t >= 2.0) {
      this.state = 'move';
      this.stateT = 0;
      this.invuln = 0.7;
    }
  }

  _stSimple(dt, dur) {
    this.vel.x = damp(this.vel.x, 0, 8, dt);
    this.vel.z = damp(this.vel.z, 0, 8, dt);
    if (this.stateT >= dur) {
      this.state = 'move';
      this.stateT = 0;
    }
  }

  // ---------------------------------------------------------------- 道具
  useItem() {
    const slot = this.items[this.itemIdx];
    const it = ITEMS[slot.id];
    if (slot.count <= 0) {
      this.emit('noitem', slot.id);
      return;
    }
    if (it.heal && this.hp >= this.maxHp) {
      this.emit('fullhp');
      return;
    }
    if (slot.id === 'whetstone' && this.sharp >= this.sharpMax) {
      this.emit('sharpfull');
      return;
    }
    this.state = 'item';
    this.stateT = 0;
    this.item = it;
    this.itemId = slot.id;
    this.itemDone = false;
    this.drawn = false;
    this.sprinting = false;
    this.emit('item', slot.id);
  }

  _stItem(dt) {
    const it = this.item;
    const tv = this.wishLen * 1.6;
    this.vel.x = damp(this.vel.x, this.wishX * tv, 10, dt);
    this.vel.z = damp(this.vel.z, this.wishZ * tv, 10, dt);
    if (this.wishLen > 0.1) this.yaw = dampAngle(this.yaw, Math.atan2(this.wishX, this.wishZ), 8, dt);
    this._regen(dt);
    if (!this.itemDone && this.stateT >= it.time * 0.6) {
      this.itemDone = true;
      const slot = this.items[this.itemIdx];
      if (slot.count !== Infinity) slot.count--;
      if (it.heal) {
        this.healPool += it.heal;
        this.audio.play('drink', { vol: 0.8 });
        this.fx.ring(this.pos, 0.3, 1.6, 0.5, 0x7dff9a, 0.6);
      } else if (this.itemId === 'whetstone') {
        this.sharp = this.sharpMax;
        this.audio.play('sharpen', { vol: 0.8 });
        this.fx.sparks(this.bB, null, 14, 0xfff0c0, 2.5);
        this.emit('sharpened');
      } else if (this.itemId === 'trap') {
        this.audio.play('trap_set', { vol: 0.8 });
        this.emit('placeTrap', this._front(1.3));
      } else if (this.itemId === 'tranq') {
        this.audio.play('swing_light', { vol: 0.6, pitch: 1.4 });
        this.emit('throwTranq', this._front(1.0));
      }
    }
    if (this.stateT >= it.time) {
      this.state = 'move';
      this.stateT = 0;
    }
  }

  _front(d) {
    return new THREE.Vector3(this.pos.x + Math.sin(this.yaw) * d, this.pos.y, this.pos.z + Math.cos(this.yaw) * d);
  }

  startCarve(target) {
    this.state = 'carve';
    this.stateT = 0;
    this.carveTarget = target;
    this.carveDone = false;
    this.drawn = false;
    this.yaw = Math.atan2(target.pos.x - this.pos.x, target.pos.z - this.pos.z);
  }

  _stCarve(dt) {
    this.vel.set(0, 0, 0);
    if (!this.carveDone && this.stateT >= 0.8) {
      this.carveDone = true;
      this.audio.play('carve', { vol: 0.8 });
      this.emit('carve', this.carveTarget);
    }
    if (this.stateT >= 1.3) {
      this.state = 'move';
      this.stateT = 0;
    }
  }

  // ---------------------------------------------------------------- 受击
  /** 返回 'miss' | 'dodge' | 'armor' | 'hit' | 'down' | 'faint' */
  takeHit({ dmg, from, knock = 'flinch', push = 5, element = null }) {
    if (this.state === 'faint') return 'miss';
    if (this.invuln > 0) return 'miss';
    if (this.iframe > 0) {
      if (this.foresight) {
        this.foresight = false;
        this.spirit = Math.min(1, this.spirit + 1.2); // 见切斩：直接充满气刃充能
        this.emit('foresight');
        this.fx.ring(this.pos, 0.4, 3.6, 0.45, 0x9fd8ff, 0.9);
        this.fx.light(this.pos.clone().setY(this.pos.y + 1.2), 0x9fd8ff, 12, 0.4);
        this.audio.play('guard', { vol: 0.9 });
      }
      return 'dodge';
    }
    let d = dmg * this.defMul;
    const armored = this.armorActive;
    if (armored) d *= 0.7;
    // 大剑格挡：伤害大幅减免，但要吃耐力、而且会掉锋利度
    if (this.blocking && this.state === 'block') {
      d *= 0.25;
      this._useStamina(16, 0.5);
      this.sharp = Math.max(0, this.sharp - 6); // 格挡掉锋利度
      this.fx.sparks(this.pos.clone().setY(this.pos.y + 1.2), null, 12, 0xfff0c0, 2.4);
      this.audio.play('guard', { vol: 0.9 });
      this.emit('blocked', { dmg: d });
      if (this.stamina <= 0) {
        // 耐力见底：格挡被破
        this.blocking = false;
        this.state = 'hit';
        this.stateT = 0;
        this.push.multiplyScalar(1.4);
        this.hp -= d;
        this.emit('hurt', { dmg: d, knock, element });
        if (this.hp <= 0) {
          this.hp = 0;
          this.state = 'faint';
          this.stateT = 0;
          this.audio.play('player_down', { vol: 0.9 });
          this.emit('faint');
          return 'faint';
        }
        return 'hit';
      }
      this.hp -= d;
      this.healPool = 0;
      this.emit('hurt', { dmg: d, knock, element });
      if (this.hp <= 0) {
        this.hp = 0;
        this.state = 'faint';
        this.stateT = 0;
        this.audio.play('player_down', { vol: 0.9 });
        this.emit('faint');
        return 'faint';
      }
      return 'armor'; // 挡下了，不打断动作
    }
    this.hp -= d;
    this.healPool = 0;
    const dx = this.pos.x - from.x;
    const dz = this.pos.z - from.z;
    const dl = Math.hypot(dx, dz) || 1;
    this.push.set((dx / dl) * push, 0, (dz / dl) * push);
    this.fx.blood(this.pos.clone().setY(this.pos.y + 1.1), null, 10, 1);
    this.audio.play('player_hurt', { vol: 0.9 });
    this.emit('hurt', { dmg: d, knock, element });
    if (this.hp <= 0) {
      this.hp = 0;
      this.state = 'faint';
      this.stateT = 0;
      this.move = null;
      this.audio.play('player_down', { vol: 0.9 });
      this.emit('faint');
      return 'faint';
    }
    if (armored) return 'armor';
    this.move = null;
    this.sprinting = false;
    if (knock === 'down') {
      this.state = 'down';
      this.stateT = 0;
      this.push.multiplyScalar(1.5);
      this.audio.play('land', { vol: 0.6, pitch: 0.7 });
      return 'down';
    }
    this.state = 'hit';
    this.stateT = 0;
    return 'hit';
  }

  /** 武器命中后由战斗系统回调 */
  registerHit(i, res) {
    const m = this.move;
    if (!m) return;
    const h = m.hits[i];
    m.hitDone[i] = true;
    this.moveHits++;
    if (!res.bounced) {
      const loss = WEAPON_TYPES[this.weaponType].sharpLoss * (res.weak ? 1.3 : 1) * TUNE.sharpLossMul;
      this.sharp = Math.max(0, this.sharp - loss);
    }
    // 太刀气刃充能：挥刀只充能，不掉等级（等级只随时间掉）
    if (this.weaponType === 'ls') this.spirit = Math.min(1, this.spirit + TUNE.spiritCharge * (h.spirit ? 0.7 : 1));
    this.hitstopT = Math.max(this.hitstopT, res.hitstop || 0);
    if (res.bounced && this.weaponType !== 'db') {
      this.state = 'bounce';
      this.stateT = 0;
      this.move = null;
      this.emit('bounce');
    }
  }

  // ---------------------------------------------------------------- 物理
  _physics(dt) {
    const p = this.pos;
    p.x += (this.vel.x + this.push.x) * dt;
    p.z += (this.vel.z + this.push.z) * dt;
    this.push.multiplyScalar(Math.max(0, 1 - 5 * dt));
    this.world.collide(p, 0.45);
    this.world.clampToPlay(p, 0.5);
    p.y = this.world.heightAt(p.x, p.z);
    const depth = this.world.waterDepth(p.x, p.z);
    this.inWater = depth > 0.3;
  }

  // ---------------------------------------------------------------- 姿态
  _locoPose(s, dt) {
    const base = this.drawn ? READY[this.weaponType] : SHEATHED;
    copySpec(s, base);
    const sp = Math.hypot(this.vel.x, this.vel.z);
    if (sp < 0.3) {
      const breath = Math.sin(this.time * 2.2);
      s.chest[0] += breath * 0.022;
      s.hips[1] += breath * 0.012;
      return;
    }
    const run = clamp(sp / 9, 0, 1.15);
    const stride = lerp(0.34, 0.6, run);
    const lift = lerp(0.08, 0.24, run);
    const prev = this.walkPhase;
    this.walkPhase += ((sp * Math.PI) / (2 * stride)) * 0.62 * dt;
    const sn = Math.sin(this.walkPhase);
    const cs = Math.cos(this.walkPhase);
    s.footL[2] += sn * stride;
    s.footL[1] += Math.max(0, cs) * lift;
    s.footL[3] = cs > 0 ? cs * 0.5 : 0;
    s.footR[2] -= sn * stride;
    s.footR[1] += Math.max(0, -cs) * lift;
    s.footR[3] = cs < 0 ? -cs * 0.5 : 0;
    s.hips[1] += Math.abs(cs) * 0.035 - run * 0.05;
    s.hips[2] += run * 0.06;
    s.hipsR[0] += run * 0.3;
    s.spine[0] += run * 0.1;
    s.hipsR[2] += sn * 0.05;
    if (!this.drawn) {
      s.handL[2] += -sn * 0.3 * run + run * 0.1;
      s.handR[2] += sn * 0.3 * run + run * 0.1;
      s.handL[1] += Math.abs(sn) * 0.05;
      s.handR[1] += Math.abs(sn) * 0.05;
      s.chest[1] += sn * 0.12;
    } else {
      s.wpn.p[1] += Math.abs(cs) * 0.025;
      s.wpn.p[2] += sn * 0.03;
      if (this.dual) {
        s.wpn2.p[1] += Math.abs(cs) * 0.025;
        s.wpn2.p[2] -= sn * 0.03;
      }
    }
    // 脚步
    if (Math.floor(prev / Math.PI) !== Math.floor(this.walkPhase / Math.PI)) {
      if (this.inWater) {
        this.audio.play('step_water', { vol: 0.5, pitch: rand(0.9, 1.1) });
        this.fx.splash(this.pos, 5, 0.8);
      } else {
        this.audio.play('step', { vol: 0.28 + run * 0.25, pitch: rand(0.9, 1.1) });
        if (run > 0.7) this.fx.dust(this.pos, 2, 0.5);
      }
    }
  }

  _rollPose(s) {
    const u = clamp(this.stateT / this.rollDur, 0, 1);
    copySpec(s, SHEATHED);
    if (this.dash) {
      s.hips = [0, 0.62, 0.1];
      s.hipsR = [0.95, 0, 0];
      s.spine = [0.2, 0, 0];
      s.chest = [0.15, 0, 0];
      s.neck = [-0.5, 0, 0];
      s.head = [-0.4, 0, 0];
      s.footL = [-0.14, 0.12, 0.5, 0];
      s.footR = [0.14, 0.22, -0.6, 0.7];
      s.wpn = { p: [0.3, 0.78, -0.1], dir: [0.2, 0.1, -0.97], edge: [0, -1, 0] };
      s.wpn2 = { p: [-0.3, 0.78, -0.1], dir: [-0.2, 0.1, -0.97], edge: [0, -1, 0] };
      s.holster = 0;
      return;
    }
    const k = Math.sin(u * Math.PI);
    const a = easeInOut(u) * TAU;
    const hy = lerp(0.86, 0.4, k);
    s.hips = [0, hy, 0];
    s.hipsR = [a, 0, 0];
    s.spine = [0.5 * k, 0, 0];
    s.chest = [0.45 * k, 0, 0];
    s.neck = [0.45 * k, 0, 0];
    s.head = [0.35 * k, 0, 0];
    // 脚与武器跟着骨盆一起翻
    rotX([-0.13, -0.5, 0.3 + (1 - k) * 0.3], a, _t);
    s.footL = [_t[0], hy + _t[1] + 0.1, _t[2], a];
    rotX([0.13, -0.5, 0.3 + (1 - k) * 0.3], a, _t);
    s.footR = [_t[0], hy + _t[1] + 0.1, _t[2], a];
    rotX([0.2, 0.25, 0.28], a, _t);
    rotX([0.3, 0.9, 0.2], a, _t2);
    s.wpn = { p: [_t[0], hy + _t[1], _t[2]], dir: [_t2[0], _t2[1], _t2[2]], edge: [0, 0, 1] };
    rotX([-0.2, 0.25, 0.28], a, _t);
    rotX([-0.3, 0.9, 0.2], a, _t2);
    s.wpn2 = { p: [_t[0], hy + _t[1], _t[2]], dir: [_t2[0], _t2[1], _t2[2]], edge: [0, 0, 1] };
    rotX([-0.24, 0.2, 0.25], a, _t);
    s.handL = [_t[0], hy + _t[1], _t[2]];
    s.holster = 0;
    s.grip = 0;
  }

  _updatePose(dt) {
    const s = this.spec;
    let stiff = 16;
    // 姿态未显式指定收纳时：拔刀 = 握在手里，收刀 = 背在身后
    s.holster = this.drawn ? 0 : 1;
    switch (this.state) {
      case 'move':
        this._locoPose(s, dt);
        stiff = this.drawn ? 18 : 14;
        break;
      case 'attack': {
        copySpec(s, READY[this.weaponType]);
        movePose(this.move, this.moveT, s);
        if (this.chargeT > 0 && !this.chargeDone) {
          // 蓄力时全身微微颤抖
          const j = 0.012 * (1 + this.chargeLv * 0.6);
          s.wpn.p[0] += rand(-j, j);
          s.wpn.p[1] += rand(-j, j);
          s.hips[1] -= 0.03 * this.chargeLv;
        }
        stiff = 36;
        break;
      }
      case 'roll':
        this._rollPose(s);
        stiff = 34;
        break;
      case 'gs_charge': {
        // 大剑「举剑」蓄力（怪猎式）：剑举到肩后，蓄得越高举得越高、人后仰得越多，
        // 松手后整把抡下来砸地。段数越大 / 蓄力层数越高，幅度越大。
        const st = Math.min(3, this.gsStage || 1);
        const lv = Math.min(3, this.chargeLv || 0);
        // 幅度：段数占七成、蓄力层数占三成 —— 段越高举得越高，蓄得越满举得也越高
        const c = ((st - 1) / 2) * 0.7 + (lv / 3) * 0.3;
        const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

        // 走路循环：蓄力时也能走，脚步要明显
        this._locoPose(s, dt);
        const fl = s.footL.slice();
        const fr = s.footR.slice();
        const walking = Math.hypot(this.vel.x, this.vel.z) > 0.6;
        copySpec(s, READY.gs);
        if (walking) {
          // 重武器的慢步，但迈步幅度放大，看得出是在走
          const zz = (v) => v * 1.45;
          const yy = (v) => 0.09 + (v - 0.09) * 1.9;
          s.footL = [fl[0], yy(fl[1]), zz(fl[2]), fl[3]];
          s.footR = [fr[0], yy(fr[1]), zz(fr[2]), fr[3]];
        } else {
          // 站定：弓步（前腿在前、后腿在后）
          s.footL = [-0.17, 0.09, 0.32 - c * 0.06];
          s.footR = [0.19, 0.09, -0.34 + c * 0.06];
        }

        // 剑柄举到肩后，刃朝斜后上方
        const hilt = mix([0.22, 1.18, -0.06], [0.28, 1.46, -0.2], c);
        const dir = mix([0.12, 0.74, -0.66], [0.07, 0.88, -0.47], c);
        s.hips = mix([0, 0.8, -0.1], [0, 0.72, -0.26], c);
        s.spine = mix([0.1, 0.04, 0], [0.26, 0.04, 0], c);
        s.chest = mix([0.12, 0.05, 0], [0.3, 0.05, 0], c);
        s.neck = mix([0.08, -0.1, 0], [0.2, -0.14, 0], c);
        s.head = mix([0.06, -0.16, 0], [0.18, -0.2, 0], c);
        s.wpn = { p: hilt, dir, edge: [0, -1, 0] };
        s.handR = [hilt[0] - 0.03, hilt[1] - 0.07, hilt[2] + 0.03];
        s.handL = [hilt[0] - 0.09, hilt[1] - 0.02, hilt[2] + 0.01];
        s.grip = 1; // 双手握柄
        // 蓄力层数越高，抖得越厉害
        if (lv > 0) {
          const j = 0.012 * (1 + lv * 0.6);
          s.wpn.p[0] += rand(-j, j);
          s.wpn.p[1] += rand(-j, j);
          s.hips[1] -= 0.03 * lv;
        }
        // 走路时躯干随步子轻微侧摆
        if (walking) {
          const sw = Math.sin(this.walkPhase) * 0.06;
          s.hipsR = [s.hipsR[0], s.hipsR[1], s.hipsR[2] + sw];
          s.chest = [s.chest[0], s.chest[1] + sw * 0.3, s.chest[2] + sw * 0.4];
        }
        stiff = 24;
        break;
      }
      case 'gs_back': {
        // 砍完撤一步
        copySpec(s, READY.gs);
        s.hips = [0, 0.82, -0.1];
        s.hipsR = [0.2, 0.08, 0];
        s.spine = [0.1, 0.04, 0];
        s.chest = [0.12, 0.04, 0];
        s.handL = [-0.08, 1.0, 0.2];
        s.handR = [0.16, 0.98, 0.16];
        s.wpn = { p: [0.1, 1.05, 0.24], dir: [0.2, 0.2, 0.95], edge: [0, -1, 0] };
        stiff = 28;
        break;
      }
      case 'block': {
        // 大剑格挡：双手把大剑横在身前
        copySpec(s, READY.gs);
        s.hips = [0, 0.8, 0.06];
        s.hipsR = [0.16, 0.1, 0];
        s.spine = [0.1, 0.06, 0];
        s.chest = [0.12, 0.08, 0];
        s.neck = [0.08, -0.1, 0];
        s.head = [0.06, -0.16, 0];
        s.handL = [-0.1, 1.16, 0.34];
        s.handR = [0.16, 1.12, 0.24];
        s.wpn = { p: [0.04, 1.18, 0.3], dir: [0.05, 0.42, 0.9], edge: [0, -1, 0] };
        s.grip = 0;
        stiff = 30;
        break;
      }
      case 'drag': {
        // 双刀搓背蓄势：双刀反握、往后拖
        copySpec(s, READY.db);
        s.hips = [0, 0.82, -0.06];
        s.hipsR = [-0.2, 0.05, 0];
        s.spine = [-0.08, 0.1, 0];
        s.chest = [-0.06, 0.14, 0];
        s.neck = [0.05, -0.12, 0];
        s.head = [0.02, -0.2, 0];
        s.handL = [-0.2, 1.16, -0.16];
        s.handR = [0.22, 1.12, -0.1];
        s.wpn = { p: [0.22, 1.12, -0.16], dir: [0.1, -0.2, 0.97], edge: [0, -1, 0] };
        s.wpn2 = { p: [-0.2, 1.14, -0.12], dir: [-0.1, -0.2, 0.97], edge: [0, -1, 0] };
        stiff = 30;
        break;
      }
      case 'hit':
        copySpec(s, POSE.hit);
        stiff = 26;
        break;
      case 'bounce':
        copySpec(s, POSE.bounce);
        stiff = 28;
        break;
      case 'down':
        copySpec(s, this.downPhase === 0 ? POSE.downAir : this.downPhase === 1 ? POSE.down : POSE.getup);
        stiff = this.downPhase === 0 ? 22 : 12;
        break;
      case 'faint':
        copySpec(s, POSE.faint);
        stiff = 9;
        break;
      case 'item': {
        const it = this.item;
        const u = this.stateT / it.time;
        if (this.itemId === 'whetstone') {
          copySpec(s, POSE.sharpen);
          const k = Math.sin(this.stateT * 16);
          s.handL = [0.12 - 0.3 * k * 0.6, 0.72 + 0.12 * k, 0.42 + 0.5 * k * 0.6];
          if (Math.random() < dt * 20) this.fx.sparks(this.bB, null, 1, 0xfff0c0, 1.5);
        } else if (this.itemId === 'trap') {
          copySpec(s, POSE.place);
        } else if (this.itemId === 'tranq') {
          copySpec(s, u < 0.45 ? POSE.throwWind : POSE.throw);
          stiff = 24;
        } else {
          copySpec(s, POSE.drink);
          s.handL[1] += Math.sin(this.stateT * 9) * 0.012;
        }
        break;
      }
      case 'carve':
        copySpec(s, POSE.carve);
        s.handR[2] += Math.sin(this.stateT * 14) * 0.06;
        s.handR[1] += Math.cos(this.stateT * 14) * 0.03;
        break;
      default:
        copySpec(s, POSE[this.poseName] || SHEATHED);
        stiff = 22;
    }
    specToPose(s, this.rig.target);
    this.rig.update(dt, stiff, this.pos.y);
  }

  _updateBlade(dt) {
    const root = this.rig.root;
    root.position.copy(this.pos);
    root.rotation.y = this.yaw;
    root.updateMatrixWorld(true);
    const p = this.prev;
    p.a0.copy(this.bA);
    p.b0.copy(this.bB);
    p.a1.copy(this.b2A);
    p.b1.copy(this.b2B);
    this.rig.bladeSegment(this.bA, this.bB, false);
    if (this.dual) this.rig.bladeSegment(this.b2A, this.b2B, true);
    this.activeHits.length = 0;
    let trailOn = false;
    const m = this.move;
    if (this.state === 'attack' && m) {
      for (let i = 0; i < m.hits.length; i++) {
        const h = m.hits[i];
        if (!m.hitDone[i] && this.moveT >= h.t0 && this.moveT <= h.t1) this.activeHits.push(i);
      }
      trailOn = this.moveT >= m.trailT0 && this.moveT <= m.trailT1;
    }
    if (trailOn) {
      this.trail.push(this.bA, this.bB);
      if (this.dual) this.trail2.push(this.b2A, this.b2B);
    }
    this.trail.update(dt);
    this.trail2.update(dt);
    this._updateGearFx(dt);
  }

  /** 高品质装备的场外特效：5 档身上飘光尘（低画质档不出）。武器上的闪光已按要求全部关掉 */
  _updateGearFx(dt) {
    if (!ARMOR_DUST) return;
    const rig = this.rig;
    if (rig.fxLevel === 0) return;
    const at = rig.look.armor + 1;
    this._fxAcc = (this._fxAcc || 0) + dt;
    if (this._fxAcc < 0.09) return;
    this._fxAcc = 0;
    if (at >= 4 && Math.random() < (at - 3) * 0.35) {
      _c.set(this.pos.x + (Math.random() - 0.5) * 0.7, this.pos.y + 0.5 + Math.random() * 0.9, this.pos.z + (Math.random() - 0.5) * 0.7);
      this.fx.sparks(_c, null, 1, GEAR_FX_COLOR[at] || 0xffe0a0, 0.4);
    }
  }
}
