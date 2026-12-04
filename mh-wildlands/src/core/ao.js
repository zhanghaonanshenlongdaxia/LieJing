// 环境光遮蔽：在 three 的 GTAOPass 上做三处定制
// 1) G-Buffer 阶段隐藏半透明 / 自定义顶点位移的物体（草、水面、天空、粒子、刀光），避免黑边与错位
// 2) G-Buffer 阶段不重复渲染阴影贴图（否则每帧多跑一遍阴影）
// 3) 支持按画质档缩放 AO 分辨率
import * as THREE from 'three';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

export class AOPass extends GTAOPass {
  constructor(scene, camera, { scale = 1 } = {}) {
    super(scene, camera, 1, 1);
    this.scale = scale;
    // 双面：旗帜、帆布等平面在 G-Buffer 里不被背面剔除
    this.normalMaterial.side = THREE.DoubleSide;
  }

  setScale(scale) {
    if (scale === this.scale) return;
    this.scale = scale;
    const w = this._fullW || 1;
    const h = this._fullH || 1;
    this.setSize(w, h);
  }

  setSize(width, height) {
    this._fullW = width;
    this._fullH = height;
    super.setSize(Math.max(2, Math.round(width * this.scale)), Math.max(2, Math.round(height * this.scale)));
  }

  _overrideVisibility() {
    const cache = this._visibilityCache;
    this.scene.traverse((o) => {
      if (!o.visible) return;
      const m = o.material;
      const skip = o.isPoints || o.isLine || o.isSprite || o.userData.noAO || (m && (m.transparent || m.depthWrite === false));
      if (skip) {
        o.visible = false;
        cache.push(o);
      }
    });
  }

  _renderOverride(renderer, overrideMaterial, renderTarget, clearColor, clearAlpha) {
    const sm = renderer.shadowMap;
    const auto = sm.autoUpdate;
    sm.autoUpdate = false;
    super._renderOverride(renderer, overrideMaterial, renderTarget, clearColor, clearAlpha);
    sm.autoUpdate = auto;
  }
}
