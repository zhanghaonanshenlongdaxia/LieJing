# -*- coding: utf-8 -*-
r"""
实机演示片剪辑：把你录的原始片段剪成 TapTap 商店页的「实机演示」视频。

用法一：分镜计划（推荐，支持多段素材混合卡点 + 角标 + 尾卡）
    python _mh_tools\build_gameplay_demo.py --plan "D:\WebGames\WILDLANDS\_mh_tools\demo_plan.json"

用法二：多段素材（按文件名顺序拼）
    python _mh_tools\build_gameplay_demo.py --dir "D:\WebGames\WILDLANDS\videos\_raw"

用法三：单条长录屏 + 手动卡点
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

plan.json 格式见同目录 demo_plan.json。

成片规格：1280×720 / 30fps / H.264 yuv420p / faststart，BGM 与游戏音效混合。
录屏源片顶部带浏览器标签栏/工具栏，脚本会按 src_crop 裁掉，再做「模糊底图 + 清晰画面」
的影院式上下留边，保证左右 HUD 完整不丢。
"""
import os
import sys
import json
import glob
import subprocess

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import demo_graphics as gfx

ROOT = r'D:\WebGames\WILDLANDS'
BGMS = os.path.join(ROOT, 'mh-wildlands', 'src', 'assets', 'bgm')
TMP = os.path.join(ROOT, 'videos', '_edit_tmp')
OUT_DIR = os.path.join(ROOT, 'videos')
W, H, FPS = 1280, 720, 30
SHARP_H = 655          # 1280 宽下源片游戏区的等比高度
PAD_TOP = 32           # 上留边
LABEL_PAD = 14         # 角标距底距离
DEFAULT_CROP = [1920, 982, 0, 75]   # 源片 -> 游戏画面 (w,h,x,y)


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


def cin_filter(crop):
    """裁掉浏览器 chrome -> 清晰画面 + 模糊底图上下留边"""
    cw, ch, cx, cy = crop
    return (
        "[0:v]split=2[bgs][fgs];"
        "[bgs]crop=%d:%d:%d:%d,scale=%d:%d:force_original_aspect_ratio=increase,"
        "crop=%d:%d,gblur=sigma=36,eq=brightness=-0.30:saturation=0.5[bg];"
        "[fgs]crop=%d:%d:%d:%d,scale=%d:%d[fg];"
        "[bg][fg]overlay=0:%d[base]"
    ) % (cw, ch, cx, cy, W, H, W, H, cw, ch, cx, cy, W, SHARP_H, PAD_TOP)


