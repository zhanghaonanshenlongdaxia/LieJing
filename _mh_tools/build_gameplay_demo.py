# -*- coding: utf-8 -*-
r"""
实机演示片剪辑：把你录的原始片段剪成 TapTap 商店页的「实机演示」视频。

用法一：多段素材（推荐，按文件名顺序拼）
    python _mh_tools\build_gameplay_demo.py --dir "D:\WebGames\WILDLANDS\videos\_raw"

用法二：单条长录屏 + 手动卡点
    python _mh_tools\build_gameplay_demo.py --raw "xxx.mp4" --cuts "D:\WebGames\WILDLANDS\_mh_tools\cuts.json"

cuts.json 格式：
    {
      "segments": [
        {"in": 0.0, "out": 3.4, "label": "开场"},
        {"in": 8.2, "out": 13.0, "label": "大剑真蓄力斩"}
      ],
      "bgm": "battle.ogg",
      "bgm_gain": 0.30,
      "game_gain": 0.70,
      "speed": 1.0
    }

成片规格：1280×720 / 30fps / H.264 yuv420p / faststart，BGM 与游戏音效混合。
"""
import os
import sys
import json
import glob
import subprocess

ROOT = r'D:\WebGames\WILDLANDS'
BGMS = os.path.join(ROOT, 'mh-wildlands', 'src', 'assets', 'bgm')
TMP = os.path.join(ROOT, 'videos', '_edit_tmp')
OUT_DIR = os.path.join(ROOT, 'videos')
W, H, FPS = 1280, 720, 30


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace')
    if r.returncode != 0:
        print((r.stderr or '')[-2500:])
        raise SystemExit('ffmpeg 失败: ' + ' '.join(cmd[:8]))
    return r.stdout


def probe(path):
    out = run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
               '-show_entries', 'stream=codec_type,width,height,avg_frame_rate',
               '-of', 'json', path])
    j = json.loads(out)
    dur = float(j['format']['duration'])
    v = next((s for s in j['streams'] if s.get('codec_type') == 'video'), {})
    has_audio = any(s.get('codec_type') == 'audio' for s in j['streams'])
    return dur, v, has_audio


def norm_piece(src, dst, ss=None, to=None):
    """统一规格到 1280x720/30fps，保留原声，可裁剪"""
    vf = (f"scale={W}:{H}:force_original_aspect_ratio=decrease,"
          f"pad={W}:{H}:(ow-iw)/2:(oh-ih)/2:color=black,fps={FPS}")
    cmd = ['ffmpeg', '-y']
    if ss is not None:
        cmd += ['-ss', '%.3f' % ss]
    cmd += ['-i', src]
    if to is not None:
        cmd += ['-t', '%.3f' % (to - ss)]
    cmd += ['-map', '0:v', '-map', '0:a?', '-vf', vf, '-r', str(FPS),
            '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
            '-c:a', 'aac', '-b:a', '160k', dst]
    run(cmd)


