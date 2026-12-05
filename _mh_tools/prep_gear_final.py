# -*- coding: utf-8 -*-
"""装备模型最终预处理：ComfyUI 产出的 Pixal3D GLB → 游戏用的 GLB

按《ComfyUI-3D生成经验.md》的思路"直接用原来的"，这里只做：
  1. **等比**缩放并对齐到猎人的握持位置（护手落在 bladeStart、剑尖落在 bladeEnd）
     —— 关键：必须等比缩放。之前只沿刃长方向拉伸，把剑压成了细条，宽长比从 0.32 掉到 0.14
  2. 绕 Y 轴转 90°，让刃的平面法线落在 X 上（和程序化武器约定一致）；只用旋转不用镜像，贴图不镜像
  3. 焊接重复顶点、去掉 TANGENT（three 可以用屏幕空间导数算切线）、缩小内嵌贴图

材质、贴图内容、UV 一律不加工，游戏里直接用 AI 烘焙的那张。

用法：
    python prep_gear_final.py gs4
    python prep_gear_final.py --all
"""
import json
import os
import struct
import sys
from io import BytesIO

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from inspect_glb import read_glb_full  # noqa: E402
from prep_gear import find_guard  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

SRC = r"H:\ComfyUI_out_gear"
DST = r"D:\WebGames\WILDLANDS\mh-wildlands\src\assets\models"

# 护甲部件的目标高度（和 hunterRig.js 的 PIECE_FIT 对应）
ARMOR_H = {"helm": 0.36, "chest": 0.44, "shoulder": 0.24, "waist": 0.36}
# 武器的刃段（判定线段，rig 里用它算命中）
WEAPON_FIT = {"gs": (0.35, 1.85), "ls": (0.30, 1.95), "db": (0.18, 0.82)}

TEX_SIZE = {"base": 512, "other": 256}


def read_accessor(js, binbuf, idx):
    a = js["accessors"][idx]
    bv = js["bufferViews"][a["bufferView"]]
    nc = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
    dt = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}[a["componentType"]]
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    arr = np.frombuffer(binbuf, dtype=dt, count=a["count"] * nc, offset=start).reshape(a["count"], nc)
    return arr.astype(np.float32)


def rot_y(deg):
    a = np.deg2rad(deg)
    c, s = np.cos(a), np.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=np.float32)


def shrink_image(raw, size, as_png=False):
    img = Image.open(BytesIO(raw)).convert("RGB")
    if max(img.size) > size:
        img = img.resize((size, size), Image.LANCZOS)
    buf = BytesIO()
    if as_png:
        img.save(buf, format="PNG", optimize=True)
        return buf.getvalue(), "image/png"
    img.save(buf, format="JPEG", quality=86, optimize=True)
    return buf.getvalue(), "image/jpeg"


def build_glb(path, P, N, UV, I, images):
    """images: [(bytes, mime)]，顺序 baseColor / metallicRoughness(+AO) / normal"""
    views, accessors, prims, chunks = [], [], [], []
    off = 0

    def _add(b):
        """按 4 字节对齐写入一个 bufferView（偏移必须算上对齐，否则后面的图像会错位）"""
        nonlocal off
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(b)})
        chunks.append(b + b"\x00" * ((4 - len(b) % 4) % 4))
        off += len(b) + ((4 - len(b) % 4) % 4)

    def push(arr, comp, typ, minmax=False):
        b = np.ascontiguousarray(arr).tobytes()
        _add(b)
        a = {"bufferView": len(views) - 1, "componentType": comp, "count": int(len(arr)), "type": typ}
        if minmax:
            a["min"] = arr.min(0).tolist()
            a["max"] = arr.max(0).tolist()
        accessors.append(a)
        return len(accessors) - 1

    attrs = {
        "POSITION": push(P, 5126, "VEC3", minmax=True),
        "NORMAL": push(N, 5126, "VEC3"),
        "TEXCOORD_0": push(UV, 5126, "VEC2"),
    }
    prims.append({"attributes": attrs, "indices": push(I.reshape(-1), 5125, "SCALAR"), "mode": 4, "material": 0})

    img_views = []
    for raw, mime in images:
        _add(raw)
        img_views.append(len(views) - 1)

    mat = {
        "pbrMetallicRoughness": {
            "baseColorTexture": {"index": 0, "texCoord": 0},
            "metallicRoughnessTexture": {"index": 1, "texCoord": 0},
            "metallicFactor": 1.0, "roughnessFactor": 1.0,
        },
        "occlusionTexture": {"index": 1, "texCoord": 0, "strength": 1.0},
        "normalTexture": {"index": 2, "texCoord": 0, "scale": 1.0},
        "doubleSided": True,
    }
    js = {
        "asset": {"version": "2.0", "generator": "mh-gear-final"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": prims}],
        "materials": [mat],
        "textures": [{"source": i, "sampler": 0} for i in range(len(img_views))],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
        "images": [{"bufferView": v, "mimeType": m[1]} for v, m in zip(img_views, images)],
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": 0}],
    }
    binc = b"".join(chunks)
    js["buffers"][0]["byteLength"] = len(binc)
    jb = json.dumps(js, separators=(",", ":")).encode("utf-8")
    jb += b" " * ((4 - len(jb) % 4) % 4)
    body = struct.pack("<II", len(jb), 0x4E4F534A) + jb
    body += struct.pack("<II", len(binc), 0x004E4942) + binc
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, 12 + len(body)) + body)


