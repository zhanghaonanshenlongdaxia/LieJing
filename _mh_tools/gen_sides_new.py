# -*- coding: utf-8 -*-
"""用 H3 参考图编辑，从**新正面图**派生出 left / back / right 三视图（写到 _cand，不覆盖旧图）。

目的：Pixal3D 单视图会把正面图重建成浮雕板（没有深度线索），
多视图才给得出厚度。旧的三视图是由旧的细刃正面派生的，和新正面不是同一个东西，必须重出。

用法: python gen_sides_new.py ls1
"""
import os
import sys
import time

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gen_views as GV  # noqa: E402

DEST = r"H:\ComfyUI_out_gear\_cand"
SIDES = ["left", "back", "right"]

# 侧/背视图的措辞：强调"同一个物体"、"刃口在弧线外侧"、"刃口能看到厚度"
EDIT_STYLE = ("The exact same object as <Picture 1>, identical design, colors, materials and proportions, "
              "now seen from the {side}, rotated 90 degrees, {view}, the curved blade is seen edge on but "
              "the thickness of the blade and the bright steel cutting edge on the outer convex side are visible, "
              "single object centered, whole object fully visible in frame, orthographic, "
              "plain pure white background, soft even lighting, sharp focus, high detail, no text, no watermark")


def main():
    gid = sys.argv[1] if len(sys.argv) > 1 else "ls1"
    front = os.path.join(r"H:\ComfyUI_out_gear", gid + "_front.png")
    if not os.path.exists(front):
        print("没有正面图:", front)
        return 1
    GV.DEST = DEST
    GV.EDIT_STYLE = EDIT_STYLE
    os.makedirs(DEST, exist_ok=True)
    for side in SIDES:
        t0 = time.time()
        p = GV.gen_side(gid, side, front)
        print("%s %s %.0fs -> %s" % (side, "OK" if p else "失败", time.time() - t0, p or ""), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
