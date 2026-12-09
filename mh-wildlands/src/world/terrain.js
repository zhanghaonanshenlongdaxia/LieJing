// 地形：高度网格、区域（营地/湖/斗技场/巢穴）、地表着色、高度与遮罩贴图
import * as THREE from 'three';
import { clamp, lerp, smoothstep, fbm, vnoise, hash2 } from '../core/utils.js';

export const WORLD_SIZE = 520;
export const HALF = WORLD_SIZE / 2;
export const GRID = 260;
export const CELL = WORLD_SIZE / GRID;
export const PLAY_RADIUS = 196;
export const WATER_Y = 2.0;

// 区域布局（+Z 为南，营地在南侧，猎场向北展开）
export const CAMP = { x: 0, z: 164, r: 24 };
export const LAKE = { x: -74, z: 62, r: 40 };
export const ARENAS = [
  { id: 'A', x: 52, z: 74, r: 36 },
  { id: 'B', x: -98, z: -18, r: 40 },
  { id: 'C', x: 98, z: -92, r: 46 },
  { id: 'D', x: -8, z: -150, r: 42, nest: true },
];

// 野外食草点（浆果丛）：怪物饿了会走到这里进食
export const FOOD_SPOTS = [
  { x: 28, z: 108, r: 4 },
  { x: 78, z: 46, r: 4 },
  { x: -60, z: 26, r: 4.5 },
  { x: -122, z: -34, r: 4.5 },
  { x: 76, z: -66, r: 4 },
  { x: -34, z: -124, r: 4.5 },
  { x: 18, z: -160, r: 4 },
  { x: -96, z: -104, r: 4 },
];

function baseH(x, z) {
  return (
    9 +
    (fbm(x * 0.0065 + 11.3, z * 0.0065 - 4.7, 5) - 0.35) * 30 +
    (fbm(x * 0.031 + 3.1, z * 0.031 + 7.9, 3) - 0.5) * 3.2
  );
}

const FLATS = [...ARENAS, { ...CAMP, camp: true }].map((a) => ({ ...a, h: baseH(a.x, a.z) }));

function rawHeight(x, z) {
  let h = baseH(x, z);
  for (const a of FLATS) {
    const d = Math.hypot(x - a.x, z - a.z);
    if (d < a.r) h = lerp(h, a.h, smoothstep(a.r, a.r * 0.6, d));
  }
  {
    const d = Math.hypot(x - LAKE.x, z - LAKE.z);
    if (d < LAKE.r) h = lerp(h, WATER_Y - 3.4, smoothstep(LAKE.r, LAKE.r * 0.3, d));
  }
  const r = Math.hypot(x, z);
  if (r > 186) {
    const e = smoothstep(186, 250, r);
    h += e * e * 78 + e * fbm(x * 0.021 + 50, z * 0.021 + 50, 3) * 28;
  }
  return h;
}

export class Terrain {
  constructor() {
    const N = GRID + 1;
    this.N = N;
    this.heights = new Float32Array(N * N);
    for (let iz = 0; iz < N; iz++) {
      const z = -HALF + iz * CELL;
      for (let ix = 0; ix < N; ix++) {
        const x = -HALF + ix * CELL;
        this.heights[iz * N + ix] = rawHeight(x, z);
      }
    }
  }

  /** 与渲染网格三角剖分完全一致的高度插值 */
  heightAt(x, z) {
    const N = this.N;
    let fx = (x + HALF) / CELL;
    let fz = (z + HALF) / CELL;
    fx = clamp(fx, 0, GRID - 1e-4);
    fz = clamp(fz, 0, GRID - 1e-4);
    const ix = fx | 0;
    const iz = fz | 0;
    const tx = fx - ix;
    const tz = fz - iz;
    const i = iz * N + ix;
    const H = this.heights;
    const h00 = H[i];
    const h10 = H[i + 1];
    const h01 = H[i + N];
    const h11 = H[i + N + 1];
    if (tx + tz <= 1) return h00 + (h10 - h00) * tx + (h01 - h00) * tz;
    return h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
  }

  normalAt(x, z, out) {
    const s = CELL;
    const hx = this.heightAt(x + s, z) - this.heightAt(x - s, z);
    const hz = this.heightAt(x, z + s) - this.heightAt(x, z - s);
    out.set(-hx / (2 * s), 1, -hz / (2 * s)).normalize();
    return out;
  }

  slopeAt(x, z) {
    const s = CELL;
    const hx = this.heightAt(x + s, z) - this.heightAt(x - s, z);
    const hz = this.heightAt(x, z + s) - this.heightAt(x, z - s);
    return Math.hypot(hx, hz) / (2 * s);
  }

