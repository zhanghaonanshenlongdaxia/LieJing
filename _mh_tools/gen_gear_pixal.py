# -*- coding: utf-8 -*-
"""按《ComfyUI-3D生成经验.md》的流程批量生成装备模型（Pixal3D 多视图 + 完整 PBR 贴图）

流程（就是他们那边已经跑通的那条）：
  1. 把 front/left/back/right 四张图拼成 4096×1024 的四视图拼图
  2. 官方模板 3d_pixal3d_multi_views.json → API（转换器沿用他们那份 _run3d.py 的写法）
  3. 参数按当前 ComfyUI 的 schema 修正：
     - RemeshMesh：sign_mode 在 API 里是**扁平**写法（"solid" + "sign_mode.fill"），
       band ≤ 4、project_back ≤ 1（老模板里的 "solid"/20 会直接校验失败）
     - DecimateMesh：按游戏需要降到 1 万~1.5 万面
     - UnwrapMesh / BakeTextureFromVoxel：1024（官方 4096 太大）
  4. 产物：H:\\ComfyUI_out_gear\\<id>.pixal.glb（贴图是 AI 烘焙的原始 PBR 贴图）

用法：
    python gen_gear_pixal.py gs4
    python gen_gear_pixal.py --all
"""
import json
import os
import shutil
import sys
import time
import urllib.error
import urllib.request

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

BASE = "http://127.0.0.1:8188"
COMFY = r"H:\ComfyUI_windows_portable\ComfyUI"
WF = os.path.join(COMFY, "user", "default", "workflows")
INPUT_DIR = os.path.join(COMFY, "input")
OUT_ROOT = os.path.join(COMFY, "output")
DEST = r"H:\ComfyUI_out_gear"
PREFIX = "mhgearpix"
SIDES = ("front", "left", "back", "right")

WIDGET_TYPES = {"INT", "FLOAT", "STRING", "BOOLEAN", "COMBO", "COLOR", "BOUNDING_BOX",
                "COMFY_DYNAMICCOMBO_V3"}
DROP = {"Note", "MarkdownNote", "Preview3D", "Preview3DAdvanced"}


def ui_to_api(wf, obj):
    nodes = {n["id"]: n for n in wf["nodes"]}
    link_map = {l[0]: (l[1], l[2]) for l in wf.get("links", [])}
    api = {}
    for nid, n in nodes.items():
        ct = n["type"]
        if ct not in obj:
            continue
        spec = obj[ct].get("input", {})
        order = []
        for k in ("required", "optional"):
            for name, v in spec.get(k, {}).items():
                order.append((name, v[0], v[1] if len(v) > 1 else {}))
        inputs = {}
        for inp in n.get("inputs", []):
            if inp.get("link") is None:
                continue
            src = link_map.get(inp["link"])
            if src:
                inputs[inp["name"]] = [str(src[0]), src[1]]
        wv = list(n.get("widgets_values", []) or [])
        wi = 0
        for name, t, meta in order:
            if not (isinstance(t, list) or (isinstance(t, str) and t in WIDGET_TYPES)):
                continue
            if wi >= len(wv):
                continue
            val = wv[wi]
            wi += 1
            if name in ("seed", "noise_seed") and wi < len(wv) and isinstance(wv[wi], str):
                wi += 1
            if isinstance(val, list):
                val = val[0] if val else ""
            if name not in inputs:
                inputs[name] = val
            if t == "COMFY_DYNAMICCOMBO_V3":
                for opt in (meta or {}).get("options", []):
                    if opt.get("key") != val:
                        continue
                    for sub in ("required", "optional"):
                        for sname, sspec in opt.get("inputs", {}).get(sub, {}).items():
                            if wi >= len(wv):
                                continue
                            sval = wv[wi]
                            wi += 1
                            if isinstance(sval, list):
                                sval = sval[0] if sval else ""
                            inputs.setdefault("%s.%s" % (name, sname), sval)
        api[str(nid)] = {"class_type": ct, "inputs": inputs}
    return api, nodes, link_map


