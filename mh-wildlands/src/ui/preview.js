// 铁匠铺的 3D 预览：独立的小渲染器，转着圈显示当前装备，换一件当场就能看到
import * as THREE from 'three';
import { HunterRig } from '../entities/hunterRig.js';
import { WEAPON_TYPES, WEAPON_TIERS, ARMOR_TIERS } from '../data/data.js';
import { clamp } from '../core/utils.js';
import { gearModels, loadModelAssets, MODELS } from '../core/modelAssets.js';

export class GearPreview {
  constructor(host, { width = 300, height = 400 } = {}) {
    this.host = host;
    this.alive = true;
    this.rot = 0.6;
    this.pitch = 0.04; // 相机俯仰
    this.dist = 4.85; // 相机距离（缩放）
    this.auto = true; // 用户一碰就停掉自动转
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    host.appendChild(canvas);
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(30, width / height, 0.1, 40);
    this.camera.position.set(0, 1.2, 4.85);
    this.camera.lookAt(0, 1.0, 0);

    const key = new THREE.DirectionalLight(0xfff1d2, 2.4);
    key.position.set(1.5, 2.6, 2.4);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.left = -1.2;
    key.shadow.camera.right = 1.2;
    key.shadow.camera.top = 2.0;
    key.shadow.camera.bottom = -0.6;
    key.shadow.camera.near = 0.4;
    key.shadow.camera.far = 9;
    key.shadow.bias = -0.001;
    const rim = new THREE.DirectionalLight(0x9fc4ff, 1.0);
    rim.position.set(-2, 1.5, -1.8);
    this.scene.add(key, rim, new THREE.HemisphereLight(0xcfe6ff, 0x40382c, 0.6));

    // 展示台
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 0.68, 0.08, 28),
      new THREE.MeshStandardMaterial({ color: '#2b241b', roughness: 0.92, metalness: 0.05 })
    );
    disc.position.y = -0.04;
    disc.receiveShadow = true;
    this.scene.add(disc);

    this.rig = new HunterRig();
    this.scene.add(this.rig.root);
    this.rig.apply(0);

    this.cap = document.createElement('div');
    this.cap.className = 'cap';
    host.appendChild(this.cap);

    // ---- 交互：拖动旋转、滚轮 / 双指捏合缩放、双击复位 ----
    const ptrs = new Map();
    let pinch0 = 0;
    let dist0 = 0;
    const c = canvas;
    this._onDown = (e) => {
      this.auto = false;
      try { c.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        pinch0 = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        dist0 = this.dist;
      }
      e.preventDefault();
    };
    this._onMove = (e) => {
      const p = ptrs.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
        this.dist = clamp(dist0 * (pinch0 / d), 2.4, 9);
      } else {
        this.rot += dx * 0.012;
        this.pitch = clamp(this.pitch + dy * 0.006, -0.5, 0.95);
      }
      e.preventDefault();
    };
    this._onUp = (e) => { ptrs.delete(e.pointerId); };
    this._onWheel = (e) => {
      this.auto = false;
      this.dist = clamp(this.dist * (1 + Math.sign(e.deltaY) * 0.1), 2.4, 9);
      e.preventDefault();
    };
    this._onDbl = () => { this.rot = 0.6; this.pitch = 0.04; this.dist = 4.85; this.auto = true; };
    c.addEventListener('pointerdown', this._onDown);
    c.addEventListener('pointermove', this._onMove);
    c.addEventListener('pointerup', this._onUp);
    c.addEventListener('pointercancel', this._onUp);
    c.addEventListener('lostpointercapture', this._onUp);
    c.addEventListener('wheel', this._onWheel, { passive: false });
    c.addEventListener('dblclick', this._onDbl);
    c.addEventListener('contextmenu', (e) => e.preventDefault());

    this._tick = this._tick.bind(this);
    this._raf = requestAnimationFrame(this._tick);
  }

  /** 换装：武器类型 / 武器档位 / 护甲档位；pv 非空表示"只是预览，没真装备" */
  async setGear(type, tier, armor, pv = null) {
    const request = this.lastRequest = {};
    const names = gearModels(type, tier, armor);
    if (names.some(name => !MODELS[name])) {
      this.cap.textContent = '正在加载装备…';
      await loadModelAssets(names);
      if (!this.alive || this.lastRequest !== request) return;
    }
    const w = WEAPON_TIERS[type] && WEAPON_TIERS[type][tier];
    this.rig.setWeapon(type, w ? w.id : '');
    this.rig.setWeaponTier(tier);
    this.rig.setArmorTier(armor);
    this.rig.apply(0);
    if (this.cap) {
      const a = ARMOR_TIERS[armor];
      this.cap.textContent = `${WEAPON_TYPES[type].name} · ${w ? w.name : ''} / ${a ? a.name : ''}${pv ? '　（预览）' : ''}`;
      this.cap.classList.toggle('pv', !!pv);
    }
  }

  _tick() {
    if (!this.alive) return;
    if (this.auto) this.rot += 0.006;
    this.rig.root.rotation.y = this.rot;
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    this.camera.position.set(0, 1.0 + sp * this.dist, cp * this.dist);
    this.camera.lookAt(0, 1.0, 0);
    this.rig.updateFx(1 / 60);
    this.renderer.render(this.scene, this.camera);
    this._raf = requestAnimationFrame(this._tick);
  }

  dispose() {
    this.alive = false;
    cancelAnimationFrame(this._raf);
    const c = this.canvas;
    if (c) {
      c.removeEventListener('pointerdown', this._onDown);
      c.removeEventListener('pointermove', this._onMove);
      c.removeEventListener('pointerup', this._onUp);
      c.removeEventListener('pointercancel', this._onUp);
      c.removeEventListener('lostpointercapture', this._onUp);
      c.removeEventListener('wheel', this._onWheel);
      c.removeEventListener('dblclick', this._onDbl);
    }
    this.rig.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    this.renderer.dispose();
    const el = this.renderer.domElement;
    if (el && el.parentNode) el.parentNode.removeChild(el);
  }
}
