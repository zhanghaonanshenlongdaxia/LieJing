// 触屏操作层：虚拟摇杆 + 视角拖动 + 动作键。
// 全部通过 Input 的注入接口驱动（injected / setMove / mouseDX·DY / tap），不改任何游戏逻辑，
// 所以电脑端的键鼠、手柄完全不受影响；模式切换只是显示/隐藏这一层并开关 input.touchMode。
// 按键和摇杆的位置/大小/是否显示存在"布局"里，设置 → 触屏 → 布局编辑里可以直接拖、捏合、调大小。
import { clamp } from './utils.js';
import { ITEMS } from '../data/data.js';
import { icon } from '../ui/icons.js';

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};

// 动作键：hold=true 按住生效（注入 down/up），false 点一下触发一次；action='menu' 走菜单回调
// w/h 是 844×390 屏幕下的基准尺寸（像素），实际按屏幕大小和用户倍数缩放
// 说明：
//  · 攻击键在附近有可交互物时会自动变成"互动"（见 canInteract 回调）
//  · 疾跑并进了摇杆：把摇杆推出底座边缘就是疾跑，所以没有独立的疾跑键
//  · 道具改成 6 个直达键（item1..item6），点哪个用哪个，不再左右切换
export const TOUCH_BUTTONS = [
  { id: 'attack', label: '攻击', cls: 'big', action: 'attack', hold: true, w: 96, h: 96 },
  { id: 'special', label: '特殊', cls: 'mid', action: 'special', hold: true, w: 72, h: 72 },
  { id: 'dodge', label: '翻滚', cls: 'mid', action: 'dodge', hold: true, w: 72, h: 72 },
  { id: 'lock', label: '锁定', cls: 'small', action: 'lock', hold: true, w: 56, h: 56 },
  { id: 'sheathe', label: '收刀', cls: 'small', action: 'sheathe', hold: true, w: 58, h: 58 },
  { id: 'item1', label: '道具1', cls: 'item', action: 'item1', hold: false, w: 46, h: 46 },
  { id: 'item2', label: '道具2', cls: 'item', action: 'item2', hold: false, w: 46, h: 46 },
  { id: 'item3', label: '道具3', cls: 'item', action: 'item3', hold: false, w: 46, h: 46 },
  { id: 'item4', label: '道具4', cls: 'item', action: 'item4', hold: false, w: 46, h: 46 },
  { id: 'item5', label: '道具5', cls: 'item', action: 'item5', hold: false, w: 46, h: 46 },
  { id: 'item6', label: '道具6', cls: 'item', action: 'item6', hold: false, w: 46, h: 46 },
  // 右上角只留一个设置键：帮助 / 静音 / 全屏 / 操作提示都挪进设置面板了
  { id: 'menu', label: '设置', cls: 'sys', action: 'menu', hold: false, w: 66, h: 34 },
];

// 摇杆也是布局里的一项（id = stick）
const STICK = { id: 'stick', label: '摇杆', cls: 'stick', w: 136, h: 136 };

// 每个键配一个刻在铜面上的图标
const TOUCH_ICON = {
  attack: 'sword',
  special: 'bolt',
  dodge: 'shield',
  lock: 'target',
  sheathe: 'sheath',
  menu: 'gear',
};
export const TOUCH_ITEMS = [...TOUCH_BUTTONS, STICK];

// 默认布局：PSP 模拟器式 —— 左下摇杆、右侧四键菱形（攻击/特殊/翻滚/锁定）+ 收刀，
// 道具键在屏幕底部排成一行（摇杆和右侧按钮区之间的空白处），点一下直接用。
// cx/cy 是中心占屏幕宽高的比例（换屏幕尺寸也能自适应），s 是大小倍数，on 是否显示
const DEFAULT_LAYOUT = {
  stick: { cx: 0.145, cy: 0.74, s: 1, on: true },
  attack: { cx: 0.875, cy: 0.8, s: 0.9, on: true },
  special: { cx: 0.95, cy: 0.665, s: 0.85, on: true },
  dodge: { cx: 0.785, cy: 0.665, s: 0.85, on: true },
  lock: { cx: 0.875, cy: 0.53, s: 0.8, on: true },
  sheathe: { cx: 0.785, cy: 0.53, s: 0.85, on: true },
  item1: { cx: 0.48, cy: 0.9, s: 1, on: true },
  item2: { cx: 0.541, cy: 0.9, s: 1, on: true },
  item3: { cx: 0.603, cy: 0.9, s: 1, on: true },
  item4: { cx: 0.665, cy: 0.9, s: 1, on: true },
  item5: { cx: 0.726, cy: 0.9, s: 1, on: true },
  item6: { cx: 0.788, cy: 0.9, s: 1, on: true },
  menu: { cx: 0.955, cy: 0.065, s: 1, on: true },
};

