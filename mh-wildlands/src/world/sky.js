// 天空穹顶、昼夜预设、太阳/月光与级联阴影
import * as THREE from 'three';
import { CSM } from 'three/addons/csm/CSM.js';
import { CSMShader } from 'three/addons/csm/CSMShader.js';
import { DEG } from '../core/utils.js';

export const TIMES = {
  day: {
    zenith: '#3a7bd6',
    horizon: '#bcdcf2',
    ground: '#8fa3a8',
    sun: '#fff1d2',
    sunI: 3.1,
    hemiSky: '#cfe6ff',
    hemiGround: '#6a7548',
    hemiI: 1.0,
    fog: '#c2d8e8',
    fogD: 0.0048,
    elev: 52,
    azim: 35,
    cloud: 0.5,
    stars: 0,
    exposure: 1.0,
    waterShallow: '#4f9bb5',
    waterDeep: '#1f5678',
    night: false,
  },
  dusk: {
    zenith: '#2f3c7c',
    horizon: '#ffb27a',
    ground: '#6b5a55',
    sun: '#ffab62',
    sunI: 2.7,
    hemiSky: '#ffcfb0',
    hemiGround: '#4a4038',
    hemiI: 0.78,
    fog: '#e0a57c',
    fogD: 0.0040,
    elev: 14,
    azim: -68,
    cloud: 0.65,
    stars: 0.0,
    exposure: 1.05,
    waterShallow: '#c98a6a',
    waterDeep: '#3c3f6a',
    night: false,
  },
  night: {
    zenith: '#050a1a',
    horizon: '#1a2a48',
    ground: '#0a0e14',
    sun: '#a8c0ff',
    sunI: 1.25,
    hemiSky: '#3a4e7c',
    hemiGround: '#0d1118',
    hemiI: 0.62,
    fog: '#0f1828',
    fogD: 0.0050,
    elev: 50,
    azim: 120,
    cloud: 0.4,
    stars: 1,
    exposure: 1.18,
    waterShallow: '#27456b',
    waterDeep: '#0a1630',
    night: true,
  },
};

const VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position = p.xyww;
}`;

const FRAG = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform float uTime;
uniform float uCloud;
uniform float uStars;
varying vec3 vDir;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5, s = 0.0;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.03; a *= 0.5; }
  return s;
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.5));
  col = mix(col, uGround, smoothstep(0.0, -0.22, h));
  float sd = max(dot(d, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 900.0) * 6.0 + pow(sd, 48.0) * 0.4 + pow(sd, 7.0) * 0.14);
  if (h > 0.02) {
    vec2 uv = d.xz / (h + 0.22) * 1.5 + uTime * vec2(0.007, 0.0025);
    float c = fbm(uv * 1.25);
    c = smoothstep(0.62 - uCloud * 0.25, 0.9, c);
    vec3 cc = mix(uHorizon * 1.05, vec3(1.0), 0.55) * (0.72 + 0.28 * sd);
    col = mix(col, cc, c * smoothstep(0.02, 0.22, h) * 0.88);
    if (uStars > 0.0) {
      vec2 sp = d.xz / (h + 0.35) * 110.0;
      float s = hash(floor(sp));
      float tw = 0.6 + 0.4 * sin(uTime * 2.3 + s * 90.0);
      col += vec3(smoothstep(0.9935, 1.0, s)) * uStars * tw * (1.0 - c) * 1.6;
    }
  }
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// 高度雾：改写 three 的雾着色器片段，密度随海拔衰减（低处浓、高处稀薄），
// 远山因此有层次；雾色由 apply() 贴着天际线颜色给，和天空盒衔接处没有硬边。
// 顶点阶段用视图矩阵的逆转（正交旋转部分取转置）还原世界坐标，不依赖 transformed，
// 所以水面、草这些自定义顶点着色器也能直接用。
function installHeightFog() {
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogWorld;
#endif`;
  C.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorld = ( mvPosition.xyz - viewMatrix[ 3 ].xyz ) * mat3( viewMatrix );
#endif`;
  C.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogWorld;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  const float FOG_BASE_Y = 4.0;
  const float FOG_FALLOFF = 0.025;
  const float FOG_HEIGHT_MIN = 0.72;
#endif`;
  C.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogH = clamp( ( vFogWorld.y - FOG_BASE_Y ) * FOG_FALLOFF, 0.0, 1.0 );
    float fogD = fogDensity * mix( 1.0, FOG_HEIGHT_MIN, fogH ) * vFogDepth;
    float fogFactor = 1.0 - exp( - fogD * (fogD + 0.33) );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;
}

// CSM 自带的着色器补丁在"没有任何投影方向光"时完全不照明，
// 这里放宽两个条件：关闭阴影的画质档仍然只由第一盏级联光照明一次
function patchCSMChunk() {
  const src = CSMShader.lights_fragment_begin;
  const a = '#elif ( NUM_DIR_LIGHT_SHADOWS > 0 )';
  const b = '#if ( NUM_DIR_LIGHTS > NUM_DIR_LIGHT_SHADOWS)';
  if (!src.includes(a) || !src.includes(b)) {
    console.warn('CSM 着色器补丁未命中，关闭阴影时可能没有方向光');
    return src;
  }
  return src.replace(a, '#elif ( NUM_DIR_LIGHTS > 0 )').replace(b, '#if ( NUM_DIR_LIGHTS > NUM_DIR_LIGHT_SHADOWS ) && ( NUM_DIR_LIGHT_SHADOWS > 0 )');
}

