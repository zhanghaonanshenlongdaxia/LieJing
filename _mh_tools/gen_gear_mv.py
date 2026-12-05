# -*- coding: utf-8 -*-
"""四视图 → Pixal3D 多视角重建（阶段 9：按名称和品质生成装备模型）。

链路（照 ComfyUI 自带的 3d_pixal3d_multi_views.json 官方模板精简）：
  四张视角图 → BiRefNet 抠图 → 按遮罩裁切（pad 1.1）→ Pixal3D 多视角条件
  → 结构体素 → 形状两段采样 + 升采样 → 网格 → 贴图阶段 → 体素颜色
  → 减面 → 顶点上色 → 导出 GLB

多视角权重 pixal3d_multiview_int8_convrot.safetensors 必须已在 models/diffusion_models 里。

用法：
    python gen_gear_mv.py gs1                 # 一件
    python gen_gear_mv.py gs1 gs2 --faces 9000
    python gen_gear_mv.py gs1 --skip-views    # 只重跑 3D，复用已有四视图
"""
import json
import os
import shutil
import sys
import time
import urllib.request
import uuid

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen_3d_gear import GEAR  # noqa: E402

COMFY = "http://127.0.0.1:8188"
OUT_ROOT = r"H:\ComfyUI_windows_portable\ComfyUI\output"
INPUT_DIR = r"H:\ComfyUI_windows_portable\ComfyUI\input"
DEST = r"H:\ComfyUI_out_gear"
SIDES = ("front", "left", "back", "right")


def post(url, payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(req, timeout=300).read().decode())


def get(url):
    return json.loads(urllib.request.urlopen(url, timeout=120).read().decode())


def run(wf, timeout=3600):
    r = post(COMFY + "/prompt", {"prompt": wf, "client_id": "mh-mv-" + uuid.uuid4().hex[:6]})
    if "prompt_id" not in r:
        print("提交被拒:", json.dumps(r, ensure_ascii=False)[:4000])
        return None
    pid = r["prompt_id"]
    t0 = time.time()
    last = 0
    while True:
        time.sleep(5)
        try:
            h = get(COMFY + "/history/" + pid)
        except Exception:
            continue
        e = h.get(pid)
        if e:
            st = e.get("status", {})
            if st.get("status_str") == "error":
                print("ERROR", json.dumps(st, ensure_ascii=False)[:4000])
                return None
            if st.get("completed"):
                return e.get("outputs", {})
        if time.time() - last > 120:
            last = time.time()
            print("  ... %.0fs" % (time.time() - t0), flush=True)
        if time.time() - t0 > timeout:
            print("超时")
            return None


def node(cls, **inputs):
    return {"class_type": cls, "inputs": inputs}


