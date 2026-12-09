# 生成 4 段 AI 宣传片镜头（MiniMax-H3 / 5 秒 / 768P / 16:9），并保存提交记录
import json, io, os, subprocess, time, datetime

TOOLS = r'D:\WebGames\WILDLANDS\_mh_tools'
urls = json.load(io.open(os.path.join(TOOLS, '_refurls.json'), encoding='utf-8-sig'))
MODEL = 'MiniMax-H3'
DURATION = 5
RESOLUTION = '768P'
RATIO = '16:9'
REC = os.path.join(TOOLS, '_video_tasks.json')

LOWPOLY = ("风格：低多边形（low-poly）3D 游戏画面，几何切面清晰棱角分明，色彩明亮饱和，"
           "不要写实毛发、皮肤纹理或照片级材质；保持参考图中角色造型与配色一致。")

SHOTS = [
  {
    'id': 'shot1_greatsword',
    'name': '大剑真蓄力斩',
    'refs': ['gs_charge', 'gs_slash'],
    'prompt': (
      "一段游戏战斗过场动画。低多边形（low-poly）3D 风格，棱角分明的几何切面，明亮饱和的绿林与褐色草地色调。"
      "主角是参考图里的猎人：骨白色肩甲与头盔、棕色皮革护具、双手握一把巨大的骨质板剑；对手是参考图里的翠牙龙："
      "墨绿色蜥蜴状怪兽，背上一排白色骨刺。\n"
      "动作：猎人站定，把大剑斜拖在身后地面上蓄力，身体明显后压、双臂绷紧；蓄满后猛然转体，抡起巨剑自上而下"
      "劈出一记重斩，剑锋扫过空气拉出明亮的乳白色弧形拖尾，命中翠牙龙侧身的一瞬间迸出绿色血光与碎屑，草叶被"
      "冲击波掀飞。\n"
      "镜头：中景、略低机位的侧后方跟随，蓄力时缓慢推近到猎人背后，斩击瞬间快速拉远并伴随一次短促的冲击变焦。\n"
      "节奏：前两秒蓄力、后三秒爆发斩击，一气呵成，结尾定格在余势中。\n"
      "音效：大剑拖过草地的沉重摩擦声、破空挥砍声、命中的闷响与翠牙龙的嘶吼，无人声。\n"
      "画面中不要出现任何文字、字幕、水印或游戏界面元素。"
    ),
  },
  {
    'id': 'shot2_longsword',
    'name': '太刀开刃斩',
    'refs': ['ls_sheathe'],
    'prompt': (
      "一段游戏战斗过场动画。低多边形（low-poly）3D 风格，棱角分明的几何切面，明亮饱和的绿林与褐色草地色调。"
      "主角是参考图里的猎人：骨白色护甲、轻装皮甲、手中一把细长的弯刃太刀；对手是参考图里的翠牙龙：墨绿色蜥蜴状怪兽，"
      "背上一排白色骨刺。\n"
      "动作：猎人压低重心斜身出刀，太刀划出一道炽烈的赤红色气刃光弧（刀光由内到外从橙色渐变到深红），"
      "刀锋正面切开翠牙龙的躯干，怪兽身体被冲击推得后仰，伤口迸出绿色血光与碎屑，地面被踏出裂纹。\n"
      "镜头：中近景侧拍，随挥刀方向横向平移跟拍，命中瞬间快速推近到切中点，再迅速拉回。\n"
      "节奏：出刀前短暂停顿蓄势，随后一击斩出，红光拖尾在画面中逐渐消散。\n"
      "音效：衣料破风声、清亮的刀刃嗡鸣、命中的撕裂声与怪兽嘶吼，无人声。\n"
      "画面中不要出现任何文字、字幕、水印或游戏界面元素。"
    ),
  },
  {
    'id': 'shot3_dualblade',
    'name': '双刀搓背',
    'refs': ['db_drag', 'db_slash'],
    'prompt': (
      "一段游戏战斗过场动画。低多边形（low-poly）3D 风格，棱角分明的几何切面，明亮饱和的绿林与褐色草地色调。"
      "主角是参考图里的猎人：骨白色护甲，双手各持一把短刃；对手是参考图里的翠牙龙：墨绿色蜥蜴状怪兽，背上一排白色骨刺。\n"
      "动作：猎人贴身贴近翠牙龙身体，双手反握双刀从怪物尾端向头部方向用力拖割，刀刃贴着鳞甲一路划到颈侧，"
      "划出一条连续的赤红火花轨迹，怪兽剧烈挣扎甩尾，猎人侧身躲过尾击后再次拉刀。\n"
      "镜头：贴地近景、沿怪兽身体侧面平行跟拍，火花轨迹从画面一侧划到另一侧，强调拖割的方向感。\n"
      "节奏：起手拖刀、快速两段拖割、中间闪避、收势站定。\n"
      "音效：刀刃刮过鳞甲的尖锐摩擦声、连续火花声、怪兽的怒吼与甩尾的风声，无人声。\n"
      "画面中不要出现任何文字、字幕、水印或游戏界面元素。"
    ),
  },
  {
    'id': 'shot4_standoff',
    'name': '林中对峙',
    'refs': ['wide'],
    'prompt': (
      "一段游戏开场氛围动画。低多边形（low-poly）3D 风格，棱角分明的几何切面，明亮饱和的绿林、褐色草地与远处灰色山峦。"
      "画面：猎人站在林间草地的石径上，骨白色护甲在阳光下反光，身旁是同样大小的翠牙龙——墨绿色蜥蜴状怪兽，"
      "背上一排白色骨刺，正缓缓转身面向猎人、张开满是尖牙的嘴。\n"
      "镜头：从猎人身后缓缓推近到侧后方中景，怪兽逼近时轻微手持晃动。\n"
      "节奏：安静的对峙，怪兽先低吼试探，猎人稳住脚步不后退。\n"
      "音效：林间风声、草叶摩擦声、远处鸟鸣、怪兽的低沉咆哮与脚步踏草声，无人声。\n"
      "画面中不要出现任何文字、字幕、水印或游戏界面元素。"
    ),
  },
]

