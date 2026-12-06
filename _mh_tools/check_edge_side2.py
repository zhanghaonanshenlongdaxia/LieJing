# -*- coding: utf-8 -*-
"""校验参考图里钢刃是否装在正确的一侧（凸侧），而不是装反到刀背。

两个独立判据交叉验证：

A. 颜色判据：钢是低饱和冷灰（max-min 小、冷色调），骨是暖奶白（饱和度更高）。
   统计钢像素在刀身左侧还是右侧 -> 刃口侧。

B. 几何判据：把刀身左右两条轮廓各拟合一个圆（鲁棒拟合，避开骨刺/齿）。
   外弧（刃口侧）半径更大，内弧（刀背侧）半径更小 -> 凸侧。
   再和 A 的刃口侧比对。

用法: python check_edge_side2.py <png> [png ...]
"""
import os
import sys

import numpy as np
from PIL import Image

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass


def robust_circle(pts, iters=4):
    """Kasa 圆拟合 + 鲁棒剔除，返回 (cx, cy, R) 或 None"""
    P = pts.copy()
    for _ in range(iters):
        if len(P) < 12:
            return None
        x, y = P[:, 0], P[:, 1]
        A = np.c_[2 * x, 2 * y, np.ones(len(x))]
        b = x ** 2 + y ** 2
        try:
            sol, *_ = np.linalg.lstsq(A, b, rcond=None)
        except Exception:
            return None
        cx, cy = sol[0], sol[1]
        r = np.sqrt(sol[2] + cx ** 2 + cy ** 2)
        if not np.isfinite(r) or r <= 0:
            return None
        d = np.abs(np.hypot(x - cx, y - cy) - r)
        keep = d < max(1.5, 2.0 * np.median(d))
        if keep.all() or keep.sum() < 12:
            break
        P = P[keep]
    return cx, cy, r


def analyze(path):
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(np.int16)
    H, W = a.shape[:2]
    mx = a.max(axis=2); mn = a.min(axis=2)
    sat = mx - mn
    nonwhite = mn < 232
    mask = nonwhite
    rows = []
    for y in range(H):
        xs = np.nonzero(mask[y])[0]
        if len(xs) > 2:
            rows.append((y, xs[0], xs[-1]))
    if len(rows) < 60:
        return None
    ys = np.array([r[0] for r in rows], float)
    xmin = np.array([r[1] for r in rows], float)
    xmax = np.array([r[2] for r in rows], float)

    top = int(len(rows) * 0.08)
    bot = int(len(rows) * 0.80)
    y, xmin, xmax = ys[top:bot], xmin[top:bot], xmax[top:bot]
    if len(y) < 30:
        return None

    # --- A. 颜色判据：钢 = 低饱和 + 冷色调 + 非白 ---
    sub = a[int(y[0]):int(y[-1]) + 1]
    ys_idx = np.clip(y.astype(int), 0, sub.shape[0] - 1)
    # 每行取该行左右轮廓附近的窄带（刃口贴着轮廓）
    band = np.zeros_like(sub[:, :, 0], dtype=bool)
    for i, yy in enumerate(ys_idx):
        L = max(0, int(xmin[i]) - 26)
        R = min(sub.shape[1], int(xmax[i]) + 1)
        band[yy, L:R] = True
    mx_s, mn_s = sub.max(axis=2), sub.min(axis=2)
    sat_s = (mx_s - mn_s).astype(float)
    val_s = mx_s.astype(float)
    cool = (sub[:, :, 2].astype(float) - sub[:, :, 0].astype(float)) > -6   # 不是暖黄/暖白
    steel = band & (sat_s < 26) & (val_s > 120) & (val_s < 238) & cool
    left_steel = right_steel = 0
    if steel.sum() > 60:
        lcnt = rcnt = 0
        for i, yy in enumerate(ys_idx):
            sel = np.nonzero(steel[yy])[0]
            if len(sel) == 0:
                continue
            mid = (xmin[i] + xmax[i]) / 2.0
            if sel.mean() < mid:
                lcnt += len(sel)
            else:
                rcnt += len(sel)
        left_steel, right_steel = lcnt, rcnt

    # --- B. 几何判据：两侧轮廓圆拟合，半径大的一侧是外弧（凸侧） ---
    lo = int(len(y) * 0.15); hi = int(len(y) * 0.70)
    pl = np.c_[xmin[lo:hi], y[lo:hi]]
    pr = np.c_[xmax[lo:hi], y[lo:hi]]
    cl = robust_circle(pl)
    cr = robust_circle(pr)
    geom = None
    if cl and cr:
        # 半径更大的那侧是外弧
        geom = "右" if cr[2] > cl[2] else "左"
        rl, rr = round(cl[2], 1), round(cr[2], 1)
    else:
        rl = rr = 0

    color_side = None
    if left_steel + right_steel > 60:
        color_side = "左" if left_steel > right_steel else "右"

    return {"color_side": color_side, "geom_convex": geom,
            "left_steel": left_steel, "right_steel": right_steel,
            "r_left": rl, "r_right": rr}


def main():
    paths = sys.argv[1:]
    if not paths:
        print("用法: python check_edge_side2.py <png> [...]")
        return 1
    for p in paths:
        r = analyze(p)
        name = os.path.basename(p)
        if r is None:
            print("%-30s 无法分析" % name)
            continue
        cs, gc = r["color_side"], r["geom_convex"]
        if cs and gc:
            verdict = "OK 正确" if cs == gc else "!! 两判据不一致"
        elif cs:
            verdict = "仅颜色判据：刃口在%s" % cs
        elif gc:
            verdict = "仅几何判据：凸侧在%s" % gc
        else:
            verdict = "无法判定"
        print("%-30s 钢刃侧(色)=%-4s 凸侧(几何)=%-4s  半径左%-7s 右%-7s -> %s"
              % (name, cs or "-", gc or "-", r["r_left"], r["r_right"], verdict))
    return 0


if __name__ == "__main__":
    sys.exit(main())
