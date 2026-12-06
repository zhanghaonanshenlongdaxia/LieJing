# -*- coding: utf-8 -*-
"""用 TRELLIS 2 单图路线批量给"新参考图"生成 3D 模型。

实测结论（2026-12-06，ls1）：Pixal3D 单视图会把正面图重建成浮雕板，
TRELLIS 2 单图能出正常的刀（37 秒/件），所以太刀/双刀走这条线。

每件流程：
  1. 从 <id>_front.png 抠白底 -> 黑底 RGB（模板里 ImageCropToMask 的 background 是 #000000）
  2. 喂给 TRELLIS 2 工作流（3d_pixal3d_trellis2_image_to_model.json）
  3. 产物 H:\\ComfyUI_out_gear\\<id>t.pixal.glb

输入文件名带时间戳，避开 ComfyUI 缓存（同名输入会命中缓存 -> 成功但无产物）。

用法: python gen_trellis_batch.py ls1 ls2 ...   或   python gen_trellis_batch.py --all
"""
import os
import sys
import time

import numpy as np
from PIL import Image, ImageFilter

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_gear_pixal as G  # noqa: E402

SRC = r"H:\ComfyUI_out_gear"
IN = r"H:\ComfyUI_windows_portable\ComfyUI\input"
# 新参考图（太刀 + 双刀）
DEFAULT_IDS = ["ls%d" % i for i in range(1, 6)] + ["db%d" % i for i in range(1, 6)]


def make_masked_black(src, dst):
    im = Image.open(src).convert("RGB")
    a = np.asarray(im, dtype=np.float32) / 255.0
    d = 1.0 - a.min(axis=2)
    m = (d > 0.08).astype(np.uint8) * 255
    mi = Image.fromarray(m, "L").filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(1.2))
    m = np.asarray(mi, dtype=np.float32) / 255.0
    m = np.clip((m - 0.35) * 3.0, 0, 1)
    comp = a * m[..., None]
    Image.fromarray(np.clip(comp * 255 + 0.5, 0, 255).astype(np.uint8), "RGB").save(dst)
    return float(m.mean())


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    ids = DEFAULT_IDS if ("--all" in sys.argv or not args) else args
    faces, tex = 12000, 1024
    for a in sys.argv[1:]:
        if a.startswith("--faces="):
            faces = int(a.split("=")[1])
        if a.startswith("--tex="):
            tex = int(a.split("=")[1])

    G.TRELLIS = True
    G.OUT_SUFFIX = "t"
    ok, bad = [], []
    for gid in ids:
        front = os.path.join(SRC, "%s_front.png" % gid)
        if not os.path.exists(front):
            print("跳过（没有正面图）:", gid, flush=True)
            continue
        name = "mh_trellis_%s_%d.png" % (gid, int(time.time()) % 1000000)
        dst = os.path.join(IN, name)
        cover = make_masked_black(front, dst)
        G.TRELLIS_IMG = name
        print("=== %s  前景 %.1f%%  输入 %s" % (gid, cover * 100, name), flush=True)
        t0 = time.time()
        if G.do_one(gid, faces, tex):
            ok.append(gid)
            print("   耗时 %.0fs" % (time.time() - t0), flush=True)
        else:
            bad.append(gid)
    print("完成 %d 件：%s" % (len(ok), " ".join(ok)))
    if bad:
        print("失败：%s" % " ".join(bad))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
