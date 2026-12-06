# -*- coding: utf-8 -*-
"""按"装备名称 + 品质"批量生成装备模型（阶段 9：装备仓库 / AI 换装）。

和 gen_3d.py 同一套管线（MiniMax H3 设定图 → 白底抠图 → Hunyuan3D v2.0 图生 3D），
区别是提示词由装备的**名称和品质**推导：名称决定材质主题（骨 / 翠牙 / 暴颚 / 炎鳞 / 棘灭），
品质决定做工（1 档粗糙朴素 → 5 档繁复华丽带发光宝石）。初始装备（1 档）强制骨质、不许出现金属。

用法：
    python gen_3d_gear.py                 # 全部
    python gen_3d_gear.py gs1 a1_helm     # 只生成指定 id
    python gen_3d_gear.py gs1 --skip-img  # 复用已有设定图，只重跑 3D
    python gen_3d_gear.py --list          # 列出全部 id 与提示词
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
DEST = r"H:\ComfyUI_out_gear"

IMG_SIZE = 1024
STEPS = 30
GUIDANCE = 5.5
OCTREE = 384
MAX_FACES = int(os.environ.get("MAX_FACES", "9000"))

STYLE = ("{what}, dark fantasy monster-hunting video game equipment art, "
         "stylized hand-painted game asset, slightly weathered and battle-worn, "
         "{view}, single object centered, whole object fully visible in frame, "
         "orthographic, plain pure white background, soft even lighting, sharp focus, "
         "high detail, no text, no watermark, no character, no hands")

# ---- 品质 → 做工描述 ----
CRAFT = {
    1: "crude and primitive hand-carved, rough chipped surface, simple plain shapes, no metal at all",
    2: "sturdy and practical, visible scale texture, a few carved notches",
    3: "heavy and powerful, thick layered plating, bold aggressive shapes",
    4: "finely crafted and ornate, layered scales with glowing ember cracks",
    5: "masterwork, elaborate and menacing, dense spikes, glowing purple crystal inlays",
}

# ---- 名称 → 材质主题（名称里的怪物决定）----
THEME = {
    "bone": "made entirely of carved monster bone, ivory cream color with yellowish aged bone texture",
    "jagras": "made of green reptilian monster scales and jagged fangs, moss green and pale yellow",
    "anja": "made of brown-orange monster scales and heavy jaw bone, earthy brown with amber accents",
    "rath": "made of crimson red dragon scales, deep red with orange glowing ember seams",
    "nerg": "made of black-violet monster shell and sharp bone spikes, dark charcoal with purple glow",
}
TIER_THEME = {1: "bone", 2: "jagras", 3: "anja", 4: "rath", 5: "nerg"}

# ---- 装备清单：id → (中文名, 品质, 类别, 造型描述) ----
GEAR = {}


def _add(gid, cn, quality, kind, shape):
    GEAR[gid] = dict(cn=cn, quality=quality, kind=kind, shape=shape)


# 武器：15 把（大剑 / 太刀 / 双刀 × 5 档）
_WSHAPE = {
    "gs": ("side view", "a fantasy greatsword with a very wide heavy {mat} blade, {craft}, "
                       "thick crossguard and leather wrapped grip, blade pointing up"),
    # 太刀 / 双刀：提示词里不能出现 thin / slender / narrow —— AI 会照着画成纸片，
    # 重建出来也是细条，烘焙出来的颜色还会跑偏成木头色。要"宽厚、结实"。
    "ls": ("side view", "a fantasy katana with a broad thick sturdy {mat} blade, {craft}, "
                       "round guard and long wrapped handle, blade pointing up"),
    "db": ("side view", "a fantasy short sword with a broad thick sturdy {mat} blade pointing up, {craft}, "
                       "simple crossguard, short thick leather-wrapped grip at the bottom"),
}
for _t, _names in (("gs", ["骨制大剑", "翠牙大剑", "暴颚大剑", "炎鳞大剑", "棘灭大剑"]),
                    ("ls", ["骨制太刀", "翠牙太刀", "暴颚太刀", "炎鳞太刀", "棘灭太刀"]),
                    ("db", ["骨制双刀", "翠牙双刀", "暴颚双刀", "炎鳞双刀", "棘灭双刀"])):
    for _i, _cn in enumerate(_names):
        _q = _i + 1
        _view, _shape = _WSHAPE[_t]
        _add("%s%d" % (_t, _q), _cn, _q, "weapon",
             _shape.format(mat=THEME[TIER_THEME[_q]], craft=CRAFT[_q]))

# 护甲：5 档 × 4 个部件（头盔 / 胸甲 / 肩甲 / 腰甲）
_ASHAPE = {
    "helm": ("front view", "a fantasy hunter's helmet {mat}, {craft}, full rounded helm with a short crest on top, no face inside"),
    "chest": ("front view", "a fantasy hunter's chest armor cuirass {mat}, {craft}, torso shaped breastplate with shoulder straps, empty inside"),
    "shoulder": ("front view", "a single fantasy shoulder pauldron armor piece {mat}, {craft}, rounded dome shape with layered plates"),
    "waist": ("front view", "a fantasy waist armor tasset belt {mat}, {craft}, wide belt with hanging armor plates"),
}
for _i, _cn in enumerate(["猎人皮甲", "翠牙铠甲", "暴颚铠甲", "炎鳞铠甲", "棘灭铠甲"]):
    _q = _i + 1
    for _p, (_view, _shape) in _ASHAPE.items():
        _add("a%d_%s" % (_q, _p), "%s·%s" % (_cn, {"helm": "头盔", "chest": "胸甲", "shoulder": "肩甲", "waist": "腰甲"}[_p]),
             _q, "armor", _shape.format(mat=THEME[TIER_THEME[_q]], craft=CRAFT[_q]))


def prompt_of(gid):
    g = GEAR[gid]
    view = _WSHAPE[g["kind"] and gid[:2]][0] if g["kind"] == "weapon" else _ASHAPE[gid.split("_")[1]][0]
    return STYLE.format(what=g["shape"], view=view)


def post(url, payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    return json.loads(urllib.request.urlopen(req, timeout=300).read().decode())


def get(url):
    return json.loads(urllib.request.urlopen(url, timeout=120).read().decode())


def run(wf, timeout=3600):
    r = post(COMFY + "/prompt", {"prompt": wf, "client_id": "mh-gear-" + uuid.uuid4().hex[:6]})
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


def gen_image(gid):
    prompt = prompt_of(gid)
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
            "latent_image": ["cond", 1], "seed": 7300 + (abs(hash(gid)) % 900),
            "steps": 20, "cfg": 1.0, "sampler_name": "euler",
            "scheduler": "simple", "denoise": 1.0}},
        "dec": {"class_type": "VAEDecode", "inputs": {"samples": ["ks", 0], "vae": ["vae", 0]}},
        "save": {"class_type": "SaveImage", "inputs": {"images": ["dec", 0], "filename_prefix": "gear_" + gid}},
    }
    outs = run(wf)
    if not outs:
        return None
    for out in outs.values():
        for it in out.get("images", []):
            src = os.path.join(OUT_ROOT, it.get("subfolder", ""), it["filename"])
            dst = os.path.join(DEST, gid + "_ref.png")
            shutil.copy2(src, dst)
            return dst
    return None


def make_masked(src, gid):
    """白底抠图：非白区域当遮罩，存成 RGBA（LoadImage 的 MASK 输出就是 alpha）"""
    im = Image.open(src).convert("RGB")
    a = np.asarray(im, dtype=np.float32) / 255.0
    d = 1.0 - a.min(axis=2)
    m = (d > 0.08).astype(np.uint8) * 255
    mi = Image.fromarray(m, "L").filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(1.2))
    m = np.asarray(mi, dtype=np.float32) / 255.0
    m = np.clip((m - 0.35) * 3.0, 0, 1)
    rgba = np.dstack([a, m])
    out = Image.fromarray(np.clip(rgba * 255 + 0.5, 0, 255).astype(np.uint8), "RGBA")
    dst = os.path.join(INPUT_DIR, "mhgear_" + gid + ".png")
    out.save(dst)
    return dst, float(m.mean())


def gen_mesh(gid, masked_name):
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
            "trimesh": ["post", 0], "filename_prefix": "mhgear/" + gid,
            "file_format": "glb", "save_file": True}},
    }
    if run(wf) is None:
        return None
    d = os.path.join(OUT_ROOT, "mhgear")
    cands = [os.path.join(d, f) for f in os.listdir(d) if f.startswith(gid + "_") and f.endswith(".glb")]
    if not cands:
        return None
    src = max(cands, key=os.path.getmtime)
    dst = os.path.join(DEST, gid + ".glb")
    shutil.copy2(src, dst)
    return dst


def main():
    if "--list" in sys.argv:
        for gid, g in GEAR.items():
            print("%-12s %-12s 品质%d\n    %s" % (gid, g["cn"], g["quality"], prompt_of(gid)))
        return 0
    args = [a for a in sys.argv[1:] if not a.startswith("-")]
    ids = args or list(GEAR.keys())
    os.makedirs(DEST, exist_ok=True)
    ok, bad = [], []
    for gid in ids:
        if gid not in GEAR:
            print("未知装备 id:", gid)
            return 1
        print("=== %s  %s（品质 %d）" % (gid, GEAR[gid]["cn"], GEAR[gid]["quality"]), flush=True)
        ref = os.path.join(DEST, gid + "_ref.png")
        if "--skip-img" in sys.argv and os.path.exists(ref):
            print("复用设定图", ref, flush=True)
        else:
            t0 = time.time()
            ref = gen_image(gid)
            if not ref:
                print("设定图失败", flush=True)
                bad.append(gid)
                continue
            print("设定图 OK %.0fs" % (time.time() - t0), flush=True)
        masked, cover = make_masked(ref, gid)
        print("抠图完成，前景占比 %.1f%%" % (cover * 100), flush=True)
        if cover < 0.02:
            print("前景太小，跳过", flush=True)
            bad.append(gid)
            continue
        t0 = time.time()
        glb = gen_mesh(gid, os.path.basename(masked))
        if not glb:
            print("3D 生成失败", flush=True)
            bad.append(gid)
            continue
        print("GLB OK %.0fs  %s  %.1f KB" % (time.time() - t0, glb, os.path.getsize(glb) / 1024.0), flush=True)
        ok.append(gid)
    print("完成 %d 件：%s" % (len(ok), " ".join(ok)))
    if bad:
        print("失败 %d 件：%s" % (len(bad), " ".join(bad)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
