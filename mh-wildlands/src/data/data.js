// 游戏数据：锋利度、武器/防具、道具、素材、任务
export const SHARP = [
  { name: '红', color: '#d9534f', mul: 0.5 },
  { name: '橙', color: '#e8893a', mul: 0.75 },
  { name: '黄', color: '#e8c93a', mul: 0.95 },
  { name: '绿', color: '#5fbf5f', mul: 1.0 },
  { name: '蓝', color: '#4a9be8', mul: 1.06 },
  { name: '白', color: '#f2f4f7', mul: 1.12 },
  { name: '紫', color: '#b07be0', mul: 1.2 },
];

// 锋利度条：每把武器有自己的分色分段（bar[i] = 第 i 档颜色的"点数"，下标同 SHARP）。
// 从最高档开始消耗，耗完一档掉到下一档；全耗光就是红刃（最低伤害 + 容易弹刀）。
export function sharpTotal(bar) {
  let s = 0;
  for (const v of bar) s += v;
  return s;
}

/** 当前点数落在哪一档颜色（返回 SHARP 的下标） */
export function sharpLevel(points, bar) {
  const below = [];
  let acc = 0;
  for (let i = 0; i < bar.length; i++) {
    below[i] = acc; // 比第 i 档低的全部点数
    acc += bar[i];
  }
  for (let i = bar.length - 1; i >= 0; i--) if (bar[i] > 0 && points > below[i]) return i;
  return 0;
}

export const WEAPON_TYPES = {
  gs: {
    name: '大剑',
    desc: '蓄力重击。出手慢、伤害极高，真蓄力斩可造成毁灭性打击。',
    first: { attack: 'gs_overhead', special: 'gs_sweep' },
    sharpLoss: 1.2, // 每次命中扣的锋利度点数
    rollCost: 24,
    help: ['左键：蓄力斩（按住蓄力）', '右键：横扫斩', '冲刺中左键：肩撞（霸体）'],
  },
  ls: {
    name: '太刀',
    desc: '攻守兼备。命中积攒气刃槽，释放气刃斩提升练气等级。',
    first: { attack: 'ls1', special: 'sp1' },
    sharpLoss: 0.9,
    rollCost: 20,
    help: ['左键：四段连斩', '右键：气刃斩（消耗气刃槽）', '翻滚中右键：见切斩（反击）'],
  },
  db: {
    name: '双刀',
    desc: '鬼人化后连击如风，但会持续消耗耐力。',
    first: { attack: 'db1', special: 'dbDemon' },
    sharpLoss: 0.7,
    rollCost: 16,
    help: ['左键：六段连斩', '右键：鬼人化开关', '鬼人化中连段后右键：乱舞'],
  },
};

export const WEAPON_TIERS = {
  gs: [
    { id: 'gs1', bar: [0, 0, 20, 35, 0, 0, 0], name: '骨制大剑', atk: 100, cost: 0, mats: {} },
    { id: 'gs2', bar: [0, 0, 20, 40, 10, 0, 0], name: '翠牙大剑', atk: 122, cost: 1200, mats: { jagras_scale: 4, jagras_fang: 3 } },
    { id: 'gs3', bar: [0, 0, 15, 45, 20, 0, 0], name: '暴颚大剑', atk: 146, cost: 3200, mats: { anja_scale: 5, anja_fang: 3 } },
    { id: 'gs4', bar: [0, 0, 10, 45, 30, 10, 0], name: '炎鳞大剑', atk: 172, cost: 6800, mats: { rath_scale: 5, rath_plate: 1 } },
    { id: 'gs5', bar: [0, 0, 10, 40, 35, 20, 10], name: '棘灭大剑', atk: 200, cost: 12000, mats: { nerg_shell: 5, nerg_horn: 2, nerg_gem: 1 } },
  ],
  ls: [
    { id: 'ls1', bar: [0, 0, 25, 40, 0, 0, 0], name: '骨制太刀', atk: 92, cost: 0, mats: {} },
    { id: 'ls2', bar: [0, 0, 20, 45, 15, 0, 0], name: '翠牙太刀', atk: 112, cost: 1200, mats: { jagras_scale: 4, jagras_fang: 3 } },
    { id: 'ls3', bar: [0, 0, 15, 50, 25, 0, 0], name: '暴颚太刀', atk: 134, cost: 3200, mats: { anja_scale: 5, anja_fang: 3 } },
    { id: 'ls4', bar: [0, 0, 10, 50, 35, 10, 0], name: '炎鳞太刀', atk: 158, cost: 6800, mats: { rath_scale: 5, rath_plate: 1 } },
    { id: 'ls5', bar: [0, 0, 10, 45, 40, 25, 15], name: '棘灭太刀', atk: 184, cost: 12000, mats: { nerg_shell: 5, nerg_horn: 2, nerg_gem: 1 } },
  ],
  db: [
    { id: 'db1', bar: [0, 0, 30, 45, 0, 0, 0], name: '骨制双刀', atk: 97, cost: 0, mats: {} },
    { id: 'db2', bar: [0, 0, 25, 50, 15, 0, 0], name: '翠牙双刀', atk: 119, cost: 1200, mats: { jagras_scale: 4, jagras_fang: 3 } },
    { id: 'db3', bar: [0, 0, 20, 55, 30, 0, 0], name: '暴颚双刀', atk: 140, cost: 3200, mats: { anja_scale: 5, anja_fang: 3 } },
    { id: 'db4', bar: [0, 0, 15, 55, 40, 15, 0], name: '炎鳞双刀', atk: 166, cost: 6800, mats: { rath_scale: 5, rath_plate: 1 } },
    { id: 'db5', bar: [0, 0, 10, 50, 50, 30, 20], name: '棘灭双刀', atk: 192, cost: 12000, mats: { nerg_shell: 5, nerg_horn: 2, nerg_gem: 1 } },
  ],
};

