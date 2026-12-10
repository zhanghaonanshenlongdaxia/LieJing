// TapTap 开放能力接入层（登录 / 云存档 / 排行榜 / 成就）
//
// 本文件按 TapTap 官方文档逐条对齐（2026-12 核对）：
//
// 1) 运行环境：H5 小游戏跑在 TapTap 宿主的 Web 容器里，宿主会在游戏脚本执行前
//    自动注入全局 `window.tap`，DOM / BOM / WebGL 都能照常用。
//    https://developer.taptap.cn/minigameapidoc/dev/engine/h5-adaptation/
// 2) 云存档（双层存储）：先把存档写进本地文件系统(tapfile://)，再 createArchive /
//    updateArchive 上传；读取走 getArchiveList → getArchiveData → readFile。
//    createArchive / updateArchive 一分钟最多调一次，必须自己节流。
//    https://developer.taptap.cn/minigameapidoc/dev/tutorial/open-capabilities/cloud-save-tutorial/
// 3) 排行榜：tap.getLeaderboardManager() → submitScores({scores:[{leaderboardId,score}]})
//    / loadLeaderboardScores / loadCurrentPlayerLeaderboardScore
// 4) 成就：tap.createAchievementManager({toastEnable}) → unlockAchievement({achievementId})，
//    解锁结果通过 registerListener 的 onAchievementSuccess / onAchievementFailure 回调
//
// 调用风格并不统一：云存档同时支持 Promise 和 success/fail 回调，成就和排行榜只走回调。
// 所以下面用 invoke() 统一包装，并且**任何一条路失败都只记录错误，绝不影响游戏**。
// 本地存档（localStorage）永远是唯一真相来源，云端只是备份。

const TIMEOUT = 6000; // 云端调用超时（毫秒）
const UPLOAD_INTERVAL = 60 * 1000; // createArchive / updateArchive 官方限制：一分钟一次

// 服务端创建的「狩猎积分榜」（taptap-cli game-service leaderboard +create 创建，leaderboard_id 28396）
export const LEADERBOARD_ID = '28396';
export const LEADERBOARD_OPEN_ID = 'lukojwduvst9kdketp';

// 云存档名：官方要求 60 字节以内、不允许空、**不允许汉字**（所以用英文名）
const ARCHIVE_NAME = 'main';
const LOCAL_FILE = 'mh_save.json';

export const tap = {
  runtime: 'none', // tap（TapTap H5 宿主注入）| web（网页 SDK）| none（本地模式）
  caps: { login: false, cloudSave: false, leaderboard: false, achievement: false, fileSystem: false },
  loggedIn: false,
  user: null,
  userToken: null,
  loginCode: null,
  lastError: null,
  lastNote: null, // 最近一次的附带说明（例如"不是个人最好成绩"）
  lastAchievement: null, // 最近一次成就上报的监听结果
  lastSync: 0, // 上次云存档同步成功的时间
  pendingCloud: false, // 有云存档被限频挡住，等窗口过去自动补传
  scoreResult: null, // 最近一次排行榜提交的结果
  status: '未检测到 TapTap 环境', // 给设置页显示
};

let lastUploadAt = 0;
let pendingPayload = null;
let pendingTimer = null;
let achManager = null;
let achManagerSdk = null;

function findGlobal(names) {
  for (const n of names) if (typeof window !== 'undefined' && window[n]) return window[n];
  return null;
}

/** 取当前生效的宿主 SDK */
function hostSdk() {
  if (tap.runtime === 'tap') return findGlobal(['tap']);
  if (tap.runtime === 'web') return findGlobal(['TapTap', 'TapSDK', 'taptap', 'TapTapSDK']);
  return findGlobal(['tap']) || findGlobal(['TapTap', 'TapSDK', 'taptap', 'TapTapSDK']);
}

