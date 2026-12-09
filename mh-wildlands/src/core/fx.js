// 特效：粒子（加色/普通两种混合）、武器拖尾、冲击环、瞬时光源
import * as THREE from 'three';
import { rand, lerp, clamp } from './utils.js';

const P_VERT = /* glsl */ `
attribute vec4 aColor;
attribute float aSize;
varying vec4 vColor;
uniform float uScale;
#include <common>
#include <fog_pars_vertex>
void main() {
  vColor = aColor;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  gl_PointSize = aSize * uScale / max(0.1, -mvPosition.z);
  #include <fog_vertex>
}`;

const P_FRAG = /* glsl */ `
varying vec4 vColor;
#include <common>
#include <fog_pars_fragment>
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c);
  float a = smoothstep(0.5, 0.12, d);
  if (a <= 0.002) discard;
  gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef USE_FOG
    #ifdef ADDITIVE
      gl_FragColor.rgb *= 1.0 - smoothstep(40.0, 140.0, vFogDepth);
    #else
      #include <fog_fragment>
    #endif
  #endif
}`;

class ParticleSystem {
  constructor(scene, cap, additive) {
    this.cap = cap;
    this.head = 0;
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 4);
    this.size = new Float32Array(cap);
    this.vel = new Float32Array(cap * 3);
    this.life = new Float32Array(cap);
    this.maxLife = new Float32Array(cap);
    this.grav = new Float32Array(cap);
    this.drag = new Float32Array(cap);
    this.s0 = new Float32Array(cap);
    this.s1 = new Float32Array(cap);
    this.c0 = new Float32Array(cap * 3);
    this.c1 = new Float32Array(cap * 3);
    this.a0 = new Float32Array(cap);
    this.gy = new Float32Array(cap);
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3);
    this.aCol = new THREE.BufferAttribute(this.col, 4);
    this.aSize = new THREE.BufferAttribute(this.size, 1);
    this.aPos.setUsage(THREE.DynamicDrawUsage);
    this.aCol.setUsage(THREE.DynamicDrawUsage);
    this.aSize.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('aColor', this.aCol);
    geo.setAttribute('aSize', this.aSize);
    this.uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uScale: { value: 600 } }]);
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: P_VERT,
      fragmentShader: P_FRAG,
      transparent: true,
      depthWrite: false,
      fog: !additive,
      defines: additive ? { ADDITIVE: 1 } : {},
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = additive ? 6 : 5;
    scene.add(this.points);
  }

  spawn(x, y, z, vx, vy, vz, life, s0, s1, c0, c1, alpha, grav, drag, gy) {
    const i = this.head;
    this.head = (this.head + 1) % this.cap;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.s0[i] = s0;
    this.s1[i] = s1;
    this.c0[i * 3] = c0.r;
    this.c0[i * 3 + 1] = c0.g;
    this.c0[i * 3 + 2] = c0.b;
    this.c1[i * 3] = c1.r;
    this.c1[i * 3 + 1] = c1.g;
    this.c1[i * 3 + 2] = c1.b;
    this.a0[i] = alpha;
    this.grav[i] = grav;
    this.drag[i] = drag;
    this.gy[i] = gy;
  }

  update(dt) {
    const { cap, pos, vel, life, maxLife, size, col } = this;
    for (let i = 0; i < cap; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt;
      if (life[i] <= 0) {
        size[i] = 0;
        col[i * 4 + 3] = 0;
        continue;
      }
      const t = 1 - life[i] / maxLife[i];
      const i3 = i * 3;
      vel[i3 + 1] -= this.grav[i] * dt;
      const dr = Math.max(0, 1 - this.drag[i] * dt);
      vel[i3] *= dr;
      vel[i3 + 1] *= dr;
      vel[i3 + 2] *= dr;
      pos[i3] += vel[i3] * dt;
      pos[i3 + 1] += vel[i3 + 1] * dt;
      pos[i3 + 2] += vel[i3 + 2] * dt;
      if (this.grav[i] > 0 && pos[i3 + 1] < this.gy[i]) {
        life[i] = 0;
        size[i] = 0;
        col[i * 4 + 3] = 0;
        continue;
      }
      size[i] = lerp(this.s0[i], this.s1[i], t);
      const i4 = i * 4;
      col[i4] = lerp(this.c0[i3], this.c1[i3], t);
      col[i4 + 1] = lerp(this.c0[i3 + 1], this.c1[i3 + 1], t);
      col[i4 + 2] = lerp(this.c0[i3 + 2], this.c1[i3 + 2], t);
      col[i4 + 3] = this.a0[i] * (1 - t * t);
    }
    this.aPos.needsUpdate = true;
    this.aCol.needsUpdate = true;
    this.aSize.needsUpdate = true;
  }
}

