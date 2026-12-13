// 营地：营帐、篝火、补给箱、铁匠铺、旗帜与栅栏
import * as THREE from 'three';
import { mulberry32 } from '../core/utils.js';
import { CAMP } from './terrain.js';
import { applyDetail } from '../core/texAssets.js';
import { makeGate } from './trail.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// 木桩、箱体和围栏按材质归并，保留灯与动态旗面。
function batchCamp(group) {
  group.updateMatrixWorld(true);
  const inverse = group.matrixWorld.clone().invert();
  const groups = new Map();
  group.traverse(o => {
    if (!o.isMesh) return;
    if (!groups.has(o.material)) groups.set(o.material, []);
    groups.get(o.material).push(o);
  });
  for (const [mat, meshes] of groups) {
    if (meshes.length < 2) continue;
    const parts = meshes.map(m => {
      const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
      return g.applyMatrix4(m.matrixWorld).applyMatrix4(inverse);
    });
    const merged = new THREE.Mesh(mergeGeometries(parts), mat);
    merged.castShadow = merged.receiveShadow = true;
    group.add(merged);
    for (const m of meshes) m.removeFromParent();
  }
}

function lam(color, opts = {}) {
  return new THREE.MeshLambertMaterial({ color, flatShading: true, ...opts });
}