  /** 0..1 的区域权重：斗技场核心 */
  arenaWeight(x, z, scale = 1) {
    let w = 0;
    for (const a of ARENAS) {
      const d = Math.hypot(x - a.x, z - a.z);
      if (d < a.r) w = Math.max(w, smoothstep(a.r * scale, a.r * 0.55 * scale, d));
    }
    return w;
  }

  campWeight(x, z) {
    const d = Math.hypot(x - CAMP.x, z - CAMP.z);
    return smoothstep(CAMP.r + 8, CAMP.r - 3, d);
  }

  /** 草地密度遮罩 */
  grassMask(x, z, h, slope) {
    let m = 1;
    for (const a of ARENAS) {
      const d = Math.hypot(x - a.x, z - a.z);
      if (d < a.r * 1.05) m *= 1 - 0.72 * smoothstep(a.r * 1.05, a.r * 0.5, d);
    }
    m *= 1 - this.campWeight(x, z);
    m *= smoothstep(WATER_Y + 0.35, WATER_Y + 1.3, h);
    m *= 1 - smoothstep(196, 216, Math.hypot(x, z));
    m *= 1 - smoothstep(0.38, 0.62, slope);
    return clamp(m, 0, 1);
  }

  /** 某点是否允许长树 */
  treeAllowed(x, z, h, slope) {
    const r = Math.hypot(x, z);
    if (r > 212 || h < WATER_Y + 1.0 || slope > 0.55) return 0;
    if (this.campWeight(x, z) > 0.01) return 0;
    for (const a of ARENAS) {
      if (Math.hypot(x - a.x, z - a.z) < a.r * 0.96) return 0;
    }
    if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 2) return 0;
    const d = fbm(x * 0.013 + 40, z * 0.013 - 17, 3);
    return smoothstep(0.4, 0.62, d);
  }

  buildMesh() {
    const N = this.N;
    const H = this.heights;
    const pos = new Float32Array(N * N * 3);
    const col = new Float32Array(N * N * 3);
    const mix = new Float32Array(N * N * 4);
    const uv = new Float32Array(N * N * 2);
    const c = new THREE.Color();
    const g1 = new THREE.Color('#4c7a31');
    const g2 = new THREE.Color('#7a9c44');
    const g3 = new THREE.Color('#3d6a2c');
    const dirt = new THREE.Color('#86704d');
    const dirt2 = new THREE.Color('#a38c62');
    const rock = new THREE.Color('#77746e');
    const rock2 = new THREE.Color('#5b5955');
    const sand = new THREE.Color('#c9b98a');
    const bed = new THREE.Color('#3a4a3c');
    const snow = new THREE.Color('#eef3f7');
    for (let iz = 0; iz < N; iz++) {
      const z = -HALF + iz * CELL;
      for (let ix = 0; ix < N; ix++) {
        const x = -HALF + ix * CELL;
        const i = iz * N + ix;
        const h = H[i];
        pos[i * 3] = x;
        pos[i * 3 + 1] = h;
        pos[i * 3 + 2] = z;
        uv[i * 2] = x / 9;
        uv[i * 2 + 1] = z / 9;
        // 坡度（由相邻格点估算）
        const hl = H[iz * N + Math.max(ix - 1, 0)];
        const hr = H[iz * N + Math.min(ix + 1, GRID)];
        const hu = H[Math.max(iz - 1, 0) * N + ix];
        const hd = H[Math.min(iz + 1, GRID) * N + ix];
        const slope = Math.hypot(hr - hl, hd - hu) / (2 * CELL);
        const n1 = fbm(x * 0.045, z * 0.045, 3);
        const n2 = vnoise(x * 0.21, z * 0.21);
        // 草地基色
        c.copy(g1).lerp(g2, smoothstep(0.35, 0.75, n1)).lerp(g3, smoothstep(0.55, 0.9, n2) * 0.5);
        // 斗技场与营地的裸土
        let dirtW = this.arenaWeight(x, z, 0.95) * (0.45 + 0.55 * smoothstep(0.3, 0.7, n1));
        dirtW = Math.max(dirtW, this.campWeight(x, z) * 0.9);
        c.lerp(dirt.clone().lerp(dirt2, n2), clamp(dirtW, 0, 1) * 0.85);
        // 岩石
        const rockW = smoothstep(0.42, 0.75, slope);
        c.lerp(rock.clone().lerp(rock2, n1), rockW);
        // 湖岸与湖床
        const sandW = 1 - smoothstep(WATER_Y + 0.5, WATER_Y + 1.6, h);
        c.lerp(sand, sandW);
        if (h < WATER_Y - 0.2) c.lerp(bed, smoothstep(WATER_Y - 0.2, WATER_Y - 2.2, h));
        // 雪线
        const snowW = smoothstep(52, 70, h + n1 * 10) * (1 - rockW * 0.5);
        c.lerp(snow, snowW);
        c.multiplyScalar(0.92 + n2 * 0.16);
        col[i * 3] = c.r;
        col[i * 3 + 1] = c.g;
        col[i * 3 + 2] = c.b;
        // 贴图混合权重（土 / 岩 / 沙 / 雪），着色器按它选材质层
        mix[i * 4] = clamp(dirtW, 0, 1);
        mix[i * 4 + 1] = rockW;
        mix[i * 4 + 2] = sandW;
        mix[i * 4 + 3] = snowW;
      }
    }
    const idx = new Uint32Array(GRID * GRID * 6);
    let k = 0;
    for (let iz = 0; iz < GRID; iz++) {
      for (let ix = 0; ix < GRID; ix++) {
        const a = iz * N + ix;
        const b = a + 1;
        const d = a + N;
        const e = d + 1;
        idx[k++] = a;
        idx[k++] = d;
        idx[k++] = b;
        idx[k++] = b;
        idx[k++] = d;
        idx[k++] = e;
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aMix', new THREE.BufferAttribute(mix, 4));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    return geo;
  }

  /** 给草地着色器用的高度 + 草地密度贴图（RG 半浮点） */
  buildHeightTexture(size = 512) {
    const data = new Uint16Array(size * size * 2);
    for (let j = 0; j < size; j++) {
      const z = -HALF + ((j + 0.5) / size) * WORLD_SIZE;
      for (let i = 0; i < size; i++) {
        const x = -HALF + ((i + 0.5) / size) * WORLD_SIZE;
        const h = this.heightAt(x, z);
        const m = this.grassMask(x, z, h, this.slopeAt(x, z));
        const o = (j * size + i) * 2;
        data[o] = THREE.DataUtils.toHalfFloat(h);
        data[o + 1] = THREE.DataUtils.toHalfFloat(m);
      }
    }
    const tex = new THREE.DataTexture(data, size, size, THREE.RGFormat, THREE.HalfFloatType);
    tex.magFilter = THREE.LinearFilter;
    tex.minFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  }

  /** 小地图用的俯视位图 */
  buildMinimap(size = 160) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(size, size);
    for (let j = 0; j < size; j++) {
      const z = -HALF + ((j + 0.5) / size) * WORLD_SIZE;
      for (let i = 0; i < size; i++) {
        const x = -HALF + ((i + 0.5) / size) * WORLD_SIZE;
        const h = this.heightAt(x, z);
        const slope = this.slopeAt(x, z);
        const tree = this.treeAllowed(x, z, h, slope);
        let r = 96;
        let g = 128;
        let b = 70;
        if (h < WATER_Y) {
          r = 70;
          g = 120;
          b = 150;
        } else {
          const sh = clamp(0.75 + (h - 12) * 0.012, 0.6, 1.15);
          r *= sh;
          g *= sh;
          b *= sh;
          if (tree > 0.4) {
            r *= 0.72;
            g *= 0.8;
            b *= 0.7;
          }
          if (slope > 0.6) {
            r = 120;
            g = 118;
            b = 112;
          }
        }
        const o = (j * size + i) * 4;
        img.data[o] = r;
        img.data[o + 1] = g;
        img.data[o + 2] = b;
        img.data[o + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // 斗技场与营地标记
    const toPx = (v) => ((v + HALF) / WORLD_SIZE) * size;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1;
    for (const a of ARENAS) {
      ctx.beginPath();
      ctx.arc(toPx(a.x), toPx(a.z), (a.r / WORLD_SIZE) * size, 0, Math.PI * 2);
      ctx.stroke();
    }
    return canvas;
  }
}

/** 程序化细节噪声贴图（乘到地表顶点色上） */
export function makeDetailTexture(size = 256, seed = 7) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // 周期性噪声：把坐标映射到圆环上避免接缝
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      const nx = Math.cos(u) * 2.2;
      const ny = Math.sin(u) * 2.2;
      const nz = Math.cos(v) * 2.2;
      const nw = Math.sin(v) * 2.2;
      const n = fbm(nx + nz * 0.7 + seed, ny + nw * 0.7 - seed, 4) * 0.6 + hash2(x + seed * 31, y) * 0.4;
      const val = clamp(232 + (n - 0.5) * 70, 0, 255);
      const o = (y * size + x) * 4;
      img.data[o] = img.data[o + 1] = img.data[o + 2] = val;
      img.data[o + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
