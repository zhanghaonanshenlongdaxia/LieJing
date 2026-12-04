# -*- coding: utf-8 -*-
"""提示词变体对比（临时脚本）：一次提交多条分支，比较哪种骨架能出均匀的材质贴图。"""
import json
import os
import shutil
import sys
import time
import urllib.request

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

COMFY = "http://127.0.0.1:8188"
OUT_ROOT = r"H:\ComfyUI_windows_portable\ComfyUI\output"
DEST = r"H:\ComfyUI_out_tex\test"
SIZE = int(os.environ.get("SIZE", "512"))

NEG = ("text, letters, watermark, signature, logo, frame, border, "
       "people, person, hands, creatures, animals, "
       "horizon, sky, landscape, side view, perspective, composition, subject, "
       "large single object, huge boulder, close-up, macro, "
       "bright light, glow, lens flare, spotlight, bright spot, "
       "shadow, dark shadow, dark blob, vignette, dark corners, gradient, blurry")

VARIANTS = {
    # 变体 A：gen_terrain_tiles.py 第 4 版骨架（去掉一切构图词与程度词）
    "A": ("top-down overhead view of short green grass, flat ground surface, "
          "fine granular detail, even flat lighting, seamless tileable texture, "
          "muted natural green, no text"),
    # 变体 B：强调"每一像素都是材质" + 正交
    "B": ("dense short green grass blades filling the entire frame, every pixel is grass, "
          "top-down orthographic view, uniform even lighting, no shadows, "
          "seamless tileable texture, muted natural green, no text"),
    # 变体 C：PBR 材质图的说法
    "C": ("PBR albedo texture map of short green grass, seamless tileable, "
          "uniform flat lighting, top-down orthographic, full frame coverage, "
          "muted natural green, no text"),
    # 变体 D：只说材质名 + 平铺
    "D": ("seamless tileable grass texture, uniform, top-down, flat even lighting, "
          "muted natural green, game texture, no text"),
}


def post(url, payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(req, timeout=180).read().decode())


def get(url):
    return json.loads(urllib.request.urlopen(url, timeout=120).read().decode())


def build(names):
    wf = {
        "unet": {"class_type": "UnetLoaderGGUF",
                 "inputs": {"unet_name": "qwen-image-2512-Q4_K_M.gguf"}},
        "lora": {"class_type": "LoraLoaderModelOnly", "inputs": {
            "model": ["unet", 0],
            "lora_name": "Qwen-Image-2512-Lightning-4steps-V1.0-bf16.safetensors",
            "strength_model": 1.0}},
        "shift": {"class_type": "ModelSamplingAuraFlow",
                  "inputs": {"model": ["lora", 0], "shift": 3.1}},
        "clip": {"class_type": "CLIPLoader", "inputs": {
            "clip_name": "qwen_2.5_vl_7b_fp8_scaled.safetensors",
            "type": "qwen_image", "device": "default"}},
        "vae": {"class_type": "VAELoader",
                "inputs": {"vae_name": "qwen_image_vae.safetensors"}},
    }
    for i, name in enumerate(names):
        wf[f"p{i}"] = {"class_type": "CLIPTextEncode",
                       "inputs": {"clip": ["clip", 0], "text": VARIANTS[name]}}
        wf[f"n{i}"] = {"class_type": "CLIPTextEncode",
                       "inputs": {"clip": ["clip", 0], "text": NEG}}
        wf[f"l{i}"] = {"class_type": "EmptySD3LatentImage", "inputs": {
            "width": SIZE, "height": SIZE, "batch_size": 1}}
        wf[f"s{i}"] = {"class_type": "KSampler", "inputs": {
            "model": ["shift", 0], "positive": [f"p{i}", 0], "negative": [f"n{i}", 0],
            "latent_image": [f"l{i}", 0], "seed": 9100 + i * 37,
            "steps": 4, "cfg": 4.0, "sampler_name": "euler",
            "scheduler": "simple", "denoise": 1.0}}
        wf[f"d{i}"] = {"class_type": "VAEDecode",
                       "inputs": {"samples": [f"s{i}", 0], "vae": ["vae", 0]}}
        wf[f"o{i}"] = {"class_type": "SaveImage",
                       "inputs": {"images": [f"d{i}", 0], "filename_prefix": f"tt_{name}"}}
    return wf


def main():
    names = [a for a in sys.argv[1:] if not a.startswith("-")] or list(VARIANTS.keys())
    os.makedirs(DEST, exist_ok=True)
    r = post(COMFY + "/prompt", {"prompt": build(names), "client_id": "mh-tex-test"})
    if "prompt_id" not in r:
        print("提交被拒:", json.dumps(r, ensure_ascii=False)[:2000])
        return 1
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
                print("ERROR", json.dumps(st, ensure_ascii=False)[:2000])
                return 2
            if st.get("completed"):
                for node, out in (e.get("outputs") or {}).items():
                    for it in out.get("images", []):
                        f = it.get("filename")
                        if not f:
                            continue
                        idx = int(node[1:]) if node[1:].isdigit() else -1
                        name = names[idx] if 0 <= idx < len(names) else f
                        shutil.copy2(os.path.join(OUT_ROOT, it.get("subfolder", ""), f),
                                     os.path.join(DEST, name + ".png"))
                        print("OK", name, "%.0fs" % (time.time() - t0), flush=True)
                return 0
        if time.time() - t0 > 1800:
            print("超时")
            return 3


if __name__ == "__main__":
    sys.exit(main())
