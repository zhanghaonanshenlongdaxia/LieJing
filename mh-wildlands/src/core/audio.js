// 音频系统：优先播放 AI 生成的素材（阶段 2），素材缺失或解码失败时回退到实时合成
import { SFX_ASSETS, AMB_ASSETS, BGM_ASSETS, dataUriToBuffer } from './audioAssets.js';

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ---------------------------------------------------------------- 音效配方
// 每个配方： (a, t, vol, pitch, pan) => void
const SFX = {
  step(a, t, v, p) {
    a.noise(t, { dur: 0.09, vol: 0.45 * v, type: 'lowpass', f0: 420 * p, f1: 180 * p });
    a.tone(t, { type: 'sine', f0: 95 * p, f1: 55 * p, dur: 0.07, vol: 0.4 * v });
  },
  step_water(a, t, v, p) {
    a.noise(t, { dur: 0.2, vol: 0.5 * v, type: 'bandpass', f0: 1300 * p, f1: 500 * p, q: 1.2 });
    a.tone(t, { type: 'sine', f0: 320 * p, f1: 180 * p, dur: 0.12, vol: 0.25 * v });
  },
  step_heavy(a, t, v, p) {
    a.tone(t, { type: 'sine', f0: 78 * p, f1: 32 * p, dur: 0.3, vol: 0.9 * v });
    a.noise(t, { dur: 0.24, vol: 0.5 * v, type: 'lowpass', f0: 320 * p, f1: 90 });
  },
  roll(a, t, v, p) {
    a.noise(t, { dur: 0.24, vol: 0.4 * v, type: 'bandpass', f0: 500 * p, f1: 1000 * p, q: 1 });
    a.tone(t + 0.16, { type: 'sine', f0: 110, f1: 60, dur: 0.1, vol: 0.35 * v });
  },
  swing_light(a, t, v, p) {
    a.noise(t, { dur: 0.17, vol: 0.42 * v, type: 'bandpass', f0: 900 * p, f1: 2800 * p, q: 2.2, attack: 0.05 });
  },
  swing_heavy(a, t, v, p) {
    a.noise(t, { dur: 0.28, vol: 0.6 * v, type: 'bandpass', f0: 380 * p, f1: 1700 * p, q: 1.5, attack: 0.08 });
    a.tone(t, { type: 'sine', f0: 190 * p, f1: 85 * p, dur: 0.22, vol: 0.3 * v, attack: 0.06 });
  },
  swing_spin(a, t, v, p) {
    a.noise(t, { dur: 0.2, vol: 0.5 * v, type: 'bandpass', f0: 600 * p, f1: 2400 * p, q: 2, attack: 0.05 });
    a.noise(t + 0.16, { dur: 0.2, vol: 0.5 * v, type: 'bandpass', f0: 700 * p, f1: 2600 * p, q: 2, attack: 0.05 });
  },
  hit_light(a, t, v, p) {
    a.noise(t, { dur: 0.08, vol: 0.6 * v, type: 'highpass', f0: 1400 });
    a.tone(t, { type: 'triangle', f0: 340 * p, f1: 150 * p, dur: 0.09, vol: 0.5 * v });
  },
  hit_heavy(a, t, v, p) {
    a.noise(t, { dur: 0.18, vol: 0.8 * v, type: 'lowpass', f0: 2200, f1: 350 });
    a.tone(t, { type: 'sine', f0: 150 * p, f1: 48 * p, dur: 0.22, vol: 0.9 * v });
  },
  hit_weak(a, t, v, p) {
    SFX.hit_heavy(a, t, v, p);
    a.tone(t, { type: 'triangle', f0: 920 * p, f1: 640 * p, dur: 0.16, vol: 0.4 * v });
    a.tone(t, { type: 'sine', f0: 1840 * p, f1: 1300 * p, dur: 0.12, vol: 0.2 * v });
  },
  hit_blunt(a, t, v, p) {
    a.tone(t, { type: 'sine', f0: 210 * p, f1: 75 * p, dur: 0.16, vol: 0.9 * v });
    a.noise(t, { dur: 0.07, vol: 0.45 * v, type: 'lowpass', f0: 900 });
  },
  hit_bounce(a, t, v, p) {
    a.tone(t, { type: 'square', f0: 1500 * p, f1: 1050 * p, dur: 0.16, vol: 0.22 * v });
    a.tone(t, { type: 'square', f0: 2260 * p, f1: 1700 * p, dur: 0.12, vol: 0.14 * v });
    a.noise(t, { dur: 0.06, vol: 0.5 * v, type: 'highpass', f0: 3200 });
  },
  guard(a, t, v, p) {
    a.tone(t, { type: 'square', f0: 540 * p, f1: 500 * p, dur: 0.22, vol: 0.22 * v });
    a.tone(t, { type: 'square', f0: 810 * p, f1: 760 * p, dur: 0.18, vol: 0.16 * v });
    a.noise(t, { dur: 0.08, vol: 0.5 * v, type: 'highpass', f0: 2500 });
  },
  player_hurt(a, t, v, p) {
    a.tone(t, { type: 'sawtooth', f0: 320 * p, f1: 130 * p, dur: 0.24, vol: 0.35 * v, lp: 1400 });
    a.noise(t, { dur: 0.1, vol: 0.4 * v, type: 'lowpass', f0: 1200 });
  },
  player_down(a, t, v, p) {
    a.tone(t, { type: 'sawtooth', f0: 270 * p, f1: 60 * p, dur: 0.7, vol: 0.4 * v, lp: 1000 });
    a.tone(t + 0.25, { type: 'sine', f0: 90, f1: 40, dur: 0.3, vol: 0.7 * v });
  },
  land(a, t, v, p) {
    a.tone(t, { type: 'sine', f0: 130 * p, f1: 45 * p, dur: 0.2, vol: 0.7 * v });
    a.noise(t, { dur: 0.16, vol: 0.4 * v, type: 'lowpass', f0: 520 });
  },
  drink(a, t, v, p) {
    for (let i = 0; i < 3; i++) a.tone(t + i * 0.22, { type: 'sine', f0: 280 * p, f1: 520 * p, dur: 0.12, vol: 0.35 * v, attack: 0.03 });
  },
  eat(a, t, v, p) {
    for (let i = 0; i < 3; i++) a.noise(t + i * 0.24, { dur: 0.1, vol: 0.45 * v, type: 'bandpass', f0: 1500 * p, f1: 700 * p, q: 3 });
  },
  sharpen(a, t, v, p) {
    for (let i = 0; i < 4; i++) {
      a.noise(t + i * 0.2, { dur: 0.13, vol: 0.4 * v, type: 'bandpass', f0: 2800 * p, f1: 5200 * p, q: 9, attack: 0.02 });
      a.tone(t + i * 0.2, { type: 'triangle', f0: 3200 * p, f1: 2600 * p, dur: 0.1, vol: 0.06 * v });
    }
  },
  trap_set(a, t, v, p) {
    a.noise(t, { dur: 0.05, vol: 0.5 * v, type: 'highpass', f0: 2000 });
    a.tone(t + 0.1, { type: 'sine', f0: 150 * p, f1: 70 * p, dur: 0.16, vol: 0.6 * v });
  },
  trap_snap(a, t, v, p) {
    a.noise(t, { dur: 0.1, vol: 0.9 * v, type: 'highpass', f0: 1800 });
    a.tone(t, { type: 'sine', f0: 220 * p, f1: 55 * p, dur: 0.25, vol: 0.9 * v });
    a.tone(t, { type: 'square', f0: 900 * p, f1: 500 * p, dur: 0.1, vol: 0.15 * v });
  },
  throw(a, t, v, p) {
    a.noise(t, { dur: 0.18, vol: 0.4 * v, type: 'bandpass', f0: 1200 * p, f1: 2600 * p, q: 2, attack: 0.04 });
  },
  tranq(a, t, v, p) {
    a.noise(t, { dur: 0.5, vol: 0.6 * v, type: 'bandpass', f0: 2600 * p, f1: 1200 * p, q: 3 });
    a.tone(t, { type: 'sine', f0: 1300 * p, f1: 560 * p, dur: 0.35, vol: 0.25 * v });
  },
  carve(a, t, v, p) {
    for (let i = 0; i < 2; i++) a.noise(t + i * 0.42, { dur: 0.2, vol: 0.55 * v, type: 'bandpass', f0: 900 * p, f1: 380 * p, q: 2.5, attack: 0.03 });
  },
  levelup(a, t, v, p) {
    [660, 880, 1320].forEach((f, i) => a.tone(t + i * 0.09, { type: 'triangle', f0: f * p, f1: f * p, dur: 0.22, vol: 0.3 * v }));
  },
  ui_ok(a, t, v, p) {
    a.tone(t, { type: 'sine', f0: 880 * p, f1: 880 * p, dur: 0.07, vol: 0.3 * v });
  },
  ui_back(a, t, v, p) {
    a.tone(t, { type: 'sine', f0: 520 * p, f1: 480 * p, dur: 0.07, vol: 0.3 * v });
  },
  forge(a, t, v, p) {
    for (let i = 0; i < 3; i++) {
      a.tone(t + i * 0.26, { type: 'square', f0: 1300 * p, f1: 1180 * p, dur: 0.3, vol: 0.14 * v });
      a.tone(t + i * 0.26, { type: 'triangle', f0: 2600 * p, f1: 2300 * p, dur: 0.22, vol: 0.1 * v });
      a.noise(t + i * 0.26, { dur: 0.05, vol: 0.6 * v, type: 'highpass', f0: 3000 });
    }
  },
  quest_clear(a, t, v, p) {
    [72, 76, 79, 84].forEach((m, i) => {
      a.tone(t + i * 0.16, { type: 'sawtooth', f0: mtof(m) * p, f1: mtof(m) * p, dur: i === 3 ? 1.2 : 0.3, vol: 0.16 * v, lp: 2400 });
      a.tone(t + i * 0.16, { type: 'triangle', f0: mtof(m) * p, f1: mtof(m) * p, dur: i === 3 ? 1.2 : 0.3, vol: 0.2 * v });
    });
  },
  quest_fail(a, t, v, p) {
    [55, 51, 48].forEach((m, i) => a.tone(t + i * 0.4, { type: 'sawtooth', f0: mtof(m) * p, f1: mtof(m) * p, dur: 0.9, vol: 0.2 * v, lp: 800 }));
  },
  monster_growl(a, t, v, p) {
    a.tone(t, { type: 'sawtooth', f0: 95 * p, f1: 62 * p, dur: 0.65, vol: 0.4 * v, lp: 700, vib: 14, vibDepth: 12, attack: 0.08 });
    a.noise(t, { dur: 0.55, vol: 0.22 * v, type: 'bandpass', f0: 380 * p, f1: 240 * p, q: 1.5, attack: 0.1 });
  },
  monster_die(a, t, v, p) {
    a.tone(t, { type: 'sawtooth', f0: 130 * p, f1: 34 * p, dur: 1.7, vol: 0.45 * v, lp: 900, vib: 9, vibDepth: 14, attack: 0.05 });
    a.noise(t, { dur: 1.4, vol: 0.25 * v, type: 'lowpass', f0: 900, f1: 150, attack: 0.1 });
  },
  part_break(a, t, v, p) {
    a.noise(t, { dur: 0.14, vol: 0.9 * v, type: 'highpass', f0: 1500 });
    a.tone(t, { type: 'sine', f0: 320 * p, f1: 70 * p, dur: 0.3, vol: 0.8 * v });
    a.tone(t + 0.03, { type: 'square', f0: 1700 * p, f1: 900 * p, dur: 0.14, vol: 0.12 * v });
  },
  tail_cut(a, t, v, p) {
    a.noise(t, { dur: 0.22, vol: 0.7 * v, type: 'bandpass', f0: 2400 * p, f1: 500 * p, q: 2 });
    a.tone(t + 0.05, { type: 'sine', f0: 260 * p, f1: 60 * p, dur: 0.3, vol: 0.7 * v });
  },
  bite(a, t, v, p) {
    a.noise(t, { dur: 0.06, vol: 0.7 * v, type: 'highpass', f0: 1800 });
    a.tone(t, { type: 'triangle', f0: 420 * p, f1: 140 * p, dur: 0.1, vol: 0.6 * v });
  },
  slam(a, t, v, p) {
    a.tone(t, { type: 'sine', f0: 95 * p, f1: 28 * p, dur: 0.55, vol: 1.0 * v });
    a.noise(t, { dur: 0.45, vol: 0.7 * v, type: 'lowpass', f0: 600, f1: 90 });
    a.noise(t + 0.05, { dur: 0.5, vol: 0.3 * v, type: 'bandpass', f0: 1800, f1: 600, q: 1.2 });
  },
  charge(a, t, v, p) {
    a.noise(t, { dur: 0.9, vol: 0.5 * v, type: 'lowpass', f0: 260, f1: 160, attack: 0.1 });
    a.tone(t, { type: 'sawtooth', f0: 62 * p, f1: 48 * p, dur: 0.9, vol: 0.3 * v, lp: 400, attack: 0.1 });
  },
  wing(a, t, v, p) {
    a.noise(t, { dur: 0.48, vol: 0.6 * v, type: 'bandpass', f0: 180 * p, f1: 760 * p, q: 1, attack: 0.12 });
  },
  fire_shoot(a, t, v, p) {
    a.noise(t, { dur: 0.55, vol: 0.6 * v, type: 'lowpass', f0: 1500, f1: 260 });
    a.tone(t, { type: 'sawtooth', f0: 230 * p, f1: 85 * p, dur: 0.4, vol: 0.25 * v, lp: 900 });
  },
  fire_breath(a, t, v, p) {
    a.noise(t, { dur: 1.75, vol: 0.6 * v, type: 'bandpass', f0: 850, f1: 620, q: 0.7, attack: 0.12, trem: 23 });
    a.noise(t, { dur: 1.75, vol: 0.3 * v, type: 'lowpass', f0: 300, f1: 200, attack: 0.12 });
  },
  fire_hit(a, t, v, p) {
    a.noise(t, { dur: 0.65, vol: 0.9 * v, type: 'lowpass', f0: 3200, f1: 180 });
    a.tone(t, { type: 'sine', f0: 110 * p, f1: 32 * p, dur: 0.5, vol: 0.9 * v });
  },
  roar_small(a, t, v, p) {
    a.tone(t, { type: 'sawtooth', f0: 170 * p, f1: 105 * p, dur: 1.15, vol: 0.45 * v, lp: 1500, vib: 22, vibDepth: 22, attack: 0.08 });
    a.noise(t, { dur: 1.05, vol: 0.3 * v, type: 'bandpass', f0: 900 * p, f1: 520 * p, q: 1.4, attack: 0.1 });
  },
  roar_big(a, t, v, p) {
    a.tone(t, { type: 'sawtooth', f0: 118 * p, f1: 66 * p, dur: 1.7, vol: 0.5 * v, lp: 1200, vib: 18, vibDepth: 20, attack: 0.1 });
    a.tone(t, { type: 'sine', f0: 58 * p, f1: 40 * p, dur: 1.7, vol: 0.5 * v, attack: 0.1 });
    a.noise(t, { dur: 1.5, vol: 0.35 * v, type: 'bandpass', f0: 700 * p, f1: 380 * p, q: 1.2, attack: 0.12 });
  },
  roar_elder(a, t, v, p) {
    a.tone(t, { type: 'sawtooth', f0: 86 * p, f1: 46 * p, dur: 2.1, vol: 0.5 * v, lp: 1000, vib: 13, vibDepth: 18, attack: 0.12 });
    a.tone(t, { type: 'sawtooth', f0: 90 * p, f1: 49 * p, dur: 2.1, vol: 0.35 * v, lp: 800, attack: 0.12 });
    a.tone(t, { type: 'square', f0: 940 * p, f1: 420 * p, dur: 1.2, vol: 0.07 * v, lp: 2600, vib: 30, vibDepth: 80, attack: 0.2 });
    a.noise(t, { dur: 1.9, vol: 0.4 * v, type: 'bandpass', f0: 600 * p, f1: 300 * p, q: 1, attack: 0.15 });
  },
};