export function defaultTouchLayout() {
  const o = {};
  for (const k in DEFAULT_LAYOUT) o[k] = { ...DEFAULT_LAYOUT[k] };
  return o;
}

// 布局版本：每次改默认布局就 +1。存档里带版本号，旧版本的布局会自动迁移：
// 某一项如果和某个历史默认值一模一样，就当成"用户没动过"，换成新的默认值；
// 用户真正手动拖过 / 调过的（和所有历史默认值都不同）保持不变。
export const LAYOUT_VERSION = 3;

const HISTORY_LAYOUTS = [
  // v0：最早的 PSP 式布局
  {
    stick: { cx: 0.145, cy: 0.74, s: 1, on: true },
    itemPrev: { cx: 0.055, cy: 0.45, s: 1, on: true },
    item: { cx: 0.145, cy: 0.45, s: 1, on: true },
    itemNext: { cx: 0.235, cy: 0.45, s: 1, on: true },
    attack: { cx: 0.86, cy: 0.8, s: 1, on: true },
    special: { cx: 0.965, cy: 0.655, s: 1, on: true },
    dodge: { cx: 0.755, cy: 0.655, s: 1, on: true },
    lock: { cx: 0.86, cy: 0.51, s: 1, on: true },
    sprint: { cx: 0.66, cy: 0.52, s: 1, on: true },
    interact: { cx: 0.86, cy: 0.33, s: 1, on: true },
    sheathe: { cx: 0.74, cy: 0.33, s: 1, on: true },
    menu: { cx: 0.955, cy: 0.065, s: 1, on: true },
  },
  // v1：攻击/互动合并、疾跑并入摇杆、道具 2 列 × 3 行
  {
    stick: { cx: 0.145, cy: 0.74, s: 1, on: true },
    attack: { cx: 0.875, cy: 0.8, s: 0.9, on: true },
    special: { cx: 0.965, cy: 0.665, s: 0.85, on: true },
    dodge: { cx: 0.785, cy: 0.665, s: 0.85, on: true },
    lock: { cx: 0.875, cy: 0.53, s: 0.85, on: true },
    sheathe: { cx: 0.785, cy: 0.53, s: 0.85, on: true },
    item1: { cx: 0.6, cy: 0.63, s: 1, on: true },
    item2: { cx: 0.69, cy: 0.63, s: 1, on: true },
    item3: { cx: 0.6, cy: 0.76, s: 1, on: true },
    item4: { cx: 0.69, cy: 0.76, s: 1, on: true },
    item5: { cx: 0.6, cy: 0.89, s: 1, on: true },
    item6: { cx: 0.69, cy: 0.89, s: 1, on: true },
    menu: { cx: 0.955, cy: 0.065, s: 1, on: true },
  },
  // v2：道具键 58px 底部一行
  {
    stick: { cx: 0.145, cy: 0.74, s: 1, on: true },
    attack: { cx: 0.875, cy: 0.8, s: 0.9, on: true },
    special: { cx: 0.95, cy: 0.665, s: 0.85, on: true },
    dodge: { cx: 0.785, cy: 0.665, s: 0.85, on: true },
    lock: { cx: 0.875, cy: 0.53, s: 0.85, on: true },
    sheathe: { cx: 0.785, cy: 0.53, s: 0.85, on: true },
    item1: { cx: 0.271, cy: 0.9, s: 1, on: true },
    item2: { cx: 0.35, cy: 0.9, s: 1, on: true },
    item3: { cx: 0.428, cy: 0.9, s: 1, on: true },
    item4: { cx: 0.506, cy: 0.9, s: 1, on: true },
    item5: { cx: 0.584, cy: 0.9, s: 1, on: true },
    item6: { cx: 0.662, cy: 0.9, s: 1, on: true },
    menu: { cx: 0.955, cy: 0.065, s: 1, on: true },
  },
];

