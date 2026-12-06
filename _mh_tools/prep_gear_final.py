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

TEX_SIZE = {"base": 512, "other": 512}        # 武器：basecolor 512 / 法线 512
TEX_SIZE_ARMOR = {"base": 512, "other": 256}   # 护甲部件小一点，省体积
USE_DESIGN = "--design" in sys.argv            # 用正面设定图做投影贴图
NO_NORMAL = "--nonormal" in sys.argv          # 只留 basecolor，不要法线贴图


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


def load_design(gid):
    """取 AI 生成的正面设定图，裁到物体范围。返回 (PIL 图像, 原始像素 bbox)"""
    from PIL import Image
    p = os.path.join(SRC, "%s_front.png" % gid)
    if not os.path.exists(p):
        return None, None
    im = Image.open(p).convert("RGB")
    a = np.asarray(im, dtype=np.float32) / 255.0
    mask = (1.0 - a.min(axis=2)) > 0.06          # 非白 = 物体
    ys, xs = np.where(mask)
    if len(xs) == 0:
        return None, None
    pad = 4
    x0 = max(0, int(xs.min()) - pad); x1 = min(im.size[0], int(xs.max()) + pad)
    y0 = max(0, int(ys.min()) - pad); y1 = min(im.size[1], int(ys.max()) + pad)
    return im.crop((x0, y0, x1, y1)), (x0, y0, x1, y1)


def design_uv(P, gid):
    """把设定图按正面投影贴到模型上：模型 Y = 图的竖直方向，模型 Z = 图的水平方向"""
    im, bbox = load_design(gid)
    if im is None:
        return None, None
    zmin, zmax = float(P[:, 2].min()), float(P[:, 2].max())
    ymin, ymax = float(P[:, 1].min()), float(P[:, 1].max())
    if zmax - zmin < 1e-5 or ymax - ymin < 1e-5:
        return None, None
    u = (P[:, 2] - zmin) / (zmax - zmin)
    v = (P[:, 1] - ymin) / (ymax - ymin)
    UV = np.stack([u, v], axis=1).astype(np.float32)
    return im, UV


def shrink_image(raw, size, as_png=False, normal=False):
    img = Image.open(BytesIO(raw)).convert("RGB")
    if normal:
        # 法线贴图的图集空隙是黑的（0,0,0），当成法线就是"光从背面来"→ 表面发黑出条纹。
        # 切线空间法线的 Z 分量恒 ≥ 0，所以 Z 很小的像素一定是背景，填成中性法线 (0.5,0.5,1)。
        a = np.asarray(img, dtype=np.float32) / 255.0
        bg = a[:, :, 2] < 0.30
        if bg.any():
            a[bg] = np.array([0.5, 0.5, 1.0], dtype=np.float32)
            img = Image.fromarray((a * 255).astype(np.uint8), "RGB")
    if max(img.size) > size:
        img = img.resize((size, size), Image.LANCZOS)
    buf = BytesIO()
    if as_png:
        img.save(buf, format="PNG", optimize=True)
        return buf.getvalue(), "image/png"
    img.save(buf, format="JPEG", quality=86, optimize=True)
    return buf.getvalue(), "image/jpeg"


def build_glb(path, P, N, UV, I, images, with_normal=True):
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
    # 顶点数 < 65536 时索引用 uint16，体积省一半
    if len(P) < 65536:
        idx = push(I.reshape(-1), 5123, "SCALAR")
    else:
        idx = push(I.reshape(-1), 5125, "SCALAR")
    prims.append({"attributes": attrs, "indices": idx, "mode": 4, "material": 0})

    img_views = []
    for raw, mime in images:
        _add(raw)
        img_views.append(len(views) - 1)

    # 只保留 basecolor + 法线两张贴图：ORM（AO/粗糙/金属）改成常数，
    # 省体积而且对这种低模装备观感没影响
    mat = {
        "pbrMetallicRoughness": {
            "baseColorTexture": {"index": 0, "texCoord": 0},
            "metallicFactor": 0.15, "roughnessFactor": 0.72,
        },
        "doubleSided": True,
    }
    n_img = 2 if with_normal else 1
    if with_normal:
        mat["normalTexture"] = {"index": 1, "texCoord": 0, "scale": 1.0}
    js = {
        "asset": {"version": "2.0", "generator": "mh-gear-final"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": prims}],
        "materials": [mat],
        "textures": [{"source": i, "sampler": 0} for i in range(min(n_img, len(img_views)))],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
        "images": [{"bufferView": v, "mimeType": m[1]} for v, m in list(zip(img_views, images))[:n_img]],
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

    # 贴图：优先用 AI 生成的正面设定图做平面投影（颜色和设计图完全一致）；
    # 没有设定图就退回重建阶段烘焙的 basecolor
    imgs = []
    ts = TEX_SIZE_ARMOR if (gid.startswith("a") and "_" in gid) else TEX_SIZE
    src_imgs = js.get("images", [])
    proj_im, proj_uv = (None, None)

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
        # 风格化加宽：现实太刀的刃只有剑长的 4%，但游戏是夸张的美术风格（大剑刃宽接近剑长的 30%），
        # 细刃直接用会在游戏里细得像针。这里把刃身（护手以上）加宽到至少 MIN_BLADE_RATIO。
        MIN_BLADE_RATIO = 0.13
        blade_m = P[:, 1] > start_y + 0.06
        if blade_m.sum() > 50:
            bw = float(P[blade_m, 2].max() - P[blade_m, 2].min())
            bh = float(P[blade_m, 1].max() - P[blade_m, 1].min())
            if bh > 1e-4 and bw / bh < MIN_BLADE_RATIO:
                f = MIN_BLADE_RATIO * bh / max(bw, 1e-6)
                t = np.clip((P[:, 1] - start_y) / 0.10, 0, 1)  # 护手附近渐变，护手本身不变形
                P[:, 2] *= (1.0 + (f - 1.0) * t)
                print("   刃太细：宽/长 %.3f → 加宽到 %.3f（×%.2f）" % (bw / bh, MIN_BLADE_RATIO, f))

    # 4) 贴图：优先用 AI 生成的正面设定图做平面投影（颜色和设计图完全一致）
    if USE_DESIGN:
        proj_im, proj_uv = design_uv(P, gid)
        if proj_im is not None:
            buf = BytesIO()
            d = proj_im.resize((ts["base"], ts["base"]), Image.LANCZOS)
            d.save(buf, format="JPEG", quality=90, optimize=True)
            imgs.append((buf.getvalue(), "image/jpeg"))
            UV = proj_uv
            print("   用正面设定图做投影贴图 %dx%d → %.0f KB" % (ts["base"], ts["base"], len(imgs[0][0]) / 1024.0))
    if not imgs:
        picks = [(0, ts["base"])] if NO_NORMAL else [(0, ts["base"]), (2, ts["other"])]
        for k, size in picks:
            if k >= len(src_imgs):
                break
            im = src_imgs[k]
            bv = js["bufferViews"][im["bufferView"]]
            raw = binbuf[bv.get("byteOffset", 0): bv.get("byteOffset", 0) + bv["byteLength"]]
            out, mime = shrink_image(raw, size, False, normal=(k == 2))
            imgs.append((out, mime))
            print("   贴图%d %s → %.0f KB" % (k, mime, len(out) / 1024.0))
    while len(imgs) < 2:
        imgs.append(imgs[-1])

    # 5) 焊接重复顶点（位置+法线+UV 相同即合并），体积能小一半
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
    build_glb(out, P, N, UV, I, imgs, with_normal=(len(imgs) > 1))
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
