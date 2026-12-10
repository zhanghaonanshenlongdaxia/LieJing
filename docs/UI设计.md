# UI 设计规范 ——「猎人装备」

> 2026-12 重做。手机端和 PC 端分开排布，共用同一套设计语言。

## 一、风格定位

一套以 **猎人装备** 为隐喻的界面：深色皮革底板、做旧黄铜框、羊皮纸铭牌、切角、铆钉。
琥珀金是**唯一**强调色（选中 / 激活 / 危险提示），其余靠材质区分层级。

不做的事：不用纯色矩形、不用系统默认按钮、不用无框裸色条、不在画面上堆一整块操作说明文字。

## 二、设计 token（全部在 `src/style.css` 的 `:root`）

### 材质色

| 变量 | 值 | 用途 |
| --- | --- | --- |
| `--leather-0/1/2` | `#14100b` / `#221a12` / `#2e2317` | 皮革底板三级明度 |
| `--brass` / `--brass-hi` / `--brass-lo` | `#b3853c` / `#f2d596` / `#6b4c1e` | 黄铜框 / 高光 / 暗边 |
| `--parch` / `--parch-dim` / `--parch-ink` | `#e2d1a6` / `#c4ab7c` / `#3b2a15` | 羊皮纸 / 旧纸 / 纸面墨色 |

### 强调色

| 变量 | 值 | 用途 |
| --- | --- | --- |
| `--amber` | `#e8b055` | 琥珀金：选中、激活、发光 |
| `--amber-glow` | `rgba(232,176,85,.5)` | 选中态外发光 |
| `--crimson` / `--crimson-hi` | `#b1352b` / `#e0604c` | 生命 / 怪物血条 |
| `--steel` | `#b6c3ce` | 锋利度 |
| `--spirit-1/2/3` | 青 `#5ad4e6` / 黄 `#f2c63c` / 赤 `#e0453f` | 气刃三级 |

### 字体

- 正文 `--font`：`Microsoft YaHei` / `PingFang SC` / `Noto Sans CJK SC`
- 标题数字 `--font-title`：`Songti SC` / `STSong` / `Noto Serif CJK SC`（衬线，刻字感）

### 形状

- `--chamfer`（11px 切角）用于面板、卡片、按钮
- `--chamfer-sm`（6px 切角）用于小按钮、道具格、提示条
- `--noise`：72×72 的 SVG feTurbulence 噪点（约 250 字节），皮革 / 羊皮纸的颗粒感

## 三、组件清单

| 组件 | 实现 | 用在哪 |
| --- | --- | --- |
| 皮革底板 `.leather` | 噪点 + 斜向渐变 + 内阴影 | 状态卡、帮助卡、面板 |
| 羊皮纸 `.parchment` | 噪点 multiply + 白色高光 | 铭牌、计时卡、任务卡、装备卡 |
| 铜框 `.brass` | 两圈内嵌 box-shadow | 刻度条、槽位、按钮 |
| 铜钉 `.rivets::before/after` | 两个径向渐变圆点 | 状态卡、帮助卡 |
| 切角 | `clip-path` + `--chamfer` | 面板 / 卡片 / 按钮 |
| 刻度条 `.bar` | 深底 + 铜内框 + 渐变填充 | 生命 / 耐力 / 锋利度 / 怪物血 |
| 分段血条 | 填充层叠 `repeating-linear-gradient` | 怪物血条 |
| 铭牌 `.monster-bar .nm` | 羊皮纸 + 斜切角 | 顶部中间怪物名 |
| 八角地图 `.minimap` | `clip-path` 八边形 + 铜框 | 右上角小地图 |
| 状态卡 `.vitals` | 皮革 + 三行 `.gauge`（图标 / 条 / 数值） | 左上角生命耐力锋利 |
| 道具格 `.item` | 切角铜框 + 图标 + 名称 + 数量 | 右下角（PC） |
| 铜面圆键 `.tbtn` | 径向渐变暗面 + 黄铜圈 | 手机触屏键 |
| 刻度摇杆 `.joy-base` | 铜环 + `repeating-conic-gradient` 刻度 + 皮革盘 | 手机左下 |
| 飘带公告 `.notify div` | 羊皮纸切角条 | 浮动提示 / 怪物发现你 |
| 羊皮纸任务卡 `.quest` | 纸面 + 铜内框 + 切角 | 任务板列表 |
| 铜边页签 `.tab` | 皮革底 + 铜框；`.on` 琥珀金发光 | 菜单页签 |
| 图标 | `src/ui/icons.js` 程序化 SVG | 全部 |

## 四、布局

### PC（`body` 默认）

```
左上   状态卡（生命 / 耐力 / 锋利度 三行 + 图标 + 数值）
       └ 武器名
上中   怪物铭牌（羊皮纸）+ 分段血条 + 疲惫条
右上   计时卡（羊皮纸 + 时钟图标）/ 力尽 / 目标 / 八角小地图
左下   ? 按钮（点开才显示操作提示）
右下   6 个道具格（切角铜框 + 图标 + 数量）
```

