# -*- coding: utf-8 -*-
"""UI 素材对照表：左边是 AI 效果图里的元素，右边是管线单独生成出来的透明素材。"""
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = r'D:\WebGames\WILDLANDS'
REF = os.path.join(ROOT, 'shots', 'ui_assets', 'ref')
UI = os.path.join(ROOT, 'mh-wildlands', 'src', 'assets', 'ui')
MOCK = os.path.join(ROOT, 'shots', 'ui_mock', 'ui_mock_mobile_hud.jpg')
OUT = os.path.join(ROOT, 'shots', 'ui_assets', 'ui_assets_compare.jpg')

FONT = r'C:\Windows\Fonts\msyhbd.ttc'
CELL_W, CELL_H = 420, 250
PAD = 16
LABEL_H = 34

# (素材名, 中文名, 参考图)
ITEMS = [
    ('status_plate',   '状态铭牌',  'ref_status_plate.png'),
    ('nameplate',      '怪物名牌',  'ref_nameplate.png'),
    ('btn_base_large', '攻击键底',  'ref_btn_attack.png'),
    ('btn_base_small', '功能键底',  'ref_btn_small.png'),
    ('slot_octagon',   '道具槽底',  'ref_slot_1.png'),
    ('joy_base',       '摇杆底盘',  'ref_joystick.png'),
    ('joy_knob',       '摇杆头',    None),
]


def fit(im, w, h):
    t = im.copy()
    t.thumbnail((w, h), Image.LANCZOS)
    return t


def main():
    mock = Image.open(MOCK).convert('RGB')
    sc = mock.width / 2000.0

    # 摇杆头的参考图：直接从效果图里裁
    knob_ref = mock.crop((int(212 * sc), int(582 * sc), int(328 * sc), int(698 * sc)))
    knob_ref.save(os.path.join(REF, 'ref_joy_knob.png'))

    cols = 2
    rows = (len(ITEMS) + cols - 1) // cols
    head = 64
    W = cols * (CELL_W * 2 + PAD * 3)
    H = head + rows * (CELL_H + LABEL_H + PAD) + PAD
    sheet = Image.new('RGB', (W, H), (22, 18, 14))
    d = ImageDraw.Draw(sheet)
    f_big = ImageFont.truetype(FONT, 26)
    f_small = ImageFont.truetype(FONT, 17)

    d.text((PAD, 18), '效果图元素', font=f_big, fill=(240, 196, 118))
    d.text((PAD + CELL_W + PAD * 2 + 40, 18), '→', font=f_big, fill=(170, 152, 124))
    d.text((PAD + CELL_W + PAD * 2 + 80, 18), '管线单独生成的透明素材', font=f_big, fill=(240, 196, 118))

    for i, (name, cn, ref_file) in enumerate(ITEMS):
        cx = (i % cols) * (CELL_W * 2 + PAD * 3) + PAD
        cy = head + (i // cols) * (CELL_H + LABEL_H + PAD)

        # 左：效果图元素
        if ref_file:
            ref = Image.open(os.path.join(REF, ref_file)).convert('RGB')
        else:
            ref = knob_ref
        box = Image.new('RGB', (CELL_W, CELL_H), (36, 30, 24))
        box.paste(fit(ref, CELL_W - 12, CELL_H - 12), (6, 6))
        sheet.paste(box, (cx, cy))

        # 右：生成的素材（深色底，凸显透明边缘）
        box2 = Image.new('RGB', (CELL_W, CELL_H), (36, 30, 24))
        asset = Image.open(os.path.join(UI, name + '.webp')).convert('RGBA')
        t = fit(asset, CELL_W - 12, CELL_H - 12)
        box2.paste(t, ((CELL_W - t.width) // 2, (CELL_H - t.height) // 2), t)
        sheet.paste(box2, (cx + CELL_W + PAD, cy))

        kb = os.path.getsize(os.path.join(UI, name + '.webp')) / 1024.0
        d.text((cx, cy + CELL_H + 6), '%s  %s' % (cn, name), font=f_small, fill=(237, 227, 208))
        d.text((cx + CELL_W + PAD, cy + CELL_H + 6),
               'WebP %.1f KB  %dx%d' % (kb, asset.width, asset.height),
               font=f_small, fill=(170, 152, 124))

    sheet.save(OUT, quality=93)
    print('对照表 ->', OUT)
    print('尺寸', sheet.size)


if __name__ == '__main__':
    main()