def norm_piece(src, dst, ss=None, to=None, crop=None, label_png=None):
    """统一规格到 1280x720/30fps，保留原声"""
    crop = crop or DEFAULT_CROP
    fc = cin_filter(crop)
    cmd = ['ffmpeg', '-y', '-v', 'error']
    if ss is not None:
        cmd += ['-ss', '%.3f' % ss]
    cmd += ['-i', src]
    if label_png:
        cmd += ['-loop', '1', '-framerate', str(FPS), '-i', label_png]
        from PIL import Image
        with Image.open(label_png) as im:
            lw, lh = im.size
        lx = 72
        ly = PAD_TOP + SHARP_H - LABEL_PAD - lh
        fc += ";[base][1:v]overlay=%d:%d:shortest=1[vout]" % (lx, ly)
        maps = ['-map', '[vout]']
    else:
        maps = ['-map', '[base]']
    if to is not None:
        cmd += ['-t', '%.3f' % (to - ss)]
    cmd += ['-filter_complex', fc] + maps + \
           ['-r', str(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '19',
            '-pix_fmt', 'yuv420p', '-video_track_timescale', '15360',
            '-c:a', 'aac', '-b:a', '160k', dst]
    run(cmd)


def piece_audio(src, dst, dur, ss=None, to=None):
    """取某段原声；没有声音就补等长静音"""
    if probe(src)[2]:
        cmd = ['ffmpeg', '-y', '-v', 'error']
        if ss is not None:
            cmd += ['-ss', '%.3f' % ss]
        cmd += ['-i', src]
        if to is not None:
            cmd += ['-t', '%.3f' % (to - ss)]
        cmd += ['-map', '0:a', '-c:a', 'pcm_s16le', '-ar', '48000', '-ac', '2', dst]
        run(cmd)
    else:
        run(['ffmpeg', '-y', '-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
             '-t', '%.3f' % dur, '-c:a', 'pcm_s16le', dst])


def concat_video(paths, out, cfg=None, total=None):
    cfg = cfg or {}
    fade_in = cfg.get('fade_in', 0.0)
    fade_out = cfg.get('fade_out', 0.0)
    inputs = []
    for p in paths:
        inputs += ['-i', p]
    pre = ''.join('[%d:v]setsar=1[v%d];' % (i, i) for i in range(len(paths)))
    chain = (pre
             + ''.join('[v%d]' % i for i in range(len(paths)))
             + 'concat=n=%d:v=1:a=0[vc];' % len(paths))
    tail = ''
    if fade_in > 0.01:
        chain += '[vc]fade=t=in:st=0:d=%.2f:color=black[vc2];' % fade_in
        tail = '[vc2]'
    else:
        tail = '[vc]'
    if fade_out > 0.01 and total:
        chain += ('%sfade=t=out:st=%.2f:d=%.2f:color=black[v]'
                  % (tail, max(total - fade_out - 0.2, 0.05), fade_out))
    else:
        chain += '%snull[v]' % tail
    cmd = ['ffmpeg', '-y', '-v', 'error'] + inputs + \
          ['-filter_complex', chain, '-map', '[v]',
           '-r', str(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '19',
           '-pix_fmt', 'yuv420p', '-video_track_timescale', '15360', out]
    run(cmd)


def concat_audio(paths, out):
    inputs = []
    for p in paths:
        inputs += ['-i', p]
    fc = ''.join('[%d:a]' % i for i in range(len(paths))) + \
         'concat=n=%d:v=0:a=1[ga]' % len(paths)
    run(['ffmpeg', '-y', '-v', 'error'] + inputs + ['-filter_complex', fc,
         '-map', '[ga]', '-c:a', 'pcm_s16le', out])


def mux(vids, auds, out, cfg):
    """画面拼接 + 原声拼接 + BGM 混音 + 输出成片"""
    durs = [probe(p)[0] for p in vids]
    total = sum(durs)
    silent = os.path.join(TMP, 'video_raw.mp4')
    concat_video(vids, silent, cfg, total)
    real = probe(silent)[0]
    print('  拼接完成 %.2fs' % real)

    game = os.path.join(TMP, 'game.wav')
    concat_audio(auds, game)

    fade_out = cfg.get('fade_out', 0.9)
    master = cfg.get('master_gain_db', 0.0)
    mix = ("[1:a]volume=%.2f,afade=t=in:st=0:d=1.0[b];"
           "[2:a]volume=%.2f[g];"
           "[b][g]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,"
           "afade=t=out:st=%.2f:d=%.2f"
           % (cfg['bgm_gain'], cfg['game_gain'],
              max(real - fade_out - 0.6, 0.1), fade_out + 0.6))
    if abs(master) > 0.01:
        mix += ",volume=%+.1fdB" % master
    mix += "[a]"

    run(['ffmpeg', '-y', '-v', 'error', '-i', silent,
         '-stream_loop', '-1', '-i', os.path.join(BGMS, cfg['bgm']),
         '-i', game,
         '-filter_complex', mix,
         '-map', '0:v', '-map', '[a]',
         '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k',
         '-t', '%.3f' % real, '-movflags', '+faststart', out])

    d, v, a = probe(out)
    print('\n成片:', out)
    print('时长 %.1fs  %dx%d  %.2f MB' % (d, v.get('width', 0), v.get('height', 0),
                                          os.path.getsize(out) / 1048576))
    return out, real


def build_plan(plan_path):
    with open(plan_path, 'r', encoding='utf-8') as fh:
        plan = json.load(fh)

    sources = plan['sources']
    crop = plan.get('src_crop') or DEFAULT_CROP
    cfg = {
        'bgm': plan.get('bgm', 'battle.ogg'),
        'bgm_gain': plan.get('bgm_gain', 0.22),
        'game_gain': plan.get('game_gain', 0.95),
        'fade_in': plan.get('fade_in', 0.8),
        'fade_out': plan.get('fade_out', 0.9),
        'master_gain_db': plan.get('master_gain_db', 0.0),
    }
    out = plan.get('out') or '猎境WILDLANDS_实机演示.mp4'
    if not os.path.isabs(out):
        out = os.path.join(OUT_DIR, out)

    os.makedirs(TMP, exist_ok=True)
    lab_dir = os.path.join(TMP, 'labels')
    os.makedirs(lab_dir, exist_ok=True)

    items = []
    for i, seg in enumerate(plan['segments']):
        items.append(('clip', i, seg))
    end = plan.get('end_card')
    if end:
        items.append(('card', len(items), end))

    vids, auds = [], []
    for kind, idx, seg in items:
        if kind == 'card':
            dur = float(seg.get('duration', 1.8))
            card_png = os.path.join(TMP, 'endcard.png')
            gfx.make_end_card(card_png, title=seg.get('title', '猎境 WILDLANDS'),
                              sub=seg.get('sub', '实 机 演 示'),
                              foot=seg.get('foot', 'TapTap 搜索 · 猎境 WILDLANDS'))
            vpath = os.path.join(TMP, 'p%02d.mp4' % idx)
            run(['ffmpeg', '-y', '-v', 'error', '-loop', '1', '-framerate', str(FPS),
                 '-t', '%.3f' % dur, '-i', card_png,
                 '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
                 '-t', '%.3f' % dur, '-map', '0:v', '-map', '1:a',
                 '-vf', 'scale=%d:%d,setsar=1' % (W, H),
                 '-r', str(FPS), '-c:v', 'libx264', '-preset', 'medium', '-crf', '19',
                 '-pix_fmt', 'yuv420p', '-video_track_timescale', '15360',
                 '-c:a', 'aac', '-b:a', '160k', vpath])
            apath = os.path.join(TMP, 'a%02d.wav' % idx)
            run(['ffmpeg', '-y', '-v', 'error', '-f', 'lavfi',
                 '-i', 'anullsrc=r=48000:cl=stereo',
                 '-t', '%.3f' % dur, '-c:a', 'pcm_s16le', apath])
            print('  片段 %d  %-6s  %6.2fs  %s' % (idx + 1, 'CARD', dur, seg.get('title', '')))
        else:
            src = sources[seg['src']]
            ss, to = float(seg['in']), float(seg['out'])
            label_png = None
            if seg.get('label'):
                label_png = os.path.join(lab_dir, 'l%02d.png' % idx)
                gfx.make_label(seg['label'], label_png, sub=seg.get('sub'))
            vpath = os.path.join(TMP, 'p%02d.mp4' % idx)
            norm_piece(src, vpath, ss, to, crop, label_png)
            d = probe(vpath)[0]
            apath = os.path.join(TMP, 'a%02d.wav' % idx)
            piece_audio(vpath, apath, d)
            print('  片段 %d  %-6s  %6.2fs  %s' % (
                idx + 1, seg.get('src', ''), to - ss, seg.get('label') or ''))
        vids.append(vpath)
        auds.append(apath)

    return mux(vids, auds, out, cfg)


def build_raw(raw, cuts, out, speed):
    """单条长录屏 + 卡点"""
    cfg = {'bgm': 'battle.ogg', 'bgm_gain': 0.30, 'game_gain': 0.70, 'speed': speed}
    pieces = []
    if cuts:
        with open(cuts, 'r', encoding='utf-8') as fh:
            c = json.load(fh)
        cfg.update({k: v for k, v in c.items() if k in ('bgm', 'bgm_gain', 'game_gain', 'speed')})
        for seg in c['segments']:
            pieces.append((raw, float(seg['in']), float(seg['out'])))
    else:
        pieces.append((raw, None, None))

    if out is None:
        out = os.path.join(OUT_DIR, '猎境WILDLANDS_实机演示.mp4')
    os.makedirs(TMP, exist_ok=True)

    vids, auds = [], []
    for idx, (src, ss, to) in enumerate(pieces):
        vpath = os.path.join(TMP, 'p%02d.mp4' % idx)
        norm_piece(src, vpath, ss, to)
        d = probe(vpath)[0]
        apath = os.path.join(TMP, 'a%02d.wav' % idx)
        piece_audio(vpath, apath, d)
        vids.append(vpath)
        auds.append(apath)
        print('  片段 %d: %s  %.2fs' % (idx + 1, os.path.basename(src), d))

    sp = cfg.get('speed', 1.0) or 1.0
    if abs(sp - 1.0) > 0.001:
        for i2 in range(len(vids)):
            dst = os.path.join(TMP, 'v%02d.mp4' % i2)
            run(['ffmpeg', '-y', '-v', 'error', '-i', vids[i2], '-map', '0:v',
                 '-vf', 'setpts=%.4f*PTS' % (1.0 / sp), '-r', str(FPS), '-an',
                 '-c:v', 'libx264', '-preset', 'medium', '-crf', '19',
                 '-pix_fmt', 'yuv420p', dst])
            vids[i2] = dst
            a2 = os.path.join(TMP, 'b%02d.wav' % i2)
            run(['ffmpeg', '-y', '-v', 'error', '-i', auds[i2], '-filter:a',
                 'atempo=%.4f' % sp, '-c:a', 'pcm_s16le', a2])
            auds[i2] = a2

    cfg['fade_in'] = 0.8
    cfg['fade_out'] = 0.9
    return mux(vids, auds, out, cfg)


def build_dir(src_dir, out):
    """目录里的 mp4 按文件名顺序整段拼接"""
    files = sorted(glob.glob(os.path.join(src_dir, '*.mp4')))
    if not files:
        raise SystemExit('目录里没有 mp4：' + src_dir)
    os.makedirs(TMP, exist_ok=True)
    vids, auds = [], []
    for idx, f in enumerate(files):
        vpath = os.path.join(TMP, 'd%02d.mp4' % idx)
        norm_piece(f, vpath)
        d = probe(vpath)[0]
        apath = os.path.join(TMP, 'e%02d.wav' % idx)
        piece_audio(vpath, apath, d)
        vids.append(vpath)
        auds.append(apath)
        print('  片段 %d: %s  %.2fs' % (idx + 1, os.path.basename(f), d))
    if out is None:
        out = os.path.join(OUT_DIR, '猎境WILDLANDS_实机演示.mp4')
    cfg = {'bgm': 'battle.ogg', 'bgm_gain': 0.30, 'game_gain': 0.70,
           'fade_in': 0.8, 'fade_out': 0.9}
    return mux(vids, auds, out, cfg)


def main():
    args = sys.argv[1:]
    raw = cuts = src_dir = out = plan = None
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
        elif a == '--plan':
            plan = args[i + 1]; i += 2
        elif a == '--out':
            out = args[i + 1]; i += 2
        elif a == '--speed':
            speed = float(args[i + 1]); i += 2
        else:
            raise SystemExit('未知参数: ' + a)

    if plan:
        build_plan(plan)
    elif src_dir:
        build_dir(src_dir, out)
    elif raw:
        build_raw(raw, cuts, out, speed)
    else:
        raise SystemExit('需要 --plan / --raw / --dir')


if __name__ == '__main__':
    main()