export const ARMOR_TIERS = [
  { id: 'a1', name: '猎人皮甲', def: 100, cost: 0, mats: {} },
  { id: 'a2', name: '翠牙铠甲', def: 118, cost: 1500, mats: { jagras_scale: 5, jagras_fang: 2 } },
  { id: 'a3', name: '暴颚铠甲', def: 140, cost: 3600, mats: { anja_scale: 5, anja_fang: 3, anja_plate: 1 } },
  { id: 'a4', name: '炎鳞铠甲', def: 165, cost: 7500, mats: { rath_scale: 6, rath_shell: 3, rath_plate: 1 } },
  { id: 'a5', name: '棘灭铠甲', def: 195, cost: 13000, mats: { nerg_shell: 6, nerg_horn: 2, nerg_gem: 1 } },
];

// 装备品质：1~5 档，决定特效档位（见 entities/hunterRig.js 的 GEAR_FX）
export const QUALITY_NAME = ['', '骨质', '良质', '上质', '名匠', '传说'];
export const GEAR_FX_NAME = ['', '', '微光', '辉光', '余烬', '灵光'];
export const GEAR_SLOTS = ['gs', 'ls', 'db', 'armor'];

/** 槽位 + 档位 → 装备数据 */
export function gearOf(slot, i) {
  return slot === 'armor' ? ARMOR_TIERS[i] : WEAPON_TIERS[slot][i];
}
export function gearId(slot, i) {
  return slot === 'armor' ? ARMOR_TIERS[i].id : WEAPON_TIERS[slot][i].id;
}
export function gearQuality(slot, i) {
  return i + 1;
}

/** 仓库：每个槽位拥有哪些档位（0 档初始装备人人都有） */
export function defaultOwned() {
  return { gs: [0], ls: [0], db: [0], armor: [0] };
}

/**
 * 补齐 / 校正仓库数据：
 *  - 老存档没有 owned：按"已装备档位"推定（旧规则是升档后低档也保留）
 *  - 已装备的档位必须拥有，否则退回最近的拥有档
 */
export function normalizeOwned(save) {
  const d = defaultOwned();
  const o = save.owned && typeof save.owned === 'object' ? save.owned : null;
  const out = {};
  for (const slot of GEAR_SLOTS) {
    const max = slot === 'armor' ? ARMOR_TIERS.length : WEAPON_TIERS[slot].length;
    let list;
    if (o && Array.isArray(o[slot])) list = o[slot].filter((i) => Number.isInteger(i) && i >= 0 && i < max);
    else {
      const cur = slot === 'armor' ? save.armor : save.tier && save.tier[slot];
      list = [];
      for (let i = 0; i <= (cur | 0); i++) list.push(i);
    }
    if (!list.includes(0)) list.push(0);
    out[slot] = [...new Set(list)].sort((a, b) => a - b);
  }
  save.owned = out;
  const fix = (slot, cur) => {
    const list = out[slot];
    if (list.includes(cur)) return cur;
    // 往低档找最近的一件
    let best = list[0];
    for (const i of list) if (i <= cur) best = i;
    return best;
  };
  save.armor = fix('armor', save.armor | 0);
  for (const t of ['gs', 'ls', 'db']) save.tier[t] = fix(t, (save.tier && save.tier[t]) | 0);
  if (!out[save.weapon]) save.weapon = 'gs';
  return save;
}

