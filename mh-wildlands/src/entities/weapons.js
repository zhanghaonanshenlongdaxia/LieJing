// 武器招式表：所有招式用“挥砍弧线”描述（偏航/俯仰/半径/轴心），运行时采样成姿态向量
import { lerp, clamp, DEG, easeIn, easeOut, easeInOut, easeOutCubic } from '../core/utils.js';

const EASE = { lin: (t) => t, in: easeIn, out: easeOut, inOut: easeInOut, outCubic: easeOutCubic };

// 挥砍轴心：胸口前方
const C = [0.04, 1.24, 0.1];

/** 弧线：yaw 向右为正、phi 向上为正（单位：度） */
function A(yaw0, yaw1, phi0, phi1, r0, r1, c0 = C, c1 = c0, extra) {
  return Object.assign({ yaw0, yaw1, phi0, phi1, r0, r1, c0, c1 }, extra);
}

function dirAt(yawDeg, phiDeg, out) {
  const y = yawDeg * DEG;
  const p = phiDeg * DEG;
  out[0] = Math.sin(y) * Math.cos(p);
  out[1] = Math.sin(p);
  out[2] = Math.cos(y) * Math.cos(p);
  return out;
}

const _d = [0, 0, 0];
const _d1 = [0, 0, 0];
const _d2 = [0, 0, 0];
const _e = [0, 0, 0];

/** 刃口方向：沿弧线的运动方向 */
function edgeAt(arc, s, out) {
  const a = clamp(s - 0.05, 0, 1);
  const b = clamp(s + 0.05, 0, 1);
  dirAt(lerp(arc.yaw0, arc.yaw1, a), lerp(arc.phi0, arc.phi1, a), _d1);
  dirAt(lerp(arc.yaw0, arc.yaw1, b), lerp(arc.phi0, arc.phi1, b), _d2);
  out[0] = _d2[0] - _d1[0];
  out[1] = _d2[1] - _d1[1];
  out[2] = _d2[2] - _d1[2];
  const l = Math.hypot(out[0], out[1], out[2]);
  if (l < 1e-4) {
    out[0] = 0;
    out[1] = -0.7;
    out[2] = 0.7;
  } else {
    out[0] /= l;
    out[1] /= l;
    out[2] /= l;
  }
  return out;
}

/** 收招：停在上一段弧线的终点 */
function rest(seg, t0, t1, extra) {
  const a = seg.arc;
  const still = (arc) => ({ yaw0: arc.yaw1, yaw1: arc.yaw1, phi0: arc.phi1, phi1: arc.phi1, r0: arc.r1, r1: arc.r1, c0: arc.c1, c1: arc.c1, edge: edgeAt(arc, 1, [0, 0, 0]) });
  const out = { t0, t1, hand: seg.hand, arc: still(a) };
  if (a.arc2) out.arc.arc2 = still(a.arc2);
  return Object.assign(out, extra);
}

/** 把一条弧线采样成武器位姿（写入 w）；mirror = 关于矢状面镜像 */
function arcWeapon(arc, s, w, mirror) {
  const yaw = lerp(arc.yaw0, arc.yaw1, s);
  const phi = lerp(arc.phi0, arc.phi1, s);
  dirAt(yaw, phi, _d);
  if (arc.edge) {
    _e[0] = arc.edge[0];
    _e[1] = arc.edge[1];
    _e[2] = arc.edge[2];
  } else {
    edgeAt(arc, s, _e);
  }
  const r = lerp(arc.r0, arc.r1, s);
  const m = mirror ? -1 : 1;
  w.p[0] = (lerp(arc.c0[0], arc.c1[0], s) + _d[0] * r) * m;
  w.p[1] = lerp(arc.c0[1], arc.c1[1], s) + _d[1] * r;
  w.p[2] = lerp(arc.c0[2], arc.c1[2], s) + _d[2] * r;
  w.dir[0] = _d[0] * m;
  w.dir[1] = _d[1];
  w.dir[2] = _d[2];
  w.edge[0] = _e[0] * m;
  w.edge[1] = _e[1];
  w.edge[2] = _e[2];
}

/** 把弧线采样成姿态描述（写入 out 的 wpn / wpn2 与躯干旋转） */
export function arcPose(arc, s, out, hand = 'R') {
  const yaw = lerp(arc.yaw0, arc.yaw1, s);
  const phi = lerp(arc.phi0, arc.phi1, s);

  // 躯干：跟着武器的偏航扭转，武器越低越压低重心
  const tw = clamp(yaw, -120, 120);
  const low = clamp(-phi, 0, 60) / 60;
  const up = clamp(phi, 0, 90) / 90;
  const crouch = (arc.crouch || 0) + low * 0.1;
  out.hips[0] = 0;
  out.hips[1] = 0.86 - crouch;
  out.hips[2] = (arc.hipZ || 0) + low * 0.06;
  out.hipsR[0] = 0.1 + low * 0.26 - up * 0.14;
  out.hipsR[1] = -tw * 0.2;
  out.hipsR[2] = 0;
  out.spine[0] = 0.05 + low * 0.14 - up * 0.1;
  out.spine[1] = -tw * 0.22;
  out.spine[2] = 0;
  out.chest[0] = 0.05 + low * 0.2 - up * 0.16;
  out.chest[1] = -tw * 0.3;
  out.chest[2] = 0;
  out.neck[0] = 0;
  out.neck[1] = tw * 0.2;
  out.neck[2] = 0;
  out.head[0] = -0.04;
  out.head[1] = tw * 0.3;
  out.head[2] = 0;
  const step = arc.step || 0;
  out.footL[0] = -0.2;
  out.footL[1] = 0.09;
  out.footL[2] = 0.24 + step;
  out.footL[3] = 0;
  out.footR[0] = 0.21;
  out.footR[1] = 0.09;
  out.footR[2] = -0.22 - step * 0.4;
  out.footR[3] = 0;

  if (hand === 'both') {
    arcWeapon(arc, s, out.wpn, false);
    if (arc.arc2) arcWeapon(arc.arc2, s, out.wpn2, false);
    else arcWeapon(arc, s, out.wpn2, true);
  } else if (hand === 'L') {
    arcWeapon(arc, s, out.wpn2, false);
  } else {
    arcWeapon(arc, s, out.wpn, false);
  }
  return out;
}