/** 检测运行环境与可用能力 */
export function detectRuntime() {
  const host = findGlobal(['tap']);
  const known =
    host &&
    (typeof host.login === 'function' ||
      typeof host.getCloudSaveManager === 'function' ||
      typeof host.getLeaderboardManager === 'function' ||
      typeof host.createAchievementManager === 'function' ||
      typeof host.getAchievementManager === 'function');
  const web = findGlobal(['TapTap', 'TapSDK', 'taptap', 'TapTapSDK']);

  tap.caps = { login: false, cloudSave: false, leaderboard: false, achievement: false, fileSystem: false };

  if (known) {
    // TapTap H5 宿主：宿主自动注入 window.tap，排行榜 / 成就 / 云存档 / 登录全端可用
    tap.runtime = 'tap';
    tap.caps.login = typeof host.login === 'function';
    tap.caps.cloudSave = typeof host.getCloudSaveManager === 'function';
    tap.caps.leaderboard = typeof host.getLeaderboardManager === 'function';
    tap.caps.achievement =
      typeof host.createAchievementManager === 'function' || typeof host.getAchievementManager === 'function';
    tap.caps.fileSystem = typeof host.getFileSystemManager === 'function';
    tap.status = 'TapTap 宿主（已注入 tap）';
  } else if (web && typeof web.login === 'function') {
    tap.runtime = 'web';
    tap.caps.login = true;
    tap.caps.cloudSave = typeof web.getCloudSaveManager === 'function';
    tap.caps.leaderboard = typeof web.getLeaderboardManager === 'function';
    tap.caps.achievement =
      typeof web.createAchievementManager === 'function' || typeof web.getAchievementManager === 'function';
    tap.status = 'TapTap 网页 SDK';
  } else {
    tap.runtime = 'none';
    tap.status = '未检测到 TapTap 环境（本地模式）';
  }
  return tap;
}

/**
 * 统一调用封装。
 * style = 'cb'      → 注入 success / fail / complete（云存档、登录用）
 * style = 'callback' → 注入 callback.onSuccess / callback.onFailure（排行榜用）
 * 返回 { ok, value, error }；ok=false 时 value 为 null。
 */
function invoke(fn, params, label, style = 'cb', ms = TIMEOUT) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const finish = (ok, value, error) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      if (!ok) {
        const msg = String(error == null ? '未知错误' : error).slice(0, 80);
        tap.lastError = label + '失败：' + msg;
        resolve({ ok: false, value: null, error: msg });
      } else {
        resolve({ ok: true, value, error: null });
      }
    };
    timer = setTimeout(() => finish(false, null, label + '超时'), ms);

    const p = Object.assign({}, params || {});
    if (style === 'callback') {
      p.callback = {
        onSuccess: (res) => finish(true, res),
        onFailure: (code, msg) => finish(false, null, msg || code),
      };
    } else {
      p.success = (res) => finish(true, res);
      p.fail = (e) => finish(false, null, (e && (e.errMsg || e.message)) || e);
      p.complete = () => {};
    }

    let out;
    try {
      out = fn(p);
    } catch (e) {
      return finish(false, null, (e && e.message) || e);
    }
    // 少数接口也返回 Promise，两条路都兜住
    if (out && typeof out.then === 'function') {
      out.then((v) => finish(true, v), (e) => finish(false, null, (e && e.message) || e));
    }
  });
}

// ---------------------------------------------------------------- 登录
export async function login() {
  if (tap.runtime === 'none') {
    detectRuntime();
    if (tap.runtime === 'none') {
      tap.lastError = '当前环境没有 TapTap SDK';
      return null;
    }
  }
  const sdk = hostSdk();
  if (!sdk || typeof sdk.login !== 'function') {
    tap.lastError = '当前环境没有 TapTap SDK';
    return null;
  }
  // tap.login 换 code（服务端再走 code2Session 换 openid），客户端这边只负责拿到登录态
  const r = await invoke(sdk.login.bind(sdk), {}, '登录');
  if (!r.ok) return null;
  const v = r.value || {};
  tap.loggedIn = true;
  tap.user = v.user || (v.data && v.data.user) || null;
  tap.userToken = v.token || v.access_token || (v.data && v.data.token) || null;
  tap.loginCode = v.code || (v.data && v.data.code) || null;
  tap.status = '已登录 TapTap';
  tap.lastError = null;
  return v;
}

// ---------------------------------------------------------------- 云存档
/** 本地文件路径：优先用官方推荐的 tap.env.USER_DATA_PATH（tapfile://usr） */
function userDataPath(sdk) {
  const base = (sdk && sdk.env && sdk.env.USER_DATA_PATH) || 'tapfile://usr';
  return String(base).replace(/\/+$/, '') + '/' + LOCAL_FILE;
}

function archiveMeta(data) {
  const st = (data && data.stats) || {};
  return {
    name: ARCHIVE_NAME, // 不允许汉字 / 空格
    summary: '猎境 WILDLANDS 狩猎进度',
    extra: 'score=' + hunterScore(data),
    playtime: Math.max(0, Math.round(st.time || 0)), // 秒
  };
}

