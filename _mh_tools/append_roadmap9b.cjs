// 往路线图里补记阶段 9 的第二批经验（幂等）
const fs = require('fs');
const p = 'D:/WebGames/WILDLANDS/mh-wildlands/画质优化路线图.md';
let s = fs.readFileSync(p, 'utf8');
if (s.includes('9.6 Pixal3D 全 PBR 管线（正式版）')) {
  console.log('already there');
  process.exit(0);
}
const add = [
  '',
  '### 9.6 Pixal3D 全 PBR 管线（正式版）',
  '',
  '按《ComfyUI-3D生成经验.md》的结论重做了一遍装备模型，流程定稿为：',
  '',
  '1. **参考图**：H3 文生图出正面，再用 H3 参考图编辑（API 键名是扁平的 `images.image_1`）出左 / 后 / 右',
  '2. **四视图拼图**：front|left|back|right 拼成 4096×1024，喂官方模板 `3d_pixal3d_multi_views.json`',
  '   （模板用 ImageCropV2 按 x=0/1024/2048/3072 切四块）',
  '3. **API 转换**：沿用他们那份 UI→API 转换器的写法（控件型输入即使连线了也要消费槽位；',
  '   `SaveImageAdvanced` 旁路、`Save3DAdvanced` 换成 `SaveGLB`）',
  '4. **参数按当前 schema 修正**（官方模板是旧版 schema，直接用会校验失败）：',
  '   - `RemeshMesh`：动态下拉在 API 里是**扁平**写法 `"sign_mode": "solid"` + `"sign_mode.fill": 20`；',
  '     `band` 上限 4、`project_back` 上限 1（旧模板里的 `"solid"` / 20 会直接报 "bigger than max"）',
  '   - `DecimateMesh` 降到 8000~15000 面（游戏里用不到 70 万面）',
  '   - `UnwrapMesh` / `BakeTextureFromVoxel` 降到 1024（官方 4096 的贴图单个 8 MB）',
  '5. **最终预处理**（`prep_gear_final.py`）：只做等比缩放 + 对齐握持位置 + 缩小贴图，',
  '   **材质和贴图内容一律不动**；游戏里直接用 AI 烘焙的那张 basecolor',
  '',
  '#### 这轮修正的两个关键错误',
  '',
  '| 问题 | 原因 | 解法 |',
  '|---|---|---|',
  '| 剑变成"细长条"（宽长比 0.14，设定图是 0.25） | 预处理只沿刃长方向缩放、没等比，模型被拉长 2.26 倍而宽度不变 | **等比**缩放：k = 刃长/(剑尖-护手)，三个轴同时乘 |',
  '| 任务"成功"但没有产物 | ComfyUI 缓存按输入哈希命中，输出节点命中缓存时**不再写文件** | 每次跑用不同的输入图文件名 + 不同种子，强制真跑；跑完校验产物文件在不在 |',
  '',
  '#### ComfyUI 缓存的坑（很隐蔽）',
  '',
  '- 固定节点 id 的输出节点，第二次提交会直接返回缓存、**不写文件**，看起来像"成功但没产物"',
  '- 换节点 id 不一定管用（缓存键是按输入签名算的），**换输入图的文件名**最稳',
  '- 本机 ComfyUI 可能有别的会话在用，任务会被插队打断 → 脚本要检查产物并重试',
  '',
].join('\n');
fs.writeFileSync(p, s.replace(/\s*$/, '\n') + add, 'utf8');
console.log('appended');