// ---------------------------------------------------------------- 音乐
const MIN = [0, 3, 7];
const MAJ = [0, 4, 7];
const PENTA = [0, 2, 4, 7, 9];
const MUSIC = {
  menu: {
    bpm: 66,
    roots: [45, 41, 43, 40],
    chords: [MIN, MIN, MAJ, MIN],
    seq(a, s, t, spb) {
      const bar = Math.floor(s / 16) % 4;
      const k = s % 16;
      const r = this.roots[bar];
      if (k === 0) {
        a.pad(t, mtof(r + 12), spb * 16, 0.11);
        a.pad(t, mtof(r + 12 + this.chords[bar][1]), spb * 16, 0.07);
        a.pad(t, mtof(r + 24 + this.chords[bar][2]), spb * 16, 0.06);
      }
      if (k % 4 === 0) a.pluck(t, mtof(r + 24 + PENTA[(bar * 2 + k / 4) % 5]), 0.9, 0.1);
      if (k === 8 && bar % 2 === 1) a.pluck(t, mtof(r + 31 + PENTA[(bar + 3) % 5]), 1.4, 0.07);
    },
  },
  explore: {
    bpm: 76,
    roots: [43, 48, 45, 50],
    chords: [MAJ, MAJ, MIN, MAJ],
    seq(a, s, t, spb) {
      const bar = Math.floor(s / 16) % 4;
      const k = s % 16;
      const r = this.roots[bar];
      if (k === 0) {
        a.pad(t, mtof(r + 12), spb * 16, 0.08);
        a.pad(t, mtof(r + 12 + this.chords[bar][1]), spb * 16, 0.05);
        a.bass(t, mtof(r), spb * 6, 0.12);
      }
      if (k === 0 || k === 6 || k === 10) a.pluck(t, mtof(r + 24 + PENTA[(bar * 3 + k) % 5]), 1.1, 0.08);
      if (k === 0 && bar % 2 === 0) a.taiko(t, 0.12);
    },
  },
  battle: {
    bpm: 138,
    roots: [40, 40, 43, 45],
    chords: [MIN, MIN, MIN, MIN],
    seq(a, s, t, spb, ctx) {
      const bar = Math.floor(s / 16) % 4;
      const k = s % 16;
      const r = this.roots[bar];
      const it = ctx.intensity || 0;
      if (k % 4 === 0 || k === 14) a.kick(t, 0.5);
      if (k % 8 === 4) a.snare(t, 0.3);
      if (k % 2 === 1) a.hat(t, 0.07);
      if (ctx.enraged && (k === 6 || k === 12)) a.taiko(t, 0.4);
      if (k % 2 === 0) a.bass(t, mtof(r + (k % 8 === 6 ? 12 : 0)), spb * 1.6, 0.22);
      if (k === 0 || k === 6 || k === 10) {
        for (const iv of this.chords[bar]) a.brass(t, mtof(r + 24 + iv), spb * 2.2, 0.05);
      }
      if (it > 0.3 && [0, 3, 6, 8, 11, 14].includes(k)) {
        const deg = PENTA[(bar * 2 + k) % 5];
        a.lead(t, mtof(r + 36 + deg), spb * 1.8, 0.07 * clamp(it + 0.3, 0.5, 1));
      }
    },
  },
  victory: {
    bpm: 96,
    roots: [48, 53, 55, 48],
    chords: [MAJ, MAJ, MAJ, MAJ],
    seq(a, s, t, spb) {
      const bar = Math.floor(s / 16) % 4;
      const k = s % 16;
      const r = this.roots[bar];
      if (bar === 0 && k < 12 && k % 2 === 0) a.brass(t, mtof(60 + PENTA[(k / 2) % 5] + (k >= 8 ? 12 : 0)), spb * 2, 0.09);
      if (k === 0) {
        for (const iv of MAJ) a.pad(t, mtof(r + 12 + iv), spb * 16, 0.07);
        a.bass(t, mtof(r), spb * 8, 0.16);
      }
      if (k % 4 === 2) a.pluck(t, mtof(r + 24 + PENTA[(k / 2) % 5]), 0.7, 0.07);
      if (k === 0) a.taiko(t, 0.3);
    },
  },
  defeat: {
    bpm: 54,
    roots: [40, 39, 38, 36],
    chords: [MIN, MIN, MIN, MIN],
    seq(a, s, t, spb) {
      const bar = Math.floor(s / 16) % 4;
      const k = s % 16;
      const r = this.roots[bar];
      if (k === 0) {
        a.pad(t, mtof(r + 12), spb * 16, 0.1);
        a.pad(t, mtof(r + 19), spb * 16, 0.06);
        a.bass(t, mtof(r), spb * 12, 0.14);
      }
      if (k === 8) a.pluck(t, mtof(r + 24 + (bar % 2 ? 3 : 7)), 1.8, 0.08);
    },
  },
};