/** 上传存档（整个 save 当一份云存档） */
export async function uploadCloudSave(data) {
  if (!tap.caps.cloudSave) {
    tap.lastError = '当前环境不支持 TapTap 云存档';
    return false;
  }
  const sdk = hostSdk();
  if (!sdk) return false;
  let cloud = null;
  let fs = null;
  try {
    cloud = sdk.getCloudSaveManager();
    fs = typeof sdk.getFileSystemManager === 'function' ? sdk.getFileSystemManager() : null;
  } catch (e) {
    tap.lastError = '云存档管理器不可用';
    return false;
  }
  if (!cloud || !fs) {
    tap.lastError = '云存档管理器不可用';
    return false;
  }
  if (
    typeof fs.writeFile !== 'function' ||
    typeof cloud.getArchiveList !== 'function' ||
    typeof cloud.createArchive !== 'function' ||
    typeof cloud.updateArchive !== 'function'
  ) {
    tap.lastError = '云存档接口不可用';
    return false;
  }

  // 官方限制：createArchive / updateArchive 一分钟最多一次
  const now = Date.now();
  if (now - lastUploadAt < UPLOAD_INTERVAL) {
    pendingPayload = data;
    tap.pendingCloud = true;
    const wait = Math.ceil((UPLOAD_INTERVAL - (now - lastUploadAt)) / 1000);
    tap.lastError = '云存档限频（一分钟一次），' + wait + ' 秒后自动补传';
    return false;
  }

  const filePath = userDataPath(sdk);
  const json = JSON.stringify(data);

  // 1) 先写本地文件（云存档是双层存储）
  const w = await invoke(fs.writeFile.bind(fs), { filePath, data: json, encoding: 'utf8' }, '写入本地存档');
  if (!w.ok) return false;

  // 2) 找已有的云存档
  const listRes = await invoke(cloud.getArchiveList.bind(cloud), {}, '读取云存档列表');
  if (!listRes.ok) return false;
  const lv = listRes.value || {};
  const saves = lv.saves || lv.list || lv.data || [];
  const exist = Array.isArray(saves) ? saves.find((s) => s && s.name === ARCHIVE_NAME) : null;

  // 3) 有就更新，没有就新建
  let r;
  if (exist && exist.uuid) {
    r = await invoke(
      cloud.updateArchive.bind(cloud),
      { archiveUUID: exist.uuid, archiveMetaData: archiveMeta(data), archiveFilePath: filePath },
      '更新云存档'
    );
  } else {
    r = await invoke(
      cloud.createArchive.bind(cloud),
      { archiveMetaData: archiveMeta(data), archiveFilePath: filePath },
      '创建云存档'
    );
  }
  if (!r.ok) return false;

  lastUploadAt = Date.now();
  pendingPayload = null;
  tap.pendingCloud = false;
  tap.lastSync = lastUploadAt;
  tap.lastError = null;
  return true;
}

/** 下载云存档；返回解析后的对象或 null */
export async function downloadCloudSave() {
  if (!tap.caps.cloudSave) return null;
  const sdk = hostSdk();
  if (!sdk) return null;
  let cloud = null;
  let fs = null;
  try {
    cloud = sdk.getCloudSaveManager();
    fs = typeof sdk.getFileSystemManager === 'function' ? sdk.getFileSystemManager() : null;
  } catch (e) {
    return null;
  }
  if (!cloud || !fs) return null;
  if (
    typeof fs.readFile !== 'function' ||
    typeof cloud.getArchiveList !== 'function' ||
    typeof cloud.getArchiveData !== 'function'
  ) {
    tap.lastError = '云存档接口不可用';
    return null;
  }

  const listRes = await invoke(cloud.getArchiveList.bind(cloud), {}, '读取云存档列表');
  if (!listRes.ok) return null;
  const lv = listRes.value || {};
  const saves = lv.saves || lv.list || lv.data || [];
  const exist = Array.isArray(saves) ? saves.find((s) => s && s.name === ARCHIVE_NAME) : null;
  if (!exist || !exist.uuid) return null;

  const target = userDataPath(sdk);
  const dl = await invoke(
    cloud.getArchiveData.bind(cloud),
    { archiveUUID: exist.uuid, archiveFileId: exist.fileId, targetFilePath: target },
    '下载云存档'
  );
  if (!dl.ok) return null;

  const path = (dl.value && dl.value.filePath) || target;
  const rd = await invoke(fs.readFile.bind(fs), { filePath: path, encoding: 'utf8' }, '读取存档内容');
  if (!rd.ok) return null;
  const text = typeof rd.value === 'string' ? rd.value : (rd.value && (rd.value.data || rd.value.content));
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (e) {
    tap.lastError = '云存档解析失败';
    return null;
  }
}

