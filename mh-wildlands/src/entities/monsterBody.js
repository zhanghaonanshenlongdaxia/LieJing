// 怪物躯干：程序化“管状”身体（尾→躯干→颈）、头部、四肢 IK、翼膜、背棘，以及命中胶囊
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, lerp, damp, TAU, hash2, smoothstep, mulberry32 } from '../core/utils.js';
import { applyDetail } from '../core/texAssets.js';
import { MODELS } from '../core/modelAssets.js';

// 四种怪各用一张鳞片贴图（路线图阶段 3.3）；贴图是偏差图，颜色仍由 colors 决定
const SCALE_TEX = { jagras: 'scales_fine', anja: 'scales_plate', rath: 'scales_keeled', nerg: 'scales_cracked' };

// 身体鳞片 / 骨板（路线图阶段 5.1）：沿管状身体实例化的小片
// size 是一片的长度（米）；cover 是绕身体一周的覆盖比例；minSin 以下（腹部）不长
const PLATES = {
  jagras: { size: 0.17, v0: 0.2, v1: 0.98, cover: 0.62, minSin: -0.25, ridge: 0.1, lift: 0.05, wide: 1.0 },
  anja: { size: 0.3, v0: 0.2, v1: 0.97, cover: 0.7, minSin: -0.2, ridge: 0.2, lift: 0.08, wide: 1.1 },
  rath: { size: 0.24, v0: 0.18, v1: 0.98, cover: 0.68, minSin: -0.2, ridge: 0.26, lift: 0.1, wide: 0.9 },
  nerg: { size: 0.34, v0: 0.14, v1: 0.97, cover: 0.6, minSin: -0.15, ridge: 0.3, lift: 0.14, wide: 1.0 },
};

const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.04, ...o });

/** 一片鳞：+Y 朝外、+Z 朝尾尖，尾尖微微翘起、中间一道脊 */
function plateGeo(ridge, lift) {
  const g = new THREE.BufferGeometry();
  const v = [
    0, 0, -0.42, // 前缘
    -0.5, 0, -0.05, // 左
    0.5, 0, -0.05, // 右
    0, lift, 0.58, // 尾尖
    0, ridge, 0.02, // 脊
  ];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex([0, 1, 4, 0, 4, 2, 1, 3, 4, 4, 3, 2]);
  g.computeVertexNormals();
  return g;
}

/** 弯爪：根部在原点、尖端朝 +Z，越往尖端越往下勾 */
function clawGeo(len, rad, curl = 0.4) {
  const g = new THREE.ConeGeometry(rad, len, 5, 3);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, len / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) / len;
    p.setY(i, p.getY(i) - z * z * len * curl);
  }
  g.computeVertexNormals();
  return g;
}

export const SPECIES = {
  jagras: {
    id: 'jagras',
    name: '翠牙龙',
    title: '牙龙种',
    hp: 1900,
    dmg: 1,
    scale: 1,
    colors: { back: '#4c7a3c', belly: '#cfc58c', stripe: '#2c4a2a', spike: '#e0d6a2', eye: '#ffd23a', wing: '#6b8f4a', wingEdge: '#b9c47a' },
    bodyLen: 3.0,
    hipH: 1.3,
    chestH: 1.42,
    bodyRx: 0.62,
    bodyRy: 0.6,
    neckLen: 1.7,
    neckRise: 0.7,
    neckR: 0.36,
    headLen: 1.25,
    headR: 0.42,
    tailLen: 4.2,
    tailR: 0.5,
    legU: 1.0,
    legL: 1.0,
    legR: 0.2,
    footX: 0.75,
    footZF: 1.35,
    footZH: -1.25,
    forelimb: 'legs',
    walk: 2.4,
    run: 6.8,
    turn: 2.0,
    detect: 26,
    stamina: 90,
    hungerRate: 0.006,
    attacks: ['bite', 'pounce', 'tailSweep', 'charge'],
    roar: 'roar_small',
    hzv: { head: [0.75, 0.9], neck: [0.6, 0.7], body: [0.45, 0.5], legF: [0.5, 0.55], legH: [0.5, 0.55], tail: [0.62, 0.6], wing: [0.3, 0.3] },
    partHp: { head: 300, legF: 260, legH: 260, tail: 380 },
    rage: 0.72,
    rageDur: 26,
    mats: { scale: 'jagras_scale', fang: 'jagras_fang', tail: 'jagras_tail', plate: null },
  },
  anja: {
    id: 'anja',
    name: '暴颚龙',
    title: '兽龙种',
    hp: 4300,
    dmg: 1.25,
    scale: 1.5,
    colors: { back: '#8a5a3a', belly: '#d9c39a', stripe: '#4a2c1e', spike: '#e6d9b8', eye: '#ff7a2a', wing: '#a06a44', wingEdge: '#e0b080' },
    bodyLen: 4.2,
    hipH: 2.2,
    chestH: 2.75,
    bodyRx: 1.0,
    bodyRy: 1.05,
    neckLen: 2.0,
    neckRise: 0.95,
    neckR: 0.6,
    headLen: 1.9,
    headR: 0.62,
    tailLen: 6.5,
    tailR: 0.85,
    legU: 1.5,
    legL: 1.5,
    legR: 0.36,
    footX: 1.1,
    footZF: 1.6,
    footZH: -1.6,
    forelimb: 'arms',
    armU: 0.7,
    armL: 0.7,
    armR: 0.17,
    walk: 2.6,
    run: 7.6,
    turn: 1.6,
    detect: 32,
    stamina: 120,
    hungerRate: 0.005,
    attacks: ['bite', 'charge', 'tailSweep', 'tailSlam', 'fireBreath', 'leapSlam'],
    roar: 'roar_big',
    hzv: { head: [0.7, 0.85], neck: [0.55, 0.65], body: [0.4, 0.45], legF: [0.4, 0.45], legH: [0.5, 0.6], tail: [0.55, 0.55], wing: [0.3, 0.3] },
    partHp: { head: 520, legF: 400, legH: 450, tail: 600 },
    rage: 0.7,
    rageDur: 30,
    mats: { scale: 'anja_scale', fang: 'anja_fang', tail: 'anja_scale', plate: 'anja_plate' },
  },
  rath: {
    id: 'rath',
    name: '炎鳞飞龙',
    title: '飞龙种',
    hp: 5800,
    dmg: 1.45,
    scale: 1.6,
    colors: { back: '#9c3a2a', belly: '#e2c79a', stripe: '#4d1712', spike: '#f0dcae', eye: '#ffe14a', wing: '#b5482e', wingEdge: '#f0a060' },
    bodyLen: 4.6,
    hipH: 1.9,
    chestH: 2.1,
    bodyRx: 0.95,
    bodyRy: 0.9,
    neckLen: 2.6,
    neckRise: 1.0,
    neckR: 0.5,
    headLen: 1.8,
    headR: 0.55,
    tailLen: 7.5,
    tailR: 0.75,
    legU: 1.4,
    legL: 1.4,
    legR: 0.3,
    footX: 1.2,
    footZF: 1.9,
    footZH: -1.7,
    forelimb: 'wings',
    wingU: 2.2,
    wingL: 2.4,
    wingR: 0.26,
    span: 5.2,
    finger: 3.0,
    walk: 2.6,
    run: 7.2,
    turn: 1.7,
    detect: 36,
    stamina: 110,
    hungerRate: 0.0055,
    attacks: ['bite', 'clawSwipe', 'tailSweep', 'fireball', 'fireBreath', 'leapSlam', 'dive'],
    roar: 'roar_big',
    hzv: { head: [0.7, 0.85], neck: [0.55, 0.65], body: [0.4, 0.45], legF: [0.45, 0.5], legH: [0.45, 0.5], tail: [0.58, 0.55], wing: [0.42, 0.4] },
    partHp: { head: 620, legF: 520, legH: 520, tail: 720 },
    rage: 0.7,
    rageDur: 32,
    mats: { scale: 'rath_scale', fang: 'rath_shell', tail: 'rath_tail', plate: 'rath_plate' },
  },
  nerg: {
    id: 'nerg',
    name: '棘灭龙',
    title: '古龙种',
    hp: 8200,
    dmg: 1.7,
    scale: 1.9,
    colors: { back: '#2c2a33', belly: '#8a8494', stripe: '#15141a', spike: '#e8e2d2', eye: '#ff3b2a', wing: '#3a3642', wingEdge: '#c8b8a0' },
    bodyLen: 5.4,
    hipH: 2.3,
    chestH: 2.6,
    bodyRx: 1.25,
    bodyRy: 1.15,
    neckLen: 2.6,
    neckRise: 0.95,
    neckR: 0.7,
    headLen: 2.0,
    headR: 0.68,
    tailLen: 8,
    tailR: 0.95,
    legU: 1.7,
    legL: 1.7,
    legR: 0.4,
    footX: 1.5,
    footZF: 2.2,
    footZH: -2.0,
    forelimb: 'wings',
    wingU: 2.6,
    wingL: 2.8,
    wingR: 0.34,
    span: 6.4,
    finger: 3.6,
    walk: 2.8,
    run: 8.2,
    turn: 1.6,
    detect: 40,
    stamina: 150,
    hungerRate: 0.004,
    attacks: ['bite', 'clawSwipe', 'tailSweep', 'tailSlam', 'hornRush', 'leapSlam', 'dive'],
    roar: 'roar_elder',
    hzv: { head: [0.65, 0.8], neck: [0.5, 0.6], body: [0.38, 0.42], legF: [0.48, 0.52], legH: [0.45, 0.5], tail: [0.55, 0.52], wing: [0.4, 0.38] },
    partHp: { head: 800, legF: 700, legH: 700, tail: 950 },
    rage: 0.75,
    rageDur: 36,
    mats: { scale: 'nerg_shell', fang: 'nerg_horn', tail: 'nerg_tail', plate: 'nerg_gem' },
  },
};

