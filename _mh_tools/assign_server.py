# -*- coding: utf-8 -*-
"""装备模型分配小站：给用户挑模型用的小网页 + 保存接口。

  GET  /                 -> assign.html
  GET  /api/models       -> 槽位与候选模型清单
  GET  /thumbs/<name>    -> 缩略图 PNG
  POST /api/thumb        -> 存缩略图 {name, data}
  POST /api/save         -> 保存分配结果 -> _mh_tools/gear_assign.json

用法: python assign_server.py [端口=8900]
"""
import json
import os
import shutil
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

try:
    import sys
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

ROOT = r"D:\WebGames\WILDLANDS"
DEV = os.path.join(ROOT, "mh-wildlands", "dev")
THUMBS = os.path.join(DEV, "assign_thumbs")
ASSIGN = os.path.join(ROOT, "_mh_tools", "gear_assign.json")
MODELS_JSON = os.path.join(DEV, "assign_models.json")
REMOVED = os.path.join(ROOT, "_mh_tools", "assign_removed.json")
ORIENT_JSON = os.path.join(ROOT, "_mh_tools", "piece_orient_user.json")
ORIENT_JS = os.path.join(ROOT, "mh-wildlands", "src", "data", "pieceOrientUser.js")


def load_orient():
    """朝向微调台保存的调整 {pid: {rx, ry, rz, s, px, py, pz}}

    rx/ry/rz = 三轴转角（度），s = 整体缩放倍数，px/py/pz = 位置偏移（米）
    """
    if not os.path.exists(ORIENT_JSON):
        return {}
    try:
        with open(ORIENT_JSON, encoding="utf-8") as f:
            d = json.load(f)
        out = {}
        for pid, v in d.items():
            if not isinstance(v, dict):
                continue
            out[pid] = {
                "rx": float(v.get("rx", 0) or 0), "ry": float(v.get("ry", 0) or 0), "rz": float(v.get("rz", 0) or 0),
                "s": float(v.get("s", 1) or 1),
                "px": float(v.get("px", 0) or 0), "py": float(v.get("py", 0) or 0), "pz": float(v.get("pz", 0) or 0),
            }
        return out
    except Exception:
        return {}