/** 招式在时刻 t 的姿态（调用前 out 需已填好默认持刀姿态） */
export function movePose(move, t, out) {
  const segs = move.segs;
  let seg = segs[0];
  for (let i = 0; i < segs.length; i++) {
    if (t >= segs[i].t0) seg = segs[i];
    else break;
  }
  const u = clamp((t - seg.t0) / (seg.t1 - seg.t0 || 1), 0, 1);
  if (seg.spec) {
    for (const k of ['hips', 'hipsR', 'spine', 'chest', 'neck', 'head', 'footL', 'footR', 'handL', 'handR']) {
      const a = seg.spec[k];
      if (!a) continue;
      for (let i = 0; i < a.length; i++) out[k][i] = a[i];
    }
    if (seg.spec.wpn) {
      const w = seg.spec.wpn;
      for (let i = 0; i < 3; i++) {
        out.wpn.p[i] = w.p[i];
        out.wpn.dir[i] = w.dir[i];
        out.wpn.edge[i] = w.edge[i];
      }
    }
    if (seg.spec.wpn2) {
      const w = seg.spec.wpn2;
      for (let i = 0; i < 3; i++) {
        out.wpn2.p[i] = w.p[i];
        out.wpn2.dir[i] = w.dir[i];
        out.wpn2.edge[i] = w.edge[i];
      }
    }
    if (seg.spec.grip !== undefined) out.grip = seg.spec.grip;
    return out;
  }
  const e = EASE[seg.ease || 'inOut'](u);
  return arcPose(seg.arc, e, out, seg.hand || 'R');
}

// ---------------------------------------------------------------- 大剑
const GS_OVERHEAD = {
  id: 'gs_overhead',
  name: '蓄力斩',
  segs: [
    { t0: 0, t1: 0.3, ease: 'out', arc: A(10, 0, 40, 128, 0.5, 0.48, [0.06, 1.2, 0.12], [0.04, 1.3, 0.06]) },
    { t0: 0.3, t1: 0.4, arc: A(0, 0, 128, 132, 0.48, 0.46, [0.04, 1.3, 0.06], [0.04, 1.3, 0.06], { edge: [0, 0.6, 0.8] }), charge: true },
    { t0: 0.4, t1: 0.54, ease: 'in', arc: A(0, 0, 132, -26, 0.46, 0.64, [0.04, 1.3, 0.06], [0.04, 1.12, 0.22]) },
    rest({ arc: A(0, 0, 132, -26, 0.46, 0.64, [0.04, 1.3, 0.06], [0.04, 1.12, 0.22]) }, 0.54, 0.82),
  ],
  dur: 1.04,
  nextAt: 0.8,
  cancelAt: 0.86,
  track: 0.34,
  motion: [[0.34, 0.54, 1.3]],
  stamina: 26,
  hits: [{ t0: 0.41, t1: 0.54, mv: [68, 102, 146, 195], hitstop: [0.09, 0.11, 0.14, 0.18], shake: [0.25, 0.35, 0.5, 0.7], heavy: true }],
  charge: { max: 2.2, lv: [0.45, 1.0, 1.7] },
  sfx: [[0.38, 'swing_heavy']],
  combo: { attack: 'gs_sweep', special: 'gs_rising' },
};

const GS_SWEEP = {
  id: 'gs_sweep',
  name: '横扫斩',
  segs: [
    { t0: 0, t1: 0.24, ease: 'out', arc: A(20, 118, 20, -4, 0.5, 0.5, C, [0.1, 1.22, 0.02]) },
    { t0: 0.24, t1: 0.42, ease: 'in', arc: A(118, -100, -4, -8, 0.5, 0.62, [0.1, 1.22, 0.02], [-0.02, 1.14, 0.14]) },
    rest({ arc: A(118, -100, -4, -8, 0.5, 0.62, [0.1, 1.22, 0.02], [-0.02, 1.14, 0.14]) }, 0.42, 0.66),
  ],
  dur: 0.9,
  nextAt: 0.62,
  cancelAt: 0.7,
  track: 0.22,
  motion: [[0.18, 0.42, 1.0]],
  stamina: 22,
  hits: [{ t0: 0.26, t1: 0.42, mv: 62, hitstop: 0.1, shake: 0.4, heavy: true }],
  sfx: [[0.22, 'swing_heavy']],
  combo: { attack: 'gs_rising', special: 'gs_true' },
};

const GS_RISING = {
  id: 'gs_rising',
  name: '上挑斩',
  segs: [
    { t0: 0, t1: 0.2, ease: 'out', arc: A(-20, -115, -5, -38, 0.5, 0.5, C, [-0.08, 1.15, 0.02]) },
    { t0: 0.2, t1: 0.38, ease: 'in', arc: A(-115, 75, -38, 62, 0.5, 0.62, [-0.08, 1.15, 0.02], [0.04, 1.25, 0.12]) },
    rest({ arc: A(-115, 75, -38, 62, 0.5, 0.62, [-0.08, 1.15, 0.02], [0.04, 1.25, 0.12]) }, 0.38, 0.6),
  ],
  dur: 0.84,
  nextAt: 0.56,
  cancelAt: 0.64,
  track: 0.2,
  motion: [[0.14, 0.38, 0.9]],
  stamina: 20,
  hits: [{ t0: 0.22, t1: 0.38, mv: 58, hitstop: 0.1, shake: 0.35, heavy: true }],
  sfx: [[0.18, 'swing_heavy']],
  combo: { attack: 'gs_true', special: 'gs_sweep' },
};

