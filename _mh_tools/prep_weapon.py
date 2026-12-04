# -*- coding: utf-8 -*-
"""武器模型预处理（路线图阶段 4.1）：H:\\ComfyUI_out_3d\\*.glb → src/assets/models/weapon_*.glb

做的事：
  1. 朝向：把最长轴转到 +Y（剑身方向），刃宽转到 Z、厚度转到 X —— 和 hunterRig.js 里 bladeGeo 的约定一致
  2. 缩放/平移：让剑尖落在 bladeEnd、护手落在 bladeStart（或握柄中点落在手心），判定线段 start/end 不用改
  3. 拆成两个 primitive：刃（钢）+ 柄（护手深色钢 / 握柄皮革，用顶点色区分），游戏里分别套材质
  4. 只保留 POSITION / NORMAL / COLOR_0 / 索引的最小 GLB

用法：python prep_weapon.py [名字 ...]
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

SRC = r"H:\ComfyUI_out_3d"
DST = r"C:\Users\zhn\Documents\Trae-CN\temp_20261204_01\src\assets\models"

# tip：剑尖在主轴的哪一头（+1 / -1）；guard：护手中心在主轴上的位置（None = 自动找最宽处）
# mode：'guard' 让护手落在 start；'grip' 让握柄中点落在手心（y=0）
WEAPONS = {
    "gs": dict(tip=+1, guard=None, mode="guard", start=0.35, end=1.85),
    "ls": dict(tip=+1, guard=None, mode="guard", start=0.30, end=1.95),
    "db": dict(tip=+1, guard=None, mode="guard", start=0.18, end=0.82),
}

BLADE_COL = np.array([1.0, 1.0, 1.0], dtype=np.float32)
GUARD_COL = np.array([0.30, 0.32, 0.36], dtype=np.float32)
GRIP_COL = np.array([0.42, 0.27, 0.17], dtype=np.float32)


def find_guard(P, ax, tip, bins=64):
    """护手 = 沿主轴截面最宽的那一段"""
    o = [i for i in range(3) if i != ax]
    lo, hi = P[:, ax].min(), P[:, ax].max()
    edges = np.linspace(lo, hi, bins + 1)
    best, best_w = 0.0, -1.0
    for b in range(bins):
        m = (P[:, ax] >= edges[b]) & (P[:, ax] <= edges[b + 1])
        if not m.any():
            continue
        s = P[m]
        w = float(max(s[:, o[0]].max() - s[:, o[0]].min(), s[:, o[1]].max() - s[:, o[1]].min()))
        if w > best_w:
            best_w, best = w, float((edges[b] + edges[b + 1]) / 2)
    return best, best_w


def process(name):
    cfg = WEAPONS[name]
    P, N, I, _ = read_glb(os.path.join(SRC, name + ".glb"))
    ax = int(np.argmax(P.max(0) - P.min(0)))
    o = [i for i in range(3) if i != ax]
    # 刃宽 = 剩下两轴里更宽的那个
    w_ax = o[0] if (P[:, o[0]].max() - P[:, o[0]].min()) > (P[:, o[1]].max() - P[:, o[1]].min()) else o[1]
    t_ax = o[0] if w_ax == o[1] else o[1]
    # 新坐标：x = 厚度轴，y = 长度轴，z = 宽度轴；保证是纯旋转（行列式 +1），否则三角形朝向会反
    R = np.zeros((3, 3), dtype=np.float32)
    R[0, t_ax] = 1.0
    R[1, ax] = 1.0
    R[2, w_ax] = 1.0
    if np.linalg.det(R) < 0:
        R[0, t_ax] = -1.0
    P = P @ R.T
    N = N @ R.T
    # 剑尖方向
    if cfg["tip"] < 0:
        P[:, 1] *= -1
        N[:, 1] *= -1
        P[:, 0] *= -1
        N[:, 0] *= -1

    guard = cfg["guard"]
    if guard is None:
        guard, gw = find_guard(P, 1, cfg["tip"])
        print("  自动护手 y=%.3f（截面宽 %.3f）" % (guard, gw))
    tip_y = float(P[:, 1].max())
    butt_y = float(P[:, 1].min())

    if cfg["mode"] == "guard":
        k = (cfg["end"] - cfg["start"]) / (tip_y - guard)
        y0 = cfg["start"] - guard * k
    else:
        grip_mid = (butt_y + guard) / 2
        k = cfg["end"] / (tip_y - grip_mid)
        y0 = -grip_mid * k
    P[:, 1] = P[:, 1] * k + y0
    # 横向以握柄区域居中（护手可能不对称，用护手那一段的中心）
    m = np.abs(P[:, 1] - (cfg["start"] if cfg["mode"] == "guard" else 0.0)) < 0.12
    if m.any():
        P[:, 0] -= (P[m, 0].max() + P[m, 0].min()) / 2
        P[:, 2] -= (P[m, 2].max() + P[m, 2].min()) / 2
    guard_y = guard * k + y0
    print("  缩放 %.3f  护手 y=%.3f  柄尾 y=%.3f  剑尖 y=%.3f  判定线段 %.2f..%.2f"
          % (k, guard_y, P[:, 1].min(), P[:, 1].max(), cfg["start"], cfg["end"]))

    # 拆 primitive：刃 = 三角形重心在护手之外；柄 = 其余（护手段深色钢，握柄皮革色）
    tri = P[I]
    cy = tri[:, :, 1].mean(1)
    blade_m = cy > guard_y
    C = np.zeros((len(P), 3), dtype=np.float32)
    # 柄的顶点色：离护手越远越接近握柄色
    yv = P[:, 1]
    grip_w = np.clip((guard_y - 0.04 - yv) / 0.08, 0, 1)[:, None]
    C[:] = GUARD_COL * (1 - grip_w) + GRIP_COL * grip_w
    blade_idx = I[blade_m]
    hilt_idx = I[~blade_m]
    # 平面投影 UV（沿厚度轴看过去），金属/皮革细节贴图用；每米 3 个平铺
    UV = np.stack([P[:, 2] * 3.0, P[:, 1] * 3.0], axis=1).astype(np.float32)

    def compact(idx):
        used = np.unique(idx)
        remap = -np.ones(len(P), dtype=np.int64)
        remap[used] = np.arange(len(used))
        return P[used], N[used], remap[idx], C[used], UV[used]

    parts = [compact(blade_idx), compact(hilt_idx)]
    os.makedirs(DST, exist_ok=True)
    out = os.path.join(DST, "weapon_" + name + ".glb")
    write_glb(out, parts)
    print("  刃 %d 三角形 / 柄 %d 三角形  →  %s  %.1f KB"
          % (len(blade_idx), len(hilt_idx), out, os.path.getsize(out) / 1024.0))
    render(P, I, os.path.join(SRC, name + "_prep.png"))
    return out


def main():
    names = [a for a in sys.argv[1:] if not a.startswith("-")] or list(WEAPONS.keys())
    for n in names:
        print("=== %s" % n)
        process(n)


if __name__ == "__main__":
    main()
