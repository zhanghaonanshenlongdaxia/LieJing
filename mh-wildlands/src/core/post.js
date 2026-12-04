// 后期处理（路线图阶段 6）：带深度纹理的场景 Pass、景深、运动模糊、调色
// 渲染链：场景(带深度) → AO → 景深 → Bloom → 运动模糊 → OutputPass(色调映射) → 调色
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/**
 * 场景 Pass：把场景渲进带深度纹理的 RT，再拷进合成链。
 * 景深需要正确的场景深度，而 GTAO 的 G-Buffer 里没有草和落叶（它们用了自定义顶点位移），
 * 所以深度只能从主渲染拿。
 */
export class SceneDepthPass extends Pass {
  constructor(scene, camera, { type = THREE.HalfFloatType } = {}) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.needsSwap = false;
    const depthTexture = new THREE.DepthTexture(1, 1);
    depthTexture.format = THREE.DepthFormat;
    depthTexture.type = THREE.UnsignedIntType;
    depthTexture.minFilter = THREE.NearestFilter;
    depthTexture.magFilter = THREE.NearestFilter;
    this.rt = new THREE.WebGLRenderTarget(1, 1, {
      type,
      depthTexture,
      depthBuffer: true,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
    });
    this.copy = new FullScreenQuad(
      new THREE.MeshBasicMaterial({ map: this.rt.texture, depthTest: false, depthWrite: false, toneMapped: false })
    );
  }

  get depthTexture() {
    return this.rt.depthTexture;
  }

  setSize(w, h) {
    this.rt.setSize(Math.max(2, w), Math.max(2, h));
  }

  render(renderer, writeBuffer, readBuffer) {
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.rt);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(readBuffer);
    this.copy.render(renderer);
    renderer.setRenderTarget(prev);
  }

  dispose() {
    this.rt.dispose();
    this.copy.dispose();
  }
}

// ---------------------------------------------------------------- 景深
const FOCUS_FRAG = /* glsl */ `
#include <packing>
uniform sampler2D tDiffuse;
uniform sampler2D tDepth;
uniform float cameraNear;
uniform float cameraFar;
uniform float focusDist;
uniform float focusRange;
uniform float maxBlur;
uniform float strength;
uniform float userScale;
uniform vec2 texel;
varying vec2 vUv;

float viewDist(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  if (d >= 1.0) return cameraFar;
  return -perspectiveDepthToViewZ(d, cameraNear, cameraFar);
}

void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  float z = viewDist(vUv);
  float coc = clamp(abs(z - focusDist) / max(focusRange, 0.001), 0.0, 1.0);
  // 指数 1.8：焦平面附近几乎不糊，远景才糊得厉害（1.4 会把前景也一起糊掉）
  coc = pow(coc, 1.8) * strength * userScale;
  float r = coc * maxBlur;
  if (r > 0.6) {
    // 黄金角螺旋采样：比同心圆均匀，不会出现放射状条纹
    vec3 sum = c.rgb;
    float w = 1.0;
    for (int i = 0; i < TAPS; i++) {
      float fi = float(i);
      float a = fi * 2.39996323 + vUv.x * 6.2831;
      float rr = sqrt((fi + 0.5) / float(TAPS)) * r;
      vec2 off = vec2(cos(a), sin(a)) * rr * texel;
      sum += texture2D(tDiffuse, vUv + off).rgb;
      w += 1.0;
    }
    c.rgb = sum / w;
  }
  gl_FragColor = c;
}`;

export class FocusPass extends ShaderPass {
  constructor(camera) {
    super({
      uniforms: {
        tDiffuse: { value: null },
        tDepth: { value: null },
        cameraNear: { value: camera.near },
        cameraFar: { value: camera.far },
        focusDist: { value: 12 },
        focusRange: { value: 8 },
        maxBlur: { value: 5 },
        strength: { value: 0.7 },
        userScale: { value: 1 },
        texel: { value: new THREE.Vector2(1 / 1280, 1 / 720) },
      },
      vertexShader: VERT,
      fragmentShader: FOCUS_FRAG,
    });
    this.material.defines = { TAPS: 12 };
    this.material.needsUpdate = true;
    this.camera = camera;
  }

