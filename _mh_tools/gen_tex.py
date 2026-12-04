# -*- coding: utf-8 -*-
"""用 ComfyUI 生成材质贴图（路线图阶段 3.1）。

★ 为什么不是 Qwen-Image：本机两套 Qwen 都不可用（实测）
  · qwen-image-2512-Q4_K_M.gguf + Lightning 4 步 LoRA → 结构性彩噪（放射线 + 网点），
    D:\\GodotGame\\神品炼药师\\tools\\ai\\comfy_client.py 的注释里也记了"跑出来是彩噪"，
    而 D:\\GodotGame\\炼药师大陆\\assets\\textures\\grass.png 这张历史产物同样是废图
  · qwen_image_2.1_turbo_int8_convrot + qwen3.5_9b_..._pe_t2i → 文本编码器失效：
    用"红苹果""蓝跑车"测，出来的都是噪声图，提示词完全不起作用
  所以改用 MiniMax H3 image（minimax_h3_image_pruned_w4a8 + qwen3vl_32b_..._nvfp4_awq
  + minimax_h3_image_vae_fp16），实测文本生效、能出真正的俯视材质。

节点链：
  UNETLoader → CLIPLoader(type=minimax) → VAELoader
    → MiniMaxH3ImageConditioning(clip, prompt, width, height) → 正条件 + 空 latent
    → ConditioningZeroOut 做负条件（cfg=1.0 时也不能留空）
    → KSampler(steps 20, cfg 1.0, euler/simple) → VAEDecode → SaveImage

一次提交里放多条独立分支（共用 loader），避免大模型反复加载。

用法：
    python gen_tex.py                # 全部
    python gen_tex.py grass rock     # 只生成指定名字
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
DEST = r"H:\ComfyUI_out_tex"

SIZE = 1024
STEPS = 20
CFG = 1.0

# 提示词要点（实测）：
#   · "filling the entire frame, every pixel is X" —— 不写就会给画面安排一个主体物
#   · "top-down orthographic / flat frontal view" —— 不写会画成带透视的风景
#   · "uniform even lighting, no shadows" —— 否则平铺后每格中央一个亮斑/暗斑
#   · 不出现具体物件词（clover / boulder / skull），模型会把它当主角
#   · H3 的条件节点没有负面提示词输入，所以"不要什么"只能靠正面描述绕开
def _p(what, noun, view, accent):
    return (f"{what} filling the entire frame, every pixel is {noun}, {view}, "
            f"uniform even lighting, no shadows, seamless tileable texture, "
            f"{accent}, no text")


TOP = "top-down orthographic view"
FLAT = "flat frontal view"

TEX = {
    # 地表三种
    "grass": _p("dense short green grass blades", "grass", TOP, "muted natural green"),
    "dirt": _p("dense packed dry earth with small pebbles and fine gravel", "dirt ground",
               TOP, "warm tan brown"),
    "rock": _p("weathered grey cliff rock surface with cracks and angular facets", "rock",
               TOP, "cool grey"),
    # 树皮
    "bark": _p("rough tree bark with deep vertical furrows and ridges", "bark",
               FLAT, "dark brown"),
    # 怪物鳞片 ×4（绿 / 褐 / 红 / 黑四种怪）
    "scales_fine": _p("reptile skin covered with small overlapping scales", "scaly skin",
                      FLAT, "grey green"),
    "scales_plate": _p("thick armored reptile hide with large overlapping bony plates",
                       "armored hide", FLAT, "grey brown"),
    "scales_keeled": _p("dragon scales with sharp keeled ridges and pointed tips",
                        "dragon scale", FLAT, "dark red"),
    "scales_cracked": _p("black volcanic dragon hide with cracked stone-like plates",
                         "cracked hide", FLAT, "charcoal black"),
    # 装备与营地
    "leather": _p("worn tanned leather with fine grain and creases", "leather",
                  FLAT, "brown"),
    "metal": _p("forged steel surface with fine scratches and hammer marks", "steel",
                FLAT, "steel grey"),
    "canvas": _p("coarse woven canvas cloth with visible weave", "canvas fabric",
                 FLAT, "beige"),
}


def post(url, payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(req, timeout=180).read().decode())


def get(url):
    return json.loads(urllib.request.urlopen(url, timeout=120).read().decode())


def build(names):
    wf = {
        "unet": {"class_type": "UNETLoader", "inputs": {
            "unet_name": "minimax_h3_image_pruned_w4a8.safetensors",
            "weight_dtype": "default"}},
        "clip": {"class_type": "CLIPLoader", "inputs": {
            "clip_name": "qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors",
            "type": "minimax", "device": "default"}},
        "vae": {"class_type": "VAELoader",
                "inputs": {"vae_name": "minimax_h3_image_vae_fp16.safetensors"}},
    }
    for i, name in enumerate(names):
        wf[f"e{i}"] = {"class_type": "MiniMaxH3ImageConditioning", "inputs": {
            "clip": ["clip", 0], "prompt": TEX[name],
            "width": SIZE, "height": SIZE}}
        wf[f"z{i}"] = {"class_type": "ConditioningZeroOut",
                       "inputs": {"conditioning": [f"e{i}", 0]}}
        wf[f"s{i}"] = {"class_type": "KSampler", "inputs": {
            "model": ["unet", 0], "positive": [f"e{i}", 0], "negative": [f"z{i}", 0],
            "latent_image": [f"e{i}", 1], "seed": 4400 + i * 173,
            "steps": STEPS, "cfg": CFG, "sampler_name": "euler",
            "scheduler": "simple", "denoise": 1.0}}
        wf[f"d{i}"] = {"class_type": "VAEDecode",
                       "inputs": {"samples": [f"s{i}", 0], "vae": ["vae", 0]}}
        wf[f"o{i}"] = {"class_type": "SaveImage",
                       "inputs": {"images": [f"d{i}", 0], "filename_prefix": f"tex_{name}"}}
    return wf


def main():
    names = [a for a in sys.argv[1:] if not a.startswith("-")] or list(TEX.keys())
    for n in names:
        if n not in TEX:
            print("未知贴图名:", n)
            return 1
    os.makedirs(DEST, exist_ok=True)
    try:
        get(COMFY + "/system_stats")
    except Exception:
        print("ComfyUI 未启动")
        return 1
    print("提交 %d 张 ..." % len(names), flush=True)
    r = post(COMFY + "/prompt", {"prompt": build(names), "client_id": "mh-tex"})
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
                        name = names[idx] if 0 <= idx < len(names) else f
                        dst = os.path.join(DEST, name + ".png")
                        shutil.copy2(os.path.join(OUT_ROOT, it.get("subfolder", ""), f), dst)
                        print("OK %-16s %.0fs  %s" % (name, time.time() - t0, dst), flush=True)
                return 0
        if time.time() - t0 > 3600:
            print("超时")
            return 3


if __name__ == "__main__":
    sys.exit(main())
