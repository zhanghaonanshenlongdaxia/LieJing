// 猎人骨架：身体用 FK，四肢用两段 IK（双手始终握在武器上），姿态用“姿态向量”表示并做指数平滑
import * as THREE from 'three';
import { clamp } from '../core/utils.js';
import { applyDetail } from '../core/texAssets.js';
import { MODELS } from '../core/modelAssets.js';
import { PIECE_ORIENT } from '../data/pieceOrient.js';
import { PIECE_ORIENT_USER } from '../data/pieceOrientUser.js';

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

// 特效光点用的柔光圆点贴图（程序生成一次，全局共用）
let _moteTex = null;
function moteTex() {
  if (_moteTex) return _moteTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.55)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  _moteTex = new THREE.CanvasTexture(c);
  return _moteTex;
}

/** 一团缓缓上升的加色光点：spread 是横向散布范围，len 是上升行程 */
function makeMotes(n, spread, len, color, size) {
  const pos = new Float32Array(n * 3);
  const ph = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    pos[i * 3] = (Math.random() - 0.5) * spread;
    pos[i * 3 + 1] = Math.random() * len;
    pos[i * 3 + 2] = (Math.random() - 0.5) * spread;
    ph[i] = Math.random() * Math.PI * 2;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    map: moteTex(),
    color,
    size,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const p = new THREE.Points(geo, mat);
  p.frustumCulled = false;
  p.userData.len = len;
  p.userData.ph = ph;
  return p;
}

function buildWeapon(type, mats, gearId) {  const g = new THREE.Group();
  // AI 生成的武器模型：优先按"名称+品质"（gear_gs1…），其次按类型的老模型（weapon_gs），
  // 最后才退回程序化几何体。预处理时已经把剑尖/护手对到 bladeEnd/bladeStart，
  // 所以判定线段和程序化版本完全一致，握持点也还在 y≈0
  const ai = (gearId && MODELS['gear_' + gearId]) || MODELS['weapon_' + type];
  const perGear = !!(gearId && MODELS['gear_' + gearId]);
  const used = [];
  if (ai) {
    const [s, e] = { gs: [0.35, 1.85], ls: [0.3, 1.95], db: [0.18, 0.82] }[type];
    ai.children.forEach((m, i) => {
      const c = m.clone(); // 双刀要建两把，几何体共享即可
      c.material = makeAIMaterial(m.material, i === 0 ? 'blade' : 'hilt', mats, perGear, m.geometry);
      used.push(c.material);
      g.add(c);
    });
    return { group: g, start: s, end: e, mats: used };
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
  // 程序化版本：握柄用皮革 / 布，护手、柄头、剑脊用 mats.guard（1 档是骨质，2 档起是各档的金属色）
  if (type === 'gs') {
    add(new THREE.CylinderGeometry(0.036, 0.04, 0.62, 8), mats.leather, -0.05);
    add(new THREE.SphereGeometry(0.06, 8, 6), mats.guard, -0.38);
    add(new THREE.BoxGeometry(0.12, 0.09, 0.52), mats.guard, 0.28);
    add(bladeGeo(1.55, 0.3, 0.4, 0.035, 0.3), mats.blade, 0.32);
    add(new THREE.BoxGeometry(0.05, 1.0, 0.1), mats.guard, 0.82).position.z = -0.14;
    start = 0.35;
    end = 1.85;
  } else if (type === 'ls') {
    add(new THREE.CylinderGeometry(0.03, 0.033, 0.5, 8), mats.cloth, -0.03);
    add(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 8), mats.guard, -0.29);
    add(new THREE.CylinderGeometry(0.095, 0.095, 0.03, 12), mats.guard, 0.24);
    add(bladeGeo(1.72, 0.1, 0.085, 0.018, 0.12, 0.16), mats.blade, 0.26);
    start = 0.3;
    end = 1.95;
  } else {
    add(new THREE.CylinderGeometry(0.028, 0.03, 0.22, 8), mats.leather, 0.02);
    add(new THREE.BoxGeometry(0.07, 0.04, 0.16), mats.guard, 0.14);
    add(bladeGeo(0.66, 0.13, 0.11, 0.016, 0.3), mats.blade, 0.16);
    start = 0.18;
    end = 0.82;
  }
  return { group: g, start, end, mats: [] };
}

