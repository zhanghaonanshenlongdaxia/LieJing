# 回读全部素材句柄（相同幂等键 = 回放首次结果），并直接生成 save-changes 载荷
import json, io, os, subprocess, sys

TOOLS = r'D:\WebGames\WILDLANDS\_mh_tools'
DEV, APP = '58792', '1144069'

IMGS = [
    ('icon',           r'taptap_assets\icon_512.png',                  'image-icon-1'),
    ('banner_4',       r'taptap_assets\promo_1920x1080.jpg',            'image-banner-4-1'),
    ('square',         r'taptap_assets\square_promo_1440.jpg',          'image-square-promo-1'),
    ('cover_vertical', r'taptap_assets\cover_vertical_1200x1800.jpg',    'image-cover-vertical-1'),
    ('logoless_vertical_banner', r'taptap_assets\logoless_vertical_1080x1620.jpg', 'image-logoless-vertical-1'),
    ('shot01', r'taptap_assets\screenshots\01_title.png',         'image-shot-01'),
    ('shot02', r'taptap_assets\screenshots\02_board.png',         'image-shot-02'),
    ('shot03', r'taptap_assets\screenshots\03_smithy.png',        'image-shot-03'),
    ('shot04', r'taptap_assets\screenshots\04_vault.png',         'image-shot-04'),
    ('shot05', r'taptap_assets\screenshots\05_hunt.png',          'image-shot-05'),
    ('shot06', r'taptap_assets\screenshots\06_lockon.png',        'image-shot-06'),
    ('shot07', r'taptap_assets\screenshots\07_attack.png',        'image-shot-07'),
    ('shot08', r'taptap_assets\screenshots\08_hit.png',           'image-shot-08'),
    ('shot09', r'taptap_assets\screenshots\09_settings.png',      'image-shot-09'),
    ('shot10', r'taptap_assets\screenshots\10_mobile_touch.png', 'image-shot-10'),
]
VIDS = [
    ('trailer',  r'taptap_assets\trailer_720p.mp4',  'trailer'),
    ('gameplay', r'taptap_assets\gameplay_720p.mp4', 'gameplay_demo_video'),
]

CLI = ['node', r'C:\Users\zhn\AppData\Roaming\npm\node_modules\@taptap\cli\scripts\run.js']

def run(args):
    p = subprocess.run(CLI + args, capture_output=True, text=True, encoding='utf-8', errors='replace')
    raw = (p.stdout or '') + (p.stderr or '')
    try:
        return json.loads(raw)
    except Exception:
        return {'ok': False, 'raw': raw[:400]}

handles = {}
for key, f, idk in IMGS:
    d = run(['upload', f, '--app-id', APP, '--dev-id', DEV, '--idempotency-key', idk, '--yes'])
    if d.get('ok'):
        handles[key] = {'url': d['data']['url'], 'info': d['data']['info'], 'assetId': d['data'].get('assetId')}
        print('[OK ] image', key, d['data']['url'])
    else:
        print('[ERR] image', key, json.dumps(d.get('error', {}), ensure_ascii=False)[:200])

for key, f, scene in VIDS:
    d = run(['upload-video', f, '--scene', scene, '--app-id', APP, '--dev-id', DEV, '--yes'])
    if d.get('ok'):
        r = d.get('data', {}).get('result') or d.get('data', {})
        handles[key] = {'videoId': r.get('videoId')}
        print('[OK ] video', key, r.get('videoId'))
    else:
        print('[ERR] video', key, json.dumps(d.get('error', {}), ensure_ascii=False)[:200])

io.open(os.path.join(TOOLS, '_asset_handles.json'), 'w', encoding='utf-8').write(
    json.dumps(handles, ensure_ascii=False, indent=1))
print('句柄数 =', len(handles), sorted(handles.keys()))
