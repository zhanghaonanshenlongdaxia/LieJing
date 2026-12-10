# -*- coding: utf-8 -*-
r"""
把 taptap_assets/screenshots/*.png 上传到素材库，并生成 screenshots 字段的变更 JSON。

用法:
    python _mh_tools\uupload_screenshots.py            # 只上传 + 生成 changes 文件
    python _mh_tools\uupload_screenshots.py --apply    # 追加执行 save-changes（先 dry-run 再 --yes）
"""
import io
import json
import os
import shutil
import subprocess
import sys

ROOT = r'D:\WebGames\WILDLANDS'
SHOTS = os.path.join(ROOT, 'taptap_assets', 'screenshots')
TOOLS = os.path.join(ROOT, '_mh_tools')
DEV, APP = 58792, 1144069
KEY_PREFIX = 'wl-shot-v3-'   # 换一批就换前缀：同一幂等键重放会返回首次结果，不会更新图片
TAP = shutil.which('taptap-cli') or shutil.which('taptap-cli.cmd')

ORDER = [
    '01_title.png', '02_board.png', '03_smithy.png', '04_vault.png', '05_hunt.png',
    '06_lockon.png', '07_attack.png', '08_hit.png', '09_settings.png', '10_mobile_touch.png',
]


def cli(args, timeout=600):
    r = subprocess.run([TAP] + args, capture_output=True, text=True,
                       encoding='utf-8', errors='replace', timeout=timeout, cwd=ROOT)
    raw = (r.stdout or '') + (r.stderr or '')
    i = raw.find('{')
    if i < 0:
        raise RuntimeError('没有 JSON 输出: ' + raw[:500])
    return json.loads(raw[i:])


def write_json(path, obj):
    io.open(path, 'w', encoding='utf-8', newline='').write(
        json.dumps(obj, ensure_ascii=False, separators=(',', ':')))


def main():
    values = []
    for i, name in enumerate(ORDER, 1):
        p = os.path.join(SHOTS, name)
        if not os.path.exists(p):
            raise SystemExit('缺文件: ' + p)
        key = '%s%02d' % (KEY_PREFIX, i)
        r = cli(['upload', 'taptap_assets\\screenshots\\' + name,
                 '--app-id', str(APP), '--dev-id', str(DEV),
                 '--idempotency-key', key, '--yes'])
        if not r.get('ok'):
            raise SystemExit('上传失败 %s: %s' % (name, json.dumps(r, ensure_ascii=False)[:400]))
        d = r['data']
        values.append({'url': d['url'], 'info': d['info']})
        print('  [OK ] %-22s %dx%d %.2f MB' % (
            name, d['width'], d['height'], d['info']['size'] / 1048576))

    # 读当前值做 read-before-write
    q = os.path.join(TOOLS, 'q_mod.json')
    write_json(q, {'module_id': 'assets-upload'})
    mod = cli(['app', 'get-module', '--dev-id', str(DEV), '--app-id', str(APP),
               '--data', '@_mh_tools/q_mod.json'])
    cur = mod['data']['result']['fields']['screenshots']['current_value']

    changes = {
        'app_id': APP,
        'developer_id': DEV,
        'changes': [{
            'field_id': 'screenshots',
            'op': 'replace',
            'expected': cur,
            'value': values,
        }],
    }
    out = os.path.join(TOOLS, 'chg_screenshots.json')
    write_json(out, changes)
    print('\n变更文件 ->', out)
    print('当前 %d 张 -> 新 %d 张' % (len(cur), len(values)))

    if '--apply' in sys.argv:
        key = 'wl-screenshots-v3'
        d = cli(['app', 'save-changes', '--dev-id', str(DEV), '--app-id', str(APP),
                 '--data', '@_mh_tools/chg_screenshots.json',
                 '--idempotency-key', key + '-dry', '--dry-run'])
        print('dry-run ok =', d.get('ok'))
        r = cli(['app', 'save-changes', '--dev-id', str(DEV), '--app-id', str(APP),
                 '--data', '@_mh_tools/chg_screenshots.json',
                 '--idempotency-key', key, '--yes'])
        print('save-changes ->', json.dumps(r.get('result', r), ensure_ascii=False)[:600])


if __name__ == '__main__':
    main()
