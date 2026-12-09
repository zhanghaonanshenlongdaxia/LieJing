# 拼接 AI 宣传片：标题卡 + 4 段 AI 镜头 + 结尾卡，1280×720，带原生音效 + 战斗 BGM
import os, subprocess

V = r'D:\WebGames\WILDLANDS\videos'
TMP = os.path.join(V, '_tmp')
PROMO = r'D:\WebGames\WILDLANDS\taptap_assets\promo_1920x1080.jpg'
BGM = r'D:\WebGames\WILDLANDS\mh-wildlands\src\assets\bgm\battle.ogg'
OUT = os.path.join(V, '猎境WILDLANDS_宣传片_AI版.mp4')
os.makedirs(TMP, exist_ok=True)

def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True, encoding='utf-8', errors='replace')
    if r.returncode != 0:
        print(r.stderr[-1200:]); raise SystemExit('ffmpeg 失败')

# 标题卡 / 结尾卡
title = os.path.join(TMP, 'title.mp4')
run(['ffmpeg', '-y', '-loop', '1', '-i', PROMO, '-t', '3.0', '-filter_complex',
     "[0:v]scale=2400:-1,zoompan=z='min(zoom+0.0004,1.10)':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720:fps=30,"
     "fade=t=in:st=0:d=0.6,fade=t=out:st=2.6:d=0.4,format=yuv420p[v]", '-map', '[v]', '-r', '30', '-t', '3.0', title])

end = os.path.join(TMP, 'end.mp4')
run(['ffmpeg', '-y', '-loop', '1', '-i', PROMO, '-t', '2.5', '-filter_complex',
     "[0:v]scale=2400:-1,zoompan=z='if(lte(zoom,1.0),1.10,max(1.001,zoom-0.0005))':d=1:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=1280x720:fps=30,"
     "fade=t=in:st=0:d=0.4,fade=t=out:st=1.8:d=0.7,format=yuv420p[v]", '-map', '[v]', '-r', '30', '-t', '2.5', end])

# AI 片段统一成 1280×720 / 30fps
clips = []
for name in ['大剑真蓄力斩', '太刀开刃斩', '双刀搓背', '林中对峙']:
    src = os.path.join(V, name + '.mp4')
    out = os.path.join(TMP, 'n_' + name + '.mp4')
    run(['ffmpeg', '-y', '-i', src, '-vf', 'scale=1280:720,fps=30,format=yuv420p',
         '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', out])
    clips.append((out, 5.17))

# 视频：xfade 串联
X = 0.3
inputs = []
for p, d in [(title, 3.0)] + clips + [(end, 2.5)]:
    inputs += ['-i', p]
inputs += ['-i', BGM]

parts = []
prev = '0:v'
acc = 3.0
labels = []
for i in range(1, len(clips) + 2):
    d = clips[i - 1][1] if i - 1 < len(clips) else 2.5
    off = acc - X
    lbl = f'v{i}'
    parts.append(f"[{prev}][{i}:v]xfade=transition=fade:duration={X}:offset={off:.3f}[{lbl}]")
    prev = lbl
    acc = off + d
total = acc

# 音频：AI 原生音效（延后 3 秒对齐标题卡）+ BGM
parts.append(
    f"[1:a]adelay=3000|3000[a1];[2:a]adelay=3000|3000[a2];[3:a]adelay=3000|3000[a3];[4:a]adelay=3000|3000[a4];"
    f"[a1][a2][a3][a4]concat=n=4:v=0:a=1[ac];"
    f"[{len(clips)+2}:a]atrim=0:{total:.2f},asetpts=N/SR/TB,afade=t=in:st=0:d=1.2,afade=t=out:st={total-1.6:.2f}:d=1.6,volume=0.5[ab];"
    f"[ac][ab]amix=inputs=2:duration=longest:dropout_transition=0,atrim=0:{total:.2f}[aout]"
)
parts.append(f"[{prev}]format=yuv420p[vout]")

run(['ffmpeg', '-y'] + inputs + ['-filter_complex', ';'.join(parts),
     '-map', '[vout]', '-map', '[aout]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '21',
     '-c:a', 'aac', '-b:a', '160k', '-t', f'{total:.2f}', '-movflags', '+faststart', OUT])

print('成片:', OUT, f'{total:.1f}s')
print(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration,size',
                      '-show_entries', 'stream=width,height,codec_type',
                      '-of', 'default=noprint_wrappers=1', OUT],
                     capture_output=True, text=True).stdout)