const V = () => new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const _a = V();
const _b = V();
const _c = V();
const _d = V();
const _e = V();
const _pole = V();
const _dir = V();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = V();
const _col = new THREE.Color();
const _w1 = V();
const _w2 = V();

function solveIK(A, C, l1, l2, pole, outB, outC) {
  _dir.subVectors(C, A);
  let d = _dir.length();
  if (d < 1e-5) {
    _dir.set(0, -1, 0);
    d = 1e-5;
  } else {
    _dir.multiplyScalar(1 / d);
  }
  d = clamp(d, Math.abs(l1 - l2) + 0.02, l1 + l2 - 0.01);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _pole.copy(pole).addScaledVector(_dir, -pole.dot(_dir));
  if (_pole.lengthSq() < 1e-6) _pole.set(0, 0, 1).addScaledVector(_dir, -_dir.z);
  _pole.normalize();
  outB.copy(A).addScaledVector(_dir, a).addScaledVector(_pole, h);
  outC.copy(A).addScaledVector(_dir, d);
}

function orient(mesh, p0, p1) {
  mesh.position.addVectors(p0, p1).multiplyScalar(0.5);
  _d.subVectors(p1, p0).normalize();
  mesh.quaternion.setFromUnitVectors(UP, _d);
}

function limb(r0, r1, len, mat) {
  // orient 把网格中心放在两关节中点，局部 +Y 指向远端。两端圆弧覆盖弯曲时的缝隙。
  const half = len / 2;
  const profile = [
    [0, -half - r0 * 0.73], [r0 * 0.76, -half - r0 * 0.51],
    [r0, -half], [r0 * 1.05, -half * 0.43], [r1 * 1.01, half * 0.57],
    [r1, half], [r1 * 0.7, half + r1 * 0.52], [0, half + r1 * 0.8],
  ];
  const g = new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 9);
  const m = new THREE.Mesh(g, mat);
  m.castShadow = true;
  return m;
}

const NT = 8; // 尾节数
const RINGS = 40;
const SEG = 12;
// 每圈多存一列（与第 0 列重合），这样贴图的 u 坐标能从 0 连续走到整数倍，接缝处不会被拉花
const SEGW = SEG + 1;

export class MonsterBody {
  constructor(scene, world, cfg) {
    this.scene = scene;
    this.world = world;
    this.cfg = cfg;
    const C = cfg.colors;
    this.mat = {
      skin: std(C.back),
      belly: std(C.belly),
      dark: std(C.stripe),
      spike: std(C.spike, { roughness: 0.5 }),
      bone: std('#efe8d2', { roughness: 0.45 }),
      eye: new THREE.MeshBasicMaterial({ color: C.eye }),
      meat: std('#8f2420', { roughness: 0.6 }),
    };
    // 头、腿这些零件的 UV 都是 0..1 的原始几何体 UV，鳞片会大得离谱，所以单独给一份 repeat
    const tex = SCALE_TEX[cfg.id];
    if (tex) {
      for (const m of [this.mat.skin, this.mat.belly, this.mat.dark]) applyDetail(m, tex, { normal: 1.0, repeat: [3, 2] });
    }
    this.group = new THREE.Group();
    scene.add(this.group);

    // 节点
    this.hips = V();
    this.mid = V();
    this.chest = V();
    this.neck1 = V();
    this.neck2 = V();
    this.headBase = V();
    this.headDir = V().set(0, 0, 1);
    this.lookDir = V().set(0, 0, 1);
    this.tail = [];
    this.tdir = [];
    for (let i = 0; i <= NT; i++) {
      this.tail.push(V());
      this.tdir.push(V().set(0, 0, -1));
    }
    this.fwd = V().set(0, 0, 1);
    this.side = V().set(1, 0, 0);
    this.up = V().set(0, 1, 0);
    this.tailCut = false;
    this.hornBroken = false;
    this.spikeGrow = 1;
    this.scar = 0;
    this.eyeGlow = 1;
    this.time = 0;

    this.capsules = [];
    this.legCap = [];
    this.wingCap = [];
    this._buildTube();
    this._buildHead();
    this._buildLegs();
    if (cfg.forelimb === 'wings') this._buildWings();
    this._buildSpikes();
    this._buildPlates();
    this._buildBulges();

    const add = (part, r) => {
      const c = { part, r, a: V(), b: V(), name: part };
      this.capsules.push(c);
      return c;
    };
    this.cap = {
      head: add('head', cfg.headR * 1.05),
      neck: add('neck', cfg.neckR * 1.15),
      body: add('body', Math.max(cfg.bodyRx, cfg.bodyRy) * 0.95),
      tail0: add('tail', cfg.tailR * 0.9),
      tail1: add('tail', cfg.tailR * 0.7),
      tail2: add('tail', cfg.tailR * 0.5),
    };
  }

