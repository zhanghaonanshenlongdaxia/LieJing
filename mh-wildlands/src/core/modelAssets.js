// AI 生成的 3D 模型（路线图阶段 4）
// 文件放在 src/assets/models，用 ?inline 以 base64 内联进包（和音频、贴图同一套做法），
// 解码走 GLTFLoader.parse，不依赖 file:// 下的 fetch。
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const files = import.meta.glob('../assets/models/*.glb', { eager: true, query: '?inline', import: 'default' });

/** 名字 → THREE.Group（已按 primitive 拆成子网格，顺序与 GLB 里一致） */
export const MODELS = {};

function uriToBuffer(uri) {
  const b64 = uri.slice(uri.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

const sources = new Map(Object.entries(files).map(([path, uri]) => [path.split('/').pop().slice(0, -4), uri]));
const pending = new Map();
const loader = new GLTFLoader();

async function decode(name) {
  const uri = sources.get(name);
  if (!uri) return;
  try {
    const gltf = await loader.parseAsync(uriToBuffer(uri), '');
    const group = new THREE.Group();
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse(o => {
      if (!o.isMesh) return;
      const mesh = new THREE.Mesh(o.geometry, o.material);
      mesh.applyMatrix4(o.matrixWorld);
      mesh.castShadow = true;
      group.add(mesh);
    });
    if (group.children.length) MODELS[name] = group;
  } catch (error) {
    console.warn('模型解码失败，使用备用外观', name, error);
  }
}

// 工具页不传参数时保留全量加载。并发预览和换装共享同一个解码任务。
export async function loadModelAssets(names = sources.keys()) {
  const jobs = [];
  for (const name of names) {
    if (!pending.has(name)) pending.set(name, decode(name));
    jobs.push(pending.get(name));
  }
  await Promise.all(jobs);
  return MODELS;
}

export function gearModels(weapon, tier, armor) {
  return ['gear_' + weapon + (tier + 1),
    ...['helm', 'chest', 'shoulder', 'waist'].map(piece => 'gear_a' + (armor + 1) + '_' + piece)];
}