function box(w, h, d, mat, x, y, z, parent, ry = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function cyl(rt, rb, h, seg, mat, x, y, z, parent) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export class Camp {
  constructor(scene, terrain) {
    this.group = new THREE.Group();
    const h0 = terrain.heightAt(CAMP.x, CAMP.z);
    this.group.position.set(CAMP.x, h0, CAMP.z);
    scene.add(this.group);
    const g = this.group;
    const rng = mulberry32(99);
    const wood = lam('#6b4a2c');
    const darkWood = lam('#4a3320');
    const canvasM = lam('#cdb98c');
    const canvasDark = lam('#8c7a58');
    const stone = lam('#7d7a74');
    const iron = lam('#3c3f46');
    // 帆布与铁器的 AI 贴图（路线图阶段 3.3）；贴图是偏差图，颜色仍由上面的色值决定
    applyDetail(canvasM, 'canvas', { normal: 0.7, repeat: [4, 2] });
    applyDetail(canvasDark, 'canvas', { normal: 0.7, repeat: [3, 2] });
    applyDetail(iron, 'metal', { normal: 0.5 });
    const blue = lam('#2f5d8c');

    // 营帐（三角棱柱）
    const tent = new THREE.Group();
    const prism = new THREE.Mesh(new THREE.CylinderGeometry(3.6, 3.6, 6.5, 3), canvasM);
    prism.rotation.x = -Math.PI / 2;
    prism.scale.set(1, 1, 0.62);
    prism.position.y = 3.6 * 0.5 * 0.62;
    prism.castShadow = true;
    prism.receiveShadow = true;
    tent.add(prism);
    const flap = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 0.08, 3), canvasDark);
    flap.rotation.x = -Math.PI / 2;
    flap.scale.set(1, 1, 0.62);
    flap.position.set(0, 3.6 * 0.5 * 0.62 - 0.02, -3.27);
    tent.add(flap);
    const door = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 0.1, 3), lam('#1c1814'));
    door.rotation.x = -Math.PI / 2;
    door.scale.set(1, 1, 0.62);
    door.position.set(0, 3.6 * 0.5 * 0.62 - 0.05, -3.33);
    tent.add(door);
    box(0.16, 3.5, 0.16, darkWood, 3.1, 1.75, -3.3, tent);
    box(0.16, 3.5, 0.16, darkWood, -3.1, 1.75, -3.3, tent);
    box(6.4, 0.16, 0.16, darkWood, 0, 3.4, -3.3, tent);
    tent.position.set(0, 0, 9);
    g.add(tent);

    // 篝火
    this.firePos = new THREE.Vector3(CAMP.x, h0 + 0.5, CAMP.z);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(0.28 + rng() * 0.1), stone);
      r.position.set(Math.sin(a) * 1.15, 0.12, Math.cos(a) * 1.15);
      r.castShadow = true;
      g.add(r);
    }
    for (let i = 0; i < 4; i++) {
      const log = cyl(0.11, 0.13, 1.5, 6, darkWood, 0, 0.2, 0, g);
      log.rotation.set(Math.PI / 2 - 0.25, (i / 4) * Math.PI, 0, 'YXZ');
    }
    this.fireLight = new THREE.PointLight(0xff8a3c, 60, 30, 2);
    this.fireLight.position.set(0, 1.2, 0);
    g.add(this.fireLight);

    // 补给箱
    const supply = new THREE.Group();
    box(1.5, 0.9, 1.0, blue, 0, 0.45, 0, supply);
    box(1.56, 0.14, 1.06, lam('#c8b06a'), 0, 0.92, 0, supply);
    box(0.2, 0.3, 0.06, iron, 0, 0.6, -0.52, supply);
    supply.position.set(-7, 0, 1.5);
    supply.rotation.y = 0.5;
    g.add(supply);

    // 铁匠铺：熔炉 + 铁砧 + 武器架
    const smith = new THREE.Group();
    box(2.0, 1.1, 1.6, stone, 0, 0.55, 0, smith);
    const ember = box(1.2, 0.08, 0.9, new THREE.MeshBasicMaterial({ color: 0xff7a2a }), 0, 1.12, 0, smith);
    ember.castShadow = false;
    cyl(0.3, 0.42, 2.2, 6, stone, 0.6, 2.2, 0.45, smith);
    box(0.6, 0.35, 0.5, darkWood, -2.0, 0.18, 0.6, smith);
    box(0.34, 0.4, 0.3, iron, -2.0, 0.55, 0.6, smith);
    box(1.0, 0.2, 0.42, iron, -2.0, 0.85, 0.6, smith);
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.5, 6), iron);
    horn.rotation.z = -Math.PI / 2;
    horn.position.set(-1.35, 0.85, 0.6);
    smith.add(horn);
    for (let i = 0; i < 3; i++) {
      const blade = box(0.08, 1.7, 0.22, lam('#9aa3ad'), 2.0 + i * 0.4, 0.95, 1.2, smith);
      blade.rotation.z = 0.12 * (i - 1);
    }
    box(1.6, 0.1, 0.1, darkWood, 2.4, 0.5, 1.2, smith);
    this.forgeLight = new THREE.PointLight(0xff6a22, 25, 16, 2);
    this.forgeLight.position.set(0, 1.8, -0.6);
    smith.add(this.forgeLight);
    smith.position.set(8, 0, 2.5);
    smith.rotation.y = -0.45;
    g.add(smith);

    // 木桶与箱子
    const barrelM = lam('#7a5632');
    for (let i = 0; i < 4; i++) {
      const b = cyl(0.42, 0.38, 1.0, 9, barrelM, -4.5 + i * 0.95 + rng() * 0.2, 0.5, 7.2 + rng() * 0.8, g);
      b.rotation.y = rng() * 3;
    }
    box(1.0, 1.0, 1.0, wood, 4.4, 0.5, 8.2, g, 0.3);
    box(0.8, 0.8, 0.8, wood, 5.5, 0.4, 7.6, g, -0.2);
    box(0.7, 0.7, 0.7, wood, 4.6, 1.35, 8.1, g, 0.7);

    // 栅栏（南侧弧形）
    for (let i = 0; i < 16; i++) {
      const a = Math.PI * 0.12 + (i / 15) * Math.PI * 0.76;
      const x = Math.sin(a) * 15.5;
      const z = Math.cos(a) * 15.5;
      cyl(0.12, 0.14, 1.5 + rng() * 0.3, 6, darkWood, x, 0.75, z, g);
      if (i < 15) {
        const a2 = Math.PI * 0.12 + ((i + 1) / 15) * Math.PI * 0.76;
        const x2 = Math.sin(a2) * 15.5;
        const z2 = Math.cos(a2) * 15.5;
        const len = Math.hypot(x2 - x, z2 - z);
        const rail = box(0.08, 0.12, len, wood, (x + x2) / 2, 1.05, (z + z2) / 2, g);
        rail.rotation.y = Math.atan2(x2 - x, z2 - z);
        const rail2 = box(0.08, 0.12, len, wood, (x + x2) / 2, 0.55, (z + z2) / 2, g);
        rail2.rotation.y = rail.rotation.y;
      }
    }

    batchCamp(g);
    this.flags = makeGate(g);

    const wp = (x, z) => new THREE.Vector3(CAMP.x + x, h0, CAMP.z + z);
    this.interactables = [
      { type: 'supply', label: '补给品箱', pos: wp(-7, 1.5), r: 2.8 },
      { type: 'smithy', label: '铁匠铺', pos: wp(8, 2.5), r: 3.4 },
      { type: 'tent', label: '营帐（返回据点）', pos: wp(0, 5.2), r: 3.2 },
    ];
    this.spawn = { pos: wp(0, -4), yaw: Math.PI };
    this.time = 0;
  }

  update(dt, fx) {
    this.time += dt;
    const t = this.time;
    this.fireLight.intensity = 55 + Math.sin(t * 11) * 8 + Math.sin(t * 23.7) * 6 + Math.sin(t * 5.3) * 5;
    this.forgeLight.intensity = 22 + Math.sin(t * 3.1) * 4;
    for (const f of this.flags) {
      const p = f.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const y = p.getY(i);
        const wave = Math.sin(t * 3.2 + y * 1.8 + x * 2.0 + f.userData.sx);
        p.setZ(i, (0.11 + wave * 0.18) * (1.5 - y) / 3);
      }
      p.needsUpdate = true;
    }
    if (fx) {
      fx.campfire(this.firePos, dt);
    }
  }
}
