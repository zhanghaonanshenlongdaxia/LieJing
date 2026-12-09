# 合成宣传片：标题卡 + 三个武器高光（慢动作）+ 结尾，1280×720
import os, subprocess, json

ROOT = r'D:\WebGames\WILDLANDS\shots\trailer'
TMP = os.path.join(ROOT, '_tmp')
OUT = r'D:\WebGames\WILDLANDS\taptap_assets\trailer_720p.mp4'
PROMO = r'D:\WebGames\WILDLANDS\taptap_assets\promo_1920x1080.jpg'
BGM = r'D:\WebGames\WILDLANDS\mh-wildlands\src\assets\bgm\battle.ogg'
os.makedirs(TMP, exist_ok=True)

# (源, 慢放倍率(1=原速), 缩放, 时长s)
SCENES = [
    ('s1_wide',   0.85, 1.35, 3.0),
    ('s2_charge', 0.45, 1.55, 1.8),
    ('s2_slash',  0.35, 1.62, 1.6),
    ('s3_sheathe',0.40, 1.60, 1.7),
    ('s3_sheathe2',0.5, 1.60, 1.3),
    ('s4_drag',   0.55, 1.62, 0.8),
    ('s4_slash',  0.35, 1.66, 1.6),
    ('s5_roar',   0.70, 1.40, 2.2),
]

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace')
    if r.returncode != 0:
        print(r.stderr[-1500:])
        raise SystemExit('ffmpeg 失败: ' + ' '.join(cmd[:6]))

clips = []   # (路径, 时长)

# ---- 标题卡（宣传图缓慢推进） ----
title = os.path.join(TMP, 'c_title.mp4')
run(['ffmpeg', '-y', '-loop', '1', '-i', PROMO, '-t', '3.2',
     '-filter_complex',
     "[0:v]scale=2400:-1,zoompan=z='min(zoom+0.00035,1.10)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720:fps=30,"
     "fade=t=in:st=0:d=0.6,fade=t=out:st=2.8:d=0.4,format=yuv420p[v]",
     '-map', '[v]', '-r', '30', '-t', '3.2', title])
clips.append((title, 3.2))

# ---- 游戏场景：先做缩放裁切，再放慢 ----
for i, (name, slow, zoom, dur) in enumerate(SCENES):
    src = os.path.join(ROOT, name)
    files = sorted([f for f in os.listdir(src) if f.endswith('.jpg')])
    if not files:
        continue
    tmp = os.path.join(TMP, f'z_{name}.mp4')
    z = f"zoompan=z='min(zoom+0.0009,{zoom})':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720:fps=30"
    run(['ffmpeg', '-y', '-framerate', '30', '-i', os.path.join(src, 'f%04d.jpg'),
         '-vf', f'scale=1920:-2,{z},format=yuv420p', '-r', '30', tmp])
    clip = os.path.join(TMP, f'c_{name}.mp4')
    factor = 1.0 / slow  # slow=0.35 → 放慢到 0.35 倍速
    dur_out = dur * factor
    fps_slow = 30.0 * slow
    run(['ffmpeg', '-y', '-i', tmp, '-filter_complex',
         f"[0:v]setpts=N/({fps_slow:.4f}*TB),fps=30,fade=t=in:st=0:d=0.25,fade=t=out:st={max(dur_out-0.3,0.2)}:d=0.3,format=yuv420p[v]",
         '-map', '[v]', '-r', '30', clip])
    clips.append((clip, dur_out))

# ---- 结尾标题卡 ----
end = os.path.join(TMP, 'c_end.mp4')
run(['ffmpeg', '-y', '-loop', '1', '-i', PROMO, '-t', '2.6',
     '-filter_complex',
     "[0:v]scale=2400:-1,zoompan=z='if(lte(zoom,1.0),1.10,max(1.001,zoom-0.0004))':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720:fps=30,"
     "fade=t=in:st=0:d=0.4,fade=t=out:st=1.9:d=0.7,format=yuv420p[v]",
     '-map', '[v]', '-r', '30', '-t', '2.6', end])
clips.append((end, 2.6))

# ---- xfade 串接 ----
X = 0.35
parts = []
inputs = []
for i, (p, d) in enumerate(clips):
    inputs += ['-i', p]
labels = []
prev = '0:v'
acc = clips[0][1]
for i in range(1, len(clips)):
    off = acc - X
    lbl = f'v{i}'
    parts.append(f"[{prev}][{i}:v]xfade=transition=fade:duration={X}:offset={off:.3f}[{lbl}]")
    prev = lbl
    acc = off + clips[i][1]
total = acc

# ---- 配乐（ogg 不能直接循环，先转 wav 再循环） ----
wav = os.path.join(TMP, 'battle.wav')
run(['ffmpeg', '-y', '-i', BGM, wav])
audio = os.path.join(TMP, 'a_battle.wav')
run(['ffmpeg', '-y', '-stream_loop', '-1', '-i', wav, '-af',
     f'afade=t=in:st=0:d=1.2,afade=t=out:st={max(total-1.6,0.5):.2f}:d=1.6,volume=0.9', '-t', f'{total:.2f}', audio])

run(['ffmpeg', '-y'] + inputs + ['-i', audio] + ['-filter_complex', ';'.join(parts) + f';[v{len(clips)-1}]format=yuv420p[v]',
     '-map', '[v]', '-map', f'{len(clips)}:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21',
     '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', OUT])

print('成片:', OUT, f'{total:.1f}s')
r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration,size',
                    '-show_entries', 'stream=width,height,avg_frame_rate,codec_name',
                    '-of', 'default=noprint_wrappers=1', OUT], capture_output=True, text=True)
print(r.stdout)
