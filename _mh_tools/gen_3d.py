# -*- coding: utf-8 -*-
"""AI 生成 3D 模型（路线图阶段 4.1）：设定图 → 抠图 → Hunyuan3D v2.0 图生 3D → GLB。

★ 为什么走 v2.0 节点链而不是 Hy3D_2_1SimpleMeshGen：
  本机 diffusion_models 里的 hunyuan3d-dit-v2-0.fp16.ckpt 是 **2.0 架构**（键名 latent_in / time_in.in_layer），
  2.1 架构是 x_embedder / t_embedder.mlp。拿 2.0 权重去填 2.1 的网络会报 "Missing key(s) in state_dict"。
  （同一条踩坑记录见 D:\\GodotGame\\神品炼药师\\tools\\ai\\comfy_client.py）

★ 设定图用 MiniMax H3 image 生成（本机两套 Qwen-Image 都不可用，见 gen_tex.py 的注释）。

用法：
    python gen_3d.py                # 全部
    python gen_3d.py gs             # 只生成指定名字
    python gen_3d.py gs --skip-img  # 复用已有的设定图，只重跑 3D
"""
import json
import os
import shutil
import sys
import time
import urllib.request
import uuid

import numpy as np
from PIL import Image, ImageFilter

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

COMFY = "http://127.0.0.1:8188"
OUT_ROOT = r"H:\ComfyUI_windows_portable\ComfyUI\output"
INPUT_DIR = r"H:\ComfyUI_windows_portable\ComfyUI\input"
DEST = r"H:\ComfyUI_out_3d"

IMG_SIZE = 1024
STEPS = 30
GUIDANCE = 5.5
OCTREE = 384
# 武器 12000 面没问题；角要实例化 4~6 根，用环境变量压到 3000
MAX_FACES = int(os.environ.get("MAX_FACES", "12000"))

# 设定图提示词要点：单一物体、完整入镜、纯白背景、侧视、无透视 —— 图生 3D 最吃这几条
STYLE = ("{what}, single object centered, whole object fully visible in frame, "
         "side view, orthographic, plain pure white background, "
         "studio product photo, soft even lighting, sharp focus, high detail")

MODELS = {
    # 大剑：宽刃、带护手
    "gs": "a fantasy greatsword with a wide heavy steel blade, bone crossguard and leather wrapped grip",
    # 太刀：细长微弯
    "ls": "a long slender katana sword with a slightly curved thin steel blade, round gold guard and wrapped handle",
    # 双刀：短刃（前两版都不行："short hunting dagger" 两头都像刃；"wide-bladed hunting knife" 出来是把菜刀）
    "db": ("a short straight sword with a narrow double-edged steel blade pointing to the right, "
           "simple small crossguard, short thin leather-wrapped grip on the left"),
    # 怪物角：断角逻辑只切换可见性，所以可以整体刚性替换
    "horn": ("a single curved ridged dragon horn with a sharp pointed tip, ivory bone color, "
             "thick base on the left, tip curving up to the right"),
}


def post(url, payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(req, timeout=300).read().decode())


def get(url):
    return json.loads(urllib.request.urlopen(url, timeout=120).read().decode())


def run(wf, timeout=3600):
    r = post(COMFY + "/prompt", {"prompt": wf, "client_id": "mh-3d-" + uuid.uuid4().hex[:6]})
    if "prompt_id" not in r:
        print("提交被拒:", json.dumps(r, ensure_ascii=False)[:3000])
        return None
    pid = r["prompt_id"]
    t0 = time.time()
    while True:
        time.sleep(3)
        try:
            h = get(COMFY + "/history/" + pid)
        except Exception:
            continue
        e = h.get(pid)
        if e:
            st = e.get("status", {})
            if st.get("status_str") == "error":
                print("ERROR", json.dumps(st, ensure_ascii=False)[:3000])
                return None
            if st.get("completed"):
                return e.get("outputs", {})
        if time.time() - t0 > timeout:
            print("超时")
            return None


def gen_image(name):
    """用 H3 生成设定图"""
    prompt = STYLE.format(what=MODELS[name])
    wf = {
        "unet": {"class_type": "UNETLoader", "inputs": {
            "unet_name": "minimax_h3_image_pruned_w4a8.safetensors", "weight_dtype": "default"}},
        "clip": {"class_type": "CLIPLoader", "inputs": {
            "clip_name": "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors",
            "type": "minimax", "device": "default"}},
        "vae": {"class_type": "VAELoader",
                "inputs": {"vae_name": "minimax_h3_image_vae_fp16.safetensors"}},
        "cond": {"class_type": "MiniMaxH3ImageConditioning", "inputs": {
            "clip": ["clip", 0], "prompt": prompt,
            "width": IMG_SIZE, "height": IMG_SIZE}},
        "zero": {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["cond", 0]}},
        "ks": {"class_type": "KSampler", "inputs": {
            "model": ["unet", 0], "positive": ["cond", 0], "negative": ["zero", 0],
            "latent_image": ["cond", 1], "seed": 5200 + abs(hash(name)) % 900,
            "steps": 20, "cfg": 1.0, "sampler_name": "euler",
            "scheduler": "simple", "denoise": 1.0}},
        "dec": {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["vae", 0]}},
        "save": {"class_type": "SaveImage", "inputs": {"images": ["dec", 0], "filename_prefix": "c3d_" + name}},
    }
    outs = run(wf)
    if not outs:
        return None
    for out in outs.values():
        for it in out.get("images", []):
            src = os.path.join(OUT_ROOT, it.get("subfolder", ""), it["filename"])
            dst = os.path.join(DEST, name + "_ref.png")
            shutil.copy2(src, dst)
            return dst
    return None


