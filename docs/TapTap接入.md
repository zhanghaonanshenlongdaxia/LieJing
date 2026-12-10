# TapTap 官方能力接入（云存档 / 排行榜 / 成就 / 登录）

> 文档与代码对齐时间：2026-12。接口签名以 TapTap 官方文档为准，改代码前先核对官方页面。

## 一、运行环境（已确认）

TapTap **H5 小游戏**跑在 TapTap 宿主的 Web 容器里：

- 宿主在游戏脚本执行前**自动注入全局 `window.tap`**，不需要自己引 SDK；
- DOM / BOM / Canvas / WebGL / WebAudio / Fetch 都能正常用；
- **排行榜 / 成就 / 云存档 / 登录在 H5 全端（Android / iOS / PC）都支持**。

所以我们这个 H5 包体在 TapTap 里跑的时候，`window.tap` 是存在的，开放能力是**真接**，不是"等环境"。

官方文档：
- H5 适配：https://developer.taptap.cn/minigameapidoc/dev/engine/h5-adaptation/
- 云存档：https://developer.taptap.cn/minigameapidoc/dev/tutorial/open-capabilities/cloud-save-tutorial/
- 排行榜：https://developer.taptap.cn/minigameapidoc/dev/tutorial/open-capabilities/leaderboard-tutorial/

## 二、四项能力的实际接法

| 能力 | 状态 | 客户端调用 |
| --- | --- | --- |
| **登录** | ✅ 已接 | `tap.login({success, fail})` → 拿到 `code`；`code` 换 openid 需要服务端走 `auth.code2Session` |
| **排行榜** | ✅ 已接 | `tap.getLeaderboardManager()` → `submitScores({scores:[{leaderboardId, score}]})` / `loadLeaderboardScores({leaderboardId, maxSize})` |
| **成就** | ✅ 已接（本地判定 + 平台上报） | `tap.createAchievementManager({toastEnable:true})` → `unlockAchievement({achievementId})` |
| **云存档** | ✅ 已接 | `tap.getCloudSaveManager()` + `tap.getFileSystemManager()`，**双层存储**：先写本地文件再上传 |

榜单：**「狩猎积分榜」`leaderboard_id = 28396`**（永久榜 / 数值分 / 降序 / 取最好成绩 / 显示 100 条），已发布。

### 云存档的完整流程（容易踩坑）

官方要求"双层存储"——不能直接把字符串丢给云端，必须先写进 `tapfile://` 本地文件系统：

```
保存：fs.writeFile({filePath, data, encoding})            // 写到 tap.env.USER_DATA_PATH/mh_save.json
     → cloud.getArchiveList()                               // 找 name === 'main' 的存档
     → 找到就 cloud.updateArchive({archiveUUID, archiveMetaData, archiveFilePath})
       没有就 cloud.createArchive({archiveMetaData, archiveFilePath})
读取：cloud.getArchiveList()
     → cloud.getArchiveData({archiveUUID, archiveFileId, targetFilePath})
     → fs.readFile({filePath, encoding:'utf8'})
```

硬约束：
- 存档名 `name`：**60 字节以内、不允许空、不允许汉字、不允许空格** → 我们固定用 `main`；
  `summary` 500 字节以内且不允许空，`extra` 1000 字节以内，`playtime` 是秒；
- `createArchive` / `updateArchive` **一分钟最多调用一次**（错误码 400001）→ 代码里做了节流，
  被限频时存档进队列，窗口一过自动补传；
- 单个存档文件 ≤ 10MB，封面 ≤ 512KB。

### 调用风格不统一（踩过的坑）

官方这几个接口的 Promise 支持情况**不统一**：

| 接口 | Promise 风格 | 回调风格 |
| --- | --- | --- |
| 云存档 `createArchive` / `updateArchive` / `getArchiveData` | 支持 | `success` / `fail` |
| 排行榜 `submitScores` / `loadLeaderboardScores` | **不支持** | `callback.onSuccess` / `callback.onFailure` |
| 成就 `unlockAchievement` | **不支持** | 结果走 `registerListener` 的 `onAchievementSuccess` / `onAchievementFailure` |

旧实现用 `Promise` 包裹这些调用，**非 Promise 的返回值会被当成失败**——也就是说即使 SDK 在，
排行榜和成就也永远上报不上去。现在统一走 `invoke()` 包装（`src/core/taptap.js`），按风格注入对应回调，
并对所有调用加超时保护。

## 三、玩法上接了什么

- **狩猎积分**（排行榜用的分数）：`次数 × 220 − 力尽 × 120 − 每 2 分钟 × 15`
- **8 个成就**：初出茅庐 / 捕获大师 / 老练猎人 / 毫发无伤 / 磨刀不误 / 三刀流 / 速通 / 狩猎积分 1000
- **云存档内容**：整个存档对象（含装备、素材、金钱、成就、狩猎中的断点快照）
- 结算时自动：云存档上传 + 积分提交排行榜 + 成就上报

## 四、设置页在哪看

设置 → **存档** 页签，最下面四块：
- TapTap 账号 / 云存档：状态行（能力识别结果、最后一次错误）+ 登录 / 上传云存档 / 读取云存档
- 成就：8 条，已解锁的金色高亮
- 排行榜：默认显示本地榜单，点「拉取云端榜单」按钮会调 `loadLeaderboardScores` 换成真实榜单
- 当前狩猎积分

## 五、开发者后台还需要做的事

1. **成就条目**：要用 TapTap 侧成就系统，需要在后台配置成就条目，ID 与
   `src/core/taptap.js` 的 `ACHIEVEMENTS` 对齐（目前是本地判定 + 上报，不依赖后台配置也能玩，
   但没配的成就 ID 上报会被平台忽略）。
2. **`code2Session`**：`tap.login` 只给 `code`，换 openid / session_key 需要服务端接口
   `GET https://cloud-miniapp.tapapis.cn/auth/v1/jscode2session`（或 `auth.getStableAccessToken`）。
   目前**没有后端**，所以我们只用登录态本身（游戏服务会自动绑定当前用户），不做用户身份展示。
   如果以后要显示头像/昵称/好友榜，再补一个最小后端。
3. **好友榜**：需要额外勾选"好友关系"隐私权限，暂未做（当前榜单是全服榜）。

## 六、代码位置

- `src/core/taptap.js`：接入层（运行时探测 / 登录 / 云存档 / 排行榜 / 成就判定）
- `src/main.js`：`detectRuntime()`、`restoreCloudSave()`、`tapInfo()`、`checkAchievements()`、
  结算时的 `syncSave()` + `submitHunterScore()`、`tapRanking()` 拉云端榜单
- `src/ui/hud.js`：设置 → 存档页的 TapTap 区 / 成就 / 排行榜，以及 `refreshSettings()` 重渲染

## 七、验证

```bash
node _mh_tools/verify_taptap_api.cjs    # 接入层单测：按官方回调语义 mock SDK（21 项）
node _mh_tools/verify_taptap_host.cjs   # 端到端：真实游戏里注入 mock 宿主 SDK
node _mh_tools/verify_taptap.cjs        # 回归：普通浏览器（无 SDK）必须安全降级
```

`verify_taptap_host.cjs` 覆盖的链路：环境识别 → 登录 → 结算提交分数（榜单 28396）→
成就上报 → 云存档双层写入 → 设置页拉到云端榜单。

## 八、还没做的

- 好友榜（需要隐私权限配置）
- 服务端 `code2Session`（目前没有后端）
- `openLeaderboard` 官方排行榜 UI 面板（现在是自己画的列表）
