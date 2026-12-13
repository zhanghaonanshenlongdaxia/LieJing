// 植被：树木（三种）、岩石、灌木、碎石与落叶，以及跟随镜头循环铺设的实例化草地
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, vnoise, smoothstep, TAU } from '../core/utils.js';
import { HALF, PLAY_RADIUS, WATER_Y, LAKE, ARENAS, CAMP, trailWeight } from './terrain.js';
import { applyDetail } from '../core/texAssets.js';

// 草丛实例数（high 档）：一簇 5 片叶、15 个三角形，铺在镜头周围 96×96 米的范围内
const GRASS_CLUMPS = 12000;

function paint(geo, color, jitter, rng, mul = 1) {
  const c = new THREE.Color(color);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = (1 + (rng() - 0.5) * jitter) * mul;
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

// 叶片卡片：一片菱形叶簇，中间折起一点，+Z 朝外
function cardGeo(size, color, rng) {
  const g = new THREE.BufferGeometry();
  const h = size * 0.5;
  const v = [-h, 0, 0, 0, -h, 0, h, 0, 0, 0, h, 0, 0, 0, size * 0.16];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4]);
  g.computeVertexNormals();
  return paint(g, color, 0.4, rng);
}

const _cm = new THREE.Matrix4();
const _cx = new THREE.Vector3();
const _cy = new THREE.Vector3();
const _cz = new THREE.Vector3();

/** 把卡片转到"大致朝外 + 随机倾斜"：法线 n 附近抖动，再绕法线随机转一个角度 */
function orientCard(g, nx, ny, nz, rng, tilt = 0.55) {
  _cz.set(nx + (rng() - 0.5) * tilt, ny + (rng() - 0.5) * tilt, nz + (rng() - 0.5) * tilt).normalize();
  _cx.set(rng() - 0.5, rng() - 0.5, rng() - 0.5);
  _cx.addScaledVector(_cz, -_cx.dot(_cz));
  if (_cx.lengthSq() < 1e-6) _cx.set(1, 0, 0);
  _cx.normalize();
  _cy.crossVectors(_cz, _cx);
  _cm.makeBasis(_cx, _cy, _cz);
  g.applyMatrix4(_cm);
  return g;
}

/**
 * 球状树冠：内芯（缩小并压暗的原球体，挡住穿帮）+ 表面上的叶片卡片
 * blobs: [半径, x, y, z, 颜色]
 */
function blobCanopy(rng, blobs, size, perBlob, core = 0.8) {
  const cores = [];
  const cards = [];
  for (const [r, x, y, z, c] of blobs) {
    const g = prep(lumpy(new THREE.IcosahedronGeometry(r * core, 1), 0.16));
    g.translate(x, y, z);
    cores.push(paint(g, c, 0.3, rng, 0.72));
    for (let i = 0; i < perBlob; i++) {
      // 球面取点，偏向上半球（朝下的叶片看不到，只会白占三角形）
      const u = rng() * 1.35 - 0.35;
      const th = rng() * TAU;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const nx = Math.cos(th) * s;
      const nz = Math.sin(th) * s;
      const rr = r * (0.84 + rng() * 0.14);
      const card = orientCard(cardGeo(size * (0.7 + rng() * 0.6), c, rng), nx, u, nz, rng);
      card.translate(x + nx * rr, y + u * rr, z + nz * rr);
      cards.push(card);
    }
  }
  // cardsLite：每棵树只留六成卡片（medium 档用），所有树都还留着卡片，不会出现"有的树有叶、有的树光秃"
  const lite = (cards) => mergeGeometries(cards.slice(0, Math.max(1, Math.round(cards.length * 0.6))));
  return { core: mergeGeometries(cores), cards: mergeGeometries(cards), cardsLite: lite(cards) };
}

