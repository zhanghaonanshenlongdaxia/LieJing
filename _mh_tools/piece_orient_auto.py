# -*- coding: utf-8 -*-
"""给 20 件护甲部件自动算朝向，输出 src/data/pieceOrient.js 用的 JSON。

规则（游戏里 +Z = 人物正面，+X = 人物右手边，+Y = 上）：
  helm     露面区（射线打空的方向）转到 +Z
  shoulder 凸面转到 +X（右侧那件；左侧由运行时镜像得到），凹面朝胳膊/身体
  waist    环轴转到 +Y（水平放），再把环上最凸的一侧（扣子/标志）转到 +Z
  chest    不转（只由 PIECE_FIT 决定高低）

用法:
    python piece_orient_auto.py            # 打印方案 + 写 _mh_tools/piece_orient.json
"""
import json
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import piece_orient as PO  # noqa: E402

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

MODELS = PO.MODELS
OUT_JSON = os.path.join(os.path.dirname(os.path.abspath(__file__)), "piece_orient.json")
OUT_JS = r"D:\WebGames\WILDLANDS\mh-wildlands\src\data\pieceOrient.js"
# 自动判断不可靠、手工指定的部件：值是绕 Y 轴的转角（度）
# a3/a4 肩甲是"透镜"形薄片，射线打不空、重心偏移只有 0.003~0.004，判不出凸面；
# 对照朝向表看，外表面（鳞片+尖刺）在 -Z 侧，所以凸面朝 -Z → 转到 +X 需要 -90°
# 自动判断不可靠、手工指定的部件：值是绕 Y 轴的转角（度）。
# a3/a4 肩甲是"透镜"形薄片，射线打不空、重心偏移只有 0.003~0.004，判不出凸面；
# a5 头盔、a3/a5 胸甲是用户对着 dev/yawsweep.html 的扫描图挑的。
MANUAL_YAW = {
    "a3_shoulder": -90,
    "a4_shoulder": -90,
    "a5_helm": 180,
    "a3_chest": 90,
    "a5_chest": 270,
}
# 肩甲"尖端朝下"：绕外侧 X 轴的转角（度）。自动按长轴找尖端试过，只有 a1 判对，其余四件两端一样宽，
# 转角是瞎给的；所以改成看扫描图人工指定（_mh_tools/steps_sweep.json + dev/yawsweep.html）。
MANUAL_ROLL = {
    "a1_shoulder": 0,
    "a2_shoulder": 270,
    "a3_shoulder": 90,
    "a4_shoulder": 0,
    "a5_shoulder": 90,
}
# 环上"最凸一侧"要明显才算数：均匀的环（最大半径/平均半径 < 这个比值）转了也没意义
EMBLEM_RATIO = 1.08
AZ = {
    "+Z": (0, 0, 1), "-Z": (0, 0, -1), "+X": (1, 0, 0), "-X": (-1, 0, 0),
    "+X+Z": (0.7071, 0, 0.7071), "-X+Z": (-0.7071, 0, 0.7071),
    "+X-Z": (0.7071, 0, -0.7071), "-X-Z": (-0.7071, 0, -0.7071),
}


def rot_y(t):
    c, s = np.cos(t), np.sin(t)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])  # 和 three.js 的 rotation.y 一致


def rot_axis(axis, ang):
    axis = axis / (np.linalg.norm(axis) or 1)
    x, y, z = axis
    c, s = np.cos(ang), np.sin(ang)
    C = 1 - c
    return np.array([
        [c + x * x * C, x * y * C - z * s, x * z * C + y * s],
        [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
        [z * x * C - y * s, z * y * C + x * s, c + z * z * C],
    ])


def rot_x(t):
    c, s = np.cos(t), np.sin(t)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]])  # 和 three.js 的 rotation.x 一致


