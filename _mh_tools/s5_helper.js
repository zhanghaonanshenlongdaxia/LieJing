// 阶段 5 验收用的浏览器端辅助函数（由 s5.cjs 注入页面）
// 冻结逻辑（g.speed=0）后自己摆机位，并统计每帧三角形数与 draw call
(() => {
  const g = window.__mh;
  const ui = document.getElementById('ui');
  if (ui) ui.style.display = 'none';
  g.speed = 0;
  window.__fc = 0;
  (function f() {
    window.__fc++;
    requestAnimationFrame(f);
  })();
  const B = {
    cam(px, py, pz, tx, ty, tz) {
      g.camera.position.set(px, py, pz);
      g.camera.lookAt(tx, ty, tz);
      g.camera.updateMatrixWorld();
      g.world.update(0.016, g.camera.position, g.hunter.pos, g.fx);
    },
    // 开始统计：之后每个渲染帧的三角形/draw call 累加，直到 read()
    stat() {
      const i = g.renderer.info;
      i.autoReset = false;
      i.reset();
      window.__f0 = window.__fc;
      return 1;
    },
    read() {
      const i = g.renderer.info;
      const n = Math.max(1, window.__fc - window.__f0);
      return {
        frames: n,
        tris: Math.round(i.render.triangles / n),
        calls: Math.round(i.render.calls / n),
        geo: i.memory.geometries,
        tex: i.memory.textures,
        errors: g.errors,
      };
    },
    // 把当前任务的第一头怪摆到斗技场中央并定住，镜头对准它
    mon(q, dx, dy, dz) {
      if (g.quest.id !== q) g.startQuest(q);
      const h = g.hunter;
      const m = g.monsters[0];
      const a = m.home;
      m.pos.set(a.x, 0, a.z);
      m.yaw = Math.PI;
      h.pos.set(a.x - 14, 0, a.z - 16);
      h.yaw = 0;
      m._setState('combat');
      m.cool = 999;
      for (let i = 0; i < 24; i++) {
        h.update(0.016, 0);
        m.update(0.016, h);
      }
      g.speed = 0;
      const ap = m.aimPoint;
      B.cam(ap.x + dx, ap.y + dy, ap.z + dz, ap.x, ap.y - 0.6, ap.z);
      return { id: m.id, st: m.state, ap: ap.toArray().map((v) => +v.toFixed(1)), err: g.errors };
    },
    // 头部侧面特写（顺带把嘴张开，看牙齿和口腔）
    head(side = 1, dist = 3, up = 0.9) {
      const m = g.monsters[0];
      const b = m.body;
      const L = m.cfg.headLen;
      const c = b.headBase.clone().addScaledVector(b.headDir, L * 0.55);
      b.jaw.rotation.x = 0.5;
      B.cam(c.x + b.side.x * side * dist, c.y + up, c.z + b.side.z * side * dist, c.x, c.y - 0.1, c.z);
      return { id: m.id };
    },
    // 身体后段（背脊鳞片 / 尾巴）
    back(dx, dy, dz) {
      const m = g.monsters[0];
      const b = m.body;
      B.cam(b.mid.x + dx, b.mid.y + dy, b.mid.z + dz, b.mid.x, b.mid.y, b.mid.z);
      return { id: m.id };
    },
    // 脚爪特写
    foot(dx, dy, dz) {
      const m = g.monsters[0];
      const leg = m.body.legs.find((l) => !l.arm && !l.wing) || m.body.legs[0];
      const p = leg.C;
      B.cam(p.x + dx, p.y + dy, p.z + dz, p.x, p.y, p.z);
      return { id: m.id };
    },
    // 草丛是跟着猎人（而不是镜头）循环铺的，所以拍植被前先把猎人挪到机位旁边
    at(x, z) {
      g.hunter.pos.set(x, 0, z);
      return g.world.heightAt(x, z);
    },
    grass() {
      const a = g.world.arenas[0];
      const x = a.x + a.r * 0.75;
      const z = a.z + a.r * 0.2;
      const y = B.at(x, z);
      B.cam(x + 3.2, y + 1.25, z + 3.4, x - 2, y + 0.25, z - 2);
      return { y: +y.toFixed(1) };
    },
    // 斗技场外的草地（草密度最高的地方）
    meadow() {
      const a = g.world.arenas[0];
      const x = a.x + a.r * 1.25;
      const z = a.z + a.r * 0.3;
      const y = B.at(x, z);
      const t = g.world.terrain;
      B.cam(x + 2.5, y + 1.1, z + 2.5, x - 1.5, y + 0.2, z - 1.5);
      return { y: +y.toFixed(1), mask: +t.grassMask(x, z, y, t.slopeAt(x, z)).toFixed(2) };
    },
    // 林下地面（落叶）
    forest() {
      const cs = g.world.flora.colliders;
      let best = null;
      for (const c of cs) {
        if (c.r > 0.25 && c.r < 0.75 && Math.hypot(c.x, c.z) < 150 && (!best || c.r > best.r)) best = c;
      }
      const y = B.at(best.x + 3.5, best.z + 3.0);
      B.cam(best.x + 8.5, y + 2.2, best.z + 7.0, best.x + 3.5, y + 0.1, best.z + 3.0);
      return { r: +best.r.toFixed(2), x: +best.x.toFixed(0), z: +best.z.toFixed(0) };
    },
    canopy() {
      const cs = g.world.flora.colliders;
      let best = null;
      for (const c of cs) {
        if (c.r > 1.8 && Math.hypot(c.x, c.z) < 170 && (!best || c.r > best.r)) best = c;
      }
      const y = g.world.heightAt(best.x, best.z);
      B.cam(best.x + 13, y + 3.0, best.z + 11, best.x, y + 11 * best.r * 0.42, best.z);
      return { r: +best.r.toFixed(2), x: +best.x.toFixed(0), z: +best.z.toFixed(0) };
    },
    vista() {
      g.cam.locked = null;
      const c = g.world.campPos;
      const y = g.world.heightAt(c.x, c.z);
      B.cam(c.x + 18, y + 34, c.z + 40, -20, 6, -40);
      return 1;
    },
    // 锁定怪物并构图：景深会以怪物为焦点
    lock(q, dx, dy, dz) {
      if (g.quest.id !== q) g.startQuest(q);
      const h = g.hunter;
      const m = g.monsters[0];
      const a = m.home;
      m.pos.set(a.x, 0, a.z);
      m.yaw = Math.PI;
      h.pos.set(a.x - 8, 0, a.z - 10);
      h.yaw = 0;
      m._setState('combat');
      m.cool = 999;
      for (let i = 0; i < 24; i++) {
        h.update(0.016, 0);
        m.update(0.016, h);
      }
      g.speed = 0;
      g.cam.locked = m;
      const ap = m.aimPoint;
      B.cam(ap.x + dx, ap.y + dy, ap.z + dz, ap.x, ap.y - 0.4, ap.z);
      return { id: m.id, locked: !!g.cam.locked, dist: +g.camera.position.distanceTo(ap).toFixed(2), err: g.errors };
    },
    // 相机快速转动（运动模糊）
    spin(on) {
      if (on) {
        if (window.__spin) clearInterval(window.__spin);
        window.__spin = setInterval(() => {
          g.cam.yaw += 0.1;
        }, 16);
      } else if (window.__spin) {
        clearInterval(window.__spin);
        window.__spin = null;
      }
      return { spinning: !!window.__spin };
    },
    // 显示 / 隐藏界面（设置面板在 #ui 里，默认被辅助函数藏了）
    ui(on) {
      const e = document.getElementById('ui');
      if (e) e.style.display = on ? '' : 'none';
      return { ui: !!e };
    },
    // 碰撞体（树干 + 岩石）校验和：用来确认树木布局和改动前逐棵一致
    colliders() {
      const cs = g.world.flora.colliders;
      let sum = 0;
      for (const c of cs) sum += c.x * 1.31 + c.z * 2.17 + c.r * 3.73;
      return { count: cs.length, sum: +sum.toFixed(3), trees: g.world.flora.treeCount };
    },
    // 切换画质档并读回各实例化网格的实例数
    quality(name) {
      g.save.options.quality = name;
      g.applyQuality();
      const out = {};
      g.scene.traverse((o) => {
        if (o.isInstancedMesh && o.userData.tag) out[o.userData.tag] = o.count;
      });
      return { q: name, counts: out, err: g.errors };
    },
  };
  window.__b = B;
  return { state: g.state, mon: g.monsters.length, err: g.errors };
})();
