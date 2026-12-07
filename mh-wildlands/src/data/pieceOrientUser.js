// 装备朝向的"手动微调"：在自动朝向（pieceOrient.js）的基础上再调整。
// 由 dev/orient.html（朝向微调台）保存时自动生成/更新。
// rx/ry/rz = 三轴转角（度，Euler XYZ，绕人物坐标系：X 右手边 / Y 上 / Z 正面）；
// s = 整体缩放倍数；px/py/pz = 位置偏移（米）。
export const PIECE_ORIENT_USER = {
  a1_waist: { rx: 5.0, ry: -57.0, rz: 5.0 },
  a2_shoulder: { rx: 0.0, ry: -91.0, rz: 89.0 },
  a2_waist: { rx: -8.0, ry: 99.0, rz: 0.0 },
  a3_chest: { rx: 90.0, ry: 180.0, rz: 180.0 },
  a3_helm: { rx: 0.0, ry: -44.0, rz: 0.0 },
  a3_waist: { rx: 50.0, ry: 5.0, rz: 0.0, s: 0.95, py: -0.005, pz: 0.11 },
  a4_waist: { rx: -112.0, ry: 107.0, rz: -18.0, s: 1.5, py: 0.025, pz: 0.075 },
  a5_chest: { rx: 90.0, ry: 0.0, rz: 90.0, s: 1.92 },
  a5_waist: { rx: 0.0, ry: -13.0, rz: 0.0, s: 0.98, py: 0.02, pz: 0.02 },
};
