// 猎人骨架：身体用 FK，四肢用两段 IK（双手始终握在武器上），姿态用“姿态向量”表示并做指数平滑
import * as THREE from 'three';
import { clamp } from '../core/utils.js';
import { applyDetail } from '../core/texAssets.js';
import { MODELS } from '../core/modelAssets.js';

// 姿态向量布局
export const P = {
  HIPS_P: 0,
  HIPS_R: 3,
  SPINE_R: 6,
  CHEST_R: 9,
  NECK_R: 12,
  HEAD_R: 15,
  FOOT_L: 18, // x,y,z,pitch
  FOOT_R: 22,
  WPN_P: 26,
  WPN_DIR: 29,
  WPN_EDGE: 32,
  WPN2_P: 35,
  WPN2_DIR: 38,
  WPN2_EDGE: 41,
  HAND_L: 44,
  HAND_R: 47,
  GRIP: 50, // 左手是否握在武器上
  HOLSTER: 51, // 1 = 武器收纳在背后
  SIZE: 52,
};

const DEFAULT_SPEC = {
  hips: [0, 0.93, 0],
  hipsR: [0, 0, 0], // [前倾, 左转, 右倾]
  spine: [0, 0, 0],
  chest: [0, 0, 0],
  neck: [0, 0, 0],
  head: [0, 0, 0],
  footL: [-0.12, 0.09, 0, 0],
  footR: [0.12, 0.09, 0, 0],
  wpn: { p: [0.3, 1.0, 0.22], dir: [0.25, 0.85, 0.45], edge: [0, -0.3, 1] },
  wpn2: { p: [-0.3, 1.0, 0.22], dir: [-0.25, 0.85, 0.45], edge: [0, -0.3, 1] },
  handL: [-0.27, 0.92, 0.05],
  handR: [0.27, 0.92, 0.05],
  grip: 1,
  holster: 0,
};

function setV(out, o, v) {
  out[o] = -v[0]; // 姿态用（右, 上, 前）书写，这里换成模型坐标：右 = -X
  out[o + 1] = v[1];
  out[o + 2] = v[2];
}
function setR(out, o, v) {
  out[o] = v[0];
  out[o + 1] = v[1];
  out[o + 2] = v[2];
}

/** 把可读的姿态描述转成姿态向量 */
export function specToPose(spec, out = new Float32Array(P.SIZE)) {
  const s = { ...DEFAULT_SPEC, ...spec };
  setV(out, P.HIPS_P, s.hips);
  setR(out, P.HIPS_R, s.hipsR);
  setR(out, P.SPINE_R, s.spine);
  setR(out, P.CHEST_R, s.chest);
  setR(out, P.NECK_R, s.neck);
  setR(out, P.HEAD_R, s.head);
  setV(out, P.FOOT_L, s.footL);
  out[P.FOOT_L + 3] = s.footL[3] || 0;
  setV(out, P.FOOT_R, s.footR);
  out[P.FOOT_R + 3] = s.footR[3] || 0;
  setV(out, P.WPN_P, s.wpn.p);
  setV(out, P.WPN_DIR, s.wpn.dir);
  setV(out, P.WPN_EDGE, s.wpn.edge);
  setV(out, P.WPN2_P, s.wpn2.p);
  setV(out, P.WPN2_DIR, s.wpn2.dir);
  setV(out, P.WPN2_EDGE, s.wpn2.edge);
  setV(out, P.HAND_L, s.handL);
  setV(out, P.HAND_R, s.handR);
  out[P.GRIP] = s.grip;
  out[P.HOLSTER] = s.holster;
  return out;
}

export function lerpPose(out, a, b, t) {
  for (let i = 0; i < P.SIZE; i++) out[i] = a[i] + (b[i] - a[i]) * t;
  return out;
}

