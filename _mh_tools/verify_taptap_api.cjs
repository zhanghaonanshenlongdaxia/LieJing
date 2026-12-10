// TapTap 接入层验证：用官方文档的回调语义 mock 一套宿主 SDK
//
// 关键点：mock 的所有方法都**只走 success/fail 回调、不返回 Promise**，
// 这正是官方 SDK 的行为（成就、排行榜明确标注"不支持 Promise 风格"）。
// 旧实现用 Promise 包裹，非 Promise 返回值会被当成失败——这个脚本专门抓这种回归。
//
// 运行：node _mh_tools/verify_taptap_api.cjs
const assert = require('assert');

function makeSdk(opts = {}) {
  const calls = { write: 0, create: 0, update: 0, list: 0, download: 0, submit: 0, scores: [], ach: [], login: 0 };
  const files = new Map(); // tapfile://... -> 内容
  const archives = new Map(); // name -> {uuid, fileId, ...meta}
  let seq = 0;
  const later = (fn) => setTimeout(fn, 0);

  const sdk = {
    env: { USER_DATA_PATH: 'tapfile://usr', TEMP_DATA_PATH: 'tapfile://tmp' },
    calls,
    archives,
    getFileSystemManager() {
      return {
        writeFile({ filePath, data, encoding, success, fail }) {
          later(() => {
            if (!filePath || data == null) return fail && fail({ errMsg: 'bad filePath' });
            calls.write++;
            files.set(filePath, data);
            success && success({});
          });
        },
        readFile({ filePath, encoding, success, fail }) {
          later(() => {
            if (!files.has(filePath)) return fail && fail({ errMsg: 'file not found' });
            success && success({ data: files.get(filePath) });
          });
        },
      };
    },
    getCloudSaveManager() {
      return {
        createArchive({ archiveMetaData, archiveFilePath, success, fail }) {
          later(() => {
            if (!archiveMetaData || !archiveMetaData.name) return fail && fail({ errMsg: 'bad name' });
            if (!archiveFilePath || !files.has(archiveFilePath)) return fail && fail({ errMsg: 'file missing' });
            calls.create++;
            const uuid = 'uuid-' + ++seq;
            const fileId = 'file-' + seq;
            archives.set(archiveMetaData.name, Object.assign({ uuid, fileId }, archiveMetaData));
            success && success({ uuid, fileId });
          });
        },
        updateArchive({ archiveUUID, archiveMetaData, archiveFilePath, success, fail }) {
          later(() => {
            calls.update++;
            if (!archiveUUID) return fail && fail({ errMsg: 'uuid empty' });
            const old = [...archives.values()].find((a) => a.uuid === archiveUUID);
            if (!old) return fail && fail({ errMsg: 'not found' });
            const fileId = 'file-' + ++seq;
            Object.assign(old, archiveMetaData, { fileId });
            success && success({ uuid: archiveUUID, fileId });
          });
        },
        getArchiveList({ success, fail }) {
          later(() => {
            calls.list++;
            success && success({ saves: [...archives.values()] });
          });
        },
        getArchiveData({ archiveUUID, archiveFileId, targetFilePath, success, fail }) {
          later(() => {
            calls.download++;
            if (!archiveUUID || !archiveFileId) return fail && fail({ errMsg: 'bad args' });
            const a = [...archives.values()].find((x) => x.uuid === archiveUUID);
            if (!a) return fail && fail({ errMsg: 'not found' });
            success && success({ filePath: targetFilePath });
          });
        },
      };
    },
    getLeaderboardManager() {
      return {
        submitScores({ scores, callback }) {
          later(() => {
            if (!scores || !scores.length || scores.length > 5) return callback && callback.onFailure(500199, 'bad scores');
            calls.submit++;
            calls.scores.push(...scores);
            callback &&
              callback.onSuccess({
                results: scores.map((s) => ({
                  leaderboardId: s.leaderboardId,
                  openid: 'openid-test',
                  scoreResult: { rawScore: s.score, newBest: true, scoreDisplay: String(s.score) },
                })),
              });
          });
        },
        loadLeaderboardScores({ leaderboardId, maxSize, callback }) {
          later(() => {
            if (!leaderboardId) return callback && callback.onFailure(500001, 'no board');
            const scores = calls.scores
              .filter((s) => s.leaderboardId === leaderboardId)
              .sort((a, b) => b.score - a.score)
              .slice(0, maxSize || 10)
              .map((s, i) => ({ rank: i + 1, score: s.score, name: '玩家' + i }));
            callback && callback.onSuccess({ scores });
          });
        },
        loadCurrentPlayerLeaderboardScore({ leaderboardId, callback }) {
          later(() => {
            callback && callback.onSuccess({ rank: 1, score: calls.scores[0] ? calls.scores[0].score : 0 });
          });
        },
      };
    },
    createAchievementManager(options) {
      return {
        options,
        registerListener(l) {
          this.listener = l;
        },
        unlockAchievement({ achievementId }) {
          later(() => {
            calls.ach.push(achievementId);
            if (this.listener && this.listener.onAchievementSuccess) {
              this.listener.onAchievementSuccess(0, { achievementName: achievementId });
            }
          });
        },
      };
    },
    login(options) {
      later(() => {
        calls.login++;
        if (opts.loginFail) return options && options.fail && options.fail({ errMsg: 'login failed' });
        options && options.success && options.success({ code: 'code-123', user: { openId: 'openid-test' } });
      });
    },
  };
  return sdk;
}