/**
 * AI 模型用的材质，三种情况：
 *  - 带贴图（TRELLIS / Pixal3D 烘焙）：沿用贴图
 *  - 带顶点色（AI 直接上色的）：保留顶点色
 *  - 什么都没有：刃用 bladeAI、柄用 hiltAI
 * perGear 表示这是"按名称+品质"生成的专属模型，档位只加辉光和金属度，不再改它的颜色
 */
function makeAIMaterial(src, role, mats, perGear = false, geo = null) {
  const tex = !!(src && src.map);
  const vcol = !tex && !!(src && src.vertexColors);
  const m = tex ? src.clone() : (role === 'blade' && !vcol ? mats.bladeAI : mats.hiltAI).clone();
  m.userData.role = role;
  m.userData.tex = tex;
  m.userData.vcol = vcol;
  m.userData.flat = !tex && !vcol; // 既没贴图也没顶点色：整把按档位配色
  m.userData.perGear = perGear;
  if (tex) m.flatShading = false;
  if (!tex) m.vertexColors = vcol; // 以源模型为准：几何体没有颜色属性时不能开 vertexColors
  if (vcol) {
    m.color.set('#ffffff');
    m.needsUpdate = true;
  }
  // 没有 UV 的模型不能套细节贴图：采样会落在贴图的一个像素上，把颜色拉暗
  if (!tex && geo && !geo.attributes.uv) {
    for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap']) m[k] = null;
    m.color.set('#ffffff');
    m.needsUpdate = true;
  }
  // AI 重建的网格朝向不一定全对，双面渲染兜底（这些模型面数很少，开销可忽略）
  if (!tex) m.side = THREE.DoubleSide;
  return m;
}

// 贴图是"偏差图"（均值 0.5），applyDetail 会把材质颜色乘 2 来抵消；
// 换色时必须重新乘回去，否则带贴图的材质会比调色板暗一半
function setColor(mat, hex) {
  mat.color.set(hex);
  if (mat.map && !mat.userData.tex) mat.color.multiplyScalar(2);
}

// 护甲分档外观：换装立刻能看出来（低模 + 皮革 + 布，高档带自发光）
// 1 档是初始装备：骨片 + 皮革，一片金属都没有
const ARMOR_LOOKS = [
  { plate: '#e4d9bc', trim: '#5a4230', leather: '#5b3f2b', cloth: '#8f2b25', bone: '#f0e7cf', metal: 0, rough: 0.72, glow: 0, fx: '#fff0d0' },
  { plate: '#4a6f57', trim: '#2c4534', leather: '#4a3a26', cloth: '#5f8a52', bone: '#cfe0c0', metal: 0.45, rough: 0.5, glow: 0.05, fx: '#b8f0a8' },
  { plate: '#7a5a3a', trim: '#493423', leather: '#5b4028', cloth: '#a8703c', bone: '#e0cfa8', metal: 0.5, rough: 0.45, glow: 0.1, fx: '#ffe0a0' },
  { plate: '#8a3a2a', trim: '#4a1f18', leather: '#5a2a20', cloth: '#c25a2c', bone: '#f0dcae', metal: 0.6, rough: 0.35, glow: 0.3, fx: '#ff8a3a' },
  { plate: '#2c2a33', trim: '#15141a', leather: '#26242c', cloth: '#5a3a6a', bone: '#e8e2d2', metal: 0.75, rough: 0.25, glow: 0.6, fx: '#b070ff' },
];

// 武器分档外观：刃色 + 辉光 + 护手色 + 特效色。1 档是初始装备：整把都是骨头，没有一片铁
const WEAPON_LOOKS = [
  { blade: '#ebe1c6', guard: '#e2d6b8', glow: 0, metal: 0, rough: 0.74, fx: '#fff0d0' },
  { blade: '#d8d2b8', guard: '#4a6f57', glow: 0.05, metal: 0.4, rough: 0.5, fx: '#b8f0a8' },
  { blade: '#bcd4c0', guard: '#7a5a3a', glow: 0.12, metal: 0.5, rough: 0.45, fx: '#ffe0a0' },
  { blade: '#e0a060', guard: '#8a3a2a', glow: 0.35, metal: 0.6, rough: 0.35, fx: '#ff8a3a' },
  { blade: '#c8a0ff', guard: '#2c2a33', glow: 0.6, metal: 0.75, rough: 0.25, fx: '#b070ff' },
];

