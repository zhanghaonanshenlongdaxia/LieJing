// 触屏操作层：虚拟摇杆 + 视角拖动 + 动作键。
// 全部通过 Input 的注入接口驱动（injected / setMove / mouseDX·DY / tap），不改任何游戏逻辑，
// 所以电脑端的键鼠、手柄完全不受影响；模式切换只是显示/隐藏这一层并开关 input.touchMode。
// 按键的位置/大小/是否显示存在"布局"里（设置 → 触屏 里可以拖动调整）。
import { clamp } from './utils.js';

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};

// 动作键：hold=true 表示按住生效（注入 down/up），false 表示点一下触发一次
// w/h 是 844×390 屏幕下的基准尺寸（像素），实际会按屏幕大小和用户倍数缩放
export const TOUCH_BUTTONS = [
  { id: 'attack', label: '攻击', cls: 'big', action: 'attack', hold: true, w: 96, h: 96 },
  { id: 'special', label: '特殊', cls: 'mid', action: 'special', hold: true, w: 72, h: 72 },
  { id: 'dodge', label: '翻滚', cls: 'mid', action: 'dodge', hold: true, w: 72, h: 72 },
  { id: 'lock', label: '锁定', cls: 'small', action: 'lock', hold: true, w: 58, h: 58 },
  { id: 'sprint', label: '疾跑', cls: 'small', action: 'sprint', hold: true, w: 58, h: 58 },
  { id: 'item', label: '道具', cls: 'small', action: 'item', hold: true, w: 58, h: 58 },
  { id: 'sheathe', label: '收刀', cls: 'small', action: 'sheathe', hold: true, w: 58, h: 58 },
  { id: 'interact', label: '互动', cls: 'small', action: 'interact', hold: true, w: 58, h: 58 },
  { id: 'itemPrev', label: '◀', cls: 'tiny', action: 'itemPrev', hold: false, w: 44, h: 44 },
  { id: 'itemNext', label: '▶', cls: 'tiny', action: 'itemNext', hold: false, w: 44, h: 44 },
  { id: 'pause', label: '暂停', cls: 'sys', action: 'pause', hold: false, w: 58, h: 34 },
  { id: 'help', label: '帮助', cls: 'sys', action: 'help', hold: false, w: 58, h: 34 },
  { id: 'info', label: '信息', cls: 'sys', action: 'toggleInfo', hold: false, w: 58, h: 34 },
  { id: 'mute', label: '静音', cls: 'sys', action: 'mute', hold: false, w: 58, h: 34 },
  { id: 'full', label: '全屏', cls: 'sys', action: null, hold: false, w: 58, h: 34 },
];

// 默认布局：cx/cy 是按键中心占屏幕宽高的比例（这样换屏幕尺寸也能自适应），s 是大小倍数，on 是否显示
const DEFAULT_LAYOUT = {
  attack: { cx: 0.943, cy: 0.877, s: 1, on: true },
  special: { cx: 0.829, cy: 0.908, s: 1, on: true },
  dodge: { cx: 0.829, cy: 0.692, s: 1, on: true },
  lock: { cx: 0.942, cy: 0.649, s: 1, on: true },
  item: { cx: 0.74, cy: 0.926, s: 1, on: true },
  sprint: { cx: 0.74, cy: 0.751, s: 1, on: true },
  sheathe: { cx: 0.74, cy: 0.577, s: 1, on: true },
  interact: { cx: 0.814, cy: 0.515, s: 1, on: true },
  itemPrev: { cx: 0.663, cy: 0.892, s: 1, on: true },
  itemNext: { cx: 0.663, cy: 0.749, s: 1, on: true },
  pause: { cx: 0.344, cy: 0.238, s: 1, on: true },
  help: { cx: 0.422, cy: 0.238, s: 1, on: true },
  info: { cx: 0.5, cy: 0.238, s: 1, on: true },
  mute: { cx: 0.578, cy: 0.238, s: 1, on: true },
  full: { cx: 0.656, cy: 0.238, s: 1, on: true },
};

