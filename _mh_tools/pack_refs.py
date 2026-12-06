# -*- coding: utf-8 -*-
"""把装备参考图整理成一个可直接拿去付费 3D 生成工具（Meshy AI 等）使用的文件夹。

输入：H:\\ComfyUI_out_gear\\<id>_{front,left,back,right}.png（本地 H3 出的四视图）
输出：D:\\WebGames\\WILDLANDS\\参考图_Meshy\\
      ├─ README.md            怎么用、交付要求、已知坑
      ├─ 清单.md              30 件逐件：名称 / 品质 / 特效 / 出图提示词 / 可用视角
      ├─ manifest.json        同上（机器可读）
      ├─ 武器\\<id>_<中文名>\\front.png（+ 一致的 left/back/right）
      ├─ 护甲\\<id>_<中文名>\\...
      └─ _预览\\武器.png / 护甲.png   缩略图联系表（人工验收用）

太刀 / 双刀的正面图在 12-06 用"宽厚刃"提示词重出过，而 left/back/right 仍是 12-05 由旧细刃正面
派生的 —— 侧面与正面不是同一个东西，所以这三张放进子目录 side_旧版不一致_勿用\\，避免误当多视图。
"""
import json
import os
import re
import shutil
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen_3d_gear import GEAR  # noqa: E402
from gen_views import FRONT_STYLE, view_of  # noqa: E402

SRC = r"H:\ComfyUI_out_gear"
DST = r"D:\WebGames\WILDLANDS\参考图_Meshy"
VIEWS = ["front", "left", "back", "right"]

QUALITY_NAME = ["", "骨质", "良质", "上质", "名匠", "传说"]
FX_NAME = ["", "", "微光", "辉光", "余烬", "灵光"]

# 文生 3D 用的提示词：去掉出图专用的从句（白底 / 正交 / 视角 / 水印），只留物体与风格描述。
# 腰甲没有参考图，走文生 3D。
TEXT_STYLE = ("{what}, dark fantasy monster-hunting video game equipment, "
              "stylized hand-painted game asset, slightly weathered and battle-worn, "
              "single object, no character, no hands")

# 这些件的 left/back/right 还是 12-05 由旧正面派生的，与现在的正面不是同一个东西 -> 隔离
# ls1 的三视图已按新正面重出（19:36-19:38），是一致的，不在隔离名单里
STALE_SIDES = {"ls%d" % i for i in range(2, 6)} | {"db%d" % i for i in range(1, 6)}

# 已按新正面重出三视图的件
SIDE_REFRESHED = {"ls1"}

# 人工看图后判定"不像同一物体的对应视角"的图（联系表验收得出），同样隔离
SUSPECT = {
    "a5_helm": ["back"],          # 背面是一个尖刺环，不是头盔背面
    "a5_chest": ["left", "back", "right"],  # 左/后/右都是尖刺团，看不出胸甲结构
}

CAND_DIR = r"H:\ComfyUI_out_gear\_cand"
SHOTS = r"D:\WebGames\WILDLANDS\shots"

# 人工看图后的备注（ls1 与 ls3/ls4/ls5 已按新设计语言重出，旧备注作废）
NOTES = {}


def candidate_files(gid):
    """同一件装备出过的所有候选参考图（供网页端挑更合适的一张）

    命名来源：
      ls1v4_front_A_s22.png   -> v4 / 变体 A / 种子 22
      v5_front_ls2_s11.png    -> v5 / 种子 11
    """
    out = []
    if not os.path.isdir(CAND_DIR):
        return out
    for fn in sorted(os.listdir(CAND_DIR)):
        if not fn.lower().endswith(".png"):
            continue
        m = re.match(r"^(ls\d+|db\d+)v(\d+)_front_([A-Z])_s(\d+)\.png$", fn)
        if m and m.group(1) == gid:
            out.append((os.path.join(CAND_DIR, fn), "v%s_%s_s%s.png" % (m.group(2), m.group(3), m.group(4))))
            continue
        m = re.match(r"^v(\d+)_front_(ls\d+|db\d+)_s(\d+)\.png$", fn)
        if m and m.group(2) == gid:
            out.append((os.path.join(CAND_DIR, fn), "v%s_s%s.png" % (m.group(1), m.group(3))))
            continue
        m = re.match(r"^waist_front_(a\d_waist)_s(\d+)\.png$", fn)
        if m and m.group(1) == gid:
            out.append((os.path.join(CAND_DIR, fn), "waist_s%s.png" % m.group(2)))
    return out