def rewires_save3d(api, nodes, link_map, prefix_map):
    """Save3DAdvanced 的 viewport_state 必填且无法从 UI 转换 -> 改用 SaveGLB 直连 FILE_3D；
    SaveImageAdvanced 在信号链上但动态 combo 子输入无法从 UI 转换 -> 直接旁路。"""
    remap = {}
    for nid, n in list(api.items()):
        if n["class_type"] == "SaveImageAdvanced":
            src = None
            for inp in nodes[int(nid)].get("inputs", []):
                if inp["name"] == "images" and inp.get("link") is not None:
                    src = link_map[inp["link"]]
            if src:
                remap[nid] = [str(src[0]), src[1]]
    for nid, n in list(api.items()):
        for k, v in list(n["inputs"].items()):
            if isinstance(v, list) and len(v) == 2 and v[0] in remap:
                n["inputs"][k] = list(remap[v[0]])
    for nid, n in list(api.items()):
        if n["class_type"] == "SaveImageAdvanced":
            del api[nid]
        elif n["class_type"] in DROP:
            del api[nid]
    for nid, n in list(api.items()):
        if n["class_type"] != "Save3DAdvanced":
            continue
        src_node = nodes[int(nid)]
        file_node_id = link_map[src_node["inputs"][0]["link"]][0]
        api[nid] = {"class_type": "SaveGLB",
                    "inputs": {"mesh": [str(file_node_id), 0],
                               "filename_prefix": prefix_map.get(nid, PREFIX + "/model")}}


def fill_defaults(api, obj):
    for nid, n in api.items():
        spec = obj[n["class_type"]].get("input", {})
        for k in ("required", "optional"):
            for name, v in spec.get(k, {}).items():
                if name in n["inputs"]:
                    continue
                if isinstance(v[0], list) and v[0]:
                    n["inputs"][name] = v[0][0]
                elif isinstance(v[0], dict) and "default" in v[0]:
                    n["inputs"][name] = v[0]["default"]
    return api