const GS_TRUE = {
  id: 'gs_true',
  name: '真·蓄力斩',
  segs: [
    { t0: 0, t1: 0.34, ease: 'out', arc: A(10, 0, 40, 142, 0.5, 0.48, [0.06, 1.2, 0.12], [0.04, 1.3, 0.04]) },
    { t0: 0.34, t1: 0.46, arc: A(0, 0, 142, 146, 0.48, 0.46, [0.04, 1.3, 0.04], [0.04, 1.3, 0.04], { edge: [0, 0.6, 0.8] }), charge: true },
    { t0: 0.46, t1: 0.6, ease: 'in', arc: A(0, 0, 146, -24, 0.46, 0.68, [0.04, 1.3, 0.04], [0.04, 1.1, 0.24]) },
    { t0: 0.6, t1: 0.74, ease: 'out', arc: A(0, 0, -24, -2, 0.68, 0.6, [0.04, 1.1, 0.24], [0.04, 1.22, 0.2]) },
    { t0: 0.74, t1: 0.86, ease: 'in', arc: A(0, 0, -2, -28, 0.6, 0.7, [0.04, 1.22, 0.2], [0.04, 1.08, 0.26]) },
    rest({ arc: A(0, 0, -2, -28, 0.6, 0.7, [0.04, 1.22, 0.2], [0.04, 1.08, 0.26]) }, 0.86, 1.28),
  ],
  dur: 1.5,
  nextAt: 1.2,
  cancelAt: 1.26,
  track: 0.4,
  motion: [[0.4, 0.6, 1.4], [0.7, 0.86, 0.5]],
  stamina: 38,
  hits: [
    { t0: 0.47, t1: 0.6, mv: [148, 212, 296, 408], hitstop: [0.12, 0.14, 0.18, 0.22], shake: [0.4, 0.5, 0.7, 0.9], heavy: true },
    { t0: 0.76, t1: 0.86, mv: 152, hitstop: 0.16, shake: 0.8, heavy: true },
  ],
  charge: { max: 2.2, lv: [0.45, 1.0, 1.7] },
  sfx: [[0.42, 'swing_heavy'], [0.72, 'swing_heavy']],
  combo: {},
};

// 太刀「开刃」：拔刀气刃斩。伤害与刀光颜色随气刃等级（1 青 / 2 黄 / 3 赤）变化，
// 由 hunter 里的 SHEATH_MUL / SHEATH_COLOR 决定；这里只负责动作与基础伤害。
const LS_SHEATHE = {
  id: 'ls_sheathe',
  name: '开刃斩',
  segs: [
    { t0: 0, t1: 0.16, ease: 'out', arc: A(25, 95, 30, 6, 0.42, 0.5, C, [0.1, 1.24, 0.02]) },
    { t0: 0.16, t1: 0.3, ease: 'in', arc: A(95, -95, 6, -4, 0.5, 0.62, [0.1, 1.24, 0.02], [-0.02, 1.16, 0.12], { edge: [0, -1, 0] }) },
    { t0: 0.3, t1: 0.42, ease: 'out', arc: A(-95, -20, -4, 2, 0.62, 0.5, [-0.02, 1.16, 0.12], [0.06, 1.22, 0.04]) },
    rest({ arc: A(-20, -20, 2, 2, 0.5, 0.5, [0.06, 1.22, 0.04]) }, 0.42, 0.6),
  ],
  dur: 0.72,
  nextAt: 0.42,
  cancelAt: 0.48,
  track: 0.2,
  motion: [[0.12, 0.3, 1.1]],
  stamina: 10,
  spiritCost: 1,
  hits: [{ t0: 0.16, t1: 0.3, mv: 44, hitstop: 0.1, shake: 0.4, spirit: true }],
  sfx: [[0.14, 'swing_heavy']],
  combo: { attack: 'ls2', special: 'ls_sheathe' },
};

// 双刀「搓背」：按住攻击键蓄势，松开时按摇杆方向选从头到尾（下拉）还是从尾到头（上撩）。
const DB_DRAG_HEAD = {
  id: 'db_drag_head',
  name: '搓背·头到尾',
  segs: [
    { t0: 0, t1: 0.18, ease: 'out', arc: A(60, 95, 55, 20, 0.44, 0.5, [0.1, 1.24, 0.02]) },
    { t0: 0.18, t1: 0.34, ease: 'in', arc: A(95, -20, 20, -30, 0.5, 0.62, [0.1, 1.24, 0.02], [-0.02, 1.14, 0.14]) },
    { t0: 0.34, t1: 0.48, ease: 'out', arc: A(-20, -70, -30, -55, 0.62, 0.5, [-0.02, 1.14, 0.14], [0.04, 1.2, 0.06]) },
    rest({ arc: A(-70, -70, -55, -55, 0.5, 0.5, [0.04, 1.2, 0.06]) }, 0.48, 0.66),
  ],
  dur: 0.78,
  nextAt: 0.48,
  cancelAt: 0.54,
  track: 0.16,
  motion: [[0.1, 0.34, 1.3]],
  stamina: 12,
  hits: [{ t0: 0.18, t1: 0.34, mv: 37, hitstop: 0.1, shake: 0.45, heavy: true }],
  sfx: [[0.16, 'swing_heavy']],
  combo: { attack: 'db1', special: 'dbDemon' },
};

