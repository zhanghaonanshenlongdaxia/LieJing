// 植被：树木（三种）、岩石、灌木、以及跟随镜头循环铺设的实例化草地
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, vnoise, smoothstep } from '../core/utils.js';
import { HALF, PLAY_RADIUS, WATER_Y, LAKE, ARENAS, CAMP } from './terrain.js';
import { applyDetail } from '../core/texAssets.js';

function paint(geo, color, jitter, rng) {
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = 1 + (rng() - 0.5) * jitter;
    arr[i * 3] = c.r * k;
    arr[i * 3 + 1] = c.g * k;
    arr[i * 3 + 2] = c.b * k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function prep(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  return g;
}

/** 树干要贴树皮，所以保留 UV */
function prepUv(geo) {
  return geo.index ? geo.toNonIndexed() : geo;
}

/** 用位置噪声把顶点向外/向内推，让树冠和石头不那么规整 */
function lumpy(geo, amount, freq = 1.3) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const n = vnoise(x * freq + z * freq * 0.7 + 13.1, y * freq - z * freq * 0.6 + 5.3);
    const k = 1 + (n - 0.5) * 2 * amount;
    p.setXYZ(i, x * k, y * k, z * k);
  }
  return geo;
}

// 三种树都返回 { trunk, canopy }：树干单独成一个实例化网格，才能贴树皮
function buildBroadleaf(rng) {
  const parts = [];
  const trunk = prepUv(new THREE.CylinderGeometry(0.2, 0.38, 3.4, 7));
  trunk.translate(0, 1.7, 0);
  const trunkGeo = paint(trunk, '#5a452e', 0.25, rng);
  const blobs = [
    [1.9, 0, 4.4, 0, '#3e7a2f'],
    [1.5, 1.1, 3.7, 0.5, '#4b8a36'],
    [1.4, -0.9, 3.9, -0.7, '#57963d'],
    [1.2, 0.2, 5.5, -0.3, '#346b2a'],
  ];
  for (const [r, x, y, z, c] of blobs) {
    const g = prep(lumpy(new THREE.IcosahedronGeometry(r, 1), 0.16));
    g.translate(x, y, z);
    parts.push(paint(g, c, 0.3, rng));
  }
  return { trunk: trunkGeo, canopy: mergeGeometries(parts) };
}

function buildConifer(rng) {
  const parts = [];
  const trunk = prepUv(new THREE.CylinderGeometry(0.16, 0.3, 2.2, 6));
  trunk.translate(0, 1.1, 0);
  const trunkGeo = paint(trunk, '#4f3d2a', 0.25, rng);
  const cones = [
    [2.0, 2.6, 2.9, '#2c5c2b'],
    [1.6, 2.3, 4.3, '#33682f'],
    [1.15, 2.0, 5.6, '#3b7434'],
    [0.7, 1.7, 6.8, '#447f3a'],
  ];
  for (const [r, h, y, c] of cones) {
    const g = prep(new THREE.ConeGeometry(r, h, 8));
    g.translate(0, y, 0);
    parts.push(paint(g, c, 0.3, rng));
  }
  return { trunk: trunkGeo, canopy: mergeGeometries(parts) };
}

function buildGiant(rng) {
  const parts = [];
  const trunkParts = [];
  const trunk = prepUv(new THREE.CylinderGeometry(0.75, 1.3, 11, 9));
  trunk.translate(0, 5.5, 0);
  trunkParts.push(paint(trunk, '#4d3b28', 0.3, rng));
  // 板根
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rng();
    const g = prepUv(new THREE.CylinderGeometry(0.12, 0.5, 2.6, 5));
    g.translate(0, 1.3, 0);
    g.rotateZ(0.95);
    g.rotateY(a);
    g.translate(Math.sin(a) * 0.9, 0, Math.cos(a) * 0.9);
    trunkParts.push(paint(g, '#463523', 0.3, rng));
  }
  const blobs = [
    [4.6, 0, 13, 0, '#2f6b2a'],
    [3.4, 3.5, 11.2, 1.0, '#3a7a30'],
    [3.2, -3.2, 11.5, -1.5, '#468a36'],
    [3.0, 0.5, 10.8, 3.4, '#285e25'],
  ];
  for (const [r, x, y, z, c] of blobs) {
    const g = prep(lumpy(new THREE.IcosahedronGeometry(r, 1), 0.18));
    g.translate(x, y, z);
    parts.push(paint(g, c, 0.35, rng));
  }
  return { trunk: mergeGeometries(trunkParts), canopy: mergeGeometries(parts) };
}

