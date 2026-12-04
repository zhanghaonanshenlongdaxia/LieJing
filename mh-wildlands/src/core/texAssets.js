// AI 生成的材质贴图（路线图阶段 3）
// 文件放在 src/assets/tex，用 ?inline 以 base64 内联进包，和音频同一套做法
// （单文件构建双击运行时不依赖 file:// 下的 fetch）。
//
// ★ 贴图存的不是反照率，而是"偏差图"：每通道均值钉在 0.5，着色器里按 base * tex * 2 使用。
//   颜色（调色板）仍由代码/顶点色决定，AI 只提供材质内部的明暗与色相起伏，
//   所以贴图不会和现有的纯色低模风格打架，AI 图偏色也带不偏整体色调。
//   三张一组：_a 偏差图、_n 切线空间法线、_o ORM（R=环境光遮蔽 G=粗糙度倍率 B=金属度）。
import * as THREE from 'three';

const files = import.meta.glob('../assets/tex/*.webp', { eager: true, query: '?inline', import: 'default' });

/** 名字 → { a, n, o }；loadTexAssets() 完成后才有内容 */
export const TEX = {};

function setup(t) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace; // 偏差图/法线/ORM 都是线性数据，不能做 sRGB 解码
  t.anisotropy = 8;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** 解码全部贴图；必须在创建场景之前 await，否则未解码的贴图会被采样成黑色 */
export function loadTexAssets() {
  const loader = new THREE.TextureLoader();
  const jobs = [];
  for (const [path, uri] of Object.entries(files)) {
    const m = path.match(/\/tex\/(.+)_(a|n|o)\.webp$/);
    if (!m) continue;
    const [, name, kind] = m;
    jobs.push(
      new Promise((res) => {
        loader.load(
          uri,
          (t) => {
            (TEX[name] ||= {})[kind] = setup(t);
            res();
          },
          undefined,
          () => res(), // 单张失败就当没有，对应材质会退回纯色
        );
      }),
    );
  }
  return Promise.all(jobs).then(() => TEX);
}

// 贴图是偏差图（均值 0.5），three 的 map 是直接相乘，所以把材质颜色乘 2 抵消掉，
// 这样材质自己的 color / 顶点色仍然是调色板，不用改任何着色器。
function withRepeat(t, rx, ry) {
  if (!rx && !ry) return t;
  const c = t.clone(); // clone 共享同一份图像数据，不会重复上传显存
  c.repeat.set(rx || 1, ry || 1);
  c.needsUpdate = true;
  return c;
}

/**
 * 把偏差图接到一个已有材质上：颜色保持材质自己的 color / vertexColors，
 * 只乘上贴图的明暗起伏；法线、粗糙度、遮蔽按需启用。
 * @param {THREE.MeshStandardMaterial|THREE.MeshLambertMaterial} mat
 * @param {string} name TEX 里的名字
 * @param {{normal?:number, rough?:number, ao?:number, metal?:boolean, repeat?:[number,number]}} o
 */
export function applyDetail(mat, name, o = {}) {
  const set = TEX[name];
  if (!set || !set.a) return mat;
  const [rx, ry] = o.repeat || [];
  mat.map = withRepeat(set.a, rx, ry);
  if (set.n && o.normal !== 0) {
    mat.normalMap = withRepeat(set.n, rx, ry);
    if (o.normal) mat.normalScale.set(o.normal, o.normal);
  }
  if (set.o) {
    if (o.rough !== 0) mat.roughnessMap = withRepeat(set.o, rx, ry);
    if (o.ao !== 0) mat.aoMap = withRepeat(set.o, rx, ry);
    if (o.metal) mat.metalnessMap = withRepeat(set.o, rx, ry);
  }
  mat.color.multiplyScalar(2);
  mat.needsUpdate = true;
  return mat;
}