export function isOwned(save, slot, i) {
  return !!(save.owned && save.owned[slot] && save.owned[slot].includes(i));
}

// 太刀「气刃」：共 4 个等级
//   0 = 普通条（未开刃，显示充能进度）
//   1 = 白条（开刃一级，开始变成太刀形）
//   2 = 黄条（开刃二级）
//   3 = 赤条（开刃三级）
// time：每一级的维持时间（秒）——等级越高掉得越快，维持时间越短
// mul：每一级的伤害倍率——等级越高伤害越高
export const SPIRIT = {
  time: [0, 45, 28, 16],
  hex: ['#fff2d8', '#ffffff', '#f2c63c', '#e0453f'],
  color: [0xfff2d8, 0xffffff, 0xf2c63c, 0xe0453f],
  mul: [1, 1.25, 1.5, 1.85],
};

export const ITEMS = {
  potion: { name: '回复药', desc: '回复约 40 点体力', count: 8, heal: 40, time: 1.3, sfx: 'drink' },
  mega: { name: '回复药·大', desc: '回复约 90 点体力', count: 3, heal: 90, time: 1.3, sfx: 'drink' },
  ration: { name: '携行食料', desc: '回复约 25 点体力，动作更快', count: 5, heal: 25, time: 0.8, sfx: 'eat' },
  whetstone: { name: '砥石', desc: '恢复武器锋利度', count: Infinity, time: 2.0, sfx: 'sharpen' },
  trap: { name: '落穴陷阱', desc: '布置陷阱，困住大型怪物', count: 1, time: 1.0, sfx: 'trap_set' },
  tranq: { name: '捕获用麻醉玉', desc: '令怪物昏睡；配合陷阱即可捕获', count: 3, time: 0.7, sfx: 'throw' },
};
export const ITEM_ORDER = ['potion', 'mega', 'ration', 'whetstone', 'trap', 'tranq'];

export const MATERIALS = {
  jagras_scale: { name: '翠牙龙的鳞', rarity: 1 },
  jagras_fang: { name: '翠牙龙的牙', rarity: 1 },
  jagras_tail: { name: '翠牙龙的尾巴', rarity: 2 },
  anja_scale: { name: '暴颚龙的鳞', rarity: 2 },
  anja_fang: { name: '暴颚龙的牙', rarity: 2 },
  anja_plate: { name: '暴颚龙的逆鳞', rarity: 4 },
  rath_scale: { name: '炎鳞飞龙的鳞', rarity: 3 },
  rath_shell: { name: '炎鳞飞龙的壳', rarity: 3 },
  rath_plate: { name: '炎鳞飞龙的逆鳞', rarity: 4 },
  rath_tail: { name: '炎鳞飞龙的尾巴', rarity: 3 },
  nerg_shell: { name: '棘灭龙的壳', rarity: 4 },
  nerg_horn: { name: '棘灭龙的尖角', rarity: 4 },
  nerg_tail: { name: '棘灭龙的尾巴', rarity: 4 },
  nerg_gem: { name: '棘灭龙的天鳞', rarity: 5 },
};

export const SPECIES_NAME = {
  jagras: '翠牙龙',
  anja: '暴颚龙',
  rath: '炎鳞飞龙',
  nerg: '棘灭龙',
};