const _m = new THREE.Matrix4();
const _mHips = new THREE.Matrix4();
const _mSpine = new THREE.Matrix4();
const _mChest = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _one = new THREE.Vector3(1, 1, 1);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _d = new THREE.Vector3();
const _pole = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _x = new THREE.Vector3();
const _y = new THREE.Vector3();
const _z = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// 身体尺寸
const SPINE_Y = 0.13;
const CHEST_Y = 0.25;
const NECK_Y = 0.3;
const HEAD_Y = 0.1;
const SHOULDER_X = 0.21;
const SHOULDER_Y = 0.2;
const HIPJ_X = 0.105;
const HIPJ_Y = -0.05;
const ARM1 = 0.3;
const ARM2 = 0.28;
const LEG1 = 0.44;
const LEG2 = 0.44;

function limbSeg(radius, length, mat) {
  const g = new THREE.CapsuleGeometry(radius, Math.max(0.01, length - radius * 0.6), 3, 8);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}

/** 两段 IK：给定根 A、目标 C、两段长度与极向量，求中间关节 B 与实际末端 */
function solveIK(A, C, l1, l2, pole, outB, outC) {
  _dir.subVectors(C, A);
  let d = _dir.length();
  if (d < 1e-5) {
    _dir.set(0, -1, 0);
    d = 1e-5;
  } else {
    _dir.multiplyScalar(1 / d);
  }
  d = clamp(d, Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.004);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _pole.copy(pole).addScaledVector(_dir, -pole.dot(_dir));
  if (_pole.lengthSq() < 1e-6) _pole.set(0, 0, 1).addScaledVector(_dir, -_dir.z);
  _pole.normalize();
  outB.copy(A).addScaledVector(_dir, a).addScaledVector(_pole, h);
  outC.copy(A).addScaledVector(_dir, d);
}

function orientSeg(mesh, p0, p1) {
  mesh.position.addVectors(p0, p1).multiplyScalar(0.5);
  _d.subVectors(p1, p0).normalize();
  mesh.quaternion.setFromUnitVectors(UP, _d);
}

/** 刃：三角形截面（厚脊 + 薄刃），沿 +Y 延伸，刃口朝 +Z */
function bladeGeo(len, w0, w1, th, tip, curve = 0) {
  const segs = 8;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const y = t * len;
    let w = w0 + (w1 - w0) * t;
    if (t > 1 - tip) w *= Math.max(0.02, 1 - Math.pow((t - (1 - tip)) / tip, 1.6));
    const cz = -curve * t * t;
    pos.push(th, y, cz - w * 0.5, 0, y, cz + w * 0.5, -th, y, cz - w * 0.5);
  }
  for (let i = 0; i < segs; i++) {
    const a = i * 3;
    const b = a + 3;
    idx.push(a, b, a + 1, a + 1, b, b + 1, a + 1, b + 1, a + 2, a + 2, b + 1, b + 2, a + 2, b + 2, a, a, b + 2, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const ng = g.toNonIndexed();
  ng.computeVertexNormals();
  return ng;
}

function buildWeapon(type, mats) {
  const g = new THREE.Group();
  // AI 生成的武器模型（路线图阶段 4.1）：预处理时已经把剑尖/护手对到 bladeEnd/bladeStart，
  // 所以判定线段和程序化版本完全一致，握持点也还在 y≈0
  const ai = MODELS['weapon_' + type];
  if (ai) {
    const [s, e] = { gs: [0.35, 1.85], ls: [0.3, 1.95], db: [0.18, 0.82] }[type];
    ai.children.forEach((m, i) => {
      const c = m.clone(); // 双刀要建两把，几何体共享即可
      c.material = i === 0 ? mats.bladeAI : mats.hiltAI;
      g.add(c);
    });
    return { group: g, start: s, end: e };
  }
  const add = (geo, mat, y = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.y = y;
    m.castShadow = true;
    g.add(m);
    return m;
  };
  let start = 0.3;
  let end = 1.8;
  if (type === 'gs') {
    add(new THREE.CylinderGeometry(0.036, 0.04, 0.62, 8), mats.leather, -0.05);
    add(new THREE.SphereGeometry(0.06, 8, 6), mats.bone, -0.38);
    add(new THREE.BoxGeometry(0.12, 0.09, 0.52), mats.bone, 0.28);
    add(bladeGeo(1.55, 0.3, 0.4, 0.035, 0.3), mats.blade, 0.32);
    add(new THREE.BoxGeometry(0.05, 1.0, 0.1), mats.steelDark, 0.82).position.z = -0.14;
    start = 0.35;
    end = 1.85;
  } else if (type === 'ls') {
    add(new THREE.CylinderGeometry(0.03, 0.033, 0.5, 8), mats.cloth, -0.03);
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 8), mats.gold, -0.29);
    add(new THREE.CylinderGeometry(0.095, 0.095, 0.03, 12), mats.gold, 0.24);
    add(bladeGeo(1.72, 0.1, 0.085, 0.018, 0.12, 0.16), mats.blade, 0.26);
    start = 0.3;
    end = 1.95;
  } else {
    add(new THREE.CylinderGeometry(0.028, 0.03, 0.22, 8), mats.leather, 0.02);
    add(new THREE.BoxGeometry(0.07, 0.04, 0.16), mats.gold, 0.14);
    add(bladeGeo(0.66, 0.13, 0.11, 0.016, 0.3), mats.blade, 0.16);
    start = 0.18;
    end = 0.82;
  }
  return { group: g, start, end };
}

