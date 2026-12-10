# 猎境 WILDLANDS — 热更新远程配置

本仓库只放一个文件：`config.json`。游戏启动时会拉取它，**只覆盖数值 / 文案 / 开关**，
所以改这里的数字可以免提审即时生效（代码改动仍然需要重新发版提审）。

游戏内拉取地址：

```
https://raw.githubusercontent.com/<你的账号>/mh-wildlands-config/main/config.json
```

`raw.githubusercontent.com` 自带 `Access-Control-Allow-Origin: *`，游戏用 `fetch` 直接读，
不需要额外配跨域。

## 怎么改

1. 直接在 GitHub 网页上编辑 `config.json` → Commit changes
2. 游戏里「设置 → 操作 → 热更新（远程配置）→ 重新拉取」，或重启游戏
3. 玩家下次启动游戏就会拿到新数值（游戏会先缓存，再后台刷新；断网时用上一次的成功缓存）

## 每个键是什么意思

| 键 | 含义 | 备注 |
| --- | --- | --- |
| `version` | 配置版本号 | 只是标签，方便确认拉到的是哪一版 |
| `notice` | 任务板顶部公告 | 空字符串 = 不显示 |
| `staminaCost` | 招式 / 翻滚的耐力消耗系数 | 越大越耗耐力 |
| `staminaRegen` | 耐力每秒回复 | |
| `staminaDelay` | 出招后多久开始回耐力（秒） | |
| `sharpLossMul` | 武器锋利度消耗系数 | 越小越耐用 |
| `monsterStaminaMul` | 怪物耐力消耗系数 | 越大怪物越容易累 |
| `monsterStaminaRegen` | 怪物疲惫时的耐力回复 | |
| `monsterIdleRegen` | 怪物待机时的耐力回复 | |
| `tiredDmgMul` | 怪物疲惫时被攻击的伤害倍率 | |
| `tiredWindow` | 疲惫持续时间（秒） | |
| `tiredExtend` | 每打一下延长疲惫（秒） | |
| `tiredRegenAt` | 耐力回到这个比例才爬起来 | 0~1 |
| `hungerRate` | 饱食度下降速度（每秒） | |
| `autosaveMs` | 狩猎中自动存档间隔（毫秒） | |
| `perfGuardMs` | 单帧超过多少毫秒算「卡」 | 用来触发自动降画质 |
| `perfGuardAfter` | 连续卡几秒才降画质 | |

## 规则

- **只认上表里的键**：写错键名或类型不对会被自动忽略，不会把游戏改坏。
- 一次只改一两个数值，改完自己先试一轮。
- 线上版本和这个配置可能存在时间差；配置里没写的键一律用包内默认值。
