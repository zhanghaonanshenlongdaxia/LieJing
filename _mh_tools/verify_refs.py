# -*- coding: utf-8 -*-
"""校验 参考图_Meshy 文件夹：数量、尺寸、与源目录逐文件一致。"""
import hashlib
import os
import re
import sys

from PIL import Image

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

SRC = r"H:\ComfyUI_out_gear"
DST = r"D:\WebGames\WILDLANDS\参考图_Meshy"


def md5(p):
    with open(p, "rb") as f:
        return hashlib.md5(f.read()).hexdigest()


def main():
    pngs = []
    for root, dirs, files in os.walk(DST):
        # 只校验每件的主视图（front/left/back/right）：跳过 _预览 / 3D效果参考 / 候选
        dirs[:] = [d for d in dirs if d not in ("_预览", "3D效果参考", "候选")]
        for fn in files:
            if fn.endswith(".png"):
                pngs.append(os.path.join(root, fn))

    sizes = {}
    bad = []
    for p in pngs:
        rel = os.path.relpath(p, DST)
        parts = rel.split(os.sep)
        folder = parts[1]
        m = re.match(r"^((?:gs|ls|db)\d|a\d_(?:helm|chest|shoulder|waist))_", folder)
        if not m:
            bad.append("ID 解析失败: " + rel)
            continue
        gid = m.group(1)
        view = os.path.splitext(parts[-1])[0]
        src = os.path.join(SRC, "%s_%s.png" % (gid, view))
        if not os.path.exists(src):
            bad.append("源文件不存在: " + rel)
            continue
        if md5(p) != md5(src):
            bad.append("内容与源不一致: " + rel)
        sizes[Image.open(p).size] = sizes.get(Image.open(p).size, 0) + 1

    print("PNG 总数: %d" % len(pngs))
    print("尺寸分布: %s" % sizes)
    print("问题: %d" % len(bad))
    for b in bad:
        print("  " + b)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
