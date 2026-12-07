# -*- coding: utf-8 -*-
"""量武器模型的刃身弧度方向，判断"刃口是否在凸侧、刀尖是否朝刀背方向"。

游戏约定（hunterRig.js 的 bladeGeo）：刃沿 +Y 延伸，刃口朝 +Z，刀尖向 -Z（刀背侧）弯。
所以：刀尖相对刀根的 Z 偏移为负 = 方向正确；为正 = 拿反了，需要绕 Y 轴转 180°。

用法:
    python blade_curve.py                # 扫 src/assets/models/gear_*.glb
    python blade_curve.py <glb> [<glb>]  # 指定文件
"""
import json
import os
import struct
import sys

import numpy as np

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

MODELS = r"D:\WebGames\WILDLANDS\mh-wildlands\src\assets\models"
# 刃段范围（和 hunterRig.js 里各类型的 bladeStart/bladeEnd 一致）
RANGE = {"gs": (0.35, 1.85), "ls": (0.30, 1.95), "db": (0.18, 0.82)}


def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    length = struct.unpack_from("<I", data, 8)[0]
    off = 12
    js, binbuf = None, b""
    while off < length:
        clen, ctype = struct.unpack_from("<I4s", data, off)
        chunk = data[off + 8:off + 8 + clen]
        if ctype == b"JSON":
            js = json.loads(chunk.decode("utf-8"))
        elif ctype == b"BIN\x00":
            binbuf = chunk
        off += 8 + clen
    return js, binbuf


def positions(js, binbuf):
    """把所有网格的顶点取出来（忽略节点变换：转换管线已经烘焙进顶点）"""
    out = []
    for mesh in js.get("meshes", []):
        for prim in mesh["primitives"]:
            a = js["accessors"][prim["attributes"]["POSITION"]]
            bv = js["bufferViews"][a["bufferView"]]
            nc = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
            dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a["componentType"]]
            start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
            stride = bv.get("byteStride") or (np.dtype(dt).itemsize * nc)
            raw = np.frombuffer(binbuf, dtype=np.uint8, count=stride * (a["count"] - 1) + np.dtype(dt).itemsize * nc,
                                offset=start)
            if stride == np.dtype(dt).itemsize * nc:
                arr = raw.view(dt).reshape(a["count"], nc)
            else:
                arr = np.stack([raw[i * stride:i * stride + np.dtype(dt).itemsize * nc].view(dt)
                                for i in range(a["count"])])
            out.append(np.asarray(arr, dtype=np.float32)[:, :3])
    return np.concatenate(out) if out else np.zeros((0, 3), np.float32)


def analyse(path, kind):
    js, binbuf = read_glb(path)
    P = positions(js, binbuf)
    if len(P) == 0:
        return None
    y0, y1 = RANGE[kind]
    lo, hi = float(P[:, 1].min()), float(P[:, 1].max())
    # 刃段按模型实际高度映射到 RANGE（转换后护手在 bladeStart、剑尖在 bladeEnd）
    m = (P[:, 1] >= y0) & (P[:, 1] <= y1)
    B = P[m]
    if len(B) < 50:
        return None
    n = 14
    edges = np.linspace(y0, y1, n + 1)
    cz, wz, cx = [], [], []
    for i in range(n):
        s = B[(B[:, 1] >= edges[i]) & (B[:, 1] < edges[i + 1])]
        if len(s) < 5:
            cz.append(np.nan); wz.append(np.nan); cx.append(np.nan)
            continue
        cz.append(float((s[:, 2].max() + s[:, 2].min()) / 2))
        wz.append(float(s[:, 2].max() - s[:, 2].min()))
        cx.append(float(s[:, 0].max() - s[:, 0].min()))
    cz = np.array(cz); wz = np.array(wz); cx = np.array(cx)
    ok = ~np.isnan(cz)
    yc = (edges[:-1] + edges[1:]) / 2
    # 刀尖相对刀根的 Z 偏移（用前 1/4 与后 1/4 的平均，避免护手干扰）
    q = max(2, n // 4)
    base = np.nanmean(cz[:q]); tip = np.nanmean(cz[-q:])
    off = tip - base
    wmean = float(np.nanmean(wz))
    tmean = float(np.nanmean(cx))
    if abs(off) < 0.12 * wmean:
        verdict = "近似直刃，判断不了"
    elif off < 0:
        verdict = "方向正确（刀尖朝刀背）"
    else:
        verdict = "拿反了（刀尖朝刃口侧）"
    return {
        "file": os.path.basename(path), "kind": kind,
        "y": (round(lo, 2), round(hi, 2)),
        "width_z": round(wmean, 3), "thick_x": round(tmean, 3),
        "tip_dz": round(float(off), 4), "verdict": verdict,
    }


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    if args:
        files = args
    else:
        files = sorted(os.path.join(MODELS, f) for f in os.listdir(MODELS)
                       if f.startswith("gear_") and f.endswith(".glb")
                       and f.split("_")[1][:2] in ("gs", "ls", "db"))
    for f in files:
        base = os.path.basename(f)
        kind = base.split("_")[1][:2]
        r = analyse(f, kind)
        if not r:
            print("%-18s 读不到刃段" % base)
            continue
        print("%-18s %-3s 刃宽Z %.3f 厚X %.3f  刀尖Z偏移 %+.4f  %s"
              % (r["file"], r["kind"], r["width_z"], r["thick_x"], r["tip_dz"], r["verdict"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
