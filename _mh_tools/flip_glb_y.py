# -*- coding: utf-8 -*-
"""把 GLB 绕 Y 轴转 180°（原地改顶点/法线/切线，不动贴图和拓扑）。

用途：Meshy 导出的太刀有的刀尖朝刃口侧弯，和游戏约定（刃口朝 +Z、刀尖朝 -Z 刀背侧）相反，
转 180° 后刃口就落在凸侧。绕 Y 轴转是刚体旋转，三角形绕序不用翻，护手/刀尖的 Y 位置也不变。

用法:
    python flip_glb_y.py <glb> [<glb> ...]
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

NC = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}
DT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16, 5121: np.uint8}


def read_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    length = struct.unpack_from("<I", data, 8)[0]
    off = 12
    js, binbuf, chunks = None, b"", []
    while off < length:
        clen, ctype = struct.unpack_from("<I4s", data, off)
        chunk = data[off + 8:off + 8 + clen]
        chunks.append((ctype, chunk))
        if ctype == b"JSON":
            js = json.loads(chunk.decode("utf-8"))
        elif ctype == b"BIN\x00":
            binbuf = bytearray(chunk)
        off += 8 + clen
    return js, binbuf, chunks


def write_glb(path, js, binbuf):
    jb = json.dumps(js, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    jb += b" " * ((4 - len(jb) % 4) % 4)
    bb = bytes(binbuf)
    bb += b"\x00" * ((4 - len(bb) % 4) % 4)
    total = 12 + 8 + len(jb) + 8 + len(bb)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<I4s", len(jb), b"JSON"))
        f.write(jb)
        f.write(struct.pack("<I4s", len(bb), b"BIN\x00"))
        f.write(bb)


def flip_accessor(js, binbuf, idx, comps):
    a = js["accessors"][idx]
    bv = js["bufferViews"][a["bufferView"]]
    nc = NC[a["type"]]
    dt = np.dtype(DT[a["componentType"]])
    start = bv.get("byteOffset", 0) + a.get("byteOffset", 0)
    stride = bv.get("byteStride") or (dt.itemsize * nc)
    for i in range(a["count"]):
        o = start + i * stride
        v = np.frombuffer(bytes(binbuf[o:o + dt.itemsize * nc]), dtype=dt).copy()
        if nc >= 3:
            v[0] = -v[0]   # x
            v[2] = -v[2]   # z
        binbuf[o:o + dt.itemsize * nc] = v.tobytes()
    # 包围盒要跟着改，否则 three.js 的剔除会用旧范围
    if "min" in a and "max" in a and nc >= 3:
        mn, mx = list(a["min"]), list(a["max"])
        a["min"] = [-mx[0]] + mn[1:2] + [-mx[2]] + mn[3:]
        a["max"] = [-mn[0]] + mx[1:2] + [-mn[2]] + mx[3:]


def flip(path):
    js, binbuf, _ = read_glb(path)
    seen = set()
    for mesh in js.get("meshes", []):
        for prim in mesh["primitives"]:
            for key in ("POSITION", "NORMAL", "TANGENT"):
                idx = prim["attributes"].get(key)
                if idx is None or idx in seen:
                    continue
                seen.add(idx)
                flip_accessor(js, binbuf, idx, key)
    write_glb(path, js, binbuf)
    return len(seen)


def main():
    files = [a for a in sys.argv[1:] if not a.startswith("-")]
    if not files:
        print("用法: python flip_glb_y.py <glb> [...]")
        return 1
    for f in files:
        if not os.path.exists(f):
            print("!! 不存在:", f)
            return 1
        n = flip(f)
        print("已绕 Y 轴转 180°：%s（改写 %d 个顶点属性）" % (os.path.basename(f), n))
    return 0


if __name__ == "__main__":
    sys.exit(main())