# 游戏里实际会用到的护甲部件（见 hunterRig.js 的 PIECE_FIT）
ARMOR_PARTS = ["helm", "chest", "shoulder", "waist"]
PART_CN = {"helm": "头盔", "chest": "胸甲", "shoulder": "肩甲", "waist": "腰甲"}


def safe(s):
    return s.replace("·", "-").replace("/", "-").replace("\\", "-").replace(":", "-")


def actual_prompt(path):
    """从 PNG 元数据里读 ComfyUI 实际提交的提示词（出图提示词以它为准）"""
    if not os.path.exists(path):
        return None
    try:
        from PIL import Image
        meta = Image.open(path).info.get("prompt")
        if not meta:
            return None
        wf = json.loads(meta)
    except Exception:
        return None
    for n in wf.values():
        if isinstance(n, dict) and n.get("class_type") == "MiniMaxH3ImageConditioning":
            return n.get("inputs", {}).get("prompt")
    return None


def img_size(path):
    try:
        from PIL import Image
        w, h = Image.open(path).size
        return "%dx%d" % (w, h)
    except Exception:
        return ""


def collect():
    items = []
    for gid, g in GEAR.items():
        if g["kind"] == "armor" and gid.split("_")[1] not in ARMOR_PARTS:
            continue
        items.append(gid)
    return items


