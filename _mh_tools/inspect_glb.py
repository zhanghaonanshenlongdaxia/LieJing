# -*- coding: utf-8 -*-
"""GLB 读写小工具 + 预览渲染（路线图阶段 4 用）。

没有 trimesh，所以这里自己解析 GLB（JSON chunk + BIN chunk），只处理 POSITION / NORMAL / COLOR_0 / 索引，
Hunyuan3D 导出的 GLB 正好只有这些。渲染用 PIL 画家算法画三视图，方便肉眼判断模型质量。

用法：
    python inspect_glb.py <in.glb> [out.png] [--profile]
"""
import json
import struct
import sys

import numpy as np
from PIL import Image, ImageDraw

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

_CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
_NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, ver, length = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF", "不是 GLB"
    off = 12
    js = None
    binbuf = b""
    while off < length:
        clen, ctype = struct.unpack_from("<I4s", data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == b"JSON":
            js = json.loads(chunk.decode("utf-8"))
        elif ctype == b"BIN\x00":
            binbuf = chunk
        off += 8 + clen

    def acc(i):
        a = js["accessors"][i]
        bv = js["bufferViews"][a["bufferView"]]
        dt = np.dtype(_CT[a["componentType"]])
        nc = _NC[a["type"]]
        start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = bv.get("byteStride", 0)
        if stride and stride != dt.itemsize * nc:
            raw = np.frombuffer(binbuf, dtype=np.uint8, count=stride * a["count"], offset=start)
            raw = raw.reshape(a["count"], stride)[:, : dt.itemsize * nc].copy()
            arr = raw.view(dt).reshape(a["count"], nc)
        else:
            arr = np.frombuffer(binbuf, dtype=dt, count=a["count"] * nc, offset=start).reshape(a["count"], nc)
        return arr

    pos, nrm, col, idx = [], [], [], []
    base = 0
    for mesh in js.get("meshes", []):
        for prim in mesh["primitives"]:
            p = acc(prim["attributes"]["POSITION"]).astype(np.float32)
            n = acc(prim["attributes"]["NORMAL"]).astype(np.float32) if "NORMAL" in prim["attributes"] else None
            c = acc(prim["attributes"]["COLOR_0"]).astype(np.float32) if "COLOR_0" in prim["attributes"] else None
            ii = acc(prim["indices"]).astype(np.uint32).reshape(-1, 3) if "indices" in prim else None
            pos.append(p)
            nrm.append(n)
            col.append(c)
            if ii is not None:
                idx.append(ii + base)
            base += len(p)
    P = np.concatenate(pos, 0)
    N = np.concatenate(nrm, 0) if nrm and all(x is not None for x in nrm) else None
    C = np.concatenate(col, 0) if col and all(x is not None for x in col) else None
    I = np.concatenate(idx, 0) if idx else None
    return P, N, I, C


def write_glb(path, parts):
    """写一个最小 GLB。parts 是 [(P, N, I, C, UV)] 的列表，每个元素是一个 primitive；C / UV 可为 None"""
    if isinstance(parts, tuple):
        parts = [parts + (None, None)]
    views, accessors, prims, chunks = [], [], [], []
    off = 0

    def push(arr, comp, typ, minmax=False):
        nonlocal off
        b = arr.tobytes()
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(b)})
        off += len(b)
        chunks.append(b)
        a = {"bufferView": len(views) - 1, "componentType": comp, "count": int(len(arr)), "type": typ}
        if minmax:
            a["min"] = arr.min(0).tolist()
            a["max"] = arr.max(0).tolist()
        accessors.append(a)
        return len(accessors) - 1

    for part in parts:
        P, N, I, C = part[0], part[1], part[2], part[3]
        UV = part[4] if len(part) > 4 else None
        P = np.ascontiguousarray(P, dtype=np.float32)
        N = np.ascontiguousarray(N, dtype=np.float32)
        I = np.ascontiguousarray(I, dtype=np.uint32)
        attrs = {"POSITION": push(P, 5126, "VEC3", minmax=True), "NORMAL": push(N, 5126, "VEC3")}
        if C is not None:
            attrs["COLOR_0"] = push(np.ascontiguousarray(C, dtype=np.float32), 5126, "VEC3")
        if UV is not None:
            attrs["TEXCOORD_0"] = push(np.ascontiguousarray(UV, dtype=np.float32), 5126, "VEC2")
        prims.append({"attributes": attrs, "indices": push(I.reshape(-1), 5125, "SCALAR"), "mode": 4})
    binc = b"".join(chunks)
    while len(binc) % 4:
        binc += b"\x00"
    js = {
        "asset": {"version": "2.0", "generator": "mh-3d"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": prims}],
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": len(binc)}],
    }
    jb = json.dumps(js, separators=(",", ":")).encode("utf-8")
    while len(jb) % 4:
        jb += b" "
    total = 12 + 8 + len(jb) + 8 + len(binc)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<I4s", len(jb), b"JSON"))
        f.write(jb)
        f.write(struct.pack("<I4s", len(binc), b"BIN\x00"))
        f.write(binc)


def render(P, I, path, size=480):
    """三视图：正视图（沿 -Z 看）、侧视图（沿 -X 看）、俯视图（沿 -Y 看）"""
    views = [
        ("front", np.array([[1, 0, 0], [0, 1, 0], [0, 0, 1]], dtype=np.float32)),
        ("side", np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]], dtype=np.float32)),
        ("top", np.array([[1, 0, 0], [0, 0, 1], [0, 1, 0]], dtype=np.float32)),
    ]
    img = Image.new("RGB", (size * 3, size), (24, 26, 30))
    dr = ImageDraw.Draw(img)
    c = (P.min(0) + P.max(0)) / 2
    span = float((P.max(0) - P.min(0)).max()) * 1.08
    tri = P[I]
    fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    fn = fn / np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-9)
    sc = size / span
    for vi, (name, R) in enumerate(views):
        ox = vi * size
        q = (tri - c) @ R.T
        n = fn @ R.T
        shade = np.clip(0.25 + 0.75 * np.abs(n[:, 2]), 0, 1)
        order = np.argsort(q[:, :, 2].mean(1))
        for t in order:
            pts = [(ox + size / 2 + q[t, k, 0] * sc, size / 2 - q[t, k, 1] * sc) for k in range(3)]
            g = int(60 + 170 * shade[t])
            dr.polygon(pts, fill=(g, g, int(g * 0.95)))
        dr.text((ox + 8, 8), name, fill=(230, 230, 230))
    img.save(path)


