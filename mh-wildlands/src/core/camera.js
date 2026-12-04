// 相机：越肩环绕、锁定、贴地防穿、创伤式震动、FOV 冲击
import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp } from './utils.js';

const _des = new THREE.Vector3();
const _look = new THREE.Vector3();

export class CameraRig {
  constructor(camera, world) {
    this.camera = camera;
    this.world = world;
    this.yaw = Math.PI;
    this.pitch = 0.26;
    this.dist = 6.4;
    this.focus = new THREE.Vector3();
    this.trauma = 0;
    this.shakeScale = 1;
    this.fovBase = 58;
    this.fovKick = 0;
    this.fov = 58;
    this.locked = null;
    this.time = 0;
    this.side = 0;
  }

  get camYaw() {
    return this.yaw;
  }

  snap(hunter) {
    this.yaw = hunter.yaw;
    this.pitch = 0.26;
    this.focus.set(hunter.pos.x, hunter.pos.y + 1.55, hunter.pos.z);
    this._place(0.016, hunter);
  }

  shake(a) {
    this.trauma = Math.min(1, this.trauma + a);
  }

  shakeAt(pos, power) {
    const d = this.camera.position.distanceTo(pos);
    this.shake(power * clamp(1 - d / 45, 0, 1));
  }

  kick(a) {
    this.fovKick = Math.max(this.fovKick, a);
  }

  update(dt, hunter, input) {
    this.time += dt;
    const sens = 0.0023;
    this.yaw -= input.lookDX * sens + input.lookRX * 2.7 * dt;
    this.pitch += input.lookDY * sens + input.lookRY * 1.9 * dt;

    let wantDist = 6.2;
    let fx = hunter.pos.x;
    let fy = hunter.pos.y + 1.55;
    let fz = hunter.pos.z;
    const t = this.locked;
    if (t && t.targetable) {
      const tp = t.aimPoint;
      const dx = tp.x - hunter.pos.x;
      const dz = tp.z - hunter.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.6) {
        const want = Math.atan2(dx, dz);
        // 鼠标仍可微调；偏离越大拉回越快
        const off = Math.abs(Math.atan2(Math.sin(this.yaw - want), Math.cos(this.yaw - want)));
        this.yaw = dampAngle(this.yaw, want, off > 0.5 ? 6 : 2.2, dt);
      }
      const elev = Math.atan2(tp.y - fy, Math.max(1.5, d));
      const wantPitch = clamp(0.3 - elev * 0.75, -0.12, 0.62);
      this.pitch = damp(this.pitch, wantPitch, 3, dt);
      wantDist = 6.2 + t.S * 1.7 + (d < 5 ? 1.4 : 0);
      // 焦点略微偏向怪物，但偏移量要有上限，否则猎人会跑出画面
      const k = Math.min(d * 0.22, 2.2) / Math.max(d, 1e-3);
      fx = lerp(fx, tp.x, k);
      fz = lerp(fz, tp.z, k);
      fy += clamp((tp.y - fy) * 0.12, -0.8, 1.4);
    } else if (t) {
      this.locked = null;
    }
    this.pitch = clamp(this.pitch, -0.3, 1.15);
    if (hunter.sprinting) wantDist += 0.5;
    this.dist = damp(this.dist, wantDist, 4, dt);
    this.focus.x = damp(this.focus.x, fx, 14, dt);
    this.focus.y = damp(this.focus.y, fy, 10, dt);
    this.focus.z = damp(this.focus.z, fz, 14, dt);
    this._place(dt, hunter);

    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    this.fovKick = damp(this.fovKick, 0, 6, dt);
    const fovT = this.fovBase + (hunter.sprinting ? 4 : 0) + this.fovKick;
    this.fov = damp(this.fov, fovT, 9, dt);
    if (Math.abs(this.camera.fov - this.fov) > 0.01) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }

  _place(dt, hunter) {
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    _des.set(this.focus.x - Math.sin(this.yaw) * cp * this.dist, this.focus.y + sp * this.dist, this.focus.z - Math.cos(this.yaw) * cp * this.dist);
    const k = this.world.cameraClip(this.focus, _des, 0.5);
    const cam = this.camera;
    cam.position.lerpVectors(this.focus, _des, k);
    const gy = this.world.heightAt(cam.position.x, cam.position.z) + 0.55;
    if (cam.position.y < gy) cam.position.y = gy;
    // 震动
    const s = this.trauma * this.trauma * this.shakeScale;
    if (s > 0.0005) {
      const tt = this.time;
      cam.position.x += (Math.sin(tt * 61.3) + Math.sin(tt * 37.7 + 1.3)) * 0.11 * s;
      cam.position.y += (Math.sin(tt * 53.1 + 2.1) + Math.sin(tt * 29.9)) * 0.11 * s;
      cam.position.z += (Math.sin(tt * 47.3 + 0.7) + Math.sin(tt * 71.1)) * 0.11 * s;
    }
    _look.copy(this.focus);
    _look.y += 0.25;
    cam.lookAt(_look);
    if (s > 0.0005) cam.rotateZ(Math.sin(this.time * 43.7) * 0.035 * s);
  }
}
