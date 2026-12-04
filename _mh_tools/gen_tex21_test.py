# -*- coding: utf-8 -*-
"""Qwen Image 2.1 turbo 参数对比（临时脚本）。

本机的 qwen-image-2512 Q4 GGUF 出来的全是结构性彩噪（家族项目的历史产物也一样），
所以换成 qwen_image_2.1_turbo_int8_convrot + qwen3.5_9b_qwen_image_2.1_pe_t2i + qwen_image_2.1_vae。
节点链按 comfy_extras/nodes_qwen.py 里 TextEncodeQwenImage21 的输出（正/负条件 + 空 latent）。
"""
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
DEST = r"H:\ComfyUI_out_tex\test21"
SIZE = int(os.environ.get("SIZE", "512"))

NEG = ("text, letters, watermark, signature, logo, frame, border, "
       "people, person, hands, creatures, animals, "
       "horizon, sky, landscape, side view, perspective, composition, subject, "
       "large single object, huge boulder, close-up, macro, "
       "bright light, glow, lens flare, spotlight, bright spot, "
       "shadow, dark shadow, dark blob, vignette, dark corners, gradient, blurry")

PROMPT = ("dense short green grass blades filling the entire frame, every pixel is grass, "
          "top-down orthographic view, uniform even lighting, no shadows, "
          "seamless tileable texture, muted natural green, no text")
PROMPT_B = ("short green grass ground cover, top-down view, flat even lighting, "
            "seamless tileable texture, muted natural green")
PROMPT_C = ("seamless tileable grass texture, top-down photo of a lawn, "
            "uniform even lighting, muted natural green")

# (标签, steps, cfg, prompt)
COMBOS = [
    ("apple", 16, 1.0, "a red apple on a plain white background, product photo"),
    ("car", 16, 1.0, "a blue sports car on a plain white background, product photo"),
]


def post(url, payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(req, timeout=180).read().decode())


def get(url):
    return json.loads(urllib.request.urlopen(url, timeout=120).read().decode())


def build():
    wf = {
        "unet": {"class_type": "UNETLoader", "inputs": {
            "unet_name": "qwen_image_2.1_turbo_int8_convrot.safetensors",
            "weight_dtype": "default"}},
        "shift": {"class_type": "ModelSamplingAuraFlow",
                  "inputs": {"model": ["unet", 0], "shift": 3.0}},
        "clip": {"class_type": "CLIPLoader", "inputs": {
            "clip_name": "qwen3.5_9b_qwen_image_2.1_pe_t2i.int8_convrot.safetensors",
            "type": "qwen_image", "device": "default"}},
        "vae": {"class_type": "VAELoader",
                "inputs": {"vae_name": "qwen_image_2.1_vae_bf16.safetensors"}},
    }
    for i, (tag, steps, cfg, prompt) in enumerate(COMBOS):
        wf[f"e{i}"] = {"class_type": "TextEncodeQwenImage21", "inputs": {
            "clip": ["clip", 0], "prompt": prompt, "negative_prompt": NEG,
            "resolution": SIZE}}
        wf[f"s{i}"] = {"class_type": "KSampler", "inputs": {
            "model": ["shift", 0], "positive": [f"e{i}", 0], "negative": [f"e{i}", 1],
            "latent_image": [f"e{i}", 2], "seed": 9100 + i * 37,
            "steps": steps, "cfg": cfg, "sampler_name": "euler",
            "scheduler": "simple", "denoise": 1.0}}
        wf[f"d{i}"] = {"class_type": "VAEDecode",
                       "inputs": {"samples": [f"s{i}", 0], "vae": ["vae", 0]}}
        wf[f"o{i}"] = {"class_type": "SaveImage",
                       "inputs": {"images": [f"d{i}", 0], "filename_prefix": f"t21_{tag}"}}
    return wf


def main():
    os.makedirs(DEST, exist_ok=True)
    r = post(COMFY + "/prompt", {"prompt": build(), "client_id": "mh-tex21"})
    if "prompt_id" not in r:
        print("提交被拒:", json.dumps(r, ensure_ascii=False)[:3000])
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
                print("ERROR", json.dumps(st, ensure_ascii=False)[:3000])
                return 2
            if st.get("completed"):
                for node, out in (e.get("outputs") or {}).items():
                    for it in out.get("images", []):
                        f = it.get("filename")
                        if not f:
                            continue
                        idx = int(node[1:]) if node[1:].isdigit() else -1
                        tag = COMBOS[idx][0] if 0 <= idx < len(COMBOS) else f
                        shutil.copy2(os.path.join(OUT_ROOT, it.get("subfolder", ""), f),
                                     os.path.join(DEST, tag + ".png"))
                        print("OK", tag, "%.0fs" % (time.time() - t0), flush=True)
                return 0
        if time.time() - t0 > 1800:
            print("超时")
            return 3


if __name__ == "__main__":
    sys.exit(main())
