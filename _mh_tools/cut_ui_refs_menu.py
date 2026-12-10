# -*- coding: utf-8 -*-
"""从两张菜单效果图里切出菜单元素参考图。"""
import os
from PIL import Image, ImageDraw

ROOT = r'D:\WebGames\WILDLANDS'
REF = os.path.join(ROOT, 'shots', 'ui_assets', 'ref')
MB = os.path.join(ROOT, 'shots', 'ui_mock', 'ui_mock_mobile_menu.jpg')   # 3040x1376, 显示 2000x905
PC = os.path.join(ROOT, 'shots', 'ui_mock', 'ui_mock_pc_menu.jpg')       # 2720x1536, 显示 2000x1129

# (名称, 来源, 显示坐标 x0,y0,x1,y1)
ELEMENTS = [
    ('panel_corner',  MB, 805,    8, 1105, 200),   # 面板左上角：黄铜包角 + 缝线 + 铜钉
    ('title_plaque',  MB, 868,   62, 1300, 208),   # 标题铭牌
    ('tab_plain',     MB, 858,  232, 1052, 342),   # 普通页签
    ('tab_active',    MB, 1058, 232, 1252, 342),   # 激活页签
    ('desc_bar',      MB, 848,  372, 1962, 452),   # 武器描述条
    ('card',          MB, 848,  468, 1962, 692),   # 装备卡
    ('btn_amber',     MB, 1622, 522, 1748, 652),   # 琥珀按钮（预览）
    ('btn_brass',     MB, 1760, 522, 1888, 652),   # 铜框按钮（装备中）
    ('portrait',      PC, 1300, 325, 1680, 805),   # 装备预览框
    ('chip',          PC, 718,  466,  838, 498),   # 素材芯片
]


def main():
    os.makedirs(REF, exist_ok=True)
    imgs = {MB: Image.open(MB).convert('RGB'), PC: Image.open(PC).convert('RGB')}
    thumbs = []
    for name, src, x0, y0, x1, y1 in ELEMENTS:
        im = imgs[src]
        sc = im.width / 2000.0
        c = im.crop((int(x0 * sc), int(y0 * sc), int(x1 * sc), int(y1 * sc)))
        # 生成接口要求：宽高都 >=128px，比例 <=4:1
        w, h = c.size
        nw, nh = max(w, 160), max(h, 160)
        if nw / nh > 3.9:
            nh = int(nw / 3.9) + 1
        elif nh / nw > 3.9:
            nw = int(nh / 3.9) + 1
        if (nw, nh) != (w, h):
            bg = Image.new('RGB', (nw, nh), (255, 255, 255))
            bg.paste(c, ((nw - w) // 2, (nh - h) // 2))
            c = bg
        p = os.path.join(REF, 'ref_menu_%s.png' % name)
        c.save(p)
        print('%-14s %4dx%-4d (%.2f:1)' % (name, c.width, c.height, c.width / c.height))
        thumbs.append((name, c))

    cols = 5
    rows = (len(thumbs) + cols - 1) // cols
    cw, ch = 380, 300
    sheet = Image.new('RGB', (cols * cw, rows * ch), (24, 24, 28))
    d = ImageDraw.Draw(sheet)
    for i, (name, t) in enumerate(thumbs):
        t = t.copy()
        t.thumbnail((360, 268))
        x = (i % cols) * cw + (cw - t.width) // 2
        y = (i // cols) * ch + 28
        sheet.paste(t, (x, y))
        d.text(((i % cols) * cw + 8, (i // cols) * ch + 8), name, fill=(255, 200, 120))
    sheet.save(os.path.join(REF, '_ref_sheet_menu.jpg'), quality=92)
    print('sheet ->', os.path.join(REF, '_ref_sheet_menu.jpg'))


if __name__ == '__main__':
    main()