const DB_DRAG_TAIL = {
  id: 'db_drag_tail',
  name: '搓背·尾到头',
  segs: [
    { t0: 0, t1: 0.18, ease: 'out', arc: A(-60, -95, -40, -12, 0.44, 0.5, [0.1, 1.24, 0.02]) },
    { t0: 0.18, t1: 0.34, ease: 'in', arc: A(-95, 25, -12, 34, 0.5, 0.62, [0.1, 1.24, 0.02], [-0.02, 1.14, 0.14]) },
    { t0: 0.34, t1: 0.48, ease: 'out', arc: A(25, 70, 34, 52, 0.62, 0.5, [-0.02, 1.14, 0.14], [0.04, 1.2, 0.06]) },
    rest({ arc: A(70, 70, 52, 52, 0.5, 0.5, [0.04, 1.2, 0.06]) }, 0.48, 0.66),
  ],
  dur: 0.78,
  nextAt: 0.48,
  cancelAt: 0.54,
  track: 0.16,
  motion: [[0.1, 0.34, 1.3]],
  stamina: 12,
  hits: [{ t0: 0.18, t1: 0.34, mv: 37, hitstop: 0.1, shake: 0.45, heavy: true }],
  sfx: [[0.16, 'swing_heavy']],
  combo: { attack: 'db1', special: 'dbDemon' },
};

// 大剑三段蓄力斩：按住攻击键把大剑拖在身后地上蓄力，松手砍出一段。
// 第 1、2 段最多蓄 2 层，第 3 段（真·蓄力斩）能蓄 3 层。
// hits[].mv 按蓄力层数取值（0 起算），层数越高伤害越高。
const GS_SEG1 = {
  id: 'gs_seg1',
  name: '蓄力斩·一段',
  segs: [
    { t0: 0, t1: 0.18, ease: 'out', arc: A(-18, -30, -38, -26, 0.5, 0.52, [-0.08, 0.5, -0.45], [-0.04, 0.7, -0.3]) },
    { t0: 0.18, t1: 0.36, ease: 'in', arc: A(-30, 96, -26, 52, 0.52, 0.6, [-0.04, 0.7, -0.3], [0.04, 1.26, 0.1]) },
    { t0: 0.36, t1: 0.5, ease: 'out', arc: A(96, 120, 52, 20, 0.6, 0.54, [0.04, 1.26, 0.1], [0.04, 1.18, 0.14], { edge: [0, -1, 0] }) },
    rest({ arc: A(120, 120, 20, 20, 0.54, 0.54, [0.04, 1.18, 0.14]) }, 0.5, 0.74),
  ],
  dur: 0.92,
  nextAt: 0.72,
  cancelAt: 0.78,
  track: 0.3,
  motion: [[0.16, 0.36, 1.5]],
  stamina: 22,
  hits: [{ t0: 0.18, t1: 0.36, mv: [0, 86, 132], hitstop: [0.1, 0.12, 0.15], shake: [0.3, 0.4, 0.55], heavy: true }],
  sfx: [[0.16, 'swing_heavy']],
  combo: { attack: 'gs_seg2', special: 'gs_sweep' },
};

const GS_SEG2 = {
  id: 'gs_seg2',
  name: '蓄力斩·二段',
  segs: [
    { t0: 0, t1: 0.16, ease: 'out', arc: A(24, 40, 34, 20, 0.5, 0.52, [0.06, 1.2, -0.1], [0.04, 1.3, 0.02]) },
    { t0: 0.16, t1: 0.34, ease: 'in', arc: A(40, -96, 20, 44, 0.52, 0.62, [0.04, 1.3, 0.02], [-0.04, 1.1, 0.24]) },
    { t0: 0.34, t1: 0.48, ease: 'out', arc: A(-96, -116, 44, 12, 0.62, 0.54, [-0.04, 1.1, 0.24], [-0.02, 1.06, 0.3], { edge: [0, -1, 0] }) },
    rest({ arc: A(-116, -116, 12, 12, 0.54, 0.54, [-0.02, 1.06, 0.3]) }, 0.48, 0.72),
  ],
  dur: 0.9,
  nextAt: 0.7,
  cancelAt: 0.76,
  track: 0.28,
  motion: [[0.14, 0.34, 1.4]],
  stamina: 24,
  hits: [{ t0: 0.16, t1: 0.34, mv: [0, 120, 178], hitstop: [0.11, 0.13, 0.16], shake: [0.35, 0.45, 0.6], heavy: true }],
  sfx: [[0.14, 'swing_heavy']],
  combo: { attack: 'gs_true', special: 'gs_sweep' },
};

const TACKLE_SPEC = {
  hips: [-0.04, 0.74, 0.14],
  hipsR: [0.55, -0.4, 0],
  spine: [0.2, -0.15, 0],
  chest: [0.15, -0.25, 0],
  neck: [-0.2, 0.3, 0],
  head: [-0.3, 0.35, 0],
  footL: [-0.2, 0.09, 0.46],
  footR: [0.22, 0.09, -0.42],
  wpn: { p: [0.34, 0.92, -0.22], dir: [0.45, 0.35, -0.82], edge: [0, -1, 0] },
  grip: 0,
};

const GS_TACKLE = {
  id: 'gs_tackle',
  name: '肩撞',
  segs: [
    { t0: 0, t1: 0.12, spec: TACKLE_SPEC },
    { t0: 0.12, t1: 0.42, spec: TACKLE_SPEC },
    { t0: 0.42, t1: 0.6, spec: TACKLE_SPEC },
  ],
  dur: 0.62,
  nextAt: 0.42,
  cancelAt: 0.46,
  track: 0.1,
  motion: [[0.04, 0.4, 3.4]],
  stamina: 18,
  armor: [0.02, 0.42],
  hits: [{ t0: 0.1, t1: 0.36, body: true, blunt: true, mv: 36, hitstop: 0.08, shake: 0.3 }],
  sfx: [[0.04, 'roll']],
  combo: { attack: 'gs_overhead', special: 'gs_sweep' },
};