// 护甲分档外观：换装立刻能看出来（低模金属 + 皮革 + 布，高档带自发光符文）
const ARMOR_LOOKS = [
  { plate: '#4d545d', trim: '#2a2d33', leather: '#5b3f2b', cloth: '#8f2b25', bone: '#d9cba8', metal: 0.4, rough: 0.55, glow: 0 },
  { plate: '#4a6f57', trim: '#2c4534', leather: '#4a3a26', cloth: '#5f8a52', bone: '#cfe0c0', metal: 0.45, rough: 0.5, glow: 0.05 },
  { plate: '#7a5a3a', trim: '#493423', leather: '#5b4028', cloth: '#a8703c', bone: '#e0cfa8', metal: 0.5, rough: 0.45, glow: 0.1 },
  { plate: '#8a3a2a', trim: '#4a1f18', leather: '#5a2a20', cloth: '#c25a2c', bone: '#f0dcae', metal: 0.6, rough: 0.35, glow: 0.3 },
  { plate: '#2c2a33', trim: '#15141a', leather: '#26242c', cloth: '#5a3a6a', bone: '#e8e2d2', metal: 0.75, rough: 0.25, glow: 0.6 },
];

// 武器分档外观：刃色 + 辉光强度
const WEAPON_LOOKS = [
  { blade: '#c9d2da', glow: 0 },
  { blade: '#d8d2b8', glow: 0.05 },
  { blade: '#bcd4c0', glow: 0.12 },
  { blade: '#e0a060', glow: 0.35 },
  { blade: '#c8a0ff', glow: 0.6 },
];

