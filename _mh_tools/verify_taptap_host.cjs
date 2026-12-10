// 端到端验证：在真实游戏里注入一份「官方回调语义」的 TapTap 宿主 SDK，
// 验证 结算提交排行榜分数 / 成就上报 / 设置页拉云端榜单 三条链路真的能通。
//
// 运行：node _mh_tools/verify_taptap_host.cjs
const puppeteer = require('puppeteer-core');

const MOCK = `
window.__tapCalls = { submit: 0, scores: [], ach: [], create: 0, update: 0, write: 0, login: 0 };
window.__tapFiles = {};
window.tap = {
  env: { USER_DATA_PATH: 'tapfile://usr', TEMP_DATA_PATH: 'tapfile://tmp' },
  getFileSystemManager() {
    return {
      writeFile({ filePath, data, success, fail }) {
        setTimeout(() => {
          window.__tapCalls.write++;
          window.__tapFiles[filePath] = data;
          success && success({});
        }, 0);
      },
      readFile({ filePath, success, fail }) {
        setTimeout(() => {
          const d = window.__tapFiles[filePath];
          if (d == null) return fail && fail({ errMsg: 'no file' });
          success && success({ data: d });
        }, 0);
      },
    };
  },
  getCloudSaveManager() {
    return {
      createArchive({ archiveMetaData, success, fail }) {
        setTimeout(() => {
          window.__tapCalls.create++;
          window.__tapArchive = { uuid: 'uuid-1', fileId: 'f1', name: archiveMetaData.name };
          success && success({ uuid: 'uuid-1', fileId: 'f1' });
        }, 0);
      },
      updateArchive({ archiveUUID, success, fail }) {
        setTimeout(() => {
          window.__tapCalls.update++;
          success && success({ uuid: archiveUUID, fileId: 'f2' });
        }, 0);
      },
      getArchiveList({ success, fail }) {
        setTimeout(() => {
          success && success({ saves: window.__tapArchive ? [window.__tapArchive] : [] });
        }, 0);
      },
      getArchiveData({ targetFilePath, success, fail }) {
        setTimeout(() => {
          success && success({ filePath: targetFilePath });
        }, 0);
      },
    };
  },
  getLeaderboardManager() {
    return {
      submitScores({ scores, callback }) {
        setTimeout(() => {
          window.__tapCalls.submit++;
          window.__tapCalls.scores.push(...scores);
          callback && callback.onSuccess({
            results: scores.map((s) => ({
              leaderboardId: s.leaderboardId,
              openid: 'openid-mock',
              scoreResult: { rawScore: s.score, newBest: true, scoreDisplay: String(s.score) },
            })),
          });
        }, 0);
      },
      loadLeaderboardScores({ leaderboardId, maxSize, callback }) {
        setTimeout(() => {
          const scores = window.__tapCalls.scores
            .filter((s) => s.leaderboardId === leaderboardId)
            .map((s, i) => ({ rank: i + 1, score: s.score, name: '模拟玩家' + i, nickname: '模拟玩家' + i }));
          callback && callback.onSuccess({ scores });
        }, 0);
      },
    };
  },
  createAchievementManager(options) {
    return {
      options,
      registerListener(l) { this._l = l; },
      unlockAchievement({ achievementId }) {
        setTimeout(() => {
          window.__tapCalls.ach.push(achievementId);
          this._l && this._l.onAchievementSuccess && this._l.onAchievementSuccess(0, { achievementName: achievementId });
        }, 0);
      },
    };
  },
  login({ success, fail }) {
    setTimeout(() => {
      window.__tapCalls.login++;
      success && success({ code: 'code-mock', user: { openId: 'openid-mock' } });
    }, 0);
  },
};
`;

(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 844, height: 390, hasTouch: true, isMobile: true });
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') logs.push('[console] ' + m.text().slice(0, 140));
  });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));

  // 在游戏脚本执行前注入宿主 SDK
  await page.evaluateOnNewDocument(MOCK);

  await page.goto('http://127.0.0.1:5173/?quality=low&nosave=1&touch=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(2000);

  say('环境识别', await page.evaluate("(()=>({status:__mh.tapInfo().status, runtime:__mh.tapInfo().status.includes('宿主')}))()"));

  // 登录
  await page.evaluate("(()=>{__mh.tapLogin();return 1})()");
  await sleep(1200);
  say('登录', await page.evaluate("(()=>({loginCalls:window.__tapCalls.login, loggedIn:__mh.tapInfo().loggedIn}))()"));

  // 打一局 → 结算 → 应该提交分数 + 上报成就 + 尝试云存档
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(2000);
  await page.evaluate("(()=>{__mh.finishQuest(true);return 1})()");
  await sleep(3000);
  say('结算后调用', await page.evaluate("(()=>({submit:window.__tapCalls.submit, scores:window.__tapCalls.scores, ach:window.__tapCalls.ach, write:window.__tapCalls.write, create:window.__tapCalls.create}))()"));

  // 设置 → 存档页 → 拉取云端榜单
  await page.evaluate("(()=>{__mh.openSettings(()=>__mh.toBoard());return 1})()");
  await sleep(1200);
  await page.evaluate("(()=>{const t=[...document.querySelectorAll('.menu .tab')].find(x=>x.dataset.tab==='save');t.click();return 1})()");
  await sleep(900);
  say('存档页按钮', await page.evaluate("(()=>({login:!!document.querySelector('[data-a=tapLogin]'),upload:!!document.querySelector('[data-a=tapUpload]'),ranking:!!document.querySelector('[data-a=tapRanking]'),rankingText:(document.querySelector('[data-a=tapRanking]')||{}).textContent}))()"));

  await page.evaluate("(()=>{document.querySelector('[data-a=tapRanking]').click();return 1})()");
  await sleep(1500);
  say('拉取云端榜单后', await page.evaluate("(()=>{const rows=[...document.querySelectorAll('.ach-list .ach')].map(d=>d.textContent);return {rows, cloudRanking:__mh.tapInfo().cloudRanking, ranking:__mh.tapInfo().ranking}})()"));
  await page.screenshot({ path: 'D:\\WebGames\\WILDLANDS\\shots\\taptap_host_ranking.png' });

  say('页面错误', logs.slice(0, 6));
  await browser.close();
})().catch((e) => {
  console.log('ERR', String(e).slice(0, 400));
  process.exit(1);
});
