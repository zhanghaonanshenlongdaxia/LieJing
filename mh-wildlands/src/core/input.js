// 输入：键盘 + 鼠标（指针锁定）+ 手柄，统一成“动作”并提供输入缓冲（这是手感的关键之一）
import { clamp } from './utils.js';

const KEYMAP = {
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  Space: 'dodge',
  ShiftLeft: 'sprint',
  ShiftRight: 'sprint',
  KeyE: 'interact',
  KeyQ: 'lock',
  KeyR: 'item',
  KeyF: 'sheathe',
  KeyC: 'sheathe',
  KeyJ: 'attack',
  KeyK: 'special',
  KeyL: 'lock',
  Escape: 'pause',
  KeyP: 'pause',
  KeyH: 'help',
  Tab: 'toggleInfo',
  KeyM: 'mute',
  Enter: 'confirm',
};

// 标准手柄映射
const PADMAP = {
  0: 'dodge',
  1: 'special',
  2: 'item',
  3: 'attack',
  4: 'interact',
  5: 'sprint',
  6: 'sheathe',
  7: 'lock',
  9: 'pause',
  11: 'lock',
  14: 'itemPrev',
  15: 'itemNext',
  12: 'itemPrev',
  13: 'itemNext',
};

const MOUSEMAP = { 0: 'attack', 2: 'special', 1: 'lock' };

export class Input {
  constructor(dom, isPlaying) {
    this.dom = dom;
    this.isPlaying = isPlaying;
    this.keys = new Set();
    this.mouseButtons = [false, false, false];
    this.mousePressed = new Set();
    this.mouseDX = 0;
    this.mouseDY = 0;
    this.wheel = 0;
    this.locked = false;
    this.enabled = true;
    this.sensitivity = 1;
    this.invertY = false;
    this.moveX = 0; // 右为正
    this.moveY = 0; // 前为正
    this.lookRX = 0; // 右摇杆视角速率
    this.lookRY = 0;
    this.padConnected = false;
    this.usingPad = false;
    this.injected = {};
    this.oneShot = {};
    this.moveOverride = null;
    this.onLockChange = null;
    this.onAnyKey = null;
    this.state = {};
    for (const a of this._allActions()) {
      this.state[a] = { down: false, pressed: false, released: false, pressedAt: -1e9, heldFor: 0 };
    }
    this._bind();
  }

  _allActions() {
    const s = new Set(Object.values(KEYMAP));
    for (let i = 1; i <= 6; i++) s.add('item' + i);
    s.add('itemNext');
    s.add('itemPrev');
    return s;
  }