/** 锥状树冠（针叶）：内芯是缩小的圆锥，卡片贴在锥面上 */
function coneCanopy(rng, cones, size, perCone, core = 0.82) {
  const cores = [];
  const cards = [];
  for (const [r, h, y, c] of cones) {
    const g = prep(lumpy(new THREE.ConeGeometry(r * core, h * 0.94, 9), 0.21));
    g.translate(0, y - h * 0.03, 0);
    cores.push(paint(g, c, 0.3, rng, 0.72));
    for (let i = 0; i < perCone; i++) {
      const v = 0.08 + rng() * 0.8; // 0 = 锥底，1 = 锥尖
      const th = rng() * TAU;
      const rad = r * (1 - v);
      const card = orientCard(cardGeo(size * (0.7 + rng() * 0.6) * (1 - v * 0.4), c, rng), Math.cos(th) * h, r, Math.sin(th) * h, rng, 0.4);
      card.translate(Math.cos(th) * rad, y - h / 2 + v * h, Math.sin(th) * rad);
      cards.push(card);
    }
  }
  const lite = (cards) => mergeGeometries(cards.slice(0, Math.max(1, Math.round(cards.length * 0.6))));
  return { core: mergeGeometries(cores), cards: mergeGeometries(cards), cardsLite: lite(cards) };
}

// 三种树都返回 { trunk, core, cards }：树干单独成一个实例化网格（贴树皮），
// 树冠 = 内芯 + 叶片卡片两个实例化网格（路线图阶段 5.2）
function buildBroadleaf(rng) {
  const trunk = prepUv(new THREE.CylinderGeometry(0.2, 0.38, 3.4, 7));
  trunk.translate(0, 1.7, 0);
  const trunkGeo = paint(trunk, '#5a452e', 0.25, rng);
  const blobs = [
    [1.9, 0, 4.4, 0, '#3e7a2f'],
    [1.5, 1.1, 3.7, 0.5, '#4b8a36'],
    [1.4, -0.9, 3.9, -0.7, '#57963d'],
    [1.2, 0.2, 5.5, -0.3, '#346b2a'],
  ];
  return { trunk: trunkGeo, ...blobCanopy(rng, blobs, 1.15, 9) };
}

function buildConifer(rng) {
  const trunk = prepUv(new THREE.CylinderGeometry(0.16, 0.3, 2.2, 6));
  trunk.translate(0, 1.1, 0);
  const trunkGeo = paint(trunk, '#4f3d2a', 0.25, rng);
  const cones = [
    [2.0, 2.6, 2.9, '#2c5c2b'],
    [1.6, 2.3, 4.3, '#33682f'],
    [1.15, 2.0, 5.6, '#3b7434'],
    [0.7, 1.7, 6.8, '#447f3a'],
  ];
  return { trunk: trunkGeo, ...coneCanopy(rng, cones, 1.0, 7) };
}

function buildGiant(rng) {
  const trunkParts = [];
  const trunk = prepUv(new THREE.CylinderGeometry(0.75, 1.3, 11, 9));
  trunk.translate(0, 5.5, 0);
  trunkParts.push(paint(trunk, '#4d3b28', 0.3, rng));
  // 板根
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + rng();
    const g = prepUv(new THREE.CylinderGeometry(0.14, 0.58, 2.65, 5));
    g.rotateX(-0.96);
    g.rotateY(a);
    g.translate(Math.sin(a) * 1.4, 0.46, Math.cos(a) * 1.4);
    trunkParts.push(paint(g, '#463523', 0.3, rng));
  }
  const blobs = [
    [4.6, 0, 13, 0, '#51783e'],
    [3.4, 3.5, 11.2, 1.0, '#678641'],
    [3.2, -3.2, 11.5, -1.5, '#7d9249'],
    [3.0, 0.5, 10.8, 3.4, '#426941'],
  ];
  for (const [, x, y, z] of blobs.slice(1)) {
    const delta = new THREE.Vector3(x, y - 7, z);
    const branch = prepUv(new THREE.CylinderGeometry(0.24, 0.62, delta.length(), 6));
    branch.translate(0, delta.length() / 2, 0);
    branch.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()));
    trunkParts.push(paint(branch.translate(0, 7, 0), '#594129', 0.2, rng));
  }
  return { trunk: mergeGeometries(trunkParts), ...blobCanopy(rng, blobs, 2.4, 12) };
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
const _tint = new THREE.Color();

