// 北门与林间路标。静态木构、金属包边和石块共用顶点色材质。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/utils.js';
import { trailX, CAMP, ARENAS } from './terrain.js';

function batch() {
  const parts = [];
  const up = new THREE.Vector3(0, 1, 0);
  function add(geo, tint, x, y, z) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    const c = new THREE.Color(tint);
    const colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) c.toArray(colors, i);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    parts.push(g.translate(x, y, z));
  }
  function pole(a, b, r1, r2, tint, sides = 7) {
    const delta = new THREE.Vector3().subVectors(b, a);
    const g = new THREE.CylinderGeometry(r2, r1, delta.length(), sides);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, delta.normalize()));
    add(g, tint, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  }
  function finish(scene, instances = 0) {
    const geo = mergeGeometries(parts);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const mesh = instances ? new THREE.InstancedMesh(geo, mat, instances) : new THREE.Mesh(geo, mat);
    mesh.castShadow = !instances;
    mesh.receiveShadow = true;
    scene.add(mesh);
    return mesh;
  }
  return { add, pole, finish };
}

const timber = 0x643c27, bark = 0x412b25, brass = 0xda9b43, bone = 0xffe4a7;
const enamel = 0x196365, ember = 0xb83b22;
const v = (x, y, z) => new THREE.Vector3(x, y, z);

// 两面织旗共用一张原创纹样。顶部固着横杆，下摆随风，图案随几何体一起弯曲。
function bannerMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const c = canvas.getContext('2d');
  c.fillStyle = '#9f2b1b';
  c.fillRect(0, 0, 256, 512);
  c.fillStyle = '#681c19';
  c.fillRect(0, 0, 256, 48);
  c.fillRect(0, 397, 256, 115);
  const motif = (pairs, color = '#ffdf8c') => {
    c.fillStyle = color;
    c.beginPath();
    for (const [x, y] of pairs) c.lineTo(x, y);
    c.closePath();
    c.fill();
  };
  motif([[128,98],[153,190],[128,230],[103,190]]);
  motif([[128,346],[176,275],[128,214],[80,275]]);
  motif([[128,307],[147,275],[128,251],[109,275]], '#8a251f');
  for (let i = 0; i < 2; i++) {
    motif([[26,115],[56,173],[91,192],[110,232],[76,263],[80,224],[38,200]]);
    motif([[33,222],[67,262],[61,304],[100,343],[74,338],[32,292]]);
    motif([[8,5],[16,5],[16,373],[128,457],[128,472],[8,386]]);
    c.fillStyle = '#ffda82';
    c.fillRect(0, 46, 256, 8);
    c.fillRect(22, 65, 105, 3);
    c.translate(256, 0);
    c.scale(-1, 1);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide });
}

