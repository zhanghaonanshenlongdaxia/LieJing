# -*- coding: utf-8 -*-
"""把 src/assets/ui 里的指定素材拼成一张预览图（棋盘格衬底看清透明区），并打印尺寸。"""
import os
import sys
from PIL import Image, ImageDraw

UI = r'D:\WebGames\WILDLANDS\mh-wildlands\src\assets\ui'
OUT = r'D:\WebGames\WILDLANDS\shots\ui_assets\menu_assets_preview.jpg'
FONT = r'C:\Windows\Fonts\msyhbd.ttc'


def main():
    names = sys.argv[1:] or sorted(
        f[:-5] for f in os.listdir(UI)
        if f.endswith('.webp') and f[:-5] not in {
            'joy_base', 'joy_knob', 'btn_base_large', 'btn_base_small', 'slot_octagon',
            'nameplate', 'plate_leather', 'plate_parchment', 'hp_frame', 'minimap_frame',
            'banner_scroll', 'ico_potion_s', 'ico_potion_l', 'ico_meal', 'ico_stone',
            'ico_trap', 'ico_tranq'}
    )
    if not names:
        print('没有素材')
        return
    cw, ch, cols = 430, 300, 4
    rows = (len(names) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * cw, rows * (ch + 30)), (26, 21, 16))
    d = ImageDraw.Draw(sheet)
    try:
        f = ImageFont = None
        from PIL import ImageFont as IF
        f = IF.truetype(FONT, 15)
    except Exception:
        f = None
    for i, n in enumerate(names):
        p = os.path.join(UI, n + '.webp')
        if not os.path.exists(p):
            continue
        im = Image.open(p).convert('RGBA')
        t = im.copy()
        t.thumbnail((cw - 16, ch - 16))
        x = (i % cols) * cw + (cw - t.width) // 2
        y = (i // cols) * (ch + 30) + 30 + (ch - t.height) // 2
        for by in range(0, t.height, 12):
            for bx in range(0, t.width, 12):
                c = (48, 42, 36) if ((bx // 12 + by // 12) % 2 == 0) else (38, 33, 28)
                d.rectangle([x + bx, y + by, x + min(bx + 12, t.width), y + min(by + 12, t.height)], fill=c)
        sheet.paste(t, (x, y), t)
        label = '%s  %dx%d  %.1fKB' % (n, im.width, im.height, os.path.getsize(p) / 1024)
        d.text(((i % cols) * cw + 8, (i // cols) * (ch + 30) + 6), label,
               fill=(255, 200, 120), font=f)
    sheet.save(OUT, quality=92)
    print('->', OUT, sheet.size)


if __name__ == '__main__':
    main()