// ---------------------------------------------------------------- 排行榜
export async function submitScore(boardId, score) {
  if (!tap.caps.leaderboard) return false;
  const sdk = hostSdk();
  if (!sdk || typeof sdk.getLeaderboardManager !== 'function') return false;
  let mgr = null;
  try {
    mgr = sdk.getLeaderboardManager();
  } catch (e) {
    return false;
  }
  if (!mgr || typeof mgr.submitScores !== 'function') return false;

  // submitScores 是批量接口，一次最多 5 条；分数必须是整数
  const r = await invoke(
    mgr.submitScores.bind(mgr),
    { scores: [{ leaderboardId: boardId, score: Math.round(score) || 0 }] },
    '提交分数',
    'callback'
  );
  if (!r.ok) return false;
  const v = r.value || {};
  const list = v.results || (Array.isArray(v) ? v : null);
  const first = list && list[0];
  if (first && first.scoreResult) {
    tap.scoreResult = first.scoreResult;
    if (first.scoreResult.newBest === false) {
      tap.lastError = null;
      tap.lastNote = '分数已提交，但不是个人最好成绩';
    }
  }
  tap.lastError = null;
  return true;
}

/** 读取排行榜前 N 名 */
export async function fetchRanking(boardId, limit = 20) {
  if (!tap.caps.leaderboard) return null;
  const sdk = hostSdk();
  if (!sdk || typeof sdk.getLeaderboardManager !== 'function') return null;
  let mgr = null;
  try {
    mgr = sdk.getLeaderboardManager();
  } catch (e) {
    return null;
  }
  if (!mgr || typeof mgr.loadLeaderboardScores !== 'function') return null;
  const r = await invoke(
    mgr.loadLeaderboardScores.bind(mgr),
    { leaderboardId: boardId, maxSize: limit },
    '读取排行榜',
    'callback'
  );
  if (!r.ok) return null;
  const v = r.value || {};
  const list = v.scores || v.list || (Array.isArray(v) ? v : null);
  return Array.isArray(list) ? list : null;
}

/** 读取当前玩家在榜单上的名次 */
export async function fetchMyRank(boardId) {
  if (!tap.caps.leaderboard) return null;
  const sdk = hostSdk();
  if (!sdk || typeof sdk.getLeaderboardManager !== 'function') return null;
  let mgr = null;
  try {
    mgr = sdk.getLeaderboardManager();
  } catch (e) {
    return null;
  }
  if (!mgr || typeof mgr.loadCurrentPlayerLeaderboardScore !== 'function') return null;
  const r = await invoke(
    mgr.loadCurrentPlayerLeaderboardScore.bind(mgr),
    { leaderboardId: boardId },
    '读取个人名次',
    'callback'
  );
  if (!r.ok) return null;
  return r.value || null;
}

// ---------------------------------------------------------------- 成就
function achievementManager() {
  const sdk = hostSdk();
  if (!sdk) return null;
  // 同一个 SDK 实例复用同一个管理器；宿主换了实例就重建（官方：全局只创建一个实例）
  if (achManager && achManagerSdk === sdk) return achManager;
  achManager = null;
  achManagerSdk = sdk;
  try {
    if (typeof sdk.createAchievementManager === 'function') {
      // 官方接口：需要传对象参数（toastEnable 控制解锁时的平台提示）
      achManager = sdk.createAchievementManager({ toastEnable: true });
    } else if (typeof sdk.getAchievementManager === 'function') {
      achManager = sdk.getAchievementManager();
    } else {
      return null;
    }
  } catch (e) {
    achManager = null;
    return null;
  }
  if (!achManager) return null;
  if (typeof achManager.registerListener === 'function') {
    try {
      achManager.registerListener({
        onAchievementSuccess: (code, ach) => {
          tap.lastAchievement = { ok: true, name: (ach && (ach.achievementName || ach.name)) || '' };
        },
        onAchievementFailure: (id, code, msg) => {
          tap.lastAchievement = { ok: false, id, code, msg: String(msg || '').slice(0, 60) };
          tap.lastError = '成就上报失败：' + String(msg || code || '').slice(0, 60);
        },
      });
    } catch (e) {
      /* 有些版本没有监听器，不影响解锁 */
    }
  }
  return achManager;
}