  // ---------------------------------------------------------------- 构建
  /** 沿身长的截面半径（v: 0 尾尖 → 1 头基），肩与臀在这里直接把身体撑粗 */
  _profile(v) {
    const c = this.cfg;
    const k = [
      [0, 0.05, 0.05],
      [0.12, 0.22, 0.22],
      [0.26, 0.45, 0.42],
      [0.38, c.tailR, c.tailR * 0.92],
      [0.45, c.bodyRx, c.bodyRy],
      [0.56, c.bodyRx * 1.06, c.bodyRy * 1.05],
      [0.68, c.bodyRx, c.bodyRy * 1.08],
      [0.77, c.neckR * 1.25, c.neckR * 1.3],
      [0.89, c.neckR, c.neckR * 1.02],
      [1.0, c.headR * 0.86, c.headR * 0.9],
    ];
    let rx = k[k.length - 1][1];
    let ry = k[k.length - 1][2];
    for (let i = 1; i < k.length; i++) {
      if (v <= k[i][0]) {
        const a = k[i - 1];
        const b = k[i];
        const u = (v - a[0]) / (b[0] - a[0]);
        const s = u * u * (3 - 2 * u);
        rx = lerp(a[1], b[1], s);
        ry = lerp(a[2], b[2], s);
        break;
      }
    }
    // 肩与臀的肌肉：直接把截面撑粗，比外挂两个球自然得多（贴图也连着）
    const bump = (v0, w, amp) => amp * Math.exp(-Math.pow((v - v0) / w, 2));
    const m = bump(0.64, 0.075, 0.22) + bump(0.47, 0.07, 0.26);
    return [rx * (1 + m), ry * (1 + m * 1.15)];
  }