(async () => {
  global.window = {};
  const T = await import('../mh-wildlands/src/core/taptap.js');
  const ok = [];
  const bad = [];
  const check = async (name, fn) => {
    try {
      await fn();
      ok.push(name);
    } catch (e) {
      bad.push(name + ' → ' + e.message);
    }
  };

  // ---------------------------------------------------------- A. 普通浏览器（无 SDK）
  T.detectRuntime();
  await check('无 SDK 时 runtime=none', () => assert.equal(T.tap.runtime, 'none'));
  await check('无 SDK 时云存档上传安全返回 false', async () => assert.equal(await T.uploadCloudSave({ stats: {} }), false));
  await check('无 SDK 时云存档下载返回 null', async () => assert.equal(await T.downloadCloudSave(), null));
  await check('无 SDK 时排行榜提交返回 false', async () => assert.equal(await T.submitScore('28396', 100), false));
  await check('无 SDK 时成就上报返回 false', async () => assert.equal(await T.unlockAchievement('x'), false));

  // ---------------------------------------------------------- B. TapTap H5 宿主（注入 tap）
  const sdk = makeSdk();
  window.tap = sdk;
  T.detectRuntime();
  await check('检测到宿主注入的 tap', () => assert.equal(T.tap.runtime, 'tap'));
  await check('四项能力全部识别', () => {
    assert.equal(T.tap.caps.cloudSave, true);
    assert.equal(T.tap.caps.leaderboard, true);
    assert.equal(T.tap.caps.achievement, true);
    assert.equal(T.tap.caps.login, true);
    assert.equal(T.tap.caps.fileSystem, true);
  });

  // 登录（回调风格）
  const loginRes = await T.login();
  await check('登录拿到 code', () => {
    assert.ok(loginRes && loginRes.code === 'code-123');
    assert.equal(T.tap.loggedIn, true);
    assert.equal(sdk.calls.login, 1);
  });

  // 云存档：写本地 → 建云存档 → 读回来
  const save = { stats: { hunts: 3, time: 600, faints: 0 }, achievements: [], items: { herb: 2 } };
  const up = await T.uploadCloudSave(save);
  await check('云存档上传成功', () => assert.equal(up, true));
  await check('走了 writeFile → createArchive 双层流程', () => {
    assert.equal(sdk.calls.write, 1);
    assert.equal(sdk.calls.create, 1);
    assert.equal(sdk.calls.update, 0);
  });
  await check('存档名不含中文/空格（官方硬要求）', () => {
    const a = [...sdk.archives.values()][0];
    assert.ok(a, '没有生成云存档');
    assert.equal(a.name, 'main');
    assert.ok(!/[一-龥\s]/.test(a.name), '存档名含中文或空格');
    assert.ok(a.summary && a.summary.length > 0, 'summary 不能为空');
    assert.equal(typeof a.playtime, 'number');
    assert.equal(a.playtime, 600);
  });

  const got = await T.downloadCloudSave();
  await check('云存档能原样读回来', () => assert.deepEqual(got, save));

  // 一分钟限频
  const up2 = await T.uploadCloudSave(save);
  await check('第二次上传被限频挡住', () => {
    assert.equal(up2, false);
    assert.match(String(T.tap.lastError), /限频/);
    assert.equal(T.tap.pendingCloud, true);
  });

  // 排行榜（submitScores 批量 + callback 风格）
  const sub = await T.submitScore('28396', 1234);
  await check('排行榜提交成功', () => {
    assert.equal(sub, true);
    assert.equal(sdk.calls.submit, 1);
    assert.equal(sdk.calls.scores[0].leaderboardId, '28396');
    assert.equal(sdk.calls.scores[0].score, 1234);
    assert.ok(T.tap.scoreResult && T.tap.scoreResult.newBest === true);
  });
  const rank = await T.fetchRanking('28396');
  await check('排行榜读取返回数组', () => {
    assert.ok(Array.isArray(rank));
    assert.equal(rank.length, 1);
    assert.equal(rank[0].score, 1234);
  });
  const my = await T.fetchMyRank('28396');
  await check('读取个人名次', () => assert.ok(my && my.rank === 1));

  // 成就（createAchievementManager + registerListener）
  const ach = await T.unlockAchievement('first_hunt');
  await new Promise((r) => setTimeout(r, 20));
  await check('成就上报成功并触发监听', () => {
    assert.equal(ach, true);
    assert.deepEqual(sdk.calls.ach, ['first_hunt']);
    assert.ok(T.tap.lastAchievement && T.tap.lastAchievement.ok === true);
  });

  // ---------------------------------------------------------- C. SDK 报错时不崩
  window.tap = {
    getCloudSaveManager() {
      return {
        getArchiveList(o) {
          setTimeout(() => o.fail && o.fail({ errMsg: 'network down' }), 0);
        },
      };
    },
    getLeaderboardManager() {
      return {
        submitScores(o) {
          setTimeout(() => o.callback && o.callback.onFailure(500001, 'board not found'), 0);
        },
      };
    },
    createAchievementManager() {
      return {
        unlockAchievement() {
          throw new Error('boom');
        },
      };
    },
  };
  T.detectRuntime();
  await check('云存档接口不完整时安全失败', async () => assert.equal(await T.uploadCloudSave(save), false));
  await check('云存档读取失败时返回 null', async () => assert.equal(await T.downloadCloudSave(), null));
  await check('排行榜报错时返回 false', async () => assert.equal(await T.submitScore('28396', 50), false));
  await check('成就抛异常时不崩', async () => assert.equal(await T.unlockAchievement('x'), false));

  // ---------------------------------------------------------- 汇总
  console.log('\n通过 ' + ok.length + ' 项：');
  for (const n of ok) console.log('  ✓ ' + n);
  if (bad.length) {
    console.log('\n失败 ' + bad.length + ' 项：');
    for (const n of bad) console.log('  ✗ ' + n);
    process.exit(1);
  }
  console.log('\n全部通过');
})().catch((e) => {
  console.error('测试异常：', e);
  process.exit(1);
});