### 手机（`body.mobile`）

```
左上   状态卡（整体缩到 0.82，数字更小）
上中   怪物铭牌（窄版）
右上   计时卡让开"设置"键（右边留 84px）；小地图下移到设置键下方
左下   刻度摇杆
右下   铜面圆键（攻击大圆 + 特殊 / 翻滚 / 锁定 / 收刀）+ 底部一行道具直达键
```

菜单（任务板 / 铁匠铺 / 装备仓库 / 设置）：

- PC：居中宽窗口，左侧人物立绘，右侧列表
- 手机：左侧人物立绘（38vw），右侧列表（57vw），单列大触控目标

## 五、UI 贴图皮肤（2026-12-11 新增）

HUD 和菜单页的**装饰层**（框体 / 底板 / 按钮座 / 摇杆 / 道具槽 / 图标 / 面板 / 页签 / 卡片）
已经换成 AI 生成的位图素材，不再只靠 CSS 渐变近似。**布局和 DOM 结构没动**，只是把材质换掉了。

### 素材目录与加载

- 素材放在 `src/assets/ui/*.webp`（当前 27 张，合计约 520 KB）
- `src/core/uiAssets.js` 用 `import.meta.glob(..., { query: '?inline' })` 以 base64 内联进包
  （和 `texAssets.js` / `audioAssets.js` 同一套做法），再以 CSS 变量注入：
  `--ui-<素材名，连字符>` → `:root`
- `style.css` 末尾的「UI 贴图皮肤」段挂在两个作用域下：
  - `html.ui-art` → HUD（HUD 素材齐全才启用）
  - `html.ui-art-menu` → 菜单页（菜单素材齐全才启用；缺图只关菜单皮，HUD 不受影响）

### 画质分档

| 档 | 贴图 |
| --- | --- |
| high / medium / mobile / custom | 开 |
| low | **关**——不注入 CSS 变量，HUD 和菜单都退回纯 CSS 渐变皮肤 |

`REQUIRED` / `MENU_REQUIRED` 清单里缺任何一张，对应整套不启用（不会半残）。

### 素材清单

**HUD（17 张）**

| 素材 | 用在哪 |
| --- | --- |
| `plate_leather` | 状态铭牌 `.vitals`、帮助卡 `.help-card`（九宫格） |
| `plate_parchment` | 计时卡 `.timer-card`（九宫格） |
| `nameplate` | 怪物名牌 `.monster-bar .nm`、手机设置键 `.tbtn.sys`（九宫格） |
| `hp_frame` | 怪物血条 `.monster-bar .bar`（九宫格，含两端圆徽） |
| `minimap_frame` | 小地图 `.minimap` 垫底，画布按百分比内缩并切八角 |
| `banner_scroll` | 大横幅 `.banner`（按原比例居中，不拉伸） |
| `slot_octagon` | PC 道具格 `.item`、手机道具直达键 `.tbtn.item` |
| `btn_base_large` / `btn_base_small` | 攻击大键 / 其余圆键 / `?` 按钮 |
| `joy_base` / `joy_knob` | 摇杆底盘 / 摇杆头 |
| `ico_*` ×6 | 底部道具栏图标（回复药 / 回复药大 / 食料 / 砥石 / 陷阱 / 麻痹玉） |

**菜单页（10 张）**

| 素材 | 用在哪 |
| --- | --- |
| `panel_leather` | 主面板 `.panel`（九宫格，四角黄铜包边） |
| `title_plaque` | 标题铭牌 `.panel h1` / `.panel h2`（九宫格） |
| `tab_plain` / `tab_active` | 页签 `.tab` / `.tab.on`（九宫格） |
| `desc_bar` | 铁匠铺武器描述条 `.menu.smithy .panel > p.sub`（九宫格） |
| `card_parchment` | 任务卡 `.quest`、装备卡 `.gear`（九宫格） |
| `btn_brass` / `btn_amber` | 按钮 `.btn` / `.btn.primary` / 悬停（九宫格） |
| `chip_brass` | 素材芯片 `.mat`（药丸形，横向拉伸） |
| `portrait_frame` | 装备预览框 `.gear-preview` |

细条 `.bar`（生命/耐力/锋利度）**没有**换贴图：只有 12–15px 高，CSS 边框已经够用。
设置页的原生表单控件（下拉 / 滑杆 / 复选框）也保持 CSS。

### 素材生产管线

效果图是 AI 用真实游戏截图当参考图重绘的整屏图，元素和 3D 场景烘死在一起，**抠图不可行**。
正确做法是按元素单独生成：