def main():
    # 只收有正面图的件；没图的（腰甲）单列到"缺参考图"，不建空文件夹
    ids = [g for g in collect() if os.path.exists(os.path.join(SRC, g + "_front.png"))]
    readme = ""
    rp = os.path.join(DST, "README.md")
    if os.path.exists(rp):
        with open(rp, encoding="utf-8") as f:
            readme = f.read()
    if os.path.isdir(DST):
        shutil.rmtree(DST)
    os.makedirs(DST)

    manifest = []
    missing = []
    for gid in ids:
        g = GEAR[gid]
        kind = "weapon" if g["kind"] == "weapon" else "armor"
        sub = "武器" if kind == "weapon" else "护甲"
        folder = os.path.join(DST, sub, safe("%s_%s" % (gid, g["cn"])))
        os.makedirs(folder, exist_ok=True)

        stale = gid in STALE_SIDES
        note = NOTES.get(gid, "")
        if gid in SIDE_REFRESHED:
            note = (note + "；" if note else "") + "左/后/右视图已按新正面图重出，四视图一致，可做多视图"
        entry = {
            "id": gid,
            "name": g["cn"],
            "kind": kind,
            "quality": g["quality"],
            "quality_name": QUALITY_NAME[g["quality"]],
            "fx_name": FX_NAME[g["quality"]],
            "dir": os.path.relpath(folder, DST).replace("\\", "/"),
            # 提示词以 PNG 元数据里 ComfyUI 实际提交的为准；模板提示词另存一份做参考
            "front_prompt": actual_prompt(os.path.join(SRC, "%s_front.png" % gid))
                              or FRONT_STYLE.format(what=g["shape"], view=view_of(gid)),
            "template_prompt": FRONT_STYLE.format(what=g["shape"], view=view_of(gid)),
            "size": img_size(os.path.join(SRC, "%s_front.png" % gid)),
            "views_ok": [],
            "views_stale": [],
            "note": note,
            "missing": [],
        }

        for v in VIEWS:
            src = os.path.join(SRC, "%s_%s.png" % (gid, v))
            if not os.path.exists(src):
                entry["missing"].append(v)
                missing.append("%s_%s" % (gid, v))
                continue
            if v != "front" and (stale or v in SUSPECT.get(gid, [])):
                d2 = os.path.join(folder, "side_旧版不一致_勿用")
                os.makedirs(d2, exist_ok=True)
                shutil.copy2(src, os.path.join(d2, v + ".png"))
                entry["views_stale"].append(v)
            else:
                shutil.copy2(src, os.path.join(folder, v + ".png"))
                entry["views_ok"].append(v)

        # 候选图：同一件的其他出图版本，放 候选/ 里，供网页端挑一张
        alts = []
        alt_dir = os.path.join(folder, "候选")
        for src, label in candidate_files(gid):
            if not os.path.exists(src):
                continue
            os.makedirs(alt_dir, exist_ok=True)
            shutil.copy2(src, os.path.join(alt_dir, label))
            alts.append(label)
        entry["alternatives"] = alts

        manifest.append(entry)

    # ---- 3D 效果参考：本地 TRELLIS 2 生成的模型渲染，给网页端做质量基线 ----
    ref3d = os.path.join(DST, "3D效果参考")
    os.makedirs(ref3d, exist_ok=True)
    for fn, desc in (("batch10_cmp.png", "TRELLIS 2 单图生成的 10 件总览（太刀 ls1-5 + 双刀 db1-5）"),
                     ("cmp4_cmp.png", "同图三路线对比：Pixal3D 单视图 / Pixal3D 多视图 / TRELLIS 2 单图")):
        p = os.path.join(SHOTS, fn)
        if os.path.exists(p):
            shutil.copy2(p, os.path.join(ref3d, fn))
    for e in manifest:
        gid = e["id"]
        p = os.path.join(SHOTS, "%st_prev.png" % gid)
        if os.path.exists(p):
            shutil.copy2(p, os.path.join(ref3d, "%s_三视图.png" % gid))

    # ---- 腰甲：没有参考图，走文生 3D ----
    have = {e["id"] for e in manifest}
    text_only = []
    for q in range(1, 6):
        gid = "a%d_waist" % q
        if gid in have:
            continue
        g = GEAR[gid]
        text_only.append({
            "id": gid,
            "name": g["cn"],
            "kind": "armor",
            "quality": g["quality"],
            "quality_name": QUALITY_NAME[g["quality"]],
            "fx_name": FX_NAME[g["quality"]],
            "text_prompt": TEXT_STYLE.format(what=g["shape"]),
            "note": "无参考图，走文生 3D；提示词由 gen_3d_gear.py 的造型/材质/做工推导，未实测",
        })

    with open(os.path.join(DST, "腰甲_文生提示词.md"), "w", encoding="utf-8") as f:
        if not text_only:
            f.write("\n".join([
                "# 腰甲 5 件 —— 已有参考图",
                "",
                "腰甲 5 件（a1_waist … a5_waist）已经出过参考图了，在 `护甲/` 下各有自己的文件夹，",
                "**优先用参考图走图生 3D**。本文件只留作文生 3D 的备查。",
                "",
                "- 实际用的提示词：`护甲\\<id>_<名称>\\候选\\waist_s*.png` 对应的提示词见 `清单.md`",
                "- 出图用的提示词文件：`_mh_tools\\prompts_waist.txt`",
                "",
            ]))
        else:
            f.write("\n".join([
                "# 腰甲 5 件 —— 文生 3D 提示词（无参考图）", "",
                "这 5 件本地从来没出过参考图，所以走**文生 3D**（text-to-3D），直接把下面的英文提示词喂给生成工具。",
                "",
                "- 提示词由 `_mh_tools/gen_3d_gear.py` 的造型 / 材质主题 / 品质做工推导而来，**没有实测过**，",
                "  出不来或不对味就按需要改词。",
                "- 材质按腰甲自己的设定来（可全金属 / 全骨质 / 混合）；1 档的**主体**是骨质，刃口允许有金属。",
                "- 特效不用做，游戏按品质自动加。",
                "- 产出放 `D:\\WebGames\\WILDLANDS\\Meshy产出\\<装备id>\\`，FBX 或 GLB 都行，贴图建议 1024²。",
                "",
            ] + sum([[
                "## %s %s（品质 %d %s%s）" % (e["id"], e["name"], e["quality"], e["quality_name"],
                                            "，特效 " + e["fx_name"] if e["fx_name"] else ""),
                "",
                "```",
                e["text_prompt"],
                "```",
                "",
            ] for e in text_only], [])))

    waist_lines = [
        "## 腰甲 5 件（无参考图，走文生 3D）", "",
        "见同目录 `腰甲_文生提示词.md`。提示词由 `gen_3d_gear.py` 推导，**未实测**。", "",
    ] + ["- %s %s（品质 %d %s）" % (e["id"], e["name"], e["quality"], e["quality_name"])
         for e in text_only] + [""]

    # manifest.json
    p = os.path.join(DST, "manifest.json")
    with open(p, "w", encoding="utf-8") as f:
        json.dump({"items": manifest, "text_only_items": text_only, "missing_files": missing},
                  f, ensure_ascii=False, indent=2)

    # 清单.md
    lines = ["# 装备模型参考图清单", "",
             "共 %d 件。每件一个文件夹，`front.png` 是**必须用**的那张。" % len(manifest), "",
             "- 材质**按每件自己的设定来**：可以全金属、可以全骨质、也可以骨身钢刃混合；",
             "  1 档（骨质）件的**主体**是骨质，刃口允许有金属。",
             "- 表面要保持奇幻风格，但起伏必须是**设计过的**（骨刺、鳞片、符文、獠牙、宝石），",
             "  不要无规则的坑坑洼洼。",
             "- 提示词取自 PNG 元数据里 ComfyUI 实际提交的那一条，可直接喂给生成工具。",
             ""]
    for kind, title in (("weapon", "武器（15 把）"), ("armor", "护甲（15 件）")):
        lines += ["## " + title, "",
                  "| id | 名称 | 品质 | 特效 | 可用视角 | 候选图 | 备注 |",
                  "|---|---|---|---|---|---|---|"]
        for e in manifest:
            if e["kind"] != kind:
                continue
            note = []
            if e["views_stale"]:
                note.append("已隔离：%s（与正面不一致或视角不可信）" % "/".join(e["views_stale"]))
            if e["note"]:
                note.append(e["note"])
            if e["missing"]:
                note.append("缺 " + "/".join(e["missing"]))
            lines.append("| %s | %s | %d %s | %s | %s | %d | %s |" % (
                e["id"], e["name"], e["quality"], e["quality_name"],
                e["fx_name"] or "—",
                "、".join(e["views_ok"]),
                len(e.get("alternatives") or []),
                "；".join(note) or "四视图齐全；left/right 是侧视（薄片），多视图建议 front+back"))
        lines.append("")

    lines += ["## 出图提示词（英文，从 PNG 元数据里读出的实际提示词）", "",
              "生成工具如果支持文生 3D，可以直接用；如果用图生 3D，这段可作为补充描述。", ""]
    for e in manifest:
        lines += ["### %s %s（品质 %d %s，%s）" % (e["id"], e["name"], e["quality"],
                                                 e["quality_name"], e["size"]), "",
                  "```", e["front_prompt"], "```", ""]

    with open(os.path.join(DST, "清单.md"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines + waist_lines))

    # 联系表
    try:
        from PIL import Image, ImageDraw, ImageFont
        font = None
        for fp in (r"C:\Windows\Fonts\msyh.ttc", r"C:\Windows\Fonts\simhei.ttf", r"C:\Windows\Fonts\arial.ttf"):
            if os.path.exists(fp):
                font = ImageFont.truetype(fp, 15)
                break
        prev = os.path.join(DST, "_预览")
        os.makedirs(prev, exist_ok=True)
        cell, pad, lab = 200, 6, 22
        for kind, fname in (("weapon", "武器.png"), ("armor", "护甲.png")):
            rows = [e for e in manifest if e["kind"] == kind]
            cols = 3
            nrows = (len(rows) + cols - 1) // cols
            W = cols * (4 * cell + pad * 2)
            H = nrows * (cell + lab + pad)
            sheet = Image.new("RGB", (W, H), (30, 30, 34))
            dr = ImageDraw.Draw(sheet)
            for i, e in enumerate(rows):
                r, c = divmod(i, cols)
                x0 = c * (4 * cell + pad * 2) + pad
                y0 = r * (cell + lab + pad) + lab
                dr.text((x0, y0 - lab + 3), "%s  q%d  %s" % (e["id"], e["quality"], e["name"]),
                        fill=(235, 235, 235), font=font)
                folder = os.path.join(DST, e["dir"].replace("/", os.sep))
                for j, v in enumerate(VIEWS):
                    fp = os.path.join(folder, v + ".png")
                    if os.path.exists(fp):
                        im = Image.open(fp).convert("RGB").resize((cell, cell), Image.LANCZOS)
                        sheet.paste(im, (x0 + j * cell, y0))
                    else:
                        dr.rectangle([x0 + j * cell, y0, x0 + (j + 1) * cell - 2, y0 + cell - 2],
                                     outline=(200, 60, 60))
                        dr.text((x0 + j * cell + 8, y0 + cell // 2), "stale" if v in e["views_stale"] else "none",
                                fill=(220, 90, 90))
            sheet.save(os.path.join(prev, fname))
        # 候选图总览：每件一行（定稿 + 所有候选），方便直接挑
        for e in manifest:
            alts = e.get("alternatives") or []
            if not alts:
                continue
            folder = os.path.join(DST, e["dir"].replace("/", os.sep))
            files = [("定稿 front", os.path.join(folder, "front.png"))]
            for a in alts:
                files.append((a.replace(".png", ""), os.path.join(folder, "候选", a)))
            cell2, per = 130, 7
            rows = (len(files) + per - 1) // per
            W = per * (cell2 + 4)
            H = rows * (cell2 + 20) + 22
            sh = Image.new("RGB", (W, H), (26, 27, 32))
            dr = ImageDraw.Draw(sh)
            dr.text((4, 3), "%s %s" % (e["id"], e["name"]), fill=(255, 220, 140), font=font)
            for i, (label, fp) in enumerate(files):
                r0, c0 = divmod(i, per)
                x0 = c0 * (cell2 + 4) + 2
                y0 = r0 * (cell2 + 20) + 22 + 16
                if os.path.exists(fp):
                    im = Image.open(fp).convert("RGB")
                    im.thumbnail((cell2, cell2), Image.LANCZOS)
                    sh.paste(im, (x0 + (cell2 - im.width) // 2, y0 + (cell2 - im.height) // 2))
                dr.text((x0, y0 - 14), label, fill=(225, 225, 228), font=font)
            sh.save(os.path.join(prev, "候选_%s.png" % e["id"]))
    except Exception as ex:  # 联系表只是验收辅助，失败不影响交付
        print("联系表失败:", ex)

    n_png = sum(len(fs) for _, _, fs in os.walk(DST))
    if readme:
        with open(rp, "w", encoding="utf-8") as f:
            f.write(readme)
    print("整理完成：%d 件，%d 个文件 -> %s" % (len(manifest), n_png, DST))
    if missing:
        print("缺文件：", " ".join(missing))
    return 0


if __name__ == "__main__":
    sys.exit(main())
