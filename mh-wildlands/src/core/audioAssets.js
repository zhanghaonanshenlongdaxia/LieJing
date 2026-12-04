// AI 生成的音频素材表（路线图阶段 2）
// 文件放在 src/assets/sfx、src/assets/bgm，用 ?inline 以 base64 内联进包，
// 这样单文件构建（dist/index.html 双击运行）也能解码，不依赖 file:// 下的 fetch。
const sfxFiles = import.meta.glob('../assets/sfx/*.ogg', { eager: true, query: '?inline', import: 'default' });
const bgmFiles = import.meta.glob('../assets/bgm/*.ogg', { eager: true, query: '?inline', import: 'default' });

// 音效名 → 变体文件名；同名带 _2 的是第二个变体，播放时随机挑一个（不连续重复），避免机械感
const VARIANTS = {
  swing_light: ['swing_light', 'swing_light_2'],
  swing_heavy: ['swing_heavy', 'swing_heavy_2'],
  hit_light: ['hit_light', 'hit_light_2'],
  hit_heavy: ['hit_heavy', 'hit_heavy_2'],
  step: ['step', 'step_2'],
  step_heavy: ['step_heavy', 'step_heavy_2'],
  monster_growl: ['monster_growl', 'monster_growl_2'],
  monster_die: ['monster_die', 'monster_die_2'],
  roar_small: ['roar_small', 'roar_small_2'],
  roar_big: ['roar_big', 'roar_big_2'],
  roar_elder: ['roar_elder', 'roar_elder_2'],
};

// 素材音量（素材已做峰值归一，这里是游戏内的相对响度）
const GAIN = {
  swing_light: 0.55, swing_heavy: 0.7, swing_spin: 0.55,
  hit_light: 0.75, hit_heavy: 0.9, hit_weak: 0.9, hit_blunt: 0.8, hit_bounce: 0.7,
  guard: 0.7, part_break: 0.9, tail_cut: 0.85, bite: 0.8,
  step: 0.35, step_water: 0.4, step_heavy: 0.7, roll: 0.5, land: 0.6,
  player_hurt: 0.7, player_down: 0.8, charge: 0.7, slam: 0.95, wing: 0.7, throw: 0.5, carve: 0.7,
  drink: 0.6, eat: 0.6, sharpen: 0.55, trap_set: 0.6, trap_snap: 0.85, tranq: 0.6,
  levelup: 0.55, ui_ok: 0.45, ui_back: 0.45, forge: 0.6, quest_clear: 0.6, quest_fail: 0.6,
  monster_growl: 0.7, monster_die: 0.9, roar_small: 0.85, roar_big: 0.95, roar_elder: 1.0,
  fire_shoot: 0.75, fire_breath: 0.85, fire_hit: 0.9,
};

const AMB_GAIN = { day: 0.5, night: 0.5 };
// BGM：[音量, 是否循环]；胜利/失败是一次性短曲，不循环
const BGM = { menu: [0.6, true], explore: [0.55, true], battle: [0.65, true], victory: [0.7, false], defeat: [0.7, false] };

const sfx = (f) => sfxFiles[`../assets/sfx/${f}.ogg`];
const bgm = (f) => bgmFiles[`../assets/bgm/${f}.ogg`];

// 名字 → [{ src, gain }]，只收录实际存在的文件
export const SFX_ASSETS = {};
for (const name of Object.keys(GAIN)) {
  const list = (VARIANTS[name] || [name]).map((f) => ({ src: sfx(f), gain: GAIN[name] })).filter((a) => a.src);
  if (list.length) SFX_ASSETS[name] = list;
}

export const AMB_ASSETS = {};
for (const k of Object.keys(AMB_GAIN)) {
  const src = sfx(`amb_${k}`);
  if (src) AMB_ASSETS[k] = { src, gain: AMB_GAIN[k] };
}

export const BGM_ASSETS = {};
for (const [k, [gain, loop]] of Object.entries(BGM)) {
  const src = bgm(k);
  if (src) BGM_ASSETS[k] = { src, gain, loop };
}

// base64 数据 URI → ArrayBuffer（不依赖 fetch，file:// 下也能用）
export function dataUriToBuffer(uri) {
  const b64 = uri.slice(uri.indexOf(',') + 1);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}