def process(gid):
    src = os.path.join(SRC, gid + ".pixal.glb")
    if not os.path.exists(src):
        print("跳过（还没有产出）:", gid)
        return None
    js, binbuf = read_glb_full(src)
    prim = js["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    P = read_accessor(js, binbuf, at["POSITION"])
    N = read_accessor(js, binbuf, at["NORMAL"]) if "NORMAL" in at else np.zeros_like(P)
    UV = read_accessor(js, binbuf, at["TEXCOORD_0"]) if "TEXCOORD_0" in at else None
    I = read_accessor(js, binbuf, prim["indices"]).reshape(-1, 3).astype(np.uint32)

    # 贴图：base / ORM / normal
    imgs = []
    src_imgs = js.get("images", [])
    for k, im in enumerate(src_imgs[:3]):
        bv = js["bufferViews"][im["bufferView"]]
        raw = binbuf[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]]
        size = TEX_SIZE["base"] if k == 0 else TEX_SIZE["other"]
        as_png = (k == 1)  # ORM 保留 PNG（R=AO/G=粗糙/B=金属，JPEG 会振铃）
        out, mime = shrink_image(raw, size, as_png)
        imgs.append((out, mime))
        print("   贴图%d %s → %.0f KB" % (k, mime, len(out) / 1024.0))
    while len(imgs) < 3:
        imgs.append(imgs[-1])

    # 1) 长轴转到 Y；2) 刃宽转到 Z
    ext = P.max(0) - P.min(0)
    ax = int(np.argmax(ext))
    R = np.eye(3, dtype=np.float32)
    if ax == 0:
        R = rot_y(90)
    elif ax == 2:
        R = rot_y(-90)
    P = P @ R.T
    N = N @ R.T
    if float(P[:, 0].max() - P[:, 0].min()) > float(P[:, 2].max() - P[:, 2].min()):
        R2 = rot_y(90)
        P = P @ R2.T
        N = N @ R2.T
        R = R2 @ R

    # 3) 等比缩放 + 对齐（关键：必须等比，之前只沿刃长拉伸把剑压成了细条）
    k = 1.0
    if gid.startswith("a") and "_" in gid:
        piece = gid.split("_")[1]
        h = ARMOR_H.get(piece, 0.36)
        k = h / float(P[:, 1].max() - P[:, 1].min())
        P[:, 1] -= (P[:, 1].min() + P[:, 1].max()) / 2
        P *= k
    else:
        kind = gid[:2]
        if kind not in WEAPON_FIT:
            print("跳过（不认识的武器类型）:", gid)
            return None
        start_y, end_y = WEAPON_FIT[kind]
        lo, hi = float(P[:, 1].min()), float(P[:, 1].max())
        guard, _ = find_guard(P, 1)
        if guard - lo > hi - guard:      # 剑尖在 -Y → 绕 X 转 180°（刚体，贴图仍贴合）
            Rx = np.array([[1, 0, 0], [0, -1, 0], [0, 0, -1]], dtype=np.float32)
            P = P @ Rx.T
            N = N @ Rx.T
            R = Rx @ R
            guard = -guard
            lo, hi = -hi, -lo
        k = (end_y - start_y) / (hi - guard)
        P[:, 1] = P[:, 1] * k + (start_y - guard * k)
        P[:, 0] *= k
        P[:, 2] *= k
        m = np.abs(P[:, 1] - start_y) < 0.12 * k
        if m.any():
            P[:, 0] -= (P[m, 0].max() + P[m, 0].min()) / 2
            P[:, 2] -= (P[m, 2].max() + P[m, 2].min()) / 2

    # 4) 焊接重复顶点（位置+法线+UV 相同即合并），体积能小一半
    if UV is None:
        UV = np.zeros((len(P), 2), dtype=np.float32)
    key = np.concatenate([P, N, UV], axis=1)
    uniq, inv = np.unique(np.round(key, 5), axis=0, return_inverse=True)
    inv = inv.reshape(-1)
    before = len(P)
    P = uniq[:, :3].copy()
    N = uniq[:, 3:6].copy()
    UV = uniq[:, 6:8].copy()
    I = inv[I].astype(np.uint32)

    out = os.path.join(DST, "gear_" + gid + ".glb")
    os.makedirs(DST, exist_ok=True)
    build_glb(out, P, N, UV, I, imgs)
    print("  %s  三角 %d  顶点 %d→%d  等比 %.3f  宽 %.3f  长 %.3f  →  %.0f KB"
          % (gid, len(I), before, len(P), k,
             float(P[:, 2].max() - P[:, 2].min()), float(P[:, 1].max() - P[:, 1].min()),
             os.path.getsize(out) / 1024.0))
    return out


def main():
    ids = [a for a in sys.argv[1:] if not a.startswith("-")]
    if not ids:
        ids = sorted(f[:-10] for f in os.listdir(SRC) if f.endswith(".pixal.glb"))
    for gid in ids:
        print("===", gid)
        process(gid)
    return 0


if __name__ == "__main__":
    sys.exit(main())