def make_masked(src, name):
    """白底抠图：非白区域当遮罩，存成 RGBA（LoadImage 的 MASK 输出就是 alpha）"""
    im = Image.open(src).convert("RGB")
    a = np.asarray(im, dtype=np.float32) / 255.0
    # 背景是纯白 → 用"离白多远"当前景概率，再做一次形态学清理
    d = 1.0 - a.min(axis=2)
    m = (d > 0.08).astype(np.uint8) * 255
    mi = Image.fromarray(m, "L").filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(1.2))
    m = np.asarray(mi, dtype=np.float32) / 255.0
    m = np.clip((m - 0.35) * 3.0, 0, 1)
    rgba = np.dstack([a, m])
    out = Image.fromarray(np.clip(rgba * 255 + 0.5, 0, 255).astype(np.uint8), "RGBA")
    dst = os.path.join(INPUT_DIR, "mh3d_" + name + ".png")
    out.save(dst)
    return dst, float(m.mean())


def gen_mesh(name, masked_name):
    wf = {
        "img": {"class_type": "LoadImage", "inputs": {"image": masked_name}},
        "model": {"class_type": "Hy3DModelLoader", "inputs": {
            "model": "hunyuan3d-dit-v2-0.fp16.ckpt",
            "attention_mode": "sdpa", "cublas_ops": False}},
        "gen": {"class_type": "Hy3DGenerateMesh", "inputs": {
            "pipeline": ["model", 0], "image": ["img", 0], "mask": ["img", 1],
            "guidance_scale": GUIDANCE, "steps": STEPS, "seed": 42, "force_offload": True}},
        "dec": {"class_type": "Hy3DVAEDecode", "inputs": {
            "vae": ["model", 1], "latents": ["gen", 0],
            "box_v": 1.01, "octree_resolution": OCTREE, "num_chunks": 4000,
            "mc_level": 0, "mc_algo": "mc", "enable_flash_vdm": True, "force_offload": True}},
        "post": {"class_type": "Hy3DPostprocessMesh", "inputs": {
            "trimesh": ["dec", 0], "remove_floaters": True, "remove_degenerate_faces": True,
            "reduce_faces": True, "max_facenum": MAX_FACES, "smooth_normals": True}},
        "save": {"class_type": "Hy3DExportMesh", "inputs": {
            "trimesh": ["post", 0], "filename_prefix": "mh3d/" + name,
            "file_format": "glb", "save_file": True}},
    }
    # Hy3DExportMesh 的结果不写进 history 的 outputs（run 拿到的可能是空 dict），
    # 所以只能去 output/mh3d/ 里找最新那个
    if run(wf) is None:
        return None
    d = os.path.join(OUT_ROOT, "mh3d")
    cands = [os.path.join(d, f) for f in os.listdir(d) if f.startswith(name) and f.endswith(".glb")]
    if not cands:
        return None
    src = max(cands, key=os.path.getmtime)
    dst = os.path.join(DEST, name + ".glb")
    shutil.copy2(src, dst)
    return dst


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    names = args or list(MODELS.keys())
    os.makedirs(DEST, exist_ok=True)
    for n in names:
        if n not in MODELS:
            print("未知模型名:", n)
            return 1
        print("=== %s" % n, flush=True)
        ref = os.path.join(DEST, n + "_ref.png")
        if "--skip-img" in sys.argv and os.path.exists(ref):
            print("复用设定图", ref)
        else:
            t0 = time.time()
            ref = gen_image(n)
            if not ref:
                print("设定图失败")
                continue
            print("设定图 OK %.0fs" % (time.time() - t0), flush=True)
        masked, cover = make_masked(ref, n)
        print("抠图完成，前景占比 %.1f%%" % (cover * 100), flush=True)
        t0 = time.time()
        glb = gen_mesh(n, os.path.basename(masked))
        if not glb:
            print("3D 生成失败")
            continue
        print("GLB OK %.0fs  %s  %.1f KB" % (time.time() - t0, glb, os.path.getsize(glb) / 1024.0), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
