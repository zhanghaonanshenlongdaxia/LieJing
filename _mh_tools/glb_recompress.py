# -*- coding: utf-8 -*-
"""GLB 后处理：把内嵌的 PNG 贴图换成 JPEG 并缩到指定尺寸。

为什么要这一步：three 的 GLTFExporter 导出时会把贴图重新编码成 PNG，
一张 1024² 的 PNG 就有 2.4 MB，一个装备直接 2.7 MB，30 件就 80 MB，超包体上限。
这里把 PNG 重编码成 JPEG（质量 85）并缩到 512/256，通常能压到原来的 1/10。

用法:
    python glb_recompress.py <in.glb> <out.glb> [--base=512] [--normal=512] [--orm=256] [--q=85]

判定哪张图是什么角色：看材质里引用的贴图槽位
  baseColorTexture -> base, metallicRoughnessTexture -> orm, normalTexture -> normal
"""
import io
import json
import os
import struct
import sys

from PIL import Image

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass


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


def write_glb(path, js, binbuf):
    js = json.loads(json.dumps(js))  # 深拷贝
    pad = (4 - len(binbuf) % 4) % 4
    binbuf = binbuf + b"\x00" * pad
    js["buffers"][0]["byteLength"] = len(binbuf)
    js_bytes = json.dumps(js, separators=(",", ":")).encode("utf-8")
    jpad = (4 - len(js_bytes) % 4) % 4
    js_bytes = js_bytes + b" " * jpad
    total = 12 + 8 + len(js_bytes) + 8 + len(binbuf)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<I4s", len(js_bytes), b"JSON"))
        f.write(js_bytes)
        f.write(struct.pack("<I4s", len(binbuf), b"BIN\x00"))
        f.write(binbuf)


def role_of_image(js, img_index):
    """返回这张图的角色：base / normal / orm / None"""
    roles = {}
    for mat in js.get("materials", []):
        pbr = mat.get("pbrMetallicRoughness", {}) or {}
        for slot, role in (("baseColorTexture", "base"), ("metallicRoughnessTexture", "orm")):
            t = pbr.get(slot)
            if t and t.get("index") is not None:
                tex = js["textures"][t["index"]]
                if "source" in tex:
                    roles.setdefault(tex["source"], role)
        nt = mat.get("normalTexture")
        if nt and nt.get("index") is not None:
            tex = js["textures"][nt["index"]]
            if "source" in tex:
                roles.setdefault(tex["source"], "normal")
    return roles.get(img_index)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    src, dst = args[0], args[1]
    sizes = {"base": 512, "normal": 512, "orm": 256}
    q = 85
    for a in sys.argv[1:]:
        if a.startswith("--base="):
            sizes["base"] = int(a.split("=")[1])
        elif a.startswith("--normal="):
            sizes["normal"] = int(a.split("=")[1])
        elif a.startswith("--orm="):
            sizes["orm"] = int(a.split("=")[1])
        elif a.startswith("--q="):
            q = int(a.split("=")[1])

    js, binbuf = read_glb(src)
    if not js:
        print("不是 GLB")
        return 1

    # 1) 重编码贴图：得到 每个 image index -> (bytes, mime)
    new_img = {}
    for i, img in enumerate(js.get("images", [])):
        bv = img.get("bufferView")
        if bv is None:
            continue
        view = js["bufferViews"][bv]
        start = view.get("byteOffset", 0)
        raw = binbuf[start:start + view["byteLength"]]
        role = role_of_image(js, i)
        try:
            im = Image.open(io.BytesIO(raw)).convert("RGB")
        except Exception as e:
            print("跳过图片 %d：%s" % (i, e))
            continue
        target = sizes.get(role)
        if target and max(im.size) > target:
            im = im.resize((target, target), Image.LANCZOS)
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=q, optimize=True)
        new_img[bv] = buf.getvalue()
        img["mimeType"] = "image/jpeg"
        print("图片 %d (%s) %s -> %s  %d KB" % (i, role or "?", im.size, "jpeg", len(new_img[bv]) // 1024))

    # 2) 重建 BIN chunk（图片长度变了，bufferView 的 byteOffset 要重排）
    views = js["bufferViews"]
    newbuf = bytearray()
    for idx, view in enumerate(views):
        start = view.get("byteOffset", 0)
        length = view["byteLength"]
        if idx in new_img:
            data = new_img[idx]
            view["byteLength"] = len(data)
        else:
            data = binbuf[start:start + length]
        while len(newbuf) % 4:
            newbuf.append(0)
        view["byteOffset"] = len(newbuf)
        newbuf.extend(data)
    js["bufferViews"] = views

    write_glb(dst, js, bytes(newbuf))
    before = os.path.getsize(src) / 1024.0
    after = os.path.getsize(dst) / 1024.0
    print("%s  %.0f KB -> %s  %.0f KB" % (os.path.basename(src), before, os.path.basename(dst), after))
    return 0


if __name__ == "__main__":
    sys.exit(main())
