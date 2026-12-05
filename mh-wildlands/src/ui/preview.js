// 铁匠铺的 3D 预览：独立的小渲染器，转着圈显示当前装备，换一件当场就能看到
import * as THREE from 'three';
import { HunterRig } from '../entities/hunterRig.js';
import { WEAPON_TYPES, WEAPON_TIERS, ARMOR_TIERS } from '../data/data.js';

export class GearPreview {
  constructor(host, { width = 300, height = 400 } = {}) {
    this.host = host;
    this.alive = true;
    this.rot = 0.6;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    host.appendChild(canvas);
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

    this._tick = this._tick.bind(this);
    this._raf = requestAnimationFrame(this._tick);
  }

  /** 换装：武器类型 / 武器档位 / 护甲档位；pv 非空表示"只是预览，没真装备" */
  setGear(type, tier, armor, pv = null) {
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
    this.rot += 0.006;
    this.rig.root.rotation.y = this.rot;
    this.rig.updateFx(1 / 60);
    this.renderer.render(this.scene, this.camera);
    this._raf = requestAnimationFrame(this._tick);
  }

  dispose() {
    this.alive = false;
    cancelAnimationFrame(this._raf);
    this.rig.root.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
    });
    this.renderer.dispose();
    const c = this.renderer.domElement;
    if (c && c.parentNode) c.parentNode.removeChild(c);
  }
}
