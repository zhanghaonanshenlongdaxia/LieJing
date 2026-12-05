# -*- coding: utf-8 -*-
"""AI 装备模型预处理：H:\\ComfyUI_out_gear\\<id>.glb → mh-wildlands/src/assets/models/gear_<id>.glb

武器（gs1…db5）：
  1. 朝向：最长轴转到 +Y（剑身），刃宽转到 Z、厚度转到 X —— 和 hunterRig.js 里 bladeGeo 的约定一致
  2. 缩放 / 平移：护手落在 bladeStart、剑尖落在 bladeEnd，判定线段不用改
  3. 拆成两个 primitive：刃 + 柄（游戏里刃按品质加辉光，柄不加）
  4. 保留 AI 上色的顶点色
护甲部件（a1_helm / _chest / _shoulder / _waist）：
  1. 保持 Y 朝上、正面朝 +Z（多视角重建的 front 就是模型的正面）
  2. 高度归一到 1、居中（游戏里按部位目标高度等比缩放）

用法：
    python prep_gear.py                # 全部已生成的
    python prep_gear.py gs1 a1_helm
"""
import os
import sys

import numpy as np
from PIL import Image, ImageDraw

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from inspect_glb import read_glb, write_glb  # noqa: E402
from gen_3d_gear import GEAR  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

SRC = r"H:\ComfyUI_out_gear"
DST = r"D:\WebGames\WILDLANDS\mh-wildlands\src\assets\models"

# 按品质给一点主题色偏：AI 上色有时会跑偏（暴颚档发灰），轻��调一下让档位感更明确
THEME_TINT = {
    1: (1.00, 0.99, 0.94),  # 骨
    2: (0.90, 1.00, 0.88),  # 翠牙
    3: (1.00, 0.92, 0.80),  # 暴颚
    4: (1.00, 0.84, 0.76),  # 炎鳞
    5: (0.96, 0.90, 1.04),  # 棘灭
}


def tint_of(gid):
    g = GEAR.get(gid) or GEAR.get(gid[:3])
    if not g:
        return (1.0, 1.0, 1.0)
    return THEME_TINT.get(g["quality"], (1.0, 1.0, 1.0))

WEAPON_FIT = {
    "gs": dict(start=0.35, end=1.85),
    "ls": dict(start=0.30, end=1.95),
    "db": dict(start=0.18, end=0.82),
}

# 个别武器"最宽处"不是护手（比如刃很宽的棘灭大剑），在这里手工指定护手位置：
# 从柄尾算起占总长的比例（0~1）。不填就自动找最宽的一段。
GUARD_FRAC = {}


def render_color(P, I, path, C=None, size=420):
    """三视图（带顶点色），用来肉眼判断朝向和上色"""
    views = [
        ("front(-Z)", np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1]], dtype=np.float32)),
        ("side(-X)", np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]], dtype=np.float32)),
        ("top(-Y)", np.array([[1, 0, 0], [0, 0, 1], [0, 1, 0]], dtype=np.float32)),
    ]
    img = Image.new("RGB", (size * 3, size), (24, 26, 30))
    dr = ImageDraw.Draw(img)
    c = (P.min(0) + P.max(0)) / 2
    span = float((P.max(0) - P.min(0)).max()) * 1.08
    tri = P[I]
    fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    fn = fn / np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-9)
    tc = C[I].mean(1) if C is not None else None
    sc = size / span
    for vi, (name, R) in enumerate(views):
        ox = vi * size
        q = (tri - c) @ R.T
        n = fn @ R.T
        shade = np.clip(0.35 + 0.65 * np.abs(n[:, 2]), 0, 1)
        for t in np.argsort(q[:, :, 2].mean(1)):
            pts = [(ox + size / 2 + q[t, k, 0] * sc, size / 2 - q[t, k, 1] * sc) for k in range(3)]
            if tc is not None:
                col = np.clip(tc[t] * shade[t] * 255, 0, 255).astype(int)
                dr.polygon(pts, fill=(int(col[0]), int(col[1]), int(col[2])))
            else:
                g = int(60 + 170 * shade[t])
                dr.polygon(pts, fill=(g, g, int(g * 0.95)))
        dr.text((ox + 8, 8), name, fill=(230, 230, 230))
    img.save(path)


def smooth_colors(I, C, iters=6, lam=0.6):
    """AI 的逐顶点上色噪点很多（低模上会出现白点 / 黑斑），沿网格边做几轮拉普拉斯平滑"""
    if C is None or I is None:
        return C
    n = len(C)
    e = np.concatenate([I[:, [0, 1]], I[:, [1, 2]], I[:, [2, 0]]])
    deg = np.bincount(e.ravel(), minlength=n).astype(np.float32)
    deg = np.maximum(deg, 1.0)[:, None]
    for _ in range(iters):
        acc = np.zeros_like(C)
        np.add.at(acc, e[:, 0], C[e[:, 1]])
        np.add.at(acc, e[:, 1], C[e[:, 0]])
        C = C * (1 - lam) + (acc / deg) * lam
    return C


