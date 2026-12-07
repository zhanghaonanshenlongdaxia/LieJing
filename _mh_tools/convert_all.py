# -*- coding: utf-8 -*-
"""按 gear_assign.json 批量把 Downloads 里的 Meshy 模型转成游戏就绪的 GLB 并入库。

流程：convert_glb.py（抽贴图 + 降面 + 朝向 + 缩放 + 导出）
      -> glb_recompress.py（PNG 贴图换 JPEG 并缩到 512/256）
      -> src/assets/models/gear_<id>.glb

用法:
    python convert_all.py                 # 按分配表全跑
    python convert_all.py --only ls1,a1_helm
    python convert_all.py --dry           # 只看计划
"""
import json
import os
import subprocess
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = r"D:\WebGames\WILDLANDS"
DL = r"C:\Users\zhn\Downloads"
MODELS = os.path.join(ROOT, "mh-wildlands", "src", "assets", "models")
ASSIGN = os.path.join(HERE, "gear_assign.json")
OUT = os.path.join(HERE, "out")

PIECE_FACES = {"helm": 12000, "chest": 12000, "shoulder": 8000, "waist": 8000}


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    only = set(args[0].split(",")) if args else None
    dry = "--dry" in sys.argv
    with open(ASSIGN, encoding="utf-8") as f:
        d = json.load(f)
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(MODELS, exist_ok=True)

    done, failed, skipped = [], [], []
    for gid, v in d["assign"].items():
        if only and gid not in only:
            continue
        src_path = v.get("src_path")
        final_rel = v.get("final")
        if not src_path or not final_rel:
            skipped.append(gid)
            continue
        src = src_path
        if not os.path.exists(src):
            print("!! 源文件不存在:", src)
            failed.append(gid)
            continue
        kind = v.get("slot")
        if kind == "大剑":
            flag, faces = "--gs", 12000
        elif kind == "太刀":
            flag, faces = "--ls", 12000
        elif kind == "双刀":
            flag, faces = "--db", 12000
        else:
            piece = gid.split("_")[1]
            flag, faces = "--" + piece, PIECE_FACES[piece]
        tmp = os.path.join(OUT, gid + "_raw.glb")
        final = os.path.join(OUT, gid + ".glb")
        print("=== %s  %s  %s" % (gid, os.path.basename(src), flag), flush=True)
        if dry:
            print("    -> ", final_rel)
            continue
        r = subprocess.run([sys.executable, os.path.join(HERE, "convert_glb.py"), src, tmp, flag,
                            "--faces=%d" % faces], capture_output=True, text=True,
                           encoding="utf-8", errors="replace")
        if r.returncode != 0 or not os.path.exists(tmp):
            print("   转换失败:", (r.stdout or "")[-500:], (r.stderr or "")[-300:])
            failed.append(gid)
            continue
        r2 = subprocess.run([sys.executable, os.path.join(HERE, "glb_recompress.py"), tmp, final,
                             "--base=512", "--normal=512", "--orm=256", "--q=85"],
                            capture_output=True, text=True, encoding="utf-8", errors="replace")
        if r2.returncode != 0 or not os.path.exists(final):
            print("   压缩失败:", (r2.stdout or "")[-300:], (r2.stderr or "")[-300:])
            failed.append(gid)
            continue
        size = os.path.getsize(final) / 1024.0
        if v.get("flip_y"):
            # 刀尖朝刃口侧弯的模型：绕 Y 轴转 180°，让刃口落在凸侧（见 flip_glb_y.py）
            r3 = subprocess.run([sys.executable, os.path.join(HERE, "flip_glb_y.py"), final],
                                capture_output=True, text=True, encoding="utf-8", errors="replace")
            if r3.returncode != 0:
                print("   翻转失败:", (r3.stdout or "")[-300:], (r3.stderr or "")[-300:])
                failed.append(gid)
                continue
            print("   " + (r3.stdout or "").strip())
        print("   OK  %.0f KB" % size, flush=True)
        import shutil
        shutil.copy2(final, os.path.join(ROOT, final_rel))
        done.append((gid, size))

    print("\n完成 %d 件：%s" % (len(done), " ".join(g[0] for g in done)))
    if done:
        print("合计 %.0f KB（平均 %.0f KB/件）" % (sum(g[1] for g in done), sum(g[1] for g in done) / len(done)))
    if skipped:
        print("沿用现有模型 %d 件：%s" % (len(skipped), " ".join(skipped)))
    if failed:
        print("失败：%s" % " ".join(failed))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