export function makeGate(group) {
  const b = batch();
  const mat = bannerMaterial();
  const flags = [];
  const z = -13;
  const rng = mulberry32(102);
  for (const side of [-1, 1]) {
    const x = side * 5.2;
    const post = (lo, hi, r1, r2, color) => b.pole(v(x, lo, z), v(x, hi, z), r1, r2, color, 8);
    post(-0.15, 6.25, 0.37, 0.23, timber);
    post(-0.12, 0.8, 0.59, 0.48, 0x50483e);
    post(0.78, 1.25, 0.46, 0.42, enamel);
    post(5.1, 5.97, 0.32, 0.34, bark);
    for (const h of [0.8, 1.2, 1.35, 5.05, 5.81, 5.96]) post(h, h + 0.082, h < 2 ? 0.46 : 0.36, h < 2 ? 0.46 : 0.36, brass);
    post(6, 6.9, 0.33, 0, bone);
    b.pole(v(x, 3.94, z), v(x - side * 1.7, 5.55, z), 0.19, 0.15, timber);
    b.pole(v(x + side * 0.68, 5.26, z + 0.33), v(x - side * 1.8, 5.26, z + 0.33), 0.092, 0.084, brass);
    const geo = new THREE.PlaneGeometry(1.48, 3, 8, 12);
    const a = geo.attributes.position;
    for (let i = 0; i < a.count; i++) {
      const dy = (1.5 - a.getY(i)) / 3;
      a.setY(i, a.getY(i) - 0.61 * (1 - Math.abs(a.getX(i)) / 0.74) * dy ** 5);
    }
    const flag = new THREE.Mesh(geo, mat);
    flag.position.set(x - side * 0.85, 3.75, z + 0.36);
    flag.userData.sx = side;
    flag.castShadow = true;
    group.add(flag);
    flags.push(flag);
    // 向外延伸的护栏和灯笼
    b.pole(v(x, 4.95, z), v(x + side * 1.55, 5.31, z), 0.13, 0.08, bark);
    const lx = x + side * 1.27;
    b.pole(v(lx, 5.2, z), v(lx, 4.44, z), 0.027, 0.027, bark);
    b.pole(v(lx, 3.9, z), v(lx, 4.54, z), 0.24, 0.28, 0xffaf48);
    b.pole(v(lx, 4.53, z), v(lx, 4.76, z), 0.4, 0.09, enamel);
    b.pole(v(lx, 3.77, z), v(lx, 3.94, z), 0.19, 0.32, bark);
    for (let i = 0; i < 5; i++) {
      const px = x + side * (0.48 + 1.72 * i);
      const pz = z + 0.62 * i;
      b.pole(v(px, -0.25, pz), v(px, 1.35 + rng() * 0.53, pz), 0.17, 0.12, timber);
      if (i < 4) for (const y of [0.52, 1.03]) b.pole(v(px, y, pz), v(px + side * 1.72, y + 0.08, pz + 0.62), 0.098, 0.085, bark);
    }
  }
  b.pole(v(-6.1, 5.58, z), v(6.1, 5.58, z), 0.235, 0.235, bark, 8);
  b.add(new THREE.BoxGeometry(12.7, 0.12, 0.66), brass, 0, 5.84, z);
  // 角冠徽章与垂挂的陶片
  for (const side of [-1, 1]) {
    const p = (x, y) => v(x * side, y, z + 0.28);
    b.pole(p(0.21, 5.43), p(1.08, 5.94), 0.24, 0.15, bone);
    b.pole(p(1.08, 5.94), p(1.5, 6.79), 0.15, 0, bone);
    b.pole(p(0.78, 5.8), p(0.88, 6.44), 0.11, 0, bone);
    for (let i = 0; i < 4; i++) {
      const x = side * (0.92 + i * 0.57);
      const bottom = 5.11 - 0.27 * Math.sin(i + 0.25);
      b.pole(v(x, 5.5, z), v(x, bottom, z), 0.022, 0.022, bark);
      b.add(new THREE.OctahedronGeometry(0.155).scale(1, 2, 0.5), i % 2 ? brass : enamel, x, bottom, z);
    }
  }
  for (const [r, offset, tint] of [[0.83, 0.39, brass], [0.7, 0.51, enamel], [0.36, 0.65, bone], [0.19, 0.72, ember]]) {
    b.add(new THREE.BoxGeometry(r, r, 0.16).rotateZ(Math.PI / 4), tint, 0, 5.52, z + offset);
  }
  b.finish(group);
  return flags;
}