export class AudioSys {
  constructor(opts = {}) {
    this.ctx = null;
    this.ready = false;
    this.useAssets = opts.assets !== false; // 关掉后全部走合成音，方便 A/B 对比
    this.vol = { master: 0.8, sfx: 0.9, music: 0.6, ambience: 0.6 };
    this.mode = 'none';
    this.want = 'none';
    this.step = 0;
    this.nextT = 0;
    this.ambT = 2;
    this.heartT = 0;
    this.state = {};
    this.sfxBufs = {}; // 名字 → [{ buf, gain }]
    this.ambBufs = {};
    this.bgmBufs = {};
    this._last = {};
    this.musicSrc = null;
    this.ambSrc = null;
    this.ambMode = 'day';
    this.loaded = 0;
    this.failed = [];
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 5;
    this.master = ctx.createGain();
    this.master.connect(comp);
    comp.connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.musicBus = ctx.createGain();
    this.ambBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.musicBus.connect(this.master);
    this.ambBus.connect(this.master);
    // 共享白噪声
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.ready = true;
    this._applyVol(0);
    this._startAmbience();
    this.setMusic(this.want);
    if (this.useAssets) this._loadAssets();
  }

  // ---------------------------------------------------------------- 素材加载
  async _loadAssets() {
    const ctx = this.ctx;
    const dec = (a) =>
      ctx
        .decodeAudioData(dataUriToBuffer(a.src))
        .then((buf) => ({ buf, gain: a.gain }))
        .catch(() => null);
    const jobs = [];
    for (const [name, list] of Object.entries(SFX_ASSETS)) {
      this.sfxBufs[name] = [];
      for (const a of list) {
        jobs.push(
          dec(a).then((r) => {
            if (r) {
              this.sfxBufs[name].push(r);
              this.loaded++;
            } else this.failed.push(name);
          }),
        );
      }
    }
    for (const [k, a] of Object.entries(AMB_ASSETS)) {
      jobs.push(
        dec(a).then((r) => {
          if (r) {
            this.ambBufs[k] = r;
            this.loaded++;
            this._switchAmb(this.ambMode);
          } else this.failed.push('amb_' + k);
        }),
      );
    }
    for (const [k, a] of Object.entries(BGM_ASSETS)) {
      jobs.push(
        dec(a).then((r) => {
          if (r) {
            this.bgmBufs[k] = r;
            this.loaded++;
            if (this.mode === k) this.setMusic(k, true);
          } else this.failed.push('bgm_' + k);
        }),
      );
    }
    await Promise.all(jobs);
    this.assetsReady = true;
  }

