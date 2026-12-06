# -*- coding: utf-8 -*-
"""把外部 FBX 资产（Meshy / Tripo 等）转成游戏就绪的 GLB。

做的事：
  1. 贴图：PNG → JPEG（base/normal 1024，ORM 打包成一张 512：R=AO G=粗糙 B=金属）
  2. 网格：减面到目标面数（three 的 SimplifyModifier，QEM）
  3. 朝向：长轴转到 Y（剑尖朝上），刃宽转到 Z、厚度转到 X（和 hunterRig.js 的约定一致）
  4. 尺寸：等比缩放到"护手落在 bladeStart、剑尖落在 bladeEnd"，握柄段居中
  5. 导出 GLB（贴图内嵌）

用法：
    python convert_fbx.py <fbx路径> <输出glb> [--gs|--ls|--db|--armor] [--faces 12000]
"""
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request

import numpy as np
from PIL import Image

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

BASE = "http://127.0.0.1:5173"
DEV = r"D:\WebGames\WILDLANDS\mh-wildlands\dev"
TOOLS = r"D:\WebGames\WILDLANDS\_mh_tools"

# 和 hunterRig.js 里的 WEAPON_FIT / PIECE_FIT 对应
WEAPON_FIT = {"gs": (0.35, 1.85), "ls": (0.30, 1.95), "db": (0.18, 0.82)}
ARMOR_H = {"helm": 0.36, "chest": 0.44, "shoulder": 0.24, "waist": 0.36}


def find_guard(P, bins=72):
    """护手 = 局部最宽、且把模型分成一长一短两段的截面"""
    o = [1, 2]
    lo, hi = float(P[:, 1].min()), float(P[:, 1].max())
    total = hi - lo
    edges = np.linspace(lo, hi, bins + 1)
    w = np.zeros(bins)
    for b in range(bins):
        m = (P[:, 1] >= edges[b]) & (P[:, 1] <= edges[b + 1])
        if m.any():
            w[b] = max(P[m, 1].max() - P[m, 1].min(), P[m, 2].max() - P[m, 2].min())
    c = (edges[:-1] + edges[1:]) / 2
    best = None
    for i in range(2, bins - 2):
        if w[i] <= 0:
            continue
        if w[i] < w[i - 1] or w[i] < w[i + 1] or w[i] < w[i - 2] or w[i] < w[i + 2]:
            continue
        short = min(c[i] - lo, hi - c[i])
        if short < 0.05 * total or short > 0.45 * total:
            continue
        if best is None or w[i] > best[0]:
            best = (w[i], c[i])
    if best is None:
        i = int(np.argmax(w))
        return float(c[i]), float(w[i])
    return float(best[1]), float(best[0])


def prep_textures(fbx_path, out_dir):
    """PNG 贴图 → JPEG；metallic/roughness 打包成 ORM"""
    os.makedirs(out_dir, exist_ok=True)
    base = fbx_path[:-4] if fbx_path.lower().endswith(".fbx") else fbx_path
    out = {}
    for kind, size in (("", 1024), ("_normal", 1024)):
        p = base + kind + ".png"
        if not os.path.exists(p):
            continue
        im = Image.open(p).convert("RGB")
        if max(im.size) > size:
            im = im.resize((size, size), Image.LANCZOS)
        dst = os.path.join(out_dir, ("base" if kind == "" else "normal") + ".jpg")
        im.save(dst, "JPEG", quality=88, optimize=True)
        out["base" if kind == "" else "normal"] = dst
    # ORM：R=AO(白) G=粗糙 B=金属
    met = base + "_metallic.png"
    rgh = base + "_roughness.png"
    if os.path.exists(met) and os.path.exists(rgh):
        m = Image.open(met).convert("L")
        r = Image.open(rgh).convert("L")
        if max(m.size) > 512:
            m = m.resize((512, 512), Image.LANCZOS)
            r = r.resize((512, 512), Image.LANCZOS)
        orm = Image.merge("RGB", (Image.new("L", m.size, 255), r, m))
        dst = os.path.join(out_dir, "orm.jpg")
        orm.save(dst, "JPEG", quality=88, optimize=True)
        out["orm"] = dst
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    fbx = args[0]
    out_glb = args[1]
    kind = "gs"
    for a in sys.argv[1:]:
        if a.startswith("--gs"):
            kind = "gs"
        if a.startswith("--ls"):
            kind = "ls"
        if a.startswith("--db"):
            kind = "db"
        if a.startswith("--armor"):
            kind = "armor"
    faces = 12000
    for a in sys.argv[1:]:
        if a.startswith("--faces="):
            faces = int(a.split("=")[1])
    if kind == "armor":
        for a in sys.argv[1:]:
            if a.startswith("--piece="):
                piece = a.split("=")[1]
    work = os.path.join(DEV, "convert_work")
    shutil.copy2(fbx, os.path.join(work, "model.fbx"))
    tex = prep_textures(fbx, work)
    cfg = {"fbx": "/dev/convert_work/model.fbx", "tex": {k: "/dev/convert_work/" + os.path.basename(v) for k, v in tex.items()},
           "kind": kind, "faces": faces, "piece": locals().get("piece", "helm")}
    with open(os.path.join(work, "cfg.json"), "w", encoding="utf-8") as f:
        json.dump(cfg, f)
    print("贴图准备完成：", list(tex.keys()))
    r = subprocess.run(["node", os.path.join(TOOLS, "convert_fbx.cjs"), out_glb], capture_output=True, text=True, encoding="utf-8", errors="replace")
    print(r.stdout[-3000:])
    if r.stderr:
        print("STDERR:", r.stderr[-2000:])
    return r.returncode


if __name__ == "__main__":
    sys.exit(main())