function buildRock(rng) {
  const g = prep(lumpy(new THREE.IcosahedronGeometry(1, 1), 0.28, 1.6));
  g.scale(1, 0.72, 1);
  g.computeVertexNormals();
  return paint(g, '#7b7872', 0.35, rng);
}

function buildBush(rng) {
  const parts = [];
  const blobs = [
    [0.8, 0, 0.5, 0, '#3f7a30'],
    [0.6, 0.6, 0.4, 0.2, '#4c8a38'],
    [0.55, -0.5, 0.42, -0.3, '#356a2a'],
  ];
  for (const [r, x, y, z, c] of blobs) {
    const g = prep(lumpy(new THREE.IcosahedronGeometry(r, 1), 0.2));
    g.translate(x, y, z);
    parts.push(paint(g, c, 0.3, rng));
  }
  return mergeGeometries(parts);
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

export class Flora {
  constructor(scene, terrain, quality) {
    this.scene = scene;
    this.terrain = terrain;
    this.time = { value: 0 };
    this.wind = { value: new THREE.Vector2(0.9, 0.35) };
    this.colliders = [];
    this._trees(scene, terrain);
    this._rocks(scene, terrain);
    this._bushes(scene, terrain);
    this.grass = this._grass(scene, terrain, quality.grass);
  }

  _windMaterial(bark = false) {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    if (bark) applyDetail(mat, 'bark', { normal: 1.0, repeat: [2, 3] });
    const time = this.time;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = vec3(position);
          #ifdef USE_INSTANCING
            float ph = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;
            float sw = sin(uTime * 1.3 + ph) * 0.5 + sin(uTime * 2.7 + ph * 1.7) * 0.25;
            float k = max(position.y - 2.0, 0.0) * 0.011;
            transformed.x += sw * k;
            transformed.z += sw * k * 0.6;
          #endif`
        );
    };
    return mat;
  }

  _trees(scene, terrain) {
    const rng = mulberry32(20241);
    const mat = this._windMaterial();
    const barkMat = this._windMaterial(true);
    const kinds = [
      { ...buildBroadleaf(rng), sMin: 1.0, sMax: 1.7, r: 0.38, max: 0 },
      { ...buildConifer(rng), sMin: 0.9, sMax: 1.9, r: 0.3, max: 0 },
      { ...buildGiant(rng), sMin: 1.5, sMax: 2.3, r: 1.25, max: 0 },
    ];
    const lists = [[], [], []];
    const cell = 8.5;
    const n = Math.floor((HALF * 2) / cell);
    for (let cz = 0; cz < n; cz++) {
      for (let cx = 0; cx < n; cx++) {
        if (rng() > 0.62) continue;
        const x = -HALF + (cx + rng()) * cell;
        const z = -HALF + (cz + rng()) * cell;
        if (Math.hypot(x, z) > PLAY_RADIUS + 16) continue;
        const h = terrain.heightAt(x, z);
        const slope = terrain.slopeAt(x, z);
        const dens = terrain.treeAllowed(x, z, h, slope);
        if (rng() > dens) continue;
        const pick = rng();
        let kind = 0;
        if (dens > 0.7 && pick < 0.24) kind = 2;
        else if (pick < 0.55) kind = 1;
        lists[kind].push({ x, z, h, s: kinds[kind].sMin + rng() * (kinds[kind].sMax - kinds[kind].sMin), rot: rng() * Math.PI * 2 });
      }
    }
    this.treeCount = 0;
    for (let k = 0; k < 3; k++) {
      const L = lists[k];
      const mesh = new THREE.InstancedMesh(kinds[k].canopy, mat, Math.max(L.length, 1));
      const trunks = new THREE.InstancedMesh(kinds[k].trunk, barkMat, Math.max(L.length, 1));
      mesh.count = trunks.count = L.length;
      L.forEach((t, i) => {
        _e.set((rng() - 0.5) * 0.08, t.rot, (rng() - 0.5) * 0.08);
        _q.setFromEuler(_e);
        _p.set(t.x, t.h - 0.25 * t.s, t.z);
        _s.set(t.s, t.s * (0.92 + rng() * 0.2), t.s);
        _m.compose(_p, _q, _s);
        mesh.setMatrixAt(i, _m);
        trunks.setMatrixAt(i, _m);
        _c.setRGB(0.86 + rng() * 0.3, 0.88 + rng() * 0.26, 0.84 + rng() * 0.26);
        mesh.setColorAt(i, _c);
        trunks.setColorAt(i, _c);
        this.colliders.push({ x: t.x, z: t.z, r: kinds[k].r * t.s });
      });
      for (const m of [mesh, trunks]) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
        scene.add(m);
      }
      this.treeCount += L.length;
    }
  }

  _rocks(scene, terrain) {
    const rng = mulberry32(977);
    const geo = buildRock(rng);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const list = [];
    // 斗技场边缘的乱石
    for (const a of ARENAS) {
      const cnt = 9;
      for (let i = 0; i < cnt; i++) {
        const ang = rng() * Math.PI * 2;
        const d = a.r * (0.9 + rng() * 0.35);
        const x = a.x + Math.sin(ang) * d;
        const z = a.z + Math.cos(ang) * d;
        list.push({ x, z, s: 0.9 + rng() * 1.9 });
      }
    }
    // 湖岸
    for (let i = 0; i < 14; i++) {
      const ang = rng() * Math.PI * 2;
      const d = LAKE.r * (0.8 + rng() * 0.3);
      list.push({ x: LAKE.x + Math.sin(ang) * d, z: LAKE.z + Math.cos(ang) * d, s: 0.6 + rng() * 1.3 });
    }
    // 随机散布
    for (let i = 0; i < 150; i++) {
      const ang = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * (PLAY_RADIUS + 20);
      list.push({ x: Math.sin(ang) * d, z: Math.cos(ang) * d, s: 0.5 + rng() * rng() * 2.6 });
    }
    const keep = list.filter((r) => {
      if (Math.hypot(r.x, r.z) > PLAY_RADIUS + 24) return false;
      if (Math.hypot(r.x - CAMP.x, r.z - CAMP.z) < CAMP.r + 4) return false;
      for (const a of ARENAS) if (Math.hypot(r.x - a.x, r.z - a.z) < a.r * 0.8) return false;
      return true;
    });
    const mesh = new THREE.InstancedMesh(geo, mat, keep.length);
    keep.forEach((r, i) => {
      const h = terrain.heightAt(r.x, r.z);
      _e.set(rng() * 0.5, rng() * 6.28, rng() * 0.5);
      _q.setFromEuler(_e);
      _p.set(r.x, h + r.s * 0.18, r.z);
      _s.set(r.s * (0.8 + rng() * 0.5), r.s * (0.7 + rng() * 0.5), r.s * (0.8 + rng() * 0.5));
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
      _c.setRGB(0.85 + rng() * 0.3, 0.85 + rng() * 0.28, 0.85 + rng() * 0.26);
      mesh.setColorAt(i, _c);
      if (r.s > 0.8) this.colliders.push({ x: r.x, z: r.z, r: r.s * 0.82 });
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  _bushes(scene, terrain) {
    const rng = mulberry32(5511);
    const geo = buildBush(rng);
    const mat = this._windMaterial();
    const list = [];
    for (let i = 0; i < 2600 && list.length < 700; i++) {
      const ang = rng() * Math.PI * 2;
      const d = Math.sqrt(rng()) * (PLAY_RADIUS + 8);
      const x = Math.sin(ang) * d;
      const z = Math.cos(ang) * d;
      const h = terrain.heightAt(x, z);
      if (h < WATER_Y + 1) continue;
      if (terrain.campWeight(x, z) > 0.01) continue;
      if (terrain.arenaWeight(x, z, 0.95) > 0.01) continue;
      const dens = terrain.treeAllowed(x, z, h, terrain.slopeAt(x, z));
      if (rng() > 0.35 + dens * 0.6) continue;
      list.push({ x, z, h, s: 0.7 + rng() * 1.0 });
    }
    const mesh = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((b, i) => {
      _e.set(0, rng() * 6.28, 0);
      _q.setFromEuler(_e);
      _p.set(b.x, b.h - 0.1, b.z);
      _s.set(b.s, b.s * (0.8 + rng() * 0.4), b.s);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
      _c.setRGB(0.85 + rng() * 0.3, 0.88 + rng() * 0.25, 0.82 + rng() * 0.25);
      mesh.setColorAt(i, _c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  _grass(scene, terrain, count) {
    const SIZE = 120;
    this.grassSize = SIZE;
    // 一片草叶：3 段 + 尖
    const geo = new THREE.BufferGeometry();
    const lv = [0, 0.35, 0.7];
    const wv = [0.075, 0.058, 0.034];
    const pos = [];
    for (let i = 0; i < 3; i++) {
      const z = lv[i] * lv[i] * 0.18;
      pos.push(-wv[i], lv[i], z, wv[i], lv[i], z);
    }
    pos.push(0, 1, 0.18);
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(21).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geo.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
    const rng = mulberry32(31337);
    const rnd = new Float32Array(count * 2);
    for (let i = 0; i < count * 2; i++) rnd[i] = rng();
    geo.setAttribute('aRnd', new THREE.InstancedBufferAttribute(rnd, 2));

    const uniforms = {
      uTime: this.time,
      uCenter: { value: new THREE.Vector2() },
      uHalf: { value: SIZE / 2 },
      uSize: { value: SIZE },
      uHeightMap: { value: terrain.buildHeightTexture(512) },
      uWorldSize: { value: HALF * 2 },
      uWind: this.wind,
      uBaseColor: { value: new THREE.Color('#3c6a28') },
      uTipColor: { value: new THREE.Color('#93b54c') },
    };
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform vec2 uCenter;
          uniform float uHalf;
          uniform float uSize;
          uniform sampler2D uHeightMap;
          uniform float uWorldSize;
          uniform vec2 uWind;
          attribute vec2 aRnd;
          varying vec3 vGrass;`
        )
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed = vec3(position);
          vec3 ip = instanceMatrix[3].xyz;
          vec2 rel = mod(ip.xz - uCenter + uHalf, uSize) - uHalf;
          vec2 wxz = uCenter + rel;
          vec3 lp = (instanceMatrix * vec4(position, 1.0)).xyz - ip;
          vec4 hm = texture2D(uHeightMap, wxz / uWorldSize + 0.5);
          float fade = 1.0 - smoothstep(uHalf * 0.7, uHalf * 0.97, max(abs(rel.x), abs(rel.y)));
          float sc = fade * step(aRnd.x, hm.g);
          float hgt = position.y;
          float wv = sin(uTime * 1.6 + wxz.x * 0.31 + wxz.y * 0.23) * 0.6 + sin(uTime * 2.9 + wxz.x * 0.83 - wxz.y * 0.41) * 0.25 + 0.35;
          vec2 bend = uWind * wv * hgt * hgt * 0.45;
          transformed = vec3(wxz.x + lp.x * sc + bend.x * sc, hm.r + lp.y * sc, wxz.y + lp.z * sc + bend.y * sc);
          vGrass = vec3(hgt, aRnd.y, wv);`
        )
        .replace('#include <project_vertex>', 'vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0);\n gl_Position = projectionMatrix * mvPosition;')
        .replace(
          '#include <worldpos_vertex>',
          `#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
            vec4 worldPosition = modelMatrix * vec4(transformed, 1.0);
          #endif`
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGrass;\nuniform vec3 uBaseColor;\nuniform vec3 uTipColor;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          vec3 gc = mix(uBaseColor, uTipColor, vGrass.x);
          gc *= 0.8 + vGrass.y * 0.4;
          gc += vec3(0.05, 0.05, 0.0) * vGrass.z * vGrass.x;
          diffuseColor.rgb = gc;`
        )
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
    };
    const mesh = new THREE.InstancedMesh(geo, mat, count);
    for (let i = 0; i < count; i++) {
      const ox = rng() * SIZE;
      const oz = rng() * SIZE;
      const ang = rng() * Math.PI * 2;
      const w = 0.9 + rng() * 0.9;
      const h = 0.42 + rng() * 0.6;
      _e.set(0, ang, 0);
      _q.setFromEuler(_e);
      _p.set(ox, 0, oz);
      _s.set(w, h, 1);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    scene.add(mesh);
    mesh.userData.uniforms = uniforms;
    return mesh;
  }

  setGrassCount(count) {
    const mesh = this.grass;
    count = Math.min(count, mesh.instanceMatrix.count);
    mesh.count = count;
  }

  update(dt, center) {
    this.time.value += dt;
    const u = this.grass.userData.uniforms;
    u.uCenter.value.set(center.x, center.z);
  }
}