def profile(P, bins=26):
    """沿最长轴打印各段的截面范围，用来定位护手 / 握柄（给材质分组用）"""
    ax = int(np.argmax(P.max(0) - P.min(0)))
    o = [i for i in range(3) if i != ax]
    lo, hi = P[:, ax].min(), P[:, ax].max()
    print("主轴 %s  范围 %.3f .. %.3f" % ("XYZ"[ax], lo, hi))
    edges = np.linspace(lo, hi, bins + 1)
    for b in range(bins):
        m = (P[:, ax] >= edges[b]) & (P[:, ax] <= edges[b + 1])
        if not m.any():
            continue
        s = P[m]
        print("  %+.3f..%+.3f  %s %+.3f..%+.3f  %s %+.3f..%+.3f  点 %d"
              % (edges[b], edges[b + 1], "XYZ"[o[0]], s[:, o[0]].min(), s[:, o[0]].max(),
                 "XYZ"[o[1]], s[:, o[1]].min(), s[:, o[1]].max(), int(m.sum())))


def read_glb_full(path):
    """返回 (json, binbuf)：给需要贴图 / 材质信息的场合用"""
    with open(path, "rb") as f:
        data = f.read()
    magic, ver, length = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF", "不是 GLB"
    off = 12
    js = None
    binbuf = b""
    while off < length:
        clen, ctype = struct.unpack_from("<I4s", data, off)
        chunk = data[off + 8: off + 8 + clen]
        if ctype == b"JSON":
            js = json.loads(chunk.decode("utf-8"))
        elif ctype == b"BIN\x00":
            binbuf = chunk
        off += 8 + clen
    return js, binbuf


def read_mesh_with_uv(path):
    """带贴图的网格：返回 dict(P,N,I,C,UV,material,image,mime)

    只处理"单个 primitive + 一张 baseColor 贴图"这种最常见的形态（ComfyUI SaveGLB 的输出）。
    """
    js, binbuf = read_glb_full(path)

    def acc(i):
        a = js["accessors"][i]
        bv = js["bufferViews"][a["bufferView"]]
        dt = np.dtype(_CT[a["componentType"]])
        nc = _NC[a["type"]]
        start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = bv.get("byteStride", 0)
        if stride and stride != dt.itemsize * nc:
            raw = np.frombuffer(binbuf, dtype=np.uint8, count=stride * a["count"], offset=start)
            raw = raw.reshape(a["count"], stride)[:, : dt.itemsize * nc].copy()
            arr = raw.view(dt).reshape(a["count"], nc)
        else:
            arr = np.frombuffer(binbuf, dtype=dt, count=a["count"] * nc, offset=start).reshape(a["count"], nc)
        return arr

    prim = js["meshes"][0]["primitives"][0]
    at = prim["attributes"]
    out = {
        "P": acc(at["POSITION"]).astype(np.float32),
        "N": acc(at["NORMAL"]).astype(np.float32) if "NORMAL" in at else None,
        "C": acc(at["COLOR_0"]).astype(np.float32) if "COLOR_0" in at else None,
        "UV": acc(at["TEXCOORD_0"]).astype(np.float32) if "TEXCOORD_0" in at else None,
        "I": acc(prim["indices"]).astype(np.uint32).reshape(-1, 3) if "indices" in prim else None,
        "material": None,
        "image": None,
        "mime": "image/png",
    }
    if "material" in prim:
        mat = js["materials"][prim["material"]]
        out["material"] = mat
        bct = (mat.get("pbrMetallicRoughness") or {}).get("baseColorTexture")
        if bct is not None:
            tex = js["textures"][bct["index"]]
            src = tex.get("source")
            if src is None and "extensions" in tex:
                src = tex["extensions"]["KHR_texture_basisu"]["source"]
            img = js["images"][src]
            if "bufferView" in img:
                bv = js["bufferViews"][img["bufferView"]]
                off = bv.get("byteOffset", 0)
                out["image"] = binbuf[off: off + bv["byteLength"]]
            if img.get("mimeType"):
                out["mime"] = img["mimeType"]
    return out


