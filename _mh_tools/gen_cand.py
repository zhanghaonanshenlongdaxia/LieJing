# -*- coding: utf-8 -*-
"""给某件装备出"用于 3D 生成的参考图"候选（只出图，不跑 3D 重建）。

和 gen_views.gen_front 的区别：
  - 提示词针对图生 3D 做了强化（厚实、竖直正侧视、充满画面、无透视/无投影）
  - 种子显式指定，每个候选用独立的 filename_prefix，避免 ComfyUI 命中缓存"成功但无产物"
  - 产物写到 H:\\ComfyUI_out_gear\\_cand\\，**不覆盖** <id>_front.png
    （verify_refs.py / verify_prompts.py 和 参考图_Meshy 都依赖那个文件）

用法：
    python gen_cand.py ls1 --seeds 11,22            # 默认两套提示词变体
    python gen_cand.py ls1 --seeds 11 --variants A
"""
import json
import os
import shutil
import sys
import time

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen_3d_gear import CRAFT, GEAR, THEME, TIER_THEME  # noqa: E402
from gen_views import COMFY, OUT_ROOT, _base, run  # noqa: E402

DEST = r"H:\ComfyUI_out_gear\_cand"
IMG = 1024

# 图生 3D 友好的通用尾句：竖直正侧视、充满画面、厚实、无透视无投影
TAIL_3D = ("{view}, straight vertical composition, blade pointing straight up, "
           "chunky readable silhouette with visible thickness, fills most of the frame, "
           "no perspective distortion, no cast shadow, flat even lighting, sharp focus, "
           "plain pure white background, single object centered, whole object fully visible in frame, "
           "no text, no watermark, no character, no hands")

STYLE_3D = ("{what}, dark fantasy monster-hunting video game equipment art, "
            "stylized hand-painted game asset, slightly weathered and battle-worn, ")

# 变体：在现有造型描述上追加"3D 友好"的造型强调
VARIANTS = {
    # A：沿用现有造型描述，只换 3D 友好尾句
    "A": "{shape}",
    # B：额外强调宽厚、厚重护手与刀镡，避免纸片刃
    "B": ("{shape}, broad thick heavy blade with a clearly visible thick spine, "
          "large solid round guard, sturdy proportions, not thin, not slender"),
}


def prompt_of(gid, variant):
    g = GEAR[gid]
    what = VARIANTS[variant].format(shape=g["shape"])
    view = "side view" if g["kind"] == "weapon" else "front view"
    return STYLE_3D.format(what=what) + TAIL_3D.format(view=view)


def gen_one(gid, variant, seed):
    prompt = prompt_of(gid, variant)
    prefix = "cand_%s_%s_s%d_%d" % (gid, variant, seed, int(time.time()) % 100000)
    wf = _base(seed, prefix)
    wf["cond"] = {"class_type": "MiniMaxH3ImageConditioning", "inputs": {
        "clip": ["clip", 0], "prompt": prompt, "width": IMG, "height": IMG, "vae": ["vae", 0]}}
    outs = run(wf, timeout=900)
    if not outs:
        return None, prompt
    for out in outs.values():
        for it in out.get("images", []):
            src = os.path.join(OUT_ROOT, it.get("subfolder", ""), it["filename"])
            if not os.path.exists(src):
                continue
            os.makedirs(DEST, exist_ok=True)
            dst = os.path.join(DEST, "%s_front_%s_s%d.png" % (gid, variant, seed))
            shutil.copy2(src, dst)
            return dst, prompt
    return None, prompt


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    if not args:
        print("用法: python gen_cand.py <id> [--seeds 11,22] [--variants A,B]")
        return 1
    gid = args[0]
    if gid not in GEAR:
        print("未知装备 id:", gid)
        return 1

    seeds = [11, 22]
    variants = ["A", "B"]
    for i, a in enumerate(sys.argv):
        if a == "--seeds" and i + 1 < len(sys.argv):
            seeds = [int(x) for x in sys.argv[i + 1].split(",") if x.strip()]
        if a == "--variants" and i + 1 < len(sys.argv):
            variants = [x.strip().upper() for x in sys.argv[i + 1].split(",") if x.strip()]

    print("=== %s %s  候选 %d 张" % (gid, GEAR[gid]["cn"], len(seeds) * len(variants)), flush=True)
    ok, bad = [], []
    for v in variants:
        for s in seeds:
            t0 = time.time()
            dst, prompt = gen_one(gid, v, s)
            if dst:
                print("  %s s%d OK %.0fs -> %s" % (v, s, time.time() - t0, dst), flush=True)
                ok.append(dst)
            else:
                print("  %s s%d 失败（无产物）%.0fs" % (v, s, time.time() - t0), flush=True)
                bad.append("%s_s%d" % (v, s))
            print("    prompt: %s" % prompt, flush=True)
    print("完成 %d 张：%s" % (len(ok), " ".join(ok)))
    if bad:
        print("失败：%s（换种子重试）" % " ".join(bad))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