```powershell
python _mh_tools\cut_ui_refs.py        # 手机 HUD 效果图 → 各元素参考图
python _mh_tools\cut_ui_refs_pc.py     # PC HUD 效果图 → 道具图标 + 底板参考
python _mh_tools\cut_ui_refs_menu.py   # 两张菜单效果图 → 菜单元素参考图
python _mh_tools\gen_ui_assets.py --plan _mh_tools\ui_asset_plan.json    # HUD 第一批
python _mh_tools\gen_ui_assets.py --plan _mh_tools\ui_asset_plan2.json   # HUD 第二批
python _mh_tools\gen_ui_assets.py --plan _mh_tools\ui_asset_plan3.json   # 菜单页
python _mh_tools\ui_compare_sheet.py   # 效果图元素 vs 生成素材 对照表
python _mh_tools\ui_preview_assets.py  # 指定素材的棋盘格预览
```

管线内部：切参考图 → `generate_image`（带参考图，英文提示词要求「只画这一个元素、纯白底、无文字」）
→ `remove_image_background` 出透明 PNG → 裁透明边 + 等比缩放 + 导出 WebP。

生成提示词要点：
- **必须写明「去掉所有文字/数字/图标」**——效果图上的怪物名、数量、图标是画死的，运行时文字要留给 HTML 渲染。
- 参考图会被接口拒的两条硬限制：**宽高都 ≥128px**、**比例 ≤4:1**。`gen_ui_assets.py` 的 `ensure_aspect()` 会自动补白。
- 生成完记得**看一眼 alpha**：`portrait_frame` 左边带了一条生成残留带，是用逐列不透明度统计定位后裁掉的。

## 六、主菜单（2026-12-11 新增）

原来只有一个居中的窄面板 + 3 个按钮，算不上主菜单。现在是**左侧标题牌 + 右侧菜单列**，
背景直接用实时 3D 营地场景（不盖面板，两侧压暗保证可读）。

```
左侧  .mm-brand
        .mm-logo    标题牌（羊皮纸 + 黄铜框 + 铜钉）→ 猎境 / WILDLANDS
        .mm-tag     副标题
        .mm-stats   猎人：N 次狩猎 · 累计 mm:ss · 资金 X 金
右侧  .mm-nav       6 项竖排
        开始狩猎 / 继续狩猎（主按钮，琥珀）
        装备仓库 / 铁匠铺 / 成就 排行榜 / 设置 / 操作说明
底部  .mm-foot      「点击画面锁定鼠标 · 支持手柄」（手机端隐藏，触屏没意义）
```

入口对应关系（`main.js` 的 `toTitle()`）：

| 菜单项 | 回调 |
| --- | --- |
| 开始 / 继续狩猎 | `toBoard()` |
| 装备仓库 | `openVault(() => toTitle())` |
| 铁匠铺 | `openSmithy(() => toTitle())` |
| 成就 / 排行榜 | `openSettings(() => toTitle(), 'save')` —— 直接落到设置·存档页 |
| 设置 | `openSettings(() => toTitle())` |
| 操作说明 | `hud.showHelp({ onClose: () => toTitle() })` |

实现要点：
- `hud.showMainMenu()` 走 `_open('mainmenu', ...)`，DOM 是 `.menu.mainmenu`；
  `_open` 的自动聚焦选择器加了 `.mm-item.primary`。
- `showSettings` 新增 `initialTab` 参数（默认 `gfx`），`openSettings(onClose, initialTab)` 透传。
- 贴图皮肤复用现成素材：`title_plaque` 做标题牌，`btn_brass` / `btn_amber` 做菜单项，
  **没有新增素材**。

## 七、改 UI 的注意事项

- **装饰层用贴图，文字/数值一律留在 HTML**：贴图里的文字是画死的，不能本地化也不会变。
- **新增面板一律用现成类**：`.leather` / `.parchment` / `.brass` / `.rivets` / `--chamfer`，
  不要写新的裸矩形。
- **手机端改动要单独测**：`body.mobile` 作用域里的每一条都要在 844×390 下截图确认，
  PC 的坐标不能直接套。
- **贴图尺寸不要写死 px**：小地图画布、摇杆这类会随布局缩放的，用百分比。
- **九宫格切片值要按素材实测**：`border-image-slice` 的上下左右之和不能超过素材对应边长
  （芯片 192×47 第一次写 `40 70 40 70` 就把上下切爆了，渲染成一条黑线）。
- **包体体积**：整包 ≤30 MB。UI 贴图包约 520 KB（base64 内联后约 700 KB）。

## 八、验证脚本

```bash
node _mh_tools/capture_ui_now.cjs        # PC + 手机全流程截图（对照用）
node _mh_tools/capture_ui_art.cjs        # 只拍 HUD 关键帧，验证贴图皮肤
node _mh_tools/capture_ui_menu.cjs       # 只拍菜单页（主菜单/任务板/设置/铁匠铺）
node _mh_tools/probe_uiart_gate.cjs      # 验证画质档位与贴图开关（低档应关）
node _mh_tools/verify_mainmenu.cjs       # 主菜单 6 个入口逐项点击测试
node _mh_tools/verify_taptap.cjs         # 回归：无 SDK 降级 + 设置页渲染
node _mh_tools/verify_taptap_host.cjs    # 回归：注入宿主 SDK 的端到端
```
