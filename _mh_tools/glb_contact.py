# -*- coding: utf-8 -*-
"""给 Downloads 里的一批 GLB 快速出三视图缩略图，拼成联系表（纯 CPU，不开 GPU）。

用法: python glb_contact.py <输出png> <glb> [glb ...]
"""
import os
import subprocess
import sys

from PIL import Image, ImageDraw, ImageFont

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

HERE = os.path.dirname(os.path.abspath(__file__))
INSPECT = os.path.join(HERE, "inspect_glb.py")


def main():
    out = sys.argv[1]
    files = sys.argv[2:]
    if not files:
        print("用法: python glb_contact.py <输出png> <glb> [...]")
        return 1
    tmp = os.path.join(os.environ.get("TEMP", "."), "glbprev")
    os.makedirs(tmp, exist_ok=True)
    cells = []
    for i, f in enumerate(files):
        png = os.path.join(tmp, "prev_%02d.png" % i)
        subprocess.run([sys.executable, INSPECT, f, png], capture_output=True)
        if os.path.exists(png):
            cells.append((os.path.basename(f), png))
        else:
            print("失败:", f)
    cols = 4
    cw, ch = 300, 300
    rows = (len(cells) + cols - 1) // cols
    W = cols * (cw + 8)
    H = rows * (ch + 30)
    sheet = Image.new("RGB", (W, H), (24, 25, 30))
    dr = ImageDraw.Draw(sheet)
    font = None
    for fp in (r"C:\Windows\Fonts\msyh.ttc", r"C:\Windows\Fonts\simhei.ttf"):
        if os.path.exists(fp):
            font = ImageFont.truetype(fp, 15)
            break
    for i, (name, png) in enumerate(cells):
        r0, c0 = divmod(i, cols)
        x0 = c0 * (cw + 8) + 4
        y0 = r0 * (ch + 30) + 26
        im = Image.open(png).convert("RGB")
        im.thumbnail((cw, ch), Image.LANCZOS)
        sheet.paste(im, (x0, y0))
        dr.text((x0, y0 - 20), name, fill=(240, 220, 140), font=font)
    sheet.save(out)
    print("联系表:", out, sheet.size, "%d 个" % len(cells))
    return 0


if __name__ == "__main__":
    sys.exit(main())
