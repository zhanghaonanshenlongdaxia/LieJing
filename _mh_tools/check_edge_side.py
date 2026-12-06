# -*- coding: utf-8 -*-
"""校验参考图里钢刃是否装在正确的一侧（凸侧），而不是装反到刀背。

做法：
  1. 非白像素当刀身掩膜，逐行取左右轮廓 xmin/xmax，中心线 c(y)=(xmin+xmax)/2
  2. 凸侧：把中心线当成一段弧，算它相对"刀根—刀尖"弦线的鼓出方向
     （弧线偏向哪一侧，哪一侧就是凸侧/外弧）
  3. 刃口侧：两侧轮廓逐行抖动小的一侧是平滑刃线，抖动大的一侧是骨刺/獠牙的刀背
  4. 比较"刃口侧"与"凸侧"是否一致

标定：本脚本先用已知正确的样本（用户提供的 MH 骨刀图、已定稿的 ls1）验证方向约定。

用法: python check_edge_side.py <png> [png ...]
"""
import os
import sys

import numpy as np
from PIL import Image

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass


def analyze(path):
    im = Image.open(path).convert("RGB")
    a = np.asarray(im).astype(np.int16)
    mask = (a.min(axis=2) < 235)
    h, w = mask.shape
    rows = []
    for y in range(h):
        xs = np.nonzero(mask[y])[0]
        if len(xs) > 2:
            rows.append((y, xs[0], xs[-1]))
    if len(rows) < 60:
        return None
    ys = np.array([r[0] for r in rows], dtype=float)
    xmin = np.array([r[1] for r in rows], dtype=float)
    xmax = np.array([r[2] for r in rows], dtype=float)

    top = int(len(rows) * 0.08)
    bot = int(len(rows) * 0.80)
    y, xmin, xmax = ys[top:bot], xmin[top:bot], xmax[top:bot]
    if len(y) < 30:
        return None
    c = (xmin + xmax) / 2.0

    # --- 凸侧：中心线相对弦线的鼓出方向 ---
    y0, y1 = y[0], y[-1]
    c0, c1 = c[0], c[-1]
    mid = (y0 + y1) / 2.0
    chord_x = c0 + (c1 - c0) * (mid - y0) / max(1e-6, (y1 - y0))
    bulge = float(np.interp(mid, y, c) - chord_x)
    convex = "右" if bulge > 0 else "左"

    # --- 刃口侧：轮廓抖动小的一侧（平滑刃线），大的一侧是骨刺/獠牙 ---
    lo = int(len(y) * 0.25)
    hi = int(len(y) * 0.75)

    def jitter(v):
        d = np.diff(v[lo:hi])
        if len(d) < 9:
            return 0.0
        k = np.ones(5) / 5.0
        dd = d - np.convolve(d, k, mode="same")
        return float(np.sqrt((dd[3:-3] ** 2).mean()))

    jl, jr = jitter(xmin), jitter(xmax)
    spine = "左" if jl > jr else "右"
    edge = "右" if spine == "左" else "左"

    return {
        "convex": convex, "edge": edge, "spine": spine,
        "bulge": round(bulge, 1), "jl": round(jl, 2), "jr": round(jr, 2),
        "ok": edge == convex,
    }


def main():
    paths = sys.argv[1:]
    if not paths:
        print("用法: python check_edge_side.py <png> [...]")
        return 1
    for p in paths:
        r = analyze(p)
        name = os.path.basename(p)
        if r is None:
            print("%-30s 无法分析" % name)
            continue
        print("%-30s 刃口在%s 凸侧在%s 骨刺在%s  鼓出%s px  -> %s"
              % (name, r["edge"], r["convex"], r["spine"], r["bulge"],
                 "OK 正确" if r["ok"] else "!! 装反了"))
    return 0


if __name__ == "__main__":
    sys.exit(main())