def call(tool, args):
    p = subprocess.run(['node', r'C:\Users\zhn\AppData\Roaming\npm\node_modules\@taptap\cli\scripts\run.js'] if False else
                       ['mcode-tools'], capture_output=True, text=True, encoding='utf-8', errors='replace')
    return p

def connector_call(tool_name, args):
    payload = json.dumps(args, ensure_ascii=False)
    tmp = os.path.join(TOOLS, '_vargs.json')
    io.open(tmp, 'w', encoding='utf-8').write(payload)
    cmd = ['mcode-tools', 'connector', 'call', tool_name, '--args-file', tmp]
    p = subprocess.run(cmd, shell=True, capture_output=True, text=True, encoding='utf-8', errors='replace')
    raw = (p.stdout or '') + (p.stderr or '')
    i = raw.find('{')
    try:
        return json.loads(raw[i:]) if i >= 0 else {'ok': False, 'raw': raw[:400]}
    except Exception:
        return {'ok': False, 'raw': raw[:400]}

records = {}
if os.path.exists(REC):
    records = json.load(io.open(REC, encoding='utf-8-sig'))

for shot in SHOTS:
    args = {
        'model': MODEL,
        'prompt': shot['prompt'],
        'duration': DURATION,
        'resolution': RESOLUTION,
        'ratio': RATIO,
        'reference_images': [{'url': urls[k], 'mime_type': 'image/jpeg'} for k in shot['refs']],
    }
    print('== 提交', shot['id'], shot['name'])
    res = connector_call('connector__matrix__submit_video_generation', args)
    code = res.get('code', res.get('ok'))
    tid = res.get('task_id') or (res.get('data') or {}).get('task_id')
    print('   返回 code=', code, 'task_id=', tid, 'msg=', str(res.get('message'))[:120])
    if not tid:
        print('   完整返回:', json.dumps(res, ensure_ascii=False)[:600])
        break
    out = os.path.join(r'D:\WebGames\WILDLANDS', 'videos', shot['name'] + '.mp4')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    records[tid] = {
        'shot_id': shot['id'], 'name': shot['name'], 'model': MODEL, 'duration': DURATION,
        'resolution': RESOLUTION, 'ratio': RATIO, 'refs': shot['refs'],
        'output_file': out, 'submitted_at_ms': int(time.time() * 1000),
        'last_query_at_ms': 0, 'poller_task_id': '', 'terminal_status': '',
    }
    io.open(REC, 'w', encoding='utf-8').write(json.dumps(records, ensure_ascii=False, indent=1))
    time.sleep(2)

print('已提交', len(records), '个任务')
