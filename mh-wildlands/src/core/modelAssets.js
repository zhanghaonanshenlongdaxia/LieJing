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

/** 解析全部模型；必须在创建场景之前 await */
export function loadModelAssets() {
  const loader = new GLTFLoader();
  const jobs = [];
  for (const [path, uri] of Object.entries(files)) {
    const m = path.match(/\/models\/(.+)\.glb$/);
    if (!m) continue;
    const name = m[1];
    jobs.push(
      new Promise((res) => {
        loader.parse(
          uriToBuffer(uri),
          '',
          (gltf) => {
            const g = new THREE.Group();
            gltf.scene.updateMatrixWorld(true);
            gltf.scene.traverse((o) => {
              if (o.isMesh) {
                const mesh = new THREE.Mesh(o.geometry, o.material);
                mesh.applyMatrix4(o.matrixWorld);
                mesh.castShadow = true;
                g.add(mesh);
              }
            });
            MODELS[name] = g;
            res();
          },
          () => res(), // 单个失败就当没有，对应物件退回程序化几何体
        );
      }),
    );
  }
  return Promise.all(jobs).then(() => MODELS);
}
