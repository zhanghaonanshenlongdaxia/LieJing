# -*- coding: utf-8 -*-
"""按"装备名称 + 品质"生成四视图设定图（阶段 9：AI 换装）。

正面图用 H3 文生图；左 / 后 / 右三个视角用 H3 的**参考图编辑**（把正面图当 <Picture 1>，
要求"同一个物体转 90°"），因为本机没有装多视图图像生成器（SV3D / Zero123 权重都没有）。
风格提示词写明是"暗黑奇幻狩猎游戏的装备"，让设定图和游戏本身对味，而不是通用产品图。

用法：
    python gen_views.py gs1              # 生成一件的四视图
    python gen_views.py gs1 --skip-front # 复用已有正面图，只重出三个侧面
    python gen_views.py --list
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
from gen_3d_gear import GEAR, STYLE  # noqa: E402

COMFY = "http://127.0.0.1:8188"
OUT_ROOT = r"H:\ComfyUI_windows_portable\ComfyUI\output"
INPUT_DIR = r"H:\ComfyUI_windows_portable\ComfyUI\input"
DEST = r"H:\ComfyUI_out_gear"
IMG = 1024

# 正面图：把"对味"写在最前面
FRONT_STYLE = ("{what}, dark fantasy monster-hunting video game equipment art, "
               "stylized hand-painted game asset, slightly weathered and battle-worn, "
               "{view}, single object centered, whole object fully visible in frame, "
               "orthographic, plain pure white background, soft even lighting, sharp focus, "
               "high detail, no text, no watermark, no character, no hands")
EDIT_STYLE = ("The exact same object as <Picture 1>, identical design, colors, materials and proportions, "
              "now seen from the {side}, rotated 90 degrees, {view}, single object centered, "
              "whole object fully visible in frame, orthographic, plain pure white background, "
              "soft even lighting, sharp focus, high detail, no text, no watermark")
SIDES = {
    "left": ("left side", "side view"),
    "back": ("back side", "back view"),
    "right": ("right side", "side view"),
}


def view_of(gid):
    g = GEAR[gid]
    if g["kind"] == "weapon":
        return _WSHAPE_VIEW[gid[:2]]
    return _ASHAPE_VIEW[gid.split("_")[1]]


_WSHAPE_VIEW = {"gs": "side view", "ls": "side view", "db": "side view"}
_ASHAPE_VIEW = {"helm": "front view", "chest": "front view", "shoulder": "front view", "waist": "front view"}


def post(url, payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(req, timeout=300).read().decode())


def get(url):
    return json.loads(urllib.request.urlopen(url, timeout=120).read().decode())


def run(wf, timeout=1800):
    r = post(COMFY + "/prompt", {"prompt": wf, "client_id": "mh-view-" + uuid.uuid4().hex[:6]})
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


def _base(seed, prefix):
    return {
        "unet": {"class_type": "UNETLoader", "inputs": {
            "unet_name": "minimax_h3_image_pruned_w4a8.safetensors", "weight_dtype": "default"}},
        "clip": {"class_type": "CLIPLoader", "inputs": {
            "clip_name": "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors",
            "type": "minimax", "device": "default"}},
        "vae": {"class_type": "VAELoader",
                "inputs": {"vae_name": "minimax_h3_image_vae_fp16.safetensors"}},
        "zero": {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["cond", 0]}},
        "ks": {"class_type": "KSampler", "inputs": {
            "model": ["unet", 0], "positive": ["cond", 0], "negative": ["zero", 0],
            "latent_image": ["cond", 1], "seed": seed,
            "steps": 20, "cfg": 1.0, "sampler_name": "euler",
            "scheduler": "simple", "denoise": 1.0}},
        "dec": {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["vae", 0]}},
        "save": {"class_type": "SaveImage", "inputs": {"images": ["dec", 0], "filename_prefix": prefix}},
    }


def gen_front(gid):
    prompt = FRONT_STYLE.format(what=GEAR[gid]["shape"], view=view_of(gid))
    wf = _base(7300 + (abs(hash(gid)) % 900), "gear_" + gid + "_front")
    wf["cond"] = {"class_type": "MiniMaxH3ImageConditioning", "inputs": {
        "clip": ["clip", 0], "prompt": prompt, "width": IMG, "height": IMG, "vae": ["vae", 0]}}
    outs = run(wf)
    if not outs:
        return None
    for out in outs.values():
        for it in out.get("images", []):
            dst = os.path.join(DEST, gid + "_front.png")
            shutil.copy2(os.path.join(OUT_ROOT, it.get("subfolder", ""), it["filename"]), dst)
            return dst
    return None


def gen_side(gid, side, front_path):
    """用正面图当参考，让 H3 "把同一个物体转 90°" """
    ref_name = "mhview_" + gid + "_front.png"
    shutil.copy2(front_path, os.path.join(INPUT_DIR, ref_name))
    prompt = EDIT_STYLE.format(side=SIDES[side][0], view=SIDES[side][1])
    wf = _base(8100 + (abs(hash(gid + side)) % 900), "gear_" + gid + "_" + side)
    wf["load"] = {"class_type": "LoadImage", "inputs": {"image": ref_name}}
    wf["cond"] = {"class_type": "MiniMaxH3ImageConditioning", "inputs": {
        "clip": ["clip", 0], "prompt": prompt, "width": IMG, "height": IMG, "vae": ["vae", 0],
        # 自动增长的输入在 API 里是扁平键名：<输入名>.<模板名>（见 comfy_api/latest/_io.py 的 collect_inputs）
        "images.image_1": ["load", 0]}}
    outs = run(wf)
    if not outs:
        return None
    for out in outs.values():
        for it in out.get("images", []):
            dst = os.path.join(DEST, gid + "_" + side + ".png")
            shutil.copy2(os.path.join(OUT_ROOT, it.get("subfolder", ""), it["filename"]), dst)
            return dst
    return None


def main():
    if "--list" in sys.argv:
        for gid, g in GEAR.items():
            print("%-12s %-12s 品质%d  %s" % (gid, g["cn"], g["quality"], view_of(gid)))
        return 0
    ids = [a for a in sys.argv[1:] if not a.startswith("-")] or list(GEAR.keys())
    os.makedirs(DEST, exist_ok=True)
    for gid in ids:
        if gid not in GEAR:
            print("未知装备 id:", gid)
            return 1
        print("=== %s  %s（品质 %d）" % (gid, GEAR[gid]["cn"], GEAR[gid]["quality"]), flush=True)
        front = os.path.join(DEST, gid + "_front.png")
        have_all = all(os.path.exists(os.path.join(DEST, "%s_%s.png" % (gid, s))) for s in SIDES)
        if have_all and "--force" not in sys.argv and "--front-only" not in sys.argv:
            print("四视图已齐，跳过", flush=True)
            continue
        if "--front-only" in sys.argv:
            # 只重出正面图（单视图重建只需要正面）
            t0 = time.time()
            p = gen_front(gid)
            print("正面图 %s %.0fs" % ("OK" if p else "失败", time.time() - t0), flush=True)
            continue
        if "--skip-front" in sys.argv and os.path.exists(front):
            print("复用正面图", front, flush=True)
        else:
            t0 = time.time()
            front = gen_front(gid)
            if not front:
                print("正面图失败", flush=True)
                continue
            print("正面图 OK %.0fs" % (time.time() - t0), flush=True)
        for side in SIDES:
            t0 = time.time()
            p = gen_side(gid, side, front)
            print("%s %s" % (side, ("OK %.0fs" % (time.time() - t0)) if p else "失败"), flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
