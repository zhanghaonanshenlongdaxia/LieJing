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
    try:
        return json.loads(urllib.request.urlopen(req, timeout=300).read().decode())
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")
        print("HTTP %d: %s" % (e.code, body[:4000]))
        return {}


def get(url):
    return json.loads(urllib.request.urlopen(url, timeout=120).read().decode())


def run(wf, timeout=3600, front=False):
    payload = {"prompt": wf, "client_id": "mh-mv-" + uuid.uuid4().hex[:6]}
    if front:
        payload["front"] = True  # 插队到队列最前面（批量出图时用来先跑试点）
    r = post(COMFY + "/prompt", payload)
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


def build_wf(gid, views, faces, seed, single=False, tex=False):
    """single=True：只用正面图 + 已装的 Pixal3D 单视角权重（用来在多视角权重到位前验证整条链路）"""
    wf = {
        "unet": node("UNETLoader", unet_name="pixal3d_int8_convrot.safetensors" if single else "pixal3d_multiview_int8_convrot.safetensors",
                     weight_dtype="default"),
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
    sides = ("front",) if single else SIDES
    for s in sides:
        wf["img_" + s] = node("LoadImage", image=views[s])
        wf["rm_" + s] = node("RemoveBackground", bg_removal_model=["bgm", 0], image=["img_" + s, 0])
        wf["crop_" + s] = node("ImageCropToMask", images=["img_" + s, 0], masks=["rm_" + s, 0],
                               width=1024, height=1024, pad_factor=1.1, grow_mask=0, background="#000000")
        wf["dbg_" + s] = node("SaveImage", images=["crop_" + s, 0], filename_prefix="mhgear_view/" + gid + "_" + s)
    if single:
        wf["cond"] = node("Pixal3DConditioning", clip_vision_model=["clipv", 0], image=["crop_front", 0], camera_angle_x=20)
    else:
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
    wf["dec"] = node("DecimateMesh", mesh=["mesh", 0], target_face_count=faces, placement_mode="midpoint")
    if tex:
        # 贴图路线：展开 UV → 从体素颜色烘焙 1024 贴图 → 应用到网格
        wf["unwrap"] = node("UnwrapMesh", mesh=["dec", 0], segmenter="pec", resolution=2048, padding=4, weld_distance=0.001)
        wf["bake"] = node("BakeTextureFromVoxel", mesh=["unwrap", 0], voxel_colors=["vcol", 0],
                          texture_size=1024, reference_mesh=["mesh", 0])
        wf["apply"] = node("ApplyTextureToMesh", mesh=["unwrap", 0], base_color=["bake", 0])
        wf["smooth"] = node("MeshSmoothNormals", mesh=["apply", 0], crease_angle=60)
    else:
        # 顶点色路线
        wf["paint"] = node("PaintMesh", mesh=["dec", 0], voxel_colors=["vcol", 0])
        wf["smooth"] = node("MeshSmoothNormals", mesh=["paint", 0], crease_angle=180)
    wf["file"] = node("MeshToFile3D", mesh=["smooth", 0])
    # SaveGLB 只吃网格 / 3D 文件，不需要 3D 视口状态（Save3DAdvanced 在 API 里要 viewport_state，没法从脚本给）
    wf["save"] = node("SaveGLB", mesh=["file", 0], filename_prefix="mhgear/" + gid)
    return wf


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    faces = 0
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
        dst = os.path.join(DEST, gid + (".tex.glb" if "--tex" in sys.argv else ".glb"))
        if os.path.exists(dst) and "--force" not in sys.argv:
            print("=== %s 已有 GLB，跳过" % gid, flush=True)
            continue
        if not faces:
            faces = 5000 if gid.startswith("a") else 8000  # 护甲部件小一点，武器细一点
        print("=== %s  %s（品质 %d）" % (gid, GEAR[gid]["cn"], GEAR[gid]["quality"]), flush=True)
        views = {}
        need = ("front",) if "--single" in sys.argv else SIDES
        for s in need:
            src = os.path.join(DEST, "%s_%s.png" % (gid, s))
            if not os.path.exists(src):
                print("缺少视角图 %s，先跑 gen_views.py %s" % (src, gid))
                bad.append(gid)
                break
            name = "mhmv_%s_%s.png" % (gid, s)
            shutil.copy2(src, os.path.join(INPUT_DIR, name))
            views[s] = name
        if len(views) != len(need):
            continue
        t0 = time.time()
        single = "--single" in sys.argv
        outs = run(build_wf(gid, views, faces, 42, single=single, tex="--tex" in sys.argv), front="--front" in sys.argv)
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
        dst = os.path.join(DEST, gid + (".tex.glb" if "--tex" in sys.argv else ".glb"))
        shutil.copy2(src, dst)
        print("GLB OK %.0fs  %s  %.1f KB" % (time.time() - t0, dst, os.path.getsize(dst) / 1024.0), flush=True)
        ok.append(gid)
    print("完成 %d 件：%s" % (len(ok), " ".join(ok)))
    if bad:
        print("失败 %d 件：%s" % (len(bad), " ".join(bad)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