const _c0 = new THREE.Color();
const _c1 = new THREE.Color();
const _v = new THREE.Vector3();
const _u = new THREE.Vector3();
const _w = new THREE.Vector3();

/** 武器拖尾丝带 */
export class Trail {
  constructor(scene, color = 0xffffff, max = 40, life = 0.2) {
    this.max = max;
    this.life = life;
    this.pts = []; // {a:Vector3, b:Vector3, age}
    const geo = new THREE.BufferGeometry();
    this.posArr = new Float32Array(max * 2 * 3);
    this.colArr = new Float32Array(max * 2 * 4);
    geo.setAttribute('position', new THREE.BufferAttribute(this.posArr, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colArr, 4));
    const idx = [];
    for (let i = 0; i < max - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    geo.setIndex(idx);
    geo.setDrawRange(0, 0);
    this.color = new THREE.Color(color);
    this.mat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
      fog: false,
    });
    this.mesh = new THREE.Mesh(geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    scene.add(this.mesh);
  }

  setColor(c) {
    this.color.set(c);
  }

  push(a, b) {
    const last = this.pts[0];
    if (last && last.age < 0.05) {
      // 在上一帧与当前帧之间补点，保证低帧率下弧线依然平滑
      for (let k = 1; k <= 2; k++) {
        const u = k / 3;
        this.pts.unshift({ a: last.a.clone().lerp(a, u), b: last.b.clone().lerp(b, u), age: last.age * (1 - u) });
      }
    }
    this.pts.unshift({ a: a.clone(), b: b.clone(), age: 0 });
    while (this.pts.length > this.max) this.pts.pop();
  }

  update(dt) {
    const pts = this.pts;
    for (const p of pts) p.age += dt;
    while (pts.length && pts[pts.length - 1].age > this.life) pts.pop();
    const n = pts.length;
    const c = this.color;
    for (let i = 0; i < n; i++) {
      const p = pts[i];
      const o = i * 6;
      this.posArr[o] = p.a.x;
      this.posArr[o + 1] = p.a.y;
      this.posArr[o + 2] = p.a.z;
      this.posArr[o + 3] = p.b.x;
      this.posArr[o + 4] = p.b.y;
      this.posArr[o + 5] = p.b.z;
      const al = clamp(1 - p.age / this.life, 0, 1);
      const k = i * 8;
      // 根部更透明，刃尖更亮
      this.colArr[k] = c.r * 0.5;
      this.colArr[k + 1] = c.g * 0.5;
      this.colArr[k + 2] = c.b * 0.5;
      this.colArr[k + 3] = al * 0.25;
      this.colArr[k + 4] = c.r;
      this.colArr[k + 5] = c.g;
      this.colArr[k + 6] = c.b;
      this.colArr[k + 7] = al * 0.95;
    }
    const geo = this.mesh.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.setDrawRange(0, n > 1 ? (n - 1) * 6 : 0);
  }

  clear() {
    this.pts.length = 0;
    this.mesh.geometry.setDrawRange(0, 0);
  }
}