def tip_roll(R):
    """肩甲已经凸面朝 +X 之后，在 YZ 平面里找"尖端"那一端，返回绕 X 轴要转的角度，让尖端朝 -Y。

    做法：YZ 平面做 PCA 得到长轴；比较长轴两端各自 15% 范围内的横向宽度，窄的一端就是尖端。
    """
    yz = R[:, 1:3]
    c = yz.mean(0)
    w, v = np.linalg.eigh(np.cov((yz - c).T))
    axis = v[:, 1]                      # 长轴（单位向量，YZ 平面内）
    perp = np.array([-axis[1], axis[0]])
    t = (yz - c) @ axis                 # 沿长轴的坐标
    p = (yz - c) @ perp                 # 横向坐标
    lo, hi = np.percentile(t, 2), np.percentile(t, 98)
    span = hi - lo
    if span < 1e-6:
        return 0.0, "长轴太短，不转"
    a = p[t <= lo + span * 0.15]
    b = p[t >= hi - span * 0.15]
    wa = float(a.max() - a.min()) if len(a) else 0.0
    wb = float(b.max() - b.min()) if len(b) else 0.0
    tip = axis if wb < wa else -axis    # 窄的一端
    theta = np.arctan2(tip[1], tip[0])   # 尖端方向在 (y, z) 平面的角度（从 +Y 转向 +Z）
    phi = np.pi - theta                  # 绕 X 转这么多，尖端就朝 -Y
    return float(phi), "尖端宽度 %.3f / 另一端 %.3f → 绕 X 转 %.0f°" % (min(wa, wb), max(wa, wb), np.degrees(phi))