def write_glb_textured(path, P, N, I, UV, image_bytes, mime="image/jpeg", material_extra=None):
    """写一个带单张 baseColor 贴图的 GLB（贴图放 BIN chunk）"""
    views, accessors, chunks, prims = [], [], [], []
    off = 0

    def push(arr, comp, typ, minmax=False):
        nonlocal off
        b = np.ascontiguousarray(arr).tobytes()
        views.append({"buffer": 0, "byteOffset": off, "byteLength": len(b)})
        off += len(b)
        chunks.append(b)
        a = {"bufferView": len(views) - 1, "componentType": comp, "count": int(len(arr)), "type": typ}
        if minmax:
            a["min"] = arr.min(0).tolist()
            a["max"] = arr.max(0).tolist()
        accessors.append(a)
        return len(accessors) - 1

    P = np.ascontiguousarray(P, dtype=np.float32)
    N = np.ascontiguousarray(N, dtype=np.float32)
    I = np.ascontiguousarray(I, dtype=np.uint32)
    attrs = {"POSITION": push(P, 5126, "VEC3", minmax=True), "NORMAL": push(N, 5126, "VEC3")}
    if UV is not None:
        attrs["TEXCOORD_0"] = push(np.ascontiguousarray(UV, dtype=np.float32), 5126, "VEC2")
    prim_idx = len(prims)
    prims.append({"attributes": attrs, "indices": push(I.reshape(-1), 5125, "SCALAR"), "mode": 4, "material": 0})
    b = image_bytes
    views.append({"buffer": 0, "byteOffset": off, "byteLength": len(b)})
    off += len(b)
    chunks.append(b)
    img_view_idx = len(views) - 1
    mat = {"pbrMetallicRoughness": {"baseColorTexture": {"index": 0}, "metallicFactor": 0.0, "roughnessFactor": 0.85}}
    if material_extra:
        mat.update(material_extra)
    js = {
        "asset": {"version": "2.0", "generator": "mh-3d-tex"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0}],
        "meshes": [{"primitives": prims}],
        "materials": [mat],
        "textures": [{"source": 0, "sampler": 0}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
        "images": [{"bufferView": img_view_idx, "mimeType": mime}],
        "accessors": accessors,
        "bufferViews": views,
        "buffers": [{"byteLength": 0}],
    }
    binc = b"".join(chunks)
    while len(binc) % 4:
        binc += b"\x00"
    js["buffers"][0]["byteLength"] = len(binc)
    jb = json.dumps(js, separators=(",", ":")).encode("utf-8")
    while len(jb) % 4:
        jb += b" "
    total = 12 + 8 + len(jb) + 8 + len(binc)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<I4s", len(jb), b"JSON"))
        f.write(jb)
        f.write(struct.pack("<I4s", len(binc), b"BIN\x00"))
        f.write(binc)


def main():
    src = sys.argv[1]
    out = sys.argv[2] if len(sys.argv) > 2 and not sys.argv[2].startswith("-") else src.rsplit(".", 1)[0] + "_preview.png"
    P, N, I, C = read_glb(src)
    print("顶点 %d  三角形 %d  法线 %s  顶点色 %s"
          % (len(P), len(I) if I is not None else 0, "有" if N is not None else "无", "有" if C is not None else "无"))
    print("包围盒 min %s max %s" % (np.round(P.min(0), 3).tolist(), np.round(P.max(0), 3).tolist()))
    print("尺寸 %s" % np.round(P.max(0) - P.min(0), 3).tolist())
    if "--profile" in sys.argv:
        profile(P)
    render(P, I, out)
    print("预览", out)


if __name__ == "__main__":
    main()