  _bind() {
    const d = this.dom;
    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.usingPad = false;
      if (this.onAnyKey) this.onAnyKey(e);
      if (this._isGameKey(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.keys.clear();
      this._resetMouse();
    });
    d.addEventListener('mousedown', (e) => {
      // 浏览器可能拒绝锁定指针。画布上的第一下点击仍然要生效。
      if (!this._mouseActive() || !MOUSEMAP[e.button]) return;
      this.mouseButtons[e.button] = true;
      this.mousePressed.add(e.button);
      this.usingPad = false;
      e.preventDefault();
      this.requestLock();
    });
    window.addEventListener('mouseup', (e) => {
      this.mouseButtons[e.button] = false;
    });
    d.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      if (!this._mouseActive() || (!this.locked && e.target !== d)) return;
      this.mouseDX += e.movementX || 0;
      this.mouseDY += e.movementY || 0;
    });
    d.addEventListener(
      'wheel',
      (e) => {
        if (!this._mouseActive()) return;
        this.wheel += Math.sign(e.deltaY);
        e.preventDefault();
      },
      { passive: false }
    );
    document.addEventListener('pointerlockchange', () => {
      const locked = document.pointerLockElement === d;
      if (locked === this.locked) return;
      this.locked = locked;
      if (!locked) this._resetMouse();
      if (this.onLockChange) this.onLockChange(this.locked);
    });
    window.addEventListener('gamepadconnected', () => {
      this.padConnected = true;
    });
    window.addEventListener('gamepaddisconnected', () => {
      this.padConnected = false;
    });
  }

  _isGameKey(code) {
    return code === 'Tab' || code === 'Space' || code.startsWith('Arrow');
  }

  _mouseActive() {
    return this.enabled && !this.touchMode && this.isPlaying();
  }

  _resetMouse() {
    this.mouseButtons.fill(false);
    this.mousePressed.clear();
    this.mouseDX = this.mouseDY = this.wheel = 0;
  }

  requestLock() {
    // 手机模式不锁指针：锁了反而一点屏幕就触发"失去锁定 → 暂停"
    if (this.touchMode || this.locked || !this.dom.requestPointerLock) return;
    try {
      const p = this.dom.requestPointerLock();
      if (p && p.catch) p.catch(() => {});
    } catch (e) {
      /* 某些环境（无头浏览器）不支持指针锁定，忽略 */
    }
  }

  exitLock() {
    this._resetMouse();
    if (document.pointerLockElement === this.dom) document.exitPointerLock();
  }

  // ---- 每帧 ----
  update(dt) {
    const now = performance.now() / 1000;
    const raw = {};
    // 键盘
    for (const code of this.keys) {
      const a = KEYMAP[code];
      if (a) raw[a] = true;
    }
    for (let i = 1; i <= 6; i++) {
      if (this.keys.has('Digit' + i)) this.oneShot['item' + i] = true;
    }
    // 两帧之间按下又松开时，仍交给动作缓冲处理一次。蓄力只看实际按住状态。
    for (const b of this.mousePressed) this.tap(MOUSEMAP[b]);
    this.mousePressed.clear();
    for (let b = 0; b < 3; b++) {
      if (this.mouseButtons[b]) raw[MOUSEMAP[b]] = true;
    }
    if (this.wheel !== 0) {
      this.oneShot[this.wheel > 0 ? 'itemNext' : 'itemPrev'] = true;
      this.wheel = 0;
    }
    // 手柄
    let mx = 0;
    let my = 0;
    this.lookRX = 0;
    this.lookRY = 0;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let pad = null;
    for (const p of pads) {
      if (p && p.connected && p.mapping === 'standard') {
        pad = p;
        break;
      }
    }
    if (!pad) {
      for (const p of pads) {
        if (p && p.connected) {
          pad = p;
          break;
        }
      }
    }
    if (pad) {
      const dz = (v) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
      mx = dz(pad.axes[0] || 0);
      my = -dz(pad.axes[1] || 0);
      this.lookRX = dz(pad.axes[2] || 0);
      this.lookRY = dz(pad.axes[3] || 0);
      for (const k in PADMAP) {
        const btn = pad.buttons[k];
        if (btn && (btn.pressed || btn.value > 0.5)) {
          raw[PADMAP[k]] = true;
          this.usingPad = true;
        }
      }
      if (mx !== 0 || my !== 0) this.usingPad = true;
      // 方向键选择道具
      if (pad.buttons[14] && pad.buttons[14].pressed) this.oneShot.itemPrev = true;
      if (pad.buttons[15] && pad.buttons[15].pressed) this.oneShot.itemNext = true;
      this.pad = pad;
    } else {
      this.pad = null;
    }
    // 键盘方向
    const k = this.state;
    if (!this.usingPad || (mx === 0 && my === 0)) {
      const kx = (k.right.down ? 1 : 0) - (k.left.down ? 1 : 0);
      const ky = (k.up.down ? 1 : 0) - (k.down.down ? 1 : 0);
      if (kx !== 0 || ky !== 0) {
        mx = kx;
        my = ky;
        this.usingPad = false;
      }
    }
    // 测试/机器人注入
    for (const a in this.injected) {
      if (this.injected[a]) raw[a] = true;
    }
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    if (this.moveOverride) {
      mx = this.moveOverride.x;
      my = this.moveOverride.y;
    }
    this.moveX = this.enabled ? mx : 0;
    this.moveY = this.enabled ? my : 0;
    this.lookDX = this.enabled ? this.mouseDX * this.sensitivity : 0;
    this.lookDY = this.enabled ? this.mouseDY * this.sensitivity * (this.invertY ? -1 : 1) : 0;
    this.lookRX = this.enabled ? this.lookRX : 0;
    this.lookRY = this.enabled ? this.lookRY * (this.invertY ? -1 : 1) : 0;
    this.mouseDX = 0;
    this.mouseDY = 0;

    // 边沿
    for (const a in this.state) {
      const st = this.state[a];
      const nowDown = !!raw[a];
      st.pressed = nowDown && !st.down;
      st.released = !nowDown && st.down;
      st.down = nowDown;
      if (st.pressed) {
        st.pressedAt = now;
        st.heldFor = 0;
      }
      if (nowDown) st.heldFor += dt;
      else st.heldFor = 0;
    }
    for (const a in this.oneShot) {
      const st = this.state[a];
      if (st) {
        st.pressed = true;
        st.pressedAt = now;
      }
    }
    this.oneShot = {};
  }

  down(a) {
    return this.state[a].down;
  }
  pressed(a) {
    return this.state[a].pressed;
  }
  released(a) {
    return this.state[a].released;
  }
  heldFor(a) {
    return this.state[a].heldFor;
  }
  /** 输入缓冲：最近 window 秒内按过该动作且尚未被消费 */
  buffered(a, window = 0.22) {
    return performance.now() / 1000 - this.state[a].pressedAt <= window;
  }
  consume(a) {
    this.state[a].pressedAt = -1e9;
  }
  /** 触发一个一次性的动作（机器人/测试用） */
  tap(a) {
    this.oneShot[a] = true;
  }
  hold(a, on = true) {
    this.injected[a] = on;
  }
  setMove(x, y) {
    this.moveOverride = x === null ? null : { x: clamp(x, -1, 1), y: clamp(y, -1, 1) };
  }

  rumble(strong = 0.5, weak = 0.5, ms = 120) {
    const p = this.pad;
    if (!p || !this.usingPad) return;
    try {
      if (p.vibrationActuator && p.vibrationActuator.playEffect) {
        p.vibrationActuator.playEffect('dual-rumble', {
          duration: ms,
          strongMagnitude: clamp(strong, 0, 1),
          weakMagnitude: clamp(weak, 0, 1),
        });
      }
    } catch (e) {
      /* 不支持震动 */
    }
  }

  /** 手机震动反馈：只在手机模式且设置里开着时震（navigator.vibrate 在 iOS 上没有，忽略即可） */
  vibrate(ms = 30) {
    if (!this.touchMode || !this.haptic) return;
    if (typeof navigator === 'undefined' || !navigator.vibrate) return;
    try {
      navigator.vibrate(ms);
    } catch (e) {
      /* 忽略 */
    }
  }
}
