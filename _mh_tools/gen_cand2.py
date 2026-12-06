# -*- coding: utf-8 -*-
"""自定义提示词候选图（只出图，不跑 3D 重建）。

和 gen_cand.py 的区别：
  - 提示词完全自定义（从文件读），不再拼 GEAR 的 shape / CRAFT
    （CRAFT[1] 带 "rough chipped surface"，而 ls1 的 shape 带 "no metal at all"，
      两条都和"刀身平滑、刃口金属"的要求冲突）
  - 支持竖幅尺寸（如 768x1024）：方图会把细长的太刀压短
  - 每张图独立的 filename_prefix + 种子，避免 ComfyUI 命中缓存"成功但无产物"

提示词文件格式（UTF-8）：
    # 每行一条：<变体名> <TAB> <英文提示词>
    A<TAB>a fantasy katana ...
    B<TAB>long katana ...

用法：
    python gen_cand2.py --prompt-file prompts_ls1_v2.txt --seeds 11,22,33 --size 768x1024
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
from gen_views import COMFY, OUT_ROOT, _base, run  # noqa: E402

DEST = r"H:\ComfyUI_out_gear\_cand"
NAME = "ls1"


def load_prompts(path):
    out = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            if "\t" in line:
                k, p = line.split("\t", 1)
            else:
                k, p = None, line
            out.append((k.strip() if k else "P%d" % (len(out) + 1), p.strip()))
    return out


def gen_one(prompt, variant, seed, size, name):
    prefix = "cand2_%s_%s_s%d_%d" % (name, variant, seed, int(time.time()) % 100000)
    wf = _base(seed, prefix)
    wf["cond"] = {"class_type": "MiniMaxH3ImageConditioning", "inputs": {
        "clip": ["clip", 0], "prompt": prompt, "width": size[0], "height": size[1],
        "vae": ["vae", 0]}}
    outs = run(wf, timeout=900)
    if not outs:
        return None
    for out in outs.values():
        for it in out.get("images", []):
            src = os.path.join(OUT_ROOT, it.get("subfolder", ""), it["filename"])
            if not os.path.exists(src):
                continue
            os.makedirs(DEST, exist_ok=True)
            dst = os.path.join(DEST, "%s_front_%s_s%d.png" % (name, variant, seed))
            shutil.copy2(src, dst)
            return dst
    return None


def main():
    argv = sys.argv[1:]
    pf = None
    seeds = [11, 22, 33]
    size = (768, 1024)
    name = NAME
    for i, a in enumerate(argv):
        if a == "--prompt-file" and i + 1 < len(argv):
            pf = argv[i + 1]
        if a == "--seeds" and i + 1 < len(argv):
            seeds = [int(x) for x in argv[i + 1].split(",") if x.strip()]
        if a == "--size" and i + 1 < len(argv):
            w, h = argv[i + 1].lower().split("x")
            size = (int(w), int(h))
        if a == "--name" and i + 1 < len(argv):
            name = argv[i + 1]
    if not pf:
        print("用法: python gen_cand2.py --prompt-file <txt> [--seeds 11,22] [--size 768x1024] [--name ls1]")
        return 1

    variants = load_prompts(pf)
    total = len(variants) * len(seeds)
    print("=== %s  候选 %d 张  尺寸 %dx%d" % (name, total, size[0], size[1]), flush=True)
    ok, bad = [], []
    for v, prompt in variants:
        print("--- 变体 %s 提示词 ---\n%s\n" % (v, prompt), flush=True)
        for s in seeds:
            t0 = time.time()
            dst = gen_one(prompt, v, s, size, name)
            if dst:
                print("  %s s%d OK %.0fs -> %s" % (v, s, time.time() - t0, dst), flush=True)
                ok.append(dst)
            else:
                print("  %s s%d 失败（无产物）%.0fs" % (v, s, time.time() - t0), flush=True)
                bad.append("%s_s%d" % (v, s))
    print("完成 %d 张" % len(ok))
    if bad:
        print("失败：%s（换种子重试）" % " ".join(bad))
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