def fix_color(C):
    if C is None:
        return None
    C = np.asarray(C, dtype=np.float32)
    if C.shape[1] > 3:
        C = C[:, :3]
    if C.max() > 1.5:
        C = C / 255.0
    C = np.clip(C, 0, 1)
    # AI 上色整体偏暗（和设定图比），提一次 gamma；暗色系的装备不会被拉亮成灰
    return np.power(C, 1.0 / 1.8).astype(np.float32)


def lift_color(C, target=0.74):
    """把 90 分位亮度拉到 target（只提亮、不压暗），让骨色 / 鳞色接近设定图"""
    if C is None:
        return None
    lum = C.max(axis=1)
    p90 = float(np.percentile(lum, 90))
    if p90 <= 1e-4:
        return C
    k = max(1.0, target / p90)
    return np.clip(C * k, 0, 1).astype(np.float32)


def fix_winding(P, N, I, keep_normals=False):
    """统一朝外并重算法线。

    重建出来的网格朝向和法线常常对不上（有的三角形是反的，法线也可能整体朝里），
    在游戏里会表现为整体发黑 + 白点。做法：
      1. 用有向体积判断整体朝向，体积为负就整体翻面
      2. 逐三角形：面法线和顶点法线反了就翻这个三角形
      3. 最后按面积加权重新计算顶点法线，保证法线和朝向一致
      keep_normals=True 时保留 AI 原始法线（不重算），棱角更硬
    """
    if I is None:
        return I, None, 0
    tri = P[I]
    vol = float(np.einsum('ij,ij->i', tri[:, 0], np.cross(tri[:, 1], tri[:, 2])).sum() / 6.0)
    I = I.copy()
    if vol < 0:
        I = I[:, [0, 2, 1]]
    flipped = 0
    if N is not None:
        tri = P[I]
        fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
        bad = (fn * N[I].sum(1)).sum(1) < 0
        I[bad] = I[bad][:, [0, 2, 1]]
        flipped = int(bad.sum())
    if keep_normals:
        return I, (N.copy() if N is not None else None), flipped
    tri = P[I]
    fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])  # 长度 = 2 × 面积，天然按面积加权
    N2 = np.zeros_like(P)
    for k in range(3):
        np.add.at(N2, I[:, k], fn)
    ln = np.linalg.norm(N2, axis=1, keepdims=True)
    N2 = np.where(ln > 1e-9, N2 / np.maximum(ln, 1e-9), N2)
    return I, N2.astype(np.float32), flipped


def find_guard(P, ax, bins=72):
    """护手 = 局部最宽、且把模型分成"一长一短"两段（短的是握柄那侧）的截面。

    单纯取全局最宽处不可靠：刃很宽的大剑、柄尾有大配重的剑都会判错。
    """
    o = [i for i in range(3) if i != ax]
    lo, hi = float(P[:, ax].min()), float(P[:, ax].max())
    total = hi - lo
    edges = np.linspace(lo, hi, bins + 1)
    w = np.zeros(bins, dtype=np.float32)
    for b in range(bins):
        m = (P[:, ax] >= edges[b]) & (P[:, ax] <= edges[b + 1])
        if m.any():
            s = P[m]
            w[b] = max(s[:, o[0]].max() - s[:, o[0]].min(), s[:, o[1]].max() - s[:, o[1]].min())
    c = (edges[:-1] + edges[1:]) / 2
    best = None
    for i in range(2, bins - 2):
        if w[i] <= 0:
            continue
        if w[i] < w[i - 1] or w[i] < w[i + 1] or w[i] < w[i - 2] or w[i] < w[i + 2]:
            continue  # 不是局部最宽
        short = min(c[i] - lo, hi - c[i])
        if short < 0.05 * total or short > 0.45 * total:
            continue  # 护手两侧必须一长一短
        if best is None or w[i] > best[0]:
            best = (float(w[i]), float(c[i]))
    if best is None:
        i = int(np.argmax(w))
        return float(c[i]), float(w[i])
    return best[1], best[0]