// ---------------------------------------------------------------- 太刀
const LS1 = {
  id: 'ls1',
  name: '纵斩',
  segs: [
    { t0: 0, t1: 0.15, ease: 'out', arc: A(5, 0, 45, 120, 0.5, 0.46, [0.04, 1.2, 0.12], [0.03, 1.3, 0.05]) },
    { t0: 0.15, t1: 0.28, ease: 'in', arc: A(0, 0, 120, -30, 0.46, 0.62, [0.03, 1.3, 0.05], [0.03, 1.14, 0.2]) },
    rest({ arc: A(0, 0, 120, -30, 0.46, 0.62, [0.03, 1.3, 0.05], [0.03, 1.14, 0.2]) }, 0.28, 0.44),
  ],
  dur: 0.62,
  nextAt: 0.32,
  cancelAt: 0.38,
  track: 0.14,
  motion: [[0.1, 0.28, 0.9]],
  stamina: 11,
  hits: [{ t0: 0.16, t1: 0.28, mv: 28, hitstop: 0.06, shake: 0.18 }],
  sfx: [[0.14, 'swing_light']],
  combo: { attack: 'ls2', special: 'sp1' },
};

const LS2 = {
  id: 'ls2',
  name: '横斩',
  segs: [
    { t0: 0, t1: 0.13, ease: 'out', arc: A(-10, -110, 15, 8, 0.48, 0.5, C, [-0.08, 1.22, 0.04]) },
    { t0: 0.13, t1: 0.26, ease: 'in', arc: A(-110, 95, 8, -4, 0.5, 0.6, [-0.08, 1.22, 0.04], [0.02, 1.18, 0.14]) },
    rest({ arc: A(-110, 95, 8, -4, 0.5, 0.6, [-0.08, 1.22, 0.04], [0.02, 1.18, 0.14]) }, 0.26, 0.42),
  ],
  dur: 0.6,
  nextAt: 0.3,
  cancelAt: 0.36,
  track: 0.12,
  motion: [[0.08, 0.26, 0.8]],
  stamina: 11,
  hits: [{ t0: 0.14, t1: 0.26, mv: 26, hitstop: 0.06, shake: 0.18 }],
  sfx: [[0.12, 'swing_light']],
  combo: { attack: 'ls3', special: 'sp2' },
};

const LS3 = {
  id: 'ls3',
  name: '上挑斩',
  segs: [
    { t0: 0, t1: 0.13, ease: 'out', arc: A(70, 95, 0, -40, 0.48, 0.5, C, [0.08, 1.18, 0.04]) },
    { t0: 0.13, t1: 0.27, ease: 'in', arc: A(95, -45, -40, 65, 0.5, 0.6, [0.08, 1.18, 0.04], [0, 1.26, 0.12]) },
    rest({ arc: A(95, -45, -40, 65, 0.5, 0.6, [0.08, 1.18, 0.04], [0, 1.26, 0.12]) }, 0.27, 0.44),
  ],
  dur: 0.62,
  nextAt: 0.31,
  cancelAt: 0.38,
  track: 0.12,
  motion: [[0.08, 0.27, 0.8]],
  stamina: 11,
  hits: [{ t0: 0.14, t1: 0.27, mv: 28, hitstop: 0.06, shake: 0.18 }],
  sfx: [[0.12, 'swing_light']],
  combo: { attack: 'ls4', special: 'sp3' },
};

const LS4 = {
  id: 'ls4',
  name: '回旋斩',
  segs: [
    { t0: 0, t1: 0.2, ease: 'out', arc: A(0, -170, 30, 100, 0.48, 0.46, C, [0, 1.3, 0]) },
    { t0: 0.2, t1: 0.36, ease: 'in', arc: A(-170, 10, 100, -30, 0.46, 0.64, [0, 1.3, 0], [0.03, 1.12, 0.22]) },
    rest({ arc: A(-170, 10, 100, -30, 0.46, 0.64, [0, 1.3, 0], [0.03, 1.12, 0.22]) }, 0.36, 0.6),
  ],
  dur: 0.86,
  nextAt: 0.56,
  cancelAt: 0.64,
  track: 0.18,
  motion: [[0.14, 0.36, 1.3]],
  stamina: 14,
  hits: [{ t0: 0.21, t1: 0.36, mv: 42, hitstop: 0.09, shake: 0.3 }],
  sfx: [[0.18, 'swing_light']],
  combo: { special: 'sp1' },
};

const SP1 = {
  id: 'sp1',
  name: '气刃斩一',
  spirit: true,
  segs: [
    { t0: 0, t1: 0.2, ease: 'out', arc: A(15, 120, 15, 0, 0.5, 0.5, C, [0.1, 1.24, 0.02]) },
    { t0: 0.2, t1: 0.34, ease: 'in', arc: A(120, -110, 0, -6, 0.5, 0.64, [0.1, 1.24, 0.02], [-0.02, 1.14, 0.14]) },
    rest({ arc: A(120, -110, 0, -6, 0.5, 0.64, [0.1, 1.24, 0.02], [-0.02, 1.14, 0.14]) }, 0.34, 0.5),
  ],
  dur: 0.66,
  nextAt: 0.38,
  cancelAt: 0.44,
  track: 0.18,
  motion: [[0.14, 0.34, 1.0]],
  stamina: 12,
  spiritCost: 1,
  hits: [{ t0: 0.21, t1: 0.34, mv: 37, hitstop: 0.08, shake: 0.3 }],
  sfx: [[0.19, 'swing_heavy']],
  combo: { attack: 'ls2', special: 'sp2' },
};

