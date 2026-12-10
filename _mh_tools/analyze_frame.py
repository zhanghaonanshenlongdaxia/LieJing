# -*- coding: utf-8 -*-
"""分析录屏帧的行结构，找出浏览器 chrome 与游戏画面的分界行。"""
import sys
import numpy as np
from PIL import Image


def analyze(path):
    im = Image.open(path).convert('RGB')
    a = np.asarray(im).astype(np.float32)
    h, w, _ = a.shape
    print('尺寸 %dx%d' % (w, h))

    # 逐行：均值亮度、行内标准差
    row_mean = a.mean(axis=(1, 2))
    row_std = a.std(axis=(1, 2))

    # 浏览器 chrome 特征：整行几乎纯色（标准差极低）且偏亮
    chrome = (row_std < 22.0)

    # 打印分界候选
    print('\n--- 前 240 行 (行号: 均值/标准差) ---')
    for y in range(0, min(240, h), 4):
        print('%4d  %6.1f  %6.1f  %s' % (y, row_mean[y], row_std[y],
                                         'CHROME' if chrome[y] else ''))

    print('\n--- 后 120 行 ---')
    for y in range(max(0, h - 120), h, 4):
        print('%4d  %6.1f  %6.1f  %s' % (y, row_mean[y], row_std[y],
                                         'CHROME' if chrome[y] else ''))

    # 连续 chrome 行段
    segs = []
    start = None
    for y in range(h):
        if chrome[y] and start is None:
            start = y
        elif not chrome[y] and start is not None:
            if y - start >= 3:
                segs.append((start, y - 1))
            start = None
    if start is not None:
        segs.append((start, h - 1))
    print('\n--- 连续纯色行段(>=3行) ---')
    for s, e in segs:
        print('  y %d..%d  (%d 行)  均值%.1f' % (s, e, e - s + 1, row_mean[s:e + 1].mean()))


if __name__ == '__main__':
    for p in sys.argv[1:]:
        print('=' * 60)
        print(p)
        print('=' * 60)
        analyze(p)