// 报酬：基础素材 + 部位破坏/断尾额外素材在结算时追加
export const QUESTS = [
  {
    id: 'q1',
    rank: 1,
    name: '翠牙龙的午后',
    type: 'hunt',
    targets: [{ species: 'jagras', count: 1 }],
    time: 50 * 60,
    money: 600,
    desc: '一头翠牙龙在营地北面的林间空地徘徊。趁它还没发现你，先磨好刀。',
    rewards: { jagras_scale: 3, jagras_fang: 2 },
    arena: 'A',
  },
  {
    id: 'q2',
    rank: 2,
    name: '活捉翠牙龙',
    type: 'capture',
    targets: [{ species: 'jagras', count: 1, capture: true }],
    time: 50 * 60,
    money: 900,
    desc: '先把翠牙龙打弱（血量降到三分之一以下它才钻得出陷阱），再用落穴陷阱困住它，投掷麻醉玉完成捕获。陷阱与麻醉玉可在补给箱补充。',
    rewards: { jagras_scale: 4, jagras_fang: 3, jagras_tail: 1 },
    arena: 'A',
  },
  {
    id: 'q3',
    rank: 3,
    name: '暴颚龙来袭',
    type: 'hunt',
    targets: [{ species: 'anja', count: 1 }],
    time: 50 * 60,
    money: 2600,
    desc: '体型庞大的暴颚龙占据了大湖南岸。它的后腿是弱点，打瘸后会让它倒地。',
    rewards: { anja_scale: 4, anja_fang: 3 },
    arena: 'B',
  },
  {
    id: 'q4',
    rank: 4,
    name: '林海的主人',
    type: 'hunt',
    targets: [{ species: 'rath', count: 1 }],
    time: 50 * 60,
    money: 4800,
    desc: '炎鳞飞龙在东侧的高地筑巢。留意它的火焰吐息与俯冲攻击。',
    rewards: { rath_scale: 4, rath_shell: 3 },
    arena: 'C',
  },
  {
    id: 'q5',
    rank: 5,
    name: '破坏的象征',
    type: 'hunt',
    targets: [{ species: 'nerg', count: 1 }],
    time: 50 * 60,
    money: 9000,
    desc: '古龙种的棘灭龙出现在北方的巢穴。它的尖角会再生，越战越凶。',
    rewards: { nerg_shell: 4, nerg_horn: 2 },
    arena: 'D',
  },
  {
    id: 'q6',
    rank: 6,
    name: '双王的盛宴',
    type: 'hunt',
    targets: [{ species: 'rath', count: 1 }, { species: 'nerg', count: 1 }],
    time: 50 * 60,
    money: 15000,
    desc: '两头霸主同时现身。这是猎人的终极试炼。',
    rewards: { rath_scale: 3, rath_plate: 1, nerg_shell: 3, nerg_gem: 1 },
    arena: 'C',
  },
];

// 可热改的数值 / 文案 / 开关（远程配置会覆盖这里的同名键，远程改错类型会被忽略）
export const TUNE = {
  // 远程配置地址（也可在设置里填，或用 ?cfg= 临时指定）
  // GitHub raw 自带 Access-Control-Allow-Origin: *，游戏直接 fetch 即可
  remoteConfigUrl: 'https://raw.githubusercontent.com/zhanghaonanshenlongdaxia/LieJing/main/taptap_assets/config.json',
  // 猎人
  staminaCost: 0.72, // 招式 / 翻滚耐力消耗系数
  staminaRegen: 46, // 耐力回复（每秒）
  staminaDelay: 0.6, // 出招后多久开始回耐力（秒）
  sharpLossMul: 1, // 锋利度消耗系数
  // 怪物
  monsterStaminaMul: 1, // 怪物耐力消耗系数
  monsterStaminaRegen: 7, // 怪物疲惫时耐力回复（每秒）
  monsterIdleRegen: 5, // 怪物待机时耐力回复（每秒）
  tiredDmgMul: 1.15, // 疲惫时被攻击的伤害倍率
  tiredWindow: 3, // 疲惫持续时间（秒）
  tiredExtend: 0.2, // 每打一下延长疲惫（秒）
  tiredRegenAt: 0.45, // 耐力回到这个比例才爬起来
  hungerRate: 0.006, // 饱食度下降速度（每秒）
  spiritCharge: 0.2, // 太刀气刃充能：每次命中充多少（充满自动开刃一级）
  // 系统
  autosaveMs: 8000, // 狩猎中自动存档间隔（毫秒）
  perfGuardMs: 110, // 掉帧多少毫秒算"卡"（手机上触发自动降画质）
  perfGuardAfter: 3, // 连续掉帧多少秒才降画质
  // 文案
  notice: '', // 任务板顶部公告（空 = 不显示）
};

export function defaultSave() {
  return {
    money: 0,
    weapon: 'gs',
    tier: { gs: 0, ls: 0, db: 0 },
    armor: 0,
    owned: defaultOwned(),
    mats: {},
    cleared: {},
    items: { potion: 8, mega: 3, ration: 5, trap: 1, tranq: 3 },
    options: { sens: 1, invertY: false, master: 0.8, sfx: 0.9, music: 0.6, ambience: 0.7, shake: 1, quality: 'high', gfx: null, controlMode: 'auto', touchSens: 1, touchLayout: null, haptic: true },
    stats: { hunts: 0, time: 0, faints: 0 },
    hunt: null, // 进行中的狩猎快照（自动存档用，崩溃/关页面也不丢进度）
  };
}
