# -*- coding: utf-8 -*-
"""带贴图的装备模型预处理：H:\\ComfyUI_out_gear\\<id>.tex.glb → src/assets/models/gear_<id>.glb

和 prep_gear.py（顶点色路线）的区别：
  - 保留 UV 和 baseColor 贴图，只做**刚体变换**（旋转 / 缩放 / 平移），UV 始终贴在表面上
  - 贴图重新编码成 JPEG（1024 PNG 有 1.7 MB，JPEG q88 只有 100~250 KB）
  - 不翻转（翻转会把贴图镜像），朝向不对时用 180° 旋转解决

用法：
    python prep_gear_tex.py gs4
    python prep_gear_tex.py            # 全部 *.tex.glb
"""
import io
import os
import sys

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from inspect_glb import read_mesh_with_uv, write_glb_textured  # noqa: E402
from prep_gear import find_guard, WEAPON_FIT  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

SRC = r"H:\ComfyUI_out_gear"
DST = r"D:\WebGames\WILDLANDS\mh-wildlands\src\assets\models"


def rot(axis, deg):
    """绕轴旋转（右手系，正角度逆时针），返回 3×3 矩阵"""
    a = np.deg2rad(deg)
    c, s = np.cos(a), np.sin(a)
    if axis == "x":
        return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], dtype=np.float32)
    if axis == "y":
        return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=np.float32)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], dtype=np.float32)


def apply_rot(P, N, R):
    return P @ R.T, (N @ R.T if N is not None else None)


def main():
    ids = [a for a in sys.argv[1:] if not a.startswith("-")]
    if not ids:
        ids = sorted(f[:-8] for f in os.listdir(SRC) if f.endswith(".tex.glb"))
    for gid in ids:
        src = os.path.join(SRC, gid + ".tex.glb")
        if not os.path.exists(src):
            print("跳过：", gid)
            continue
        m = read_mesh_with_uv(src)
        P, N, I, UV = m["P"], m["N"], m["I"], m["UV"]
        img = m["image"]
        if img is None or UV is None:
            print("没有贴图 / UV，跳过：", gid)
            continue
        # 贴图转 JPEG（再压一点质量，体积差很多）
        im = Image.open(io.BytesIO(img)).convert("RGB")
        if max(im.size) > 1024:
            im = im.resize((im.size[0] * 1024 // max(im.size), im.size[1] * 1024 // max(im.size)), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, format="JPEG", quality=82, optimize=True)
        jpg = buf.getvalue()

        # 合并重复顶点（重建出来的网格每个三角形都有独立顶点，体积会翻三倍）
        # 只按 位置 + UV 合并，法线取平均：贴图负责细节，法线平滑一点不影响观感
        key = np.concatenate([P, UV], axis=1)
        uniq, inv = np.unique(np.round(key, 5), axis=0, return_inverse=True)
        inv = inv.reshape(-1)
        orig_used = np.unique(I.reshape(-1))            # 真正被三角形用到的原始顶点
        new_of_orig = np.zeros(len(P), dtype=np.int64)
        new_of_orig[orig_used] = np.arange(len(orig_used))
        newidx = new_of_orig[I]                        # (n_tris, 3) 新顶点编号
        n_new = len(orig_used)
        Pn = np.zeros((n_new, 3), dtype=np.float32)
        Nn = np.zeros((n_new, 3), dtype=np.float32) if N is not None else None
        cnt = np.zeros(n_new, dtype=np.float32)
        for k in range(3):
            np.add.at(Pn, newidx[:, k], P[I[:, k]])
            if N is not None:
                np.add.at(Nn, newidx[:, k], N[I[:, k]])
            np.add.at(cnt, newidx[:, k], 1.0)
        P = Pn / cnt[:, None]
        if N is not None:
            N = Nn / cnt[:, None]
            ln = np.linalg.norm(N, axis=1, keepdims=True)
            N = np.where(ln > 1e-9, N / np.maximum(ln, 1e-9), N)
        I = newidx.astype(np.uint32)
        UV = uniq[inv[orig_used]][:, 3:]

        # 1) 长轴转到 Y
        ax = int(np.argmax(P.max(0) - P.min(0)))
        if ax == 0:
            P, N = apply_rot(P, N, rot("z", 90))  # X→Y
        elif ax == 2:
            P, N = apply_rot(P, N, rot("x", -90))  # Z→Y
        # 2) 剑尖朝上：护手在下、剑尖在上；反了就绕 X 转 180°（刚体，贴图仍贴合）
        guard, _ = find_guard(P, 1)
        lo, hi = float(P[:, 1].min()), float(P[:, 1].max())
        if guard - lo > hi - guard:
            P, N = apply_rot(P, N, rot("x", 180))
            guard = -guard
            lo, hi = -hi, -lo
        # 3) 刃宽转到 Z（厚度在 X）
        w_x = float(P[:, 0].max() - P[:, 0].min())
        w_z = float(P[:, 2].max() - P[:, 2].min())
        if w_x > w_z:
            P, N = apply_rot(P, N, rot("y", 90))  # X→Z
        # 4) 缩放：护手落在 bladeStart、剑尖落在 bladeEnd
        fit = WEAPON_FIT[gid[:2]]
        k = (fit["end"] - fit["start"]) / (hi - guard)
        P[:, 1] = P[:, 1] * k + (fit["start"] - guard * k)
        # 5) 横向对准握柄
        m2 = np.abs(P[:, 1] - fit["start"]) < 0.12
        if m2.any():
            P[:, 0] -= (P[m2, 0].max() + P[m2, 0].min()) / 2
            P[:, 2] -= (P[m2, 2].max() + P[m2, 2].min()) / 2
        out = os.path.join(DST, "gear_" + gid + ".glb")
        write_glb_textured(out, P, N, I, UV, jpg, mime="image/jpeg")
        print("  %s  三角 %d  贴图 %dx%d JPEG %.0f KB  模型 %.0f KB  柄尾 y=%.2f 剑尖 y=%.2f"
              % (gid, len(I), im.size[0], im.size[1], len(jpg) / 1024.0,
                 os.path.getsize(out) / 1024.0, P[:, 1].min(), P[:, 1].max()))
    return 0


if __name__ == "__main__":
    sys.exit(main())
