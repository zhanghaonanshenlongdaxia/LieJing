# -*- coding: utf-8 -*-
"""把外部 GLB 资产（Meshy 导出）转成游戏就绪的 GLB。

做的事（和 convert_fbx.py 同一套逻辑，只是入口换成 GLB）：
  1. 贴图：从 GLB 里抽出 basecolor / metallicRoughness / normal，
     压成 base.jpg(1024) + normal.jpg(1024) + orm.jpg(512, R=AO G=粗糙 B=金属)
  2. 网格：体素聚类预降面 + QEM 精修到目标面数
  3. 朝向：长轴转到 Y；护甲件按 PIECE_FIT 的高度等比缩放并居中
  4. 导出 GLB（贴图内嵌）

用法:
    python convert_glb.py <源glb> <输出glb> --helm|--chest|--shoulder|--waist [--faces=8000]
    python convert_glb.py <源glb> <输出glb> --gs|--ls|--db [--faces=12000]
"""
import json
import os
import shutil
import struct
import subprocess
import sys

from PIL import Image

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

BASE = "http://127.0.0.1:5173"
DEV = r"D:\WebGames\WILDLANDS\mh-wildlands\dev"
TOOLS = r"D:\WebGames\WILDLANDS\_mh_tools"
WORK = os.path.join(DEV, "convert_work")


def glb_chunks(path):
    with open(path, "rb") as f:
        data = f.read()
    length = struct.unpack_from("<I", data, 8)[0]
    off = 12
    js = None
    binbuf = b""
    while off < length:
        clen, ctype = struct.unpack_from("<I4s", data, off)
        chunk = data[off + 8:off + 8 + clen]
        if ctype == b"JSON":
            js = json.loads(chunk.decode("utf-8"))
        elif ctype == b"BIN\x00":
            binbuf = chunk
        off += 8 + clen
    return js, binbuf


def image_bytes(js, binbuf, index):
    img = js["images"][index]
    if "bufferView" in img:
        bv = js["bufferViews"][img["bufferView"]]
        start = bv.get("byteOffset", 0)
        return binbuf[start:start + bv["byteLength"]]
    if "uri" in img:
        import base64
        u = img["uri"]
        if u.startswith("data:"):
            return base64.b64decode(u.split(",", 1)[1])
        with open(os.path.join(os.path.dirname(SRC_GLB), u), "rb") as f:
            return f.read()
    return None


def texture_image_index(js, tex_index):
    if tex_index is None:
        return None
    t = js["textures"][tex_index]
    return t.get("source")


def extract_textures(glb_path, out_dir):
    """从 GLB 抽贴图并压缩：base.jpg / normal.jpg / orm.jpg"""
    os.makedirs(out_dir, exist_ok=True)
    global SRC_GLB
    SRC_GLB = glb_path
    js, binbuf = glb_chunks(glb_path)
    mat = (js.get("materials") or [{}])[0]
    pbr = mat.get("pbrMetallicRoughness", {}) or {}
    out = {}

    bi = texture_image_index(js, (pbr.get("baseColorTexture") or {}).get("index"))
    if bi is not None:
        raw = image_bytes(js, binbuf, bi)
        tmp = os.path.join(out_dir, "_base_src")
        with open(tmp, "wb") as f:
            f.write(raw)
        im = Image.open(tmp).convert("RGB")
        if max(im.size) > 1024:
            im = im.resize((1024, 1024), Image.LANCZOS)
        dst = os.path.join(out_dir, "base.jpg")
        im.save(dst, "JPEG", quality=88, optimize=True)
        out["base"] = dst
        os.remove(tmp)

    ni = texture_image_index(js, (mat.get("normalTexture") or {}).get("index"))
    if ni is not None:
        raw = image_bytes(js, binbuf, ni)
        tmp = os.path.join(out_dir, "_nrm_src")
        with open(tmp, "wb") as f:
            f.write(raw)
        im = Image.open(tmp).convert("RGB")
        if max(im.size) > 1024:
            im = im.resize((1024, 1024), Image.LANCZOS)
        dst = os.path.join(out_dir, "normal.jpg")
        im.save(dst, "JPEG", quality=90, optimize=True)
        out["normal"] = dst
        os.remove(tmp)

    mi = texture_image_index(js, (pbr.get("metallicRoughnessTexture") or {}).get("index"))
    if mi is not None:
        raw = image_bytes(js, binbuf, mi)
        tmp = os.path.join(out_dir, "_mr_src")
        with open(tmp, "wb") as f:
            f.write(raw)
        im = Image.open(tmp).convert("RGB")
        if max(im.size) > 512:
            im = im.resize((512, 512), Image.LANCZOS)
        r, g, b = im.split()
        orm = Image.merge("RGB", (r, g, b))   # glTF: G=粗糙 B=金属 R=AO
        dst = os.path.join(out_dir, "orm.jpg")
        orm.save(dst, "JPEG", quality=88, optimize=True)
        out["orm"] = dst
        os.remove(tmp)

    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    src = args[0]
    out_glb = args[1]
    kind = "armor"
    piece = "helm"
    faces = 8000
    faces_given = False
    cluster = 0        # 0 = 跳过体素聚类，直接 QEM（薄模型聚类容易降过头）
    for a in sys.argv[1:]:
        if a.startswith("--gs"):
            kind = "gs"
        elif a.startswith("--ls"):
            kind = "ls"
        elif a.startswith("--db"):
            kind = "db"
        elif a.startswith("--helm"):
            kind, piece = "armor", "helm"
        elif a.startswith("--chest"):
            kind, piece = "armor", "chest"
        elif a.startswith("--shoulder"):
            kind, piece = "armor", "shoulder"
        elif a.startswith("--waist"):
            kind, piece = "armor", "waist"
        elif a.startswith("--faces="):
            faces = int(a.split("=")[1])
            faces_given = True
        elif a.startswith("--cluster="):
            cluster = int(a.split("=")[1])
    if kind != "armor" and not faces_given:
        faces = 12000
    # 敦实的护甲件先做体素聚类（200 万面直接 QEM 压不到目标），细长的武器直接 QEM
    # （薄模型聚类会把面数降过头）
    if kind == "armor":
        cluster = 1

    os.makedirs(WORK, exist_ok=True)
    shutil.copy2(src, os.path.join(WORK, "model.glb"))
    tex = extract_textures(src, WORK)
    cfg = {"glb": "/dev/convert_work/model.glb",
           "tex": {k: "/dev/convert_work/" + os.path.basename(v) for k, v in tex.items()},
           "kind": kind, "faces": faces, "piece": piece, "cluster": cluster}
    with open(os.path.join(WORK, "cfg.json"), "w", encoding="utf-8") as f:
        json.dump(cfg, f)
    print("贴图准备完成：", list(tex.keys()), " 目标面数", faces)
    r = subprocess.run(["node", os.path.join(TOOLS, "convert_glb.cjs"), out_glb],
                       capture_output=True, text=True, encoding="utf-8", errors="replace")
    print(r.stdout[-3000:])
    if r.stderr:
        print("STDERR:", r.stderr[-2000:])
    return r.returncode


if __name__ == "__main__":
    sys.exit(main())
