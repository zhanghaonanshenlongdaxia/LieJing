// 世界总装：地形 + 天空 + 植被 + 水体 + 营地 + 碰撞与查询
import * as THREE from 'three';
import { Terrain, makeDetailTexture, WATER_Y, LAKE, PLAY_RADIUS, ARENAS, CAMP, HALF, FOOD_SPOTS } from './terrain.js';
import { Sky } from './sky.js';
import { Flora } from './flora.js';
import { Camp } from './camp.js';
import { addTrail, makeBerryPatches } from './trail.js';
import { TEX } from '../core/texAssets.js';
const up = new THREE.Vector3(0, 1, 0);
const normal = new THREE.Vector3();

// 地表材质：按顶点权重混合草 / 土 / 岩三层 AI 贴图（路线图阶段 3.3）
// 贴图是偏差图（均值 0.5），所以顶点色仍然决定调色板，这里只乘上材质内部的明暗起伏。
const GROUND_VERT_PARS = /* glsl */ `
attribute vec4 aMix;
varying vec4 vMix;
varying vec3 vWPos;
varying vec3 vWNrm;
`;
const GROUND_VERT = /* glsl */ `
vMix = aMix;
vWPos = (modelMatrix * vec4(position, 1.0)).xyz;
vWNrm = normalize(mat3(modelMatrix) * normal);
`;
const GROUND_FRAG_PARS = /* glsl */ `
varying vec4 vMix;
varying vec3 vWPos;
varying vec3 vWNrm;
uniform sampler2D tGrassA;
uniform sampler2D tDirtA;
uniform sampler2D tRockA;
#ifdef GROUND_NORMALS
uniform sampler2D tGrassN;
uniform sampler2D tDirtN;
uniform sampler2D tRockN;
uniform float uNormalStr;
#endif
uniform vec3 uTile;
vec3 gGroundN;
`;
// 替换 map_fragment：三层的偏差图按权重混合后乘到顶点色上
const GROUND_FRAG_MAP = /* glsl */ `
{
  vec3 an = abs(normalize(vWNrm));
  float steep = smoothstep(0.42, 0.7, 1.0 - an.y);
  vec2 uvTop = vWPos.xz;
  vec2 uvSide = an.x > an.z ? vWPos.zy : vWPos.xy;
  float wD = clamp(max(vMix.x, vMix.z), 0.0, 1.0);
  float wR = clamp(max(vMix.y, vMix.w), 0.0, 1.0);
  float wG = clamp(1.0 - wD - wR, 0.0, 1.0);
  vec3 det = texture2D(tGrassA, uvTop * uTile.x).rgb * wG
           + texture2D(tDirtA, uvTop * uTile.y).rgb * wD;
  vec3 rTop = texture2D(tRockA, uvTop * uTile.z).rgb;
  #ifdef GROUND_SIDE
    // 陡坡用侧向投影，避免贴图在崖壁上被拉成条纹
    det += mix(rTop, texture2D(tRockA, uvSide * uTile.z).rgb, steep) * wR;
  #else
    det += rTop * wR;
  #endif
  diffuseColor.rgb *= mix(vec3(1.0), det * 2.0, 0.68);
  gGroundN = normalize(vWNrm);
  #ifdef GROUND_NORMALS
    vec3 nTS = (texture2D(tGrassN, uvTop * uTile.x).xyz * 2.0 - 1.0) * wG
             + (texture2D(tDirtN, uvTop * uTile.y).xyz * 2.0 - 1.0) * wD
             + (texture2D(tRockN, uvTop * uTile.z).xyz * 2.0 - 1.0) * wR;
    // 顶面投影：切线 = +X，副切线 = +Z（uv = 世界 xz）
    vec3 pert = vec3(nTS.x, 0.0, nTS.y);
    #ifdef GROUND_SIDE
      // 侧向投影的切线框架跟着投影面走，只有岩石层在陡坡上用
      vec3 pertSide = an.x > an.z ? vec3(0.0, nTS.y, nTS.x) : vec3(nTS.x, nTS.y, 0.0);
      pert = mix(pert, pertSide, steep * wR);
    #endif
    gGroundN = normalize(gGroundN + pert * uNormalStr);
  #endif
}
`;
// 替换 normal_fragment_maps：把世界空间法线转回视图空间
const GROUND_FRAG_NORMAL = /* glsl */ `
normal = normalize((viewMatrix * vec4(gGroundN, 0.0)).xyz);
`;

