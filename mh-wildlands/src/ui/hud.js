// HUD 与菜单：全部用 DOM 构建
import { SHARP, WEAPON_TYPES, WEAPON_TIERS, ARMOR_TIERS, ITEMS, MATERIALS, SPECIES_NAME, QUALITY_NAME, GEAR_FX_NAME, SPIRIT, isOwned, TUNE } from '../data/data.js';
import { GFX_SCHEMA } from '../core/gfx.js';
import { clamp } from '../core/utils.js';
import { TOUCH_ITEMS } from '../core/touch.js';
import { ITEM_ART } from '../core/uiAssets.js';
import { icon, itemIcon } from './icons.js';

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};
const fmtTime = (s) => {
  s = Math.max(0, Math.floor(s));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
const matChip = (id, have) => {
  const m = MATERIALS[id];
  const ok = have === undefined || have >= 1;
  return `<span class="mat r${m.rarity} ${have === undefined ? '' : ok ? 'ok' : 'no'}">${m.name}${have === undefined ? '' : ` ×${have}`}</span>`;
};

// 锋利度小条（铁匠铺 / 装备仓库里用）：从左到右 = 低档 → 高档，宽度按点数
const sharpMini = (bar) =>
  `<span class="sharp-mini">${bar.map((v, i) => (v > 0 ? `<i style="flex:${v};background:${SHARP[i].color}"></i>` : '')).join('')}</span>`;
const sharpTopName = (bar) => {
  for (let i = bar.length - 1; i >= 0; i--) if (bar[i] > 0) return SHARP[i].name;
  return SHARP[0].name;
};

// 这些参数改一次要重建阴影贴图 / 改渲染分辨率 / 改实例数，拖动过程中不生效，松手才应用
const HEAVY = new Set(['scale', 'shadow', 'ground', 'aoScale', 'grass', 'detail']);

export class HUD {
  constructor(root) {
    this.root = root;
    this.project = null;
    this.last = {};
    this.menu = null;
    this._build();
  }

  _build() {
    const r = this.root;
    this.hud = el('div', 'hud hidden');
    this.hud.innerHTML = `
      <svg class="svg-defs" width="0" height="0" aria-hidden="true">
        <defs>
          <clipPath id="mh-katana-clip" clipPathUnits="objectBoundingBox">
            <path d="M0 0.42 H0.11 V0.30 H0.145 L0.16 0.28 L0.96 0.40 L1.0 0.46 L0.96 0.52 L0.16 0.62 L0.145 0.68 H0.11 V0.56 H0 Z"/>
          </clipPath>
        </defs>
      </svg>
      <div class="vignette"></div>
      <div class="hud-tl">
        <div class="vitals leather rivets">
          <div class="gauge hp">${icon('heart')}<div class="bar hp"><b></b><i></i></div><span class="num"></span></div>
          <div class="gauge st">${icon('boot')}<div class="bar st"><i></i></div><span class="num"></span></div>
          <div class="gauge sharp">${icon('sword')}<div class="bar sharp"><div class="segs"></div><div class="used"></div><div class="cur"></div></div><span class="num"></span></div>
          <div class="gauge kgauge hidden">${icon('katana')}<div class="bar ksp"><i></i></div><div class="bar ksp kshape hidden"><i></i></div><span class="num"></span></div>
        </div>
        <div class="charge-lv"></div>
        <div class="wpn-name"></div>
      </div>
      <div class="monster-bar" style="opacity:0">
        <div class="nm"></div>
        <div class="bar"><b></b><i></i></div>
        <div class="mstat"><div class="bar mstam"><i></i></div><span class="mstat-t"></span></div>
      </div>
      <div class="hud-tr">
        <div class="timer-card parchment">${icon('clock')}<div class="timer">00:00</div></div>
        <div class="faints"></div>
        <div class="objective"></div>
        <div class="minimap"><canvas width="168" height="168"></canvas></div>
      </div>
      <div class="hud-bl"><button class="help-toggle" title="操作提示">?</button><div class="help-card leather rivets"></div></div>
      <div class="hud-br">
        <div class="item-name"></div>
        <div class="items"></div>
      </div>
      <div class="reticle"></div>
      <div class="notify"></div>
      <div class="prompt hidden"></div>
      <div class="banner"><h2></h2><p></p></div>
      <div class="hint"></div>`;
    r.appendChild(this.hud);
    const q = (s) => this.hud.querySelector(s);
    this.e = {
      hp: q('.bar.hp'),
      hpFill: q('.bar.hp > i'),
      hpLag: q('.bar.hp > b'),
      hpNum: q('.gauge.hp .num'),
      st: q('.bar.st'),
      stFill: q('.bar.st > i'),
      stNum: q('.gauge.st .num'),
      sharp: q('.bar.sharp'),
      sharpSegs: q('.bar.sharp > .segs'),
      sharpUsed: q('.bar.sharp > .used'),
      sharpCur: q('.bar.sharp > .cur'),
      sharpNum: q('.gauge.sharp .num'),
      kgauge: q('.gauge.kgauge'),
      ksp: q('.gauge.kgauge .bar.ksp'),
      kspFill: q('.gauge.kgauge .bar.ksp > i'),
      kshape: q('.gauge.kgauge .bar.kshape'),
      kshapeFill: q('.gauge.kgauge .bar.kshape > i'),
      kgaugeNum: q('.gauge.kgauge .num'),
      chargeLv: q('.charge-lv'),
      mstam: q('.monster-bar .mstam > i'),
      mstatT: q('.monster-bar .mstat-t'),
      wpn: q('.wpn-name'),
      mbar: q('.monster-bar'),
      mname: q('.monster-bar .nm'),
      mfill: q('.monster-bar .bar > i'),
      mlag: q('.monster-bar .bar > b'),
      timer: q('.timer'),
      faints: q('.faints'),
      objective: q('.objective'),
      map: q('.minimap canvas'),
      help: q('.help-card'),
      helpBtn: q('.help-toggle'),
      itemName: q('.item-name'),
      items: q('.items'),
      reticle: q('.reticle'),
      notify: q('.notify'),
      prompt: q('.prompt'),
      banner: q('.banner'),
      bannerH: q('.banner h2'),
      bannerP: q('.banner p'),
      vignette: q('.vignette'),
      hint: q('.hint'),
    };
    this.mapCtx = this.e.map.getContext('2d');
    this.itemEls = [];
    for (let i = 0; i < 6; i++) {
      const d = el('div', 'item', `<span class="k">${i + 1}</span><span class="ico"></span><span class="n"></span><span class="c"></span>`);
      this.e.items.appendChild(d);
      this.itemEls.push(d);
    }
    // 左下角"?"按钮：点开才显示操作提示，不再糊一整块字在画面上
    if (this.e.helpBtn) {
      this.e.helpBtn.onclick = () => {
        const box = this.e.helpBtn.parentElement;
        box.classList.toggle('open');
      };
    }
    this.dmgLayer = el('div');
    this.dmgLayer.style.cssText = 'position:absolute;inset:0;overflow:hidden';
    this.hud.appendChild(this.dmgLayer);
    this.fadeEl = el('div', 'fade');
    r.appendChild(this.fadeEl);
    this.perfEl = el('div', 'perf hidden');
    r.appendChild(this.perfEl);
    this.menuHost = el('div');
    r.appendChild(this.menuHost);
    this.loading = el('div', 'loading', '<h1>猎境</h1><p>WILDLANDS</p><p class="ld">正在生成世界…</p>');
    r.appendChild(this.loading);

    window.addEventListener('keydown', (e) => {
      if (!this.menu) return;
      const f = [...this.menu.querySelectorAll('button, [tabindex="0"]')].filter((x) => !x.disabled);
      if (!f.length) return;
      const i = f.indexOf(document.activeElement);
      const dir = { ArrowDown: 1, ArrowRight: 1, KeyS: 1, KeyD: 1, ArrowUp: -1, ArrowLeft: -1, KeyW: -1, KeyA: -1 }[e.code];
      if (e.code === 'Escape') {
        // Esc 关掉当前面板：有"返回"就返回，没有就回到继续
        const c = this.menu.querySelector('[data-a=close]') || this.menu.querySelector('[data-a=resume]');
        if (c) {
          e.preventDefault();
          c.click();
        }
        return;
      }
      if (dir) {
        e.preventDefault();
        const n = i < 0 ? 0 : (i + dir + f.length) % f.length;
        f[n].focus();
      } else if ((e.code === 'Enter' || e.code === 'Space') && i >= 0 && document.activeElement.tagName !== 'BUTTON') {
        e.preventDefault();
        document.activeElement.click();
      }
    });
  }

  setProjector(fn) {
    this.project = fn;
  }

  setLoading(text) {
    this.loading.querySelector('.ld').textContent = text;
  }

  hideLoading() {
    this.loading.remove();
  }

  setFade(a) {
    this.fadeEl.style.opacity = a;
  }

  /** 远程配置（热更新）状态显示 */
  setRemoteStatus(r) {
    const txt = !r.url
      ? '未配置远程地址（用包内默认值）'
      : r.error
        ? `拉取失败：${r.error}（继续用缓存/默认值）`
        : `已生效：${r.version}（来源：${r.source === 'network' ? '网络' : r.source === 'cache' ? '本地缓存' : '包内'}）`;
    this._remoteStatusText = txt;
    const el = this.root.querySelector('[data-a=remoteStatus]');
    if (el) el.textContent = txt;
  }

  /** 左上角性能读数（设置里的"显示性能"） */
  setPerf(text) {
    if (!this.perfEl) return;
    this.perfEl.innerHTML = text || '';
    this.perfEl.classList.toggle('hidden', !text);
  }

  // ------------------------------------------------------------ 菜单
  _open(cls, html) {
    this.closeMenu();
    const m = el('div', `menu ${cls || ''}`, html);
    this.menuHost.appendChild(m);
    this.menu = m;
    const first = m.querySelector('.btn.primary, .mm-item.primary, .quest:not(.locked), .btn');
    // preventScroll：否则手机上矮面板会被浏览器滚动到"让第一个按钮可见"，标题和页签就被顶出去了
    if (first) first.focus({ preventScroll: true });
    return m;
  }

  closeMenu() {
    if (this.menu) {
      this.menu.remove();
      this.menu = null;
    }
  }

  get menuOpen() {
    return !!this.menu;
  }

  /**
   * 主菜单：左侧标题牌 + 右侧菜单列，背景是实时 3D 营地场景（不盖面板，让场景透出来）。
   * 铁匠铺 / 装备仓库在这里也有入口，任务板里同样能进。
   */
  showMainMenu({ hasSave, stats, money, onStart, onVault, onSmithy, onRecords, onSettings, onHelp }) {
    const m = this._open(
      'mainmenu',
      `<div class="mm-brand">
        <div class="mm-logo"><h1>猎境<small>WILDLANDS</small></h1></div>
        <div class="mm-tag">追踪巨兽 · 收集素材 · 锻造装备</div>
        <div class="mm-stats">猎人：${stats.hunts} 次狩猎 · 累计 ${fmtTime(stats.time)} · 资金 <b>${money}</b> 金</div>
      </div>
      <div class="mm-nav">
        <button class="mm-item primary" data-a="start">${hasSave ? '继续狩猎' : '开始狩猎'}</button>
        <button class="mm-item" data-a="vault">装备仓库</button>
        <button class="mm-item" data-a="smithy">铁匠铺</button>
        <button class="mm-item" data-a="records">成就 / 排行榜</button>
        <button class="mm-item" data-a="settings">设置</button>
        <button class="mm-item" data-a="help">操作说明</button>
      </div>
      <div class="mm-foot">点击画面锁定鼠标 · 支持手柄</div>`
    );
    const bind = (a, fn) => {
      const b = m.querySelector(`[data-a=${a}]`);
      if (b && fn) b.onclick = fn;
    };
    bind('start', onStart);
    bind('vault', onVault);
    bind('smithy', onSmithy);
    bind('records', onRecords);
    bind('settings', onSettings);
    bind('help', onHelp);
  }

  showBoard({ quests, save, onAccept, onSmithy, onVault, onHelp, onReset, resumeHunt, onResume }) {
    const list = quests
      .map((q) => {
        const unlocked = q.rank === 1 || save.cleared[`q${q.rank - 1}`] || q.rank <= Object.keys(save.cleared).length + 1;
        const done = !!save.cleared[q.id];
        const tg = q.targets.map((t) => `${SPECIES_NAME[t.species]}${t.capture ? '（捕获）' : ''} ×${t.count}`).join('、');
        const rw = Object.keys(q.rewards)
          .map((k) => matChip(k))
          .join('');
        return `<div class="quest ${unlocked ? '' : 'locked'}" tabindex="0" data-q="${q.id}">
          <div class="rk">${q.rank}</div>
          <div class="grow">
            <div class="tt">${q.name}${q.type === 'capture' ? '<span class="tag cap">捕获</span>' : ''}</div>
            <div class="ds">${q.desc}</div>
            <div class="ds">目标：${tg} · 报酬 ${q.money} 金</div>
            <div class="mats">${rw}</div>
          </div>
          <div class="st ${done ? 'done' : ''}">${done ? '已达成' : unlocked ? '可承接' : '未解锁'}</div>
        </div>`;
      })
      .join('');
    const resumeInfo = resumeHunt && onResume ? resumeHunt : null;
    const m = this._open(
      '',
      `<div class="panel">
        <h2>任务板</h2>
        ${TUNE.notice ? `<div class="notice-bar">${TUNE.notice}</div>` : ''}
        <div class="row"><div class="grow sub" style="text-align:left">猎人：${save.stats.hunts} 次狩猎 · 累计 ${fmtTime(save.stats.time)} · 资金 <b class="money">${save.money} 金</b></div>
          <button class="btn small" data-a="vault">装备仓库</button>
          <button class="btn small" data-a="smithy">铁匠铺</button>
          <button class="btn small" data-a="help">操作说明</button>
          <button class="btn small" data-a="reset">重置存档</button></div>
        <h3>委托</h3>
        ${resumeInfo ? `<div class="quest resume" data-q="${resumeInfo.q}">
          <div class="rk">▶</div>
          <div class="grow">
            <div class="tt">继续上次狩猎</div>
            <div class="ds">上次打到一半（已用 ${fmtTime(resumeInfo.t)}），进度已自动保存</div>
          </div>
          <div class="st">继续</div>
        </div>` : ''}
        ${list}
      </div>`
    );
    m.querySelectorAll('.quest').forEach((d) => {
      if (d.classList.contains('locked')) return;
      d.onclick = () => (d.classList.contains('resume') ? onResume() : onAccept(d.dataset.q));
    });
    m.querySelector('[data-a=smithy]').onclick = onSmithy;
    if (onVault) m.querySelector('[data-a=vault]').onclick = onVault;
    m.querySelector('[data-a=help]').onclick = onHelp;
    m.querySelector('[data-a=reset]').onclick = onReset;
  }

  /**
   * 装备面板：mode='forge' 铁匠铺（锻造 + 换装），mode='vault' 装备仓库（只列已拥有的，随时换）
   * 两个视图共用同一套 3D 预览
   */
  showSmithy({ save, onBuy, onEquip, onClose, onPreview, mode = 'forge' }) {
    let view = mode === 'vault' ? 'vault' : 'forge';
    let tab = save.weapon;
    let pv = null; // 正在预览的 {tab, idx}，没锻造也能先看
    const owned = (t, i) => isOwned(save, t, i);
    const isCur = (t, i) => (t === 'armor' ? save.armor === i : save.weapon === t && save.tier[t] === i);
    const slotName = (t) => (t === 'armor' ? '防具' : WEAPON_TYPES[t].name);
    const slotCount = (t) => (save.owned && save.owned[t] ? save.owned[t].length : 1);
    const stars = (i) => '<span class="q">' + '★'.repeat(i + 1) + '</span>';
    const render = () => {
      const tiers = tab === 'armor' ? ARMOR_TIERS : WEAPON_TIERS[tab];
      const list = tiers.map((_, i) => i).filter((i) => view === 'forge' || owned(tab, i));
      const rows = list
        .map((i) => {
          const w = tiers[i];
          const cur = isCur(tab, i);
          const has = owned(tab, i);
          const mats = Object.keys(w.mats)
            .map((k) => matChip(k, save.mats[k] || 0))
            .join('');
          const can = has || (save.money >= w.cost && Object.keys(w.mats).every((k) => (save.mats[k] || 0) >= w.mats[k]));
          const pvOn = pv && pv.tab === tab && pv.idx === i;
          const fx = GEAR_FX_NAME[i + 1];
          return `<div class="gear ${cur ? 'cur' : ''}">
            <div class="grow"><div class="nm">${w.name}${cur ? '<span class="tag">装备中</span>' : ''}${stars(i)}<span class="tag qn">${QUALITY_NAME[i + 1]}</span>${fx ? `<span class="tag fx">${fx}</span>` : ''}</div>
              <div class="stat">${tab === 'armor' ? `防御 <b>${w.def}</b>` : `攻击 <b>${w.atk}</b> · 锋利度 ${sharpMini(w.bar)} <b>${sharpTopName(w.bar)}</b> · 耐久 <b>${w.bar.reduce((a, b) => a + b, 0)}</b>`}</div>
              ${!has && mats ? `<div class="mats">${mats}</div>` : ''}</div>
            <div class="stat">${view === 'vault' ? (has ? '已拥有' : '') : w.cost ? `${w.cost} 金` : '初始'}</div>
            <button class="btn small pv ${pvOn ? 'pv-on' : ''}" data-pv="${i}">预览</button>
            ${cur ? '<button class="btn small" disabled>装备中</button>' : `<button class="btn small ${has ? '' : 'primary'}" data-i="${i}" ${can ? '' : 'disabled'}>${has ? '装备' : '锻造'}</button>`}
          </div>`;
        })
        .join('');
      const m = this._open(
        'smithy',
        `<div class="panel">
          <h2>${view === 'vault' ? '装备仓库' : '铁匠铺'} <span class="money" style="float:right;font-size:16px">${save.money} 金</span></h2>
          <div class="tabs">
            <div class="tab ${view === 'vault' ? 'on' : ''}" tabindex="0" data-v="vault">装备仓库</div>
            <div class="tab ${view === 'forge' ? 'on' : ''}" tabindex="0" data-v="forge">铁匠铺</div>
          </div>
          <div class="tabs sub">
            ${['gs', 'ls', 'db']
              .map((t) => `<div class="tab ${tab === t ? 'on' : ''}" tabindex="0" data-t="${t}">${WEAPON_TYPES[t].name}<i>${slotCount(t)}</i></div>`)
              .join('')}
            <div class="tab ${tab === 'armor' ? 'on' : ''}" tabindex="0" data-t="armor">防具<i>${slotCount('armor')}</i></div>
          </div>
          <p class="sub" style="text-align:left">${
            view === 'vault'
              ? `仓库里一共 ${['gs', 'ls', 'db', 'armor'].reduce((a, t) => a + slotCount(t), 0)} 件装备，锻造出来的和一开始就有的都在这里，随时换。`
              : tab === 'armor'
                ? '防具可减轻受到的伤害。'
                : WEAPON_TYPES[tab].desc
          }</p>
          ${rows || `<div class="stat">${slotName(tab)}还没有可用的装备，去铁匠铺锻造一件吧。</div>`}
          ${view === 'forge' ? `<h3>持有素材</h3>
          <div class="mats">${Object.keys(MATERIALS)
            .filter((k) => save.mats[k] > 0)
            .map((k) => matChip(k, save.mats[k]))
            .join('') || '<span class="stat">暂无素材，去狩猎吧。</span>'}</div>` : ''}
          <div class="center mt"><button class="btn primary" data-a="close">返回</button></div>
        </div>`
      );
      m.querySelectorAll('[data-v]').forEach((d) => {
        d.onclick = () => {
          view = d.dataset.v;
          render();
        };
      });
      m.querySelectorAll('[data-t]').forEach((d) => {
        d.onclick = () => {
          tab = d.dataset.t;
          render();
        };
      });
      m.querySelectorAll('[data-i]').forEach((b) => {
        b.onclick = () => {
          const i = +b.dataset.i;
          if (owned(tab, i)) onEquip(tab, i);
          else onBuy(tab, i);
          pv = null; // 换了装备，预览回到实际穿戴的那套
          render();
        };
      });
      // 预览：没锻造、买不起也能先看外观
      m.querySelectorAll('[data-pv]').forEach((b) => {
        b.onclick = () => {
          const i = +b.dataset.pv;
          if (pv && pv.tab === tab && pv.idx === i) {
            pv = null; // 再点一次取消预览
            onPreview(null);
          } else {
            pv = { tab, idx: i };
            onPreview(pv);
          }
          render();
        };
      });
      m.querySelector('[data-a=close]').onclick = onClose;
    };
    render();
  }

  showResult({ success, quest, money, mats, time, faints, reason, onNext }) {
    const chips = Object.keys(mats)
      .map((k) => matChip(k, mats[k]))
      .join('');
    const m = this._open(
      '',
      `<div class="panel narrow center">
        <h2 class="result-title ${success ? '' : 'failed'}">${success ? '任务完成' : '任务失败'}</h2>
        <p><b>${quest.name}</b></p>
        ${reason ? `<p class="sub">${reason}</p>` : ''}
        <p class="sub">用时 ${fmtTime(time)} · 力尽 ${faints} 次</p>
        ${success ? `<h3>报酬</h3><p class="money">${money} 金</p>` : ''}
        ${success && chips ? `<h3>获得素材</h3><div class="mats" style="justify-content:center">${chips}</div>` : ''}
        <div class="mt"><button class="btn primary" data-a="next">返回任务板</button></div>
      </div>`
    );
    m.querySelector('[data-a=next]').onclick = onNext;
  }

  showPause({ options, onResume, onAbandon, onHelp, onSettings, inHunt, preset, onQuality }) {
    const q = preset || 'high';
    const m = this._open(
      '',
      `<div class="panel narrow">
        <h2>暂停</h2>
        <div class="center"><button class="btn primary" data-a="resume">继续</button></div>
        <h3>画质</h3>
        <div class="row">
          <button class="btn grow ${q === 'mobile' ? 'primary' : ''}" data-q="mobile">手机</button>
          <button class="btn grow ${q === 'low' ? 'primary' : ''}" data-q="low">低</button>
          <button class="btn grow ${q === 'medium' ? 'primary' : ''}" data-q="medium">中</button>
          <button class="btn grow ${q === 'high' ? 'primary' : ''}" data-q="high">高</button>
        </div>
        <h3>菜单</h3>
        <div class="row mt">
          <button class="btn grow" data-a="settings">设置</button>
          <button class="btn grow" data-a="help">操作说明</button>
          ${inHunt ? '<button class="btn grow" data-a="abandon">放弃任务</button>' : ''}
        </div>
      </div>`
    );
    m.querySelector('[data-a=resume]').onclick = onResume;
    m.querySelector('[data-a=help]').onclick = onHelp;
    m.querySelector('[data-a=settings]').onclick = onSettings;
    const ab = m.querySelector('[data-a=abandon]');
    if (ab) ab.onclick = onAbandon;
    if (onQuality) {
      m.querySelectorAll('[data-q]').forEach((b) => {
        b.onclick = () => {
          onQuality(b.dataset.q);
          m.querySelectorAll('[data-q]').forEach((x) => x.classList.toggle('primary', x === b));
        };
      });
    }
  }

  /** 设置面板：画面 / 声音 / 操作 / 触屏 / 存档 五个页签 */
  showSettings({
    options, gfx, preset, onChange, onPreset, onClose, backLabel = '返回', initialTab = 'gfx',
    touchLayout, canEditLayout, onLayoutChange, onEditLayout, onResetLayout,
    onExportSave, onImportSave, onResetSave,
    onSysHelp, onSysMute, onSysFull, onSysInfo, onRemoteRefresh, tapInfo, onTapLogin, onTapUpload, onTapDownload, onTapRanking,
  }) {
    let tab = initialTab;
    const row = (label, inner) => `<div class="opt wide"><label>${label}</label>${inner}</div>`;
    const pct = (v) => `${Math.round(v * 100)}%`;
    const fmtGfx = (k, v) => {
      const it = GFX_SCHEMA.find((x) => x.key === k);
      return it && it.fmt ? it.fmt(v) : String(v);
    };
    const gfxBody = () => {
      const rows = GFX_SCHEMA.map((it) => {
        const v = gfx[it.key];
        if (it.type === 'toggle') return row(it.label, `<input type="checkbox" ${v ? 'checked' : ''} data-g="${it.key}">`);
        if (it.type === 'select') {
          return row(
            it.label,
            `<select data-g="${it.key}">${it.options.map((o) => `<option value="${o.v}" ${+v === +o.v ? 'selected' : ''}>${o.label}</option>`).join('')}</select>`
          );
        }
        return row(
          it.label,
          `<input type="range" min="${it.min}" max="${it.max}" step="${it.step}" value="${v}" data-g="${it.key}"><span class="v" data-v="${it.key}">${fmtGfx(it.key, v)}</span>`
        );
      }).join('');
      const presets = [
        ['mobile', '手机'],
        ['low', '低'],
        ['medium', '中'],
        ['high', '高'],
        ['custom', '自定义'],
      ];
      return (
        row('画质预设', `<select data-p="preset">${presets.map(([v, l]) => `<option value="${v}" ${preset === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`) +
        rows
      );
    };
    const audioBody = () =>
      row('主音量', `<input type="range" min="0" max="1" step="0.05" value="${options.master}" data-o="master"><span class="v">${pct(options.master)}</span>`) +
      row('音乐', `<input type="range" min="0" max="1" step="0.05" value="${options.music}" data-o="music"><span class="v">${pct(options.music)}</span>`) +
      row('音效', `<input type="range" min="0" max="1" step="0.05" value="${options.sfx}" data-o="sfx"><span class="v">${pct(options.sfx)}</span>`) +
      row('环境声', `<input type="range" min="0" max="1" step="0.05" value="${options.ambience}" data-o="ambience"><span class="v">${pct(options.ambience)}</span>`);
    const ctrlBody = () =>
      row('操作模式', `<select data-o="controlMode">${
        [['auto', '自动（触屏设备用手机）'], ['desktop', '电脑（键鼠 / 手柄）'], ['mobile', '手机（摇杆 + 触屏键）']]
          .map(([v, l]) => `<option value="${v}" ${(options.controlMode || 'auto') === v ? 'selected' : ''}>${l}</option>`).join('')
      }</select>`) +
      row('视角灵敏度', `<input type="range" min="0.3" max="2.5" step="0.05" value="${options.sens}" data-o="sens"><span class="v">${options.sens.toFixed(2)}</span>`) +
      row('触屏视角灵敏度', `<input type="range" min="0.3" max="2.5" step="0.05" value="${options.touchSens || 1}" data-o="touchSens"><span class="v">${(options.touchSens || 1).toFixed(2)}</span>`) +
      row('反转 Y 轴', `<input type="checkbox" ${options.invertY ? 'checked' : ''} data-o="invertY">`) +
      row('镜头震动', `<input type="range" min="0" max="1.5" step="0.05" value="${options.shake}" data-o="shake"><span class="v">${options.shake.toFixed(2)}</span>`) +
      row('手机震动反馈', `<input type="checkbox" ${options.haptic !== false ? 'checked' : ''} data-o="haptic">`) +
      `<h3 style="margin-top:12px">系统</h3>` +
      `<div class="row mt"><button class="btn grow" data-a="sysHelp">操作说明</button>` +
      `<button class="btn grow" data-a="sysMute">静音</button>` +
      `<button class="btn grow" data-a="sysFull">全屏</button>` +
      `<button class="btn grow" data-a="sysInfo">操作提示</button></div>` +
      `<h3 style="margin-top:12px">热更新（远程配置）</h3>` +
      `<p class="dim">填一个远程 JSON 地址，游戏启动时会自动拉取，用来免提审改数值和文案。拉不到就用包内默认值。</p>` +
      row('配置地址', `<input type="text" data-o="remoteCfgUrl" value="${options.remoteCfgUrl || ''}" placeholder="https://.../config.json">`) +
      `<div class="row mt"><button class="btn grow" data-a="remoteRefresh">重新拉取</button>` +
      `<span class="dim remote-status" data-a="remoteStatus">${this._remoteStatusText || '未配置'}</span></div>`;

    // 触屏按键：显示开关 + 大小；位置要进"布局编辑"拖
    const touchBody = () => {
      const L = touchLayout || {};
      const rows = TOUCH_ITEMS.map((b) => {
        const v = L[b.id] || { s: 1, on: true };
        return `<div class="opt wide"><label>${b.label}</label>` +
          `<input type="checkbox" ${v.on !== false ? 'checked' : ''} data-tb="${b.id}.on" title="显示">` +
          `<input type="range" min="0.5" max="2" step="0.05" value="${v.s || 1}" data-tb="${b.id}.s"><span class="v">${(v.s || 1).toFixed(2)}×</span></div>`;
      }).join('');
      return (
        `<p class="dim">这里调手机触屏按键和摇杆：勾选 = 是否显示，滑杆 = 大小。位置要进「布局编辑」直接拖（也能双指捏合缩放）。</p>` +
        `<div class="opt wide"><label>摇杆跟随手指</label>` +
        `<input type="checkbox" ${options.stickFollow ? 'checked' : ''} data-o="stickFollow" title="摇杆跟随手指"></div>` +
        `<p class="dim">关（默认）：摇杆底座固定在左下角，只有点在底座附近才接管，不容易断触。<br>开：点左半屏任意位置底座就出现在手指下面，松手后回到原位。</p>` +
        `<p class="dim">疾跑不用单独按键：把摇杆推出底座边缘就是疾跑，拉回来恢复走路。攻击键在补给箱 / 铁匠铺 / 营帐 / 剥取点旁边会自动变成「互动」。</p>` +
        `<div class="row mt"><button class="btn grow" data-a="editLayout" ${canEditLayout ? '' : 'disabled'}>布局编辑（拖动按键）</button>` +
        `<button class="btn grow" data-a="resetLayout">恢复默认布局</button></div>` +
        (canEditLayout ? '' : '<p class="dim">当前不能编辑布局。</p>') +
        rows
      );
    };

    // 存档：导出 / 导入 / 清空 + TapTap 云存档 / 成就 / 排行榜
    // tapInfo 可以传对象，也可以传函数（函数每次渲染都取最新状态，榜单/云端错误能实时刷新）
    const info = () => (typeof tapInfo === 'function' ? tapInfo() : tapInfo || {});
    const rankRows = (list) =>
      (list || [])
        .map((r, i) => `<div class="ach"><b>#${r.rank || i + 1} ${r.name || '玩家'}</b><span>${r.score || 0} 分</span></div>`)
        .join('');
    const saveBody = () => {
      const t = info();
      return (
      `<p class="dim">存档保存在这台设备的浏览器里。换设备或清缓存前可以先导出一份。</p>` +
      `<div class="row mt"><button class="btn grow" data-a="exportSave">导出存档</button>` +
      `<button class="btn grow" data-a="importSave">导入存档</button>` +
      `<button class="btn grow" data-a="resetSave">清空存档</button></div>` +
      `<input type="file" accept="application/json,.json" data-a="importFile" style="display:none">` +
      `<p class="dim">导入会覆盖当前存档并重新载入游戏。</p>` +
      `<h3 style="margin-top:12px">TapTap 账号 / 云存档</h3>` +
      `<p class="dim">${t.status || '检测中…'}${t.lastError ? `（${t.lastError}）` : ''}` +
      `${t.pendingCloud ? '　<span class="dim">云存档待同步</span>' : ''}</p>` +
      `<div class="row mt"><button class="btn grow" data-a="tapLogin">登录 TapTap</button>` +
      `<button class="btn grow" data-a="tapUpload">上传云存档</button>` +
      `<button class="btn grow" data-a="tapDownload">读取云存档</button></div>` +
      `<h3 style="margin-top:12px">成就</h3>` +
      `<div class="ach-list">${(t.achievements || [])
        .map((a) => `<div class="ach ${a.got ? 'got' : ''}"><b>${a.name}</b><span>${a.desc}</span></div>`)
        .join('')}</div>` +
      `<h3 style="margin-top:12px">排行榜</h3>` +
      `<div class="ach-list">${rankRows(t.ranking) || '<p class="dim">暂无记录</p>'}</div>` +
      `<div class="row mt"><button class="btn grow" data-a="tapRanking">${t.cloudRanking ? '刷新云端榜单' : '拉取云端榜单'}</button></div>` +
      `<p class="dim">当前狩猎积分：<b>${t.score || 0}</b> 分（次数 × 220 − 力尽 × 120 − 每 2 分钟 × 15）</p>`
      );
    };

    const render = () => {
      const body = tab === 'gfx' ? gfxBody() : tab === 'audio' ? audioBody() : tab === 'touch' ? touchBody() : tab === 'save' ? saveBody() : ctrlBody();
      const m = this._open(
        '',
        `<div class="panel">
          <h2>设置</h2>
          <div class="tabs">
            <div class="tab ${tab === 'gfx' ? 'on' : ''}" tabindex="0" data-tab="gfx">画面</div>
            <div class="tab ${tab === 'audio' ? 'on' : ''}" tabindex="0" data-tab="audio">声音</div>
            <div class="tab ${tab === 'ctrl' ? 'on' : ''}" tabindex="0" data-tab="ctrl">操作</div>
            <div class="tab ${tab === 'touch' ? 'on' : ''}" tabindex="0" data-tab="touch">触屏</div>
            <div class="tab ${tab === 'save' ? 'on' : ''}" tabindex="0" data-tab="save">存档</div>
          </div>
          <div class="opts">${body}</div>
          <div class="center mt"><button class="btn primary" data-a="close">${backLabel}</button></div>
        </div>`
      );
      m.querySelectorAll('[data-tab]').forEach((d) => {
        d.onclick = () => {
          tab = d.dataset.tab;
          render();
        };
      });
      m.querySelectorAll('[data-g]').forEach((i) => {
        const k = i.dataset.g;
        const read = () => (i.type === 'checkbox' ? i.checked : +i.value);
        i.oninput = () => {
          const v = read();
          const vs = m.querySelector(`[data-v=${k}]`);
          if (vs) vs.textContent = fmtGfx(k, v);
          // 改具体参数就是自定义档
          const ps = m.querySelector('[data-p=preset]');
          if (ps) ps.value = 'custom';
          // 重参数（要重建阴影贴图 / 改渲染分辨率 / 改实例数）拖动过程中不生效，松手才应用
          if (!HEAVY.has(k)) onChange(`gfx.${k}`, v);
        };
        i.onchange = () => {
          if (HEAVY.has(k)) onChange(`gfx.${k}`, read());
        };
      });
      m.querySelectorAll('[data-o]').forEach((i) => {
        i.oninput = () => {
          const k = i.dataset.o;
          // 下拉框给字符串（操作模式），复选框给布尔，其余是数字
          const v = i.type === 'checkbox' ? i.checked : i.tagName === 'SELECT' ? i.value : i.type === 'range' ? +i.value : i.value;
          const vs = i.parentElement.querySelector('.v');
          if (vs && i.type === 'range') vs.textContent = k === 'sens' || k === 'shake' || k === 'touchSens' ? (+v).toFixed(2) : pct(v);
          onChange(k, v);
        };
        // 下拉框在部分浏览器只触发 change，不触发 input
        if (i.tagName === 'SELECT') i.onchange = i.oninput;
      });
      const ps = m.querySelector('[data-p=preset]');
      if (ps) {
        ps.onchange = () => {
          onPreset(ps.value);
          render();
        };
      }
      // 触屏按键的显示开关 / 大小
      m.querySelectorAll('[data-tb]').forEach((i) => {
        const [id, field] = i.dataset.tb.split('.');
        i.oninput = () => {
          const v = i.type === 'checkbox' ? i.checked : +i.value;
          const vs = i.parentElement.querySelector('.v');
          if (vs && i.type === 'range') vs.textContent = v.toFixed(2) + '×';
          if (onLayoutChange) onLayoutChange(id, field, v);
        };
      });
      const bind = (sel, fn) => {
        const b = m.querySelector(sel);
        if (b && fn) b.onclick = fn;
      };
      bind('[data-a=editLayout]', canEditLayout && onEditLayout ? () => onEditLayout() : null);
      bind('[data-a=resetLayout]', onResetLayout ? () => { onResetLayout(); render(); } : null);
      bind('[data-a=exportSave]', onExportSave ? () => onExportSave() : null);
      bind('[data-a=resetSave]', onResetSave ? () => onResetSave() : null);
      bind('[data-a=sysHelp]', onSysHelp ? () => onSysHelp() : null);
      bind('[data-a=sysMute]', onSysMute ? () => onSysMute() : null);
      bind('[data-a=sysFull]', onSysFull ? () => onSysFull() : null);
      bind('[data-a=sysInfo]', onSysInfo ? () => onSysInfo() : null);
      bind('[data-a=remoteRefresh]', onRemoteRefresh ? () => onRemoteRefresh() : null);
      bind('[data-a=tapLogin]', onTapLogin ? () => onTapLogin() : null);
      bind('[data-a=tapUpload]', onTapUpload ? () => onTapUpload() : null);
      bind('[data-a=tapDownload]', onTapDownload ? () => onTapDownload() : null);
      bind('[data-a=tapRanking]', onTapRanking ? () => onTapRanking() : null);
      const file = m.querySelector('[data-a=importFile]');
      bind('[data-a=importSave]', onImportSave && file ? () => file.click() : null);
      if (file && onImportSave) {
        file.onchange = () => {
          const f = file.files && file.files[0];
          if (f) onImportSave(f);
          file.value = '';
        };
      }
      m.querySelector('[data-a=close]').onclick = onClose;
    };
    // 外部（比如拉到云端榜单后）可以要求面板重新渲染一次
    this._settingsRender = render;
    render();
  }

  /** 重新渲染当前打开的设置面板（没有打开就什么都不做） */
  refreshSettings() {
    if (this._settingsRender) this._settingsRender();
  }

  showHelp({ onClose }) {
    const keys = [
      ['W A S D', '移动'],
      ['鼠标', '视角'],
      ['左键 / J', '攻击（可蓄力、连段）'],
      ['右键 / K', '特殊招式'],
      ['空格', '翻滚 / 闪避'],
      ['Shift', '冲刺（自动收刀）'],
      ['Q / 中键', '锁定 / 解除锁定'],
      ['R', '使用当前道具'],
      ['1 ~ 6 / 滚轮', '选择并使用道具'],
      ['F', '收刀 / 拔刀'],
      ['E', '互动（补给、剥取、锻造）'],
      ['Esc / P', '暂停'],
      ['Tab', '显示 / 隐藏操作提示'],
      ['M', '静音'],
    ];
    const touchKeys = [
      ['左下摇杆', '移动（推出底座边缘 = 疾跑）'],
      ['右半屏拖动', '视角'],
      ['攻击', '攻击（可蓄力、连段）；旁边有补给箱 / 铁匠铺 / 营帐 / 剥取点时自动变成「互动」'],
      ['特殊', '特殊招式'],
      ['翻滚', '翻滚 / 闪避'],
      ['锁定', '锁定 / 解除锁定'],
      ['道具键 ×6', '点哪个道具就直接用哪个'],
      ['收刀', '收刀 / 拔刀'],
      ['设置', '右上角，打开设置（帮助 / 静音 / 全屏 / 操作提示都在里面）'],
    ];
    const w = [
      ['大剑', '左键蓄力斩（按住蓄力，最多三段），右键横扫斩，冲刺中左键肩撞（带霸体）。'],
      ['太刀', '左键四段连斩，命中积攒气刃槽；右键气刃斩（消耗气刃槽）提升练气等级；翻滚中右键见切斩（带无敌帧）。'],
      ['双刀', '左键六段连斩；右键开关鬼人化（耗耐力、攻速与伤害提升）；鬼人化连段后右键乱舞。'],
    ];
    const m = this._open(
      '',
      `<div class="panel">
        <h2>操作说明</h2>
        <h3>电脑（键鼠 / 手柄）</h3>
        <div class="keys">${keys.map((k) => `<div><span>${k[0]}</span><b>${k[1]}</b></div>`).join('')}</div>
        <h3>手机（触屏）</h3>
        <div class="keys">${touchKeys.map((k) => `<div><span>${k[0]}</span><b>${k[1]}</b></div>`).join('')}</div>
        <p>· 手机模式在「设置 → 操作 → 操作模式」里切换；选「自动」时触屏设备会自己用手机模式。</p>
        <p>· 建议横屏；右上角「全屏」可以进全屏并尝试锁定横屏。</p>
        <h3>武器</h3>
        ${w.map((x) => `<p><b class="money">${x[0]}</b>　${x[1]}</p>`).join('')}
        <h3>狩猎要点</h3>
        <p>· 锋利度下降会降低伤害，过低时攻击硬部位会弹刀——用砥石打磨。</p>
        <p>· 攻击头部可破坏角，攻击腿部可使其倒地，斩击尾巴可断尾（断尾后可剥取）。</p>
        <p>· 怪物残血会逃往北方巢穴并沉睡。捕获任务：先用落穴陷阱困住，再投掷两枚麻醉玉。</p>
        <div class="center mt"><button class="btn primary" data-a="close">返回</button></div>
      </div>`
    );
    m.querySelector('[data-a=close]').onclick = onClose;
  }

  // ------------------------------------------------------------ 狩猎 HUD
  startHunt() {
    this.hud.classList.remove('hidden');
    this.last = {};
    this.e.notify.innerHTML = '';
    this.e.banner.classList.remove('on');
  }

  endHunt() {
    this.hud.classList.add('hidden');
  }

  notify(text, kind = '') {
    const d = el('div', kind, text);
    this.e.notify.appendChild(d);
    while (this.e.notify.children.length > 4) this.e.notify.firstChild.remove();
    setTimeout(() => d.remove(), 2700);
  }

  banner(title, sub = '', bad = false, dur = 3) {
    const b = this.e.banner;
    this.e.bannerH.textContent = title;
    this.e.bannerP.textContent = sub;
    b.classList.toggle('bad', bad);
    b.classList.add('on');
    clearTimeout(this._bt);
    this._bt = setTimeout(() => b.classList.remove('on'), dur * 1000);
  }

  prompt(html) {
    const p = this.e.prompt;
    if (!html) {
      p.classList.add('hidden');
      return;
    }
    if (this.last.prompt !== html) {
      p.innerHTML = html;
      this.last.prompt = html;
    }
    p.classList.remove('hidden');
  }

  dmg(pos, value, weak, bounced) {
    if (!this.project) return;
    const s = this.project(pos);
    if (!s.visible) return;
    const d = el('div', `dmg ${weak ? 'weak' : ''} ${bounced ? 'bounce' : ''}`, `${bounced ? '弹刀 ' : ''}${Math.round(value)}`);
    d.style.left = `${s.x + (Math.random() - 0.5) * 30}px`;
    d.style.top = `${s.y - 10}px`;
    this.dmgLayer.appendChild(d);
    setTimeout(() => d.remove(), 880);
  }

  update(dt, c) {
    const e = this.e;
    const L = this.last;
    const set = (k, v, fn) => {
      if (L[k] !== v) {
        L[k] = v;
        fn(v);
      }
    };
    const hp = clamp(c.hp / c.maxHp, 0, 1);
    set('hp', hp.toFixed(3), () => {
      e.hpFill.style.transform = `scaleX(${hp})`;
      e.hpLag.style.transform = `scaleX(${hp})`;
      e.hpNum.textContent = `${Math.round(c.hp)}/${Math.round(c.maxHp)}`;
    });
    set('hpLow', hp < 0.3, (v) => e.hp.classList.toggle('low', v));
    set('vig', hp < 0.3 ? (0.35 + 0.25 * Math.sin(performance.now() / 260)).toFixed(2) : '0', (v) => (e.vignette.style.opacity = v));
    const st = clamp(c.stamina / c.maxStamina, 0, 1);
    set('st', st.toFixed(3), () => {
      e.stFill.style.transform = `scaleX(${st})`;
      e.stNum.textContent = `${Math.round(c.stamina)}/${Math.round(c.maxStamina)}`;
    });
    set('stOut', c.stamina <= 0, (v) => e.st.classList.toggle('out', v));
    // 锋利度：怪物猎人式分色分段条。每把武器的条不一样（c.sharpBar），
    // 从最高档开始消耗 —— 右侧被"用掉"的深色盖住，游标停在当前点数处。
    const bar = c.sharpBar || [];
    const total = c.sharpMax || 1;
    set('sharpBar', bar.join(','), () => {
      e.sharpSegs.innerHTML = bar
        .map((v, i) => (v > 0 ? `<span style="flex:${v};background:${SHARP[i].color}"></span>` : ''))
        .join('');
      // 最高档在右边：把分段按"低 → 高"从左到右排
      e.sharpSegs.style.flexDirection = 'row';
    });
    const sk = clamp(c.sharp / total, 0, 1);
    set('sharp', `${c.sharpLv}:${sk.toFixed(3)}`, () => {
      e.sharpUsed.style.width = `${((1 - sk) * 100).toFixed(2)}%`;
      e.sharpCur.style.left = `${(sk * 100).toFixed(2)}%`;
      e.sharp.classList.toggle('low', c.sharpLv <= 1);
      e.sharp.title = `锋利度：${SHARP[c.sharpLv].name}`;
      e.sharpNum.textContent = `${Math.round(c.sharp)}/${total}`;
    });
    set('spiritOn', c.weaponType === 'ls', (v) => e.kgauge.classList.toggle('hidden', !v));
    if (c.weaponType === 'ls') {
      // 太刀气刃条：4 级 —— 普通条（充能进度）→ 白条 → 黄条 → 赤条（都变成太刀形）
      set('kgauge', `${c.spiritLv}|${c.spirit.toFixed(2)}|${(c.spiritT || 0).toFixed(1)}`, () => {
        const lv = c.spiritLv || 0;
        const shape = lv > 0;
        e.kshape.classList.toggle('hidden', !shape);
        e.ksp.classList.toggle('hidden', shape);
        if (shape) {
          const total = SPIRIT.time[lv] || 1;
          e.kshapeFill.style.transform = `scaleX(${clamp((c.spiritT || 0) / total, 0, 1)})`;
          e.kshapeFill.style.background = SPIRIT.hex[lv];
          e.kshapeFill.style.boxShadow = `0 0 10px ${SPIRIT.hex[lv]}`;
          e.kgaugeNum.textContent = `气刃${'◆'.repeat(lv)}`;
        } else {
          e.kspFill.style.transform = `scaleX(${clamp(c.spirit || 0, 0, 1)})`;
          e.kgaugeNum.textContent = '气刃充能';
        }
        // 充能满了：图标亮一下，提示可以按特殊键开刃
        e.kgauge.classList.toggle('ready', (c.spirit || 0) >= 1 && lv < 3);
      });
    }
    // 大剑蓄力段数
    set('chargeLv', `${c.chargeLv || 0}|${c.chargeStage || 1}`, (v) => {
      const [lv, st] = v.split('|');
      e.chargeLv.textContent = lv > 0 ? `第${st}段 蓄力 ${'●'.repeat(lv)}` : '';
      e.chargeLv.classList.toggle('max', lv >= 3);
    });
    set('wpn', `${c.weaponName}|${c.demon}`, () => {
      e.wpn.innerHTML = `<em>${c.weaponName}</em>${c.demon ? '<span class="demon-tag">鬼人化</span>' : ''}`;
    });
    set('time', fmtTime(c.time), (v) => (e.timer.textContent = v));
    set('timeLow', c.time < 60, (v) => e.timer.classList.toggle('low', v));
    set('faints', c.faints, (v) => (e.faints.innerHTML = `力尽 <b>${'✕'.repeat(v) || '—'}</b> / ${c.maxFaints}`));
    set('obj', c.objective, (v) => (e.objective.textContent = v));
    set('help', c.help, (v) => (e.help.innerHTML = v));
    set('hint', c.hint || '', (v) => (e.hint.textContent = v));
    // 道具
    set('itemIdx', c.itemIdx, (v) => this.itemEls.forEach((d, i) => d.classList.toggle('sel', i === v)));
    for (let i = 0; i < 6; i++) {
      const it = c.items[i];
      const cnt = it.count === Infinity ? '∞' : it.count;
      set(`it${i}`, `${it.id}|${cnt}`, () => {
        const d = this.itemEls[i];
        d.querySelector('.n').textContent = ITEMS[it.id].name.replace('回复药·大', '回复药大').replace('携行食料', '食料').replace('捕获用麻醉玉', '麻醉玉').replace('落穴陷阱', '陷阱');
        d.querySelector('.c').textContent = cnt;
        const ico = d.querySelector('.ico');
        ico.innerHTML = icon(itemIcon(it.id));
        // 有贴图素材时把 SVG 藏起来，交给 CSS 用 data-art 挂贴图
        const art = ITEM_ART[it.id];
        if (art) ico.dataset.art = art;
        else delete ico.dataset.art;
        d.classList.toggle('empty', it.count <= 0);
      });
    }
    set('itemName', c.itemIdx, () => {
      const it = c.items[c.itemIdx];
      e.itemName.innerHTML = `${ITEMS[it.id].name}<span>${ITEMS[it.id].desc}</span>`;
    });
    // 怪物血条
    const m = c.monster;
    set('mShow', !!(m && m.show), (v) => (e.mbar.style.opacity = v ? 1 : 0));
    if (m) {
      set('mName', `${m.name}|${m.title}|${m.enraged}|${m.status || ''}`, () => {
        e.mname.innerHTML = `${m.name}<small>${m.title}</small>${m.enraged ? '<span class="rage">愤怒</span>' : ''}${m.status ? `<span class="rage" style="color:#9fd0ff">${m.status}</span>` : ''}`;
      });
      const r = clamp(m.hp / m.maxHp, 0, 1);
      set('mHp', r.toFixed(3), () => {
        e.mfill.style.transform = `scaleX(${r})`;
        e.mlag.style.transform = `scaleX(${r})`;
      });
      // 怪物耐力 + 状态（疲惫 / 觅食 / 饥饿）
      const sr = clamp((m.stamina || 0) / (m.maxStamina || 1), 0, 1);
      set('mStam', sr.toFixed(3), () => {
        e.mstam.style.transform = `scaleX(${sr})`;
        e.mstam.parentElement.classList.toggle('low', sr < 0.3);
      });
      set('mStat', `${m.tired}|${m.feeding}|${(m.hunger || 0).toFixed(2)}`, () => {
        const tag = m.tired ? '疲惫 · 伤害 +15%' : m.feeding ? '觅食' : m.hunger > 0.7 ? '饥饿' : '';
        e.mstatT.textContent = tag;
        e.mstatT.className = `mstat-t${tag ? ' on' : ''}${m.tired ? ' tired' : ''}`;
      });
    }
    // 准星
    if (c.lock && c.lock.show) {
      e.reticle.style.opacity = 1;
      e.reticle.style.left = `${c.lock.x}px`;
      e.reticle.style.top = `${c.lock.y}px`;
    } else {
      e.reticle.style.opacity = 0;
    }
    this._drawMap(c);
  }

  _drawMap(c) {
    const ctx = this.mapCtx;
    const S = 168;
    ctx.drawImage(c.world.minimap, 0, 0, S, S);
    const P = (x, z) => c.world.toMinimap(x, z, S);
    // 营地
    const cp = P(c.world.campPos.x, c.world.campPos.z);
    ctx.fillStyle = '#ffd24a';
    ctx.fillRect(cp[0] - 3, cp[1] - 3, 6, 6);
    // 只标出附近的野外补给，避免和远处的目标点混在一起。
    for (const patch of c.world.berries) {
      if (!patch.mesh.visible || patch.pos.distanceToSquared(c.hunterPos) > 40 * 40) continue;
      const [x, y] = P(patch.pos.x, patch.pos.z);
      ctx.fillStyle = '#adff94';
      ctx.fillRect(x - 1, y - 3, 2, 6);
      ctx.fillRect(x - 3, y - 1, 6, 2);
    }
    // 怪物
    for (const m of c.monsters) {
      const p = P(m.pos.x, m.pos.z);
      ctx.beginPath();
      ctx.arc(p[0], p[1], 4.5, 0, Math.PI * 2);
      ctx.fillStyle = m.alive ? '#ff4a3a' : '#7a7a7a';
      ctx.fill();
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    // 猎人
    const h = P(c.hunterPos.x, c.hunterPos.z);
    ctx.save();
    ctx.translate(h[0], h[1]);
    ctx.rotate(Math.PI - c.hunterYaw);
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(4.5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-4.5, 5);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.stroke();
    ctx.restore();
  }
}
