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
    return {"slots": slots, "candidates": cand}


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
            DL = r"C:\Users\zhn\Downloads"
            OUT = r"H:\ComfyUI_out_gear"
            MODELS = os.path.join(ROOT, "mh-wildlands", "src", "assets", "models")
            cands = {}
            with open(MODELS_JSON, encoding="utf-8") as f:
                for c in json.load(f):
                    cands[c["key"]] = c

            def apply(slot, key):
                if slot not in cur["assign"]:
                    return
                e = cur["assign"][slot]
                e["user_key"] = key or ""
                if not key:
                    e["source"] = None
                    e["src_path"] = None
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
                    gid = key[6:]
                    e["source"] = None
                    e["src_path"] = None
                    e["final"] = None
                    e["note"] = "手动分配：" + c["name"] + "（已在库里，不需转换）"

            if "one" in data:
                apply(data["one"]["slot"], data["one"].get("key", ""))
            if "all" in data:
                for slot, key in data["all"].items():
                    apply(slot, key or "")
            with open(ASSIGN, "w", encoding="utf-8") as f:
                json.dump(cur, f, ensure_ascii=False, indent=2)
            return self._send(200, json.dumps({"ok": True, "count": len(cur["assign"])}, ensure_ascii=False))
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