def mat_to_quat(m):
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1.0) * 2
        w = 0.25 * s
        x = (m[2, 1] - m[1, 2]) / s
        y = (m[0, 2] - m[2, 0]) / s
        z = (m[1, 0] - m[0, 1]) / s
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = np.sqrt(1.0 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
        w = (m[2, 1] - m[1, 2]) / s
        x = 0.25 * s
        y = (m[0, 1] + m[1, 0]) / s
        z = (m[0, 2] + m[2, 0]) / s
    elif m[1, 1] > m[2, 2]:
        s = np.sqrt(1.0 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
        w = (m[0, 2] - m[2, 0]) / s
        x = (m[0, 1] + m[1, 0]) / s
        y = 0.25 * s
        z = (m[1, 2] + m[2, 1]) / s
    else:
        s = np.sqrt(1.0 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
        w = (m[1, 0] - m[0, 1]) / s
        x = (m[0, 2] + m[2, 0]) / s
        y = (m[1, 2] + m[2, 1]) / s
        z = 0.25 * s
    q = np.array([x, y, z, w])
    return q / (np.linalg.norm(q) or 1)


def coverage_all(P, I):
    V0 = P[I[:, 0]]
    E1 = P[I[:, 1]] - V0
    E2 = P[I[:, 2]] - V0
    lo, hi = P.min(0), P.max(0)
    ctr = (lo + hi) / 2
    out = {}
    for name, d in AZ.items():
        d0 = np.array(d, dtype=np.float64)
        hits = 0
        elevs = [-35, -25, -15, -5, 5, 15]
        for e in elevs:
            ce, se = np.cos(np.radians(e)), np.sin(np.radians(e))
            dd = np.array([d0[0] * ce, se, d0[2] * ce])
            if PO.hit_any(ctr, dd, V0, E1, E2):
                hits += 1
        out[name] = hits / len(elevs)
    return out


def main():
    result = {}
    for kind in ("helm", "shoulder", "waist", "chest"):
        for i in range(1, 6):
            pid = "a%d_%s" % (i, kind)
            path = os.path.join(MODELS, "gear_%s.glb" % pid)
            if not os.path.exists(path):
                continue
            P, I = PO.tris(path)
            lo, hi = P.min(0), P.max(0)
            size = hi - lo
            ctr = (lo + hi) / 2
            note = ""
            M = np.eye(3)
            if pid in MANUAL_YAW:
                # 人工挑过的朝向（看 dev/yawsweep.html 的扫描图定的），不再走自动判断
                M = rot_y(np.radians(MANUAL_YAW[pid]))
                note = "手工指定：绕 Y 转 %d°" % MANUAL_YAW[pid]
            elif kind == "helm":
                cov = coverage_all(P, I)
                worst = min(cov, key=lambda k: cov[k])
                d = np.array(AZ[worst], dtype=np.float64)
                t = -np.arctan2(d[0], d[2])      # 把开口方向转到 +Z
                M = rot_y(t)
                note = "开口在 %s（覆盖 %.2f）→ 转 %.0f°" % (worst, cov[worst], np.degrees(t))
            elif kind == "shoulder":
                cov = coverage_all(P, I)
                worst = min(cov, key=lambda k: cov[k])
                if cov[worst] < 0.6:
                    d = np.array(AZ[worst], dtype=np.float64)   # 开口（凹面）方向
                    c = -d                                        # 凸面方向
                    note = "凹面在 %s（覆盖 %.2f）" % (worst, cov[worst])
                else:
                    # 没有明显开口：用顶点重心相对包围盒中心的偏移判断凸面
                    off = P.mean(0) - ctr
                    k = int(np.argmax(np.abs(off)))
                    c = np.zeros(3)
                    c[k] = 1.0 if off[k] > 0 else -1.0
                    note = "无明显开口，按重心偏移取凸面 %s（偏移 %.3f）" % (
                        ["X", "Y", "Z"][k] + ("+" if c[k] > 0 else "-"), abs(off[k]))
                t = np.arctan2(c[2], c[0])       # 把凸面转到 +X
                M = rot_y(t)
                note += " → 转 %.0f°" % np.degrees(t)
            elif kind == "waist":
                Q = P - P.mean(0)
                w, v = np.linalg.eigh(np.cov(Q.T))
                a = v[:, 0]                     # 环轴（最小方差方向）
                up = np.array([0.0, 1.0, 0.0])
                if abs(a[1]) < 0.9:
                    ax = np.cross(a, up)
                    ang = np.arccos(np.clip(a @ up, -1, 1))
                    M = rot_axis(ax, ang)
                    note = "环轴 (%.2f,%.2f,%.2f) → 放平" % (a[0], a[1], a[2])
                else:
                    note = "环轴已接近竖直"
                # 放平后找环上最凸的一侧，转到 +Z
                R = P @ M.T
                c2 = (R.min(0) + R.max(0)) / 2
                rel = R - c2
                rad = np.hypot(rel[:, 0], rel[:, 2])
                ratio = float(rad.max() / max(1e-6, rad.mean()))
                if ratio >= EMBLEM_RATIO:
                    # 取最外圈那一批顶点（>= 98% 最大半径）的圆周平均方位，避免单点噪声
                    top = rad >= rad.max() * 0.98
                    ang = np.arctan2(rel[top, 0], rel[top, 2])   # 0 = +Z，90° = +X
                    phi = float(np.degrees(np.arctan2(np.sin(ang).mean(), np.cos(ang).mean())))
                    # 方位角 φ 处方向 = (sinφ, 0, cosφ)，转到 +Z 需要绕 Y 转 -φ
                    t2 = -np.radians(phi)
                    M = rot_y(t2) @ M
                    note += "；最凸一侧在方位 %+.0f°（半径 %.3f，均值 %.3f，比值 %.2f）→ 再转 %.0f°" % (
                        phi, rad.max(), rad.mean(), ratio, np.degrees(t2))
                else:
                    note += "；环基本均匀（最大/平均 = %.2f），不再转方位" % ratio
            else:
                note = "不转"
            # 肩甲尖端朝下（绕外侧 X 轴转）：人工指定的转角。必须放在整条 if/elif 链之后，
            # 插在中间会把后面的腰甲/胸甲分支全部吃掉
            if kind == "shoulder" and pid in MANUAL_ROLL:
                phi = np.radians(MANUAL_ROLL[pid])
                M = rot_x(phi) @ M
                note += "；尖端朝下：绕 X 转 %.0f°" % MANUAL_ROLL[pid]
            q = mat_to_quat(M)
            result[pid] = {"quat": [round(float(x), 6) for x in q], "note": note}
            print("%-12s %s" % (pid, note))
    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False, indent=1)
    print("\n已写出", OUT_JSON)
    # 同步生成游戏里用的模块
    lines = [
        "// 由 _mh_tools/piece_orient_auto.py 生成：各档 AI 护甲部件的朝向修正（四元数 x,y,z,w）",
        "// 规则：头盔露面区朝 +Z（正面）；肩甲凸面朝 +X（外侧，左侧由运行时镜像）；腰甲环轴放平、标志朝 +Z；胸甲不转。",
        "// 改朝向请改脚本里的 MANUAL_ROTY 后重新运行，别直接改这里。",
        "export const PIECE_ORIENT = {",
    ]
    for pid, v in result.items():
        q = ", ".join("%.6f" % x for x in v["quat"])
        lines.append("  %s: { quat: [%s], note: %s }," % (pid, q, json.dumps(v["note"], ensure_ascii=False)))
    lines.append("};")
    with open(OUT_JS, "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print("已写出", OUT_JS)
    return 0


if __name__ == "__main__":
    sys.exit(main())
