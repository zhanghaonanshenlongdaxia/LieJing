// 音效后处理：去头尾静音 → 限制时长 → 峰值归一 → 转 OGG，输出到 src/assets/sfx
// 用法: node post_sfx.cjs
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const SRC = 'H:\\ComfyUI_windows_portable\\ComfyUI\\output\\sfx_mh';
const OUT = 'C:\\Users\\zhn\\Documents\\Trae-CN\\temp_20261204_01\\src\\assets\\sfx';

// name: [最长秒数, 是否循环, 游戏内音量]
const CFG = {
  swing_light: [1.1, 0, 0.55], swing_light_2: [1.1, 0, 0.55],
  swing_heavy: [1.4, 0, 0.7], swing_heavy_2: [1.4, 0, 0.7],
  swing_spin: [1.2, 0, 0.55],
  hit_light: [0.9, 0, 0.75], hit_light_2: [0.9, 0, 0.75],
  hit_heavy: [1.1, 0, 0.9], hit_heavy_2: [1.1, 0, 0.9],
  hit_weak: [1.1, 0, 0.9], hit_blunt: [0.9, 0, 0.8], hit_bounce: [1.0, 0, 0.7],
  guard: [0.9, 0, 0.7], part_break: [1.3, 0, 0.9], tail_cut: [1.5, 0, 0.85], bite: [1.0, 0, 0.8],
  step: [0.5, 0, 0.35], step_2: [0.5, 0, 0.35], step_water: [0.7, 0, 0.4],
  step_heavy: [0.9, 0, 0.7], step_heavy_2: [0.9, 0, 0.7],
  roll: [0.8, 0, 0.5], land: [0.8, 0, 0.6],
  player_hurt: [1.0, 0, 0.7], player_down: [1.8, 0, 0.8],
  charge: [2.6, 0, 0.7], slam: [2.2, 0, 0.95], wing: [1.8, 0, 0.7],
  throw: [0.7, 0, 0.5], carve: [2.2, 0, 0.7],
  drink: [2.0, 0, 0.6], eat: [2.0, 0, 0.6], sharpen: [2.2, 0, 0.55],
  trap_set: [1.2, 0, 0.6], trap_snap: [1.0, 0, 0.85], tranq: [1.8, 0, 0.6],
  levelup: [1.8, 0, 0.55], ui_ok: [0.5, 0, 0.45], ui_back: [0.5, 0, 0.45],
  forge: [2.2, 0, 0.6], quest_clear: [4.0, 0, 0.6], quest_fail: [4.0, 0, 0.6],
  monster_growl: [2.2, 0, 0.7], monster_growl_2: [2.2, 0, 0.7],
  monster_die: [3.8, 0, 0.9], monster_die_2: [3.8, 0, 0.9],
  roar_small: [3.2, 0, 0.85], roar_small_2: [3.2, 0, 0.85],
  roar_big: [4.2, 0, 0.95], roar_big_2: [4.2, 0, 0.95],
  roar_elder: [5.2, 0, 1.0], roar_elder_2: [5.2, 0, 1.0],
  fire_shoot: [1.8, 0, 0.75], fire_breath: [4.2, 0, 0.85], fire_hit: [2.2, 0, 0.9],
  amb_day: [12, 1, 0.5], amb_night: [12, 1, 0.5],
};

function run(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-y', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 });
  return { out: r.stdout || '', err: r.stderr || '', code: r.status };
}

function probe(file) {
  const { err } = run(['-i', file, '-af', 'volumedetect', '-f', 'null', '-']);
  const dur = /Duration: (\d+):(\d+):([\d.]+)/.exec(err);
  const mean = /mean_volume: (-?[\d.]+) dB/.exec(err);
  const max = /max_volume: (-?[\d.]+) dB/.exec(err);
  return {
    dur: dur ? +dur[1] * 3600 + +dur[2] * 60 + +dur[3] : 0,
    mean: mean ? +mean[1] : 0,
    max: max ? +max[1] : 0,
  };
}

function latest(name) {
  const re = new RegExp('^' + name + '_(\\d+)\\.flac$');
  const list = fs.readdirSync(SRC).filter((f) => re.test(f)).map((f) => [f, +re.exec(f)[1]]).sort((a, b) => b[1] - a[1]);
  return list.length ? path.join(SRC, list[0][0]) : null;
}

fs.mkdirSync(OUT, { recursive: true });
const report = [];
for (const [name, [max, loop, gain]] of Object.entries(CFG)) {
  const src = latest(name);
  if (!src) {
    report.push(`${name.padEnd(18)} 缺失`);
    continue;
  }
  const p = probe(src);
  const dst = path.join(OUT, name + '.ogg');
  let af;
  if (loop) {
    // 首尾交叉淡化：把开头 1.5 s 叠到结尾，循环点两侧内容一致
    const x = 1.5;
    af = `[0:a]asplit[a][b];[a]atrim=${x},asetpts=PTS-STARTPTS[a1];[b]atrim=0:${x},asetpts=PTS-STARTPTS[b1];[a1][b1]acrossfade=d=${x}:c1=tri:c2=tri,volume=${(-3 - p.max).toFixed(2)}dB`;
  } else {
    const g = Math.max(-24, Math.min(24, -3 - p.max)); // 留 3 dB 余量，Vorbis 编码后峰值会略微上冲
    af = [
      'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.005',
      'areverse',
      'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.03',
      'areverse',
      `atrim=0:${max}`,
      `afade=t=out:st=${Math.max(0, max - 0.05).toFixed(2)}:d=0.05`,
      `volume=${g.toFixed(2)}dB`,
    ].join(',');
  }
  const r = run(['-i', src, '-af', af, '-ar', '44100', '-ac', '2', '-c:a', 'libvorbis', '-q:a', loop ? 3 : 3, dst]);
  if (r.code !== 0) {
    report.push(`${name.padEnd(18)} 失败 ${r.err.slice(-300)}`);
    continue;
  }
  const q = probe(dst);
  const kb = (fs.statSync(dst).size / 1024).toFixed(1);
  report.push(`${name.padEnd(18)} 源 ${p.dur.toFixed(2)}s 峰值 ${p.max.toFixed(1)}dB → ${q.dur.toFixed(2)}s 均值 ${q.mean.toFixed(1)}dB 峰值 ${q.max.toFixed(1)}dB ${kb}KB 增益 ${gain}`);
}
console.log(report.join('\n'));
const total = fs.readdirSync(OUT).reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0);
console.log('总大小', (total / 1024 / 1024).toFixed(2), 'MB', fs.readdirSync(OUT).length, '个文件');
