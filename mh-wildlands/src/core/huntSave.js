// 断点只记录可序列化的游戏状态。位置用地表坐标，避免读档时角色悬空。
import { clamp } from './utils.js';
import { MATERIALS, SPIRIT } from '../data/data.js';

const value = (v, fallback, max = Infinity, min = 0) => Number.isFinite(v) ? clamp(v, min, max) : fallback;
const locationOf = (p) => ({ x: p.x, z: p.z });
const validPoint = (p) => Number.isFinite(p?.x) && Number.isFinite(p.z) && Math.hypot(p.x, p.z) < 220;

function place(world, actor, data) {
  if (!validPoint(data)) return;
  actor.pos.set(data.x, world.heightAt(data.x, data.z), data.z);
  actor.yaw = value(data.yaw, actor.yaw, Infinity, -Infinity);
}

function monsterSnapshot(m) {
  const tail = m.tailPiece;
  return {
    id: m.id, ...locationOf(m.pos), yaw: m.yaw, hp: m.hp, stamina: m.stamina,
    state: m.state, stateT: m.stateT, rageT: m.rageT, rageAcc: m.rageAcc, flinchAcc: m.flinchAcc,
    tiredT: m.tiredT, fled: m.fled, hunger: m.hunger, feedingT: m.feedingT, foodTarget: m.foodTarget,
    tranqN: m.tranqN, carves: m.carves, partHp: { ...m.partHp }, broken: { ...m.broken },
    tail: tail && { ...locationOf(tail.pos), yaw: tail.mesh.rotation.y, carves: tail.carves },
  };
}

export function snapshot(g) {
  const h = g.hunter;
  const items = {};
  for (const it of h.items) if (Number.isFinite(it.count)) items[it.id] = it.count;
  return {
    q: g.quest.id, t: g.huntTime, remaining: g.questTime, faints: g.faints, respawn: g.respawnT,
    phase: g.phase, phaseT: g.phaseT, reason: g.phase === 'fail' ? g.failReason : undefined,
    mats: { ...g.huntMats }, items,
    hunter: {
      ...locationOf(h.pos), yaw: h.yaw, hp: h.hp, stamina: h.stamina, healPool: h.healPool,
      weapon: h.tier.id, sharp: h.sharp, drawn: h.drawn, demon: h.demon,
      spirit: h.spirit, spiritLv: h.spiritLv, spiritT: h.spiritT, itemIdx: h.itemIdx,
    },
    monsters: g.monsters.map(monsterSnapshot),
    gathered: g.world.berries.filter(patch => !patch.mesh.visible).map(patch => patch.id),
    traps: g.combat.traps.filter(t => !t.used).map(t => ({ ...locationOf(t.pos), t: t.t })),
  };
}

// 恢复持续状态。瞬时攻击回到对峙，避免玩家在读档的第一帧吃到未显示前摇的攻击。
const states = new Set(['idle', 'sleep', 'flee', 'return', 'trapped', 'tranq', 'topple', 'stagger',
  'flinch', 'tired', 'seek', 'feed', 'dead', 'captured', 'combat']);

function restoreMonster(m, data) {
  if (data?.id !== m.id) return;
  place(m.world, m, data);
  m.hp = value(data.hp, m.hp, m.maxHp);
  m.stamina = value(data.stamina, m.stamina, m.maxStamina);
  m.state = m.hp === 0 ? 'dead' : states.has(data.state) ? data.state : 'combat';
  m.stateT = m.state === data.state ? value(data.stateT, 0) : 0;
  for (const key of ['rageAcc', 'rageT', 'tiredT', 'flinchAcc', 'feedingT', 'hunger', 'tranqN', 'carves']) {
    m[key] = value(data[key], m[key]);
  }
  m.fled = !!data.fled;
  m.enraged = m.rageT > 0 && m.alive;
  if (validPoint(data.foodTarget)) m.foodTarget = locationOf(data.foodTarget);
  for (const part of Object.keys(m.partHp)) {
    m.partHp[part] = value(data.partHp?.[part], m.partHp[part], m.partHp[part]);
    m.broken[part] = !!data.broken?.[part];
  }
  if (m.broken.head) m.body.breakHorns();
  if (m.broken.tail && validPoint(data.tail)) {
    m.attachTailPiece(data.tail, value(data.tail.yaw, 0, Infinity, -Infinity), value(data.tail.carves, 0, 1));
  }
  m.refreshPose();
}

export function restoreSnapshot(g, data, maxFaints) {
  g.huntTime = value(data.t, 0, g.quest.time);
  g.questTime = value(data.remaining, g.quest.time - g.huntTime, g.quest.time);
  g.faints = Math.trunc(value(data.faints, 0, maxFaints));
  if (data.phase === 'clear' || data.phase === 'fail') {
    g.phase = data.phase;
    g.phaseT = value(data.phaseT, 0, 14);
    if (g.phase === 'fail') g.failReason = data.reason;
  }
  for (const id of Object.keys(MATERIALS)) {
    const n = value(data.mats?.[id], 0);
    if (n) g.huntMats[id] = n;
  }
  const h = g.hunter;
  for (const it of h.items) {
    if (it.count !== Infinity) it.count = value(data.items?.[it.id], it.count);
  }
  const saved = data.hunter;
  if (saved) {
    place(g.world, h, saved);
    h.hp = value(saved.hp, h.hp, h.maxHp);
    h.stamina = value(saved.stamina, h.stamina, h.maxStamina, -15);
    h.healPool = value(saved.healPool, 0, h.maxHp);
    h.itemIdx = Math.trunc(value(saved.itemIdx, 0, h.items.length - 1));
    if (saved.weapon === h.tier.id) {
      h.sharp = value(saved.sharp, h.sharp, h.sharpMax);
      h.drawn = !!saved.drawn;
      h.demon = h.dual && !!saved.demon;
      h.spirit = value(saved.spirit, 0, 1);
      h.spiritLv = Math.trunc(value(saved.spiritLv, 0, 3));
      h.spiritT = value(saved.spiritT, 0, SPIRIT.time[h.spiritLv]);
      h.spiritMul = SPIRIT.mul[h.spiritLv];
      h._refreshTrail();
    }
    if (h.hp === 0) {
      h.state = 'faint';
      g.respawnT = value(data.respawn, 0.1, 3.4, 0.01);
    }
    g.cam.snap(h);
  }
  g.monsters.forEach((m, i) => restoreMonster(m, data.monsters?.[i]));
  if (Array.isArray(data.traps)) {
    for (const t of data.traps) if (validPoint(t)) g.combat.addTrap(t, value(t.t, 0, 100));
  }
}
