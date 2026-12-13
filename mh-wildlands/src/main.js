// 猎境 WILDLANDS — 入口：渲染管线、任务流程、存档、调试钩子
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { AOPass } from './core/ao.js';
import { SceneDepthPass, FocusPass, MotionBlurPass, GradePass } from './core/post.js';
import { GearPreview } from './ui/preview.js';
import { World } from './world/world.js';
import { FX } from './core/fx.js';
import { Input } from './core/input.js';
import { TouchControls, LAYOUT_VERSION } from './core/touch.js';
import { AudioSys } from './core/audio.js';
import { CameraRig } from './core/camera.js';
import { Hunter } from './entities/hunter.js';
import { Monster } from './entities/monster.js';
import { Combat } from './entities/combat.js';
import { HUD } from './ui/hud.js';
import { Bot } from './dev/bot.js';
import { QUESTS, ITEMS, ITEM_ORDER, WEAPON_TYPES, WEAPON_TIERS, ARMOR_TIERS, MATERIALS, SPECIES_NAME, defaultSave, normalizeOwned, isOwned, TUNE } from './data/data.js';
import { clamp, damp, angleDiff } from './core/utils.js';
import { remote, initRemoteConfig, refreshRemoteConfig, currentUrl, setUrl } from './core/remoteConfig.js';
import { detectRuntime, tap, login as tapLogin, syncSave, evaluateAchievements, unlockAchievement, hunterScore, localRanking, describeStatus, downloadCloudSave as downloadCloudSaveSafe, submitHunterScore, fetchRanking, LEADERBOARD_ID, ACHIEVEMENTS as ACHIEVEMENT_DEFS } from './core/taptap.js';
import { GFX_PRESETS, gfxFromSave } from './core/gfx.js';
import { loadTexAssets } from './core/texAssets.js';
import { loadModelAssets, gearModels, MODELS } from './core/modelAssets.js';
import { snapshot, restoreSnapshot } from './core/huntSave.js';
import { setUiArt, uiArtForQuality } from './core/uiAssets.js';

const SAVE_KEY = 'mh-wildlands-save-v1';
const params = new URLSearchParams(location.search);
const QUEST_TIME = { q1: 'day', q2: 'day', q3: 'dusk', q4: 'day', q5: 'night', q6: 'dusk' };
const MAX_FAINTS = 3;

function loadSave() {
  const d = defaultSave();
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return d;
    const s = JSON.parse(raw);
    // 老存档没有仓库字段：normalizeOwned 按已装备档位补出来
    return normalizeOwned({ ...d, ...s, tier: { ...d.tier, ...s.tier }, items: { ...d.items, ...s.items }, options: { ...d.options, ...s.options }, stats: { ...d.stats, ...s.stats } });
  } catch (e) {
    return d;
  }
}

class Game {
  constructor(save) {
    this.noSave = params.has('nosave');
    this.save = save;
    // 画质参数：老存档只有 quality 字符串，按预设补一份；?quality= 会覆盖
    gfxFromSave(this.save.options);
    if (params.get('quality')) {
      this.save.options.quality = params.get('quality');
      const p = GFX_PRESETS[this.save.options.quality];
      if (p) this.save.options.gfx = { ...p };
    }
    this.canvas = document.getElementById('game');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.info.autoReset = false; // 统计由 render() 每帧手动重置
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.3, 1400);

    this.world = new World(this.scene, { detail: this.gfxDetail(), camera: this.camera });
    this.world.setTime(params.get('time') || 'day');
    this.fx = new FX(this.scene, this.world);
    this.audio = new AudioSys({ assets: !params.get('synth') }); // ?synth=1 强制全部走合成音，方便和素材对比
    this.input = new Input(this.canvas, () => this.state === 'hunt' && !this.paused && !this.hud.menuOpen);
    this.hud = new HUD(document.getElementById('ui'));
    // 触屏操作层（摇杆 + 动作键）：默认隐藏，按"操作模式"决定开不开
    this.touch = new TouchControls(document.getElementById('ui'), this.input, {
      onFullscreen: () => this.toggleFullscreen(),
      onWake: () => this.audio.init(), // 手机上第一次触摸时解锁音频
      onMenu: () => this.openMenuFromTouch(), // 右上角唯一的"设置"键
      // 攻击 / 互动合并：附近有可交互物时，攻击键按下去是互动
      canInteract: () => this.state === 'hunt' && this.hunter.state === 'move' && !!this.findInteract(),
      onLayoutChange: (layout) => {
        // 布局编辑完成后存档；如果是在暂停时进的编辑，编辑完把暂停菜单弹回来
        this.save.options.touchLayout = layout;
        this.save.options.touchLayoutV = LAYOUT_VERSION;
        this.saveNow();
        if (this._showPauseAfterEdit) {
          this._showPauseAfterEdit = false;
          if (this.state === 'hunt' && this.paused && this._showPause) this._showPause();
        }
      },
    });
    this.mobile = false;
    this.hunter = new Hunter(this.scene, this.world, this.fx, this.audio, this.input);
    if (save.weapon !== 'gs' || save.tier.gs || save.armor) this.applyGear();
    this.cam = new CameraRig(this.camera, this.world);
    this.combat = new Combat(this.scene, this.world, this.fx, this.audio, this.hunter, this.cam, this.input);
    this.combat.onDamage = (p, v, weak, bounced) => {
      (this.save.usedWeapons ??= {})[this.hunter.weaponType] = true;
      this.hud.dmg(p, v, weak, bounced);
      this.input.vibrate(weak ? 45 : 20); // 手机震动反馈（设置里可关）
    };
    this.hunter.onEvent = (t, d) => this.onHunterEvent(t, d);