export function defaultTouchLayout() {
  const o = {};
  for (const k in DEFAULT_LAYOUT) o[k] = { ...DEFAULT_LAYOUT[k] };
  return o;
}

export class TouchControls {
  constructor(root, input, { onFullscreen, onWake, onLayoutChange } = {}) {
    this.parent = root; // 挂载点（#ui）
    this.root = null; // 触屏层自己，_build 里创建
    this.input = input;
    this.onFullscreen = onFullscreen || null;
    this.onWake = onWake || null; // 首次触摸时回调：手机上没有"按键/点击"来解锁音频
    this.onLayoutChange = onLayoutChange || null; // 编辑完布局后回调（用来存档）
    this.enabled = false;
    this.edit = false;
    this.lookScale = 1; // 触屏视角灵敏度（设置里可调）
    this.held = new Set(); // 当前按住的动作
    this.layout = defaultTouchLayout();
    this.btnEls = [];
    this._moveId = null;
    this._lookId = null;
    this._build();
    window.addEventListener('resize', () => this.applyLayout());
  }

  _build() {
    const r = (this.root = el('div', 'touch hidden'));
    // 左半屏：摇杆区；右半屏：视角拖动区（按钮盖在上面，pointer-events 独立）
    this.moveZone = el('div', 'touch-zone touch-move');
    this.lookZone = el('div', 'touch-zone touch-look');
    this.base = el('div', 'joy-base', '<div class="joy-knob"></div>');
    this.knob = this.base.firstChild;
    this.btnBox = el('div', 'touch-btns');
    for (const b of TOUCH_BUTTONS) {
      const d = el('div', 'tbtn ' + b.cls, `<span>${b.label}</span>`);
      d.dataset.id = b.id;
      this.btnBox.appendChild(d);
      this.btnEls.push({ def: b, el: d });
      this._bindButton(d, b);
    }
    // 编辑模式下的工具条
    this.editBar = el('div', 'touch-edit', '<span>拖动按键改位置 · 点按键后用右侧滑杆改大小</span><button data-a="reset">恢复默认</button><button data-a="done" class="primary">完成</button>');
    this.editBar.querySelector('[data-a=done]').onclick = () => this.setEdit(false);
    this.editBar.querySelector('[data-a=reset]').onclick = () => {
      this.layout = defaultTouchLayout();
      this.applyLayout();
      this._select(null);
    };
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
  /** 合并存档里的布局（缺项用默认值补） */
  setLayout(l) {
    const base = defaultTouchLayout();
    if (l && typeof l === 'object') {
      for (const k in base) {
        const v = l[k];
        if (!v || typeof v !== 'object') continue;
        if (Number.isFinite(+v.cx)) base[k].cx = clamp(+v.cx, 0.03, 0.97);
        if (Number.isFinite(+v.cy)) base[k].cy = clamp(+v.cy, 0.03, 0.97);
        if (Number.isFinite(+v.s)) base[k].s = clamp(+v.s, 0.5, 2);
        if (v.on !== undefined) base[k].on = !!v.on;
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
    for (const { def, el: d } of this.btnEls) {
      const L = this.layout[def.id];
      const w = def.w * k * L.s;
      const h = def.h * k * L.s;
      d.style.width = w + 'px';
      d.style.height = h + 'px';
      d.style.left = L.cx * vw - w / 2 + 'px';
      d.style.top = L.cy * vh - h / 2 + 'px';
      d.style.fontSize = Math.max(10, Math.round((def.cls === 'big' ? 18 : def.cls === 'mid' ? 15 : def.cls === 'sys' ? 12 : 13) * k * Math.sqrt(L.s))) + 'px';
      d.style.display = L.on ? '' : 'none';
    }
  }

  /** 编辑模式：按键变成可拖动，不触发动作；完成时回调 onLayoutChange 存档 */
  setEdit(on) {
    on = !!on;
    if (on === this.edit) return;
    this.edit = on;
    this.root.classList.toggle('edit', on);
    this.releaseAll();
    if (!on) {
      this._select(null);
      if (this.onLayoutChange) this.onLayoutChange(this.getLayout());
    }
  }

  _select(id) {
    for (const { def, el: d } of this.btnEls) d.classList.toggle('sel', def.id === id);
    this.selId = id || null;
  }

  // ---------------------------------------------------------------- 摇杆
  _bindMove() {
    const z = this.moveZone;
    const R = () => this.base.offsetWidth * 0.5 || 60;
    let cx = 0;
    let cy = 0;
    const place = (x, y) => {
      this.base.style.left = x + 'px';
      this.base.style.top = y + 'px';
      this.base.classList.add('on');
    };
    const setKnob = (dx, dy) => {
      const rad = R();
      const len = Math.hypot(dx, dy);
      const k = len > rad ? rad / len : 1;
      this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      // 屏幕 y 向下为正，游戏里前为正
      this.input.setMove(clamp((dx * k) / rad, -1, 1), clamp((-dy * k) / rad, -1, 1));
    };
    z.addEventListener('pointerdown', (e) => {
      if (this.edit || this._moveId !== null) return;
      this._moveId = e.pointerId;
      try { z.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      const r = z.getBoundingClientRect();
      cx = e.clientX;
      cy = e.clientY;
      place(cx - r.left, cy - r.top);
      setKnob(0, 0);
      e.preventDefault();
    });
    z.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this._moveId) return;
      setKnob(e.clientX - cx, e.clientY - cy);
      e.preventDefault();
    });
    const end = () => {
      if (this._moveId === null) return;
      this._moveId = null;
      this.base.classList.remove('on');
      this.knob.style.transform = 'translate(0px, 0px)';
      this.input.setMove(null);
    };
    z.addEventListener('pointerup', end);
    z.addEventListener('pointercancel', end);
    z.addEventListener('lostpointercapture', end);
    // 兜底：松手事件不一定回到摇杆区（可能被浏览器判成 cancel / 派发到别处），
    // 所以在 window 上也监听，保证不会"卡键"
    for (const ev of ['pointerup', 'pointercancel', 'touchend', 'touchcancel']) {
      window.addEventListener(ev, end);
    }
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
    const end = () => {
      if (this._lookId === null) return;
      this._lookId = null;
    };
    z.addEventListener('pointerup', end);
    z.addEventListener('pointercancel', end);
    z.addEventListener('lostpointercapture', end);
    for (const ev of ['pointerup', 'pointercancel', 'touchend', 'touchcancel']) {
      window.addEventListener(ev, end);
    }
  }

  // ---------------------------------------------------------------- 按钮
  _bindButton(d, b) {
    let dragId = null;
    let ox = 0;
    let oy = 0;
    d.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.edit) {
        // 编辑模式：按下就开始拖
        dragId = e.pointerId;
        try { d.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
        const r = d.getBoundingClientRect();
        ox = e.clientX - (r.left + r.width / 2);
        oy = e.clientY - (r.top + r.height / 2);
        this._select(b.id);
        return;
      }
      d.classList.add('on');
      if (b.action === null) {
        if (this.onFullscreen) this.onFullscreen();
        return;
      }
      if (b.hold) {
        this.held.add(b.action);
        this.input.hold(b.action, true);
      } else {
        this.input.tap(b.action);
      }
    });
    d.addEventListener('pointermove', (e) => {
      if (!this.edit || e.pointerId !== dragId) return;
      const vw = window.innerWidth || 844;
      const vh = window.innerHeight || 390;
      const L = this.layout[b.id];
      L.cx = clamp((e.clientX - ox) / vw, 0.03, 0.97);
      L.cy = clamp((e.clientY - oy) / vh, 0.03, 0.97);
      this.applyLayout();
      e.preventDefault();
    });
    const up = (e) => {
      if (this.edit) {
        if (e.pointerId === dragId) dragId = null;
        return;
      }
      if (!b.hold || !b.action) return;
      if (!this.held.has(b.action)) return;
      this.held.delete(b.action);
      this.input.hold(b.action, false);
      d.classList.remove('on');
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
    if (this.base) {
      this.base.classList.remove('on');
      this.knob.style.transform = 'translate(0px, 0px)';
    }
    for (const d of this.root.querySelectorAll('.tbtn.on')) d.classList.remove('on');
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
