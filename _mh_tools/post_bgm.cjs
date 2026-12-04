// BGM 后处理：截断 → 首尾交叉淡化做成无缝循环 → 两遍 loudnorm 响度归一 → 转 OGG，输出到 src/assets/bgm
// 用法: node post_bgm.cjs
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const SRC = 'H:\\ComfyUI_windows_portable\\ComfyUI\\output\\bgm_mh2';
const OUT = 'C:\\Users\\zhn\\Documents\\Trae-CN\\temp_20261204_01\\src\\assets\\bgm';

// 目标名: [源文件, 最长秒数, 循环交叉淡化秒数（0 = 不循环，一次性短曲）]
const CFG = {
  menu: ['menu_00001.flac', 60, 2],
  explore: ['explore_00001.flac', 60, 2],
  battle: ['battle_00001.flac', 60, 2],
  victory: ['victory_00001.flac', 18, 0],
  defeat: ['defeat_00001.flac', 18, 0],
};

const I = -16;
const TP = -1.5;
const LRA = 11;

function run(args) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-y', ...args], { encoding: 'utf8', maxBuffer: 1 << 26 });
  return { err: r.stderr || '', code: r.status };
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

// 第一遍：量出实际响度
function measure(file, pre) {
  const { err } = run(['-i', file, '-af', `${pre},loudnorm=I=${I}:TP=${TP}:LRA=${LRA}:print_format=json`, '-f', 'null', '-']);
  const m = /\{[^{}]*"input_i"[^{}]*\}/s.exec(err);
  if (!m) return null;
  try {
    return JSON.parse(m[0]);
  } catch (e) {
    return null;
  }
}

fs.mkdirSync(OUT, { recursive: true });
const report = [];
for (const [name, [src, max, x]] of Object.entries(CFG)) {
  const s = path.join(SRC, src);
  if (!fs.existsSync(s)) {
    report.push(`${name.padEnd(9)} 缺源文件 ${src}`);
    continue;
  }
  const dst = path.join(OUT, name + '.ogg');
  const pre = x > 0
    ? `[0:a]atrim=0:${max},asetpts=PTS-STARTPTS,asplit[a][b];[a]atrim=${x},asetpts=PTS-STARTPTS[a1];[b]atrim=0:${x},asetpts=PTS-STARTPTS[b1];[a1][b1]acrossfade=d=${x}:c1=tri:c2=tri`
    : `[0:a]atrim=0:${max},asetpts=PTS-STARTPTS,afade=t=out:st=${max - 0.6}:d=0.6`;
  const m = measure(s, pre);
  if (!m) {
    report.push(`${name.padEnd(9)} 响度测量失败`);
    continue;
  }
  const af = `${pre},loudnorm=I=${I}:TP=${TP}:LRA=${LRA}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
  const r = run(['-i', s, '-af', af, '-ar', '44100', '-ac', '2', '-c:a', 'libvorbis', '-q:a', '1', dst]);
  if (r.code !== 0) {
    report.push(`${name.padEnd(9)} 失败 ${r.err.slice(-300)}`);
    continue;
  }
  const p = probe(s);
  const q = probe(dst);
  report.push(`${name.padEnd(9)} 源 ${p.dur.toFixed(1)}s → ${q.dur.toFixed(1)}s 均值 ${q.mean.toFixed(1)}dB 峰值 ${q.max.toFixed(1)}dB ${(fs.statSync(dst).size / 1024).toFixed(0)}KB ${x > 0 ? '循环' : '一次性'}`);
}
console.log(report.join('\n'));
const total = fs.readdirSync(OUT).reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0);
console.log('BGM 总大小', (total / 1024 / 1024).toFixed(2), 'MB');
