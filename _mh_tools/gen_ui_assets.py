# -*- coding: utf-8 -*-
r"""
UI 素材生产管线：AI 生成 -> 去背 -> 落盘到 src/assets/ui/。

用法:
    python _mh_tools\gen_ui_assets.py --plan "D:\WebGames\WILDLANDS\_mh_tools\ui_asset_plan.json"
    python _mh_tools\gen_ui_assets.py --cutout "raw.png" --out "name.png"   # 只做去背
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import urllib.request

ROOT = r'D:\WebGames\WILDLANDS'
UI_DIR = os.path.join(ROOT, 'mh-wildlands', 'src', 'assets', 'ui')
TMP = os.path.join(ROOT, 'shots', 'ui_assets', 'work')
MCODE = shutil.which('mcode-tools') or shutil.which('mcode-tools.cmd')


def sh(args, timeout=900):
    if args and args[0] == 'mcode-tools':
        args = [MCODE] + list(args[1:])
    r = subprocess.run(args, capture_output=True, text=True, encoding='utf-8',
                       errors='replace', timeout=timeout)
    return r.returncode, r.stdout, r.stderr


def upload(path):
    rc, out, err = sh(['mcode-tools', 'upload_temp_url', path], 300)
    if rc != 0:
        raise RuntimeError('upload_temp_url 失败: ' + (err or out)[-1500:])
    return json.loads(out)['temp_url']


def asset_url(node_id):
    rc, out, err = sh(['mcode-tools', 'get_asset_url', str(node_id)], 300)
    if rc != 0:
        raise RuntimeError('get_asset_url 失败: ' + (err or out)[-1500:])
    return json.loads(out)['download_url']


def download(url, dest):
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    with urllib.request.urlopen(req, timeout=180) as r, open(dest, 'wb') as fh:
        fh.write(r.read())
    return os.path.getsize(dest)


def cutout(src, dest):
    """去背成透明 PNG"""
    url = upload(src)
    argsf = os.path.join(TMP, 'cutout_args.json')
    os.makedirs(TMP, exist_ok=True)
    with open(argsf, 'w', encoding='utf-8') as fh:
        json.dump({'image_url': url}, fh, ensure_ascii=False)
    rc, out, err = sh(['mcode-tools', 'connector', 'call',
                        'connector__matrix__remove_image_background',
                        '--args-file', argsf], 600)
    if rc != 0:
        raise RuntimeError('去背失败: ' + (err or out)[-1500:])
    j = json.loads(out)
    node = j.get('node_id')
    if not node:
        raise RuntimeError('去背未返回 node_id: ' + out[-800:])
    n = download(asset_url(node), dest)
    return node, n


MASTER = os.path.join(ROOT, 'shots', 'ui_assets', 'master')


def postprocess(src_png, name, max_px=512):
    """裁透明边 -> 等比缩放 -> 存 PNG 大图 + WebP 游戏资源"""
    from PIL import Image
    im = Image.open(src_png).convert('RGBA')
    bbox = im.getbbox()
    if bbox:
        im = im.crop(bbox)
    w, h = im.size
    sc = min(1.0, float(max_px) / max(w, h))
    if sc < 1.0:
        im = im.resize((max(1, int(w * sc)), max(1, int(h * sc))), Image.LANCZOS)
    os.makedirs(MASTER, exist_ok=True)
    master = os.path.join(MASTER, name + '.png')
    im.save(master)
    webp = os.path.join(UI_DIR, name + '.webp')
    os.makedirs(UI_DIR, exist_ok=True)
    im.save(webp, 'WEBP', quality=88, method=6)
    return master, webp, os.path.getsize(master), os.path.getsize(webp)


def ensure_aspect(path, max_ratio=3.9, min_side=160):
    """参考图不合规时补白：比例 ≤4:1，且宽高都 ≥128px（生成接口硬性要求）"""
    from PIL import Image
    with Image.open(path) as im:
        w, h = im.size
        need_w, need_h = w, h
        if need_w / need_h > max_ratio:
            need_h = int(need_w / max_ratio) + 1
        elif need_h / need_w > max_ratio:
            need_w = int(need_h / max_ratio) + 1
        need_w = max(need_w, min_side)
        need_h = max(need_h, min_side)
        if need_w == w and need_h == h:
            return path
        im = im.convert('RGB')
    bg = Image.new('RGB', (need_w, need_h), (255, 255, 255))
    bg.paste(im, ((need_w - w) // 2, (need_h - h) // 2))
    out = os.path.splitext(path)[0] + '_pad.png'
    bg.save(out)
    return out


def generate(prompt, ref_path, name, aspect='1:1', area='2K', max_px=512):
    """生成单张素材 -> 去背 -> 压缩落盘（只把 .webp 放进游戏资源目录）"""
    os.makedirs(TMP, exist_ok=True)
    ref_path = ensure_aspect(ref_path)
    req = {'requests': [{
        'prompt': prompt,
        'reference_images': [{'url': upload(ref_path), 'mime_type': 'image/png'}],
        'aspect_ratio': aspect,
        'area': area,
        'output_file': name,
        'output_format': 'png',
    }]}
    argsf = os.path.join(TMP, 'gen_args.json')
    with open(argsf, 'w', encoding='utf-8') as fh:
        json.dump(req, fh, ensure_ascii=False)
    rc, out, err = sh(['mcode-tools', 'connector', 'call',
                        'connector__matrix__generate_image', '--args-file', argsf], 900)
    if rc != 0:
        raise RuntimeError('生成失败: ' + (err or out)[-1500:])
    j = json.loads(out)
    items = j.get('success_items') or []
    if not items:
        raise RuntimeError('生成未成功: ' + out[-800:])
    raw = os.path.join(TMP, 'raw_%s.png' % name)
    download(asset_url(items[0]['node_id']), raw)
    cut = os.path.join(TMP, 'cut_%s.png' % name)
    node, size = cutout(raw, cut)
    return {'raw': raw, 'cut': cut, 'node': node,
            'post': postprocess(cut, name, max_px)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--plan')
    ap.add_argument('--cutout')
    ap.add_argument('--out')
    a = ap.parse_args()

    if a.cutout:
        print(cutout(a.cutout, a.out))
        return

    if not a.plan:
        raise RuntimeError('需要 --plan 或 --cutout')
    with open(a.plan, 'r', encoding='utf-8') as fh:
        plan = json.load(fh)
    os.makedirs(UI_DIR, exist_ok=True)

    only = plan.get('only')
    for item in plan['assets']:
        name = item['name']
        if only and name not in only:
            continue
        ref = item.get('ref')
        if not os.path.isabs(ref):
            ref = os.path.join(ROOT, ref)
        webp = os.path.join(UI_DIR, name + '.webp')
        if os.path.exists(webp) and not item.get('force'):
            print('  %-16s 已存在，跳过' % name)
            continue
        print('  %-16s 生成中...' % name, flush=True)
        try:
            r = generate(item['prompt'], ref, name,
                         item.get('aspect', '1:1'), item.get('area', '2K'),
                         int(item.get('max_px', 512)))
            w, h = Image_size(r['post'][1])
            print('  %-16s 完成  WebP %.1f KB  %dx%d'
                  % (name, r['post'][3] / 1024, w, h))
        except Exception as e:
            print('  %-16s 失败: %s' % (name, e))


def Image_size(p):
    from PIL import Image
    with Image.open(p) as im:
        return im.size


if __name__ == '__main__':
    main()