const LIT = (m) => m.isMeshLambertMaterial || m.isMeshStandardMaterial || m.isMeshPhongMaterial || m.isMeshToonMaterial || m.isMeshPhysicalMaterial;

export class Sky {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    installHeightFog();
    this.uniforms = {
      uZenith: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uGround: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color() },
      uTime: { value: 0 },
      uCloud: { value: 0.5 },
      uStars: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      depthTest: true,
      fog: false,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -10;
    scene.add(this.mesh);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);

    // 级联阴影：3 级，阴影相机跟随视锥而不是猎人，远处也有阴影
    this.csm = new CSM({
      camera,
      parent: scene,
      cascades: 3,
      maxFar: 150,
      mode: 'practical',
      shadowMapSize: 2048,
      lightDirection: new THREE.Vector3(-1, -1, -1).normalize(),
      lightIntensity: 3,
      lightNear: 1,
      lightFar: 520,
      lightMargin: 220,
      shadowBias: -0.0004,
    });
    this.csm.fade = true; // 必须在给材质注入前打开，级联之间才会做过渡
    THREE.ShaderChunk.lights_fragment_begin = patchCSMChunk();
    this._mats = new WeakSet();

    scene.fog = new THREE.FogExp2(0xffffff, 0.003);
    this._horizon = new THREE.Color();
    this.sunDir = new THREE.Vector3(0, 1, 0);
    this.preset = TIMES.day;
    this.apply('day');
  }

  /** 给一个受光材质注入级联阴影；保留它原有的 onBeforeCompile（草的风摆、树冠摇摆） */
  _attachMaterial(mat) {
    if (!mat || this._mats.has(mat) || !LIT(mat)) return;
    this._mats.add(mat);
    const prev = mat.onBeforeCompile;
    const prevKey = prev ? prev.toString() : '';
    this.csm.setupMaterial(mat);
    const csmHook = mat.onBeforeCompile;
    mat.onBeforeCompile = (shader, renderer) => {
      csmHook(shader, renderer);
      if (prev) prev(shader, renderer);
    };
    // 包装函数的源码都一样，必须自己给缓存键，否则草和普通材质会共用同一个着色器程序
    mat.customProgramCacheKey = () => 'csm|' + prevKey;
    mat.needsUpdate = true;
  }

  attach(root) {
    root.traverse((o) => {
      const m = o.material;
      if (Array.isArray(m)) m.forEach((x) => this._attachMaterial(x));
      else this._attachMaterial(m);
    });
  }

  /** 视锥或画质变化后重算级联范围与偏移 */
  refresh() {
    this.csm.updateFrustums();
    const depth = this.csm.lightFar - this.csm.lightNear;
    for (const l of this.csm.lights) {
      const texel = (l.shadow.camera.right - l.shadow.camera.left) / this.csm.shadowMapSize;
      l.shadow.bias = -0.12 / depth; // 约 12 cm 的深度偏移
      l.shadow.normalBias = Math.max(0.03, texel * 2.2);
    }
  }

  setShadowQuality(size) {
    const on = size > 0;
    for (const l of this.csm.lights) {
      l.castShadow = on;
      if (on && l.shadow.mapSize.x !== size) {
        l.shadow.mapSize.set(size, size);
        if (l.shadow.map) {
          l.shadow.map.dispose();
          l.shadow.map = null;
        }
      }
    }
    this.csm.shadowMapSize = on ? size : 2048;
    this.refresh();
  }

  apply(name) {
    const p = TIMES[name] || TIMES.day;
    this.preset = p;
    this.timeName = name;
    const u = this.uniforms;
    u.uZenith.value.set(p.zenith);
    u.uHorizon.value.set(p.horizon);
    u.uGround.value.set(p.ground);
    u.uSunColor.value.set(p.sun);
    u.uCloud.value = p.cloud;
    u.uStars.value = p.stars;
    const el = p.elev * DEG;
    const az = p.azim * DEG;
    this.sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).normalize();
    u.uSunDir.value.copy(this.sunDir);
    this.csm.lightDirection.copy(this.sunDir).negate();
    for (const l of this.csm.lights) {
      l.color.set(p.sun);
      l.intensity = p.sunI;
    }
    this.hemi.color.set(p.hemiSky);
    this.hemi.groundColor.set(p.hemiGround);
    this.hemi.intensity = p.hemiI;
    // 雾色往天际线颜色靠，远景和天空盒才接得上
    this.scene.fog.color.set(p.fog).lerp(this._horizon.set(p.horizon), 0.6);
    this.scene.fog.density = p.fogD;
  }

  update(dt, cameraPos) {
    this.uniforms.uTime.value += dt;
    this.mesh.position.copy(cameraPos);
  }

  /** 每帧渲染前调用：给新出现的材质注入级联阴影，并把阴影相机对到当前视锥 */
  preRender() {
    this.attach(this.scene);
    this.camera.updateMatrixWorld();
    this.csm.update();
  }
}