def piece_audio(src, dst, dur):
    """取某段的原声；没有声音就补等长静音"""
    has = probe(src)[2]
    if has:
        run(['ffmpeg', '-y', '-i', src, '-map', '0:a', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', dst])
    else:
        run(['ffmpeg', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
             '-t', '%.3f' % dur, '-c:a', 'pcm_s16le', dst])


def concat(paths, out, extra_args=None):
    inputs = []
    for p in paths:
        inputs += ['-i', p]
    cmd = ['ffmpeg', '-y'] + inputs + ['-filter_complex', ''.join('[%d:v]' % i for i in range(len(paths)))
         + 'concat=n=%d:v=1:a=0[v]' % len(paths), '-map', '[v]']
    if extra_args:
        cmd += extra_args
    cmd += [out]
    run(cmd)


def main():
    args = sys.argv[1:]
    raw = cuts = src_dir = out = None
    speed = 1.0
    i = 0
    while i < len(args):
        a = args[i]
        if a == '--raw':
            raw = args[i + 1]; i += 2
        elif a == '--cuts':
            cuts = args[i + 1]; i += 2
        elif a == '--dir':
            src_dir = args[i + 1]; i += 2
        elif a == '--out':
            out = args[i + 1]; i += 2
        elif a == '--speed':
            speed = float(args[i + 1]); i += 2
        else:
            raise SystemExit('未知参数: ' + a)

    os.makedirs(TMP, exist_ok=True)
    cfg = {'bgm': 'battle.ogg', 'bgm_gain': 0.30, 'game_gain': 0.70, 'speed': speed}

    pieces = []
    if src_dir:
        files = sorted(glob.glob(os.path.join(src_dir, '*.mp4')))
        if not files:
            raise SystemExit('目录里没有 mp4：' + src_dir)
        for f in files:
            pieces.append((f, None, None))
    elif raw:
        if cuts:
            with open(cuts, 'r', encoding='utf-8') as fh:
                c = json.load(fh)
            cfg.update({k: v for k, v in c.items() if k in ('bgm', 'bgm_gain', 'game_gain', 'speed')})
            for seg in c['segments']:
                pieces.append((raw, float(seg['in']), float(seg['out'])))
        else:
            pieces.append((raw, None, None))
    else:
        raise SystemExit('需要 --raw 或 --dir')

    if out is None:
        out = os.path.join(OUT_DIR, '猎境WILDLANDS_实机演示.mp4')

    # 1) 每段标准化
    vids, auds = [], []
    total = 0.0
    for idx, (src, ss, to) in enumerate(pieces):
        vpath = os.path.join(TMP, 'p%02d.mp4' % idx)
        norm_piece(src, vpath, ss, to)
        d = probe(vpath)[0]
        apath = os.path.join(TMP, 'a%02d.wav' % idx)
        piece_audio(vpath, apath, d)
        vids.append(vpath)
        auds.append(apath)
        total += d
        print('  片段 %d: %s  %.2fs' % (idx + 1, os.path.basename(src), d))

    # 2) 变速（可选）
    sp = cfg.get('speed', 1.0) or 1.0
    if abs(sp - 1.0) > 0.001:
        for i2 in range(len(vids)):
            dst = os.path.join(TMP, 'v%02d.mp4' % i2)
            run(['ffmpeg', '-y', '-i', vids[i2], '-map', '0:v', '-vf', 'setpts=%.4f*PTS' % (1.0 / sp),
                 '-r', str(FPS), '-an', '-c:v', 'libx264', '-preset', 'medium', '-crf', '20',
                 '-pix_fmt', 'yuv420p', dst])
            vids[i2] = dst
            a2 = os.path.join(TMP, 'b%02d.wav' % i2)
            run(['ffmpeg', '-y', '-i', auds[i2], '-filter:a', 'atempo=%.4f' % sp, '-c:a', 'pcm_s16le', a2])
            auds[i2] = a2
        total = total / sp

    # 3) 画面拼接
    silent = os.path.join(TMP, 'video.mp4')
    concat(vids, silent, ['-r', str(FPS), '-c:v', 'libx264', '-preset', 'medium',
                           '-crf', '20', '-pix_fmt', 'yuv420p'])

    # 4) 游戏原声拼接
    game = os.path.join(TMP, 'game.wav')
    inputs = []
    for p in auds:
        inputs += ['-i', p]
    fc = ''.join('[%d:a]' % i for i in range(len(auds))) + 'concat=n=%d:v=0:a=1[ga]' % len(auds)
    run(['ffmpeg', '-y'] + inputs + ['-filter_complex', fc, '-map', '[ga]', '-c:a', 'pcm_s16le', game])

    # 5) BGM 循环 + 混音 + 输出
    bgm_wav = os.path.join(TMP, 'bgm.wav')
    run(['ffmpeg', '-y', '-i', os.path.join(BGMS, cfg['bgm']), bgm_wav])
    bgm_loop = os.path.join(TMP, 'bgm_loop.wav')
    run(['ffmpeg', '-y', '-stream_loop', '-1', '-i', bgm_wav, '-af',
         'afade=t=in:st=0:d=1.0,afade=t=out:st=%.2f:d=1.4,volume=%.2f' % (max(total - 1.4, 0.4), cfg['bgm_gain']),
         '-t', '%.3f' % total, bgm_loop])

    run(['ffmpeg', '-y', '-i', silent, '-i', bgm_loop, '-i', game, '-filter_complex',
         '[1:a][2:a]amix=inputs=2:duration=first:dropout_transition=0:weights=1.0,'
         'volume=%.2f,afade=t=out:st=%.2f:d=0.8[a]' % (cfg['game_gain'], max(total - 0.8, 0.2)),
         '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k',
         '-shortest', '-movflags', '+faststart', out])

    d, v, a = probe(out)
    print('\n成片:', out)
    print('时长 %.1fs  %dx%d  %.2f MB' % (d, v.get('width', 0), v.get('height', 0),
                                          os.path.getsize(out) / 1048576))


if __name__ == '__main__':
    main()