const sameLayoutItem = (a, b) =>
  Math.abs(a.cx - b.cx) < 1e-6 && Math.abs(a.cy - b.cy) < 1e-6 && Math.abs(a.s - b.s) < 1e-6 && a.on === b.on;

export class TouchControls {
  constructor(root, input, { onFullscreen, onWake, onLayoutChange, onMenu, canInteract } = {}) {
    this.parent = root; // 挂载点（#ui）
    this.root = null; // 触屏层自己，_build 里创建
    this.input = input;
    this.onFullscreen = onFullscreen || null;
    this.onWake = onWake || null; // 首次触摸时回调：手机上没有"按键/点击"来解锁音频
    this.onLayoutChange = onLayoutChange || null; // 保存布局时回调（用来存档）
    this.onMenu = onMenu || null; // 右上角"设置"键
    this.canInteract = canInteract || null; // 附近有可交互物时，攻击键临时变成"互动"
    this.enabled = false;
    this.edit = false;
    this.selId = null;
    this.follow = false; // 摇杆是否跟随手指（false = 底座固定常驻）
    this.sprinting = false; // 摇杆推出边缘时的疾跑
    this.lookScale = 1; // 触屏视角灵敏度（设置里可调）
    this.held = new Set(); // 当前按住的动作
    this.layout = defaultTouchLayout();
    this.items = []; // { def, el }
    this._moveId = null;
    this._lookId = null;
    this._build();
    window.addEventListener('resize', () => this.applyLayout());
  }