// 武器上的闪光统一关掉：刃部自发光、护手那颗发光宝石、沿刃上升的光点、武器点光源、呼吸辉光都不做。
// 护甲的特效不动。想恢复把这里改成 true。
const WEAPON_GLOW = false;
// 护甲身上的光尘（3 档起绕身上升的光点）也关掉；护甲的呼吸辉光保留。想恢复改成 true。
const ARMOR_DUST = false;

// 品质特效档位：按"名称和品质"逐档加强（1 档骨制没有任何特效）
export const GEAR_FX = [
  { aura: 0, body: 0, light: 0, pulse: 0 },
  { aura: 0, body: 0, light: 0, pulse: 0 },
  { aura: 8, body: 0, light: 0, pulse: 0 },
  { aura: 14, body: 6, light: 0, pulse: 0.15 },
  { aura: 22, body: 12, light: 0, pulse: 0.3 },
  { aura: 32, body: 20, light: 1, pulse: 0.45 },
];

// AI 护甲部件（头盔 / 胸甲 / 肩甲 / 腰甲）：AI 重建出来的是薄壳、有洞，
// 所以不隐藏程序化部件，而是把 AI 件放大一点罩在外面 —— 程序化件打底，AI 件负责细节和配色
const PIECE_FIT = {
  helm: { node: 'head', pos: [0, 0.05, 0], w: 0.33, push: 0.012 },
  chest: { node: 'chest', pos: [0, 0.09, 0], w: 0.50, push: 0.016 },
  shoulder: { node: 'chest', pos: [0.285, 0.25, 0], w: 0.31, push: 0.01, mirror: true },
  waist: { node: 'hips', pos: [0, -0.07, 0], w: 0.45, push: 0.014 },
};

// 有 AI 盔甲部件时：把被它罩住的程序化件（部件组 + 身体本体）收进 AI 部件的包围盒里，
// 免得方块边角从 AI 盔甲的薄壳里穿出来；没有 AI 部件的档位恢复原样。
// 用"按包围盒自适应"而不是固定比例：各档 AI 件形状差很多（有的胸甲其实是头盔改的），固定比例收不干净。
const FIT_MARGIN = 0.92;
const FIT_MIN = 0.7; // 再小就会把打底件压成一条、把里面的身体露出来，宁可留一点穿模
// 哪些部件在有 AI 件时把程序化部件组隐藏：目前不用（隐藏后 AI 壳的破洞里只剩肉色身体）
const HIDE_GROUP = {};
// 胸甲固定缩到这个比例：AI 胸甲有的整片罩住躯干、有的正面破了个大洞，
// 按包围盒自适应挡不住从开口露出来，隐藏又会让洞里空掉 —— 固定收小最稳
const GROUP_SHRINK = { chest: 0.7 };
// 腰甲的 AI 件多是环/腰带，本来就套在胯部外面：程序化腰带/裙甲保持在原位（不收拢），
// 只把胯部那块身体本体收进 AI 件的包围盒里，免得从环里鼓出来
const KEEP_GROUP = { waist: true };
const SKIN_UNDER = { helm: ['head'], chest: ['chest', 'belly'], shoulder: [], waist: ['hips'] };

function restoreProc(o) {
  if (!o || !o.userData._p0) return;
  o.position.copy(o.userData._p0);
  o.scale.setScalar(1);
}