const SP2 = {
  id: 'sp2',
  name: '气刃斩二',
  spirit: true,
  segs: [
    { t0: 0, t1: 0.18, ease: 'out', arc: A(-15, -115, -5, -30, 0.5, 0.5, C, [-0.1, 1.18, 0.02]) },
    { t0: 0.18, t1: 0.32, ease: 'in', arc: A(-115, 100, -30, 40, 0.5, 0.64, [-0.1, 1.18, 0.02], [0.04, 1.26, 0.12]) },
    rest({ arc: A(-115, 100, -30, 40, 0.5, 0.64, [-0.1, 1.18, 0.02], [0.04, 1.26, 0.12]) }, 0.32, 0.48),
  ],
  dur: 0.66,
  nextAt: 0.36,
  cancelAt: 0.42,
  track: 0.16,
  motion: [[0.12, 0.32, 0.9]],
  stamina: 12,
  spiritCost: 1,
  hits: [{ t0: 0.19, t1: 0.32, mv: 39, hitstop: 0.08, shake: 0.3 }],
  sfx: [[0.17, 'swing_heavy']],
  combo: { attack: 'ls3', special: 'sp3' },
};

const SP3 = {
  id: 'sp3',
  name: '气刃斩三',
  spirit: true,
  segs: [
    { t0: 0, t1: 0.26, ease: 'out', arc: A(10, 150, 20, 10, 0.5, 0.5, C, [0.1, 1.26, 0]) },
    { t0: 0.26, t1: 0.44, ease: 'in', arc: A(150, -150, 10, 5, 0.5, 0.66, [0.1, 1.26, 0], [0, 1.2, 0.1]) },
    { t0: 0.44, t1: 0.52, ease: 'out', arc: A(-150, 0, 5, 125, 0.66, 0.48, [0, 1.2, 0.1], [0.03, 1.32, 0.04]) },
    { t0: 0.52, t1: 0.64, ease: 'in', arc: A(0, 0, 125, -30, 0.48, 0.66, [0.03, 1.32, 0.04], [0.03, 1.12, 0.22]) },
    rest({ arc: A(0, 0, 125, -30, 0.48, 0.66, [0.03, 1.32, 0.04], [0.03, 1.12, 0.22]) }, 0.64, 0.92),
  ],
  dur: 1.16,
  nextAt: 0.9,
  cancelAt: 0.98,
  track: 0.24,
  motion: [[0.2, 0.44, 0.9], [0.5, 0.64, 0.9]],
  stamina: 16,
  spiritCost: 1,
  spiritUp: true,
  hits: [
    { t0: 0.27, t1: 0.44, mv: 44, hitstop: 0.09, shake: 0.35 },
    { t0: 0.53, t1: 0.64, mv: 64, hitstop: 0.14, shake: 0.6, heavy: true },
  ],
  sfx: [[0.24, 'swing_heavy'], [0.5, 'swing_heavy']],
  combo: { attack: 'ls4' },
};

const FORESIGHT_SPEC = {
  hips: [0, 0.7, -0.05],
  hipsR: [0.35, 0.5, 0],
  spine: [0.15, 0.2, 0],
  chest: [0.1, 0.25, 0],
  neck: [0, -0.3, 0],
  head: [-0.1, -0.4, 0],
  footL: [-0.22, 0.09, 0.36],
  footR: [0.25, 0.09, -0.36],
  wpn: { p: [-0.2, 0.86, 0.1], dir: [-0.35, 0.25, -0.9], edge: [0, -1, 0] },
  grip: 1,
};

const LS_FORESIGHT = {
  id: 'ls_foresight',
  name: '见切斩',
  spirit: true,
  segs: [
    { t0: 0, t1: 0.34, spec: FORESIGHT_SPEC },
    { t0: 0.34, t1: 0.5, ease: 'out', arc: A(-20, -120, 0, -20, 0.5, 0.5, C, [-0.08, 1.15, 0.04]) },
    { t0: 0.5, t1: 0.66, ease: 'in', arc: A(-120, 110, -20, 50, 0.5, 0.64, [-0.08, 1.15, 0.04], [0.04, 1.28, 0.12]) },
    rest({ arc: A(-120, 110, -20, 50, 0.5, 0.64, [-0.08, 1.15, 0.04], [0.04, 1.28, 0.12]) }, 0.66, 0.82),
  ],
  dur: 1.05,
  nextAt: 0.8,
  cancelAt: 0.86,
  track: 0.5,
  motion: [[0, 0.34, -0.7], [0.46, 0.66, 1.5]],
  stamina: 18,
  iframe: [0.02, 0.5],
  hits: [{ t0: 0.51, t1: 0.66, mv: 68, hitstop: 0.12, shake: 0.5, heavy: true }],
  sfx: [[0.48, 'swing_heavy']],
  combo: { attack: 'ls4', special: 'sp1' },
};

// ---------------------------------------------------------------- 双刀
const DB1 = {
  id: 'db1',
  name: '右斩',
  segs: [
    { t0: 0, t1: 0.08, ease: 'out', hand: 'R', arc: A(60, 85, 40, 50, 0.42, 0.42, [0.1, 1.22, 0.06]) },
    { t0: 0.08, t1: 0.2, ease: 'in', hand: 'R', arc: A(85, -60, 50, -25, 0.42, 0.5, [0.1, 1.22, 0.06], [0.06, 1.12, 0.14]) },
    rest({ hand: 'R', arc: A(85, -60, 50, -25, 0.42, 0.5, [0.1, 1.22, 0.06], [0.06, 1.12, 0.14]) }, 0.2, 0.3),
  ],
  dur: 0.38,
  nextAt: 0.2,
  cancelAt: 0.26,
  track: 0.08,
  motion: [[0.04, 0.2, 0.55]],
  stamina: 5,
  hits: [{ t0: 0.09, t1: 0.2, mv: 11, hitstop: 0.035, shake: 0.1 }],
  sfx: [[0.07, 'swing_light']],
  combo: { attack: 'db2', special: 'dbFlurry' },
};

