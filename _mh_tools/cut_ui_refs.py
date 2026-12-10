# -*- coding: utf-8 -*-
"""从 AI 效果图里切出各个 HUD 元素区域，作为单独生成素材时的风格参考图。"""
import os
import sys
from PIL import Image, ImageDraw

SRC = r'D:\WebGames\WILDLANDS\shots\ui_mock\ui_mock_mobile_hud.jpg'
OUT = r'D:\WebGames\WILDLANDS\shots\ui_assets\ref'

# (名称, 显示坐标系 x0,y0,x1,y1) —— 显示图 2000x905，原图 3040x1376，倍率 1.52
ELEMENTS = [
    ('status_plate',  8,    5,  360,  145),
    ('nameplate',     795,  5,  1185, 82),
    ('hp_frame',      570,  78, 1430, 148),
    ('banner',        685,  205, 1315, 315),
    ('minimap',       1715, 90, 1980, 380),
    ('settings',      1820, 10, 1980, 100),
    ('joystick',      95,   500, 475, 905),
    ('btn_small',     1505, 420, 1645, 545),
    ('btn_attack',    1605, 590, 1885, 845),
    ('slot_row',      895,  755, 1610, 900),
]


def main():
    os.makedirs(OUT, exist_ok=True)
    im = Image.open(SRC).convert('RGB')
    sw, sh = im.size
    sc = sw / 2000.0
    print('原图 %dx%d  倍率 %.3f' % (sw, sh, sc))

    thumbs = []
    for name, x0, y0, x1, y1 in ELEMENTS:
        box = (int(x0 * sc), int(y0 * sc), int(x1 * sc), min(int(y1 * sc), sh))
        c = im.crop(box)
        p = os.path.join(OUT, 'ref_%s.png' % name)
        c.save(p)
        print('%-14s %4dx%-4d -> %s' % (name, c.width, c.height, os.path.basename(p)))
        t = c.copy()
        t.thumbnail((300, 300))
        thumbs.append((name, t))

    # 拼一张校对图
    cols = 5
    rows = (len(thumbs) + cols - 1) // cols
    cw, ch = 320, 330
    sheet = Image.new('RGB', (cols * cw, rows * ch), (24, 24, 28))
    d = ImageDraw.Draw(sheet)
    for i, (name, t) in enumerate(thumbs):
        x = (i % cols) * cw + (cw - t.width) // 2
        y = (i // cols) * ch + 24
        sheet.paste(t, (x, y))
        d.text(((i % cols) * cw + 8, (i // cols) * ch + 6), name, fill=(255, 200, 120))
    sheet.save(os.path.join(OUT, '_ref_sheet.jpg'), quality=92)
    print('sheet ->', os.path.join(OUT, '_ref_sheet.jpg'))


if __name__ == '__main__':
    main()