export class Flora {
  constructor(scene, terrain, quality) {
    this.scene = scene;
    this.terrain = terrain;
    this.time = { value: 0 };
    this.wind = { value: new THREE.Vector2(0.9, 0.35) };
    this.colliders = [];
    this.localBatches = [];
    this._trees(scene, terrain);
    this._rocks(scene, terrain);
    this._bushes(scene, terrain);
    this._litter(scene, terrain);
    this.grass = this._grass(scene, terrain, quality.detail ? quality.detail.grass : 1);
    this.grassMax = this.grass.count;
    this.setDetail(quality.detail);
  }

  _windMaterial(bark = false, doubleSide = false) {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: doubleSide ? THREE.DoubleSide : THREE.FrontSide });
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
    // 摆放用 rng 必须和改动前完全一致（树的位置、碰撞体都不能变）。
    // 改动前建树函数和摆放共用这一条随机数流，一共先消耗 2681 次（用 _mh_tools/count_tree_rng.mjs 量出来的），
    // 现在建树改用另一条随机数流，摆放前先空跑同样次数。
    const rng = mulberry32(20241);
    for (let i = 0; i < 2681; i++) rng();
    const brng = mulberry32(77001);
    const coreMat = this._windMaterial();
    const cardMat = this._windMaterial(false, true);
    const barkMat = this._windMaterial(true);
    const kinds = [
      { ...buildBroadleaf(brng), sMin: 1.0, sMax: 1.7, r: 0.38, max: 0 },
      { ...buildConifer(brng), sMin: 0.9, sMax: 1.9, r: 0.3, max: 0 },
      { ...buildGiant(brng), sMin: 1.5, sMax: 2.3, r: 1.25, max: 0 },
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
    // 打乱顺序：按 count 抽稀叶片卡片时是均匀变稀，而不是砍掉一整片树林
    for (const L of lists) {
      for (let i = L.length - 1; i > 0; i--) {
        const j = Math.floor(brng() * (i + 1));
        const t = L[i];
        L[i] = L[j];
        L[j] = t;
      }
    }
    this.treeCount = 0;
    this.treeCards = [];
    this.treeSpots = [];
    for (let k = 0; k < 3; k++) {
      const L = lists[k];
      const cap = Math.max(L.length, 1);
      const core = new THREE.InstancedMesh(kinds[k].core, coreMat, cap);
      const cards = new THREE.InstancedMesh(kinds[k].cards, cardMat, cap);
      const trunks = new THREE.InstancedMesh(kinds[k].trunk, barkMat, cap);
      core.count = cards.count = trunks.count = L.length;
      core.userData.tag = cards.userData.tag = 'treeCards';
      L.forEach((t, i) => {
        _e.set((rng() - 0.5) * 0.08, t.rot, (rng() - 0.5) * 0.08);
        _q.setFromEuler(_e);
        _p.set(t.x, t.h - 0.25 * t.s, t.z);
        _s.set(t.s, t.s * (0.92 + rng() * 0.2), t.s);
        _m.compose(_p, _q, _s);
        core.setMatrixAt(i, _m);
        cards.setMatrixAt(i, _m);
        trunks.setMatrixAt(i, _m);
        _c.setRGB(0.86 + rng() * 0.3, 0.88 + rng() * 0.26, 0.84 + rng() * 0.26);
        trunks.setColorAt(i, _c);
        // 湖畔青黛，东侧山林偏金，针叶树保留冷色。单独取色，不扰动树木分布。
        const hue = vnoise(t.x * 0.047 + 12, t.z * 0.047);
        if (k === 1 || t.x < -48) _c.multiply(_tint.setRGB(0.74, 1, 1.95));
        else if (hue > 0.59) _c.multiply(_tint.setRGB(k === 2 ? 3.6 : 6.2, hue > 0.72 ? 0.54 : 1.18, 0.53));
        else _c.multiply(_tint.setRGB(0.9 + hue * 1.8, 1.08, 1.27));
        core.setColorAt(i, _c);
        cards.setColorAt(i, _c);
        this.colliders.push({ x: t.x, z: t.z, r: kinds[k].r * t.s });
        this.treeSpots.push({ x: t.x, z: t.z, r: kinds[k].r * t.s });
      });
      for (const m of [core, cards, trunks]) {
        m.instanceMatrix.needsUpdate = true;
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        // 卡片不投影：内芯已经投了整棵树的影子，再投一遍只是白花阴影通道的三角形
        m.castShadow = m !== cards;
        m.receiveShadow = true;
        m.frustumCulled = false;
        scene.add(m);
      }
      // 薄卡片进 AO 的 G-Buffer 会出现黑边，交给内芯去遮蔽
      cards.userData.noAO = true;
      this.keepNearby(cards, 95);
      this.treeCards.push({ mesh: cards, max: L.length, full: kinds[k].cards, lite: kinds[k].cardsLite });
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
    this.keepNearby(mesh, 145);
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
      if (terrain.campWeight(x, z) > 0.01 || trailWeight(x, z) > 0.02) continue;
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
    this.keepNearby(mesh, 103);
  }

  /** 碎石与落叶（路线图阶段 5.3）：世界空间里的静态实例化网格，按画质档抽稀 */
  _litter(scene, terrain) {
    const rng = mulberry32(8128);
    const ZAX = new THREE.Vector3(0, 0, 1);
    const nrm = new THREE.Vector3();
    const q2 = new THREE.Quaternion();
    const shuffle = (a) => {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        const t = a[i];
        a[i] = a[j];
        a[j] = t;
      }
      return a;
    };

    // 碎石：偏好斗技场边缘的裸土、湖岸、陡坡
    const peb = [];
    for (let i = 0; i < 18000 && peb.length < 2600; i++) {
      const ang = rng() * TAU;
      const d = Math.sqrt(rng()) * (PLAY_RADIUS + 18);
      const x = Math.sin(ang) * d;
      const z = Math.cos(ang) * d;
      const h = terrain.heightAt(x, z);
      if (h < WATER_Y - 0.3) continue;
      const slope = terrain.slopeAt(x, z);
      let w = 0.1 + terrain.arenaWeight(x, z, 1.15) * 0.5 + smoothstep(0.25, 0.6, slope) * 0.6;
      w += (1 - smoothstep(WATER_Y + 0.4, WATER_Y + 1.8, h)) * 0.6;
      if (rng() > w) continue;
      peb.push({ x, z, h, s: 0.05 + rng() * rng() * 0.22 });
    }
    const pebGeo = lumpy(new THREE.IcosahedronGeometry(1, 0), 0.25, 1.6);
    pebGeo.scale(1, 0.62, 1);
    pebGeo.computeVertexNormals();
    const pebMesh = new THREE.InstancedMesh(pebGeo, new THREE.MeshLambertMaterial({ flatShading: true }), Math.max(peb.length, 1));
    shuffle(peb).forEach((r, i) => {
      _e.set(rng() * 0.6, rng() * TAU, rng() * 0.6);
      _q.setFromEuler(_e);
      _p.set(r.x, r.h + r.s * 0.22, r.z);
      _s.set(r.s * (0.8 + rng() * 0.5), r.s * (0.7 + rng() * 0.4), r.s * (0.8 + rng() * 0.5));
      _m.compose(_p, _q, _s);
      pebMesh.setMatrixAt(i, _m);
      const g = 0.3 + rng() * 0.24;
      _c.setRGB(g * (1.02 + rng() * 0.1), g * (0.96 + rng() * 0.06), g * (0.86 + rng() * 0.08));
      pebMesh.setColorAt(i, _c);
    });

    // 落叶：八成五堆在树脚下（树冠落叶会积成一片），其余零散在草地上
    const leaf = [];
    const spots = this.treeSpots;
    for (let i = 0; i < 60000 && leaf.length < 6000; i++) {
      let x;
      let z;
      if (rng() < 0.85 && spots.length) {
        const t = spots[Math.floor(rng() * spots.length)];
        const a = rng() * TAU;
        const d = t.r + Math.sqrt(rng()) * (1.5 + t.r * 2);
        x = t.x + Math.cos(a) * d;
        z = t.z + Math.sin(a) * d;
      } else {
        const ang = rng() * TAU;
        const d = Math.sqrt(rng()) * (PLAY_RADIUS + 8);
        x = Math.sin(ang) * d;
        z = Math.cos(ang) * d;
      }
      const h = terrain.heightAt(x, z);
      if (h < WATER_Y + 0.5) continue;
      if (terrain.campWeight(x, z) > 0.01) continue;
      leaf.push({ x, z, h, s: 0.14 + rng() * 0.2 });
    }
    const leafGeo = cardGeo(1, '#ffffff', rng);
    const leafMesh = new THREE.InstancedMesh(leafGeo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: THREE.DoubleSide }), Math.max(leaf.length, 1));
    const pal = ['#8a5a2b', '#a8742c', '#6b4a22', '#c79a3a', '#7d8a35', '#5e6b2c', '#9a6a34'].map((c) => new THREE.Color(c));
    shuffle(leaf).forEach((r, i) => {
      // 贴着地表法线躺平，再绕法线随机转
      terrain.normalAt(r.x, r.z, nrm);
      _q.setFromUnitVectors(ZAX, nrm);
      q2.setFromAxisAngle(ZAX, rng() * TAU);
      _q.multiply(q2);
      _p.set(r.x, r.h + 0.035, r.z);
      _s.set(r.s, r.s, r.s);
      _m.compose(_p, _q, _s);
      leafMesh.setMatrixAt(i, _m);
      _c.copy(pal[Math.floor(rng() * pal.length)]).multiplyScalar(0.8 + rng() * 0.4);
      leafMesh.setColorAt(i, _c);
    });

    this.litter = [
      { mesh: pebMesh, max: peb.length, tag: 'pebbles' },
      { mesh: leafMesh, max: leaf.length, tag: 'leaves' },
    ];
    for (const { mesh, max, tag } of this.litter) {
      mesh.count = max;
      mesh.userData.tag = tag;
      this.keepNearby(mesh, 48);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      // 小物件进 AO 的 G-Buffer 只会给地面添黑点
      mesh.userData.noAO = true;
      scene.add(mesh);
    }
  }

  _grass(scene, terrain, density) {
    const SIZE = 96;
    this.grassSize = SIZE;
    const count = Math.max(1, Math.round(GRASS_CLUMPS * density));
    // 一簇草：几片叶子各自错开、朝向与高度都不同，合成一个几何体再实例化
    const BLADES = 5;
    const rng = mulberry32(31337);
    const pos = [];
    const blade = [];
    const idx = [];
    for (let b = 0; b < BLADES; b++) {
      const a = rng() * TAU;
      const rad = b === 0 ? 0 : 0.06 + rng() * 0.24;
      const ox = Math.cos(a) * rad;
      const oz = Math.sin(a) * rad;
      const yaw = rng() * TAU;
      const hgt = b === 0 ? 1 : 0.55 + rng() * 0.45;
      const w = 0.07 + rng() * 0.04;
      const lean = 0.1 + rng() * 0.22;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const tint = rng();
      const base = pos.length / 3;
      // 两段 + 尖：5 个顶点、3 个三角形
      const lv = [
        [-w, 0],
        [w, 0],
        [-w * 0.72, 0.55],
        [w * 0.72, 0.55],
        [0, 1],
      ];
      for (const [lx, ly] of lv) {
        const fz = lean * ly * ly;
        pos.push(ox + lx * cy - fz * sy, ly * hgt, oz + lx * sy + fz * cy);
        blade.push(tint);
      }
      idx.push(base, base + 1, base + 2, base + 1, base + 3, base + 2, base + 2, base + 3, base + 4);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    geo.setAttribute('aBlade', new THREE.Float32BufferAttribute(blade, 1));
    geo.setIndex(idx);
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
      uBaseColor: { value: new THREE.Color('#36543b') },
      uTipColor: { value: new THREE.Color('#b2ae5a') },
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
          attribute float aBlade;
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
          vGrass = vec3(hgt, aRnd.y * 0.6 + aBlade * 0.4, wv);`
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
      const ang = rng() * TAU;
      const w = 0.8 + rng() * 0.6;
      const h = 0.42 + rng() * 0.6;
      _e.set(0, ang, 0);
      _q.setFromEuler(_e);
      _p.set(ox, 0, oz);
      _s.set(w, h, w);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(i, _m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    // 草叶的顶点位置是着色器里算的（绕着镜头循环铺 + 高度贴图），
    // AO 的 G-Buffer 用的是普通法线材质，画出来的草在错误的位置，必须排除
    mesh.userData.noAO = true;
    mesh.userData.tag = 'grass';
    scene.add(mesh);
    mesh.userData.uniforms = uniforms;
    return mesh;
  }

  /** 按画质档调密度：grass 草丛数、cards 树冠叶片卡片、litter 碎石与落叶（都是 0..1 的比例） */
  setDetail(d) {
    if (!d) return;
    this.detailRadius = 0.72 + 0.28 * (d.cards ?? 1);
    this.lastCenter = null;
    const grass = Math.max(1, Math.round(this.grassMax * (d.grass ?? 1)));
    if (this.grass.count !== grass) this.grass.count = grass;
    for (const c of this.treeCards) {
      const k = d.cards >= 1 ? 1 : d.cards >= 0.5 ? 0.6 : 0;
      if (c.mesh.userData.cards !== k) {
        c.mesh.userData.cards = k;
        // high 用全量卡片，medium 换成每棵树六成卡片的版本，low 关掉
        c.mesh.geometry = k === 1 ? c.full : c.lite;
        c.mesh.visible = k > 0;
      }
    }
    for (const l of this.litter) {
      const n = Math.max(1, Math.round(l.max * (d.litter ?? 1)));
      l.mesh.userData.limit = n;
    }
  }

  // 小物件保留原始实例顺序，每移动 8 米才重新筛选。树干和碰撞体始终保留。
  keepNearby(mesh, radius) {
    this.localBatches.push({
      mesh, radius, matrices: mesh.instanceMatrix.array.slice(), colors: mesh.instanceColor?.array.slice(),
    });
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.instanceColor?.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
  }

  updateLocalBatches(center) {
    if (this.lastCenter && Math.hypot(this.lastCenter.x - center.x, this.lastCenter.z - center.z) < 8) return;
    this.lastCenter = { x: center.x, z: center.z };
    for (const { mesh, radius, matrices, colors } of this.localBatches) {
      if (!mesh.visible) continue;
      const r2 = (radius * this.detailRadius) ** 2;
      const limit = mesh.userData.limit ?? matrices.length / 16;
      let n = 0;
      for (let i = 0; i < limit; i++) {
        const x = matrices[i * 16 + 12] - center.x, z = matrices[i * 16 + 14] - center.z;
        if (x * x + z * z > r2) continue;
        mesh.instanceMatrix.array.set(matrices.subarray(i * 16, i * 16 + 16), n * 16);
        if (colors) mesh.instanceColor.array.set(colors.subarray(i * 3, i * 3 + 3), n * 3);
        n++;
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (colors) mesh.instanceColor.needsUpdate = true;
    }
  }

  update(dt, center) {
    this.updateLocalBatches(center);
    this.time.value += dt;
    const u = this.grass.userData.uniforms;
    u.uCenter.value.set(center.x, center.z);
  }
}
