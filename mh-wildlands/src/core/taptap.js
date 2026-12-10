// TapTap 开放能力接入层（云存档 / 排行榜 / 成就）
//
// 运行时有三种情况，这里自动识别并安全降级：
//   1) TapTap 小游戏运行时：window.tap 提供 getCloudSaveManager / getLeaderboardManager / getAchievementManager
//   2) TapTap 网页 / 手游助手 Web SDK：window.TapTap 等，提供登录（拿到用户 token）
//   3) 普通浏览器（我们现在开发环境、以及部分玩家环境）：全部变成安全的空操作，
//      游戏照常玩，本地存档（localStorage）依然是唯一真相来源，绝不会因为云服务挂了就崩。
//
// 设计原则：
//   · 所有网络调用都有超时，永不 reject 到游戏主循环
//   · 本地存档永远是第一优先；云存档只做"备份 / 恢复"，不作为游戏状态的唯一来源
//   · 成就判定在游戏内完成（本地），有 TapTap 接口时再上报
import { clamp } from './utils.js';

const TIMEOUT = 6000; // 云端调用超时（毫秒）

// 服务端创建的「狩猎积分榜」（taptap-cli game-service leaderboard +create 创建，leaderboard_id 28396）
export const LEADERBOARD_ID = '28396';
export const LEADERBOARD_OPEN_ID = 'lukojwduvst9kdketp';

export const tap = {
  runtime: 'none', // minigame | web | none
  caps: { login: false, cloudSave: false, leaderboard: false, achievement: false },
  loggedIn: false,
  user: null,
  userToken: null,
  lastError: null,
  lastSync: 0, // 上次同步成功的时间
  status: '未检测到 TapTap 环境', // 给设置页显示
};

function findGlobal(names) {
  for (const n of names) if (typeof window !== 'undefined' && window[n]) return window[n];
  return null;
}

/** 检测运行环境与可用能力 */
export function detectRuntime() {
  const mini = findGlobal(['tap']);
  const web = findGlobal(['TapTap', 'TapSDK', 'taptap', 'TapTapSDK']);
  if (mini && typeof mini.getCloudSaveManager === 'function') {
    tap.runtime = 'minigame';
    tap.caps.cloudSave = typeof mini.getCloudSaveManager === 'function';
    tap.caps.leaderboard = typeof mini.getLeaderboardManager === 'function';
    tap.caps.achievement = typeof mini.getAchievementManager === 'function';
    tap.caps.login = true;
    tap.status = 'TapTap 小游戏运行时';
  } else if (web && typeof web.login === 'function') {
    tap.runtime = 'web';
    tap.caps.login = true;
    tap.caps.cloudSave = typeof web.getCloudSaveManager === 'function';
    tap.caps.leaderboard = typeof web.getLeaderboardManager === 'function';
    tap.caps.achievement = typeof web.getAchievementManager === 'function';
    tap.status = 'TapTap 网页 SDK';
  } else {
    tap.runtime = 'none';
    tap.status = '未检测到 TapTap 环境（本地模式）';
  }
  return tap;
}

function withTimeout(promise, ms = TIMEOUT, label = 'TapTap') {
  if (!promise || typeof promise.then !== 'function') return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    const t = setTimeout(() => {
      if (!done) {
        done = true;
        tap.lastError = label + ' 超时';
        resolve(null);
      }
    }, ms);
    promise.then(
      (v) => {
        if (done) return;
        done = true;
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        if (done) return;
        done = true;
        clearTimeout(t);
        tap.lastError = label + ' 失败：' + String((e && e.message) || e).slice(0, 80);
        resolve(null);
      }
    );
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
  try {
    const sdk = tap.runtime === 'minigame' ? findGlobal(['tap']) : findGlobal(['TapTap', 'TapSDK', 'taptap']);
    const r = await withTimeout(sdk.login && sdk.login(), TIMEOUT, '登录');
    if (!r) return null;
    tap.loggedIn = true;
    tap.user = (r && (r.user || r.data)) || null;
    tap.userToken = (r && (r.token || r.access_token || (r.data && r.data.token))) || null;
    tap.status = '已登录 TapTap';
    tap.lastError = null;
    return r;
  } catch (e) {
    tap.lastError = '登录失败：' + String(e).slice(0, 80);
    return null;
  }
}

// ---------------------------------------------------------------- 云存档
const ARCHIVE_NAME = 'main';

async function cloudManager() {
  const sdk = tap.runtime === 'minigame' ? findGlobal(['tap']) : findGlobal(['TapTap', 'TapSDK', 'taptap']);
  if (!sdk || typeof sdk.getCloudSaveManager !== 'function') return null;
  try {
    return await withTimeout(sdk.getCloudSaveManager(), TIMEOUT, '云存档管理器');
  } catch (e) {
    return null;
  }
}

