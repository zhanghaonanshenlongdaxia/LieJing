# -*- coding: utf-8 -*-
"""核对：参考图_Meshy/manifest.json 里每件记录的提示词 == 该件 PNG 元数据里的实际提示词。

参考图重新出过后（比如换了提示词重出 ls1），清单里的提示词必须跟着更新，
所以这里的基准是 PNG 元数据（ComfyUI 实际提交的），不是 gen_3d_gear.py 的模板。
"""
import json
import os
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pack_refs import actual_prompt  # noqa: E402

SRC = r"H:\ComfyUI_out_gear"
MANIFEST = r"D:\WebGames\WILDLANDS\参考图_Meshy\manifest.json"


def main():
    with open(MANIFEST, encoding="utf-8") as f:
        man = json.load(f)
    bad, ok, nometa = [], [], []
    for e in man["items"]:
        gid = e["id"]
        p = os.path.join(SRC, "%s_front.png" % gid)
        got = actual_prompt(p)
        if got is None:
            nometa.append(gid)
        elif got == e["front_prompt"]:
            ok.append(gid)
        else:
            bad.append(gid)
    print("核对 %d 件：一致 %d，不一致 %d，无元数据 %d"
          % (len(man["items"]), len(ok), len(bad), len(nometa)))
    if bad:
        print("不一致（清单需刷新）:", " ".join(bad))
    if nometa:
        print("无元数据:", " ".join(nometa))
    return 1 if (bad or nometa) else 0


if __name__ == "__main__":
    sys.exit(main())