export class HunterRig {
  constructor() {
    this.root = new THREE.Group();
    this.pose = specToPose({});
    this.target = specToPose({});
    const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, metalness: 0.1, flatShading: true, ...o });
    this.mats = {
      steel: std('#4d545d', { metalness: 0.4, roughness: 0.5 }),
      steelDark: std('#2a2d33', { metalness: 0.4, roughness: 0.55 }),
      leather: std('#5b3f2b', { roughness: 0.9 }),
      cloth: std('#8f2b25', { roughness: 0.95 }),
      bone: std('#d9cba8', { roughness: 0.6 }),
      skin: std('#d6a47a', { roughness: 0.8 }),
      gold: std('#c8a24a', { metalness: 0.5, roughness: 0.4 }),
      blade: std('#c9d2da', { metalness: 0.55, roughness: 0.28 }),
    };
    // 皮革 / 布料 / 金属的 AI 贴图（路线图阶段 3.3）；贴图是偏差图，颜色仍由上面的色值决定
    applyDetail(this.mats.leather, 'leather', { normal: 0.8, repeat: [2, 2] });
    applyDetail(this.mats.cloth, 'canvas', { normal: 0.6, repeat: [2, 2] });
    for (const m of [this.mats.steel, this.mats.steelDark, this.mats.blade, this.mats.gold]) {
      applyDetail(m, 'metal', { normal: 0.5, metal: true });
    }
    // AI 武器模型用的材质：模型自带平滑法线和顶点色，所以不用 flatShading
    this.mats.bladeAI = std('#c9d2da', { metalness: 0.55, roughness: 0.3, flatShading: false });
    this.mats.hiltAI = std('#ffffff', { metalness: 0.3, roughness: 0.62, flatShading: false, vertexColors: true });
    applyDetail(this.mats.bladeAI, 'metal', { normal: 0.5, metal: true });
    applyDetail(this.mats.hiltAI, 'metal', { normal: 0.4 });
    // 护甲用独立材质：换档位只动护甲，不影响武器本体
    this.armorMats = {
      plate: this.mats.steel.clone(),
      trim: this.mats.steelDark.clone(),
      leather: this.mats.leather.clone(),
      cloth: this.mats.cloth.clone(),
      bone: this.mats.bone.clone(),
    };
    this.look = { armor: 0, weapon: 0 };
    this.setArmorTier(0);
    this.setWeaponTier(0);
    this._body();
    this._limbs();
    this.weapon = null;
    this.weapon2 = null;
    this.weaponType = '';
    this.bladeStart = 0.3;
    this.bladeEnd = 1.8;
    this.setWeapon('gs');
    this._scarf();
    this._tmpA = new THREE.Vector3();
    this._tmpB = new THREE.Vector3();
  }

  _body() {
    const M = this.mats;
    const A = this.armorMats;
    const mk = (parent, x = 0, y = 0, z = 0) => {
      const o = new THREE.Object3D();
      o.position.set(x, y, z);
      parent.add(o);
      return o;
    };
    const part = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    this.hips = mk(this.root, 0, 0.93, 0);
    this.spine = mk(this.hips, 0, SPINE_Y, 0);
    this.chest = mk(this.spine, 0, CHEST_Y, 0);
    this.neck = mk(this.chest, 0, NECK_Y, 0);
    this.head = mk(this.neck, 0, HEAD_Y, 0);

    // 骨盆与裙甲
    part(this.hips, new THREE.BoxGeometry(0.34, 0.2, 0.22), A.leather, 0, 0, 0);
    part(this.hips, new THREE.BoxGeometry(0.37, 0.06, 0.25), A.trim, 0, 0.09, 0);
    part(this.hips, new THREE.BoxGeometry(0.05, 0.24, 0.2), A.plate, 0.2, -0.1, 0.01, 0, 0, 0.12);
    part(this.hips, new THREE.BoxGeometry(0.05, 0.24, 0.2), A.plate, -0.2, -0.1, 0.01, 0, 0, -0.12);
    part(this.hips, new THREE.BoxGeometry(0.2, 0.3, 0.03), A.cloth, 0, -0.16, -0.12, 0.12, 0, 0);
    part(this.hips, new THREE.BoxGeometry(0.14, 0.22, 0.03), A.cloth, 0, -0.13, 0.12, -0.1, 0, 0);
    // 腰腹
    part(this.spine, new THREE.BoxGeometry(0.3, 0.24, 0.19), A.leather, 0, 0.1, 0);
    // 胸甲
    part(this.chest, new THREE.BoxGeometry(0.42, 0.32, 0.26), A.plate, 0, 0.13, 0);
    part(this.chest, new THREE.BoxGeometry(0.3, 0.2, 0.06), A.bone, 0, 0.15, 0.13);
    part(this.chest, new THREE.BoxGeometry(0.3, 0.26, 0.05), A.trim, 0, 0.14, -0.14);
    part(this.chest, new THREE.SphereGeometry(0.14, 8, 6), A.plate, 0.25, 0.22, 0).scale.set(1.05, 0.85, 1.1);
    part(this.chest, new THREE.SphereGeometry(0.14, 8, 6), A.plate, -0.25, 0.22, 0).scale.set(1.05, 0.85, 1.1);
    part(this.chest, new THREE.ConeGeometry(0.05, 0.2, 6), A.bone, 0.33, 0.33, 0, 0, 0, -0.7);
    part(this.chest, new THREE.ConeGeometry(0.05, 0.2, 6), A.bone, -0.33, 0.33, 0, 0, 0, 0.7);
    // 颈与头盔
    part(this.neck, new THREE.CylinderGeometry(0.06, 0.07, 0.12, 8), M.skin, 0, 0.03, 0);
    part(this.head, new THREE.SphereGeometry(0.135, 10, 8), A.plate, 0, 0.06, 0);
    part(this.head, new THREE.BoxGeometry(0.2, 0.07, 0.1), A.trim, 0, 0.05, 0.1);
    part(this.head, new THREE.ConeGeometry(0.05, 0.26, 6), A.bone, 0, 0.2, -0.06, -0.7, 0, 0);
    part(this.head, new THREE.BoxGeometry(0.03, 0.12, 0.16), A.cloth, 0.13, 0.0, -0.02);
    part(this.head, new THREE.BoxGeometry(0.03, 0.12, 0.16), A.cloth, -0.13, 0.0, -0.02);
  }

  _limbs() {
    const M = this.mats;
    const A = this.armorMats;
    const makeArm = (side) => {
      const upper = limbSeg(0.062, ARM1, A.leather);
      const lower = limbSeg(0.056, ARM2, A.leather);
      const bracer = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.17, 8), A.plate);
      bracer.castShadow = true;
      lower.add(bracer);
      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.1, 0.1), A.trim);
      hand.castShadow = true;
      this.root.add(upper, lower, hand);
      return { upper, lower, end: hand, side, A: new THREE.Vector3(), B: new THREE.Vector3(), C: new THREE.Vector3() };
    };
    const makeLeg = (side) => {
      const upper = limbSeg(0.088, LEG1, A.leather);
      const lower = limbSeg(0.072, LEG2, A.leather);
      const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.075, 0.25, 8), A.plate);
      greave.castShadow = true;
      lower.add(greave);
      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), A.plate);
      knee.castShadow = true;
      upper.add(knee);
      knee.position.y = -LEG1 * 0.5;
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.09, 0.28), A.trim);
      foot.castShadow = true;
      this.root.add(upper, lower, foot);
      return { upper, lower, end: foot, side, A: new THREE.Vector3(), B: new THREE.Vector3(), C: new THREE.Vector3() };
    };
    this.armL = makeArm(1);
    this.armR = makeArm(-1);
    this.legL = makeLeg(1);
    this.legR = makeLeg(-1);
  }

  _scarf() {
    const N = 9;
    this.scarfN = N;
    this.scarfPts = [];
    this.scarfPrev = [];
    for (let i = 0; i < N; i++) {
      this.scarfPts.push(new THREE.Vector3());
      this.scarfPrev.push(new THREE.Vector3());
    }
    const geo = new THREE.BufferGeometry();
    this.scarfPos = new Float32Array(N * 2 * 3);
    geo.setAttribute('position', new THREE.BufferAttribute(this.scarfPos, 3));
    const idx = [];
    for (let i = 0; i < N - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);
    const mat = new THREE.MeshLambertMaterial({ color: '#b02c26', side: THREE.DoubleSide });
    this.scarfMesh = new THREE.Mesh(geo, mat);
    this.scarfMesh.frustumCulled = false;
    this.scarfMesh.castShadow = true;
    this.scarfInit = false;
  }

  setWeapon(type) {
    if (this.weaponType === type) return;
    this.weaponType = type;
    if (this.weapon) this.root.remove(this.weapon.group);
    if (this.weapon2) this.root.remove(this.weapon2.group);
    this.weapon2 = null;
    if (this._gem) {
      this._gem.parent && this._gem.parent.remove(this._gem);
      this._gem.geometry.dispose();
      this._gem.material.dispose();
      this._gem = null;
    }
    const w = buildWeapon(type, this.mats);
    this.weapon = w;
    this.root.add(w.group);
    this.bladeStart = w.start;
    this.bladeEnd = w.end;
    if (type === 'db') {
      const w2 = buildWeapon(type, this.mats);
      this.weapon2 = w2;
      this.root.add(w2.group);
    }
    this.setWeaponTier(this.look.weapon);
  }

  /** 护甲换档：配色 / 金属度 / 粗糙度，高档带自发光 */
  setArmorTier(idx) {
    idx = clamp(idx | 0, 0, ARMOR_LOOKS.length - 1);
    this.look.armor = idx;
    const L = ARMOR_LOOKS[idx];
    const set = (mat, color, metal, rough, glow) => {
      mat.color.set(color);
      mat.metalness = metal;
      mat.roughness = rough;
      mat.emissive.set(color);
      mat.emissiveIntensity = glow;
    };
    set(this.armorMats.plate, L.plate, L.metal, L.rough, L.glow);
    set(this.armorMats.trim, L.trim, L.metal * 0.8, L.rough + 0.12, L.glow * 0.6);
    set(this.armorMats.leather, L.leather, 0.05, 0.9, 0);
    set(this.armorMats.cloth, L.cloth, 0.02, 0.95, 0);
    set(this.armorMats.bone, L.bone, 0.05, 0.6, L.glow * 0.5);
  }

  /** 武器换档：刃色 + 辉光，高档在护手处镶一颗发光的宝石 */
  setWeaponTier(idx) {
    idx = clamp(idx | 0, 0, WEAPON_LOOKS.length - 1);
    this.look.weapon = idx;
    const L = WEAPON_LOOKS[idx];
    for (const m of [this.mats.bladeAI, this.mats.blade]) {
      m.color.set(L.blade);
      m.emissive.set(L.blade);
      m.emissiveIntensity = L.glow;
    }
    if (!this.weapon) return;
    if (this._gem) {
      this._gem.parent && this._gem.parent.remove(this._gem);
      this._gem.geometry.dispose();
      this._gem.material.dispose();
      this._gem = null;
    }
    if (L.glow > 0.05) {
      const g = new THREE.OctahedronGeometry(0.05, 0);
      const mat = new THREE.MeshStandardMaterial({
        color: L.blade,
        emissive: L.blade,
        emissiveIntensity: 1.4 + L.glow * 2,
        roughness: 0.2,
        metalness: 0.6,
        flatShading: true,
      });
      this._gem = new THREE.Mesh(g, mat);
      this._gem.position.set(0, this.bladeStart * 0.62, 0.04);
      this.weapon.group.add(this._gem);
    }
  }

  /** 武器刃部线段的世界坐标 */
  bladeSegment(outA, outB, second = false) {
    const w = second ? this.weapon2 : this.weapon;
    w.group.updateWorldMatrix(true, false);
    outA.set(0, this.bladeStart, 0).applyMatrix4(w.group.matrixWorld);
    outB.set(0, this.bladeEnd, 0).applyMatrix4(w.group.matrixWorld);
  }

  /** 让当前姿态向目标姿态靠拢并应用到模型 */
  update(dt, stiffness, groundY) {
    const k = 1 - Math.exp(-stiffness * dt);
    const p = this.pose;
    const t = this.target;
    for (let i = 0; i < P.SIZE; i++) p[i] += (t[i] - p[i]) * k;
    this._dt = dt;
    this.apply(groundY);
  }

  apply(groundY) {
    const p = this.pose;
    this.hips.position.set(p[0], p[1], p[2]);
    this.hips.rotation.set(p[3], p[4], p[5]);
    this.spine.rotation.set(p[6], p[7], p[8]);
    this.chest.rotation.set(p[9], p[10], p[11]);
    this.neck.rotation.set(p[12], p[13], p[14]);
    this.head.rotation.set(p[15], p[16], p[17]);

    _mHips.compose(this.hips.position, this.hips.quaternion, _one);
    _m.compose(_a.set(0, SPINE_Y, 0), this.spine.quaternion, _one);
    _mSpine.multiplyMatrices(_mHips, _m);
    _m.compose(_a.set(0, CHEST_Y, 0), this.chest.quaternion, _one);
    _mChest.multiplyMatrices(_mSpine, _m);

    const hol = p[P.HOLSTER];
    const dual = !!this.weapon2;

    // ---- 腿 ----
    for (const leg of [this.legL, this.legR]) {
      const o = leg === this.legL ? P.FOOT_L : P.FOOT_R;
      leg.A.set(leg.side * HIPJ_X, HIPJ_Y, 0).applyMatrix4(_mHips);
      leg.C.set(p[o], p[o + 1], p[o + 2]);
      _pole.set(leg.side * 0.22, 0.15, 1).applyQuaternion(this.hips.quaternion);
      solveIK(leg.A, leg.C, LEG1, LEG2, _pole, leg.B, _c);
      leg.C.copy(_c);
      orientSeg(leg.upper, leg.A, leg.B);
      orientSeg(leg.lower, leg.B, leg.C);
      leg.end.position.set(leg.C.x, leg.C.y - 0.045, leg.C.z + 0.06);
      leg.end.rotation.set(p[o + 3], 0, 0);
    }

    // ---- 武器位姿 ----
    const placeWeapon = (w, pOff, dOff, eOff, holsterPos, holsterDir, hand) => {
      // 握持姿态（模型坐标）
      _a.set(p[pOff], p[pOff + 1], p[pOff + 2]);
      _y.set(p[dOff], p[dOff + 1], p[dOff + 2]).normalize();
      _z.set(p[eOff], p[eOff + 1], p[eOff + 2]);
      if (hol > 0.001) {
        _a.lerp(holsterPos, hol);
        _y.lerp(holsterDir, hol).normalize();
      }
      // 右手始终握住武器：把武器位置约束到 IK 实际能到的地方
      if (hand && hol < 0.999) {
        _pole.set(hand.side * 0.55, -0.7, -0.45).applyQuaternion(this.chest.quaternion);
        solveIK(hand.A, _a, ARM1, ARM2, _pole, hand.B, _c);
        _a.lerp(_c, 1 - hol);
      }
      _z.addScaledVector(_y, -_z.dot(_y));
      if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1).addScaledVector(_y, -_y.z);
      _z.normalize();
      _x.crossVectors(_y, _z);
      _m.makeBasis(_x, _y, _z);
      w.group.quaternion.setFromRotationMatrix(_m);
      w.group.position.copy(_a);
      return _a;
    };

    // 右臂
    this.armR.A.set(-SHOULDER_X, SHOULDER_Y, 0).applyMatrix4(_mChest);
    this.armL.A.set(SHOULDER_X, SHOULDER_Y, 0).applyMatrix4(_mChest);
    _pole.set(-0.55, -0.7, -0.45).applyQuaternion(this.chest.quaternion);

    // 收纳位置（背在身后 / 双刀挂在腰后）
    const hq = this.chest.quaternion;
    if (dual) {
      _b.set(-0.16, 0.06, -0.2).applyMatrix4(_mHips);
      _c.set(0.16, 0.06, -0.2).applyMatrix4(_mHips);
      const hd1 = _d.set(-0.1, -0.55, -0.83).applyQuaternion(this.hips.quaternion).clone();
      const hd2 = _d.set(0.1, -0.55, -0.83).applyQuaternion(this.hips.quaternion).clone();
      const g1 = placeWeapon(this.weapon, P.WPN_P, P.WPN_DIR, P.WPN_EDGE, _b.clone(), hd1, this.armR);
      const g2 = placeWeapon(this.weapon2, P.WPN2_P, P.WPN2_DIR, P.WPN2_EDGE, _c.clone(), hd2, this.armL);
      // 收纳时双手离开武器，回到身体两侧
      this.armR.C.copy(g1).lerp(_b.set(p[P.HAND_R], p[P.HAND_R + 1], p[P.HAND_R + 2]), hol);
      this.armL.C.copy(g2).lerp(_b.set(p[P.HAND_L], p[P.HAND_L + 1], p[P.HAND_L + 2]), hol);
    } else {
      const hp = new THREE.Vector3(0.02, 0.16, -0.2).applyMatrix4(_mChest);
      const hd = new THREE.Vector3(0.42, -0.86, -0.12).applyQuaternion(hq).normalize();
      const g1 = placeWeapon(this.weapon, P.WPN_P, P.WPN_DIR, P.WPN_EDGE, hp, hd, this.armR);
      this.armR.C.copy(g1).lerp(_b.set(p[P.HAND_R], p[P.HAND_R + 1], p[P.HAND_R + 2]), hol);
      // 左手：握柄尾端 或 自由
      _b.set(p[P.HAND_L], p[P.HAND_L + 1], p[P.HAND_L + 2]);
      const grip = p[P.GRIP] * (1 - hol);
      if (grip > 0.001) {
        _c.copy(g1).addScaledVector(_y, -0.24);
        _b.lerp(_c, grip);
      }
      this.armL.C.copy(_b);
    }

    // 手臂 IK
    for (const arm of [this.armR, this.armL]) {
      _pole.set(arm.side * 0.55, -0.7, -0.45).applyQuaternion(this.chest.quaternion);
      solveIK(arm.A, arm.C, ARM1, ARM2, _pole, arm.B, _c);
      arm.C.copy(_c);
      orientSeg(arm.upper, arm.A, arm.B);
      orientSeg(arm.lower, arm.B, arm.C);
      arm.end.position.copy(arm.C);
      arm.end.quaternion.copy(arm.lower.quaternion);
    }

    this._updateScarf(this._dt || 0.016, groundY);
  }

  _updateScarf(dt, groundY) {
    const N = this.scarfN;
    const pts = this.scarfPts;
    const prev = this.scarfPrev;
    // 锚点：后颈
    _a.set(0.03, 0.28, -0.14).applyMatrix4(_mChest);
    this.root.updateMatrixWorld(true);
    _a.applyMatrix4(this.root.matrixWorld);
    if (!this.scarfInit || pts[0].distanceToSquared(_a) > 9) {
      for (let i = 0; i < N; i++) {
        pts[i].set(_a.x, _a.y - i * 0.1, _a.z);
        prev[i].copy(pts[i]);
      }
      this.scarfInit = true;
    }
    const seg = 0.115;
    const h = Math.min(dt, 0.033);
    pts[0].copy(_a);
    prev[0].copy(_a);
    // 身体中心（世界坐标），用于防止围巾穿进躯干
    _b.set(0, 0.1, 0).applyMatrix4(_mHips).applyMatrix4(this.root.matrixWorld);
    for (let i = 1; i < N; i++) {
      const p = pts[i];
      const q = prev[i];
      const vx = (p.x - q.x) * 0.94;
      const vy = (p.y - q.y) * 0.94;
      const vz = (p.z - q.z) * 0.94;
      q.copy(p);
      p.x += vx + Math.sin(performance.now() * 0.004 + i) * 0.0008;
      p.y += vy - 7.5 * h * h;
      p.z += vz;
    }
    for (let it = 0; it < 3; it++) {
      for (let i = 1; i < N; i++) {
        const p = pts[i];
        const o = pts[i - 1];
        _c.subVectors(p, o);
        const d = _c.length() || 1e-4;
        p.copy(o).addScaledVector(_c, seg / d);
        // 躯干近似为竖直胶囊
        const dx = p.x - _b.x;
        const dz = p.z - _b.z;
        const dh = Math.hypot(dx, dz);
        const dy = p.y - _b.y;
        if (dh < 0.3 && dy > -0.5 && dy < 0.75) {
          const k = 0.3 / (dh || 1e-4);
          p.x = _b.x + dx * k;
          p.z = _b.z + dz * k;
        }
        if (groundY !== undefined && p.y < groundY + 0.04) p.y = groundY + 0.04;
      }
    }
    // 丝带
    _d.set(1, 0, 0).transformDirection(this.root.matrixWorld);
    for (let i = 0; i < N; i++) {
      const w = 0.075 * (1 - (i / (N - 1)) * 0.55);
      const p = pts[i];
      const o = i * 6;
      this.scarfPos[o] = p.x - _d.x * w;
      this.scarfPos[o + 1] = p.y - _d.y * w;
      this.scarfPos[o + 2] = p.z - _d.z * w;
      this.scarfPos[o + 3] = p.x + _d.x * w;
      this.scarfPos[o + 4] = p.y + _d.y * w;
      this.scarfPos[o + 5] = p.z + _d.z * w;
    }
    this.scarfMesh.geometry.attributes.position.needsUpdate = true;
    this.scarfMesh.geometry.computeVertexNormals();
  }
}