    this.composer = new EffectComposer(this.renderer);
    // 场景先渲进带深度纹理的 RT：景深要真实深度，而草和落叶不在 GTAO 的 G-Buffer 里
    this.scenePass = new SceneDepthPass(this.scene, this.camera);
    this.composer.addPass(this.scenePass);
    // 环境光遮蔽：插在场景渲染之后、bloom 之前
    this.ao = new AOPass(this.scene, this.camera, { scale: 1 });
    // thickness 必须给得很大：场景是米制大场景，地面又是掠射角，
    // 屏幕平面内的横向采样在地面上会产生十几米的深度差，默认的厚度阈值会把真实遮挡全部过滤掉
    this.ao.updateGtaoMaterial({ radius: 2.0, distanceExponent: 1.4, thickness: 100, scale: 1.2, samples: 16, distanceFallOff: 1.0, screenSpaceRadius: false });
    this.ao.blendIntensity = 1.0;
    this.composer.addPass(this.ao);
    // 景深：锁定时对怪物对焦
    this.focus = new FocusPass(this.camera);
    this.focus.setDepth(this.scenePass.depthTexture);
    this.composer.addPass(this.focus);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.7, 0.9);
    this.composer.addPass(this.bloom);
    // 相机运动模糊（按相机转动速度）
    this.motion = new MotionBlurPass();
    this.composer.addPass(this.motion);
    this.composer.addPass(new OutputPass());
    // 调色放在 OutputPass 之后：暗角、色差、对比曲线都作用在显示空间
    this.grade = new GradePass();
    this.composer.addPass(this.grade);

    this.monsters = [];
    this.state = 'title';
    this.paused = false;
    this.phase = 'active';
    this.phaseT = 0;
    this.quest = null;
    this.questTime = 0;
    this.huntTime = 0;
    this.faints = 0;
    this.respawnT = 0;
    this.huntMats = {};
    this.showInfo = true;
    this.muted = false;
    this.menuYaw = 0.6;
    this.last = performance.now();
    this.god = params.has('god');
    this.speed = clamp(+(params.get('fast') || 1) | 0, 1, 16);
    this.bot = params.has('bot') ? new Bot(this) : null;
    this.errors = [];
    this.lastYaw = this.cam.yaw;
    this.lastPitch = this.cam.pitch;
    this.motionAmount = 0;

    const proj = new THREE.Vector3();
    this.hud.setProjector((p) => {
      proj.copy(p).project(this.camera);
      return { x: (proj.x * 0.5 + 0.5) * innerWidth, y: (-proj.y * 0.5 + 0.5) * innerHeight, visible: proj.z < 1 && proj.z > -1 };
    });

    this.applyOptions();
    this.applyQuality();
    // 手机上禁止双指缩放 / 双击缩放（iOS 的 gesturestart），避免误触把画面放大
    for (const ev of ['gesturestart', 'gesturechange']) {
      document.addEventListener(ev, (e) => { if (this.mobile) e.preventDefault(); }, { passive: false });
    }
    document.addEventListener('dblclick', (e) => { if (this.mobile) e.preventDefault(); }, { passive: false });
    window.addEventListener('resize', () => this.resize());
    this.resize();
    const wake = () => {
      this.audio.init();
    };
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    this.input.onLockChange = (locked) => {
      if (!locked && this.state === 'hunt' && !this.paused && !this.bot) this.openPause();
    };
    this.input.onAnyKey = (e) => {
      if (e.code === 'Escape' && this.state === 'hunt' && !this.hud.menuOpen) this.openPause();
    };
    window.addEventListener('error', (e) => {
      const m = String(e.message);
      if (!this.errors.includes(m) && this.errors.length < 20) this.errors.push(m);
    });

    this.hud.hideLoading();
    this.toTitle();
    const auto = params.get('q');
    if (auto) this.startQuest(auto);
    // TapTap 环境检测 + 云存档恢复（失败也不影响游戏）
    detectRuntime();
    if (!this.noSave) this.restoreCloudSave();
    // 远程配置（热更新）：先用缓存，再后台拉最新的；拉不到就用包内默认值
    initRemoteConfig((r) => {
      if (this.hud && this.hud.setRemoteStatus) this.hud.setRemoteStatus(r);
    });
    // 切后台 / 关页面时立刻把狩猎进度写盘（手机上被系统杀掉也不丢）
    const flush = () => {
      if (this.state === 'hunt' && !this.reloadingSave) this.saveHuntState();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) flush();
    });
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---------------------------------------------------------------- 存档 / 选项
  saveNow() {
    if (this.noSave || this.reloadingSave) return;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.save));
    } catch (e) {
      /* 无痕模式等 */
    }
  }

  /**
   * 性能兜底：手机上连续掉帧（打火龙这种特效重的场景）就自动降渲染倍率，
   * 避免帧率塌到"假死"、连暂停菜单都点不动。
   */
  _perfGuard(raw) {
    if (!this.mobile || this.save.options.qualityPinned) return;
    const ms = raw * 1000;
    if (!(ms > TUNE.perfGuardMs)) {
      this._slowT = 0;
      return;
    }
    this._slowT = (this._slowT || 0) + raw;
    if (this._slowT < TUNE.perfGuardAfter) return; // 连续掉几秒才动手
    this._slowT = 0;
    const g = this.save.options.gfx;
    const cur = g.scale || 0.6;
    if (cur <= 0.45) return;
    g.scale = Math.max(0.45, cur - 0.15);
    this.applyQuality();
    this.hud.notify('帧率偏低，已自动降低渲染画质', 'good');
  }

  /** 手动拉一次远程配置（热更新） */
  refreshRemote() {
    refreshRemoteConfig((r) => {
      if (this.hud && this.hud.setRemoteStatus) this.hud.setRemoteStatus(r);
    });
  }

  // ---------------------------------------------------------------- TapTap 接入
  /** 启动时尝试用云存档兜底（只在云端明显更新时提示，不静默覆盖本地） */
  async restoreCloudSave() {
    try {
      const data = await downloadCloudSaveSafe();
      if (!data) return;
      const cloudT = (data.stats && data.stats.time) || 0;
      const localT = (this.save.stats && this.save.stats.time) || 0;
      if (cloudT > localT + 60) {
        this._cloudSave = data;
        this.hud.notify(`发现更靠前的云端进度（${Math.round(cloudT / 60)} 分钟），可在存档页读取`, 'good');
      }
    } catch (e) {
      /* 云存档不可用就忽略 */
    }
  }

  /** 设置页要显示的 TapTap 状态 / 成就 / 排行榜 */
  tapInfo() {
    const st = describeStatus();
    const got = new Set((this.save && this.save.achievements) || []);
    // 有云端榜单就显示云端的，没有才退回本地榜单
    const cloud = this._cloudRanking;
    const ranking = cloud && cloud.length ? cloud : localRanking(this.save);
    return {
      status: st.status,
      lastError: st.lastError,
      loggedIn: st.loggedIn,
      pendingCloud: st.pendingCloud,
      score: hunterScore(this.save),
      cloudRanking: !!(cloud && cloud.length),
      achievements: ACHIEVEMENT_DEFS.map((a) => ({ ...a, got: got.has(a.id) })),
      ranking,
    };
  }

  async tapLogin() {
    const r = await tapLogin();
    this.hud.notify(r ? '已登录 TapTap' : '登录失败：' + (tap.lastError || '当前环境不支持'), r ? 'good' : 'bad');
  }

  async tapUpload() {
    if (this.noSave) return this.hud.notify('测试模式不上传存档');
    const ok = await syncSave(this.save);
    this.hud.notify(ok ? '云存档已上传' : '云存档上传失败：' + (tap.lastError || '当前环境不支持云存档'), ok ? 'good' : 'bad');
  }

  async tapDownload() {
    const data = await downloadCloudSaveSafe();    if (!data) {
      this.hud.notify('没有读到云存档：' + (tap.lastError || '当前环境不支持云存档'), 'bad');
      return;
    }
    // 以云端为准会丢本地进度，所以只提示，不自动覆盖
    const localScore = hunterScore(this.save);
    const cloudScore = hunterScore(data);
    this.hud.notify(`云端积分 ${cloudScore} 分（本地 ${localScore} 分）——确认后再覆盖`, 'good');
    this._cloudSave = data;
  }

  /** 拉取 TapTap 云端排行榜（没 SDK / 没联网时只提示，不影响游戏） */
  async tapRanking() {
    const list = await fetchRanking(LEADERBOARD_ID);
    if (!list || !list.length) {
      this.hud.notify('没能拉取云端榜单：' + (tap.lastError || '当前环境不支持排行榜'), 'bad');
      return;
    }
    this._cloudRanking = list.map((r, i) => ({
      rank: r.rank || i + 1,
      name: (r.nickname || r.name || (r.openid ? String(r.openid).slice(0, 8) : '')) || '玩家',
      score: r.score != null ? r.score : r.rawScore || 0,
      self: !!(tap.user && r.openid && r.openid === (tap.user.openId || tap.user.openid)),
    }));
    this.hud.notify(`已拉取云端榜单（${list.length} 条）`, 'good');
    if (this.hud.refreshSettings) this.hud.refreshSettings();
  }

  /** 包括任务结束后的短暂剥取/结算期，避免关页回滚成未完成。 */
  saveHuntState() {
    if (!this.quest || this.state !== 'hunt') return;
    this._lastAuto = performance.now();
    this.save.hunt = snapshot(this);
    this.saveNow();
  }

  /** 继续上次没打完的狩猎 */
  resumeHunt() {
    const h = this.save && this.save.hunt;
    if (!h || !h.q) {
      this.toBoard();
      return;
    }
    const q = QUESTS.find((x) => x.id === h.q);
    if (!q) {
      this.toBoard();
      return;
    }
    this.startQuest(q.id, h);
    this.hud.notify('已恢复上次狩猎的进度', 'good');
  }

  applyOptions() {
    const o = this.save.options;
    this.input.sensitivity = o.sens;
    this.input.invertY = o.invertY;
    this.cam.shakeScale = o.shake;
    this.audio.setVolumes({ master: this.muted ? 0 : o.master, sfx: o.sfx, music: o.music, ambience: o.ambience });
    // 操作模式：auto = 触屏设备走手机，否则走电脑；?touch=1/0 可临时强制
    let mode = o.controlMode || 'auto';
    if (params.get('touch') === '1') mode = 'mobile';
    if (params.get('touch') === '0') mode = 'desktop';
    if (mode !== 'mobile' && mode !== 'desktop') {
      const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
      const touch = (navigator.maxTouchPoints || 0) > 0;
      mode = coarse && touch ? 'mobile' : 'desktop';
    }
    this.mobile = mode === 'mobile';
    this.input.touchMode = this.mobile;
    this.input.haptic = o.haptic !== false;
    this.touch.lookScale = o.touchSens || 1;
    this.touch.setLayout(o.touchLayout, o.touchLayoutV);
    if (o.touchLayoutV !== LAYOUT_VERSION) {
      // 旧版布局已经迁移到新默认值：把版本号和迁移后的布局写回存档（只做一次）
      o.touchLayoutV = LAYOUT_VERSION;
      o.touchLayout = this.touch.getLayout();
      this.saveNow();
    }
    this.touch.setFollow(!!o.stickFollow); // 摇杆是否跟随手指（默认固定常驻）
    this.touch.setEnabled(this.mobile);
    document.body.classList.toggle('mobile', this.mobile);
    // 手机模式第一次进来自动套用"手机"画质档；用户自己改过画质（qualityPinned）就不再动
    if (this.mobile && !o.qualityPinned && o.quality !== 'mobile') {
      o.quality = 'mobile';
      Object.assign(o.gfx, GFX_PRESETS.mobile);
      this.applyQuality();
      this.saveNow();
    } else {
      this.applyQuality();
    }
  }

  /** 手机右上角的"设置"键：狩猎中先暂停再弹菜单；其它界面直接开设置，关闭后回到原来的界面 */
  openMenuFromTouch() {
    if (this.state === 'hunt') {
      this.openPause();
      return;
    }
    // 铁匠铺 / 装备仓库开着时先把 3D 预览收掉，免得盖住设置面板
    this._closePreviewNow();
    const back = this._menuBack || (() => (this.state === 'board' ? this.toBoard() : this.toTitle()));
    this.openSettings(back);
  }

  /** 收掉铁匠铺的 3D 预览（连同它的挂载节点） */
  _closePreviewNow() {
    if (this.preview) {
      this.preview.dispose();
      this.preview = null;
    }
    document.querySelectorAll('.gear-preview').forEach((e) => e.remove());
  }

  /** 全屏 + 尽量锁横屏（手机浏览器不一定给锁，失败就算了） */
  toggleFullscreen() {
    const d = document;
    const root = d.documentElement;
    const go = () => {
      if (screen.orientation && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    };
    if (d.fullscreenElement || d.webkitFullscreenElement) {
      (d.exitFullscreen || d.webkitExitFullscreen || (() => {})).call(d);
      return;
    }
    const req = root.requestFullscreen || root.webkitRequestFullscreen;
    if (!req) return;
    try {
      const p = req.call(root);
      if (p && p.then) p.then(go).catch(() => {});
      else go();
    } catch (e) {
      /* 忽略 */
    }
  }

  /** 设置里的"画面"页签：把各项参数折算成各子系统的密度 */
  gfxDetail() {
    const g = this.save.options.gfx;
    return { monster: g.detail, grass: g.grass, cards: g.detail, litter: g.detail };
  }

  applyQuality() {
    const g = this.save.options.gfx;
    // 渲染倍率：相对屏幕原生像素。手机上按 3 倍原生像素渲染是发热和掉帧的主因，所以封顶
    let pr = (window.devicePixelRatio || 1) * g.scale;
    if (this.mobile) pr = Math.min(pr, 2);
    pr = clamp(pr, 0.4, 3);
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
    this.world.sky.setShadowQuality(g.shadow);
    this.world.setGroundQuality(['low', 'medium', 'high'][g.ground] || 'medium');
    this.world.setDetailQuality(this.gfxDetail());
    // 装备特效跟着画质走：手机档/低档完全关掉，中档减半，高档 / 自定义全开
    const q = this.save.options.quality;
    if (this.hunter) this.hunter.rig.setFxLevel(q === 'low' || q === 'mobile' ? 0 : q === 'medium' ? 1 : 2);
    // HUD 贴图皮肤：低档不注入贴图，退回纯 CSS 渐变皮肤
    setUiArt(uiArtForQuality(q));
    this.bloom.enabled = g.bloom > 0;
    if (g.bloom > 0) this.bloom.strength = g.bloomStrength;
    this.ao.enabled = g.ao > 0;
    this.ao.setScale(g.ao > 0 ? g.aoScale : 1);
    // 后期：景深 / 运动模糊 / 调色
    this.focus.enabled = g.dof > 0;
    this.focus.setTaps(g.scale > 0.85 ? 12 : 6);
    this.focus.setUserScale(g.dofStrength);
    this.motion.enabled = g.motion > 0;
    this.grade.enabled = g.grade > 0;
    this.grade.setParams({ vignette: g.vignette, aberration: g.aberration, contrast: g.contrast, saturation: g.saturation });
    this.resize();
  }

  resize() {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // 模糊半径是纹理像素，HiDPI 下要按像素比放大，视觉模糊才和低分辨率时一致
    this.focus.uniforms.maxBlur.value = 5 * this.renderer.getPixelRatio();
    this.world.sky.refresh();
    this.fx.setViewport(h, this.camera.fov);
  }

  // ---------------------------------------------------------------- 菜单流程
  toTitle() {
    this.state = 'title';
    this._menuBack = () => this.toTitle();
    this.cam.locked = null;
    this._closePreviewNow();
    this.hud.endHunt();
    this.audio.setMusic('menu');
    this.hud.showMainMenu({
      hasSave: !!this.save.hunt || this.save.stats.hunts > 0,
      stats: this.save.stats,
      money: this.save.money,
      onStart: () => this.toBoard(),
      onVault: () => this.openVault(() => this.toTitle()),
      onSmithy: () => this.openSmithy(() => this.toTitle()),
      onRecords: () => this.openSettings(() => this.toTitle(), 'save'),
      onSettings: () => this.openSettings(() => this.toTitle()),
      onHelp: () => this.hud.showHelp({ onClose: () => this.toTitle() }),
    });
  }

  toBoard() {
    this.state = 'board';
    this._menuBack = () => this.toBoard();
    this.paused = false;
    this.cam.locked = null;
    this._closePreviewNow();
    this.input.exitLock();
    this.hud.endHunt();
    this.clearMonsters();
    this.combat.clear();
    this.audio.setMusic('menu');
    this.hud.showBoard({
      quests: QUESTS,
      save: this.save,
      onAccept: (id) => this.startQuest(id),
      resumeHunt: this.save.hunt ? { q: this.save.hunt.q, t: this.save.hunt.t } : null,
      onResume: () => this.resumeHunt(),
      onSmithy: () => this.openSmithy(() => this.toBoard()),
      onVault: () => this.openVault(() => this.toBoard()),
      onHelp: () => this.hud.showHelp({ onClose: () => this.toBoard() }),
      onReset: () => {
        if (!confirm('确定清空存档？所有装备和进度都会回到初始状态。')) return;
        this.save = defaultSave();
        gfxFromSave(this.save.options);
        this.saveNow();
        this.applyOptions();
        this.applyQuality();
        this.toBoard();
      },
    });
  }

  /** 设置面板（画面 / 声音 / 操作 / 触屏 / 存档）；initialTab 可以直接落到某个页签 */
  openSettings(onClose, initialTab) {
    const o = this.save.options;
    // 设置面板自己就有"返回"，这期间把右上角的设置键藏起来，免得盖住面板
    this._settingsOpen = true;
    const done = () => {
      this._settingsOpen = false;
      if (onClose) onClose();
    };
    this.hud.showSettings({
      options: o,
      gfx: o.gfx,
      preset: o.quality,
      initialTab,
      onPreset: (name) => {
        o.qualityPinned = true; // 用户自己选过画质，之后不再被"手机档"自动覆盖
        if (name === 'custom') {
          o.quality = 'custom';
        } else {
          o.quality = name;
          Object.assign(o.gfx, GFX_PRESETS[name]);
        }
        this.applyQuality();
        this.saveNow();
      },
      onChange: (k, v) => {
        if (k.startsWith('gfx.')) {
          o.qualityPinned = true;
          o.gfx[k.slice(4)] = v;
          o.quality = 'custom'; // 改了具体参数就是自定义档
          this.applyQuality();
        } else if (k === 'remoteCfgUrl') {
          // 远程配置地址：存下来并立刻拉一次（热更新）
          o.remoteCfgUrl = String(v || '').trim();
          setUrl(o.remoteCfgUrl);
          this.refreshRemote();
          this.hud.notify(o.remoteCfgUrl ? '已保存配置地址，正在拉取…' : '已清除远程配置地址');
        } else {
          o[k] = v;
          this.applyOptions();
        }
        this.saveNow();
      },
      // ---- 触屏按键布局 ----
      touchLayout: this.touch.getLayout(),
      canEditLayout: true,
      onLayoutChange: (id, field, v) => {
        const L = this.touch.getLayout();
        if (L[id]) L[id][field] = v;
        this.touch.setLayout(L, LAYOUT_VERSION);
        o.touchLayout = L;
        o.touchLayoutV = LAYOUT_VERSION;
        this.saveNow();
      },
      onEditLayout: () => {
        // 关掉设置面板，进编辑模式直接拖按键；拖完点"完成"会自动存档
        this._showPauseAfterEdit = this.state === 'hunt' && this.paused;
        this._settingsOpen = false; // 设置面板已经关了，右上角的设置键要重新显示
        this.hud.closeMenu();
        this.touch.setEdit(true);
      },
      onResetLayout: () => {
        this.touch.setLayout(null);
        o.touchLayout = null;
        o.touchLayoutV = LAYOUT_VERSION;
        this.saveNow();
      },
      // ---- 存档 ----
      onExportSave: () => this.exportSave(),
      onImportSave: (file) => this.importSave(file),
      onResetSave: () => {
        if (!confirm('确定清空存档？所有装备和进度都会回到初始状态。')) return;
        this.save = defaultSave();
        gfxFromSave(this.save.options);
        this.saveNow();
        this.reloadingSave = true;
        location.reload();
      },
      // ---- 系统（原来在触屏层上的帮助/静音/全屏/操作提示，现在都收进设置）----
      onSysHelp: () => this.hud.showHelp({ onClose: () => this.openSettings(onClose) }),
      onSysMute: () => {
        this.muted = !this.muted;
        this.applyOptions();
      },
      onSysFull: () => this.toggleFullscreen(),
      onSysInfo: () => {
        this.showInfo = !this.showInfo;
      },
      onRemoteRefresh: () => {
        this.refreshRemote();
        this.hud.notify('正在重新拉取远程配置…');
      },
      // ---- TapTap 账号 / 云存档 / 成就 / 排行榜 ----
      tapInfo: () => this.tapInfo(),
      onTapLogin: () => this.tapLogin(),
      onTapUpload: () => this.tapUpload(),
      onTapDownload: () => this.tapDownload(),
      onTapRanking: () => this.tapRanking(),
      onClose: done,
    });
  }

  /** 导出存档为 JSON 文件 */
  exportSave() {
    this.saveHuntState();
    try {
      const blob = new Blob([JSON.stringify(this.save, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'mh-wildlands-save.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      this.hud.notify('存档已导出', 'good');
    } catch (e) {
      this.hud.notify('导出失败：' + e, 'bad');
    }
  }

  /** 导入存档：覆盖当前存档并重新载入 */
  importSave(file) {
    if (this.noSave) return this.hud.notify('测试模式不覆盖存档');
    const rd = new FileReader();
    rd.onload = () => {
      let s;
      try {
        s = JSON.parse(String(rd.result || ''));
      } catch (e) {
        this.hud.notify('导入失败：不是有效的存档文件', 'bad');
        return;
      }
      if (!s || typeof s !== 'object' || !s.tier || !s.weapon) {
        this.hud.notify('导入失败：存档内容不完整', 'bad');
        return;
      }
      const d = defaultSave();
      const merged = normalizeOwned({
        ...d, ...s,
        tier: { ...d.tier, ...s.tier },
        items: { ...d.items, ...s.items },
        options: { ...d.options, ...s.options },
        stats: { ...d.stats, ...s.stats },
      });
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(merged));
      } catch (e) {
        this.hud.notify('导入失败：浏览器不允许写入存档', 'bad');
        return;
      }
      this.reloadingSave = true;
      location.reload();
    };
    rd.onerror = () => this.hud.notify('导入失败：读不了这个文件', 'bad');
    rd.readAsText(file);
  }

  /** 装备面板：mode='forge' 铁匠铺（锻造 + 换装），mode='vault' 装备仓库（只看已拥有的） */
  openSmithy(onClose, mode = 'forge') {
    const s = this.save;
    // 3D 预览：独立的小渲染器，显示当前装备（放在面板右侧，不随面板重绘）
    this._closePreviewNow();
    // 手机上从这个界面点右上角"设置"，关掉设置后要回到这里
    this._menuBack = () => this.openSmithy(onClose, mode);
    const host = document.createElement('div');
    host.className = 'gear-preview';
    document.getElementById('ui').appendChild(host);
    this.preview = new GearPreview(host, this.mobile ? { width: 300, height: 330 } : {});
    this.preview.setGear(s.weapon, s.tier[s.weapon], s.armor);
    // 预览某一件（哪怕还没锻造、买不起）：只改右侧 3D，不动存档
    const refresh = (pv) => {
      if (!this.preview) return;
      const wtype = pv && pv.tab !== 'armor' ? pv.tab : s.weapon;
      const wtier = pv && pv.tab !== 'armor' ? pv.idx : s.tier[s.weapon];
      const atier = pv && pv.tab === 'armor' ? pv.idx : s.armor;
      this.preview.setGear(wtype, wtier, atier, pv);
    };
    const closePreview = () => {
      if (this.preview) {
        this.preview.dispose();
        this.preview = null;
      }
      if (host.parentNode) host.parentNode.removeChild(host);
    };
    const equip = (tab, i) => {
      if (tab === 'armor') s.armor = i;
      else {
        s.tier[tab] = i;
        s.weapon = tab;
      }
    };
    this.hud.showSmithy({
      save: s,
      mode,
      onBuy: (tab, i) => {
        const w = tab === 'armor' ? ARMOR_TIERS[i] : WEAPON_TIERS[tab][i];
        if (isOwned(s, tab, i)) return;
        if (s.money < w.cost || !Object.keys(w.mats).every((k) => (s.mats[k] || 0) >= w.mats[k])) return;
        s.money -= w.cost;
        for (const k in w.mats) s.mats[k] -= w.mats[k];
        // 锻造出来的装备进仓库，并顺手穿上
        if (!s.owned[tab].includes(i)) s.owned[tab].push(i);
        s.owned[tab].sort((a, b) => a - b);
        equip(tab, i);
        this.applyGear();
        refresh();
        this.saveNow();
        this.audio.play('forge', { vol: 0.9 });
      },
      onEquip: (tab, i) => {
        if (!isOwned(s, tab, i)) return;
        equip(tab, i);
        this.applyGear();
        refresh();
        this.saveNow();
        this.audio.play('ui_ok', { vol: 0.7 });
      },
      onClose: () => {
        closePreview();
        onClose();
      },
      onPreview: (pv) => refresh(pv),
    });
  }

  /** 装备仓库：把锻造出来的和一开始就有的装备都列出来，随时换 */
  openVault(onClose) {
    this.openSmithy(onClose, 'vault');
  }

  applyGear() {
    const { weapon, tier, armor } = this.save;
    const idx = tier[weapon];
    const names = gearModels(weapon, idx, armor);
    const hunter = this.hunter;
    hunter.setWeapon(weapon, idx, armor);
    // 玩家可以在预览解码完之前直接装备。只替换外观，不能重置锋利度或覆盖后来选择的装备。
    if (names.some(name => !MODELS[name])) loadModelAssets(names).then(() => {
      if (hunter.weaponType !== weapon || hunter.tierIdx !== idx || hunter.armorIdx !== armor) return;
      hunter.rig.setWeapon(weapon, hunter.tier.id, true);
      hunter.rig.setArmorTier(armor);
      hunter._refreshTrail();
    });
  }

  openPause() {
    if (this.state !== 'hunt' || this.paused) return;
    this.paused = true;
    this.saveHuntState();
    this.input.exitLock();
    const show = () =>
      this.hud.showPause({        options: this.save.options,
        inHunt: true,
        preset: this.save.options.quality,
        onQuality: (name) => {
          // 暂停菜单里的画质快捷档：和设置里的预设是同一套
          const o = this.save.options;
          o.qualityPinned = true;
          o.quality = name;
          Object.assign(o.gfx, GFX_PRESETS[name]);
          this.applyQuality();
          this.saveNow();
        },
        onResume: () => this.closePause(),
        onAbandon: () => {
          this.hud.closeMenu();
          this.paused = false;
          this.fail('放弃任务');
        },
        onHelp: () => this.hud.showHelp({ onClose: show }),
        onSettings: () => this.openSettings(show),
      });
    this._showPause = show; // 布局编辑完要回到暂停菜单时用
    show();
  }

  closePause() {
    this.hud.closeMenu();
    this.paused = false;
    if (!this.bot) this.input.requestLock();
  }

  // ---------------------------------------------------------------- 任务
  startQuest(id, checkpoint = null) {
    const q = QUESTS.find((x) => x.id === id) || QUESTS[0];
    this.quest = q;
    this._closePreviewNow(); // 铁匠铺的 3D 预览不是菜单的一部分，得单独收
    this.hud.closeMenu();
    this.clearMonsters();
    this.combat.clear();
    const arena = this.world.arenas.find((a) => a.id === q.arena) || this.world.arenas[0];
    let k = 0;
    for (const t of q.targets) {
      for (let i = 0; i < t.count; i++) {
        const m = new Monster(this.scene, this.world, this.fx, this.audio, t.species, arena);
        m.lowFx = this.mobile; // 手机上降低火焰等特效密度，防止打火龙时掉帧卡死
        if (k > 0) {
          m.pos.x += 14;
          m.pos.z += 12;
        }
        m.onEvent = (type, data) => this.onMonsterEvent(m, type, data);
        this.monsters.push(m);
        k++;
      }
    }
    this.combat.setMonsters(this.monsters);
    this.applyGear();
    const h = this.hunter;
    h.items = ITEM_ORDER.map((id2) => ({ id: id2, count: id2 === 'whetstone' ? Infinity : this.save.items[id2] ?? ITEMS[id2].count }));
    h.itemIdx = 0;
    h.respawn(this.world.spawn.pos, this.world.spawn.yaw);
    this.cam.locked = null;
    this.cam.snap(h);
    this.world.setTime(params.get('time') || QUEST_TIME[q.id] || 'day');
    this.questTime = q.time;
    this.huntTime = 0;
    this.faints = 0;
    this.respawnT = 0;
    this.huntMats = {};
    this.phase = 'active';
    this.state = 'hunt';
    this.paused = false;
    const gathered = Array.isArray(checkpoint?.gathered) ? checkpoint.gathered : [];
    for (const patch of this.world.berries) patch.mesh.visible = !gathered.includes(patch.id);
    if (checkpoint) restoreSnapshot(this, checkpoint, MAX_FAINTS);
    this.saveHuntState();
    this.hud.startHunt();
    if (this.phase === 'clear') this.hud.banner('任务完成', '趁现在剥取素材');
    else if (this.phase === 'fail') this.hud.banner('任务失败', this.failReason, true);
    else this.hud.banner(q.name, q.type === 'capture' ? '捕获目标' : '讨伐目标');
    this.audio.setMusic(this.phase === 'clear' ? 'victory' : this.phase === 'fail' ? 'defeat' : 'explore');
    if (!this.bot) this.input.requestLock();
  }

  clearMonsters() {
    for (const m of this.monsters) m.dispose();
    this.monsters.length = 0;
    this.combat.setMonsters([]);
  }

  addMat(id, n = 1) {
    if (!id) return;
    this.huntMats[id] = (this.huntMats[id] || 0) + n;
  }

  onHunterEvent(type, data) {
    this.combat.onHunterEvent(type, data);
    const hud = this.hud;
    switch (type) {
      case 'noitem':
        hud.notify('没有该道具了', 'bad');
        break;
      case 'fullhp':
        hud.notify('体力已满');
        break;
      case 'sharpfull':
        hud.notify('锋利度已满');
        break;
      case 'sharpened':
        this.save.stats.sharpened = true;
        hud.notify('锋利度恢复', 'good');
        break;
      case 'nogauge':
        hud.notify('气刃槽不足');
        break;
      case 'bounce':
        hud.notify('弹刀！');
        this.input.vibrate(60);
        break;
      case 'hurt':
        this.input.vibrate(80); // 受击震动
        break;
      case 'faint':
        this.onFaint();
        break;
      case 'carve':
        this.doCarve(data);
        break;
      default:
    }
  }

  doCarve(target) {
    const mon = target.tail ? this.monsters.find((m) => m.tailPiece === target) : target;
    if (!mon) return;
    const mat = mon.carve(target);
    if (!mat) {
      this.hud.notify('已经剥取完了');
      return;
    }
    this.addMat(mat, 1);
    this.hud.notify(`剥取获得：${MATERIALS[mat].name}`, 'good');
  }

  onMonsterEvent(m, type, data) {
    this.combat.onMonsterEvent(m, type, data);
    const hud = this.hud;
    switch (type) {
      case 'notice':
        hud.notify(`${m.name} 发现了你`, 'bad');
        break;
      case 'enrage':
        hud.notify(`${m.name} 愤怒了！`, 'bad');
        break;
      case 'break':
        this.addMat(m.cfg.mats.fang, 2);
        if (m.cfg.mats.plate && Math.random() < 0.35) this.addMat(m.cfg.mats.plate, 1);
        if (data.part !== 'head') this.addMat(m.cfg.mats.scale, 2);
        hud.notify(`部位破坏：${data.name}`, 'good');
        break;
      case 'sever':
        hud.notify('断尾成功！可剥取尾巴', 'good');
        break;
      case 'topple':
        hud.notify('怪物倒地了！', 'good');
        break;
      case 'flee':
        hud.notify(`${m.name} 逃往北方巢穴`, 'bad');
        break;
      case 'sleep':
        hud.notify(`${m.name} 睡着了`, 'good');
        break;
      case 'trapped':
        hud.notify('陷阱生效！快投掷麻醉玉', 'good');
        break;
      case 'trapFail':
        hud.notify('它还有力气，挣脱了陷阱 —— 先把它打弱', 'bad');
        break;
      case 'tranq':
        hud.notify(data > 0 ? `麻醉玉 ${data} / 2` : '它只是顿了一下');
        break;
      case 'tranqFail':
        hud.notify('它还有意识，麻醉玉没起作用', 'bad');
        break;
      case 'capture':
        hud.notify(`捕获成功：${m.name}`, 'good');
        break;
      case 'die':
        hud.notify(`讨伐成功：${m.name}`, 'good');
        break;
      default:
    }
    if (type === 'die' || type === 'capture') {
      this.checkObjectives();
      this.saveHuntState();
    }
  }

  checkObjectives() {
    if (this.phase !== 'active') return;
    const q = this.quest;
    let done = true;
    for (const t of q.targets) {
      const list = this.monsters.filter((m) => m.id === t.species);
      const ok = list.filter((m) => (t.capture ? m.state === 'captured' : !m.alive)).length;
      if (ok < t.count) done = false;
    }
    if (done) {
      this.phase = 'clear';
      this.phaseT = 14;
      this.hud.banner('任务完成', '趁现在剥取素材');
      this.audio.setMusic('victory');
      this.audio.play('quest_clear', { vol: 1 });
      return;
    }
    if (q.type === 'capture' && this.monsters.every((m) => m.state === 'dead')) this.fail('目标被讨伐，捕获失败');
  }

  onFaint() {
    if (this.phase !== 'active') return;
    this.faints++;
    this.respawnT = 3.4;
    if (this.faints >= MAX_FAINTS) this.fail('力尽三次');
    else {
      this.hud.banner('力尽', `剩余机会 ${MAX_FAINTS - this.faints} 次`, true, 2.4);
      this.saveHuntState();
    }
  }

  fail(reason) {
    if (this.phase !== 'active') return;
    this.phase = 'fail';
    this.phaseT = 3.2;
    this.failReason = reason;
    this.saveHuntState();
    this.hud.banner('任务失败', reason, true, 3);
    this.audio.setMusic('defeat');
    this.audio.play('quest_fail', { vol: 1 });
  }

  /** 结算后判定成就：本地记录 + 有 TapTap 接口时上报 */
  checkAchievements(success) {
    const s = this.save;
    const extra = {
      flawless: success && this.faints === 0,
      fastTime: success && this.huntTime < 600,
      sharpened: !!(s.stats && s.stats.sharpened),
      weaponsUsed: Object.keys(s.usedWeapons || {}),
    };
    const hits = evaluateAchievements(s, extra);
    for (const id of hits) {
      const def = ACHIEVEMENT_DEFS.find((a) => a.id === id);
      this.hud.notify(`成就达成：${def ? def.name : id}`, 'good');
      if (!this.noSave) unlockAchievement(id);
    }
    return hits;
  }

  finishQuest(success) {
    if (this.state !== 'hunt') return;
    const q = this.quest;
    const s = this.save;
    this.input.exitLock();
    if (success) {
      for (const k in q.rewards) this.huntMats[k] = (this.huntMats[k] || 0) + q.rewards[k];
      s.money += q.money;
      for (const k in this.huntMats) s.mats[k] = (s.mats[k] || 0) + this.huntMats[k];
      s.cleared[q.id] = true;
      s.stats.hunts++;
      const captures = this.monsters.filter(m => m.state === 'captured').length;
      if (captures) s.stats.captures = (s.stats.captures || 0) + captures;
    }
    s.stats.time += Math.round(this.huntTime);
    s.stats.faints += this.faints;
    for (const it of this.hunter.items) if (it.count !== Infinity) s.items[it.id] = it.count;
    this.save.hunt = null; // 狩猎结束，断点作废
    // 成就判定（本地）+ 有 TapTap 接口时上报
    this.checkAchievements(success);
    this.saveNow();
    // 云存档 + 排行榜：把最新进度备份 / 提交积分到 TapTap（失败也不影响结算）
    if (!this.noSave) {
      syncSave(this.save);
      if (success) submitHunterScore(this.save);
    }
    this.state = 'result';
    this.hud.endHunt();
    this.audio.setMusic('menu');
    this.hud.showResult({
      success,
      quest: q,
      money: q.money,
      mats: this.huntMats,
      time: this.huntTime,
      faints: this.faints,
      reason: success ? '' : this.failReason,
      onNext: () => this.toBoard(),
    });
  }

  // ---------------------------------------------------------------- 互动
  findInteract() {
    const h = this.hunter.pos;
    for (const it of this.world.interactables) {
      if (Math.hypot(h.x - it.pos.x, h.z - it.pos.z) < it.r) return { type: it.type, label: it.label };
    }
    for (const m of this.monsters) {
      if (m.state === 'dead' && m.carves > 0 && Math.hypot(h.x - m.pos.x, h.z - m.pos.z) < m.radius + 3.0) return { type: 'carve', label: `剥取 ${m.name}`, target: m };
      const tp = m.tailPiece;
      if (tp && tp.carves > 0 && Math.hypot(h.x - tp.pos.x, h.z - tp.pos.z) < tp.r + 1.4) return { type: 'carve', label: '剥取尾巴', target: tp };
    }
    // 战斗中触屏的攻击键不能被采集提示抢走。
    if (this.phase === 'active' && !this.nearestMonster(14)) {
      for (const patch of this.world.berries) {
        if (patch.mesh.visible && Math.hypot(h.x - patch.pos.x, h.z - patch.pos.z) < 2.5) return patch;
      }
    }
    return null;
  }

  doInteract(it) {
    const h = this.hunter;
    if (it.type === 'carve') {
      h.startCarve(it.target);
    } else if (it.type === 'berry' && it.mesh.visible) {
      const slot = h.items.find(s => s.id === 'ration');
      if (slot.count >= ITEMS.ration.count + 1) return this.hud.notify('携行食料已满');
      it.mesh.visible = false;
      slot.count++;
      this.fx.ring(it.pos, 0.2, 1.2, 0.45, 0xffbf60, 0.7);
      this.hud.notify('采摘浆果 · 携行食料 +1', 'good');
      this.audio.play('ui_ok', { vol: 0.6 });
      this.saveHuntState();
    } else if (it.type === 'supply') {
      for (const s of h.items) if (s.count !== Infinity) s.count = Math.max(s.count, ITEMS[s.id].count);
      this.hud.notify('补给完成', 'good');
      this.audio.play('ui_ok', { vol: 0.7 });
    } else if (it.type === 'smithy') {
      this.paused = true;
      this.input.exitLock();
      this.openSmithy(() => this.closePause());
    } else if (it.type === 'tent') {
      this.fail('返回据点');
    }
  }

  toggleLock() {
    if (this.cam.locked) {
      this.cam.locked = null;
      return;
    }
    const h = this.hunter;
    let best = null;
    let bd = 55;
    for (const m of this.monsters) {
      if (!m.targetable) continue;
      const d = m.pos.distanceTo(h.pos);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    this.cam.locked = best;
    if (best) this.audio.play('ui_ok', { vol: 0.4, pitch: 1.4 });
  }

  nearestMonster(maxD = 14) {
    let best = null;
    let bd = maxD;
    for (const m of this.monsters) {
      if (!m.targetable) continue;
      const d = m.pos.distanceTo(this.hunter.pos);
      if (d < bd) {
        bd = d;
        best = m;
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- 帧循环
  frame(t) {
    requestAnimationFrame((tt) => this.frame(tt));
    const raw = (t - this.last) / 1000;
    const dt = Math.min(0.05, Math.max(0.001, raw));
    this.last = t;
    // 帧时间（用未截断的真实间隔），设置里的"显示性能"用
    if (raw > 0 && raw < 1) this.frameMs = this.frameMs ? this.frameMs * 0.88 + raw * 1000 * 0.12 : raw * 1000;
    this._perfGuard(raw);
    const input = this.input;
    input.update(dt);
    // 菜单打开时把摇杆和动作键藏起来，免得盖住面板、误触按键；
    // 但右上角的"设置"键要留着 —— 任务板 / 铁匠铺里也得能直接进设置（设置面板自己开着时除外）
    if (this.touch.enabled) {
      // 设置面板是唯一带页签的菜单：直接看 DOM 判断，避免任何路径漏掉标记
      const settingsOpen = !!document.querySelector('.menu [data-tab=gfx]');
      this.touch.root.classList.toggle('menu-open', this.hud.menuOpen);
      this.touch.root.classList.toggle('no-key', this.hud.menuOpen && settingsOpen);
    }
    if (input.pressed('mute')) {
      this.muted = !this.muted;
      this.applyOptions();
    }
    if (input.pressed('toggleInfo')) this.showInfo = !this.showInfo;

    if (this.state === 'hunt') {
      if (input.pressed('pause') && !this.hud.menuOpen) this.openPause();
    }
    // 调试：?fast=N 每个渲染帧内推进 N 次逻辑（无头测试时帧率很低）
    for (let i = 0; i < this.speed; i++) {
      if (this.state === 'hunt') {
        if (!this.paused) this.updateHunt(dt);
      } else {
        this.updateMenuScene(dt);
      }
    }
    this.fx.update(this.paused ? 0 : dt);
    this.updatePost(dt);
    this.render();
    this.perfFrames = (this.perfFrames || 0) + 1;
    this.updatePerf(dt);
  }

  /** 左上角性能读数：帧率、帧时间、三角形数、draw call */
  updatePerf(dt) {
    const on = !!this.save.options.gfx.showPerf;
    if (!on) {
      if (this.perfOn) {
        this.hud.setPerf('');
        this.perfOn = false;
      }
      return;
    }
    this.perfOn = true;
    this.perfT = (this.perfT || 0) + dt;
    if (this.perfT < 0.25) return;
    const frames = Math.max(1, this.perfFrames || 1);
    this.perfT = 0;
    this.perfFrames = 0;
    const ms = this.frameMs || 0;
    const info = this.renderer.info.render;
    const tris = Math.round(info.triangles / frames);
    const calls = Math.round(info.calls / frames);
    this.hud.setPerf(`${ms > 0 ? (1000 / ms).toFixed(0) : '--'} FPS · ${ms.toFixed(1)} ms<br>${tris.toLocaleString()} 三角形 · ${calls} draw calls`);
  }

  /** 景深焦点与相机运动模糊的强度 */
  updatePost(dt) {
    const hunting = this.state === 'hunt';
    const t = hunting ? this.cam.locked : null;
    const locked = t && t.targetable;
    const target = locked ? t.aimPoint : this.hunter.pos;
    const dist = this.camera.position.distanceTo(target);
    if (locked) {
      // 对着怪物对焦：清晰范围随距离放宽
      this.focus.setFocus(dist, 4 + dist * 0.28, 1);
    } else {
      // 没锁定就不做景深（路线图阶段 6：景深是"锁定时对怪物对焦"）
      this.focus.setFocus(dist, 8, 0);
    }
    // 相机转动速度 → 径向运动模糊（菜单镜头是自己转的，不算）
    const c = this.cam;
    const d = Math.abs(angleDiff(this.lastYaw, c.yaw)) + Math.abs(c.pitch - this.lastPitch);
    this.lastYaw = c.yaw;
    this.lastPitch = c.pitch;
    const spd = d / Math.max(dt, 0.001);
    this.motionAmount = damp(this.motionAmount, hunting ? clamp(spd * 0.2, 0, 1) : 0, 9, dt);
    this.motion.setAmount(this.motionAmount);
  }

  updateMenuScene(dt) {
    this.menuYaw += dt * 0.06;
    const c = this.world.campPos;
    const fy = this.world.heightAt(c.x, c.z);
    // 镜头限制在营地内，缓慢横移，避免环绕时穿进树冠。
    this.camera.position.set(c.x + Math.sin(this.menuYaw) * 5, fy + 3.35, c.z + 4.7);
    this.camera.lookAt(c.x, fy + 1.8, c.z - 10);
    this.world.update(dt, this.camera.position, this.camera.position, this.fx);
    this.hunter.updateCampPose(dt, this.world.spawn);
    this.audio.update(dt, { inMenu: true, night: this.world.sky.preset.night });
  }

  updateHunt(dt) {
    const h = this.hunter;
    const input = this.input;
    if (this.bot) this.bot.update(dt);
    if (this.god) h.invuln = 1;
    // 狩猎中定期自动存档：手机上一旦卡死/闪退，重进还能接着打
    // 用真实时间计时（游戏 dt 会被截断，低帧率下会算慢）
    const nowMs = performance.now();
    if (!this._lastAuto || nowMs - this._lastAuto > TUNE.autosaveMs) {
      this.saveHuntState();
    }
    if (input.pressed('lock')) this.toggleLock();
    if (this.cam.locked && !this.cam.locked.targetable) this.cam.locked = this.nearestMonster(60);
    h.target = this.cam.locked || this.nearestMonster(14);
    h.update(dt, this.cam.camYaw);
    for (const m of this.monsters) m.update(dt, h);
    this.combat.update(dt);
    this.cam.update(dt, h, input);
    this.world.update(dt, this.camera.position, h.pos, this.fx);

    // 计时与阶段
    if (this.phase === 'active') {
      this.questTime -= dt;
      this.huntTime += dt;
      if (this.questTime <= 0) this.fail('时间耗尽');
    } else {
      this.phaseT -= dt;
      if (this.phaseT <= 0) {
        this.finishQuest(this.phase === 'clear');
        return;
      }
    }
    if (this.respawnT > 0) {
      this.respawnT -= dt;
      if (this.respawnT <= 0 && this.phase === 'active') {
        h.respawn(this.world.spawn.pos, this.world.spawn.yaw);
        this.cam.locked = null;
        this.cam.snap(h);
        this.hud.notify('从营地重新出发');
      }
    }
    // 互动
    const it = h.state === 'move' ? this.findInteract() : null;
    this.hud.prompt(it ? `<kbd>${this.mobile ? '互动' : 'E'}</kbd>${it.label}` : null);
    if (it && input.pressed('interact')) this.doInteract(it);
    // 触屏层：攻击键在有可交互物时显示成"互动"；道具键上的名字和数量
    if (this.touch.enabled) {
      this.touch.setAttackAlt(!!it);
      this.touch.setItems(h.items);
    }

    // HUD
    const near = this.nearestMonster(60);
    const inBattle = this.monsters.some((m) => m.alive && (m.state === 'combat' || m.state === 'attack' || m.state === 'notice'));
    const bar = this.cam.locked || near;
    const status = bar ? { sleep: '睡眠', trapped: '陷阱', topple: '倒地', tranq: '昏睡' }[bar.state] || '' : '';
    const wt = WEAPON_TYPES[h.weaponType];
    const lockS = this.cam.locked ? this.hud.project(this.cam.locked.aimPoint) : null;
    this.hud.update(dt, {
      hp: h.hp,
      maxHp: h.maxHp,
      stamina: h.stamina,
      maxStamina: h.maxStamina,
      sharp: h.sharp,
      sharpMax: h.sharpMax,
      sharpBar: h.sharpBar,
      sharpLv: h.sharpLv,
      spirit: h.spirit,
      spiritLv: h.spiritLv,
      spiritT: h.spiritT,
      chargeLv: h.chargeLv,
      chargeStage: h.gsStage,
      demon: h.demon,
      weaponType: h.weaponType,
      weaponName: h.tier.name,
      items: h.items,
      itemIdx: h.itemIdx,
      time: this.questTime,
      faints: this.faints,
      maxFaints: MAX_FAINTS,
      objective: this.quest.targets.map((t) => `${SPECIES_NAME[t.species]}${t.capture ? '（捕获）' : ''}`).join(' + '),
      monster: bar
        ? {
            name: bar.name,
            title: bar.title,
            hp: bar.hp,
            maxHp: bar.maxHp,
            enraged: bar.enraged,
            status,
            show: inBattle || !!this.cam.locked,
            stamina: bar.stamina,
            maxStamina: bar.maxStamina,
            hunger: bar.hunger,
            tired: bar.state === 'tired',
            feeding: bar.state === 'feed' || bar.state === 'seek',
          }
        : null,
      lock: lockS ? { x: lockS.x, y: lockS.y, show: lockS.visible } : null,
      help: this.showInfo ? `<kbd>左键</kbd>攻击 <kbd>右键</kbd>特殊 <kbd>空格</kbd>翻滚 <kbd>Shift</kbd>冲刺<br><kbd>Q</kbd>锁定 <kbd>R</kbd>道具 <kbd>F</kbd>收刀 <kbd>E</kbd>互动 <kbd>Esc</kbd>暂停<br>${wt.help.join('<br>')}` : '',
      hint: h.state === 'faint' ? '' : '',
      hunterPos: h.pos,
      hunterYaw: h.yaw,
      monsters: this.monsters,
      world: this.world,
    });

    // 音频
    if (this.phase === 'active') this.audio.setMusic(inBattle ? 'battle' : 'explore');
    this.audio.update(dt, {
      inBattle,
      intensity: clamp(1 - (near ? near.pos.distanceTo(h.pos) : 99) / 30, 0, 1),
      enraged: this.monsters.some((m) => m.enraged),
      inMenu: false,
      paused: false,
      night: this.world.sky.preset.night,
      lowHp: h.hp / h.maxHp < 0.3,
      nearMonster: !!near && near.pos.distanceTo(h.pos) < 30,
    });
  }

  render() {
    if (this.state === 'hunt') this.world.updateContacts(this.hunter, this.monsters);
    else this.world.updateContacts(this.world.spawn, []);
    this.renderer.toneMappingExposure = this.world.sky.preset.exposure;
    this.world.sky.preRender();
    // 手动重置统计，这样一个帧里所有渲染通道的三角形/draw call 会累加起来
    this.renderer.info.reset();
    const post = this.ao.enabled || this.bloom.enabled || this.focus.enabled || this.motion.enabled || this.grade.enabled;
    if (post) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}

// 保留单文件离线运行。首屏只解码初始外观、当前装备和怪物角。
const save = params.has('nosave') ? defaultSave() : loadSave();
const startup = new Set(['horn', ...gearModels('gs', 0, 0), ...gearModels(save.weapon, save.tier[save.weapon], save.armor)]);
Promise.all([loadTexAssets(), loadModelAssets(startup)]).then(() => {
  window.__mh = new Game(save);
});