def build_sheet(gid, tag):
    """把四张视角图拼成 4096×1024（front|left|back|right）

    保持长宽比：竖幅图（太刀/双刀是 768×1024）不能直接拉到 1024×1024，
    否则会被横向压扁、模型重建出来也是扁的。改成等比缩放后居中贴在白底方格里。
    """
    from PIL import Image
    ims = []
    for s in SIDES:
        p = os.path.join(DEST, "%s_%s.png" % (gid, s))
        im = Image.open(p).convert("RGB")
        im.thumbnail((1024, 1024), Image.LANCZOS)
        cell = Image.new("RGB", (1024, 1024), (255, 255, 255))
        cell.paste(im, ((1024 - im.width) // 2, (1024 - im.height) // 2))
        ims.append(cell)
    sheet = Image.new("RGB", (4096, 1024), (255, 255, 255))
    for i, im in enumerate(ims):
        sheet.paste(im, (i * 1024, 0))
    name = "mhpixal_%s_%s_%d_4view.png" % (gid, tag, int(time.time()) % 100000)
    sheet.save(os.path.join(INPUT_DIR, name))
    return name


def submit(api):
    body = json.dumps({"prompt": api, "client_id": "mh-gear-pixal"}).encode()
    req = urllib.request.Request(BASE + "/prompt", data=body, headers={"Content-Type": "application/json"})
    try:
        r = json.load(urllib.request.urlopen(req, timeout=120))
    except urllib.error.HTTPError as e:
        print("  提交失败:", e.code, e.read().decode("utf-8", "replace")[:2000])
        return None
    if r.get("node_errors"):
        print("  节点校验错误:", json.dumps(r["node_errors"], ensure_ascii=False)[:2000])
        return None
    return r["prompt_id"]


def wait(pid, timeout=3600):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            h = json.load(urllib.request.urlopen(BASE + "/history/" + pid, timeout=30))
        except Exception:
            time.sleep(3)
            continue
        if pid in h:
            st = h[pid].get("status", {})
            if st.get("completed"):
                return st
            for m in st.get("messages", []):
                if m[0] == "execution_error":
                    return st
        time.sleep(3)
    return {"timeout": True}


# RemeshMesh 参数（可用命令行覆盖）
RS = {"res": 768, "mode": "udf", "band": 1.0, "pb": 0.8, "smooth": 2, "qef": True}
SINGLE = False
TRELLIS = False
TRELLIS_IMG = ""
OUT_SUFFIX = ""      # 同一件装备的变体（比如 ls1m = 太刀的"多视图版"）
NORMAL_BAKE = 1024   # 法线烘焙分辨率


def _fix_params(api, faces, tex_size):
    """把官方模板里的旧参数改成当前 schema 能用的值"""
    for nid, n in api.items():
        if n["class_type"] == "RemeshMesh":
            # 薄刃（太刀）不能用 solid 模式：闭合半径会把比体素还薄的刃"熔"掉，
            # 必须用 udf（文档里修混元碎片用的就是这个）+ 足够高的分辨率
            n["inputs"].update({
                "resolution": RS["res"],
                "sign_mode": RS["mode"], "sign_mode.qef": RS["qef"],
                "sign_mode.fill": 20.0,
                "sign_mode.drop_inverted_components": False,
                "sign_mode.drop_enclosed_components": False,
                "band": RS["band"], "project_back": RS["pb"],
                "fix_poles": True, "smooth_iters": RS["smooth"],
                "drop_small_components": 0.01, "precluster_max_verts": 200000})
        elif n["class_type"] == "DecimateMesh":
            n["inputs"]["target_face_count"] = faces
        elif n["class_type"] == "UnwrapMesh":
            n["inputs"]["resolution"] = tex_size
            n["inputs"]["padding"] = 8   # 模板里是 1 像素，烘焙时图块会互相串色 → 表面出条纹
        elif n["class_type"] == "PrimitiveInt":
            n["inputs"]["value"] = tex_size
        elif n["class_type"] == "BakeTextureFromVoxel":
            n["inputs"]["texture_size"] = tex_size
        elif n["class_type"] == "BakeNormalMapFromMesh":
            n["inputs"]["resolution"] = NORMAL_BAKE
        elif n["class_type"] == "MeshSmoothNormals":
            n["inputs"]["crease_angle"] = 45   # 180 = 全平滑会把硬边抹糊，45 保留棱角
        elif n["class_type"] == "BakeAmbientOcclusion":
            n["inputs"]["resolution"] = 256
        elif n["class_type"] == "ImageCropToMask":
            n["inputs"]["pad_factor"] = 1.15
            n["inputs"]["background"] = "#FFFFFF"
    return api


def _build_pixal_api(gid, obj, k):
    """Pixal3D 多视图（或单视图）"""
    wf = json.load(open(os.path.join(WF, "3d_pixal3d_multi_views.json"), encoding="utf-8"))
    api, nodes, lm = ui_to_api(wf, obj)
    api["364"]["inputs"]["image"] = build_sheet(gid, str(k))
    for nid, x in (("338", 0), ("341", 1024), ("342", 2048), ("345", 3072)):
        api[nid]["inputs"]["crop_region"] = {"x": x, "y": 0, "width": 1024, "height": 1024}
    rewires_save3d(api, nodes, lm, {"372": "%s/%s%s" % (PREFIX, gid, OUT_SUFFIX)})
    api = fill_defaults(api, obj)
    if SINGLE:
        # 单视图重建：只喂正面图。
        # 原因：太刀这种薄刃，正面是宽刃、侧面是一根针；四视图里的"针"会让模型
        # 判定这是张纸片，重建出来薄成一张纸。只看正面时，模型按宽刃轮廓补出实体厚度。
        front_crop = None
        for nid, n in api.items():
            if n["class_type"] == "ImageCropToMask" and n["inputs"].get("images") == ["338", 0]:
                front_crop = nid
        for nid, n in list(api.items()):
            if n["class_type"] == "Pixal3DMultiViewConditioning":
                api[nid] = {"class_type": "Pixal3DConditioning",
                            "inputs": {"clip_vision_model": ["15", 0],
                                       "image": [front_crop or "312", 0],
                                       "camera_angle_x": 49.13}}
                print("  单视图模式：用正面图重建")
    return _fix_params(api, 0, 0) if False else api


def _build_trellis_api(gid, obj):
    """TRELLIS 2 分支：官方模板里 PrimitiveBoolean 翻成 true 就切到 Trellis2Conditioning + trellis_2 权重"""
    wf = json.load(open(os.path.join(WF, "3d_pixal3d_trellis2_image_to_model.json"), encoding="utf-8"))
    api, nodes, lm = ui_to_api(wf, obj)
    for nid, n in api.items():
        if n["class_type"] == "PrimitiveBoolean":
            n["inputs"]["value"] = True
        elif n["class_type"] == "LoadImage":
            n["inputs"]["image"] = TRELLIS_IMG
        elif n["class_type"] == "CLIPVisionLoader":
            n["inputs"]["clip_name"] = "dino_v3_vit_l.safetensors"  # TRELLIS2 用这个 DINO
    rewires_save3d(api, nodes, lm, {"322": "%s/%s%s" % (PREFIX, gid, OUT_SUFFIX)})
    api = fill_defaults(api, obj)
    print("  TRELLIS 2 分支（单图）")
    return api


def do_one(gid, faces, tex_size, tries=3):
    obj = json.load(urllib.request.urlopen(BASE + "/object_info", timeout=120))
    for k in range(tries):
        api = _build_trellis_api(gid, obj) if TRELLIS else _build_pixal_api(gid, obj, k)
        api = _fix_params(api, faces, tex_size)
        t0 = time.time()
        pid = submit(api)
        if not pid:
            print("  提交没过校验，修参数后重试")
            return False
        st = wait(pid)
        ok = st.get("completed") and not st.get("timeout")
        f = newest_output(gid, since=t0 - 5)
        if ok and f:
            dst = os.path.join(DEST, gid + OUT_SUFFIX + ".pixal.glb")
            shutil.copy2(f, dst)
            print("GLB OK 尝试%d %.0fs  %s  %.1f MB" % (k + 1, time.time() - t0, dst, os.path.getsize(dst) / 1048576.0), flush=True)
            return True
        print("  尝试%d 没产物：%s" % (k + 1, json.dumps(st.get("messages", [])[-1:], ensure_ascii=False)[:400]), flush=True)
    return False


def newest_output(gid, since=0):
    d = os.path.join(OUT_ROOT, PREFIX)
    if not os.path.isdir(d):
        return None
    cands = [os.path.join(d, f) for f in os.listdir(d)
             if f.startswith(gid + OUT_SUFFIX + "_") and f.endswith(".glb")]
    cands = [c for c in cands if os.path.getmtime(c) >= since]
    return max(cands, key=os.path.getmtime) if cands else None


def main():
    global SINGLE, TRELLIS, TRELLIS_IMG, OUT_SUFFIX
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    faces = 15000
    tex = 1024
    for a in sys.argv[1:]:
        if a.startswith("--faces="):
            faces = int(a.split("=")[1])
        if a.startswith("--tex="):
            tex = int(a.split("=")[1])
        if a.startswith("--res="):
            RS["res"] = int(a.split("=")[1])
        if a.startswith("--mode="):
            RS["mode"] = a.split("=")[1]
        if a.startswith("--band="):
            RS["band"] = float(a.split("=")[1])
        if a.startswith("--pb="):
            RS["pb"] = float(a.split("=")[1])
        if a.startswith("--smooth="):
            RS["smooth"] = int(a.split("=")[1])
        if a.startswith("--qef="):
            RS["qef"] = a.split("=")[1] == "1"
        if a == "--single":
            SINGLE = True
        if a == "--trellis":
            TRELLIS = True
        if a.startswith("--suffix="):
            OUT_SUFFIX = a.split("=")[1]
        if a.startswith("--trellis-img="):
            TRELLIS_IMG = a.split("=")[1]
    if "--all" in sys.argv:
        ids = sorted(f[:-10] for f in os.listdir(DEST) if f.endswith("_front.png"))
    else:
        ids = args or ["gs4"]
    os.makedirs(DEST, exist_ok=True)
    done, bad = [], []
    for gid in ids:
        missing = [s for s in SIDES if not os.path.exists(os.path.join(DEST, "%s_%s.png" % (gid, s)))]
        if missing:
            print("跳过（缺视角图 %s）: %s" % (",".join(missing), gid))
            continue
        print("=== %s" % gid, flush=True)
        if do_one(gid, faces, tex):
            done.append(gid)
        else:
            bad.append(gid)
    print("完成 %d 件：%s" % (len(done), " ".join(done)))
    if bad:
        print("失败 %d 件：%s" % (len(bad), " ".join(bad)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