const DB2 = {
  id: 'db2',
  name: '左斩',
  segs: [
    { t0: 0, t1: 0.08, ease: 'out', hand: 'L', arc: A(-60, -85, 40, 50, 0.42, 0.42, [-0.1, 1.22, 0.06]) },
    { t0: 0.08, t1: 0.2, ease: 'in', hand: 'L', arc: A(-85, 60, 50, -25, 0.42, 0.5, [-0.1, 1.22, 0.06], [-0.06, 1.12, 0.14]) },
    rest({ hand: 'L', arc: A(-85, 60, 50, -25, 0.42, 0.5, [-0.1, 1.22, 0.06], [-0.06, 1.12, 0.14]) }, 0.2, 0.3),
  ],
  dur: 0.38,
  nextAt: 0.2,
  cancelAt: 0.26,
  track: 0.08,
  motion: [[0.04, 0.2, 0.55]],
  stamina: 5,
  hits: [{ t0: 0.09, t1: 0.2, mv: 11, hitstop: 0.035, shake: 0.1 }],
  sfx: [[0.07, 'swing_light']],
  combo: { attack: 'db3', special: 'dbFlurry' },
};

const DB3 = {
  id: 'db3',
  name: '交叉斩',
  segs: [
    { t0: 0, t1: 0.08, ease: 'out', hand: 'both', arc: A(80, 95, 45, 55, 0.42, 0.42, [0.1, 1.24, 0.04]), arc2: A(-80, -95, 45, 55, 0.42, 0.42, [-0.1, 1.24, 0.04]) },
    {
      t0: 0.08,
      t1: 0.21,
      ease: 'in',
      hand: 'both',
      arc: A(95, -70, 55, -30, 0.42, 0.54, [0.1, 1.24, 0.04], [0.02, 1.1, 0.16]),
      arc2: A(-95, 70, 55, -30, 0.42, 0.54, [-0.1, 1.24, 0.04], [-0.02, 1.1, 0.16]),
    },
    rest({ hand: 'both', arc: A(95, -70, 55, -30, 0.42, 0.54, [0.1, 1.24, 0.04], [0.02, 1.1, 0.16]), arc2: A(-95, 70, 55, -30, 0.42, 0.54, [-0.1, 1.24, 0.04], [-0.02, 1.1, 0.16]) }, 0.21, 0.32),
  ],
  dur: 0.4,
  nextAt: 0.22,
  cancelAt: 0.28,
  track: 0.08,
  motion: [[0.04, 0.21, 0.6]],
  stamina: 6,
  hits: [{ t0: 0.09, t1: 0.21, mv: 16, hitstop: 0.045, shake: 0.14 }],
  sfx: [[0.07, 'swing_light']],
  combo: { attack: 'db4', special: 'dbFlurry' },
};

const DB4 = {
  id: 'db4',
  name: '双突刺',
  segs: [
    { t0: 0, t1: 0.08, ease: 'out', hand: 'both', arc: A(0, 0, 0, 0, 0.34, 0.34, [0.16, 1.14, 0.02], [0.16, 1.14, 0.02], { edge: [0, -1, 0] }), arc2: A(0, 0, 0, 0, 0.34, 0.34, [-0.16, 1.14, 0.02], [-0.16, 1.14, 0.02], { edge: [0, -1, 0] }) },
    {
      t0: 0.08,
      t1: 0.18,
      ease: 'in',
      hand: 'both',
      arc: A(0, 0, 0, 0, 0.34, 0.66, [0.16, 1.14, 0.02], [0.1, 1.2, 0.14], { edge: [0, -1, 0] }),
      arc2: A(0, 0, 0, 0, 0.34, 0.66, [-0.16, 1.14, 0.02], [-0.1, 1.2, 0.14], { edge: [0, -1, 0] }),
    },
    rest({ hand: 'both', arc: A(0, 0, 0, 0, 0.34, 0.66, [0.16, 1.14, 0.02], [0.1, 1.2, 0.14], { edge: [0, -1, 0] }), arc2: A(0, 0, 0, 0, 0.34, 0.66, [-0.16, 1.14, 0.02], [-0.1, 1.2, 0.14], { edge: [0, -1, 0] }) }, 0.18, 0.3),
  ],
  dur: 0.4,
  nextAt: 0.22,
  cancelAt: 0.28,
  track: 0.08,
  motion: [[0.04, 0.18, 0.8]],
  stamina: 6,
  hits: [{ t0: 0.08, t1: 0.19, mv: 14, hitstop: 0.045, shake: 0.14 }],
  sfx: [[0.06, 'swing_light']],
  combo: { attack: 'db5', special: 'dbFlurry' },
};

const DB5 = {
  id: 'db5',
  name: '回旋斩',
  segs: [
    { t0: 0, t1: 0.09, ease: 'out', hand: 'both', arc: A(100, 115, 5, 10, 0.42, 0.42, [0.1, 1.2, 0.02]), arc2: A(-100, -115, 5, 10, 0.42, 0.42, [-0.1, 1.2, 0.02]) },
    {
      t0: 0.09,
      t1: 0.24,
      ease: 'in',
      hand: 'both',
      arc: A(115, -110, 10, 0, 0.42, 0.54, [0.1, 1.2, 0.02], [0.02, 1.16, 0.12]),
      arc2: A(-115, 110, 10, 0, 0.42, 0.54, [-0.1, 1.2, 0.02], [-0.02, 1.16, 0.12]),
    },
    rest({ hand: 'both', arc: A(115, -110, 10, 0, 0.42, 0.54, [0.1, 1.2, 0.02], [0.02, 1.16, 0.12]), arc2: A(-115, 110, 10, 0, 0.42, 0.54, [-0.1, 1.2, 0.02], [-0.02, 1.16, 0.12]) }, 0.24, 0.36),
  ],
  dur: 0.46,
  nextAt: 0.27,
  cancelAt: 0.33,
  track: 0.09,
  motion: [[0.05, 0.24, 0.7]],
  stamina: 6,
  hits: [{ t0: 0.1, t1: 0.24, mv: 14, hitstop: 0.045, shake: 0.14 }],
  sfx: [[0.08, 'swing_spin']],
  combo: { attack: 'db6', special: 'dbFlurry' },
};