def build_wf(gid, views, faces, seed):
    wf = {
        "unet": node("UNETLoader", unet_name="pixal3d_multiview_int8_convrot.safetensors", weight_dtype="default"),
        "clipv": node("CLIPVisionLoader", clip_name="dino_v3_L_naf_fp32.safetensors"),
        "vae_shape": node("VAELoader", vae_name="trellis_2_shape_vae_bf16.safetensors"),
        "vae_tex": node("VAELoader", vae_name="trellis_2_texture_vae_bf16.safetensors"),
        "bgm": node("LoadBackgroundRemovalModel", bg_removal_name="birefnet.safetensors"),
        "latent": node("EmptyTrellis2LatentStructure", batch_size=1),
        "ms": node("ModelSamplingSD3", model=["unet", 0], shift=5),
        "cfg1": node("CFGOverride", model=["unet", 0], cfg=1, start_percent=0.667, end_percent=1),
        "rc1": node("RescaleCFG", model=["cfg1", 0], multiplier=0.7),
        "cfg2": node("CFGOverride", model=["unet", 0], cfg=1, start_percent=0.769, end_percent=1),
        "rc2": node("RescaleCFG", model=["cfg2", 0], multiplier=0.5),
    }
    for s in SIDES:
        wf["img_" + s] = node("LoadImage", image=views[s])
        wf["rm_" + s] = node("RemoveBackground", bg_removal_model=["bgm", 0], image=["img_" + s, 0])
        wf["crop_" + s] = node("ImageCropToMask", images=["img_" + s, 0], masks=["rm_" + s, 0],
                               width=1024, height=1024, pad_factor=1.1, grow_mask=0)
        wf["dbg_" + s] = node("SaveImage", images=["crop_" + s, 0], filename_prefix="mhgear_view/" + gid + "_" + s)
    wf["cond"] = node("Pixal3DMultiViewConditioning", clip_vision_model=["clipv", 0], fov=20,
                      front=["crop_front", 0], left=["crop_left", 0], back=["crop_back", 0], right=["crop_right", 0])
    wf["ks1"] = node("KSampler", model=["rc1", 0], positive=["cond", 0], negative=["cond", 1],
                     latent_image=["latent", 0], seed=seed, steps=12, cfg=7.5,
                     sampler_name="euler", scheduler="normal", denoise=1)
    wf["vox"] = node("VaeDecodeStructureTrellis2", samples=["ks1", 0], vae=["vae_shape", 0], resolution="32")
    wf["shape1"] = node("Trellis2ShapeStage", positive=["cond", 0], negative=["cond", 1], voxel=["vox", 0])
    wf["ks2"] = node("KSampler", model=["rc2", 0], positive=["shape1", 0], negative=["shape1", 1],
                     latent_image=["shape1", 2], seed=seed, steps=20, cfg=7.5,
                     sampler_name="euler", scheduler="normal", denoise=1)
    wf["up"] = node("Trellis2UpsampleStage", positive=["shape1", 0], negative=["shape1", 1],
                    shape_latent=["ks2", 0], vae=["vae_shape", 0], target_resolution=1536)
    wf["ks3"] = node("KSampler", model=["rc2", 0], positive=["up", 0], negative=["up", 1],
                     latent_image=["up", 2], seed=seed, steps=12, cfg=7.5,
                     sampler_name="euler", scheduler="simple", denoise=1)
    wf["mesh"] = node("VaeDecodeShapeTrellis", samples=["ks3", 0], vae=["vae_shape", 0])
    wf["tex1"] = node("Trellis2TextureStage", positive=["up", 0], negative=["up", 1], shape_latent=["ks3", 0])
    wf["ks4"] = node("KSampler", model=["unet", 0], positive=["tex1", 0], negative=["tex1", 1],
                     latent_image=["tex1", 2], seed=seed + 1, steps=12, cfg=1,
                     sampler_name="euler", scheduler="normal", denoise=1)
    wf["vcol"] = node("VaeDecodeTextureTrellis", samples=["ks4", 0], vae=["vae_tex", 0], shape_subdivides=["mesh", 1])
    wf["dec"] = node("DecimateMesh", mesh=["mesh", 0], target_face_count=faces)
    wf["paint"] = node("PaintMesh", mesh=["dec", 0], voxel_colors=["vcol", 0])
    wf["smooth"] = node("MeshSmoothNormals", mesh=["paint", 0], crease_angle=180)
    wf["file"] = node("MeshToFile3D", mesh=["smooth", 0])
    wf["save"] = node("Save3DAdvanced", model_3d=["file", 0], filename_prefix="mhgear/" + gid, width=512, height=512)
    return wf


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    faces = 9000
    for a in sys.argv[1:]:
        if a.startswith("--faces="):
            faces = int(a.split("=")[1])
    ids = args or list(GEAR.keys())
    os.makedirs(DEST, exist_ok=True)
    ok, bad = [], []
    for gid in ids:
        if gid not in GEAR:
            print("未知装备 id:", gid)
            return 1
        print("=== %s  %s（品质 %d）" % (gid, GEAR[gid]["cn"], GEAR[gid]["quality"]), flush=True)
        views = {}
        for s in SIDES:
            src = os.path.join(DEST, "%s_%s.png" % (gid, s))
            if not os.path.exists(src):
                print("缺少视角图 %s，先跑 gen_views.py %s" % (src, gid))
                bad.append(gid)
                break
            name = "mhmv_%s_%s.png" % (gid, s)
            shutil.copy2(src, os.path.join(INPUT_DIR, name))
            views[s] = name
        if len(views) != 4:
            continue
        t0 = time.time()
        outs = run(build_wf(gid, views, faces, 42))
        if outs is None:
            print("多视角重建失败", flush=True)
            bad.append(gid)
            continue
        d = os.path.join(OUT_ROOT, "mhgear")
        cands = [os.path.join(d, f) for f in os.listdir(d)
                 if f.startswith(gid) and f.lower().endswith((".glb", ".gltf"))]
        if not cands:
            print("没找到导出的 GLB", flush=True)
            bad.append(gid)
            continue
        src = max(cands, key=os.path.getmtime)
        dst = os.path.join(DEST, gid + ".glb")
        shutil.copy2(src, dst)
        print("GLB OK %.0fs  %s  %.1f KB" % (time.time() - t0, dst, os.path.getsize(dst) / 1024.0), flush=True)
        ok.append(gid)
    print("完成 %d 件：%s" % (len(ok), " ".join(ok)))
    if bad:
        print("失败 %d 件：%s" % (len(bad), " ".join(bad)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