export function addTrail(scene, terrain, flora) {
  const b = batch();
  const posts = [-5.2, 5.2].map(x => ({ x, z: CAMP.z - 13, r: 0.51 }));
  // 矮石堆上绑朱绳和指路角，朝向沿路的下一段。
  for (const [z, side] of [[143, 1], [130, -1], [116, 1], [98, -1]]) {
    const x = trailX(z) + side * 4.1;
    const y = terrain.heightAt(x, z);
    posts.push({ x, z, r: 0.43 });
    for (let i = 0; i < 3; i++) {
      b.add(new THREE.IcosahedronGeometry(0.68 - i * 0.13).scale(1, 0.56, 0.84).rotateY(i), i % 2 ? 0x584d42 : 0x807563, x, y + i * 0.26, z);
    }
    b.pole(v(x, y, z), v(x, y + 2.45, z), 0.18, 0.1, bark);
    b.pole(v(x, y + 1.35, z), v(x, y + 1.95, z), 0.18, 0.18, ember);
    b.pole(v(x, y + 1.87, z), v(x, y + 1.95, z), 0.2, 0.2, brass);
    b.pole(v(x, y + 2.22, z), v(x + 0.5, y + 2.66, z - 0.35), 0.16, 0, bone);
    b.add(new THREE.BoxGeometry(0.31, 0.9, 0.05).rotateZ(side * 0.32), ember, x + side * 0.18, y + 1.16, z + 0.06);
  }
  b.finish(scene);

  // 低模花丛用一个实例批次。沿着小路两侧成簇分布，留出战斗核心区。
  const flowers = batch();
  const rng = mulberry32(9102);
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4;
    const x = Math.sin(a) * 0.25, z = Math.cos(a) * 0.25;
    const h = 0.25 + rng() * 0.32;
    flowers.pole(v(x, -0.04, z), v(x * 1.4, h, z * 1.4), 0.025, 0.012, 0x4c702d, 3);
    flowers.add(new THREE.OctahedronGeometry(0.096).scale(1, 0.83, 1), i % 2 ? 0xffad27 : 0xffefb4, x * 1.4, h, z * 1.4);
  }
  const mesh = flowers.finish(scene, 600);
  const obj = new THREE.Object3D();
  let count = 0;
  for (let i = 0; i < 120; i++) {
    let z = 90 + rng() * 67;
    let x = trailX(z) + (rng() < 0.5 ? 1 : -1) * (4.1 + rng() * 4.2);
    if (i >= 66) {
      const a = ARENAS[i % ARENAS.length], angle = rng() * Math.PI * 2;
      z = a.z + Math.cos(angle) * a.r * 0.77;
      x = a.x + Math.sin(angle) * a.r * 0.77;
    }
    for (let k = 0; k < 5; k++) {
      const px = x + (rng() - 0.5) * 2.5, pz = z + (rng() - 0.5) * 2;
      obj.position.set(px, terrain.heightAt(px, pz), pz);
      obj.rotation.y = rng() * 6.28;
      obj.scale.setScalar(0.48 + rng() * 0.84);
      obj.updateMatrix();
      mesh.setMatrixAt(count++, obj.matrix);
    }
  }
  mesh.receiveShadow = true;
  mesh.userData.noAO = true;
  flora.keepNearby(mesh, 58);
  return posts;
}

// 沿用怪物已有的觅食点。一丛对应一个可采集目标，枝叶与浆果合在同一网格。
export function makeBerryPatches(scene, terrain, spots) {
  const bush = batch();
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4;
    const x = Math.sin(a) * 0.46, z = Math.cos(a) * 0.46;
    const h = i % 2 ? 0.65 : 0.45;
    bush.add(new THREE.IcosahedronGeometry(0.54).scale(0.94, 0.86, 0.92), i % 2 ? 0x28735c : 0x568340, x, h - 0.1, z);
    for (let j = 0; j < 3; j++) {
      bush.add(new THREE.IcosahedronGeometry(0.115), j === 1 ? 0xff8446 : 0xf33621, x * 1.45 + Math.cos(j * 2.1) * 0.13, h + 0.26 + j * 0.05, z * 1.45 + Math.sin(j * 2.1) * 0.13);
    }
  }
  const base = bush.finish(scene);
  return spots.map(({ x, z }, i) => {
    const mesh = i === 0 ? base : base.clone();
    mesh.position.set(x, terrain.heightAt(x, z), z);
    if (i) scene.add(mesh);
    return { id: i, pos: mesh.position, mesh, label: '采摘浆果 · 补充携行食料', type: 'berry' };
  });
}
