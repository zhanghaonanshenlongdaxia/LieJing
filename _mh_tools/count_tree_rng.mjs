// 量一下"改动前的建树函数"一共消耗了多少次随机数（路线图阶段 5.2 用）
// 改动前 buildBroadleaf / buildConifer / buildGiant 和树木摆放共用同一条 rng，
// 现在建树改用另一条随机数流，摆放前要先空跑同样次数，树木位置才能和改动前逐棵一致。
import * as THREE from 'file:///D:/WebGames/WILDLANDS/mh-wildlands/node_modules/three/build/three.module.js';
import { mergeGeometries } from 'file:///D:/WebGames/WILDLANDS/mh-wildlands/node_modules/three/examples/jsm/utils/BufferGeometryUtils.js';

let n = 0;
const rng = () => {
  n++;
  return Math.random();
};
const vnoise = () => 0.5;

function paint(geo, color, jitter, r) {
  const c = new THREE.Color(color);
  const cnt = geo.attributes.position.count;
  for (let i = 0; i < cnt; i++) r();
  return geo;
}
function prep(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  return g;
}
function prepUv(geo) {
  return geo.index ? geo.toNonIndexed() : geo;
}
function lumpy(geo) {
  return geo;
}

function buildBroadleaf(r) {
  const parts = [];
  const trunk = prepUv(new THREE.CylinderGeometry(0.2, 0.38, 3.4, 7));
  trunk.translate(0, 1.7, 0);
  paint(trunk, '#5a452e', 0.25, r);
  const blobs = [
    [1.9, 0, 4.4, 0, '#3e7a2f'],
    [1.5, 1.1, 3.7, 0.5, '#4b8a36'],
    [1.4, -0.9, 3.9, -0.7, '#57963d'],
    [1.2, 0.2, 5.5, -0.3, '#346b2a'],
  ];
  for (const [rad, x, y, z, c] of blobs) {
    const g = prep(lumpy(new THREE.IcosahedronGeometry(rad, 1), 0.16));
    g.translate(x, y, z);
    parts.push(paint(g, c, 0.3, r));
  }
  return { trunk, canopy: mergeGeometries(parts) };
}
function buildConifer(r) {
  const parts = [];
  const trunk = prepUv(new THREE.CylinderGeometry(0.16, 0.3, 2.2, 6));
  trunk.translate(0, 1.1, 0);
  paint(trunk, '#4f3d2a', 0.25, r);
  const cones = [
    [2.0, 2.6, 2.9, '#2c5c2b'],
    [1.6, 2.3, 4.3, '#33682f'],
    [1.15, 2.0, 5.6, '#3b7434'],
    [0.7, 1.7, 6.8, '#447f3a'],
  ];
  for (const [rad, h, y, c] of cones) {
    const g = prep(new THREE.ConeGeometry(rad, h, 8));
    g.translate(0, y, 0);
    parts.push(paint(g, c, 0.3, r));
  }
  return { trunk, canopy: mergeGeometries(parts) };
}
function buildGiant(r) {
  const parts = [];
  const trunkParts = [];
  const trunk = prepUv(new THREE.CylinderGeometry(0.75, 1.3, 11, 9));
  trunk.translate(0, 5.5, 0);
  trunkParts.push(paint(trunk, '#4d3b28', 0.3, r));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + r();
    const g = prepUv(new THREE.CylinderGeometry(0.12, 0.5, 2.6, 5));
    g.translate(0, 1.3, 0);
    g.rotateZ(0.95);
    g.rotateY(a);
    g.translate(Math.sin(a) * 0.9, 0, Math.cos(a) * 0.9);
    trunkParts.push(paint(g, '#463523', 0.3, r));
  }
  const blobs = [
    [4.6, 0, 13, 0, '#2f6b2a'],
    [3.4, 3.5, 11.2, 1.0, '#3a7a30'],
    [3.2, -3.2, 11.5, -1.5, '#468a36'],
    [3.0, 0.5, 10.8, 3.4, '#285e25'],
  ];
  for (const [rad, x, y, z, c] of blobs) {
    const g = prep(lumpy(new THREE.IcosahedronGeometry(rad, 1), 0.18));
    g.translate(x, y, z);
    parts.push(paint(g, c, 0.35, r));
  }
  return { trunk: mergeGeometries(trunkParts), canopy: mergeGeometries(parts) };
}

const out = {};
for (const [name, fn] of [['broadleaf', buildBroadleaf], ['conifer', buildConifer], ['giant', buildGiant]]) {
  n = 0;
  fn(rng);
  out[name] = n;
}
out.total = out.broadleaf + out.conifer + out.giant;
console.log(JSON.stringify(out));
