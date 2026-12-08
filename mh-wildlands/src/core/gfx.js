// 画质参数：预设 + 可调项（设置里的"画面"页签）
// 存档里只存一份生效值 options.gfx，改一个滑条就把预设切成"自定义"。

export const GFX_PRESETS = {
  // 手机档：按原生像素渲染（3 倍）又烫又掉帧，所以整体降分辨率、关掉所有后期和阴影
  mobile: {
    scale: 0.6,
    shadow: 0,
    ground: 0,
    ao: 0,
    aoScale: 0.6,
    bloom: 0,
    bloomStrength: 0.28,
    dof: 0,
    dofStrength: 1,
    motion: 0,
    grade: 0,
    vignette: 0.2,
    aberration: 0.0008,
    contrast: 1.03,
    saturation: 1.05,
    grass: 0.25,
    detail: 0.2,
    showPerf: 0,
  },
  low: {
    scale: 0.7,
    shadow: 0,
    ground: 0,
    ao: 0,
    aoScale: 0.6,
    bloom: 0,
    bloomStrength: 0.28,
    dof: 0,
    dofStrength: 1,
    motion: 0,
    grade: 0,
    vignette: 0.2,
    aberration: 0.0008,
    contrast: 1.03,
    saturation: 1.05,
    grass: 0.45,
    detail: 0.3,
    showPerf: 0,
  },
  medium: {
    scale: 0.85,
    shadow: 1024,
    ground: 1,
    ao: 1,
    aoScale: 0.6,
    bloom: 1,
    bloomStrength: 0.32,
    dof: 0,
    dofStrength: 1,
    motion: 0,
    grade: 1,
    vignette: 0.24,
    aberration: 0.0012,
    contrast: 1.05,
    saturation: 1.08,
    grass: 0.8,
    detail: 0.6,
    showPerf: 0,
  },
  high: {
    scale: 1,
    shadow: 2048,
    ground: 2,
    ao: 1,
    aoScale: 1,
    bloom: 1,
    bloomStrength: 0.32,
    dof: 0,
    dofStrength: 1,
    motion: 1,
    grade: 1,
    vignette: 0.34,
    aberration: 0.0016,
    contrast: 1.06,
    saturation: 1.1,
    grass: 1,
    detail: 1,
    showPerf: 0,
  },
};

export function defaultGfx() {
  return { ...GFX_PRESETS.high };
}

/** 老存档只有 quality 字符串，按预设补一份 gfx */
export function gfxFromSave(options) {
  if (options.gfx && typeof options.gfx === 'object') {
    // 存档里可能是旧版本的参数，缺的项用默认值补上
    options.gfx = { ...defaultGfx(), ...options.gfx };
    return options.gfx;
  }
  const p = GFX_PRESETS[options.quality] || GFX_PRESETS.high;
  options.gfx = { ...p };
  return options.gfx;
}

const pct = (v) => `${Math.round(v * 100)}%`;

// 画面页签的控件表：HUD 按这个表生成，main 按这些 key 应用
export const GFX_SCHEMA = [
  { key: 'scale', label: '渲染倍率', type: 'range', min: 0.5, max: 2, step: 0.05, fmt: pct },
  {
    key: 'shadow',
    label: '阴影',
    type: 'select',
    options: [
      { v: 0, label: '关闭' },
      { v: 1024, label: '低' },
      { v: 2048, label: '中' },
      { v: 4096, label: '高' },
    ],
  },
  {
    key: 'ground',
    label: '地表细节',
    type: 'select',
    options: [
      { v: 0, label: '简单' },
      { v: 1, label: '标准' },
      { v: 2, label: '完整' },
    ],
  },
  { key: 'ao', label: '环境光遮蔽', type: 'toggle' },
  { key: 'aoScale', label: '遮蔽精度', type: 'range', min: 0.4, max: 1, step: 0.1, fmt: pct },
  { key: 'bloom', label: '泛光', type: 'toggle' },
  { key: 'bloomStrength', label: '泛光强度', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct },
  { key: 'dof', label: '景深', type: 'toggle' },
  { key: 'dofStrength', label: '景深强度', type: 'range', min: 0.3, max: 2, step: 0.1, fmt: (v) => `${v.toFixed(1)}×` },
  { key: 'motion', label: '相机运动模糊', type: 'toggle' },
  { key: 'grade', label: '画面调色', type: 'toggle' },
  { key: 'vignette', label: '暗角', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct },
  { key: 'aberration', label: '色差', type: 'range', min: 0, max: 0.004, step: 0.0002, fmt: (v) => v.toFixed(4) },
  { key: 'contrast', label: '对比度', type: 'range', min: 0.8, max: 1.4, step: 0.02, fmt: (v) => `${v.toFixed(2)}×` },
  { key: 'saturation', label: '饱和度', type: 'range', min: 0, max: 1.6, step: 0.05, fmt: (v) => `${v.toFixed(2)}×` },
  { key: 'grass', label: '草丛密度', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct },
  { key: 'detail', label: '场景细节', type: 'range', min: 0, max: 1, step: 0.05, fmt: pct },
  { key: 'showPerf', label: '显示性能', type: 'toggle' },
];
