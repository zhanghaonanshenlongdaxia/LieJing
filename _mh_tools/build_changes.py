# 组装 save-changes 载荷：expected 取自模块当前值，value 用刚上传的素材句柄
import json, io, os, sys

TOOLS = r'D:\WebGames\WILDLANDS\_mh_tools'

def load(p):
    return json.load(io.open(p, encoding='utf-8-sig'))

def fields_of(mod_file):
    d = load(os.path.join(TOOLS, mod_file)).get('data', {}).get('result', {})
    return d.get('fields') or {}

basic = fields_of('_mod_basic.json')
assets = fields_of('_mod_assets.json')
promo = fields_of('_mod_promo.json')
win = fields_of('_mod_windows-exclusive.json')

handles = load(os.path.join(TOOLS, '_asset_handles.json'))

def expected(src, fid):
    f = src.get(fid)
    return None if f is None else f.get('current_value')

def img(key):
    h = handles[key]
    return {'url': h['url'], 'info': h['info']}

shots = [img('shot%02d' % i) for i in range(1, 11)]

changes = [
    # 基础信息：改名 + 换图标
    {'field_id': 'title', 'expected': expected(basic, 'title'), 'value': '猎境 WILDLANDS'},
    {'field_id': 'icon',  'expected': expected(basic, 'icon'),  'value': img('icon')},
    # 素材：宣传图 / 方图 / 截图 / 视频
    {'field_id': 'banner_4',           'expected': expected(assets, 'banner_4'),           'value': img('banner_4')},
    {'field_id': 'square_promo_image', 'expected': expected(assets, 'square_promo_image'), 'value': img('square')},
    {'field_id': 'screenshots',        'expected': expected(assets, 'screenshots'),        'value': shots, 'op': 'replace'},
    {'field_id': 'trailer',            'expected': expected(assets, 'trailer'),            'value': handles['trailer']['videoId']},
    {'field_id': 'gameplay_demo_video','expected': expected(assets, 'gameplay_demo_video'),'value': handles['gameplay']['videoId']},
    # 首页推荐素材类型
    {'field_id': 'promotion_material_type', 'expected': expected(promo, 'promotion_material_type'), 'value': 'BANNER_4'},
]
# 竖版封面（windows-exclusive 必填）：含 Logo
if 'cover_vertical' in handles:
    changes.append({'field_id': 'cover_vertical', 'expected': expected(win, 'cover_vertical'), 'value': img('cover_vertical')})
if 'cover' in handles:  # 横版封面是可选字段
    changes.append({'field_id': 'cover', 'expected': expected(win, 'cover'), 'value': img('cover')})
if 'logoless_vertical_banner' in handles:
    changes.append({'field_id': 'logoless_vertical_banner', 'expected': expected(win, 'logoless_vertical_banner'), 'value': img('logoless_vertical_banner')})

out = {'changes': changes}
path = os.path.join(TOOLS, 'changes.json')
io.open(path, 'w', encoding='utf-8').write(json.dumps(out, ensure_ascii=False, indent=1))
print('字段数 =', len(changes))
for c in changes:
    v = c['value']
    desc = (v.get('url') if isinstance(v, dict) else v)
    if isinstance(desc, str) and len(desc) > 70:
        desc = desc[:70] + '...'
    print('  %-26s expected=%-28s value=%s' % (c['field_id'], json.dumps(c.get('expected'), ensure_ascii=False)[:28], desc))
print('写入', path)