export class FX {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.add = new ParticleSystem(scene, 3200, true);
    this.alpha = new ParticleSystem(scene, 2600, false);
    this.rings = [];
    const ringGeo = new THREE.RingGeometry(0.82, 1, 48);
    ringGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
          fog: false,
        })
      );
      m.visible = false;
      m.renderOrder = 4;
      scene.add(m);
      this.rings.push({ mesh: m, t: 0, dur: 0, r0: 0, r1: 0, a: 1 });
    }
    this.lights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 30, 2);
      scene.add(l);
      this.lights.push({ light: l, t: 0, dur: 0, i0: 0 });
    }
    this._fireAcc = 0;
  }

  setViewport(heightPx, fovDeg) {
    const s = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360));
    this.add.uniforms.uScale.value = s;
    this.alpha.uniforms.uScale.value = s;
  }

  update(dt) {
    this.add.update(dt);
    this.alpha.update(dt);
    for (const r of this.rings) {
      if (!r.mesh.visible) continue;
      r.t += dt;
      const u = r.t / r.dur;
      if (u >= 1) {
        r.mesh.visible = false;
        continue;
      }
      const e = 1 - (1 - u) * (1 - u);
      const s = lerp(r.r0, r.r1, e);
      r.mesh.scale.set(s, 1, s);
      r.mesh.material.opacity = r.a * (1 - u);
    }
    for (const l of this.lights) {
      if (l.t >= l.dur) {
        l.light.intensity = 0;
        continue;
      }
      l.t += dt;
      l.light.intensity = l.i0 * clamp(1 - l.t / l.dur, 0, 1);
    }
  }

  // ---------- 基础发射 ----------
  emit(o) {
    const sys = o.additive ? this.add : this.alpha;
    const n = o.count || 1;
    _c0.set(o.color !== undefined ? o.color : 0xffffff);
    _c1.set(o.colorEnd !== undefined ? o.colorEnd : o.color !== undefined ? o.color : 0xffffff);
    const sp = o.speed || [0, 0];
    const lf = o.life || [0.5, 1];
    const sz = o.size || [0.2, 0.4];
    const sizeEnd = o.sizeEnd !== undefined ? o.sizeEnd : 0;
    const alpha = o.alpha !== undefined ? o.alpha : 1;
    const grav = o.gravity || 0;
    const drag = o.drag || 0;
    const spread = o.spread !== undefined ? o.spread : Math.PI;
    const gy = this.world ? this.world.heightAt(o.pos.x, o.pos.z) : -1e9;
    for (let i = 0; i < n; i++) {
      // 在以 dir 为轴、半角 spread 的圆锥内随机取方向
      if (o.dir) {
        _v.copy(o.dir).normalize();
      } else {
        _v.set(0, 1, 0);
      }
      if (spread >= Math.PI) {
        const u = Math.random() * 2 - 1;
        const a = Math.random() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        _u.set(s * Math.cos(a), u, s * Math.sin(a));
      } else {
        const a = Math.random() * Math.PI * 2;
        const z = Math.random() * (1 - Math.cos(spread)) + Math.cos(spread);
        const r = Math.sqrt(1 - z * z);
        _u.set(r * Math.cos(a), r * Math.sin(a), z);
        // 把 +Z 轴对齐到 _v
        _w.set(0, 0, 1);
        _w.cross(_v);
        if (_w.lengthSq() < 1e-8) _w.set(1, 0, 0);
        _w.normalize();
        const ang = Math.acos(clamp(_v.dot(new THREE.Vector3(0, 0, 1)), -1, 1));
        _u.applyAxisAngle(_w, ang);
      }
      const s = rand(sp[0], sp[1]);
      const jitter = o.radius || 0;
      sys.spawn(
        o.pos.x + (Math.random() - 0.5) * jitter,
        o.pos.y + (Math.random() - 0.5) * jitter,
        o.pos.z + (Math.random() - 0.5) * jitter,
        _u.x * s,
        _u.y * s,
        _u.z * s,
        rand(lf[0], lf[1]),
        rand(sz[0], sz[1]),
        rand(sz[0], sz[1]) * sizeEnd,
        _c0,
        _c1,
        alpha,
        grav,
        drag,
        gy
      );
    }
  }

  // ---------- 预设 ----------
  sparks(pos, dir, n = 14, color = 0xffd27a, power = 1) {
    this.emit({
      pos,
      dir,
      spread: 0.9,
      count: n,
      speed: [5 * power, 16 * power],
      life: [0.12, 0.4],
      size: [0.07, 0.18],
      sizeEnd: 0.1,
      color: 0xfff3c4,
      colorEnd: color,
      additive: true,
      gravity: 18,
      drag: 1.2,
    });
  }

  blood(pos, dir, n = 12, color = 0xc8181e, power = 1) {
    this.emit({
      pos,
      dir,
      spread: 0.8,
      count: n,
      speed: [3 * power, 11 * power],
      life: [0.25, 0.6],
      size: [0.1, 0.26],
      sizeEnd: 0.4,
      color,
      colorEnd: 0x5a0a0c,
      alpha: 0.95,
      gravity: 20,
      drag: 0.8,
    });
  }

  flash(pos, color = 0xfff1c0, size = 2.2, life = 0.11) {
    this.emit({ pos, count: 1, speed: [0, 0], life: [life, life], size: [size, size], sizeEnd: 1.8, color, additive: true });
  }

  dust(pos, n = 8, scale = 1, color = 0xb8a888) {
    this.emit({
      pos,
      count: n,
      radius: 0.6 * scale,
      dir: new THREE.Vector3(0, 1, 0),
      spread: 1.2,
      speed: [0.5 * scale, 2.6 * scale],
      life: [0.5, 1.2],
      size: [0.5 * scale, 1.1 * scale],
      sizeEnd: 2.6,
      color,
      colorEnd: 0x8f8672,
      alpha: 0.42,
      gravity: -0.4,
      drag: 2.2,
    });
  }

  groundSlam(pos, radius = 5) {
    _v.copy(pos);
    _v.y += 0.2;
    this.dust(_v, 26, radius * 0.45);
    this.emit({
      pos: _v,
      count: 22,
      dir: new THREE.Vector3(0, 1, 0),
      spread: 1.1,
      speed: [3, 10],
      life: [0.4, 0.9],
      size: [0.12, 0.3],
      sizeEnd: 0.3,
      color: 0x6f6658,
      colorEnd: 0x4a443a,
      alpha: 0.9,
      gravity: 22,
      drag: 0.5,
    });
    this.ring(pos, 0.8, radius, 0.45, 0xffe2b0, 0.7);
  }

  debris(pos, n = 16, color = 0x8a8478) {
    this.emit({
      pos,
      count: n,
      dir: new THREE.Vector3(0, 1, 0),
      spread: 1.3,
      speed: [4, 12],
      life: [0.5, 1.1],
      size: [0.14, 0.34],
      sizeEnd: 0.5,
      color,
      colorEnd: 0x4f4a42,
      alpha: 1,
      gravity: 24,
      drag: 0.4,
    });
  }

  fire(pos, dir, n = 6, scale = 1, spread = 0.5) {
    this.emit({
      pos,
      dir,
      spread,
      count: n,
      speed: [2 * scale, 7 * scale],
      life: [0.25, 0.6],
      size: [0.5 * scale, 1.1 * scale],
      sizeEnd: 2.2,
      color: 0xffd070,
      colorEnd: 0xd0280a,
      additive: true,
      alpha: 0.85,
      gravity: -3,
      drag: 1.5,
      radius: 0.3 * scale,
    });
  }

  smoke(pos, n = 4, scale = 1, color = 0x3a3632) {
    this.emit({
      pos,
      count: n,
      dir: new THREE.Vector3(0, 1, 0),
      spread: 0.8,
      speed: [0.5, 2.2],
      life: [0.8, 1.8],
      size: [0.6 * scale, 1.2 * scale],
      sizeEnd: 3,
      color,
      colorEnd: 0x1c1a18,
      alpha: 0.45,
      gravity: -1.2,
      drag: 1,
      radius: 0.5 * scale,
    });
  }

  splash(pos, n = 12, scale = 1) {
    this.emit({
      pos,
      count: n,
      dir: new THREE.Vector3(0, 1, 0),
      spread: 0.9,
      speed: [2 * scale, 6 * scale],
      life: [0.3, 0.7],
      size: [0.1, 0.24],
      sizeEnd: 0.4,
      color: 0xdff4ff,
      colorEnd: 0x9fc8e0,
      alpha: 0.8,
      gravity: 16,
      drag: 0.5,
    });
  }

  leaves(pos, n = 10) {
    this.emit({
      pos,
      count: n,
      dir: new THREE.Vector3(0, 1, 0),
      spread: 1.4,
      speed: [1, 4],
      life: [1.0, 2.2],
      size: [0.12, 0.22],
      sizeEnd: 0.8,
      color: 0x6fa23c,
      colorEnd: 0x4a7a2a,
      alpha: 0.9,
      gravity: 2.5,
      drag: 1.6,
      radius: 1.2,
    });
  }

  zzz(pos) {
    this.emit({
      pos,
      count: 1,
      dir: new THREE.Vector3(0.3, 1, 0),
      spread: 0.2,
      speed: [1.2, 1.6],
      life: [1.4, 1.6],
      size: [0.35, 0.45],
      sizeEnd: 2.2,
      color: 0xcfe6ff,
      colorEnd: 0x8fb8ff,
      additive: true,
      alpha: 0.8,
      gravity: -0.5,
      drag: 0.5,
    });
  }

  /** 口水：怪物疲惫时从嘴边滴下来（往下落的小水珠） */
  drool(pos) {
    this.emit({
      pos,
      count: 1,
      dir: new THREE.Vector3(0, 0.1, 1),
      spread: 0.12,
      speed: [0.4, 0.8],
      life: [0.9, 1.2],
      size: [0.1, 0.14],
      sizeEnd: 0.6,
      color: 0xa8d8b0,
      colorEnd: 0x7fb890,
      alpha: 0.85,
      gravity: -5.5,
      drag: 0.1,
    });
  }

  shockSparks(pos, n = 20) {
    this.emit({
      pos,
      count: n,
      spread: Math.PI,
      speed: [3, 12],
      life: [0.1, 0.35],
      size: [0.08, 0.2],
      sizeEnd: 0.1,
      color: 0xe8f6ff,
      colorEnd: 0x58a8ff,
      additive: true,
      gravity: 4,
      drag: 2,
    });
  }

  campfire(pos, dt) {
    this._fireAcc += dt * 34;
    while (this._fireAcc >= 1) {
      this._fireAcc -= 1;
      this.emit({
        pos,
        count: 1,
        dir: new THREE.Vector3(0, 1, 0),
        spread: 0.35,
        speed: [0.8, 2.2],
        life: [0.35, 0.75],
        size: [0.45, 0.85],
        sizeEnd: 0.25,
        color: 0xffc860,
        colorEnd: 0xd83a0c,
        additive: true,
        alpha: 0.8,
        gravity: -1.5,
        drag: 0.8,
        radius: 0.45,
      });
      if (Math.random() < 0.12) {
        this.emit({
          pos,
          count: 1,
          dir: new THREE.Vector3(0, 1, 0),
          spread: 0.5,
          speed: [2, 5],
          life: [0.6, 1.3],
          size: [0.05, 0.1],
          sizeEnd: 0.2,
          color: 0xffd890,
          colorEnd: 0xff6a20,
          additive: true,
          gravity: -1,
          drag: 0.6,
        });
      }
      if (Math.random() < 0.1) this.smoke(_v.copy(pos).setY(pos.y + 1.0), 1, 0.8, 0x55504a);
    }
  }

  ring(pos, r0, r1, dur = 0.4, color = 0xffffff, alpha = 0.8) {
    let best = this.rings[0];
    for (const r of this.rings) {
      if (!r.mesh.visible) {
        best = r;
        break;
      }
      if (r.t / r.dur > best.t / best.dur) best = r;
    }
    best.mesh.visible = true;
    best.mesh.position.set(pos.x, pos.y + 0.15, pos.z);
    best.mesh.material.color.set(color);
    best.t = 0;
    best.dur = dur;
    best.r0 = r0;
    best.r1 = r1;
    best.a = alpha;
    best.mesh.scale.set(r0, 1, r0);
    best.mesh.material.opacity = alpha;
  }

  light(pos, color = 0xffe0a0, intensity = 60, dur = 0.18) {
    let best = this.lights[0];
    for (const l of this.lights) {
      if (l.t >= l.dur) {
        best = l;
        break;
      }
    }
    best.light.color.set(color);
    best.light.position.copy(pos);
    best.i0 = intensity;
    best.light.intensity = intensity;
    best.t = 0;
    best.dur = dur;
  }
}
