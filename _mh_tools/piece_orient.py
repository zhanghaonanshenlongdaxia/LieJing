# -*- coding: utf-8 -*-
"""量护甲部件的朝向特征，用来决定在游戏里怎么摆。

  - 覆盖率：从包围盒中心沿某方向打射线，命中网格的比例。头盔的露面区、肩甲的凹面都是"打空"的方向。
  - 环轴：腰甲/项圈这类环形件，PCA 里方差最小的方向就是环的轴线（应该竖直）。
  - 最大半径方向：环上往外凸得最远的那一侧（腰带扣/标志性装饰通常在这边）。

用法:
    python piece_orient.py            # 扫 src/assets/models/gear_a*_{helm,chest,shoulder,waist}.glb
    python piece_orient.py <glb> ...
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blade_curve as BC  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

MODELS = BC.MODELS
DIRS = {
    "+Z(前)": (0, 0, 1), "-Z(后)": (0, 0, -1), "+X(右)": (1, 0, 0), "-X(左)": (-1, 0, 0),
    "+X+Z": (0.7071, 0, 0.7071), "-X+Z": (-0.7071, 0, 0.7071), "+X-Z": (0.7071, 0, -0.7071), "-X-Z": (-0.7071, 0, -0.7071),
}


def tris(path):
    js, binbuf = BC.read_glb(path)
    P, I = [], []
    base = 0
    for mesh in js.get("meshes", []):
        for prim in mesh["primitives"]:
            a = js["accessors"][prim["attributes"]["POSITION"]]
            bv = js["bufferViews"][a["bufferView"]]
            start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
            n = a["count"]
            arr = np.frombuffer(binbuf, dtype=np.float32, count=n * 3, offset=start).reshape(n, 3)
            P.append(arr)
            ia = js["accessors"][prim["indices"]]
            ibv = js["bufferViews"][ia["bufferView"]]
            istart = ibv.get("byteOffset", 0) + ia.get("byteOffset", 0)
            dt = {5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[ia["componentType"]]
            idx = np.frombuffer(binbuf, dtype=dt, count=ia["count"], offset=istart).reshape(-1, 3)
            I.append(idx + base)
            base += n
    return np.concatenate(P), np.concatenate(I)


def hit_any(O, D, V0, E1, E2):
    """Möller–Trumbore：O(3,) D(3,) 对所有三角形，返回是否有命中"""
    pvec = np.cross(D, E2)
    det = np.einsum("ij,ij->i", E1, pvec)
    ok = np.abs(det) > 1e-9
    inv = np.where(ok, 1.0 / np.where(ok, det, 1.0), 0.0)
    tvec = O - V0
    u = np.einsum("ij,ij->i", tvec, pvec) * inv
    ok &= (u >= 0) & (u <= 1)
    qvec = np.cross(tvec, E1)
    v = np.einsum("j,ij->i", D, qvec) * inv
    ok &= (v >= 0) & (u + v <= 1)
    t = np.einsum("ij,ij->i", E2, qvec) * inv
    ok &= t > 1e-4
    return bool(ok.any())


def analyse(path):
    P, I = tris(path)
    V0 = P[I[:, 0]]
    E1 = P[I[:, 1]] - V0
    E2 = P[I[:, 2]] - V0
    lo, hi = P.min(0), P.max(0)
    ctr = (lo + hi) / 2
    size = hi - lo
    R = float(np.linalg.norm(size)) * 1.5

    def coverage(az, elevs):
        d0 = np.array(DIRS[az], dtype=np.float64)
        hits = 0
        for e in elevs:
            ce, se = np.cos(np.radians(e)), np.sin(np.radians(e))
            d = np.array([d0[0] * ce, se, d0[2] * ce])
            if hit_any(ctr, d, V0, E1, E2):
                hits += 1
        return hits / len(elevs)

    low = [-35, -25, -15, -5]
    mid = [-10, 0, 10, 20]
    cov_low = {k: coverage(k, low) for k in DIRS}
    cov_mid = {k: coverage(k, mid) for k in DIRS}

    # PCA：最小方差方向 = 环轴（对环形件有意义）
    Q = P - P.mean(0)
    w, v = np.linalg.eigh(np.cov(Q.T))
    axis_min = v[:, 0]
    # 最大半径方向（绕 Y 轴，环水平时用）
    yc = (lo[1] + hi[1]) / 2
    rel = P - np.array([ctr[0], yc, ctr[2]])
    ang = np.degrees(np.arctan2(rel[:, 0], rel[:, 2]))  # 0 = +Z(前), 90 = +X(右)
    rad = np.hypot(rel[:, 0], rel[:, 2])
    bins = np.floor((ang + 180) / 45).astype(int) % 8
    rmax = [float(rad[bins == b].max()) if (bins == b).any() else 0.0 for b in range(8)]
    names = ["后(-Z)", "右后", "右(+X)", "右前", "前(+Z)", "左前", "左(-X)", "左后"]
    # 上面 names 的顺序对应 ang 从 -180 起每 45° 一格：-180..-135 = 后, -135..-90 = 右后? 需按实际角度重算
    order = []
    for b in range(8):
        a0 = -180 + b * 45
        order.append((a0, rmax[b]))
    return {
        "size": size.round(3).tolist(),
        "cov_low": cov_low, "cov_mid": cov_mid,
        "axis_min": axis_min.round(3).tolist(),
        "axis_min_abs": np.abs(axis_min).round(3).tolist(),
        "rmax": order,
        "rmax_max": max(rmax), "rmax_mean": float(np.mean(rmax)),
    }


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    if args:
        files = args
    else:
        files = []
        for kind in ("helm", "chest", "shoulder", "waist"):
            for i in range(1, 6):
                p = os.path.join(MODELS, "gear_a%d_%s.glb" % (i, kind))
                if os.path.exists(p):
                    files.append(p)
    for f in files:
        r = analyse(f)
        name = os.path.basename(f)
        print("== %s  尺寸 %s" % (name, r["size"]))
        lo = " ".join("%s%.2f" % (k, v) for k, v in r["cov_low"].items())
        mid = " ".join("%s%.2f" % (k, v) for k, v in r["cov_mid"].items())
        print("   下半覆盖 %s" % lo)
        print("   中部覆盖 %s" % mid)
        print("   最小方差轴 %s (|x|,|y|,|z| = %s)" % (r["axis_min"], r["axis_min_abs"]))
        top = sorted(r["rmax"], key=lambda t: -t[1])[:3]
        print("   绕 Y 最大半径：%s  （全环均值 %.3f，最大 %.3f）"
              % (" ".join("起点%+d°:%.3f" % (a, v) for a, v in top), r["rmax_mean"], r["rmax_max"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