function makeGroundMaterial() {
  const g = TEX.grass;
  const d = TEX.dirt;
  const r = TEX.rock;
  if (!g || !d || !r || !g.a || !d.a || !r.a) {
    // 贴图没加载成功就退回原来的程序化细节贴图
    return new THREE.MeshLambertMaterial({ vertexColors: true, map: makeDetailTexture() });
  }
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94, metalness: 0 });
  const uniforms = {
    tGrassA: { value: g.a },
    tDirtA: { value: d.a },
    tRockA: { value: r.a },
    tGrassN: { value: g.n },
    tDirtN: { value: d.n },
    tRockN: { value: r.n },
    uNormalStr: { value: 1.1 },
    uTile: { value: new THREE.Vector3(1 / 10, 1 / 8, 1 / 18) },
  };
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + GROUND_VERT_PARS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + GROUND_VERT);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + GROUND_FRAG_PARS)
      .replace('#include <map_fragment>', GROUND_FRAG_MAP)
      .replace('#include <normal_fragment_maps>', GROUND_FRAG_NORMAL);
  };
  mat.customProgramCacheKey = () => 'ground';
  return mat;
}

const WATER_VERT = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec3 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;

const WATER_FRAG = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float uTime;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uSky;
varying vec3 vW;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec2 p = vW.xz * 0.28;
  float n = noise(p + vec2(uTime * 0.22, uTime * 0.15)) * 0.6 + noise(p * 2.4 - vec2(uTime * 0.31, -uTime * 0.12)) * 0.4;
  float sp = smoothstep(0.7, 0.92, n);
  vec3 col = mix(uDeep, uShallow, smoothstep(0.3, 0.75, n));
  col = mix(col, uSky, 0.3);
  col += sp * 0.55;
  gl_FragColor = vec4(col, 0.76 + sp * 0.2);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export class World {
  constructor(scene, quality) {
    this.scene = scene;
    this.terrain = new Terrain();
    this.arenas = ARENAS;
    this.foodSpots = FOOD_SPOTS; // 浆果丛：怪物饿了去这儿吃
    this.campPos = CAMP;

    this.sky = new Sky(scene, quality.camera);
    // 几何细节密度（路线图阶段 5）：怪物鳞片读 detail.monster，植被读 detail 里的三档比例
    this.detail = { monster: 1 };
    this.flora = new Flora(scene, this.terrain, quality);
    this.groundMat = makeGroundMaterial();
    this.ground = new THREE.Mesh(this.terrain.buildMesh(this.flora.treeSpots), this.groundMat);
    this.ground.receiveShadow = true;
    scene.add(this.ground);
    this.contacts = [];
    this.setDetailQuality(quality.detail);
    this.camp = new Camp(scene, this.terrain);
    this.interactables = this.camp.interactables;
    this.spawn = this.camp.spawn;
    this._water();
    const markers = addTrail(scene, this.terrain, this.flora);
    this.berries = makeBerryPatches(scene, this.terrain, this.foodSpots);
    this._buildGrid([...this.flora.colliders, ...markers]);
    this.minimap = this.terrain.buildMinimap(160);
  }

  // 共用软边顶点色网格。按实际坡度贴地，飞行时阴影变淡。
  updateContacts(hunter, monsters) {
    const count = monsters.length + 1;
    for (let i = 0; i < Math.max(count, this.contacts.length); i++) {
      let mesh = this.contacts[i];
      if (!mesh) {
        const geo = new THREE.PlaneGeometry(2, 2, 10, 10).rotateX(-Math.PI / 2);
        const col = [];
        const p = geo.attributes.position;
        for (let j = 0; j < p.count; j++) {
          const r = Math.hypot(p.getX(j), p.getZ(j));
          col.push(0.028, 0.016, 0.008, Math.max(0, 1 - r * r) ** 2);
        }
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
        const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
        mesh = new THREE.Mesh(geo, mat);
        this.scene.add(mesh);
        this.contacts.push(mesh);
      }
      mesh.visible = i < count;
      if (!mesh.visible) continue;
      const actor = i === 0 ? hunter : monsters[i - 1];
      const { x, z } = actor.pos;
      this.terrain.normalAt(x, z, normal);
      mesh.position.set(x, this.heightAt(x, z) + 0.035, z);
      mesh.quaternion.setFromUnitVectors(up, normal);
      mesh.rotateY(actor.yaw);
      mesh.scale.set(i ? actor.radius * 2.3 : 0.75, 1, i ? actor.cfg.bodyLen * 1.32 : 0.64);
      mesh.material.opacity = (this.sky.csm.lights[0].castShadow ? 0.32 : 0.56) / (1 + (actor.pose?.air || 0));
    }
  }

  _water() {
    const uniforms = THREE.UniformsUtils.merge([
      THREE.UniformsLib.fog,
      {
        uTime: { value: 0 },
        uShallow: { value: new THREE.Color('#4f9bb5') },
        uDeep: { value: new THREE.Color('#1f5678') },
        uSky: { value: new THREE.Color('#bcdcf2') },
      },
    ]);
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: WATER_VERT,
      fragmentShader: WATER_FRAG,
      transparent: true,
      fog: true,
      depthWrite: false,
    });
    const geo = new THREE.CircleGeometry(LAKE.r * 1.08, 56);
    geo.rotateX(-Math.PI / 2);
    this.water = new THREE.Mesh(geo, mat);
    this.water.position.set(LAKE.x, WATER_Y, LAKE.z);
    this.water.renderOrder = 2;
    this.scene.add(this.water);
    this.waterUniforms = uniforms;
  }

  _key(cx, cz) {
    return (cx + 512) * 2048 + (cz + 512);
  }

  _buildGrid(list) {
    this.cellSize = 8;
    this.grid = new Map();
    this.maxR = 0;
    for (const c of list) {
      const k = this._key(Math.floor(c.x / this.cellSize), Math.floor(c.z / this.cellSize));
      let arr = this.grid.get(k);
      if (!arr) {
        arr = [];
        this.grid.set(k, arr);
      }
      arr.push(c);
      this.maxR = Math.max(this.maxR, c.r);
    }
  }

  /** 把半径为 radius 的圆从树干/岩石里推出去 */
  collide(pos, radius) {
    const cs = this.cellSize;
    const cx = Math.floor(pos.x / cs);
    const cz = Math.floor(pos.z / cs);
    const range = Math.ceil((this.maxR + radius) / cs);
    let hit = false;
    for (let dz = -range; dz <= range; dz++) {
      for (let dx = -range; dx <= range; dx++) {
        const arr = this.grid.get(this._key(cx + dx, cz + dz));
        if (!arr) continue;
        for (let i = 0; i < arr.length; i++) {
          const c = arr[i];
          const ddx = pos.x - c.x;
          const ddz = pos.z - c.z;
          const rr = c.r + radius;
          const d2 = ddx * ddx + ddz * ddz;
          if (d2 < rr * rr) {
            const d = Math.sqrt(d2) || 1e-4;
            pos.x = c.x + (ddx / d) * rr;
            pos.z = c.z + (ddz / d) * rr;
            hit = true;
          }
        }
      }
    }
    return hit;
  }

  /** 限制在可活动范围内 */
  clampToPlay(pos, radius = 0.5) {
    const r = Math.hypot(pos.x, pos.z);
    const max = PLAY_RADIUS - radius;
    if (r > max) {
      pos.x *= max / r;
      pos.z *= max / r;
      return true;
    }
    return false;
  }

  heightAt(x, z) {
    return this.terrain.heightAt(x, z);
  }

  waterDepth(x, z) {
    return WATER_Y - this.terrain.heightAt(x, z);
  }

  /** 相机防穿地：返回 from→to 线段上可用的最大比例 t */
  cameraClip(from, to, margin = 0.45) {
    let t = 1;
    const steps = 10;
    for (let i = 1; i <= steps; i++) {
      const u = i / steps;
      const x = from.x + (to.x - from.x) * u;
      const y = from.y + (to.y - from.y) * u;
      const z = from.z + (to.z - from.z) * u;
      if (y < this.terrain.heightAt(x, z) + margin) {
        t = Math.max(0.12, (i - 1) / steps);
        break;
      }
    }
    return t;
  }

  /** 地表贴图按画质档降级：high 全开，medium 关侧向投影，low 再关法线 */
  setGroundQuality(q) {
    const m = this.groundMat;
    if (!m || !m.userData.uniforms) return;
    const normals = q !== 'low';
    const side = q === 'high';
    if (!!m.defines.GROUND_NORMALS === normals && !!m.defines.GROUND_SIDE === side) return;
    if (normals) m.defines.GROUND_NORMALS = 1;
    else delete m.defines.GROUND_NORMALS;
    if (side) m.defines.GROUND_SIDE = 1;
    else delete m.defines.GROUND_SIDE;
    m.needsUpdate = true;
  }

  /** 几何细节按画质档调密度（路线图阶段 5）：怪物鳞片、树冠叶片卡片、草丛、碎石与落叶 */
  setDetailQuality(d) {
    if (!d) return;
    this.detail.monster = d.monster ?? 1;
    this.flora.setDetail(d);
  }

  setTime(name) {
    this.sky.apply(name);
    const p = this.sky.preset;
    this.waterUniforms.uShallow.value.set(p.waterShallow);
    this.waterUniforms.uDeep.value.set(p.waterDeep);
    this.waterUniforms.uSky.value.set(p.horizon);
  }

  update(dt, camPos, focus, fx) {
    this.waterUniforms.uTime.value += dt;
    this.sky.update(dt, camPos, focus);
    this.flora.update(dt, focus);
    this.camp.update(dt, fx);
  }

  /** 把世界坐标转成小地图像素 */
  toMinimap(x, z, size) {
    return [((x + HALF) / (HALF * 2)) * size, ((z + HALF) / (HALF * 2)) * size];
  }
}