const DB6 = {
  id: 'db6',
  name: '升龙斩',
  segs: [
    { t0: 0, t1: 0.1, ease: 'out', hand: 'both', arc: A(10, 20, -45, -50, 0.42, 0.42, [0.1, 1.12, 0.06]), arc2: A(-10, -20, -45, -50, 0.42, 0.42, [-0.1, 1.12, 0.06]) },
    {
      t0: 0.1,
      t1: 0.24,
      ease: 'in',
      hand: 'both',
      arc: A(20, -10, -50, 65, 0.42, 0.56, [0.1, 1.12, 0.06], [0.06, 1.3, 0.1]),
      arc2: A(-20, 10, -50, 65, 0.42, 0.56, [-0.1, 1.12, 0.06], [-0.06, 1.3, 0.1]),
    },
    rest({ hand: 'both', arc: A(20, -10, -50, 65, 0.42, 0.56, [0.1, 1.12, 0.06], [0.06, 1.3, 0.1]), arc2: A(-20, 10, -50, 65, 0.42, 0.56, [-0.1, 1.12, 0.06], [-0.06, 1.3, 0.1]) }, 0.24, 0.38),
  ],
  dur: 0.52,
  nextAt: 0.3,
  cancelAt: 0.36,
  track: 0.1,
  motion: [[0.06, 0.24, 0.9]],
  stamina: 7,
  hits: [{ t0: 0.11, t1: 0.24, mv: 19, hitstop: 0.06, shake: 0.2 }],
  sfx: [[0.09, 'swing_light']],
  combo: { attack: 'db1', special: 'dbFlurry' },
};

function makeFlurry() {
  const segs = [];
  const hits = [];
  const sfx = [];
  const N = 6;
  for (let i = 0; i < N; i++) {
    const t = 0.1 + i * 0.14;
    const s = i % 2 === 0 ? 1 : -1;
    const hand = s > 0 ? 'R' : 'L';
    segs.push({ t0: t, t1: t + 0.07, hand, ease: 'out', arc: A(70 * s, 110 * s, 30, 45, 0.4, 0.4, [0.08 * s, 1.24, 0.04]) });
    segs.push({ t0: t + 0.07, t1: t + 0.14, hand, ease: 'in', arc: A(110 * s, -70 * s, 45, -25, 0.4, 0.52, [0.08 * s, 1.24, 0.04], [0.04 * s, 1.12, 0.16]) });
    hits.push({ t0: t + 0.07, t1: t + 0.14, mv: 9, hitstop: 0.02, shake: 0.08 });
    sfx.push([t + 0.05, 'swing_spin']);
  }
  const t = 0.1 + N * 0.14;
  segs.push({ t0: t, t1: t + 0.12, hand: 'both', ease: 'out', arc: A(80, 100, 20, 60, 0.42, 0.42, [0.1, 1.26, 0.04]), arc2: A(-80, -100, 20, 60, 0.42, 0.42, [-0.1, 1.26, 0.04]) });
  const fin = {
    hand: 'both',
    arc: A(100, -80, 60, -30, 0.42, 0.6, [0.1, 1.26, 0.04], [0, 1.12, 0.18]),
    arc2: A(-100, 80, 60, -30, 0.42, 0.6, [-0.1, 1.26, 0.04], [0, 1.12, 0.18]),
  };
  segs.push({ t0: t + 0.12, t1: t + 0.26, ease: 'in', ...fin });
  segs.push(rest(fin, t + 0.26, t + 0.42));
  hits.push({ t0: t + 0.13, t1: t + 0.26, mv: 29, hitstop: 0.1, shake: 0.4, heavy: true });
  sfx.push([t + 0.1, 'swing_heavy']);
  return {
    id: 'dbFlurry',
    name: '乱舞',
    segs,
    hits,
    sfx,
    dur: t + 0.62,
    nextAt: t + 0.38,
    cancelAt: t + 0.44,
    track: 0.9,
    motion: [[0, t + 0.2, 2.4]],
    stamina: 18,
    demonOnly: true,
    combo: { attack: 'db1' },
  };
}

export const MOVES = {
  gs_overhead: GS_OVERHEAD,
  gs_sweep: GS_SWEEP,
  gs_rising: GS_RISING,
  gs_true: GS_TRUE,
  gs_seg1: GS_SEG1,
  gs_seg2: GS_SEG2,
  gs_tackle: GS_TACKLE,
  ls1: LS1,
  ls2: LS2,
  ls3: LS3,
  ls4: LS4,
  sp1: SP1,
  sp2: SP2,
  sp3: SP3,
  ls_foresight: LS_FORESIGHT,
  ls_sheathe: LS_SHEATHE,
  db_drag_head: DB_DRAG_HEAD,
  db_drag_tail: DB_DRAG_TAIL,
  db1: DB1,
  db2: DB2,
  db3: DB3,
  db4: DB4,
  db5: DB5,
  db6: DB6,
  dbFlurry: makeFlurry(),
};

for (const id in MOVES) {
  const m = MOVES[id];
  // 双持的第二条弧线挂在 arc 上
  for (const s of m.segs) {
    if (s.arc2) {
      s.arc = Object.assign({}, s.arc, { arc2: s.arc2 });
      delete s.arc2;
    }
  }
  m.hitDone = m.hits.map(() => false);
  m.sfxDone = m.sfx.map(() => false);
}
