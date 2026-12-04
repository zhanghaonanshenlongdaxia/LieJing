# -*- coding: utf-8 -*-
"""材质贴图后处理（路线图阶段 3.2）：H:\\ComfyUI_out_tex\\*.png → src/assets/tex/*.webp

每种材质产出三个文件：
    <name>_a.webp  偏差图（不是反照率！）
    <name>_n.webp  切线空间法线（由亮度梯度推导）
    <name>_o.webp  ORM：R=环境光遮蔽 G=粗糙度倍率 B=金属度

★ 为什么存"偏差图"而不是反照率：
    着色器里算  base * tex * 2  （tex 均值钉在 0.5）
  颜色（调色板）仍然由代码/顶点色决定，AI 只提供材质内部的明暗与色相起伏。
  好处：贴图不会和现有纯色风格打架，AI 图偏色也不会带偏整体色调。
  8 位存不下 >1 的值，所以把 0..2 的倍率折半存（参考 D:\\GodotGame\\全面战争中古世纪\\
  tools\\gen_ground_textures.py 的同一思路）。

★ 可平铺：AI 图不保证四边无缝，这里做两步
  1) 接缝低频校正：把左右/上下两条边的差值（沿边低通后）线性摊到整张图上，
     让跨接缝处的亮度/色相连续
  2) 去掉大尺度明暗（周期性高斯低通做除法）：大块明暗在平铺时最显眼（每格一个斑）

用法：python post_tex.py [名字 ...]
"""
import os
import sys

import numpy as np
from PIL import Image

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

SRC = r"H:\ComfyUI_out_tex"
DST = r"C:\Users\zhn\Documents\Trae-CN\temp_20261204_01\src\assets\tex"

# 名字 → (输出尺寸, 法线目标倾角标准差[度], 粗糙度起伏)
SPEC = {
    "grass": (1024, 10.0, 0.45),
    "dirt": (1024, 9.0, 0.40),
    "rock": (1024, 12.0, 0.35),
    "bark": (512, 14.0, 0.40),
    "scales_fine": (512, 12.0, 0.45),
    "scales_plate": (512, 13.0, 0.45),
    "scales_keeled": (512, 13.0, 0.45),
    "scales_cracked": (512, 12.0, 0.40),
    "leather": (512, 7.0, 0.40),
    "metal": (512, 5.0, 0.50),
    "canvas": (512, 8.0, 0.30),
}
METAL = {"metal"}


def blur(a, sigma):
    """周期性高斯模糊（FFT 实现，天然环绕 → 不会在边缘引入新的接缝）"""
    if sigma <= 0:
        return a
    h, w = a.shape[:2]
    fy = np.fft.fftfreq(h)[:, None]
    fx = np.fft.rfftfreq(w)[None, :]
    g = np.exp(-2.0 * (np.pi ** 2) * (sigma ** 2) * (fx ** 2 + fy ** 2))
    if a.ndim == 3:
        return np.stack([blur(a[..., c], sigma) for c in range(a.shape[2])], axis=-1)
    return np.fft.irfft2(np.fft.rfft2(a) * g, s=(h, w)).astype(np.float32)


def seam_fix(a):
    """让左右、上下两条边在跨接缝处连续"""
    h, w = a.shape[:2]
    out = a.copy()
    # 左右：第 0 列与第 w-1 列的差，沿行方向低通后线性摊开
    dx = out[:, 0] - out[:, -1]
    dx = blur(dx[:, None, :], max(h / 24.0, 2.0))[:, 0, :]
    ramp = (0.5 - np.arange(w, dtype=np.float32) / (w - 1))[None, :, None]
    out += dx[:, None, :] * ramp
    # 上下同理
    dy = out[0] - out[-1]
    dy = blur(dy[None, :, :], max(w / 24.0, 2.0))[0, :, :]
    ramp = (0.5 - np.arange(h, dtype=np.float32) / (h - 1))[:, None, None]
    out += dy[None, :, :] * ramp
    return out


def luma(a):
    return a[..., 0] * 0.2126 + a[..., 1] * 0.7152 + a[..., 2] * 0.0722


def save(arr, path, quality):
    img = Image.fromarray(np.clip(arr * 255.0 + 0.5, 0, 255).astype(np.uint8), "RGB")
    img.save(path, "WEBP", quality=quality, method=6)
    return os.path.getsize(path) / 1024.0


def process(name):
    size, tilt_deg, rough_var = SPEC[name]
    src = Image.open(os.path.join(SRC, name + ".png")).convert("RGB")
    if src.size != (size, size):
        src = src.resize((size, size), Image.LANCZOS)
    a = np.asarray(src, dtype=np.float32) / 255.0

    # 1) 可平铺
    a = seam_fix(a)
    a = np.clip(a, 0.0, 1.0)

    # 2) 偏差图：除掉大尺度明暗，均值钉到 0.5（着色器里 ×2）
    low = blur(a, size / 6.0)
    detail = a / np.maximum(low, 1e-3)
    detail = np.clip(detail, 0.0, 2.0)
    detail = detail / max(float(detail.mean()), 1e-3) * 0.5  # 均值 0.5
    detail = np.clip(detail, 0.0, 1.0)

    # 3) 法线：由亮度梯度推导（环绕差分 → 无缝）
    h = luma(detail)
    gx = (np.roll(h, -1, axis=1) - np.roll(h, 1, axis=1)) * 0.5
    gy = (np.roll(h, -1, axis=0) - np.roll(h, 1, axis=0)) * 0.5
    raw_std = float(np.sqrt((gx ** 2 + gy ** 2).mean()))
    k = np.tan(np.radians(tilt_deg)) / max(raw_std, 1e-6)
    nx = -gx * k
    # 贴图 v 轴朝上，而数组行号朝下 → y 分量取正
    ny = gy * k
    nz = np.ones_like(h)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    nrm = np.stack([nx / ln * 0.5 + 0.5, ny / ln * 0.5 + 0.5, nz / ln * 0.5 + 0.5], axis=-1)
    tilt = float(np.degrees(np.arctan(np.sqrt(nx * nx + ny * ny) / nz)).std())

    # 4) ORM
    hn = (h - float(h.mean())) / max(float(h.std()) * 3.0, 1e-6) * 0.5 + 0.5
    hn = np.clip(hn, 0.0, 1.0)
    cavity = np.clip(blur(h, size / 48.0) - h, 0.0, None)
    ao = np.clip(1.0 - cavity * 6.0, 0.35, 1.0)
    rough = np.clip(0.88 + (0.5 - hn) * rough_var, 0.35, 1.0)
    metal = np.ones_like(h) if name in METAL else np.zeros_like(h)
    orm = np.stack([ao, rough, metal], axis=-1)

    os.makedirs(DST, exist_ok=True)
    ka = save(detail, os.path.join(DST, name + "_a.webp"), 82)
    kn = save(nrm, os.path.join(DST, name + "_n.webp"), 88)
    ko = save(orm, os.path.join(DST, name + "_o.webp"), 80)
    print("%-16s %4d  a %6.1f KB  n %6.1f KB  o %6.1f KB  倾角std %.1f°  均值 %.3f"
          % (name, size, ka, kn, ko, tilt, float(detail.mean())))
    return ka + kn + ko


def main():
    names = [a for a in sys.argv[1:] if not a.startswith("-")] or list(SPEC.keys())
    total = 0.0
    for n in names:
        total += process(n)
    print("合计 %.2f MB（base64 内联后约 %.2f MB）" % (total / 1024.0, total / 1024.0 * 1.34))


if __name__ == "__main__":
    main()
