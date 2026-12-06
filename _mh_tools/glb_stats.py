# -*- coding: utf-8 -*-
"""统计一批 GLB：三角面数、网格数、材质、贴图、包围盒（给后续优化和分配用）。"""
import json
import os
import struct
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass


def read_glb_json(path):
    with open(path, "rb") as f:
        data = f.read(64)
    length = struct.unpack_from("<I", data, 8)[0]
    with open(path, "rb") as f:
        f.seek(12)
        clen, ctype = struct.unpack_from("<I4s", f.read(8))
        if ctype != b"JSON":
            return None, None
        js = json.loads(f.read(clen).decode("utf-8"))
        bin_len = None
        try:
            blen, btype = struct.unpack_from("<I4s", f.read(8))
            if btype == b"BIN\x00":
                bin_len = blen
        except Exception:
            pass
    return js, bin_len


def summarize(path):
    js, bin_len = read_glb_json(path)
    if js is None:
        return None
    tris = 0
    verts = 0
    meshes = 0
    for m in js.get("meshes", []):
        meshes += 1
        for p in m.get("primitives", []):
            idx = p.get("indices")
            pos = p.get("attributes", {}).get("POSITION")
            if pos is not None:
                verts += js["accessors"][pos].get("count", 0)
            if idx is not None:
                tris += js["accessors"][idx].get("count", 0) // 3
            elif pos is not None:
                tris += js["accessors"][pos].get("count", 0) // 3
    mats = []
    for m in js.get("materials", []):
        pbr = m.get("pbrMetallicRoughness", {}) or {}
        base = pbr.get("baseColorTexture")
        mr = pbr.get("metallicRoughnessTexture")
        nm = m.get("normalTexture")
        tex = [t.get("name") for t in js.get("textures", [])]
        mats.append({
            "name": m.get("name"),
            "base": tex[base["index"]] if base and base.get("index") is not None and base["index"] < len(tex) else None,
            "mr": tex[mr["index"]] if mr and mr.get("index") is not None and mr["index"] < len(tex) else None,
            "normal": tex[nm["index"]] if nm and nm.get("index") is not None and nm["index"] < len(tex) else None,
            "metal": pbr.get("metallicFactor"),
            "rough": pbr.get("roughnessFactor"),
        })
    imgs = []
    for i in js.get("images", []):
        imgs.append(i.get("mimeType") or i.get("uri"))
    nodes = len(js.get("nodes", []))
    return {"meshes": meshes, "verts": verts, "tris": tris, "nodes": nodes,
            "mats": len(mats), "imgs": imgs, "bin": bin_len, "matlist": mats}


def main():
    files = sys.argv[1:]
    if not files:
        print("用法: python glb_stats.py <glb> [...]")
        return 1
    for p in files:
        s = summarize(p)
        name = os.path.basename(p)
        if not s:
            print("%-34s 读取失败" % name)
            continue
        mb = os.path.getsize(p) / 1048576.0
        imgs = [x for x in s["imgs"] if x]
        print("%-34s 网格%-3d 顶点%-8d 三角%-8d 材质%-3d 贴图%d(%s) 文件%.1fMB"
              % (name, s["meshes"], s["verts"], s["tris"], s["mats"], len(imgs),
                 ",".join(sorted(set(str(x).split("/")[-1] for x in imgs)))[:60], mb))
    return 0


if __name__ == "__main__":
    sys.exit(main())
