# -*- coding: utf-8 -*-
"""怪物角预处理（路线图阶段 4.2）：H:\\ComfyUI_out_3d\\horn.glb → src/assets/models/horn.glb

归一化约定（和 monsterBody.js 里原来的 ConeGeometry 对齐）：
  根部中心在原点、尖端在 y=1、长度沿 +Y —— 游戏里按 R*1.7 缩放后直接替换原来的圆锥。
弯的方向落在 Z 轴上（原来圆锥是直的，弯角看起来更自然）。
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from inspect_glb import read_glb, write_glb, render  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

SRC = r"H:\ComfyUI_out_3d\horn.glb"
DST = r"C:\Users\zhn\Documents\Trae-CN\temp_20261204_01\src\assets\models\horn.glb"


def main():
    P, N, I, _ = read_glb(SRC)
    ax = int(np.argmax(P.max(0) - P.min(0)))
    o = [i for i in range(3) if i != ax]
    w_ax = o[0] if (P[:, o[0]].max() - P[:, o[0]].min()) > (P[:, o[1]].max() - P[:, o[1]].min()) else o[1]
    t_ax = o[0] if w_ax == o[1] else o[1]
    R = np.zeros((3, 3), dtype=np.float32)
    R[0, t_ax] = 1.0
    R[1, ax] = 1.0
    R[2, w_ax] = 1.0
    if np.linalg.det(R) < 0:
        R[0, t_ax] = -1.0
    P = P @ R.T
    N = N @ R.T
    # 根部 = y 最小那一端（粗的一头），尖端 = y 最大那一头
    lo, hi = float(P[:, 1].min()), float(P[:, 1].max())
    base = P[P[:, 1] < lo + (hi - lo) * 0.04]
    bc = (base.max(0) + base.min(0)) / 2
    P[:, 1] -= lo
    P[:, 0] -= bc[0]
    P[:, 2] -= bc[2]
    k = 1.0 / (hi - lo)
    P *= k
    UV = np.stack([P[:, 2] * 2.0, P[:, 1] * 2.0], axis=1).astype(np.float32)
    C = np.ones((len(P), 3), dtype=np.float32)
    os.makedirs(os.path.dirname(DST), exist_ok=True)
    write_glb(DST, [(P, N, I, C, UV)])
    print("角：%d 三角形  根部半径 %.3f  包围盒 %s  →  %s  %.1f KB"
          % (len(I), float((base.max(0) - base.min(0)).max() / 2 * k),
             np.round(P.max(0) - P.min(0), 3).tolist(), DST, os.path.getsize(DST) / 1024.0))
    render(P, I, os.path.join(os.path.dirname(SRC), "horn_prep.png"))


if __name__ == "__main__":
    main()
