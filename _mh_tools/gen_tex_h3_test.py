# -*- coding: utf-8 -*-
"""MiniMax H3 image 本地模型测试（临时脚本）。

节点链：UNETLoader(minimax_h3_image_pruned_w4a8) + CLIPLoader(type=minimax)
      + VAELoader(minimax_h3_image_vae_fp16) + MiniMaxH3ImageConditioning
      + KSampler + VAEDecode + SaveImage
先用"红苹果 / 蓝跑车"判定文本编码器是否生效。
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
DEST = r"H:\ComfyUI_out_tex\test_h3"
SIZE = int(os.environ.get("SIZE", "512"))
CLIP = os.environ.get("CLIP", "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors")

# (标签, steps, cfg, prompt)
COMBOS = [
    ("apple", 20, 1.0, "a red apple on a plain white background, product photo"),
    ("grass", 20, 1.0,
     "dense short green grass blades filling the entire frame, every pixel is grass, "
     "top-down orthographic view, uniform even lighting, no shadows, "
     "seamless tileable texture, muted natural green, no text"),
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
            "unet_name": "minimax_h3_image_pruned_w4a8.safetensors",
            "weight_dtype": "default"}},
        "clip": {"class_type": "CLIPLoader", "inputs": {
            "clip_name": CLIP, "type": "minimax", "device": "default"}},
        "vae": {"class_type": "VAELoader",
                "inputs": {"vae_name": "minimax_h3_image_vae_fp16.safetensors"}},
    }
    for i, (tag, steps, cfg, prompt) in enumerate(COMBOS):
        wf[f"e{i}"] = {"class_type": "MiniMaxH3ImageConditioning", "inputs": {
            "clip": ["clip", 0], "prompt": prompt,
            "width": SIZE, "height": SIZE}}
        wf[f"z{i}"] = {"class_type": "ConditioningZeroOut",
                       "inputs": {"conditioning": [f"e{i}", 0]}}
        wf[f"s{i}"] = {"class_type": "KSampler", "inputs": {
            "model": ["unet", 0], "positive": [f"e{i}", 0], "negative": [f"z{i}", 0],
            "latent_image": [f"e{i}", 1], "seed": 9100 + i * 37,
            "steps": steps, "cfg": cfg, "sampler_name": "euler",
            "scheduler": "simple", "denoise": 1.0}}
        wf[f"d{i}"] = {"class_type": "VAEDecode",
                       "inputs": {"samples": [f"s{i}", 0], "vae": ["vae", 0]}}
        wf[f"o{i}"] = {"class_type": "SaveImage",
                       "inputs": {"images": [f"d{i}", 0], "filename_prefix": f"h3_{tag}"}}
    return wf


def main():
    os.makedirs(DEST, exist_ok=True)
    r = post(COMFY + "/prompt", {"prompt": build(), "client_id": "mh-h3"})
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
        if time.time() - t0 > 2400:
            print("超时")
            return 3


if __name__ == "__main__":
    sys.exit(main())
