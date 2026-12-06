# -*- coding: utf-8 -*-
"""从正面图派生护甲部件的 left / back / right 三视图（H3 参考图编辑）。

和 gen_sides_new.py（武器版）的区别：
  - 提示词按护甲写，不出现 blade / steel cutting edge 这类刀专属词
  - 参考图文件名与输出前缀都带唯一后缀，避开 ComfyUI 缓存（同名输入会"成功但无产物"）

用法: python gen_sides_armor.py a1_waist [a2_waist ...]
"""
import os
import shutil
import sys
import time

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen_views import OUT_ROOT, _base, run  # noqa: E402

SRC = r"H:\ComfyUI_out_gear"
CAND = r"H:\ComfyUI_out_gear\_cand"
IN = r"H:\ComfyUI_windows_portable\ComfyUI\input"
IMG = 1024
SIDES = ["left", "back", "right"]

EDIT_STYLE = ("The exact same object as <Picture 1>, identical design, colors, materials and proportions, "
              "now seen from the {side}, rotated 90 degrees, {view}, single object centered, "
              "whole object fully visible in frame, orthographic, plain pure white background, "
              "soft even lighting, sharp focus, high detail, no text, no watermark")
SIDE_TEXT = {"left": ("left side", "side view"),
             "back": ("back side", "back view"),
             "right": ("right side", "side view")}


def gen_side(gid, side, front_path):
    tag = int(time.time()) % 1000000
    ref_name = "mharmor_%s_%s_%d.png" % (gid, side, tag)
    shutil.copy2(front_path, os.path.join(IN, ref_name))
    prompt = EDIT_STYLE.format(side=SIDE_TEXT[side][0], view=SIDE_TEXT[side][1])
    wf = _base(8100 + tag % 900, "gear_%s_%s_%d" % (gid, side, tag))
    wf["load"] = {"class_type": "LoadImage", "inputs": {"image": ref_name}}
    wf["cond"] = {"class_type": "MiniMaxH3ImageConditioning", "inputs": {
        "clip": ["clip", 0], "prompt": prompt, "width": IMG, "height": IMG,
        "vae": ["vae", 0],
        # 自动增长的输入在 API 里是扁平键名：<输入名>.<模板名>
        "images.image_1": ["load", 0]}}
    outs = run(wf, timeout=900)
    if not outs:
        return None
    for out in outs.values():
        for it in out.get("images", []):
            src = os.path.join(OUT_ROOT, it.get("subfolder", ""), it["filename"])
            if not os.path.exists(src):
                continue
            os.makedirs(CAND, exist_ok=True)
            dst = os.path.join(CAND, "%s_%s.png" % (gid, side))
            shutil.copy2(src, dst)
            return dst
    return None


def main():
    ids = [a for a in sys.argv[1:] if not a.startswith("-")]
    if not ids:
        print("用法: python gen_sides_armor.py <id> [...]")
        return 1
    for gid in ids:
        front = os.path.join(SRC, "%s_front.png" % gid)
        if not os.path.exists(front):
            print("跳过（没有正面图）:", gid)
            continue
        print("=== %s" % gid, flush=True)
        for side in SIDES:
            t0 = time.time()
            p = gen_side(gid, side, front)
            print("  %s %s %.0fs" % (side, "OK" if p else "失败", time.time() - t0), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