def prep_weapon(gid):
    kind = gid[:2]
    fit = WEAPON_FIT[kind]
    P, N, I, C = read_glb(os.path.join(SRC, gid + ".glb"))
    C = fix_color(C)
    I, N, flipped = fix_winding(P, N, I, keep_normals=('--light' in sys.argv))
    C = lift_color(smooth_colors(I, C, iters=2 if '--light' in sys.argv else 6))
    t = np.array(tint_of(gid), dtype=np.float32)
    if C is not None:
        C = np.clip(C * t, 0, 1).astype(np.float32)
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
    if N is not None:
        N = N @ R.T
    guard, gw = find_guard(P, 1)
    lo, hi = float(P[:, 1].min()), float(P[:, 1].max())
    # 剑尖在离护手更远的那一头
    if (guard - lo) > (hi - guard):
        P[:, 1] *= -1
        P[:, 0] *= -1
        if N is not None:
            N[:, 1] *= -1
            N[:, 0] *= -1
        guard = -guard
        lo, hi = float(P[:, 1].min()), float(P[:, 1].max())
    if gid in GUARD_FRAC:
        guard = lo + (hi - lo) * GUARD_FRAC[gid]
        print("  手工指定护手 y=%.3f" % guard)
    k = (fit["end"] - fit["start"]) / (hi - guard)
    y0 = fit["start"] - guard * k
    P[:, 1] = P[:, 1] * k + y0
    m = np.abs(P[:, 1] - fit["start"]) < 0.12
    if m.any():
        P[:, 0] -= (P[m, 0].max() + P[m, 0].min()) / 2
        P[:, 2] -= (P[m, 2].max() + P[m, 2].min()) / 2
    guard_y = fit["start"]
    # 重建出来的刃常常偏厚（薄刃容易被做成厚条）：量一下刃身的厚 / 宽比，超过 0.4 就沿厚度方向压扁，
    # 从护手处渐变到刃身，避免护手被压坏
    bl = fit["end"] - fit["start"]
    mb = P[:, 1] > guard_y + bl * 0.15
    if mb.sum() > 50:
        th = float(P[mb, 0].max() - P[mb, 0].min())
        wd = float(P[mb, 2].max() - P[mb, 2].min())
        ratio = th / max(wd, 1e-6)
        if ratio > 0.4:
            f = max(0.35, 0.4 / ratio)
            t = np.clip((P[:, 1] - guard_y) / (bl * 0.15), 0, 1)
            P[:, 0] *= 1.0 + (f - 1.0) * t
            print("  刃身厚/宽 %.2f → 沿厚度压到 %.2f" % (ratio, f))
    tri = P[I]
    blade_m = tri[:, :, 1].mean(1) > guard_y

    def compact(idx):
        used = np.unique(idx)
        remap = -np.ones(len(P), dtype=np.int64)
        remap[used] = np.arange(len(used))
        return P[used], (N[used] if N is not None else np.zeros((len(used), 3), np.float32)), remap[idx], (C[used] if C is not None else None)

    parts = [compact(I[blade_m]), compact(I[~blade_m])]
    out = os.path.join(DST, "gear_" + gid + ".glb")
    write_glb(out, parts)
    render_color(P, I, os.path.join(SRC, gid + "_prep.png"), C)
    print("  %s  缩放 %.3f  柄尾 y=%.2f 剑尖 y=%.2f  刃 %d / 柄 %d 三角形  翻转 %d  %.1f KB"
          % (gid, k, P[:, 1].min(), P[:, 1].max(), int(blade_m.sum()), int((~blade_m).sum()), flipped,
             os.path.getsize(out) / 1024.0))
    return out


def prep_armor(gid):
    P, N, I, C = read_glb(os.path.join(SRC, gid + ".glb"))
    C = fix_color(C)
    I, N, flipped = fix_winding(P, N, I, keep_normals=('--light' in sys.argv))
    C = lift_color(smooth_colors(I, C, iters=2 if '--light' in sys.argv else 6))
    t = np.array(tint_of(gid), dtype=np.float32)
    if C is not None:
        C = np.clip(C * t, 0, 1).astype(np.float32)
    h = float(P[:, 1].max() - P[:, 1].min())
    P = (P - (P.min(0) + P.max(0)) / 2) / max(h, 1e-6)
    out = os.path.join(DST, "gear_" + gid + ".glb")
    write_glb(out, [(P, N if N is not None else np.zeros_like(P), I, C)])
    render_color(P, I, os.path.join(SRC, gid + "_prep.png"), C)
    print("  %s  尺寸 %s  %d 三角形  翻转 %d  %.1f KB"
          % (gid, np.round(P.max(0) - P.min(0), 2).tolist(), len(I), flipped, os.path.getsize(out) / 1024.0))
    return out


def main():
    ids = [a for a in sys.argv[1:] if not a.startswith("-")]
    if not ids:
        ids = sorted(f[:-4] for f in os.listdir(SRC) if f.endswith(".glb"))
    os.makedirs(DST, exist_ok=True)
    for gid in ids:
        src = os.path.join(SRC, gid + ".glb")
        if not os.path.exists(src):
            print("跳过（还没生成）:", gid)
            continue
        print("===", gid)
        if gid.startswith("a"):
            prep_armor(gid)
        else:
            prep_weapon(gid)
    return 0


if __name__ == "__main__":
    sys.exit(main())