  _buildTube() {
    const C = this.cfg.colors;
    const n = RINGS * SEGW;
    this.tPos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const back = new THREE.Color(C.back);
    const belly = new THREE.Color(C.belly);
    const stripe = new THREE.Color(C.stripe);
    this.ringV = new Float32Array(RINGS);
    for (let r = 0; r < RINGS; r++) {
      const v = r / (RINGS - 1);
      this.ringV[r] = v;
      for (let s = 0; s < SEGW; s++) {
        const a = ((s % SEG) / SEG) * TAU;
        const sn = Math.sin(a);
        const t = smoothstep(-0.45, -0.05, sn);
        _col.copy(belly).lerp(back, t);
        // 背脊深色条纹 + 体侧斑纹
        if (sn > 0.55) _col.lerp(stripe, (sn - 0.55) * 1.6);
        const band = hash2(Math.floor(v * 26), Math.floor(sn * 3 + 4));
        if (v > 0.3 && v < 0.95 && band > 0.72 && sn > -0.2) _col.lerp(stripe, 0.45);
        const i = (r * SEGW + s) * 3;
        col[i] = _col.r;
        col[i + 1] = _col.g;
        col[i + 2] = _col.b;
        // 鳞片贴图：绕身体 4 圈、沿身长 10 圈
        uv[(r * SEGW + s) * 2] = (s / SEG) * 4;
        uv[(r * SEGW + s) * 2 + 1] = v * 10;
      }
    }
    const idx = [];
    for (let r = 0; r < RINGS - 1; r++) {
      for (let s = 0; s < SEG; s++) {
        const a = r * SEGW + s;
        const b = a + 1;
        const c = a + SEGW;
        const d = b + SEGW;
        idx.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    this.tPosAttr = new THREE.BufferAttribute(this.tPos, 3);
    this.tPosAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.tPosAttr);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this.tube = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.03 }));
    if (SCALE_TEX[this.cfg.id]) applyDetail(this.tube.material, SCALE_TEX[this.cfg.id], { normal: 1.0 });
    this.tube.castShadow = true;
    this.tube.receiveShadow = true;
    this.tube.frustumCulled = false;
    this.group.add(this.tube);
    // 断尾截面
    this.stump = new THREE.Mesh(new THREE.CircleGeometry(1, 12), this.mat.meat);
    this.stump.visible = false;
    this.group.add(this.stump);
    this.ringC = [];
    this.ringT = [];
    this.ringS = [];
    this.ringU = [];
    for (let r = 0; r < RINGS; r++) {
      this.ringC.push(V());
      this.ringT.push(V());
      this.ringS.push(V());
      this.ringU.push(V());
    }
  }

  _buildHead() {
    const c = this.cfg;
    const L = c.headLen;
    const R = c.headR;
    const M = this.mat;
    const g = new THREE.Group();
    const add = (geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = g) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    // 颅骨与吻部
    const skull = add(new THREE.SphereGeometry(R, 12, 9), M.skin, 0, R * 0.1, L * 0.26);
    skull.scale.set(1, 0.84, 1.2);
    const snoutGeo = new THREE.CylinderGeometry(R * 0.4, R * 0.72, L * 0.78, 7);
    snoutGeo.rotateX(Math.PI / 2);
    const snout = add(snoutGeo, M.skin, 0, R * 0.08, L * 0.74);
    snout.scale.set(1, 0.62, 1);
    add(new THREE.SphereGeometry(R * 0.3, 8, 6), M.dark, 0, R * 0.34, L * 1.08).scale.set(1.3, 0.5, 1);
    // 鼻梁：从颅骨一路拱到鼻尖，怪物的"侧脸"主要靠这条线
    add(new THREE.BoxGeometry(R * 0.26, R * 0.2, L * 0.95), M.skin, 0, R * 0.3, L * 0.66, 0.06, 0, 0);
    // 颊甲：两侧各一块外扩的骨板
    for (const s of [-1, 1]) {
      add(new THREE.BoxGeometry(R * 0.16, R * 0.42, R * 0.7), M.dark, s * R * 0.78, R * 0.05, L * 0.34, 0, 0, -s * 0.28);
    }
    // 头冠：向后翘的一撮（翠牙/暴颚有冠，飞龙种没有）
    if (c.id === 'jagras' || c.id === 'anja') {
      for (let i = 0; i < 3; i++) {
        const h = R * (0.5 - i * 0.1);
        const crest = new THREE.ConeGeometry(R * 0.13, h, 5);
        crest.rotateX(-1.1);
        add(crest, M.dark, 0, R * (0.62 + i * 0.06), L * (0.1 - i * 0.16), 0, 0, 0);
      }
    }
    // 眉骨
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(R * 0.22, R * 0.16, R * 0.6), M.dark, s * R * 0.55, R * 0.5, L * 0.38, 0.1, 0, -s * 0.35);
    // 眼睛
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(R * 0.13, 8, 6), M.eye, s * R * 0.68, R * 0.3, L * 0.44);
    // 下颌
    this.jaw = new THREE.Group();
    this.jaw.position.set(0, -R * 0.22, L * 0.12);
    g.add(this.jaw);
    const jawGeo = new THREE.CylinderGeometry(R * 0.28, R * 0.62, L * 0.86, 7);
    jawGeo.rotateX(Math.PI / 2);
    const jaw = add(jawGeo, M.belly, 0, -R * 0.12, L * 0.44, 0, 0, 0, this.jaw);
    jaw.scale.set(0.92, 0.42, 1);
    // 牙：上下颌各合并成一个网格（原来是 24 个独立网格，每个都要一次 draw call）
    // 齿列从后往前逐渐变长、略微外撇，越靠吻端越密
    const upper = [];
    const lower = [];
    for (let i = 0; i < 10; i++) {
      for (const s of [-1, 1]) {
        const len = R * (0.18 + 0.16 * hash2(i, 3 + s) + (i > 7 ? 0.08 : 0));
        const gu = new THREE.ConeGeometry(R * 0.055, len, 5);
        gu.rotateX(Math.PI);
        gu.rotateZ(s * (0.08 + 0.14 * hash2(i, 9 + s)));
        gu.translate(s * R * (0.5 - i * 0.03), -R * 0.12 - len * 0.32, L * (0.44 + i * 0.07));
        upper.push(gu);
        const gl = new THREE.ConeGeometry(R * 0.05, len * 0.85, 5);
        gl.rotateZ(-s * (0.05 + 0.1 * hash2(i, 15 + s)));
        gl.translate(s * R * (0.44 - i * 0.027), -R * 0.1 + len * 0.26, L * (0.06 + i * 0.075));
        lower.push(gl);
      }
    }
    add(mergeGeometries(upper), M.bone, 0, 0, 0);
    add(mergeGeometries(lower), M.bone, 0, 0, 0, 0, 0, 0, this.jaw);
    // 口腔：上颚、舌、喉咙，张嘴时不再是个空壳（闭嘴时都藏在上下颌的体积里）
    add(new THREE.SphereGeometry(R * 0.5, 8, 6), std('#5c1512', { roughness: 0.5 }), 0, -R * 0.3, L * 0.66).scale.set(0.8, 0.2, 1.7);
    add(new THREE.SphereGeometry(R * 0.34, 8, 6), std('#b5504c', { roughness: 0.45 }), 0, -R * 0.04, L * 0.5, 0, 0, 0, this.jaw).scale.set(0.85, 0.28, 2.0);
    add(new THREE.SphereGeometry(R * 0.42, 8, 6), std('#2a0908', { roughness: 0.7 }), 0, -R * 0.2, L * 0.24);
    if (c.id === 'jagras' || c.id === 'anja') {
      const fang = new THREE.ConeGeometry(R * 0.1, R * 0.7, 6);
      for (const s of [-1, 1]) {
        add(fang, M.bone, s * R * 0.3, -R * 0.42, L * 1.02, Math.PI, 0, 0);
        add(fang, M.bone, s * R * 0.26, R * 0.16, L * 0.92, 0, 0, 0, this.jaw);
      }
    }
    // 角 / 头冠（可破坏）
    this.horns = new THREE.Group();
    g.add(this.horns);
    // AI 生成的弯角（路线图阶段 4.2）；预处理时已经归一化成"根部在原点、尖端在 y=1"
    let hornGeo;
    if (MODELS.horn) {
      hornGeo = MODELS.horn.children[0].geometry.clone();
      hornGeo.scale(R * 1.7, R * 1.7, R * 1.7);
    } else {
      hornGeo = new THREE.ConeGeometry(R * 0.22, R * 1.7, 6);
      hornGeo.translate(0, R * 0.85, 0);
    }
    if (c.id === 'nerg') {
      for (const s of [-1, 1]) {
        add(hornGeo, M.spike, s * R * 0.5, R * 0.5, L * 0.1, 0.9, 0, -s * 0.5, this.horns);
        add(hornGeo, M.spike, s * R * 0.3, R * 0.62, -L * 0.02, -0.5, 0, -s * 0.3, this.horns).scale.setScalar(0.8);
      }
    } else if (c.id === 'rath') {
      for (const s of [-1, 1]) add(hornGeo, M.spike, s * R * 0.55, R * 0.5, L * 0.02, -0.85, 0, -s * 0.45, this.horns);
      add(new THREE.ConeGeometry(R * 0.2, R * 1.5, 5), M.dark, 0, R * 0.9, L * 0.25, -0.5, 0, 0, this.horns);
    } else {
      for (const s of [-1, 1]) add(hornGeo, M.spike, s * R * 0.5, R * 0.55, L * 0.08, -0.7, 0, -s * 0.35, this.horns).scale.setScalar(c.id === 'anja' ? 0.9 : 0.6);
    }
    this.head = g;
    this.group.add(g);
  }

  _buildLegs() {
    const c = this.cfg;
    const M = this.mat;
    this.legs = [];
    const mk = (front, sgn) => {
      const wing = front && c.forelimb === 'wings';
      const arm = front && c.forelimb === 'arms';
      const u = wing ? c.wingU : arm ? c.armU : c.legU;
      const l = wing ? c.wingL : arm ? c.armL : c.legL;
      const r = wing ? c.wingR : arm ? c.armR : c.legR;
      const upper = limb(r * (wing || arm ? 1.35 : 1.65), r * 1.03, u, M.skin);
      const lower = limb(r * 0.95, r * 0.7, l, M.skin);
      const foot = new THREE.Group();
      const pad = new THREE.Mesh(new THREE.BoxGeometry(r * 1.7, r * 0.7, r * 2.6), M.dark);
      pad.position.set(0, r * 0.3, r * 0.5);
      pad.castShadow = true;
      foot.add(pad);
      // 爪：三根前爪略向外张开，再加一根后趾；合并成一个网格
      const claws = [];
      for (let i = -1; i <= 1; i++) {
        const g = clawGeo(r * 1.15, r * 0.2, 0.42);
        g.rotateY(i * 0.2);
        g.translate(i * r * 0.55, r * 0.3, r * 1.72);
        claws.push(g);
      }
      {
        const g = clawGeo(r * 0.6, r * 0.16, 0.3);
        g.rotateY(Math.PI);
        g.translate(0, r * 0.32, -r * 0.72);
        claws.push(g);
      }
      const clawMesh = new THREE.Mesh(mergeGeometries(claws), M.bone);
      clawMesh.castShadow = true;
      foot.add(clawMesh);
      // 脚趾：三根粗趾往前伸，爪从趾尖探出来（不然脚掌就是个方盒子）
      const toes = [];
      for (let i = -1; i <= 1; i++) {
        const g = new THREE.BoxGeometry(r * 0.36, r * 0.44, r * 1.0);
        g.rotateY(i * 0.16);
        g.translate(i * r * 0.55, r * 0.24, r * 1.62);
        toes.push(g);
      }
      const toeMesh = new THREE.Mesh(mergeGeometries(toes), M.dark);
      toeMesh.castShadow = true;
      foot.add(toeMesh);
      this.group.add(upper, lower, foot);
      const leg = {
        front,
        sgn,
        wing,
        arm,
        u,
        l,
        r,
        upper,
        lower,
        foot,
        A: V(),
        B: V(),
        C: V(),
        pos: V(),
        from: V(),
        to: V(),
        t: 1,
        stepping: false,
        group: (front ? 0 : 1) ^ (sgn > 0 ? 0 : 1),
        init: false,
      };
      this.legs.push(leg);
      if (!arm) {
        const cap = { part: front ? 'legF' : 'legH', r: r * 1.5, a: V(), b: V(), name: front ? 'legF' : 'legH' };
        this.capsules.push(cap);
        leg.cap = cap;
      }
      if (wing) {
        const cap = { part: 'wing', r: r * 1.6, a: V(), b: V(), name: 'wing' };
        this.capsules.push(cap);
        this.wingCap.push(cap);
        leg.wingCap = cap;
      }
      return leg;
    };
    if (c.forelimb !== 'arms') {
      mk(true, 1);
      mk(true, -1);
    } else {
      this.arms = [mk(true, 1), mk(true, -1)];
    }
    mk(false, 1);
    mk(false, -1);
  }

  _buildWings() {
    const c = this.cfg;
    this.wings = [];
    for (const leg of this.legs) {
      if (!leg.wing) continue;
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(8 * 3);
      const col = new Float32Array(8 * 3);
      const a = new THREE.Color(c.colors.wing);
      const b = new THREE.Color(c.colors.wingEdge);
      for (let i = 0; i < 8; i++) {
        _col.copy(i < 2 ? b : a).multiplyScalar(i === 0 || i === 1 ? 0.9 : 1);
        col[i * 3] = _col.r;
        col[i * 3 + 1] = _col.g;
        col[i * 3 + 2] = _col.b;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setIndex([0, 1, 6, 1, 2, 6, 2, 7, 6, 2, 5, 7, 2, 4, 5, 2, 3, 4]);
      const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
      mesh.frustumCulled = false;
      mesh.castShadow = true;
      this.group.add(mesh);
      this.wings.push({ leg, mesh, pos, pts: [V(), V(), V(), V(), V(), V(), V(), V()] });
    }
    // 翼指尖爪：每根翼指一枚，跟着翼膜的端点走
    this.wingClaws = new THREE.InstancedMesh(clawGeo(1, 0.16, 0.4), this.mat.bone, this.wings.length * 3);
    this.wingClaws.frustumCulled = false;
    this.wingClaws.castShadow = true;
    this.group.add(this.wingClaws);
    // 翼指骨：从腕部连到每个翼指尖，把翼膜撑起来（没有骨头翼膜就是一张布）
    const strutGeo = new THREE.BoxGeometry(0.07, 0.07, 1);
    strutGeo.translate(0, 0, 0.5);
    this.wingStruts = new THREE.InstancedMesh(strutGeo, this.mat.bone, this.wings.length * 3);
    this.wingStruts.frustumCulled = false;
    this.wingStruts.castShadow = true;
    this.group.add(this.wingStruts);
    // 尾锤：棘灭龙尾巴末端那把大锤
    if (c.id === 'nerg') {
      const geo = new THREE.ConeGeometry(0.13 * c.scale, 0.6 * c.scale, 5);
      this.club = new THREE.InstancedMesh(geo, this.mat.spike, 9);
      this.club.castShadow = true;
      this.club.frustumCulled = false;
      this.group.add(this.club);
    }
  }

  _buildSpikes() {
    const c = this.cfg;
    const n = c.id === 'nerg' ? 26 : c.id === 'jagras' ? 14 : 18;
    const geo = new THREE.ConeGeometry(1, 1, 5);
    geo.translate(0, 0.5, 0);
    this.spikes = new THREE.InstancedMesh(geo, this.mat.spike, n);
    this.spikes.castShadow = true;
    this.spikes.frustumCulled = false;
    this.spikeN = n;
    this.spikeV = [];
    for (let i = 0; i < n; i++) {
      const v = lerp(c.id === 'nerg' ? 0.14 : 0.3, 0.96, i / (n - 1));
      this.spikeV.push(v);
    }
    this.group.add(this.spikes);
  }

  /** 颈根的鬃毛：脖子后面一撮竖起来的毛（肩臀的肌肉改在 _profile 里直接把截面撑粗） */
  _buildBulges() {
    const c = this.cfg;
    if (c.id === 'rath' || c.id === 'nerg' || c.id === 'anja') {
      const n = c.id === 'rath' ? 10 : 8;
      const geo = new THREE.ConeGeometry(0.06 * c.scale, 0.42 * c.scale, 5);
      geo.translate(0, 0.21 * c.scale, 0);
      this.mane = new THREE.InstancedMesh(geo, this.mat.spike, n);
      this.mane.castShadow = true;
      this.mane.frustumCulled = false;
      this.maneN = n;
      this.group.add(this.mane);
    }
  }

  _updateBulges() {
    if (!this.mane) return;
    // 鬃毛：沿着脖子往后排，方向朝上偏后
    for (let i = 0; i < this.maneN; i++) {
      const v = lerp(0.7, 0.99, i / Math.max(1, this.maneN - 1));
      const r = clamp(Math.round(v * (RINGS - 1)), 0, RINGS - 1);
      const pr = this._profile(v);
      _a.copy(this.ringC[r]).addScaledVector(this.ringU[r], pr[1] * 0.92);
      _b.copy(this.ringU[r]).addScaledVector(this.ringT[r], -0.45).normalize();
      _q.setFromUnitVectors(UP, _b);
      const s = 0.7 + 0.5 * hash2(i, 31);
      _s.set(s, s, s);
      _m.compose(_a, _q, _s);
      this.mane.setMatrixAt(i, _m);
    }
    this.mane.instanceMatrix.needsUpdate = true;
  }

  /** 尾锤（棘灭龙）：尾尖一圈大锥子 */
  _updateTailClub() {
    if (!this.club) return;
    const c = this.cfg;
    const last = this.tailCut ? 5 : NT;
    const tip = this.tail[last];
    const dir = this.tdir[last];
    const n = this.club.instanceMatrix.count;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      _w1.copy(tip)
        .addScaledVector(this.side, ca * 0.3 * c.scale)
        .addScaledVector(this.up, sa * 0.3 * c.scale);
      _w2.copy(this.side).multiplyScalar(ca).addScaledVector(this.up, sa).addScaledVector(dir, 0.3).normalize();
      _q.setFromUnitVectors(UP, _w2);
      _s.set(1, 1, 1);
      _m.compose(_w1, _q, _s);
      this.club.setMatrixAt(i, _m);
    }
    this.club.instanceMatrix.needsUpdate = true;
  }

  /** 身体鳞片 / 骨板：先按行排满，再打乱顺序，这样按 count 抽稀时也是均匀变稀 */
  _buildPlates() {
    const c = this.cfg;
    const P = PLATES[c.id];
    if (!P) return;
    const rng = mulberry32(4242 + c.hp);
    const total = c.tailLen + c.bodyLen + c.neckLen;
    const rows = Math.max(4, Math.round(((P.v1 - P.v0) * total) / (P.size * 0.85)));
    const list = [];
    for (let i = 0; i < rows; i++) {
      const v = lerp(P.v0, P.v1, (i + 0.5) / rows);
      const pr = this._profile(v);
      const circ = Math.PI * (pr[0] + pr[1]);
      const n = Math.max(3, Math.round((circ / (P.size * 1.15)) * P.cover));
      for (let j = 0; j < n; j++) {
        // 奇数行错开半格，像鱼鳞一样互相压着
        const a = ((j + (i % 2) * 0.5 + (rng() - 0.5) * 0.3) / n) * TAU;
        if (Math.sin(a) < P.minSin) continue;
        list.push({ v, a, k: 0.75 + rng() * 0.5, tone: rng() });
      }
    }
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const t = list[i];
      list[i] = list[j];
      list[j] = t;
    }
    this.plateList = list;
    this.plateP = P;
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.05, flatShading: true });
    this.plates = new THREE.InstancedMesh(plateGeo(P.ridge, P.lift), mat, Math.max(list.length, 1));
    this.plates.castShadow = true;
    this.plates.receiveShadow = true;
    this.plates.frustumCulled = false;
    const back = new THREE.Color(c.colors.back);
    const stripe = new THREE.Color(c.colors.stripe);
    for (let i = 0; i < list.length; i++) {
      _col.copy(back).lerp(stripe, 0.2 + list[i].tone * 0.55).multiplyScalar(0.85 + list[i].k * 0.2);
      this.plates.setColorAt(i, _col);
    }
    if (this.plates.instanceColor) this.plates.instanceColor.needsUpdate = true;
    this.group.add(this.plates);
  }

  // ---------------------------------------------------------------- 每帧
  /**
   * @param pos 世界坐标（地面上的身体中心）
   * @param yaw 朝向
   * @param pose { pitch, crouch, roll, headYaw, headPitch, lunge, tailYaw, tailLift, jaw, wing, flap, air }
   * @param look 看向的世界坐标（可为 null）
   */
  update(dt, pos, yaw, pose, look, vel) {
    const c = this.cfg;
    const world = this.world;
    this.time += dt;
    const fx = Math.sin(yaw);
    const fz = Math.cos(yaw);
    this.side.set(Math.cos(yaw), 0, -Math.sin(yaw));
    const sr = Math.sin(pose.roll);
    const cr = Math.cos(pose.roll);
    this.up.set(this.side.x * sr, cr, this.side.z * sr);
    const rr = Math.abs(sr);
    const lift = 1 - pose.crouch * 0.42;
    const air = pose.air || 0;
    const hl = c.bodyLen * 0.45;
    const hx = pos.x - fx * hl;
    const hz = pos.z - fz * hl;
    const cx = pos.x + fx * hl;
    const cz = pos.z + fz * hl;
    const gh1 = world.heightAt(hx, hz);
    const gh2 = world.heightAt(cx, cz);
    const breath = Math.sin(this.time * 1.6) * 0.03;
    let hy = gh1 + c.hipH * lift + air;
    let cy = gh2 + c.chestH * lift + air + breath + Math.sin(pose.pitch) * c.bodyLen;
    if (rr > 0.01) {
      hy = lerp(hy, gh1 + c.bodyRy * 1.05 + air, rr);
      cy = lerp(cy, gh2 + c.bodyRy * 1.05 + air, rr);
    }
    this.hips.set(hx, hy, hz);
    this.chest.set(cx, cy, cz);
    this.fwd.subVectors(this.chest, this.hips).normalize();
    this.mid.addVectors(this.hips, this.chest).multiplyScalar(0.5).addScaledVector(this.up, -0.06 * c.scale);

    // ---- 视线与头
    _a.copy(this.fwd);
    if (look) {
      _b.subVectors(look, this.chest);
      _b.y -= c.neckRise + c.chestH * 0.3;
      const dist = _b.length();
      if (dist > 0.01) {
        _b.multiplyScalar(1 / dist);
        // 限制在身体前方 ±75°
        const dot = _b.dot(this.fwd);
        if (dot < 0.26) {
          _b.addScaledVector(this.fwd, 0.26 - dot).normalize();
        }
        _a.lerp(_b, 0.75).normalize();
      }
    }
    this.lookDir.lerp(_a, 1 - Math.exp(-6 * dt)).normalize();
    // 头部偏航/俯仰偏移（相对身体）
    const hy2 = pose.headYaw || 0;
    const hp = pose.headPitch || 0;
    _c.copy(this.lookDir);
    if (hy2 !== 0) _c.addScaledVector(this.side, -Math.sin(hy2)).addScaledVector(this.fwd, Math.cos(hy2) - 1).normalize();
    if (hp !== 0) _c.addScaledVector(this.up, -Math.sin(hp)).normalize();
    const lunge = pose.lunge || 0;
    _d.copy(this.fwd).multiplyScalar(0.55).addScaledVector(_c, 0.45).normalize();
    this.headBase
      .copy(this.chest)
      .addScaledVector(_d, c.neckLen + lunge)
      .addScaledVector(this.up, c.neckRise * (0.62 - lunge * 0.2));
    this.headDir.copy(_c).multiplyScalar(0.7).addScaledVector(_d, 0.3).normalize();
    // 颈部贝塞尔
    _e.copy(this.chest).addScaledVector(this.fwd, c.neckLen * 0.45).addScaledVector(this.up, c.neckRise * 0.55);
    const bz = (t, out) => {
      const u = 1 - t;
      out.set(
        u * u * this.chest.x + 2 * u * t * _e.x + t * t * this.headBase.x,
        u * u * this.chest.y + 2 * u * t * _e.y + t * t * this.headBase.y,
        u * u * this.chest.z + 2 * u * t * _e.z + t * t * this.headBase.z
      );
    };
    bz(0.36, this.neck1);
    bz(0.7, this.neck2);

    // ---- 尾巴（跟随式）
    const segLen = c.tailLen / NT;
    const tw = pose.tailYaw || 0;
    const tl = pose.tailLift || 0;
    const cs = Math.cos(tw);
    const sn = Math.sin(tw);
    const rx = -this.fwd.x * cs + this.side.x * sn;
    const rz = -this.fwd.z * cs + this.side.z * sn;
    const last = this.tailCut ? 5 : NT;
    this.tail[0].copy(this.hips).addScaledVector(this.fwd, -c.bodyRx * 0.85).addScaledVector(this.up, -0.05);
    for (let i = 1; i <= last; i++) {
      const k = i / NT;
      const sway = Math.sin(this.time * 1.7 - i * 0.55) * 0.1 * k + Math.sin(this.time * 0.6 + i) * 0.03;
      const drop = -0.16 - k * 0.2 + tl;
      _a.set(rx + this.side.x * sway, -this.fwd.y * cs + drop, rz + this.side.z * sway).normalize();
      this.tdir[i].lerp(_a, 1 - Math.exp(-(9 - k * 5) * dt)).normalize();
      this.tail[i].copy(this.tail[i - 1]).addScaledVector(this.tdir[i], segLen);
      const rad = lerp(c.tailR, 0.05, Math.pow(k, 0.8));
      const gy = world.heightAt(this.tail[i].x, this.tail[i].z) + rad * 0.85 + air * 0.6;
      if (this.tail[i].y < gy) {
        this.tail[i].y = gy;
        this.tdir[i].y += 0.2 * dt * 10;
        this.tdir[i].normalize();
      }
    }

    // ---- 身体管道
    this._updateTube(air);
    this._updateBulges();
    this._updateTailClub();

    // ---- 头
    const h = this.head;
    h.position.copy(this.headBase);
    _a.copy(this.headDir);
    _b.copy(this.up).addScaledVector(_a, -this.up.dot(_a)).normalize();
    _c.crossVectors(_b, _a).normalize();
    _m.makeBasis(_c, _b, _a);
    h.quaternion.setFromRotationMatrix(_m);
    this.jaw.rotation.x = (pose.jaw || 0) * 0.62;

    // ---- 四肢
    this._updateLegs(dt, pos, fx, fz, pose, vel, air, rr);

    // ---- 背棘
    this._updateSpikes();
    this._updatePlates();

    // ---- 命中胶囊
    const cap = this.cap;
    cap.head.a.copy(this.headBase).addScaledVector(this.headDir, c.headLen * 0.15);
    cap.head.b.copy(this.headBase).addScaledVector(this.headDir, c.headLen * 0.95);
    cap.neck.a.copy(this.chest);
    cap.neck.b.copy(this.headBase);
    cap.body.a.copy(this.hips);
    cap.body.b.copy(this.chest);
    cap.tail0.a.copy(this.tail[0]);
    cap.tail0.b.copy(this.tail[Math.min(2, last)]);
    cap.tail1.a.copy(this.tail[Math.min(2, last)]);
    cap.tail1.b.copy(this.tail[Math.min(5, last)]);
    cap.tail2.a.copy(this.tail[Math.min(5, last)]);
    cap.tail2.b.copy(this.tail[last]);
    cap.tail2.r = last < 5 ? 0.01 : c.tailR * 0.5;
  }

  _updateTube(air) {
    const c = this.cfg;
    const pts = this._pts || (this._pts = []);
    const vs = this._vs || (this._vs = []);
    pts.length = 0;
    vs.length = 0;
    const last = this.tailCut ? 5 : NT;
    // 断尾后剩余尾节重新映射 v
    for (let i = last; i >= 0; i--) {
      pts.push(this.tail[i]);
      vs.push((1 - i / last) * 0.38);
    }
    pts.push(this.hips, this.mid, this.chest, this.neck1, this.neck2, this.headBase);
    vs.push(0.45, 0.56, 0.68, 0.8, 0.9, 1.0);
    const n = pts.length;
    // 从头向尾做平行输运，避免扭转
    const ringS = this.ringS;
    const ringT = this.ringT;
    const ringC = this.ringC;
    const ringU = this.ringU;
    ringS[RINGS - 1].copy(this.side);
    for (let r = RINGS - 1; r >= 0; r--) {
      const v = this.ringV[r];
      let i = 0;
      while (i < n - 2 && v > vs[i + 1]) i++;
      const u = clamp((v - vs[i]) / (vs[i + 1] - vs[i]), 0, 1);
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(n - 1, i + 2)];
      const u2 = u * u;
      const u3 = u2 * u;
      const cc = ringC[r];
      cc.set(
        0.5 * (2 * p1.x + (-p0.x + p2.x) * u + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3),
        0.5 * (2 * p1.y + (-p0.y + p2.y) * u + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3),
        0.5 * (2 * p1.z + (-p0.z + p2.z) * u + (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * u2 + (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * u3)
      );
      const t = ringT[r];
      t.set(
        0.5 * (-p0.x + p2.x + 2 * (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u + 3 * (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u2),
        0.5 * (-p0.y + p2.y + 2 * (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u + 3 * (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u2),
        0.5 * (-p0.z + p2.z + 2 * (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * u + 3 * (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * u2)
      );
      if (t.lengthSq() < 1e-8) t.copy(this.fwd);
      t.normalize();
      const s = ringS[r];
      if (r === RINGS - 1) s.addScaledVector(t, -s.dot(t));
      else s.copy(ringS[r + 1]).addScaledVector(t, -ringS[r + 1].dot(t));
      if (s.lengthSq() < 1e-6) s.copy(this.side).addScaledVector(t, -this.side.dot(t));
      s.normalize();
      ringU[r].crossVectors(t, s).normalize();
    }
    const pos = this.tPos;
    for (let r = 0; r < RINGS; r++) {
      const pr = this._profile(this.ringV[r]);
      let rx = pr[0];
      let ry = pr[1];
      if (this.tailCut && this.ringV[r] < 0.06) rx = ry = c.tailR * 0.62;
      const cc = ringC[r];
      const s = ringS[r];
      const u = ringU[r];
      for (let k = 0; k < SEGW; k++) {
        const a = ((k % SEG) / SEG) * TAU;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        // 腹部略扁、背部略尖
        const yy = sa < 0 ? sa * ry * 0.86 : sa * ry;
        const i = (r * SEGW + k) * 3;
        pos[i] = cc.x + s.x * ca * rx + u.x * yy;
        pos[i + 1] = cc.y + s.y * ca * rx + u.y * yy;
        pos[i + 2] = cc.z + s.z * ca * rx + u.z * yy;
      }
    }
    this.tPosAttr.needsUpdate = true;
    this.tube.geometry.computeVertexNormals();
    if (this.tailCut) {
      this.stump.visible = true;
      this.stump.position.copy(ringC[0]);
      this.stump.quaternion.setFromUnitVectors(_a.set(0, 0, 1), _b.copy(ringT[0]).negate());
      this.stump.scale.setScalar(c.tailR * 0.6);
    } else {
      this.stump.visible = false;
    }
  }

  _updateLegs(dt, pos, fx, fz, pose, vel, air, rr) {
    const c = this.cfg;
    const world = this.world;
    const speed = vel ? Math.hypot(vel.x, vel.z) : 0;
    const moving = speed > 0.4;
    const stepDur = moving ? clamp(0.3 - speed * 0.014, 0.16, 0.3) : 0.3;
    const stepLen = (moving ? 0.75 + speed * 0.1 : 0.45) * c.scale;
    const limp = rr > 0.5 || air > 0.5;
    for (const leg of this.legs) {
      const sgn = leg.sgn;
      const wx = c.footX * sgn;
      const wz = leg.front ? c.footZF : c.footZH;
      // 关节
      const base = leg.front ? this.chest : this.hips;
      leg.A.copy(base).addScaledVector(this.side, wx * 0.72 * (leg.arm ? 0.9 : 1)).addScaledVector(this.up, leg.front ? c.bodyRy * 0.25 : -c.bodyRy * 0.35);
      if (leg.arm) {
        // 小型前肢：自然下垂并随身体摆动
        _a.copy(this.chest)
          .addScaledVector(this.fwd, c.bodyLen * 0.18 + 0.3 * c.scale + Math.sin(this.time * 2 + sgn) * 0.06)
          .addScaledVector(this.side, wx * 0.95)
          .addScaledVector(this.up, -c.bodyRy * 1.25 - (pose.arm || 0) * 0.6);
        _b.copy(this.up).multiplyScalar(-0.6).addScaledVector(this.fwd, -1);
        solveIK(leg.A, _a, leg.u, leg.l, _b, leg.B, leg.C);
        orient(leg.upper, leg.A, leg.B);
        orient(leg.lower, leg.B, leg.C);
        leg.foot.position.copy(leg.C);
        leg.foot.quaternion.copy(leg.lower.quaternion);
        continue;
      }
      // 落脚点
      // 高速冲刺时把目标点限制在腿的可达范围，减少脚掌向前漂浮。
      const lead = moving ? Math.min(stepDur * 0.62, 0.78 * c.scale / speed) : 0;
      let tx = pos.x + fx * wz + this.side.x * wx + (vel ? vel.x * lead : 0);
      let tz = pos.z + fz * wz + this.side.z * wx + (vel ? vel.z * lead : 0);
      if (limp) {
        tx = pos.x + fx * (wz + 0.3 * c.scale) + this.side.x * (wx + sgn * 0.7 * c.scale);
        tz = pos.z + fz * (wz + 0.3 * c.scale) + this.side.z * (wx + sgn * 0.7 * c.scale);
      }
      const gy = world.heightAt(tx, tz) + (air > 0.01 ? air * 0.55 : 0);
      if (!leg.init) {
        leg.init = true;
        leg.pos.set(tx, gy, tz);
      }
      if (limp) {
        leg.pos.x = damp(leg.pos.x, tx, 6, dt);
        leg.pos.z = damp(leg.pos.z, tz, 6, dt);
        leg.pos.y = damp(leg.pos.y, gy, 8, dt);
        leg.stepping = false;
      } else if (!leg.stepping) {
        const d = Math.hypot(leg.pos.x - tx, leg.pos.z - tz);
        if (d > stepLen) {
          let other = false;
          for (const o of this.legs) if (o !== leg && !o.arm && o.group !== leg.group && o.stepping) other = true;
          if (!other || d > stepLen * 2.4) {
            leg.stepping = true;
            leg.t = 0;
            leg.from.copy(leg.pos);
          }
        }
      } else {
        leg.t += dt / stepDur;
        const u = Math.min(1, leg.t);
        const e = u * u * (3 - 2 * u);
        leg.to.set(tx, gy, tz);
        leg.pos.lerpVectors(leg.from, leg.to, e);
        leg.pos.y += Math.sin(u * Math.PI) * 0.45 * c.scale;
        if (u >= 1) {
          leg.stepping = false;
          leg.pos.y = gy;
          if (this.onStep) this.onStep(leg, speed);
        }
      }
      leg.C.copy(leg.pos);
      leg.C.y += leg.r * 0.8;
      // 极向量：前肢肘向后外，后肢膝向前外
      _b.copy(this.up).multiplyScalar(0.5).addScaledVector(this.side, sgn * 0.7).addScaledVector(this.fwd, leg.front ? -0.9 : 1.0);
      solveIK(leg.A, leg.C, leg.u, leg.l, _b, leg.B, leg.C);
      orient(leg.upper, leg.A, leg.B);
      orient(leg.lower, leg.B, leg.C);
      leg.foot.position.set(leg.C.x, leg.C.y - leg.r * 0.75, leg.C.z);
      if (!leg.wing) {
        leg.foot.rotation.set(0, Math.atan2(fx, fz), 0);
      } else {
        leg.foot.visible = false;
      }
      if (leg.cap) {
        leg.cap.a.copy(leg.A);
        leg.cap.b.copy(leg.C);
      }
    }
    // 翼膜
    if (this.wings) {
      const spread = clamp(pose.wing || 0, 0, 1);
      const flap = pose.flap || 0;
      let wi = 0;
      for (const w of this.wings) {
        const leg = w.leg;
        const sgn = leg.sgn;
        const p = w.pts;
        const S = p[0];
        const E = p[1];
        const W = p[2];
        S.copy(leg.A).addScaledVector(this.up, c.bodyRy * 0.55);
        W.copy(leg.C);
        E.copy(leg.B);
        if (spread > 0.02) {
          // 展开：翼臂向外上方
          const ca = Math.cos(flap);
          const sa = Math.sin(flap);
          _a.copy(S).addScaledVector(this.side, sgn * c.span * ca).addScaledVector(this.up, c.span * sa + 0.4).addScaledVector(this.fwd, 0.5);
          W.lerp(_a, spread);
          E.copy(S).lerp(W, 0.45).addScaledVector(this.up, 0.7 * spread).addScaledVector(this.fwd, -0.5 * spread);
          for (let k = 0; k < 3; k++) {
            const th = lerp(-0.25, 1.25, k / 2);
            _b.copy(W).addScaledVector(this.side, sgn * Math.cos(th) * c.finger).addScaledVector(this.fwd, -Math.sin(th) * c.finger).addScaledVector(this.up, -0.2);
            p[3 + k].lerp(_b, spread);
          }
        }
        if (spread < 0.98) {
          // 收拢：腕部着地当“前足”，翼指向后上方折叠
          const g = 1 - spread;
          E.lerp(leg.B, g);
          for (let k = 0; k < 3; k++) {
            _b.copy(W)
              .addScaledVector(this.fwd, -(0.7 + k * 0.25) * c.finger * 0.55)
              .addScaledVector(this.up, (0.5 + k * 0.28) * c.finger * 0.55)
              .addScaledVector(this.side, sgn * 0.25 * c.finger * 0.55);
            p[3 + k].lerp(_b, g);
          }
        }
        // 翼骨与翼膜共用肩、肘、腕节点，避免飞行时骨骼还垂在地面。
        orient(leg.upper, S, E);
        orient(leg.lower, E, W);
        leg.upper.scale.y = S.distanceTo(E) / leg.u;
        leg.lower.scale.y = E.distanceTo(W) / leg.l;
        if (leg.cap) {
          leg.cap.a.copy(S);
          leg.cap.b.copy(W);
        }
        p[6].copy(S).addScaledVector(this.fwd, -c.bodyLen * 0.2).addScaledVector(this.up, -c.bodyRy * 0.4);
        p[7].copy(this.hips).addScaledVector(this.side, sgn * c.bodyRx * 0.7).addScaledVector(this.up, c.bodyRy * 0.2).addScaledVector(this.fwd, c.bodyLen * 0.12);
        const arr = w.pos;
        for (let k = 0; k < 8; k++) {
          arr[k * 3] = p[k].x;
          arr[k * 3 + 1] = p[k].y;
          arr[k * 3 + 2] = p[k].z;
        }
        w.mesh.geometry.attributes.position.needsUpdate = true;
        w.mesh.geometry.computeVertexNormals();
        // 翼尖爪：从腕部指向翼指尖端
        for (let k = 0; k < 3; k++) {
          _a.subVectors(p[3 + k], W).normalize();
          _q.setFromUnitVectors(Z, _a);
          _s.setScalar(c.wingR * 1.8);
          _m.compose(p[3 + k], _q, _s);
          this.wingClaws.setMatrixAt(wi * 3 + k, _m);
        }
        // 翼指骨：从腕部连到翼指尖，把膜撑起来
        for (let k = 0; k < 3; k++) {
          _w1.subVectors(p[3 + k], W);
          const len = _w1.length() || 0.01;
          _w1.multiplyScalar(1 / len);
          _q.setFromUnitVectors(Z, _w1);
          _s.set(1, 1, len);
          _m.compose(W, _q, _s);
          this.wingStruts.setMatrixAt(wi * 3 + k, _m);
        }
        wi++;
        if (leg.wingCap) {
          leg.wingCap.a.copy(S);
          leg.wingCap.b.copy(W);
        }
      }
      this.wingClaws.instanceMatrix.needsUpdate = true;
      this.wingStruts.instanceMatrix.needsUpdate = true;
    }
  }

  _updateSpikes() {
    const c = this.cfg;
    const n = this.spikeN;
    for (let i = 0; i < n; i++) {
      const v = this.spikeV[i];
      const r = clamp(Math.round(v * (RINGS - 1)), 0, RINGS - 1);
      const pr = this._profile(v);
      const grow = this.spikeGrow * (c.id === 'nerg' ? 1 : 1);
      const h = (0.16 + pr[1] * 0.75) * c.scale * grow * (c.id === 'nerg' ? 1.5 : 1) * (0.7 + 0.6 * hash2(i, 7));
      const w = 0.07 * c.scale + pr[1] * 0.12;
      _a.copy(this.ringC[r]).addScaledVector(this.ringU[r], pr[1] * 0.9);
      _b.copy(this.ringU[r]).addScaledVector(this.ringT[r], -0.55).normalize();
      _q.setFromUnitVectors(UP, _b);
      _s.set(w, h, w * 1.6);
      _m.compose(_a, _q, _s);
      this.spikes.setMatrixAt(i, _m);
    }
    this.spikes.instanceMatrix.needsUpdate = true;
  }

  /** 每帧把鳞片贴到管状身体表面：位置取所在环的椭圆截面，朝向跟着环的切线走 */
  _updatePlates() {
    if (!this.plates) return;
    const c = this.cfg;
    const P = this.plateP;
    const list = this.plateList;
    const d = this.world && this.world.detail ? this.world.detail.monster : 1;
    const n = Math.min(list.length, Math.max(1, Math.round(list.length * d)));
    if (this.plates.count !== n) this.plates.count = n;
    const ringC = this.ringC;
    const ringT = this.ringT;
    const ringS = this.ringS;
    const ringU = this.ringU;
    for (let i = 0; i < n; i++) {
      const p = list[i];
      // 断尾后尾尖那一段不存在了
      if (this.tailCut && p.v < 0.1) {
        _m.makeScale(0, 0, 0);
        this.plates.setMatrixAt(i, _m);
        continue;
      }
      const r = clamp(Math.round(p.v * (RINGS - 1)), 0, RINGS - 1);
      const pr = this._profile(p.v);
      const rx = pr[0];
      const ry = pr[1];
      const ca = Math.cos(p.a);
      const sa = Math.sin(p.a);
      const yy = sa < 0 ? sa * ry * 0.86 : sa * ry;
      // 椭圆外法线
      _b.copy(ringS[r]).multiplyScalar(ca / rx).addScaledVector(ringU[r], sa / ry).normalize();
      // 贴面位置（比截面略高一点，避免陷进多边形面里）
      _a.copy(ringC[r]).addScaledVector(ringS[r], ca * rx * 1.03).addScaledVector(ringU[r], yy * 1.03);
      // 尾尖方向：沿身体切线反向，并去掉法线分量
      _c.copy(ringT[r]).negate();
      _c.addScaledVector(_b, -_c.dot(_b)).normalize();
      _d.crossVectors(_b, _c);
      _m.makeBasis(_d, _b, _c);
      _q.setFromRotationMatrix(_m);
      const k = clamp(ry / c.bodyRy, 0.4, 1.1) * p.k;
      _s.set(P.size * P.wide * k, P.size * k, P.size * k);
      _m.compose(_a, _q, _s);
      this.plates.setMatrixAt(i, _m);
    }
    this.plates.instanceMatrix.needsUpdate = true;
  }

  breakHorns() {
    this.hornBroken = true;
    this.horns.visible = false;
    this.scar = 1;
  }

  cutTail() {
    this.tailCut = true;
  }

  reset() {
    this.tailCut = false;
    this.hornBroken = false;
    this.horns.visible = true;
    this.spikeGrow = 1;
    this.eyeGlow = 1;
    for (const leg of this.legs) leg.init = false;
    for (let i = 0; i <= NT; i++) this.tdir[i].set(0, 0, -1);
  }

  dispose() {
    this.scene.remove(this.group);
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.isInstancedMesh) o.dispose();
      // 材质都是每头怪自己建的（this.mat、鳞片、翼膜），不释放的话每开一次任务就漏一批
      if (o.material && o.material.dispose) o.material.dispose();
    });
  }
}