/** 上传存档（我们的 save 对象整体当一份云存档） */
export async function uploadCloudSave(data) {
  if (!tap.caps.cloudSave) {
    tap.lastError = '当前环境不支持 TapTap 云存档';
    return false;
  }
  const m = await cloudManager();
  if (!m) return false;
  const payload = {
    name: ARCHIVE_NAME,
    description: '猎境 WILDLANDS 存档',
    fileName: 'save.json',
    content: JSON.stringify(data),
    // 部分实现用 writeFile + createArchive，这里两种都试
    type: 'json',
  };
  try {
    const list = await withTimeout(m.getArchiveList && m.getArchiveList(), TIMEOUT, '云存档列表');
    const exist = list && list.list ? list.list.find((a) => a.name === ARCHIVE_NAME) : null;
    if (exist) {
      const r = await withTimeout(
        m.updateArchive && m.updateArchive({ ...payload, archiveId: exist.archiveId || exist.id }),
        TIMEOUT,
        '更新云存档'
      );
      if (r) {
        tap.lastSync = Date.now();
        tap.lastError = null;
        return true;
      }
    }
    const r = await withTimeout(m.createArchive && m.createArchive(payload), TIMEOUT, '创建云存档');
    if (r) {
      tap.lastSync = Date.now();
      tap.lastError = null;
      return true;
    }
  } catch (e) {
    tap.lastError = '云存档上传失败：' + String(e).slice(0, 80);
  }
  return false;
}

/** 下载云存档；返回解析后的对象或 null */
export async function downloadCloudSave() {
  if (!tap.caps.cloudSave) return null;
  const m = await cloudManager();
  if (!m) return null;
  try {
    const list = await withTimeout(m.getArchiveList && m.getArchiveList(), TIMEOUT, '云存档列表');
    const exist = list && list.list ? list.list.find((a) => a.name === ARCHIVE_NAME) : null;
    if (!exist) return null;
    const id = exist.archiveId || exist.id;
    const data = await withTimeout(m.getArchiveData && m.getArchiveData({ archiveId: id }), TIMEOUT, '读取云存档');
    if (!data) return null;
    const text = data.content || (data.data && data.data.content) || (typeof data === 'string' ? data : null);
    if (!text) return null;
    return JSON.parse(text);
  } catch (e) {
    tap.lastError = '云存档读取失败：' + String(e).slice(0, 80);
    return null;
  }
}

// ---------------------------------------------------------------- 排行榜
export async function submitScore(boardId, score, extra = {}) {
  if (!tap.caps.leaderboard) return false;
  const sdk = tap.runtime === 'minigame' ? findGlobal(['tap']) : findGlobal(['TapTap', 'TapSDK', 'taptap']);
  try {
    const mgr = await withTimeout(sdk.getLeaderboardManager && sdk.getLeaderboardManager(), TIMEOUT, '排行榜管理器');
    if (!mgr) return false;
    const r = await withTimeout(
      mgr.setLeaderboardScore && mgr.setLeaderboardScore({ leaderboardId: boardId, score, ...extra }),
      TIMEOUT,
      '提交分数'
    );
    if (r) {
      tap.lastError = null;
      return true;
    }
  } catch (e) {
    tap.lastError = '排行榜提交失败：' + String(e).slice(0, 80);
  }
  return false;
}

export async function fetchRanking(boardId) {
  if (!tap.caps.leaderboard) return null;
  const sdk = tap.runtime === 'minigame' ? findGlobal(['tap']) : findGlobal(['TapTap', 'TapSDK', 'taptap']);
  try {
    const mgr = await withTimeout(sdk.getLeaderboardManager && sdk.getLeaderboardManager(), TIMEOUT, '排行榜管理器');
    if (!mgr) return null;
    const r = await withTimeout(
      mgr.getLeaderboardRecords && mgr.getLeaderboardRecords({ leaderboardId: boardId, limit: 20 }),
      TIMEOUT,
      '读取排行榜'
    );
    return r && (r.list || r.records || r.data) ? r.list || r.records || r.data : null;
  } catch (e) {
    tap.lastError = '排行榜读取失败：' + String(e).slice(0, 80);
    return null;
  }
}

// ---------------------------------------------------------------- 成就
export async function unlockAchievement(id) {
  if (!tap.caps.achievement) return false;
  const sdk = tap.runtime === 'minigame' ? findGlobal(['tap']) : findGlobal(['TapTap', 'TapSDK', 'taptap']);
  try {
    const mgr = await withTimeout(sdk.getAchievementManager && sdk.getAchievementManager(), TIMEOUT, '成就管理器');
    if (!mgr) return false;
    const r = await withTimeout(
      mgr.unlockAchievement && mgr.unlockAchievement({ achievementId: id }),
      TIMEOUT,
      '解锁成就'
    );
    if (r) tap.lastError = null;
    return !!r;
  } catch (e) {
    tap.lastError = '成就上报失败：' + String(e).slice(0, 80);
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

/** 同步存档到云端（带本地备份） */
export async function syncSave(save) {
  const ok = await uploadCloudSave(save);
  return ok;
}

/** 把当前狩猎积分提交到「狩猎积分榜」（没有 SDK 时静默跳过） */
export async function submitHunterScore(save) {
  if (!tap.caps.leaderboard) return false;
  const score = hunterScore(save);
  if (score <= 0) return false;
  return submitScore(LEADERBOARD_ID, score, {
    extra: `hunts:${(save.stats && save.stats.hunts) || 0}|faints:${(save.stats && save.stats.faints) || 0}`,
  });
}

export function describeStatus() {
  return {
    runtime: tap.runtime,
    status: tap.status,
    loggedIn: tap.loggedIn,
    caps: { ...tap.caps },
    lastError: tap.lastError,
    lastSync: tap.lastSync,
  };
}
