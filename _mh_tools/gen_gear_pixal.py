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
    """把四张视角图拼成 4096×1024（front|left|back|right）"""
    from PIL import Image
    ims = []
    for s in SIDES:
        p = os.path.join(DEST, "%s_%s.png" % (gid, s))
        im = Image.open(p).convert("RGB").resize((1024, 1024), Image.LANCZOS)
        ims.append(im)
    sheet = Image.new("RGB", (4096, 1024), (255, 255, 255))
    for i, im in enumerate(ims):
        sheet.paste(im, (i * 1024, 0))
    name = "mhpixal_%s_%s_4view.png" % (gid, tag)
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


def do_one(gid, faces, tex_size, tries=3):
    obj = json.load(urllib.request.urlopen(BASE + "/object_info", timeout=120))
    wf = json.load(open(os.path.join(WF, "3d_pixal3d_multi_views.json"), encoding="utf-8"))
    api, nodes, lm = ui_to_api(wf, obj)
    for k in range(tries):
        tag = "%d" % k
        sheet = build_sheet(gid, tag)
        api["364"]["inputs"]["image"] = sheet
        for nid, x in (("338", 0), ("341", 1024), ("342", 2048), ("345", 3072)):
            api[nid]["inputs"]["crop_region"] = {"x": x, "y": 0, "width": 1024, "height": 1024}
        rewires_save3d(api, nodes, lm, {"372": "%s/%s" % (PREFIX, gid)})
        api = fill_defaults(api, obj)
        # ---- 参数按当前 schema 修正 ----
        for nid, n in api.items():
            if n["class_type"] == "RemeshMesh":
                n["inputs"].update({
                    "resolution": 384,
                    "sign_mode": "solid", "sign_mode.fill": 20.0, "sign_mode.qef": False,
                    "band": 1.0, "project_back": 0.5, "fix_poles": True,
                    "smooth_iters": 2, "drop_small_components": 0.01,
                    "precluster_max_verts": 200000})
            elif n["class_type"] == "DecimateMesh":
                n["inputs"]["target_face_count"] = faces
            elif n["class_type"] == "UnwrapMesh":
                n["inputs"]["resolution"] = tex_size
            elif n["class_type"] == "PrimitiveInt":
                n["inputs"]["value"] = tex_size
            elif n["class_type"] == "BakeTextureFromVoxel":
                n["inputs"]["texture_size"] = tex_size
            elif n["class_type"] == "BakeNormalMapFromMesh":
                n["inputs"]["resolution"] = 512
            elif n["class_type"] == "BakeAmbientOcclusion":
                n["inputs"]["resolution"] = 256
        t0 = time.time()
        pid = submit(api)
        if not pid:
            print("  提交没过校验，修参数后重试")
            return False
        st = wait(pid)
        ok = st.get("completed") and not st.get("timeout")
        f = newest_output(gid, since=t0 - 5)
        if ok and f:
            dst = os.path.join(DEST, gid + ".pixal.glb")
            shutil.copy2(f, dst)
            print("GLB OK 尝试%d %.0fs  %.1f MB" % (k + 1, time.time() - t0, os.path.getsize(dst) / 1048576.0), flush=True)
            return True
        print("  尝试%d 没产物：%s" % (k + 1, json.dumps(st.get("messages", [])[-1:], ensure_ascii=False)[:400]), flush=True)
    return False


def newest_output(gid, since=0):
    d = os.path.join(OUT_ROOT, PREFIX)
    if not os.path.isdir(d):
        return None
    cands = [os.path.join(d, f) for f in os.listdir(d) if f.startswith(gid) and f.endswith(".glb")]
    cands = [c for c in cands if os.path.getmtime(c) >= since]
    return max(cands, key=os.path.getmtime) if cands else None


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    faces = 15000
    tex = 1024
    for a in sys.argv[1:]:
        if a.startswith("--faces="):
            faces = int(a.split("=")[1])
        if a.startswith("--tex="):
            tex = int(a.split("=")[1])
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