  _build() {
    const r = (this.root = el('div', 'touch hidden'));
    // 左半屏：摇杆区（只有点在摇杆底座附近才接管）；右半屏：视角拖动区
    this.moveZone = el('div', 'touch-zone touch-move');
    this.lookZone = el('div', 'touch-zone touch-look');
    this.base = el('div', 'joy-base', '<div class="joy-knob"></div>');
    this.knob = this.base.firstChild;
    this.btnBox = el('div', 'touch-btns');
    for (const b of TOUCH_BUTTONS) {
      const ic = TOUCH_ICON[b.id] || '';
      const d = el(
        'div',
        'tbtn ' + b.cls,
        b.cls === 'item'
          ? '<b></b><span></span>'
          : ic
            ? `<span class="tbi">${icon(ic)}</span><span class="tbl">${b.label}</span>`
            : `<span class="tbl">${b.label}</span>`
      );
      d.dataset.id = b.id;
      this.btnBox.appendChild(d);
      this.items.push({ def: b, el: d });
      this._bindItem(d, b);
    }
    // 摇杆：平时不接收触摸（由左半屏的摇杆区统一处理），编辑模式下可拖动
    this.items.push({ def: STICK, el: this.base });
    this._bindItem(this.base, STICK);
    // 编辑模式下的屏幕面板：选中某项后调大小 / 隐藏，再保存
    this.editBar = el('div', 'touch-edit',
      '<span class="nm">点一个按键或摇杆</span>' +
      '<button data-a="minus">－</button><span class="sz">--</span><button data-a="plus">＋</button>' +
      '<button data-a="hide">隐藏</button>' +
      '<button data-a="save">保存</button><button data-a="reset">恢复默认</button>' +
      '<button data-a="done" class="primary">完成</button>');
    const q = (a) => this.editBar.querySelector(`[data-a=${a}]`);
    q('minus').onclick = () => this._resizeSel(-0.1);
    q('plus').onclick = () => this._resizeSel(0.1);
    q('hide').onclick = () => this._toggleSel();
    q('save').onclick = () => {
      if (this.onLayoutChange) this.onLayoutChange(this.getLayout());
      this._flash('已保存');
    };
    q('reset').onclick = () => {
      this.layout = defaultTouchLayout();
      this.applyLayout();
      this._select(null);
      this._flash('已恢复默认（记得点保存）');
    };
    q('done').onclick = () => this.setEdit(false);
    this.hint = el('div', 'rotate-hint', '<div>请把手机横过来</div><small>横屏后左侧摇杆移动 · 右侧拖动转视角</small>');
    r.append(this.moveZone, this.lookZone, this.base, this.btnBox, this.editBar, this.hint);
    this.parent.appendChild(r);
    // 捕获阶段监听：按钮里的 stopPropagation 拦不住它，保证任何一次触摸都能解锁音频
    r.addEventListener('pointerdown', () => { if (this.onWake) this.onWake(); }, true);
    this._bindMove();
    this._bindLook();
    // 切后台 / 失焦时把所有按住的键松开，避免"卡键"
    window.addEventListener('blur', () => this.releaseAll());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.releaseAll(); });
    this.applyLayout();
  }

  // ---------------------------------------------------------------- 布局
  /** 合并存档里的布局（缺项用默认值补）。ver 是存档里的布局版本，旧版本会做迁移 */
  setLayout(l, ver) {
    const base = defaultTouchLayout();
    const migrate = l && typeof l === 'object' && ver !== LAYOUT_VERSION;
    if (l && typeof l === 'object') {
      for (const k in base) {
        const v = l[k];
        if (!v || typeof v !== 'object') continue;
        const saved = {
          cx: Number.isFinite(+v.cx) ? +v.cx : base[k].cx,
          cy: Number.isFinite(+v.cy) ? +v.cy : base[k].cy,
          s: Number.isFinite(+v.s) ? +v.s : base[k].s,
          on: v.on === undefined ? base[k].on : !!v.on,
        };
        // 迁移：和某个历史默认值完全一样 → 当成没动过，用新默认值
        if (migrate && HISTORY_LAYOUTS.some((h) => h[k] && sameLayoutItem(h[k], saved))) continue;
        base[k].cx = clamp(saved.cx, 0.03, 0.97);
        base[k].cy = clamp(saved.cy, 0.03, 0.97);
        base[k].s = clamp(saved.s, 0.5, 2);
        base[k].on = saved.on;
      }
    }
    this.layout = base;
    this.applyLayout();
  }

  getLayout() {
    const o = {};
    for (const k in this.layout) o[k] = { ...this.layout[k] };
    return o;
  }

  /** 按屏幕尺寸把布局换算成像素 */
  applyLayout() {
    const vw = window.innerWidth || 844;
    const vh = window.innerHeight || 390;
    const k = clamp(Math.min(vw / 844, vh / 390), 0.7, 1.5);
    for (const { def, el: d } of this.items) {
      const L = this.layout[def.id];
      const w = def.w * k * L.s;
      const h = def.h * k * L.s;
      d.style.width = w + 'px';
      d.style.height = h + 'px';
      d.style.left = L.cx * vw - w / 2 + 'px';
      d.style.top = L.cy * vh - h / 2 + 'px';
      d.style.margin = '0';
      d.style.display = L.on ? '' : 'none';
      if (def.id === 'stick') {
        const ks = 60 * k * L.s;
        this.knob.style.width = this.knob.style.height = ks + 'px';
        this.knob.style.margin = -ks / 2 + 'px 0 0 ' + -ks / 2 + 'px';
      } else {
        const base = def.cls === 'big' ? 18 : def.cls === 'mid' ? 15 : def.cls === 'sys' ? 13 : def.cls === 'item' ? 10 : 13;
        d.style.fontSize = Math.max(10, Math.round(base * k * Math.sqrt(L.s))) + 'px';
      }
    }
  }

  /** 道具键的文字和数量（由游戏每帧喂进来，变了才改 DOM） */
  setItems(list) {
    if (!list) return;
    for (let i = 0; i < 6; i++) {
      const it = list[i];
      const d = this.btnBox.querySelector(`[data-id=item${i + 1}]`);
      if (!d || !it) continue;
      const cnt = it.count === Infinity ? '∞' : String(it.count);
      const key = `${it.id}|${cnt}`;
      if (d._key === key) continue;
      d._key = key;
      const nm = ITEMS[it.id].name
        .replace('回复药·大', '回复药大')
        .replace('携行食料', '食料')
        .replace('捕获用麻醉玉', '麻醉玉')
        .replace('落穴陷阱', '陷阱');
      d.querySelector('b').textContent = nm;
      d.querySelector('span').textContent = cnt;
      d.classList.toggle('empty', it.count <= 0);
    }
  }

  /** 附近有可交互物时，攻击键临时变成"互动" */
  setAttackAlt(on) {
    on = !!on;
    const d = this.btnBox.querySelector('[data-id=attack]');
    if (!d || d._alt === on) return;
    d._alt = on;
    d.classList.toggle('alt', on);
    // 只改文字 span（.tbl）；第一个 span 是图标 .tbi，改它会把图标覆盖成文字
    d.querySelector('.tbl').textContent = on ? '互动' : '攻击';
  }

  /** 摇杆是否跟随手指：false = 底座固定常驻（默认），true = 点哪底座就出现在哪 */
  setFollow(on) {
    this.follow = !!on;
    this.applyLayout();
  }

  /** 编辑模式：按键/摇杆可拖动、双指捏合缩放；完成时回调 onLayoutChange 存档 */
  setEdit(on) {
    on = !!on;
    if (on === this.edit) return;
    this.edit = on;
    this.root.classList.toggle('edit', on);
    this.releaseAll();
    this._select(null);
    if (!on && this.onLayoutChange) this.onLayoutChange(this.getLayout());
  }

  _select(id) {
    this.selId = id || null;
    for (const { def, el: d } of this.items) d.classList.toggle('sel', def.id === this.selId);
    this._syncEditPanel();
  }

  _syncEditPanel() {
    if (!this.editBar) return;
    const nm = this.editBar.querySelector('.nm');
    const sz = this.editBar.querySelector('.sz');
    const hide = this.editBar.querySelector('[data-a=hide]');
    const minus = this.editBar.querySelector('[data-a=minus]');
    const plus = this.editBar.querySelector('[data-a=plus]');
    const item = TOUCH_ITEMS.find((x) => x.id === this.selId);
    if (!item) {
      nm.textContent = '点一个按键或摇杆（拖动移动 · 双指捏合缩放）';
      sz.textContent = '--';
      hide.textContent = '隐藏';
      hide.disabled = minus.disabled = plus.disabled = true;
      return;
    }
    const L = this.layout[item.id];
    nm.textContent = item.label;
    sz.textContent = L.s.toFixed(2) + '×';
    hide.textContent = L.on ? '隐藏' : '显示';
    hide.disabled = minus.disabled = plus.disabled = false;
  }

  _resizeSel(d) {
    if (!this.selId) return;
    const L = this.layout[this.selId];
    L.s = clamp(Math.round((L.s + d) * 100) / 100, 0.5, 2);
    this.applyLayout();
    this._syncEditPanel();
  }

  _toggleSel() {
    if (!this.selId) return;
    const L = this.layout[this.selId];
    L.on = !L.on;
    this.applyLayout();
    this._syncEditPanel();
  }

  _flash(text) {
    if (!this.editBar) return;
    this.editBar.querySelector('.nm').textContent = text;
    setTimeout(() => this._syncEditPanel(), 900);
  }

  // ---------------------------------------------------------------- 摇杆
  _stickCenter() {
    const r = this.base.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 || 60 };
  }

  _setKnob(dx, dy) {
    const rad = this._stickCenter().r;
    const len = Math.hypot(dx, dy);
    const k = len > rad ? rad / len : 1;
    this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    this.base.classList.add('on');
    // 屏幕 y 向下为正，游戏里前为正
    this.input.setMove(clamp((dx * k) / rad, -1, 1), clamp((-dy * k) / rad, -1, 1));
    // 疾跑并进摇杆：手指推出底座边缘就是疾跑，拉回来就恢复走路。
    // 留一点迟滞（进 1.15 倍、出 0.95 倍），免得在边缘上抖。
    const out = len / rad;
    const want = this.sprinting ? out > 0.95 : out > 1.15;
    if (want !== this.sprinting) {
      this.sprinting = want;
      this.input.hold('sprint', want);
      this.base.classList.toggle('sprint', want);
    }
  }

  _setSprint(on) {
    if (this.sprinting === on) return;
    this.sprinting = on;
    this.input.hold('sprint', on);
    this.base.classList.toggle('sprint', on);
  }

  _bindMove() {
    const z = this.moveZone;
    z.addEventListener('pointerdown', (e) => {
      if (this.edit || this._moveId !== null) return;
      if (!this.layout.stick.on) return;
      const c = this._stickCenter();
      if (this.follow) {
        // 跟随模式：点在左半屏任意位置都接管，底座直接出现在手指下面
        const r = c.r;
        this.base.style.left = e.clientX - r + 'px';
        this.base.style.top = e.clientY - r + 'px';
      } else if (Math.hypot(e.clientX - c.x, e.clientY - c.y) > c.r * 2) {
        // 固定模式：底座常驻、不跟着手指跑，只有点在底座附近（2 倍半径内）才接管
        return;
      }
      this._moveId = e.pointerId;
      try { z.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      const c2 = this._stickCenter();
      this._setKnob(e.clientX - c2.x, e.clientY - c2.y);
      e.preventDefault();
    });
    z.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._moveId) return;
      const c = this._stickCenter();
      this._setKnob(e.clientX - c.x, e.clientY - c.y);
      e.preventDefault();
    });
    const end = (e) => {
      if (this._moveId === null) return;
      // 多点触控：只有摇杆自己这根手指抬起才算松手。
      // （原来没判断手指，右手任何一次抬起都会把左手的摇杆一起松开）
      if (e && e.pointerId !== undefined && e.pointerId !== this._moveId) return;
      if (e && e.touches !== undefined && e.touches.length > 0) return; // 兜底的 touchend：还有手指在屏上就不松
      this._moveId = null;
      this.base.classList.remove('on');
      this.knob.style.transform = 'translate(0px, 0px)';
      this.input.setMove(null);
      this._setSprint(false);
      if (this.follow) this.applyLayout(); // 底座回到布局里的位置
    };
    z.addEventListener('pointerup', end);
    z.addEventListener('pointercancel', end);
    z.addEventListener('lostpointercapture', end);
    // 兜底：松手事件不一定回到摇杆区（可能被浏览器判成 cancel / 派发到别处），
    // 所以在 window 上也监听，保证不会"卡键"；但必须认准手指，不能被另一只手连累
    for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, end);
    for (const ev of ['touchend', 'touchcancel']) window.addEventListener(ev, end);
  }

  // ---------------------------------------------------------------- 视角
  _bindLook() {
    const z = this.lookZone;
    let lx = 0;
    let ly = 0;
    z.addEventListener('pointerdown', (e) => {
      if (this.edit || this._lookId !== null) return;
      this._lookId = e.pointerId;
      try { z.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      lx = e.clientX;
      ly = e.clientY;
      e.preventDefault();
    });
    z.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._lookId) return;
      // 触摸的"像素"比鼠标粗，放大一点；乘以设置里的触屏灵敏度
      const k = 1.6 * this.lookScale;
      this.input.mouseDX += (e.clientX - lx) * k;
      this.input.mouseDY += (e.clientY - ly) * k;
      lx = e.clientX;
      ly = e.clientY;
      e.preventDefault();
    });
    const end = (e) => {
      if (this._lookId === null) return;
      // 同样认准手指：右手抬起来不能把左手正在拖的视角打断
      if (e && e.pointerId !== undefined && e.pointerId !== this._lookId) return;
      if (e && e.touches !== undefined && e.touches.length > 0) return;
      this._lookId = null;
    };
    z.addEventListener('pointerup', end);
    z.addEventListener('pointercancel', end);
    z.addEventListener('lostpointercapture', end);
    for (const ev of ['pointerup', 'pointercancel']) window.addEventListener(ev, end);
    for (const ev of ['touchend', 'touchcancel']) window.addEventListener(ev, end);
  }

  // ---------------------------------------------------------------- 按键 / 摇杆（编辑模式下都可拖可缩放）
  _bindItem(d, item) {
    const isStick = item.id === 'stick';
    const ptrs = new Map();
    let drag = null;
    let pinch = null;
    d.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.edit) {
        try { d.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
        ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
        this._select(item.id);
        if (ptrs.size === 1) {
          const r = d.getBoundingClientRect();
          drag = { ox: e.clientX - (r.left + r.width / 2), oy: e.clientY - (r.top + r.height / 2) };
          pinch = null;
        } else if (ptrs.size === 2) {
          const [a, b] = [...ptrs.values()];
          pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: this.layout[item.id].s };
          drag = null;
        }
        return;
      }
      if (isStick) return; // 摇杆的正常操作由左半屏的摇杆区处理
      // 攻击 / 互动合并：附近有可交互物（补给箱、铁匠铺、营帐、剥取）时，攻击键就是互动
      if (item.id === 'attack' && this.canInteract && this.canInteract()) {
        d._pid = null;
        d.classList.add('on');
        setTimeout(() => d.classList.remove('on'), 120);
        this.input.tap('interact');
        return;
      }
      // 记住是这根手指按下的：别的手指抬起 / 滑过不能把这个键松开
      if (d._pid === undefined) d._pid = null;
      d._pid = e.pointerId;
      d.classList.add('on');
      if (item.action === 'menu') {
        if (this.onMenu) this.onMenu();
        return;
      }
      if (item.hold) {
        this.held.add(item.action);
        this.input.hold(item.action, true);
      } else {
        this.input.tap(item.action);
      }
    });
    d.addEventListener('pointermove', (e) => {
      if (!this.edit || !ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const L = this.layout[item.id];
      if (pinch && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()];
        L.s = clamp(pinch.s0 * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0), 0.5, 2);
      } else if (drag) {
        const vw = window.innerWidth || 844;
        const vh = window.innerHeight || 390;
        L.cx = clamp((e.clientX - drag.ox) / vw, 0.03, 0.97);
        L.cy = clamp((e.clientY - drag.oy) / vh, 0.03, 0.97);
      }
      this.applyLayout();
      this._syncEditPanel();
      e.preventDefault();
    });
    const up = (e) => {
      if (this.edit) {
        ptrs.delete(e.pointerId);
        if (ptrs.size < 2) pinch = null;
        if (ptrs.size === 0) drag = null;
        return;
      }
      if (isStick) return;
      // 只认按下这个键的那根手指（多点触控下另一只手抬起不能把它松开）
      if (e && e.pointerId !== undefined && d._pid !== null && d._pid !== undefined && e.pointerId !== d._pid) return;
      d._pid = null;
      d.classList.remove('on');
      if (!item.hold || !item.action || item.action === 'menu') return;
      if (!this.held.has(item.action)) return;
      this.held.delete(item.action);
      this.input.hold(item.action, false);
      e.preventDefault();
    };
    d.addEventListener('pointerup', up);
    d.addEventListener('pointercancel', up);
    d.addEventListener('pointerleave', up);
    d.addEventListener('lostpointercapture', up);
    // 禁止长按弹菜单 / 选中文字
    d.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** 松开所有按住的键和摇杆（切模式、切后台、失焦时调用） */
  releaseAll() {
    for (const a of this.held) this.input.hold(a, false);
    this.held.clear();
    this.input.setMove(null);
    this._moveId = null;
    this._lookId = null;
    this._setSprint(false);
    if (this.base) {
      this.base.classList.remove('on');
      this.knob.style.transform = 'translate(0px, 0px)';
      if (this.follow) this.applyLayout(); // 底座回到布局位置
    }
    for (const d of this.root.querySelectorAll('.tbtn.on')) {
      d.classList.remove('on');
      d._pid = null;
    }
  }

  setEnabled(on) {
    on = !!on;
    if (on === this.enabled) return;
    this.enabled = on;
    this.root.classList.toggle('hidden', !on);
    if (!on) {
      this.setEdit(false);
      this.releaseAll();
    }
  }
}