function fitUnder(o, box, fixedK = 0) {
  if (!o) return;
  if (!o.userData._p0) o.userData._p0 = o.position.clone();
  restoreProc(o);
  const b = new THREE.Box3().setFromObject(o);
  if (b.isEmpty()) return;
  let k = fixedK;
  if (k <= 0) {
    const s = b.getSize(new THREE.Vector3());
    const t = box.getSize(new THREE.Vector3());
    k = Math.max(FIT_MIN, Math.min(1, t.x / Math.max(1e-4, s.x), t.y / Math.max(1e-4, s.y), t.z / Math.max(1e-4, s.z)) * FIT_MARGIN);
  }
  if (k >= 0.999) return;
  const c = b.getCenter(new THREE.Vector3());
  if (o.parent) o.parent.worldToLocal(c);
  o.scale.setScalar(k);
  // 以自身包围盒中心为轴缩小，位置跟着修正
  o.position.copy(o.userData._p0).multiplyScalar(k).addScaledVector(c, 1 - k);
}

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
      // 护手 / 柄头 / 剑脊：1 档是骨质（无贴图、无金属），2 档起按档位换金属色
      guard: std('#e2d6b8', { metalness: 0, roughness: 0.74 }),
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
    this.fxLevel = 2; // 特效档：0 关（低画质）/ 1 减半（中）/ 2 全开（高）
    this.fxT = 0;
    this._aiPieces = []; // 当前挂着的 AI 护甲部件
    this._body();
    this._limbs();
    this.setArmorTier(0);
    this.setWeaponTier(0);
    this.weapon = null;
    this.weapon2 = null;
    this.weaponType = '';
    this.weaponGear = '';
    this.bladeStart = 0.3;
    this.bladeEnd = 1.8;
    this.setWeapon('gs', 'gs1');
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

    // 护甲按部件分组：某档有 AI 生成的部件（gear_a1_helm…）时，整组程序化部件隐藏、换成 AI 的
    this.pieces = {};
    const piece = (name, node) => {
      const g = new THREE.Group();
      node.add(g);
      this.pieces[name] = g;
      return g;
    };
    const waist = piece('waist', this.hips);
    const chest = piece('chest', this.chest);
    const shoulder = piece('shoulder', this.chest);
    const helm = piece('helm', this.head);

    // 身体本体（始终可见，AI 部件盖在上面）。留好句柄：有 AI 盔甲时要把它们缩小，免得从盔甲里穿出来
    this._skin = {
      hips: part(this.hips, new THREE.BoxGeometry(0.32, 0.2, 0.2), M.skin, 0, 0, 0),
      chest: part(this.chest, new THREE.BoxGeometry(0.36, 0.3, 0.2), M.skin, 0, 0.13, 0),
      head: part(this.head, new THREE.SphereGeometry(0.115, 10, 8), M.skin, 0, 0.06, 0),
      belly: null, // 下面"腰腹"那一块
    };
    // 骨盆与裙甲
    part(waist, new THREE.BoxGeometry(0.34, 0.2, 0.22), A.leather, 0, 0, 0);
    part(waist, new THREE.BoxGeometry(0.37, 0.06, 0.25), A.trim, 0, 0.09, 0);
    part(waist, new THREE.BoxGeometry(0.05, 0.24, 0.2), A.plate, 0.2, -0.1, 0.01, 0, 0, 0.12);
    part(waist, new THREE.BoxGeometry(0.05, 0.24, 0.2), A.plate, -0.2, -0.1, 0.01, 0, 0, -0.12);
    part(waist, new THREE.BoxGeometry(0.2, 0.3, 0.03), A.cloth, 0, -0.16, -0.12, 0.12, 0, 0);
    part(waist, new THREE.BoxGeometry(0.14, 0.22, 0.03), A.cloth, 0, -0.13, 0.12, -0.1, 0, 0);
    // 腰腹
    this._skin.belly = part(this.spine, new THREE.BoxGeometry(0.3, 0.24, 0.19), A.leather, 0, 0.1, 0);
    // 胸甲
    part(chest, new THREE.BoxGeometry(0.42, 0.32, 0.26), A.plate, 0, 0.13, 0);
    part(chest, new THREE.BoxGeometry(0.3, 0.2, 0.06), A.bone, 0, 0.15, 0.13);
    part(chest, new THREE.BoxGeometry(0.3, 0.26, 0.05), A.trim, 0, 0.14, -0.14);
    // 肩甲
    part(shoulder, new THREE.SphereGeometry(0.14, 8, 6), A.plate, 0.25, 0.22, 0).scale.set(1.05, 0.85, 1.1);
    part(shoulder, new THREE.SphereGeometry(0.14, 8, 6), A.plate, -0.25, 0.22, 0).scale.set(1.05, 0.85, 1.1);
    part(shoulder, new THREE.ConeGeometry(0.05, 0.2, 6), A.bone, 0.33, 0.33, 0, 0, 0, -0.7);
    part(shoulder, new THREE.ConeGeometry(0.05, 0.2, 6), A.bone, -0.33, 0.33, 0, 0, 0, 0.7);
    // 颈与头盔
    part(this.neck, new THREE.CylinderGeometry(0.06, 0.07, 0.12, 8), M.skin, 0, 0.03, 0);
    part(helm, new THREE.SphereGeometry(0.135, 10, 8), A.plate, 0, 0.06, 0);
    part(helm, new THREE.BoxGeometry(0.2, 0.07, 0.1), A.trim, 0, 0.05, 0.1);
    part(helm, new THREE.ConeGeometry(0.05, 0.26, 6), A.bone, 0, 0.2, -0.06, -0.7, 0, 0);
    part(helm, new THREE.BoxGeometry(0.03, 0.12, 0.16), A.cloth, 0.13, 0.0, -0.02);
    part(helm, new THREE.BoxGeometry(0.03, 0.12, 0.16), A.cloth, -0.13, 0.0, -0.02);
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

  /** 换武器类型；gearId 是"名称+品质"（gs1…），决定用哪个 AI 模型 */
  setWeapon(type, gearId = '', refresh = false) {
    if (!refresh && this.weaponType === type && this.weaponGear === gearId) return;
    this.weaponType = type;
    this.weaponGear = gearId;
    this.spiritTint = null; // 换武器就丢掉太刀的气刃染色
    this._dropWeapon(this.weapon);
    this._dropWeapon(this.weapon2);
    this.weapon2 = null;
    this._clearWeaponFx();
    const w = buildWeapon(type, this.mats, gearId);
    this.weapon = w;
    this.root.add(w.group);
    this.bladeStart = w.start;
    this.bladeEnd = w.end;
    if (type === 'db') {
      const w2 = buildWeapon(type, this.mats, gearId);
      this.weapon2 = w2;
      this.root.add(w2.group);
    }
    this.setWeaponTier(this.look.weapon);
  }

  _dropWeapon(w) {
    if (!w) return;
    this.root.remove(w.group);
    for (const m of w.mats) m.dispose(); // 几何体是 AI 资产共享的，不动
  }

  _clearWeaponFx() {
    for (const o of this._wfx || []) {
      if (o.parent) o.parent.remove(o);
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    }
    this._wfx = [];
    this._gem = null;
  }

  /** 护甲换档：配色 / 金属度 / 粗糙度，高档带自发光；并挂上这一档的 AI 部件与特效 */
  setArmorTier(idx) {
    idx = clamp(idx | 0, 0, ARMOR_LOOKS.length - 1);
    this.look.armor = idx;
    const L = ARMOR_LOOKS[idx];
    const set = (mat, color, metal, rough, glow) => {
      setColor(mat, color);
      mat.metalness = metal;
      mat.roughness = rough;
      mat.emissive.set(color);
      mat.emissiveIntensity = glow;
      mat.userData.glowBase = glow;
    };
    set(this.armorMats.plate, L.plate, L.metal, L.rough, L.glow);
    set(this.armorMats.trim, L.trim, L.metal * 0.8, L.rough + 0.12, L.glow * 0.6);
    set(this.armorMats.leather, L.leather, 0.05, 0.9, 0);
    set(this.armorMats.cloth, L.cloth, 0.02, 0.95, 0);
    set(this.armorMats.bone, L.bone, 0.05, 0.6, L.glow * 0.5);
    this._applyArmorPieces(idx);
    this._buildArmorFx(idx);
  }

  /** 按"名称+品质"挂 AI 护甲部件：gear_a1_helm / _chest / _shoulder / _waist，没有就退回程序化部件 */
  _applyArmorPieces(idx) {
    const oldMaterials = new Set();
    for (const o of this._aiPieces) {
      if (o.parent) o.parent.remove(o);
      o.traverse(c => { if (c.material) oldMaterials.add(c.material); });
    }
    for (const material of oldMaterials) material.dispose();
    this._aiPieces = [];
    if (!this.pieces) return;
    const L = ARMOR_LOOKS[idx];
    // 量包围盒时先把根节点转正：旋转会让 AABB 虚胖，比例就量不准了
    const rotY = this.root.rotation.y;
    this.root.rotation.y = 0;
    this.root.updateWorldMatrix(true, true);
    for (const [name, fit] of Object.entries(PIECE_FIT)) {
      const grp = this.pieces[name];
      const ai = MODELS['gear_a' + (idx + 1) + '_' + name];
      if (!ai) {
        grp.visible = true;
        restoreProc(grp);
        for (const k of SKIN_UNDER[name] || []) restoreProc(this._skin[k]);
        continue;
      }
      // 朝向修正：先把部件转到"该朝的方向"再量包围盒（头盔露面区朝前、肩甲凸面朝外、腰甲放平）
      const pid = 'a' + (idx + 1) + '_' + name;
      const orient = PIECE_ORIENT[pid];
      const rot = new THREE.Group();
      const q = new THREE.Quaternion();
      if (orient && orient.quat) q.fromArray(orient.quat);
      // 朝向微调台（dev/orient.html）保存的手动角度：先按自动朝向摆好，再绕人物坐标系转
      const tune = PIECE_ORIENT_USER[pid];
      if (tune && (tune.rx || tune.ry || tune.rz)) {
        const d = new THREE.Quaternion().setFromEuler(new THREE.Euler(
          THREE.MathUtils.degToRad(tune.rx || 0),
          THREE.MathUtils.degToRad(tune.ry || 0),
          THREE.MathUtils.degToRad(tune.rz || 0), 'XYZ'));
        q.premultiply(d);   // d * q：自动朝向先作用，手动微调后作用
      }
      rot.quaternion.copy(q);
      ai.children.forEach((m) => {
        const c = m.clone();
        c.material = makeAIMaterial(m.material, 'armor', this.mats, true, m.geometry);
        const mat = c.material;
        if (mat.userData.tex || mat.userData.vcol) {
          // AI 上过色的部件：保留它自己的颜色，档位只加辉光与质感
          mat.metalness = Math.min(L.metal, 0.35);
          mat.roughness = Math.max(L.rough, 0.5);
          mat.emissive.set(L.fx);
          mat.emissiveIntensity = L.glow * 0.35;
        } else {
          setColor(mat, L.plate);
          mat.metalness = L.metal;
          mat.roughness = L.rough;
          mat.emissive.set(L.plate);
          mat.emissiveIntensity = L.glow * 0.6;
        }
        mat.userData.glowBase = mat.emissiveIntensity;
        rot.add(c);
      });
      rot.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(rot);
      // 按水平方向最大的一边缩放（原来只看 X）：部件转正之后 X 可能正好是薄的那一面，
      // 那样会把盾牌之类的薄片放大好几倍
      const w = Math.max(1e-4, Math.max(box.max.x - box.min.x, box.max.z - box.min.z));
      // 微调台保存的整体缩放倍数（默认 1）
      const sMul = (tune && tune.s) ? tune.s : 1;
      const s = (fit.w / w) * sMul;
      const ctr = box.getCenter(new THREE.Vector3());
      const under = new THREE.Box3(); // 这一档 AI 部件实际占的范围
      const add = (sign) => {
        const outer = new THREE.Group();
        const inner = new THREE.Group();
        inner.scale.setScalar(s);
        inner.position.copy(ctr).multiplyScalar(-s);
        inner.add(rot.clone());
        outer.add(inner);
        // 微调台保存的位置偏移（米）：X 方向按左右对称处理，这样肩甲两侧一起往外/往里
        const ox = (tune && tune.px) ? tune.px : 0;
        const oy = (tune && tune.py) ? tune.py : 0;
        const oz = (tune && tune.pz) ? tune.pz : 0;
        outer.position.set((fit.pos[0] + ox) * sign, fit.pos[1] + oy, fit.pos[2] + fit.push + oz);
        // 另一侧用镜像（绕 X 翻），不再绕 Y 转 180°——那样会把前后也一起翻掉
        if (sign < 0) outer.scale.x = -1;
        this[fit.node].add(outer);
        this._aiPieces.push(outer);
        under.union(new THREE.Box3().setFromObject(outer));
      };
      add(1);
      if (fit.mirror) add(-1);
      // 有 AI 部件：程序化部件组和被罩住的身体本体都收进 AI 件的包围盒里，只做打底、不再和盔甲穿插
      if (!under.isEmpty()) {
        if (HIDE_GROUP[name]) {
          grp.visible = false;
          restoreProc(grp);
        } else if (KEEP_GROUP[name]) {
          grp.visible = true;
          restoreProc(grp);
        } else {
          grp.visible = true;
          fitUnder(grp, under, GROUP_SHRINK[name] || 0);
        }
        for (const k of SKIN_UNDER[name] || []) fitUnder(this._skin[k], under);
      }
    }
    this.root.rotation.y = rotY;
    this.root.updateWorldMatrix(true, true);
  }

  /** 护甲特效：3 档起身体周围有光点，5 档再加呼吸辉光（光尘按要求关掉，只留辉光） */
  _buildArmorFx(idx) {
    for (const o of this._bfx || []) {
      if (o.parent) o.parent.remove(o);
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    }
    this._bfx = [];
    const F = GEAR_FX[idx + 1];
    const n = (!ARMOR_DUST || this.fxLevel === 0) ? 0 : Math.round(F.body * (this.fxLevel === 1 ? 0.5 : 1));
    if (n > 0 && this.chest) {
      const p = makeMotes(n, 0.62, 0.75, ARMOR_LOOKS[idx].fx, 0.045);
      p.position.y = -0.3;
      this.chest.add(p);
      this._bfx.push(p);
    }
    this._armorPulse = F.pulse;
  }

  /**
   * 太刀开刃：把刃部染成气刃色（青 / 黄 / 赤）。
   * 传 null = 恢复武器档位原本的刃色。不会重建武器，所以宝石/光点不会闪一下。
   */
  setSpiritTint(color) {
    const L = WEAPON_LOOKS[this.look.weapon] || WEAPON_LOOKS[0];
    const glow = WEAPON_GLOW ? L.glow : 0;
    this.spiritTint = color || null;
    const on = !!color;
    for (const m of [this.mats.blade, this.mats.bladeAI]) {
      if (on) {
        setColor(m, color);
        m.emissive.set(color);
        m.emissiveIntensity = 0.55;
      } else {
        setColor(m, L.blade);
        m.metalness = L.metal;
        m.roughness = L.rough;
        m.emissive.set(L.blade);
        m.emissiveIntensity = glow;
      }
    }
    for (const w of [this.weapon, this.weapon2]) {
      if (!w) continue;
      for (const m of w.mats) {
        if (m.userData.role !== 'blade') continue;
        if (on) {
          setColor(m, color);
          m.emissive.set(color);
          m.emissiveIntensity = 0.55;
        } else if (m.userData.tex || (m.userData.vcol && m.userData.perGear)) {
          // AI 自己的模型：保持它本来的贴图 / 顶点色，只还原档位辉光
          m.emissive.set(L.fx);
          m.emissiveIntensity = glow * 0.22;
        } else {
          setColor(m, L.blade);
          m.emissive.set(L.blade);
          m.emissiveIntensity = glow;
          m.metalness = L.metal;
          m.roughness = L.rough;
        }
      }
    }
  }

  /** 武器换档：刃色 / 护手色 / 辉光，按档位加宝石、光点、点光源 */
  setWeaponTier(idx) {
    idx = clamp(idx | 0, 0, WEAPON_LOOKS.length - 1);
    this.look.weapon = idx;
    const L = WEAPON_LOOKS[idx];
    const glow = WEAPON_GLOW ? L.glow : 0; // 武器闪光关掉后，刃部自发光一律为 0
    for (const m of [this.mats.blade, this.mats.bladeAI]) {
      setColor(m, L.blade);
      m.metalness = L.metal;
      m.roughness = L.rough;
      m.emissive.set(L.blade);
      m.emissiveIntensity = glow;
      m.userData.glowBase = glow;
    }
    setColor(this.mats.guard, L.guard);
    this.mats.guard.metalness = L.metal;
    this.mats.guard.roughness = Math.min(1, L.rough + 0.1);
    // AI 模型自己的材质：带贴图的只调金属度与辉光，不盖掉贴图
    for (const w of [this.weapon, this.weapon2]) {
      if (!w) continue;
      for (const m of w.mats) {
        const blade = m.userData.role === 'blade';
        if (m.userData.tex || (m.userData.vcol && m.userData.perGear)) {
          // AI 自己的模型：颜色 / 贴图 / 金属度粗糙度全都保持原样，
          // 档位只追加辉光（特效），不改材质本身
          m.emissive.set(L.fx);
          m.emissiveIntensity = blade ? glow * 0.22 : 0;
        } else {
          if (blade) {
            setColor(m, L.blade);
            m.emissive.set(L.blade);
            m.emissiveIntensity = glow;
          } else if (m.userData.flat) {
            // 整把都没上色（Hunyuan 2.1 只有形状）：柄用皮革色
            setColor(m, idx === 0 ? '#c9b68e' : '#4a3728');
            m.emissive.set('#000000');
            m.emissiveIntensity = 0;
          } else {
            // 1 档是骨制：柄部也不带金属色，整把按骨色处理（顶点色里的钢灰去掉）
            const bone = idx === 0;
            if (m.vertexColors === bone) {
              m.vertexColors = !bone;
              m.needsUpdate = true;
            }
            setColor(m, bone ? '#d8ccb0' : '#ffffff');
          }
          m.metalness = blade ? L.metal : Math.min(L.metal, 0.3);
          m.roughness = blade ? L.rough : 0.62;
        }
        m.userData.glowBase = m.emissiveIntensity;
      }
    }
    this._buildWeaponFx(idx);
  }

  _buildWeaponFx(idx) {
    this._clearWeaponFx();
    if (!WEAPON_GLOW) {
      // 武器闪光关掉：宝石、光点、点光源都不建，呼吸辉光也停
      this._weaponPulse = 0;
      return;
    }
    const L = WEAPON_LOOKS[idx];
    const F = GEAR_FX[idx + 1];
    if (!this.weapon) return;
    if (L.glow > 0.05) {
      // 护手处镶一颗发光的宝石
      const mat = new THREE.MeshStandardMaterial({
        color: L.blade,
        emissive: L.blade,
        emissiveIntensity: 1.4 + L.glow * 2,
        roughness: 0.2,
        metalness: 0.6,
        flatShading: true,
      });
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.05, 0), mat);
      gem.position.set(0, this.bladeStart * 0.62, 0.04);
      this.weapon.group.add(gem);
      this._wfx.push(gem);
      this._gem = gem;
    }
    const n = this.fxLevel === 0 ? 0 : Math.round(F.aura * (this.fxLevel === 1 ? 0.5 : 1));
    if (n > 0) {
      const p = makeMotes(n, 0.2, this.bladeEnd - this.bladeStart, L.fx, 0.055);
      p.position.y = this.bladeStart;
      this.weapon.group.add(p);
      this._wfx.push(p);
      if (this.weapon2) {
        const p2 = makeMotes(n, 0.2, this.bladeEnd - this.bladeStart, L.fx, 0.055);
        p2.position.y = this.bladeStart;
        this.weapon2.group.add(p2);
        this._wfx.push(p2);
      }
    }
    if (F.light && this.fxLevel >= 2) {
      const light = new THREE.PointLight(L.blade, 2.4, 3.4, 1.6);
      light.position.set(0, (this.bladeStart + this.bladeEnd) * 0.5, 0);
      this.weapon.group.add(light);
      this._wfx.push(light);
    }
    this._weaponPulse = F.pulse;
  }

  /** 特效档位：0 关（低画质）/ 1 减半（中）/ 2 全开（高） */
  setFxLevel(level) {
    level = clamp(level | 0, 0, 2);
    if (level === this.fxLevel) return;
    this.fxLevel = level;
    this._buildWeaponFx(this.look.weapon);
    this._buildArmorFx(this.look.armor);
  }

  /** 光点沿刃 / 绕身缓缓上升，高档的辉光做呼吸 */
  updateFx(dt) {
    this.fxT += dt;
    const t = this.fxT;
    for (const p of [...(this._wfx || []), ...(this._bfx || [])]) {
      if (!p.isPoints) continue;
      const a = p.geometry.attributes.position;
      const len = p.userData.len;
      const ph = p.userData.ph;
      for (let i = 0; i < a.count; i++) {
        let y = a.getY(i) + dt * (0.3 + 0.2 * Math.sin(ph[i] + t * 2.1));
        if (y > len) y -= len;
        a.setY(i, y);
        a.setX(i, a.getX(i) + Math.sin(t * 2.6 + ph[i]) * dt * 0.06);
      }
      a.needsUpdate = true;
      // 加色混合在亮背景上容易过曝成白色，所以透明度压得比较低，保住品质色
      p.material.opacity = 0.42 + 0.16 * Math.sin(t * 3.7);
    }
    const k = 1 + Math.max(this._weaponPulse || 0, this._armorPulse || 0) * Math.sin(t * 3.2);
    if (k !== 1) {
      for (const m of this._glowMats()) m.emissiveIntensity = (m.userData.glowBase || 0) * k;
    }
  }

  _glowMats() {
    const out = [this.mats.blade, this.mats.bladeAI, this.armorMats.plate, this.armorMats.trim, this.armorMats.bone];
    for (const w of [this.weapon, this.weapon2]) if (w) out.push(...w.mats);
    for (const o of this._aiPieces || []) for (const c of o.children[0] ? o.children[0].children : []) if (c.material) out.push(c.material);
    return out;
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
    this.updateFx(dt);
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