  /** 采样档数变了要重新编译着色器 */
  setTaps(n) {
    if (this.material.defines.TAPS === n) return;
    this.material.defines.TAPS = n;
    this.material.needsUpdate = true;
  }

  setDepth(tex) {
    this.uniforms.tDepth.value = tex;
  }

  /** 焦点距离（米）、清晰范围、模糊强度 */
  setFocus(dist, range, strength) {
    this.uniforms.focusDist.value = dist;
    this.uniforms.focusRange.value = range;
    this.uniforms.strength.value = strength;
  }

  /** 用户设定的景深强度倍率（设置里的"景深强度"） */
  setUserScale(s) {
    this.uniforms.userScale.value = s;
  }

  setSize(w, h) {
    this.uniforms.texel.value.set(1 / Math.max(1, w), 1 / Math.max(1, h));
  }
}

// ---------------------------------------------------------------- 相机运动模糊
const MOTION_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float amount;
varying vec2 vUv;

void main() {
  vec4 c = texture2D(tDiffuse, vUv);
  if (amount > 0.002) {
    // 相机转动时画面是绕屏幕中心移动的，所以沿半径方向做模糊
    vec2 dir = vUv - vec2(0.5);
    vec3 sum = c.rgb;
    float w = 1.0;
    for (int i = 1; i <= 6; i++) {
      float t = float(i) / 6.0;
      vec3 s = texture2D(tDiffuse, vUv - dir * (amount * 0.085 * t)).rgb;
      sum += s;
      w += 1.0;
    }
    c.rgb = sum / w;
  }
  gl_FragColor = c;
}`;

export class MotionBlurPass extends ShaderPass {
  constructor() {
    super({
      uniforms: { tDiffuse: { value: null }, amount: { value: 0 } },
      vertexShader: VERT,
      fragmentShader: MOTION_FRAG,
    });
  }

  setAmount(a) {
    this.uniforms.amount.value = a;
  }
}

// ---------------------------------------------------------------- 调色（暗角 / 色差 / 对比曲线）
const GRADE_FRAG = /* glsl */ `
uniform sampler2D tDiffuse;
uniform float vignette;
uniform float aberration;
uniform float contrast;
uniform float saturation;
uniform float lift;
varying vec2 vUv;

void main() {
  vec2 c = vUv - 0.5;
  float r2 = dot(c, c);
  vec3 base = texture2D(tDiffuse, vUv).rgb;
  // 色差：越靠边越明显
  vec2 off = c * aberration * (0.35 + r2 * 2.4);
  vec3 col = vec3(
    texture2D(tDiffuse, vUv + off).r,
    base.g,
    texture2D(tDiffuse, vUv - off).b
  );
  // 高光保护：刀光、火焰这些特效保持锐利，不被色差和暗角吃掉
  float luma = dot(col, vec3(0.299, 0.587, 0.114));
  float prot = smoothstep(0.72, 0.98, luma);
  col = mix(col, base, prot);
  // 对比曲线 + 提亮
  col = (col - 0.5) * contrast + 0.5 + lift;
  luma = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(luma), col, saturation);
  // 暗角
  float vig = 1.0 - vignette * smoothstep(0.06, 0.42, r2);
  col *= vig;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

export class GradePass extends ShaderPass {
  constructor() {
    super({
      uniforms: {
        tDiffuse: { value: null },
        vignette: { value: 0.34 },
        aberration: { value: 0.0016 },
        contrast: { value: 1.06 },
        saturation: { value: 1.1 },
        lift: { value: 0.004 },
      },
      vertexShader: VERT,
      fragmentShader: GRADE_FRAG,
    });
  }

  /** 直接设置各项调色参数（设置里的"画面"页签） */
  setParams(p) {
    const u = this.uniforms;
    if (p.vignette !== undefined) u.vignette.value = p.vignette;
    if (p.aberration !== undefined) u.aberration.value = p.aberration;
    if (p.contrast !== undefined) u.contrast.value = p.contrast;
    if (p.saturation !== undefined) u.saturation.value = p.saturation;
  }
}
