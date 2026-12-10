# -*- coding: utf-8 -*-
"""从 PC 效果图里切出道具图标 + 其他底板参考图。"""
import os
from PIL import Image, ImageDraw

ROOT = r'D:\WebGames\WILDLANDS'
REF = os.path.join(ROOT, 'shots', 'ui_assets', 'ref')
MOCK = os.path.join(ROOT, 'shots', 'ui_mock', 'ui_mock_pc_hud.jpg')

# 显示坐标（2000x1129），原图 2720x1536，倍率 1.36
ITEMS = [
    ('ico_potion_s', 602, 1012, 62),
    ('ico_potion_l', 745, 1012, 62),
    ('ico_meal',     888, 1012, 62),
    ('ico_stone',    1030, 1012, 62),
    ('ico_trap',     1173, 1012, 62),
    ('ico_tranq',    1315, 1012, 62),
]

# 其他底板参考（显示坐标 x0,y0,x1,y1）
PLATES = [
    ('plate_leather',   10, 740, 395, 1110),   # 左下皮革状态板
    ('plate_parchment', 10, 12, 355, 265),     # 左上羊皮纸信息板
    ('hp_frame',        625, 100, 1370, 185),  # 顶部名牌+血条
    ('minimap_frame',   1675, 12, 1990, 345),  # 右上罗盘框
    ('banner',          0, 0, 0, 0),           # 占位（横幅用手机效果图）
    ('gauge_slot',      45, 785, 385, 850),    # 单条生命条
]


def main():
    os.makedirs(REF, exist_ok=True)
    im = Image.open(MOCK).convert('RGB')
    sc = im.width / 2000.0
    print('原图 %dx%d 倍率 %.3f' % (im.width, im.height, sc))

    thumbs = []
    for name, cx, cy, r in ITEMS:
        box = (int((cx - r) * sc), int((cy - r) * sc), int((cx + r) * sc), int((cy + r) * sc))
        c = im.crop(box)
        p = os.path.join(REF, 'ref_%s.png' % name)
        c.save(p)
        print('%-16s %4dx%-4d' % (name, c.width, c.height))
        thumbs.append((name, c))

    for name, x0, y0, x1, y1 in PLATES:
        if x1 <= x0:
            continue
        box = (int(x0 * sc), int(y0 * sc), int(x1 * sc), int(y1 * sc))
        c = im.crop(box)
        # 比例超 4:1 的补白
        w, h = c.size
        if w / h > 3.9:
            need = int(w / 3.9) + 1
            bg = Image.new('RGB', (w, need), (255, 255, 255))
            bg.paste(c, (0, (need - h) // 2))
            c = bg
        elif h / w > 3.9:
            need = int(h / 3.9) + 1
            bg = Image.new('RGB', (need, h), (255, 255, 255))
            bg.paste(c, ((need - w) // 2, 0))
            c = bg
        c.save(os.path.join(REF, 'ref_%s.png' % name))
        print('%-16s %4dx%-4d (%.2f:1)' % (name, c.width, c.height, c.width / c.height))
        thumbs.append((name, c))

    cols = 4
    rows = (len(thumbs) + cols - 1) // cols
    cw, ch = 330, 330
    sheet = Image.new('RGB', (cols * cw, rows * ch), (24, 24, 28))
    d = ImageDraw.Draw(sheet)
    for i, (name, t) in enumerate(thumbs):
        t = t.copy()
        t.thumbnail((310, 290))
        x = (i % cols) * cw + (cw - t.width) // 2
        y = (i // cols) * ch + 30
        sheet.paste(t, (x, y))
        d.text(((i % cols) * cw + 8, (i // cols) * ch + 8), name, fill=(255, 200, 120))
    sheet.save(os.path.join(REF, '_ref_sheet_pc.jpg'), quality=92)
    print('sheet ->', os.path.join(REF, '_ref_sheet_pc.jpg'))


if __name__ == '__main__':
    main()
