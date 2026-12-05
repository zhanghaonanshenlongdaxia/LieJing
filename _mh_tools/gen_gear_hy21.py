# -*- coding: utf-8 -*-
"""Hunyuan3D 2.1 路线：单张正面图 → 带贴图/顶点色的网格。

和 Pixal3D 多视角路线对比用：
  - 官方模板 api_hunyuan3d_2_1_cut.json 的链路
  - 单图输入（正面图），模型自己补全背面
  - 2.1 是 7 GB 的完整检查点，形状 + 颜色一体，比例通常比 v2.0 / Pixal3D 更准

用法：
    python gen_gear_hy21.py gs4            # 用 H:\\ComfyUI_out_gear\\gs4_front.png
    python gen_gear_hy21.py gs4 --side     # 用左视图当输入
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

COMFY = "http://127.0.0.1:8188"
OUT_ROOT = r"H:\ComfyUI_windows_portable\ComfyUI\output"
INPUT_DIR = r"H:\ComfyUI_windows_portable\ComfyUI\input"
DEST = r"H:\ComfyUI_out_gear"


def post(url, payload):
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json"})
    try:
        return json.loads(urllib.request.urlopen(req, timeout=300).read().decode())
    except urllib.error.HTTPError as e:
        print("HTTP %d: %s" % (e.code, e.read().decode("utf-8", "replace")[:3000]))
        return {}


def get(url):
    return json.loads(urllib.request.urlopen(url, timeout=120).read().decode())


def run(wf, timeout=3600):
    r = post(COMFY + "/prompt", {"prompt": wf, "client_id": "mh-hy21-" + uuid.uuid4().hex[:6]})
    if "prompt_id" not in r:
        return None
    pid = r["prompt_id"]
    t0 = time.time()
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
                print("ERROR", json.dumps(st, ensure_ascii=False)[:3000])
                return None
            if st.get("completed"):
                return e.get("outputs", {})
        if time.time() - t0 > timeout:
            print("超时")
            return None


def node(cls, **inputs):
    return {"class_type": cls, "inputs": inputs}


def build_wf(gid, img_name, seed=20261120, steps=30, res=4096, faces=10000):
    return {
        "img": node("LoadImage", image=img_name),
        "bgm": node("LoadBackgroundRemovalModel", bg_removal_name="birefnet.safetensors"),
        "rm": node("RemoveBackground", bg_removal_model=["bgm", 0], image=["img", 0]),
        "crop": node("ImageCropToMask", images=["img", 0], masks=["rm", 0], width=1024, height=1024,
                     pad_factor=1.1, grow_mask=0, background="#000000"),
        "ckpt": node("ImageOnlyCheckpointLoader", ckpt_name="hunyuan_3d_v2.1.safetensors"),
        "cve": node("CLIPVisionEncode", clip_vision=["ckpt", 1], image=["crop", 0], crop="center"),
        "cond": node("Hunyuan3Dv2Conditioning", clip_vision_output=["cve", 0]),
        "ms": node("ModelSamplingAuraFlow", model=["ckpt", 0], shift=1),
        "latent": node("EmptyLatentHunyuan3Dv2", resolution=res, batch_size=1),
        "ks": node("KSampler", model=["ms", 0], seed=seed, steps=steps, cfg=5,
                   sampler_name="euler", scheduler="normal", positive=["cond", 0], negative=["cond", 1],
                   latent_image=["latent", 0], denoise=1),
        "dec": node("VAEDecodeHunyuan3D", samples=["ks", 0], vae=["ckpt", 2], num_chunks=8000, octree_resolution=256),
        "mesh": node("VoxelToMesh", voxel=["dec", 0], algorithm="surface net", threshold=0.6),
        "cut": node("DecimateMesh", mesh=["mesh", 0], target_face_count=faces, placement_mode="midpoint"),
        "save": node("SaveGLB", mesh=["cut", 0], filename_prefix="mhhy21/" + gid),
    }


def main():
    ids = [a for a in sys.argv[1:] if not a.startswith("-")]
    side = "--side" in sys.argv
    for gid in ids or ["gs4"]:
        src = os.path.join(DEST, "%s_%s.png" % (gid, "left" if side else "front"))
        if not os.path.exists(src):
            print("缺少", src)
            continue
        name = "mhhy21_%s.png" % gid
        shutil.copy2(src, os.path.join(INPUT_DIR, name))
        t0 = time.time()
        outs = run(build_wf(gid, name, faces=int(os.environ.get("FACES", "10000"))))
        if outs is None:
            print("失败:", gid)
            continue
        d = os.path.join(OUT_ROOT, "mhhy21")
        cands = [os.path.join(d, f) for f in os.listdir(d) if f.startswith(gid) and f.endswith(".glb")]
        if not cands:
            print("没找到导出文件")
            continue
        s = max(cands, key=os.path.getmtime)
        dst = os.path.join(DEST, gid + ".hy21.glb")
        shutil.copy2(s, dst)
        print("GLB OK %.0fs  %s  %.1f MB" % (time.time() - t0, dst, os.path.getsize(dst) / 1048576.0))
    return 0


if __name__ == "__main__":
    sys.exit(main())