export async function unlockAchievement(id) {
  if (!tap.caps.achievement) return false;
  let mgr = achievementManager();
  if (mgr && typeof mgr.then === 'function') mgr = await mgr;
  if (!mgr || typeof mgr.unlockAchievement !== 'function') return false;
  try {
    // unlockAchievement 不支持 Promise 风格，成功与否通过 registerListener 回报
    mgr.unlockAchievement({ achievementId: id });
    tap.lastError = null;
    return true;
  } catch (e) {
    tap.lastError = '成就上报失败：' + String((e && e.message) || e).slice(0, 80);
    return false;
  }
}

// ---------------------------------------------------------------- 成就定义 + 本地判定
export const ACHIEVEMENTS = [
  { id: 'first_hunt', name: '初出茅庐', desc: '完成第一次狩猎' },
  { id: 'first_capture', name: '捕获大师', desc: '成功捕获一只怪兽' },
  { id: 'hunt10', name: '老练猎人', desc: '完成 10 次狩猎' },
  { id: 'flawless', name: '毫发无伤', desc: '一次狩猎没有力尽' },
  { id: 'sharpsword', name: '磨刀不误', desc: '用砥石恢复过锋利度' },
  { id: 'allweapons', name: '三刀流', desc: '三种武器都用过' },
  { id: 'speedrun', name: '速通', desc: '10 分钟内完成一次狩猎' },
  { id: 'hunter_rank', name: '狩猎积分 1000', desc: '狩猎积分达到 1000' },
];

/** 依据当前存档判定成就，返回新解锁的 id 列表 */
export function evaluateAchievements(save, extra = {}) {
  const got = new Set((save && save.achievements) || []);
  const stats = (save && save.stats) || {};
  const hits = [];
  const add = (id) => {
    if (!got.has(id)) {
      got.add(id);
      hits.push(id);
    }
  };
  if ((stats.hunts || 0) >= 1) add('first_hunt');
  if ((stats.captures || 0) >= 1) add('first_capture');
  if ((stats.hunts || 0) >= 10) add('hunt10');
  if (extra.flawless) add('flawless');
  if (extra.sharpened) add('sharpsword');
  if (extra.weaponsUsed && extra.weaponsUsed.length >= 3) add('allweapons');
  if (extra.fastTime) add('speedrun');
  if (hunterScore(save) >= 1000) add('hunter_rank');
  if (!save) return hits;
  save.achievements = [...got];
  return hits;
}

/** 狩猎积分：次数 × 系数 - 力尽惩罚 - 时间惩罚 */
export function hunterScore(save) {
  const s = save || {};
  const st = s.stats || {};
  const hunts = st.hunts || 0;
  const time = st.time || 0;
  const faints = st.faints || 0;
  return Math.max(0, Math.round(hunts * 220 - faints * 120 - Math.floor(time / 120) * 15));
}

/** 本地排行榜（没有 TapTap 榜单时也能看到自己的最好成绩） */
export function localRanking(save) {
  const score = hunterScore(save);
  const st = (save && save.stats) || {};
  return [{ rank: 1, name: '我', score, hunts: st.hunts || 0, time: st.time || 0, faints: st.faints || 0, self: true }];
}

// ---------------------------------------------------------------- 同步调度
/** 被限频挡住时，等窗口过去自动补传一次 */
function schedulePendingUpload() {
  if (pendingTimer) return;
  const wait = Math.max(1500, UPLOAD_INTERVAL - (Date.now() - lastUploadAt) + 800);
  pendingTimer = setTimeout(async () => {
    pendingTimer = null;
    if (!pendingPayload) return;
    await uploadCloudSave(pendingPayload);
  }, wait);
}

/** 同步存档到云端（本地永远是真相来源，云端只是备份） */
export async function syncSave(save) {
  const ok = await uploadCloudSave(save);
  if (!ok && pendingPayload) schedulePendingUpload();
  return ok;
}

/** 把当前狩猎积分提交到「狩猎积分榜」（没有 SDK 时静默跳过） */
export async function submitHunterScore(save) {
  if (!tap.caps.leaderboard) return false;
  const score = hunterScore(save);
  if (score <= 0) return false;
  return submitScore(LEADERBOARD_ID, score);
}

export function describeStatus() {
  return {
    runtime: tap.runtime,
    status: tap.status,
    loggedIn: tap.loggedIn,
    caps: { ...tap.caps },
    lastError: tap.lastError,
    lastSync: tap.lastSync,
    pendingCloud: tap.pendingCloud,
    scoreResult: tap.scoreResult,
  };
}
