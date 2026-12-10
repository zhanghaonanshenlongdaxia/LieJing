# -*- coding: utf-8 -*-
"""
实机演示视频的图形素材（角标 / 尾卡 / 封面）。

用 PIL 渲染中文，避免 ffmpeg drawtext 在 Windows 下的命令行编码问题。
视觉沿用游戏内「猎人装备」主题：深色皮革 + 做旧黄铜 + 羊皮纸。
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

FONT_BOLD = r'C:\Windows\Fonts\msyhbd.ttc'
FONT_REG = r'C:\Windows\Fonts\msyh.ttc'

AMBER = (224, 169, 59)
AMBER_HI = (240, 196, 118)
BONE = (237, 227, 208)
LEATHER = (23, 18, 13)
BRASS_DK = (107, 82, 39)
MUTED = (170, 152, 124)


def font(size, bold=True):
    return ImageFont.truetype(FONT_BOLD if bold else FONT_REG, size)


def _vgrad(w, h, top, bottom):
    """竖向渐变底"""
    arr = np.zeros((h, w, 3), np.float32)
    t = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
    for i in range(3):
        arr[:, :, i] = top[i] * (1 - t) + bottom[i] * t
    return Image.fromarray(arr.astype(np.uint8), 'RGB')


def _radial_glow(w, h, cx, cy, radius, color, strength):
    """中心柔光"""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.sqrt((xx - cx) ** 2 + (yy - cy) ** 2) / max(radius, 1)
    a = np.clip(1.0 - d, 0.0, 1.0) ** 2.2 * strength
    rgba = np.zeros((h, w, 4), np.float32)
    for i in range(3):
        rgba[:, :, i] = color[i]
    rgba[:, :, 3] = a * 255
    return Image.fromarray(rgba.astype(np.uint8), 'RGBA')


def _corner_brackets(draw, w, h, color, arm=40, inset=20, width=2):
    """四角切角装饰（每角两条直角短线）"""
    for (cx, cy, sx, sy) in ((inset, inset, 1, 1), (w - inset, inset, -1, 1),
                             (inset, h - inset, 1, -1), (w - inset, h - inset, -1, -1)):
        draw.line([(cx, cy), (cx + sx * arm, cy)], fill=color, width=width)
        draw.line([(cx, cy), (cx, cy + sy * arm)], fill=color, width=width)


def make_label(text, out_path, sub=None, pad_x=22, pad_y=11, fs=26, sub_fs=17):
    """左下角武器角标：皮革底 + 黄铜边 + 琥珀竖条"""
    f = font(fs)
    f2 = font(sub_fs) if sub else None
    tmp = Image.new('RGBA', (10, 10))
    d0 = ImageDraw.Draw(tmp)
    tb = d0.textbbox((0, 0), text, font=f)
    tw, th = tb[2] - tb[0], tb[3] - tb[1]
    sw = 0
    sh = 0
    if sub:
        sb = d0.textbbox((0, 0), sub, font=f2)
        sw, sh = sb[2] - sb[0], sb[3] - sb[1]

    accent = 5
    body_w = pad_x * 2 + accent + 12 + max(tw, sw)
    body_h = pad_y * 2 + th + (sh + 8 if sub else 0)
    img = Image.new('RGBA', (body_w, body_h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([0, 0, body_w - 1, body_h - 1], radius=7,
                        fill=LEATHER + (222,), outline=BRASS_DK + (215,), width=1)
    d.rectangle([1, 1, accent, body_h - 2], fill=AMBER + (235,))

    x = accent + 12 + pad_x
    d.text((x, pad_y - tb[1]), text, font=f, fill=BONE + (255,))
    if sub:
        d.text((x, pad_y + th + 8 - sb[1]), sub, font=f2, fill=AMBER + (230,))

    img.save(out_path)
    return out_path


def make_end_card(out_path, w=1280, h=720,
                  title='猎境 WILDLANDS', sub='实 机 演 示',
                  foot='TapTap 搜索 · 猎境 WILDLANDS'):
    """尾卡：暗皮革底 + 中心琥珀柔光 + 黄铜细线 + 切角"""
    bg = _vgrad(w, h, (38, 28, 19), (12, 9, 7)).convert('RGBA')
    bg.alpha_composite(_radial_glow(w, h, w / 2, h * 0.44, w * 0.52, AMBER, 0.22))
    bg.alpha_composite(_radial_glow(w, h, w / 2, h * 0.44, w * 0.24, AMBER_HI, 0.16))
    d = ImageDraw.Draw(bg)

    # 黄铜细线
    ly = int(h * 0.615)
    for yy in (ly, ly + 30):
        d.line([(w * 0.30, yy), (w * 0.70, yy)], fill=BRASS_DK + (190,), width=1)
    d.ellipse([w / 2 - 4, ly + 30 - 4, w / 2 + 4, ly + 30 + 4], fill=AMBER + (230,))

    _corner_brackets(d, w, h, BRASS_DK + (170,))

    f1 = font(78)
    f2 = font(30)
    f3 = font(23)
    tb = d.textbbox((0, 0), title, font=f1)
    d.text(((w - (tb[2] - tb[0])) / 2, h * 0.30 - tb[1] * 0.5), title, font=f1, fill=BONE + (255,))
    sb = d.textbbox((0, 0), sub, font=f2)
    d.text(((w - (sb[2] - sb[0])) / 2, ly - 76 - sb[1]), sub, font=f2, fill=AMBER + (245,))
    fb = d.textbbox((0, 0), foot, font=f3)
    d.text(((w - (fb[2] - fb[0])) / 2, h - 96), foot, font=f3, fill=MUTED + (230,))

    bg.convert('RGB').save(out_path, quality=95)
    return out_path


def make_cover(frame_png, out_path, w=1256, h=706,
               title='猎境 WILDLANDS', sub='狩猎动作 · 实机演示'):
    """视频封面：取一帧实机画面 + 左下标题牌（同时盖住画面里的角标）"""
    src = Image.open(frame_png).convert('RGB')
    sw, sh = src.size
    sc = max(w / sw, h / sh)
    src = src.resize((int(sw * sc) + 1, int(sh * sc) + 1), Image.LANCZOS)
    left = (src.width - w) // 2
    top = (src.height - h) // 2
    img = src.crop((left, top, left + w, top + h)).convert('RGBA')

    # 顶部压暗 + 底部渐变
    arr = np.asarray(img).astype(np.float32)
    yy = np.arange(h, dtype=np.float32)[:, None]
    top_dark = np.clip(1.0 - yy / (h * 0.30), 0, 1) * 0.42
    bot = np.clip((yy - h * 0.58) / (h * 0.42), 0, 1) ** 1.5 * 0.72
    arr[:, :, :3] *= (1.0 - top_dark - bot)[:, :, None]
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), 'RGBA')

    d = ImageDraw.Draw(img)
    d.rectangle([0, h - 6, w, h], fill=AMBER + (235,))

    # 左下标题牌（覆盖画面里的武器角标）
    f1 = font(56)
    f2 = font(22)
    tw = d.textbbox((0, 0), title, font=f1)[2]
    sw2 = d.textbbox((0, 0), sub, font=f2)[2]
    pw = max(tw, sw2) + 96
    ph = 124
    px, py = 34, h - ph - 30
    plaque = Image.new('RGBA', (pw, ph), (0, 0, 0, 0))
    pd = ImageDraw.Draw(plaque)
    pd.rounded_rectangle([0, 0, pw - 1, ph - 1], radius=10,
                         fill=LEATHER + (255,), outline=BRASS_DK + (235,), width=2)
    pd.rectangle([2, 2, 10, ph - 3], fill=AMBER + (245,))
    img.alpha_composite(plaque, (px, py))
    d = ImageDraw.Draw(img)
    d.text((px + 30, py + 24), title, font=f1, fill=BONE + (255,))
    d.text((px + 34, py + 84), sub, font=f2, fill=AMBER + (240,))

    img.convert('RGB').save(out_path, quality=93)
    return out_path


if __name__ == '__main__':
    import sys
    out = sys.argv[1] if len(sys.argv) > 1 else r'D:\WebGames\WILDLANDS\videos\_edit_work'
    os.makedirs(out, exist_ok=True)
    make_label('大剑 · 举剑蓄力', os.path.join(out, 'lab_test.png'), sub='重蓄力后一击斩出')
    make_end_card(os.path.join(out, 'endcard.png'))
    print('ok')
