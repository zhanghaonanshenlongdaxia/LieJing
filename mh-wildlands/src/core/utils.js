// 通用数学 / 噪声 / 几何工具
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => t * t * (3 - 2 * t);
export const smoothstep = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** 帧率无关的指数阻尼 */
export const damp = (a, b, lambda, dt) => a + (b - a) * (1 - Math.exp(-lambda * dt));
export const wrapAngle = (a) => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};
export const angleDiff = (from, to) => wrapAngle(to - from);
export const dampAngle = (a, b, lambda, dt) => a + angleDiff(a, b) * (1 - Math.exp(-lambda * dt));
export const approach = (a, b, maxDelta) => (a < b ? Math.min(a + maxDelta, b) : Math.max(a - maxDelta, b));
export const approachAngle = (a, b, maxDelta) => {
  const d = angleDiff(a, b);
  return Math.abs(d) <= maxDelta ? b : a + Math.sign(d) * maxDelta;
};

export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const randSign = () => (Math.random() < 0.5 ? -1 : 1);
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];

// 缓动
export const easeIn = (t) => t * t;
export const easeOut = (t) => 1 - (1 - t) * (1 - t);
export const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
export const easeOutBack = (t) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
/** 在 [t0,t1] 内从 0 升到 1（平滑），区间外钳制 */
export const ramp = (t, t0, t1) => smooth(clamp01((t - t0) / (t1 - t0)));
/** 梯形包络：t0→t1 升起，t1→t2 保持，t2→t3 落下 */
export const env = (t, t0, t1, t2, t3) => ramp(t, t0, t1) * (1 - ramp(t, t2, t3));
/** 钟形脉冲：在 t0 与 t1 之间鼓起，t1 时刻达到峰值 */
export const bell = (t, t0, t1) => {
  if (t <= t0 || t >= t1) return 0;
  const u = (t - t0) / (t1 - t0);
  return Math.sin(u * Math.PI);
};

// 可复现随机数
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 整数哈希 / 值噪声 / fBm
export function hash2(x, y) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
export function vnoise(x, y) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash2(xi, yi);
  const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1);
  const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 4, lac = 2, gain = 0.5) {
  let amp = 0.5;
  let f = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < oct; i++) {
    sum += amp * vnoise(x * f, y * f);
    norm += amp;
    amp *= gain;
    f *= lac;
  }
  return sum / norm;
}

// ---------- 几何 ----------
const _d1 = { x: 0, y: 0, z: 0 };
const _d2 = { x: 0, y: 0, z: 0 };

/** 点到线段最近距离的平方，可选输出最近点 */
export function pointSegDistSq(p, a, b, out) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abz = b.z - a.z;
  const apx = p.x - a.x;
  const apy = p.y - a.y;
  const apz = p.z - a.z;
  const len = abx * abx + aby * aby + abz * abz;
  let t = len > 1e-9 ? (apx * abx + apy * aby + apz * abz) / len : 0;
  t = clamp01(t);
  const cx = a.x + abx * t;
  const cy = a.y + aby * t;
  const cz = a.z + abz * t;
  if (out) out.set(cx, cy, cz);
  const dx = p.x - cx;
  const dy = p.y - cy;
  const dz = p.z - cz;
  return dx * dx + dy * dy + dz * dz;
}

/** 两条线段最近距离的平方（Ericson），可选输出两个最近点 */
export function segSegDistSq(p1, q1, p2, q2, c1, c2) {
  _d1.x = q1.x - p1.x;
  _d1.y = q1.y - p1.y;
  _d1.z = q1.z - p1.z;
  _d2.x = q2.x - p2.x;
  _d2.y = q2.y - p2.y;
  _d2.z = q2.z - p2.z;
  const rx = p1.x - p2.x;
  const ry = p1.y - p2.y;
  const rz = p1.z - p2.z;
  const a = _d1.x * _d1.x + _d1.y * _d1.y + _d1.z * _d1.z;
  const e = _d2.x * _d2.x + _d2.y * _d2.y + _d2.z * _d2.z;
  const f = _d2.x * rx + _d2.y * ry + _d2.z * rz;
  const EPS = 1e-9;
  let s = 0;
  let t = 0;
  if (a <= EPS && e <= EPS) {
    s = 0;
    t = 0;
  } else if (a <= EPS) {
    t = clamp01(f / e);
  } else {
    const c = _d1.x * rx + _d1.y * ry + _d1.z * rz;
    if (e <= EPS) {
      s = clamp01(-c / a);
    } else {
      const b = _d1.x * _d2.x + _d1.y * _d2.y + _d1.z * _d2.z;
      const denom = a * e - b * b;
      s = denom > EPS ? clamp01((b * f - c * e) / denom) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = clamp01(-c / a);
      } else if (t > 1) {
        t = 1;
        s = clamp01((b - c) / a);
      }
    }
  }
  const ax = p1.x + _d1.x * s;
  const ay = p1.y + _d1.y * s;
  const az = p1.z + _d1.z * s;
  const bx = p2.x + _d2.x * t;
  const by = p2.y + _d2.y * t;
  const bz = p2.z + _d2.z * t;
  if (c1) c1.set(ax, ay, az);
  if (c2) c2.set(bx, by, bz);
  const dx = ax - bx;
  const dy = ay - by;
  const dz = az - bz;
  return dx * dx + dy * dy + dz * dz;
}

/** 按权重随机挑选 */
export function weightedPick(items, weightFn) {
  let total = 0;
  const ws = [];
  for (const it of items) {
    const w = Math.max(0, weightFn(it));
    ws.push(w);
    total += w;
  }
  if (total <= 0) return null;
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    r -= ws[i];
    if (r <= 0) return items[i];
  }
  return items[items.length - 1];
}

/** 一维关键帧采样：keys = [[t, v], ...]，返回线性插值结果 */
export function sampleKeys(keys, t) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (t <= keys[i][0]) {
      const a = keys[i - 1];
      const b = keys[i];
      return a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0] || 1);
    }
  }
  return keys[keys.length - 1][1];
}