  setVolumes(v) {
    Object.assign(this.vol, v);
    if (this.ready) this._applyVol(0.05);
  }

  _applyVol(tc) {
    const t = this.ctx.currentTime;
    const set = (g, v) => (tc ? g.gain.setTargetAtTime(v, t, tc) : g.gain.setValueAtTime(v, t));
    set(this.master, this.vol.master);
    set(this.sfxBus, this.vol.sfx);
    set(this.musicBus, this.vol.music);
    set(this.ambBus, this.vol.ambience);
  }

  // ---------------------------------------------------------------- 基础发声单元
  _dest(pan, bus) {
    const out = bus || this.sfxBus;
    if (!pan || !this.ctx.createStereoPanner) return out;
    const p = this.ctx.createStereoPanner();
    p.pan.value = clamp(pan, -1, 1);
    p.connect(out);
    return p;
  }

  tone(t, o) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    const dur = o.dur || 0.2;
    osc.frequency.setValueAtTime(Math.max(1, o.f0), t);
    if (o.f1 && o.f1 !== o.f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f1), t + dur);
    if (o.vib) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = o.vib;
      lg.gain.value = o.vibDepth || 10;
      lfo.connect(lg);
      lg.connect(osc.frequency);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    const g = ctx.createGain();
    const a = o.attack || 0.004;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.vol || 0.5, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.lp;
      osc.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(o.dest || this._dest(o.pan));
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  noise(t, o) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const dur = o.dur || 0.2;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'lowpass';
    f.frequency.setValueAtTime(o.f0 || 1000, t);
    if (o.f1 && o.f1 !== o.f0) f.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    f.Q.value = o.q || 0.7;
    const g = ctx.createGain();
    const a = o.attack || 0.003;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.vol || 0.5, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (o.trem) {
      const lfo = ctx.createOscillator();
      const lg = ctx.createGain();
      lfo.frequency.value = o.trem;
      lg.gain.value = (o.vol || 0.5) * 0.4;
      lfo.connect(lg);
      lg.connect(g.gain);
      lfo.start(t);
      lfo.stop(t + dur + 0.05);
    }
    src.connect(f);
    f.connect(g);
    g.connect(o.dest || this._dest(o.pan));
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  // ---------------------------------------------------------------- 乐器
  pad(t, f, dur, vol) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 950;
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      o.connect(lp);
      o.start(t);
      o.stop(t + dur + 0.6);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + Math.min(1.2, dur * 0.3));
    g.gain.setValueAtTime(vol, t + dur * 0.8);
    g.gain.linearRampToValueAtTime(0.0001, t + dur + 0.5);
    lp.connect(g);
    g.connect(this.musicBus);
  }

  pluck(t, f, dur, vol) {
    this.tone(t, { type: 'triangle', f0: f, f1: f, dur, vol, dest: this.musicBus });
    this.tone(t, { type: 'sine', f0: f * 2, f1: f * 2, dur: dur * 0.5, vol: vol * 0.3, dest: this.musicBus });
  }

  bass(t, f, dur, vol) {
    this.tone(t, { type: 'sawtooth', f0: f, f1: f, dur, vol: vol * 0.7, lp: 320, dest: this.musicBus });
    this.tone(t, { type: 'sine', f0: f, f1: f, dur, vol, dest: this.musicBus });
  }

  brass(t, f, dur, vol) {
    this.tone(t, { type: 'sawtooth', f0: f, f1: f, dur, vol, lp: 1500, attack: 0.03, dest: this.musicBus });
  }

  lead(t, f, dur, vol) {
    this.tone(t, { type: 'square', f0: f, f1: f, dur, vol, lp: 2600, attack: 0.01, dest: this.musicBus });
    this.tone(t, { type: 'triangle', f0: f * 1.005, f1: f * 1.005, dur, vol, dest: this.musicBus });
  }

  kick(t, vol) {
    this.tone(t, { type: 'sine', f0: 150, f1: 42, dur: 0.16, vol, dest: this.musicBus });
  }

  snare(t, vol) {
    this.noise(t, { dur: 0.13, vol, type: 'bandpass', f0: 1800, f1: 1200, q: 0.8, dest: this.musicBus });
    this.tone(t, { type: 'triangle', f0: 220, f1: 150, dur: 0.08, vol: vol * 0.6, dest: this.musicBus });
  }

  hat(t, vol) {
    this.noise(t, { dur: 0.04, vol, type: 'highpass', f0: 7000, dest: this.musicBus });
  }

  taiko(t, vol) {
    this.tone(t, { type: 'sine', f0: 115, f1: 48, dur: 0.4, vol, dest: this.musicBus });
    this.noise(t, { dur: 0.12, vol: vol * 0.4, type: 'lowpass', f0: 500, dest: this.musicBus });
  }

  // ---------------------------------------------------------------- 音效 / 音乐控制
  play(name, o = {}) {
    if (!this.ready) return;
    const t = this.ctx.currentTime + (o.delay || 0) + 0.005;
    const vol = o.vol === undefined ? 1 : o.vol;
    if (this.useAssets && this._playAsset(name, t, vol, o.pitch || 1, o.pan || 0)) return;
    const f = SFX[name];
    if (!f) return;
    try {
      f(this, t, vol, o.pitch || 1, o.pan || 0);
    } catch (e) {
      /* 合成失败不影响游戏 */
    }
  }

  // 播放素材；没有素材返回 false，让调用方回退到合成音
  _playAsset(name, t, vol, pitch, pan) {
    const list = this.sfxBufs[name];
    if (!list || !list.length) return false;
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === this._last[name]) i = (i + 1) % list.length; // 不连续重复同一个变体
    this._last[name] = i;
    const a = list[i];
    try {
      const ctx = this.ctx;
      const src = ctx.createBufferSource();
      src.buffer = a.buf;
      src.playbackRate.value = pitch;
      const g = ctx.createGain();
      g.gain.value = vol * a.gain;
      src.connect(g);
      g.connect(this._dest(pan));
      src.start(t);
      return true;
    } catch (e) {
      return false;
    }
  }

  setMusic(mode, force) {
    this.want = mode;
    if (!this.ready || (mode === this.mode && !force)) return;
    this.mode = mode;
    this.step = 0;
    this.nextT = this.ctx.currentTime + 0.12;
    this._musicAsset(mode);
  }

  // 有 BGM 素材就循环播放素材（带淡入淡出），否则继续用合成音序
  _musicAsset(mode) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    if (this.musicSrc) {
      const old = this.musicSrc;
      old.g.gain.cancelScheduledValues(t);
      old.g.gain.setTargetAtTime(0.0001, t, 0.18);
      try {
        old.src.stop(t + 0.9);
      } catch (e) {
        /* 已经在停了 */
      }
      this.musicSrc = null;
    }
    const a = this.useAssets ? this.bgmBufs[mode] : null;
    if (!a) return false;
    const src = ctx.createBufferSource();
    src.buffer = a.buf;
    src.loop = a.loop !== false; // 胜利/失败短曲放一遍就停
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(a.gain, t + 0.8);
    src.connect(g);
    g.connect(this.musicBus);
    src.start(t);
    this.musicSrc = { src, g };
    return true;
  }

  // 环境声：素材优先，没有就保留合成的风声 + 鸟鸣/虫鸣
  _switchAmb(mode) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    this.ambMode = mode;
    if (this.ambSrc) {
      const old = this.ambSrc;
      old.g.gain.cancelScheduledValues(t);
      old.g.gain.setTargetAtTime(0.0001, t, 0.4);
      try {
        old.src.stop(t + 2);
      } catch (e) {
        /* 忽略 */
      }
      this.ambSrc = null;
    }
    const a = this.useAssets ? this.ambBufs[mode] : null;
    if (this.ambNoise) this.ambNoise.gain.setTargetAtTime(a ? 0.0001 : 0.16, t, 0.4);
    if (!a) return;
    const src = ctx.createBufferSource();
    src.buffer = a.buf;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(a.gain, t + 1.5);
    src.connect(g);
    g.connect(this.ambBus);
    src.start(t);
    this.ambSrc = { src, g };
  }

  stopAll() {
    this.mode = 'none';
    this.want = 'none';
    this._musicAsset('none');
  }

  _startAmbience() {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 420;
    const g = ctx.createGain();
    g.gain.value = 0.16;
    const lfo = ctx.createOscillator();
    const lg = ctx.createGain();
    lfo.frequency.value = 0.13;
    lg.gain.value = 0.08;
    lfo.connect(lg);
    lg.connect(g.gain);
    src.connect(f);
    f.connect(g);
    g.connect(this.ambBus);
    src.start();
    lfo.start();
    this.ambNoise = g;
  }

  update(dt, s = {}) {
    if (!this.ready) return;
    const now = this.ctx.currentTime;
    const want = s.night ? 'night' : 'day';
    if (want !== this.ambMode) this._switchAmb(want);
    const cfg = this.musicSrc ? null : MUSIC[this.mode];
    if (cfg) {
      const spb = 60 / cfg.bpm / 4;
      if (this.nextT < now - 0.5) this.nextT = now + 0.05;
      let guard = 0;
      while (this.nextT < now + 0.22 && guard++ < 32) {
        try {
          cfg.seq(this, this.step, this.nextT, spb, this.state);
        } catch (e) {
          /* 忽略 */
        }
        this.nextT += spb;
        this.step++;
      }
    }
    this.state = s;
    // 环境：鸟鸣 / 虫鸣 / 心跳（有环境素材时不再合成鸟鸣虫鸣）
    this.ambT -= dt;
    if (this.ambT <= 0 && !s.inMenu && !s.inBattle && !this.ambSrc) {
      if (s.night) {
        this.ambT = 0.5 + Math.random() * 0.5;
        for (let i = 0; i < 3; i++) this.tone(now + i * 0.07, { type: 'sine', f0: 4200, f1: 4300, dur: 0.04, vol: 0.03, dest: this.ambBus });
      } else {
        this.ambT = 2.5 + Math.random() * 5;
        const f = 2200 + Math.random() * 1600;
        const n = 2 + Math.floor(Math.random() * 3);
        for (let i = 0; i < n; i++) this.tone(now + i * 0.11, { type: 'sine', f0: f * (1 + i * 0.06), f1: f * 1.25, dur: 0.08, vol: 0.045, dest: this.ambBus });
      }
    }
    if (s.lowHp && !s.inMenu) {
      this.heartT -= dt;
      if (this.heartT <= 0) {
        this.heartT = 0.85;
        this.tone(now, { type: 'sine', f0: 70, f1: 40, dur: 0.14, vol: 0.5, dest: this.ambBus });
        this.tone(now + 0.18, { type: 'sine', f0: 62, f1: 38, dur: 0.14, vol: 0.35, dest: this.ambBus });
      }
    }
  }
}