def save_orient(d):
    """只留和默认值不同的项，写 JSON + 同步生成游戏用的 JS 模块"""
    clean = {}
    for pid, v in (d or {}).items():
        if not isinstance(v, dict):
            continue
        e = {
            "rx": round(float(v.get("rx", 0) or 0), 2),
            "ry": round(float(v.get("ry", 0) or 0), 2),
            "rz": round(float(v.get("rz", 0) or 0), 2),
            "s": round(float(v.get("s", 1) or 1), 3),
            "px": round(float(v.get("px", 0) or 0), 4),
            "py": round(float(v.get("py", 0) or 0), 4),
            "pz": round(float(v.get("pz", 0) or 0), 4),
        }
        if (abs(e["rx"]) > 1e-6 or abs(e["ry"]) > 1e-6 or abs(e["rz"]) > 1e-6
                or abs(e["s"] - 1) > 1e-6 or abs(e["px"]) > 1e-6 or abs(e["py"]) > 1e-6 or abs(e["pz"]) > 1e-6):
            clean[pid] = e
    with open(ORIENT_JSON, "w", encoding="utf-8") as f:
        json.dump(clean, f, ensure_ascii=False, indent=1)
    lines = [
        "// 装备朝向的\"手动微调\"：在自动朝向（pieceOrient.js）的基础上再调整。",
        "// 由 dev/orient.html（朝向微调台）保存时自动生成/更新。",
        "// rx/ry/rz = 三轴转角（度，Euler XYZ，绕人物坐标系：X 右手边 / Y 上 / Z 正面）；",
        "// s = 整体缩放倍数；px/py/pz = 位置偏移（米）。",
        "export const PIECE_ORIENT_USER = {",
    ]
    for pid in sorted(clean):
        e = clean[pid]
        parts = ["rx: %s" % e["rx"], "ry: %s" % e["ry"], "rz: %s" % e["rz"]]
        if abs(e["s"] - 1) > 1e-6:
            parts.append("s: %s" % e["s"])
        if abs(e["px"]) > 1e-6:
            parts.append("px: %s" % e["px"])
        if abs(e["py"]) > 1e-6:
            parts.append("py: %s" % e["py"])
        if abs(e["pz"]) > 1e-6:
            parts.append("pz: %s" % e["pz"])
        lines.append("  %s: { %s }," % (pid, ", ".join(parts)))
    lines.append("};")
    with open(ORIENT_JS, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    return clean


def load_removed():
    """返回 {key: [被摘掉的槽位 id]}；旧格式（纯列表）也能读"""
    if not os.path.exists(REMOVED):
        return {}
    try:
        with open(REMOVED, encoding="utf-8") as f:
            d = json.load(f)
        if isinstance(d, list):
            return {k: [] for k in d if isinstance(k, str)}
        return {k: list(v) for k, v in d.items() if isinstance(k, str)}
    except Exception:
        return {}


def save_removed(d):
    with open(REMOVED, "w", encoding="utf-8") as f:
        json.dump({k: d[k] for k in sorted(d)}, f, ensure_ascii=False, indent=2)
# 允许按相对路径读取模型（缩略图渲染用）
ALLOWED_ROOTS = [
    os.path.join(ROOT, "mh-wildlands", "src", "assets", "models"),
    r"H:\ComfyUI_out_gear",
]


def build_models():
    """槽位 + 候选模型清单（读 gear_assign.json 里的当前分配）"""
    with open(ASSIGN, encoding="utf-8") as f:
        cur = json.load(f)
    with open(MODELS_JSON, encoding="utf-8") as f:
        cand = json.load(f)
    gone = set(load_removed())
    cand_all = cand
    cand = [c for c in cand_all if c["key"] not in gone]
    removed = [c for c in cand_all if c["key"] in gone]
    # 中文名从 gen_3d_gear 的装备表里取（和游戏里用的是同一套）
    try:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        from gen_3d_gear import GEAR
    except Exception:
        GEAR = {}
    QNAME = {1: "骨质", 2: "良质", 3: "上质", 4: "名匠", 5: "传说"}
    SLOT_CN = {"gs": "大剑", "ls": "太刀", "db": "双刀", "helm": "头盔",
               "chest": "胸甲", "shoulder": "肩甲", "waist": "腰甲"}
    slots = []
    for gid, v in cur["assign"].items():
        g = GEAR.get(gid, {})
        qual = v.get("quality") or v.get("tier")
        slot = v.get("slot") or ""
        if slot not in SLOT_CN.values():
            slot = SLOT_CN.get(slot, "")
        if not slot:
            if gid.startswith("gs"): slot = "大剑"
            elif gid.startswith("ls"): slot = "太刀"
            elif gid.startswith("db"): slot = "双刀"
            else: slot = SLOT_CN.get(gid.split("_")[-1], "")
        # 当前分配归一化成候选 key
        ck = v.get("user_key") or ""
        if not ck and v.get("source"):
            ck = "dl:" + v["source"]
        if not ck:
            fb = v.get("fallback") or ""
            if ".pixal.glb" in fb:
                ck = "trellis:" + os.path.basename(fb).replace("t.pixal.glb", "")
            elif fb:
                ck = "local:" + os.path.basename(fb).replace("gear_", "").replace(".glb", "")
        slots.append({
            "id": gid,
            "name": g.get("cn", gid),
            "slot": slot,
            "quality": qual,
            "quality_name": qual if isinstance(qual, str) else QNAME.get(qual or 0, ""),
            "note": v.get("note", ""),
            "source": v.get("source"),
            "user_key": ck,
            "fallback": v.get("fallback", ""),
        })
    return {"slots": slots, "candidates": cand, "removed": removed}


DL = r"C:\Users\zhn\Downloads"
OUT = r"H:\ComfyUI_out_gear"


def write_assign(cur):
    with open(ASSIGN, "w", encoding="utf-8") as f:
        json.dump(cur, f, ensure_ascii=False, indent=2)


def apply_assign(cur, cands, slot, key):
    """把 key 写到某个槽位上；key 为空表示清空（退回旧模型/程序化件）"""
    if slot not in cur["assign"]:
        return
    e = cur["assign"][slot]
    if key and key not in cands:
        return  # 不认识或已从列表移除的模型：保持这个槽位原样，不写脏数据
    e["user_key"] = key or ""
    if not key:
        e["source"] = None
        e["src_path"] = None
        e["final"] = None
        e["note"] = "手动清空：沿用旧模型/程序化件"
        return
    c = cands.get(key)
    if not c:
        return
    e["note"] = "手动分配：" + c["name"]
    if key.startswith("dl:"):
        fn = key[3:]
        e["source"] = fn
        e["src_path"] = os.path.join(DL, fn)
        e["final"] = "mh-wildlands/src/assets/models/gear_%s.glb" % slot
    elif key.startswith("trellis:"):
        gid = key[8:]
        e["source"] = None
        e["src_path"] = os.path.join(OUT, "%st.pixal.glb" % gid)
        e["final"] = "mh-wildlands/src/assets/models/gear_%s.glb" % slot
    else:
        e["source"] = None
        e["src_path"] = None
        e["final"] = None
        e["note"] = "手动分配：" + c["name"] + "（已在库里，不需转换）"


def clear_slots_using(cur, cands, key):
    """模型被移出列表时，把用到它的槽位清空，返回被清空的槽位 id"""
    hit = []
    for slot, e in cur["assign"].items():
        ck = e.get("user_key") or ""
        if not ck and e.get("source"):
            ck = "dl:" + e["source"]
        if ck == key:
            apply_assign(cur, cands, slot, "")
            e["note"] = "模型已从列表移除：沿用旧模型/程序化件"
            hit.append(slot)
    return hit


class H(BaseHTTPRequestHandler):
    def _send(self, code, body, ctype="application/json; charset=utf-8"):
        if isinstance(body, str):
            body = body.encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        import urllib.parse
        p = urllib.parse.unquote(self.path.split("?")[0])
        if p in ("/", "/assign.html"):
            f = os.path.join(DEV, "assign.html")
            if not os.path.exists(f):
                return self._send(404, "assign.html 不存在")
            with open(f, "rb") as fh:
                return self._send(200, fh.read(), "text/html; charset=utf-8")
        if p.endswith(".html"):
            name = os.path.basename(p)
            if name in ("thumbs.html", "one.html", "gear.html", "cmp.html", "cmp10.html"):
                f = os.path.join(DEV, name)
                if os.path.exists(f):
                    with open(f, "rb") as fh:
                        return self._send(200, fh.read(), "text/html; charset=utf-8")
            return self._send(404, "no page")
        if p == "/api/models":
            return self._send(200, json.dumps(build_models(), ensure_ascii=False))
        if p == "/api/orient":
            return self._send(200, json.dumps(load_orient(), ensure_ascii=False))
        if p.startswith("/thumbs/"):
            name = os.path.basename(p[len("/thumbs/"):])
            f = os.path.join(THUMBS, name)
            if not os.path.exists(f):
                return self._send(404, "no thumb")
            with open(f, "rb") as fh:
                return self._send(200, fh.read(), "image/png")
        if p.startswith("/model/"):
            # /model/<根索引>/<文件名>  —— 只允许读这几个根目录下的模型
            parts = p[len("/model/"):].split("/")
            if len(parts) < 2:
                return self._send(404, "bad model path")
            try:
                root = ALLOWED_ROOTS[int(parts[0])]
            except (ValueError, IndexError):
                return self._send(404, "bad root")
            rel = "/".join(parts[1:])
            f = os.path.normpath(os.path.join(root, rel))
            if f.startswith(os.path.normpath(root)) and os.path.exists(f):
                with open(f, "rb") as fh:
                    return self._send(200, fh.read(), "model/gltf-binary")
            return self._send(404, "model not found")
        return self._send(404, "not found")

    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0))
        raw = self.rfile.read(n)
        p = self.path.split("?")[0]
        try:
            data = json.loads(raw.decode("utf-8"))
        except Exception as e:
            return self._send(400, json.dumps({"ok": False, "err": str(e)}, ensure_ascii=False))
        if p == "/api/thumb":
            os.makedirs(THUMBS, exist_ok=True)
            import base64
            name = os.path.basename(data.get("name", "x.png"))
            b64 = data.get("data", "")
            if "," in b64:
                b64 = b64.split(",", 1)[1]
            with open(os.path.join(THUMBS, name), "wb") as f:
                f.write(base64.b64decode(b64))
            return self._send(200, json.dumps({"ok": True}))
        if p == "/api/save":
            with open(ASSIGN, encoding="utf-8") as f:
                cur = json.load(f)
            with open(MODELS_JSON, encoding="utf-8") as f:
                cands = {c["key"]: c for c in json.load(f)}

            if "one" in data:
                apply_assign(cur, cands, data["one"]["slot"], data["one"].get("key", ""))
            if "all" in data:
                for slot, key in data["all"].items():
                    apply_assign(cur, cands, slot, key or "")
            write_assign(cur)
            return self._send(200, json.dumps({"ok": True, "count": len(cur["assign"])}, ensure_ascii=False))

        if p in ("/api/remove", "/api/restore"):
            key = data.get("key") or ""
            if not key:
                return self._send(400, json.dumps({"ok": False, "err": "缺少 key"}, ensure_ascii=False))
            gone = load_removed()
            with open(ASSIGN, encoding="utf-8") as f:
                cur = json.load(f)
            with open(MODELS_JSON, encoding="utf-8") as f:
                cands = {c["key"]: c for c in json.load(f)}
            cleared = []
            restored = []
            if p == "/api/remove":
                if key not in gone:
                    cleared = clear_slots_using(cur, cands, key)
                gone[key] = cleared
            else:
                # 恢复时只把之前被摘掉的槽位放回去；如果你后来又手动改过那个槽位，就不动它
                for slot in gone.pop(key, []):
                    e = cur["assign"].get(slot)
                    if not e:
                        continue
                    if e.get("user_key") or e.get("source"):
                        continue
                    apply_assign(cur, cands, slot, key)
                    restored.append(slot)
            save_removed(gone)
            if cleared or restored:
                write_assign(cur)
            return self._send(200, json.dumps({"ok": True, "removed": sorted(gone),
                                               "cleared": cleared, "restored": restored},
                                              ensure_ascii=False))

        if p == "/api/orient":
            # 朝向微调台保存：整张表覆盖写入（页面每次发全量）
            payload = data.get("orient") if isinstance(data.get("orient"), dict) else data
            try:
                clean = save_orient(payload)
            except Exception as e:
                return self._send(500, json.dumps({"ok": False, "err": str(e)}, ensure_ascii=False))
            return self._send(200, json.dumps({"ok": True, "saved": clean}, ensure_ascii=False))
        return self._send(404, "not found")

    def log_message(self, *a):
        pass


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8900
    os.makedirs(THUMBS, exist_ok=True)
    srv = ThreadingHTTPServer(("127.0.0.1", port), H)
    print("分配台: http://127.0.0.1:%d/" % port, flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
